// Listens for a phrase that has no trained model of its own, such as "Hey Nomi".
// Silero VAD cuts out each short remark, and the smallest installed Whisper reads it.
// Both run on this computer. The sound and the text are dropped at once.
import {speechDetector,loadVoiceModel} from './detector.js'
import {transcribe,mono16k} from './transcribe.js'
import {afterPhrase} from './phrase.js'

const order=['tiny.en','base.en','base','small','turbo']
export const phraseModel=models=>order.find(m=>models?.includes(m))??''
export async function phraseListener({phrase,models,microphone,paused,onWake,onLost,onHeard}){
  let ctx,stream,node,source,closed=false
  const stop=new AbortController()
  function close(){
    closed=true
    stop.abort()
    node?.port?.close()
    node?.disconnect()
    source?.disconnect()
    stream?.getTracks().forEach(track=>track.stop())
    if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
  }
  try{
    const model=phraseModel(models),detector=await loadVoiceModel()
    if(!model||!detector)throw Error('This wake word needs Whisper and the voice detector. Run the setup again.')
    ctx=new AudioContext()
    await ctx.resume()
    stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
    const hz=ctx.sampleRate
    let vad=speechDetector(detector,hz),parts=[],size=0,working=0
    const reset=()=>{vad=speechDetector(detector,hz);parts=[];size=0}
    async function check(samples){
      if(working>1)return // A slow computer skips a remark instead of falling behind.
      working++
      try{
        const {text}=await transcribe(await mono16k(samples,hz),model,stop.signal)
        const rest=afterPhrase(text,phrase)
        onHeard?.(text,rest!==null)
        if(rest!==null&&!closed&&!paused())onWake(rest)
      }catch{}finally{working--}
    }
    source=ctx.createMediaStreamSource(stream)
    node=await microphone(ctx,samples=>{
      if(closed)return
      if(paused()){if(size)reset();return}
      parts.push(samples);size+=samples.length
      const current=vad
      current.push(samples).then(()=>{
        if(closed||current!==vad)return
        // Keep half a second of quiet, so the first sound of the phrase is not cut.
        if(!vad.detected){
          while(parts.length>1&&size-parts[0].length>hz*.8)size-=parts.shift().length
          if(vad.idleMs>4000){const keep=parts;reset();parts=keep;size=keep.reduce((n,p)=>n+p.length,0)}
          return
        }
        const long=size>hz*9
        if(vad.silenceMs<420&&!long)return
        const joined=new Float32Array(size)
        let at=0
        for(const part of parts){joined.set(part,at);at+=part.length}
        reset()
        // Nine seconds without a pause is a conversation or a film, not a call.
        if(!long)check(joined)
      }).catch(()=>{})
    })
    source.connect(node)
    node.connect(ctx.destination)
    for(const track of stream.getTracks())track.onended=()=>{if(!closed){close();onLost()}}
    return {close}
  }catch(error){close();throw error}
}
