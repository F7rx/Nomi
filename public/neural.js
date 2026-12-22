let context
export function enableAudio(){
  if(!window.AudioContext)return
  try{
    context??=new window.AudioContext()
    if(context.state==='suspended')context.resume().catch(()=>{})
  }catch{}
}

export function voiceChoices(config,language,voices){
  if(!config.kokoro||!/^en(-|$)/i.test(language))return voices
  return [
    {name:'Kokoro · Heart',id:'af_heart'},
    {name:'Kokoro · Michael',id:'am_michael'},
    {name:'Kokoro · Bella',id:'af_bella'},...voices
  ]
}
export function splitVoice(text){
  const result=[]
  while(text.length>240){
    const part=text.slice(0,240)
    const end=Math.max(part.lastIndexOf('. '),part.lastIndexOf(', '),part.lastIndexOf('; '))
    let cut=end>100?end+1:part.lastIndexOf(' ')
    if(cut<70)cut=240
    if(/[\uD800-\uDBFF]/.test(text[cut-1]))cut--
    result.push(text.slice(0,cut).trim())
    text=text.slice(cut).trimStart()
  }
  if(text.trim())result.push(text.trim())
  return result
}

// Prepare at most the next sentence while the current one plays.
export function neuralSynth(voice,rate,volume,ctx=context,request=fetch){
  const controller=new AbortController()
  const {signal}=controller
  let current,prepared,stopMeter=()=>{}
  async function load(text){
    const start=performance.now()
    const r=await request('/voice',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({text,voice,rate}),signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])})
    if(!r.ok)throw Error('Voice unavailable')
    const buffer=await ctx.decodeAudioData(await r.arrayBuffer())
    return {buffer,tts:Math.round(performance.now()-start)}
  }
  function prepare(text){
    if(!ctx||signal.aborted||prepared)return
    prepared={text,promise:load(text).catch(()=>null)}
  }
  return {
    prepare,
    async speak(item){
      try{
        if(!ctx)throw Error('Web Audio unavailable')
        if(ctx.state!=='running')await ctx.resume()
        for(const text of splitVoice(item.text)){
          if(signal.aborted)return
          const audio=prepared?.text===text?prepared.promise:load(text)
          if(prepared?.text===text)prepared=null
          const clip=await audio
          if(signal.aborted)return
          if(!clip?.buffer)throw Error('Missing voice audio')
          const source=current=ctx.createBufferSource()
          source.buffer=clip.buffer
          const gain=ctx.createGain()
          gain.gain.value=volume
          source.connect(gain)
          gain.connect(ctx.destination)
          if(ctx.createAnalyser&&window.matchMedia?.('(prefers-reduced-motion:no-preference)').matches){
            const meter=ctx.createAnalyser()
            meter.fftSize=512
            gain.connect(meter)
            const frame=new Float32Array(meter.fftSize)
            let id
            function measure(){
              meter.getFloatTimeDomainData(frame)
              let energy=0
              for(const sample of frame)energy+=sample*sample
              document.body.style.setProperty('--level',Math.min(1,Math.sqrt(energy/frame.length)*6).toFixed(2))
              id=requestAnimationFrame(measure)
            }
            measure()
            stopMeter=()=>{cancelAnimationFrame(id);meter.disconnect();document.body.style.removeProperty('--level');stopMeter=()=>{}}
          }
          const done=new Promise(resolve=>{source.onended=resolve})
          source.start()
          item.onstart({tts:clip.tts})
          await done
          stopMeter()
          source.disconnect()
          gain.disconnect()
          current=null
        }
        if(!signal.aborted)item.onend()
      }catch{if(!signal.aborted)item.onerror()}
    },
    cancel(){
      stopMeter()
      controller.abort()
      prepared=null
      current?.stop()
    }
  }
}

let cueBuffer,cueId
export async function loadCue(id){
  if(!context||!['af_heart','af_bella','am_michael'].includes(id))return
  if(cueId===id&&cueBuffer)return
  cueId=id
  cueBuffer=null
  try{
    const response=await fetch('/ack-'+id+'.wav')
    if(!response.ok)return
    const decoded=await context.decodeAudioData(await response.arrayBuffer())
    if(cueId===id)cueBuffer=decoded
  }catch{/* Visual wake confirmation remains available. */}
}
export function playCue(volume){
  if(!cueBuffer||!volume||context?.state!=='running')return null
  const source=context.createBufferSource(),gain=context.createGain()
  gain.gain.value=volume
  source.buffer=cueBuffer
  source.connect(gain)
  gain.connect(context.destination)
  const done=new Promise(resolve=>{source.onended=resolve})
  source.start()
  let stopped=false
  function stop(){
    if(stopped)return
    stopped=true
    try{source.stop()}catch{}
    source.disconnect()
    gain.disconnect()
  }
  done.then(stop)
  return {done,stop}
}
