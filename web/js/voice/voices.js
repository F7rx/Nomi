// Which voices can speak a language, and the calls that make them speak.
let context
/** Browsers allow sound only after a click or a key. */
export function enableAudio(){
  if(!window.AudioContext)return
  try{
    context??=new window.AudioContext()
    if(context.state==='suspended')context.resume().catch(()=>{})
  }catch{}
}

export function voiceChoices(config,language,voices){
  const id=/^fr(?:-|$)/i.test(language)?'fr_siwis':/^ar(?:-|$)/i.test(language)?'ar_kareem':null
  if(id&&config.voices?.includes(id))return [
    {name:id==='fr_siwis'?'Piper · Siwis (FR)':'Piper · Kareem (AR-JO)',id},...voices
  ]
  if(!config.kokoro||!/^en(-|$)/i.test(language))return voices
  return [
    ...(config.voices?.includes('en_lessac')?[{name:'Piper · Lessac (fast)',id:'en_lessac'}]:[]),
    {name:'Kokoro · Heart',id:'af_heart'},
    {name:'Kokoro · Michael',id:'am_michael'},
    {name:'Kokoro · Bella',id:'af_bella'},
    ...voices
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
  let gainNode,held=false,current,prepared,stopMeter=()=>{}
  async function load(text){
    const start=performance.now()
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(60000)])
    const options={method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({text,voice,rate}),signal:deadline}
    // Retry only a failed local clip before playback, never the chat request.
    // Stop, navigation, validation errors and timeouts must never start a retry.
    for(let attempt=0;attempt<2;attempt++){
      deadline.throwIfAborted()
      let response
      try{
        response=await request('/voice',options)
        if(response.ok){
          const bytes=await response.arrayBuffer()
          deadline.throwIfAborted()
          const buffer=await ctx.decodeAudioData(bytes)
          return {buffer,tts:Math.round(performance.now()-start)}
        }
        if(![502,503,504].includes(response.status))break
      }catch(err){
        if(deadline.aborted||!(err instanceof TypeError))throw err
      }
      if(!attempt)await new Promise(resolve=>setTimeout(resolve,120))
    }
    throw Error('Voice unavailable')
  }
  function prepare(text){
    if(!ctx||signal.aborted||prepared)return
    prepared={text,promise:load(text).catch(()=>null)}
  }
  return {
    prepare,
    /** Freeze playback in place while the person talks. It can continue from the same word. */
    hold(on){
      held=on
      if(!current)return
      const now=ctx.currentTime
      gainNode.gain.cancelScheduledValues(now)
      gainNode.gain.setTargetAtTime(on?0:volume,now,.012)
      current.playbackRate.cancelScheduledValues(now)
      current.playbackRate.setValueAtTime(on?0:1,on?now+.06:now)
    },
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
          const gain=gainNode=ctx.createGain()
          gain.gain.value=held?0:volume
          if(held)source.playbackRate.value=0
          source.connect(gain)
          gain.connect(ctx.destination)
          if(ctx.createAnalyser&&window.matchMedia?.('(prefers-reduced-motion:no-preference)').matches){
            const meter=ctx.createAnalyser()
            meter.fftSize=512
            gain.connect(meter)
            const frame=new Float32Array(meter.fftSize)
            let id,previous=-1
            function measure(){
              meter.getFloatTimeDomainData(frame)
              let energy=0
              for(const sample of frame)energy+=sample*sample
              const value=Math.min(1,Math.sqrt(energy/frame.length)*6).toFixed(2)
              if(value!==previous)document.body.style.setProperty('--level',value)
              previous=value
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
          gainNode=current=null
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

export const audioContext=()=>context
/** Voices of the operating system that work without the internet. */
export function localVoices(synthesis,lang){
  const locale=lang.toLowerCase()
  const matches=(synthesis?.getVoices()||[]).filter(v=>v.localService===true&&
    v.lang.toLowerCase().split('-')[0]===locale.split('-')[0])
  return matches.sort((a,b)=>Number(b.lang.toLowerCase()===locale)-Number(a.lang.toLowerCase()===locale))
}
