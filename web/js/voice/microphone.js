// Records one spoken turn: opens the microphone, notices the voice and the pause after it,
// and hands the sound to Whisper. The sound stays in memory for that turn only.
import {voiceActivity,mono16k,decodeRecording,transcribe} from './transcribe.js'
import {voiceModel,speechDetector} from './detector.js'

// Reuse the served module as the worklet entry. Audio stays in memory for one turn.
if(typeof AudioWorkletProcessor!=='undefined'){
  registerProcessor('nomi-microphone',class extends AudioWorkletProcessor{
    constructor(){
      super()
      this.packet=new Float32Array(1024)
      this.offset=0
    }
    process(inputs){
      const samples=inputs[0]?.[0]
      if(samples)for(const sample of samples){
        this.packet[this.offset++]=sample
        if(this.offset===this.packet.length){
          this.port.postMessage(this.packet,[this.packet.buffer])
          this.packet=new Float32Array(1024)
          this.offset=0
        }
      }
      return true
    }
  })
}

export async function microphoneNode(ctx,receive){
  if(ctx.audioWorklet&&globalThis.AudioWorkletNode){
    await ctx.audioWorklet.addModule(import.meta.url)
    const node=new AudioWorkletNode(ctx,'nomi-microphone',{channelCount:1,channelCountMode:'explicit'})
    node.port.onmessage=e=>receive(e.data)
    return node
  }
  // Compatibility path for browsers without AudioWorklet.
  const node=ctx.createScriptProcessor(1024,1,1)
  node.onaudioprocess=e=>receive(e.inputBuffer.getChannelData(0).slice())
  return node
}

// A voice chat keeps one microphone stream open, so no first word is lost between turns.
let held=null
export function freeMicrophone(){held?.getTracks().forEach(track=>track.stop());held=null}
const live=stream=>!!stream&&stream.getTracks().every(track=>track.readyState==='live')

// The regular microphone and file upload share the same cancellable Whisper request.
export function record({file,model='base.en',language='',provider='',onSpeech,onLevel,interrupting=false,hold=false,onPhase,onText,onError}){
  const controller=new AbortController()
  const {signal}=controller
  const parts=[]
  let ctx,stream,source,node,timeout,draft=null,ended=false
  function release(){
    clearTimeout(timeout)
    if(node){
      if(node.port)node.port.close()
      else node.onaudioprocess=null
      node.disconnect()
      node=null
    }
    source?.disconnect()
    source=null
    if(stream!==held)stream?.getTracks().forEach(track=>track.stop())
    stream=null
    if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
    ctx=null
    document.body.style.removeProperty('--mic-level')
  }
  const api={abort(){controller.abort();draft?.stop.abort();release()},label:file?'Reading audio':'Opening microphone'}
  const phase=label=>{api.label=label;onPhase()}
  const fail=err=>{if(!signal.aborted)onError(err.message||'Could not transcribe the recording.')}
  async function run(samples,details){
    if(signal.aborted)return
    phase('Transcribing')
    const {text,ms}=await transcribe(samples,model,signal,fetch,language,provider)
    if(!signal.aborted)onText(text,ms,{model:provider||model,ms,...details})
  }
  async function start(){
    if(signal.aborted)return
    if(file){
      try{
        const t=performance.now()
        const samples=await decodeRecording(file,signal)
        const decodeMs=Math.round(performance.now()-t)
        await run(samples,{source:'file',durationMs:Math.round(samples.length/16),decodeMs})
      }catch(err){fail(err)}
      return
    }
    try{
      ctx=new AudioContext()
      await ctx.resume()
      if(signal.aborted)return
      stream=live(held)?held:await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
      if(signal.aborted)return release()
      if(hold)held=stream
      const hz=ctx.sampleRate
      const detector=await voiceModel()
      if(signal.aborted)return release()
      const vad=detector?speechDetector(detector,hz):voiceActivity(hz)
      let detected=false
      source=ctx.createMediaStreamSource(stream)
      const joined=()=>{
        const samples=new Float32Array(parts.reduce((n,part)=>n+part.length,0))
        let offset=0
        for(const part of parts){samples.set(part,offset);offset+=part.length}
        // Leave out typing and noise before and after the voice.
        return detector?samples.subarray(...vad.bounds):samples
      }
      // Transcribe during the pause that ends a question. If the person goes on
      // talking the draft is dropped, otherwise the text is ready sooner.
      function guess(){
        const stop=new AbortController()
        const details={source:'microphone',durationMs:Math.round(parts.reduce((n,part)=>n+part.length,0)*1000/hz)}
        draft={stop,details,text:mono16k(joined(),hz).then(samples=>transcribe(samples,model,AbortSignal.any([signal,stop.signal]),fetch,language)).catch(()=>null)}
      }
      async function finish(){
        if(ended||signal.aborted)return
        ended=true
        release()
        if(!vad.detected)return onError('No clear speech. Try again closer to the microphone.')
        if(draft){
          phase('Transcribing')
          const early=await draft.text
          if(signal.aborted)return
          if(early)return onText(early.text,early.ms,{model,ms:early.ms,...draft.details,vadMs:vad.silenceMs,loudness:vad.loudness})
        }
        const samples=joined()
        parts.length=0
        try{
          await run(await mono16k(samples,hz),{source:'microphone',durationMs:Math.round(samples.length*1000/hz),vadMs:vad.silenceMs,loudness:vad.loudness})
        }catch(err){fail(err)}
      }
      node=await microphoneNode(ctx,samples=>{
        if(ended||signal.aborted)return
        parts.push(samples)
        const scored=vad.push(samples)
        const energy=samples.reduce((sum,x)=>sum+x*x,0)/samples.length
        document.body.style.setProperty('--mic-level',Math.min(1,Math.pow(energy,.25)*2.7).toFixed(2))
        if(scored)scored.then(judge,()=>{});else judge()
      })
      function judge(){
        if(ended||signal.aborted)return
        if(!detected&&vad.detected){detected=true;onSpeech?.()}
        if(detected)onLevel?.(vad.loudness)
        const pause=interrupting?520:language==='arabic'?1150:900
        if(detected&&!provider){
          if(draft&&vad.silenceMs<200){draft.stop.abort();draft=null}
          else if(!draft&&vad.silenceMs>=340&&vad.silenceMs<pause)guess()
        }
        if(detected?vad.silenceMs>=pause:vad.done)finish()
      }
      if(signal.aborted)return release()
      api.finish=finish
      phase('Listening')
      source.connect(node)
      node.connect(ctx.destination)
      timeout=setTimeout(finish,24000)
    }catch(err){
      release()
      if(!signal.aborted)onError(err.name==='NotAllowedError'?'Microphone permission denied. Allow access or upload audio.':'Microphone unavailable. Check your input device or upload audio.')
    }
  }
  queueMicrotask(start)
  return api
}
