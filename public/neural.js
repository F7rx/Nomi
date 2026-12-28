let context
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
    /** Freeze playback in place while the student talks. It can continue from the same word. */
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

// Audio rises quickly and falls more slowly. Time the envelope in milliseconds
// so a 60 Hz display and a high-refresh display respond to the same syllables.
export function followLevel(previous,level,elapsed){
  const target=Math.min(1,Math.max(0,level))
  const decay=Math.exp(-elapsed/(target>previous?42:185))
  return target+(previous-target)*decay
}

const tau=2*Math.PI
const divisions=90
const samples=Array.from({length:divisions+1},(_,i)=>{
  const u=i/divisions
  return {u,window:Math.sin(Math.PI*u)**1.18}
})

// All temporal harmonics complete whole turns in eight seconds. Neither a
// sentence change nor the end of a cycle should restart the canvas animation.
export function drawPlayback(pen,{half,h,r,t,energy,light}){
  const phase=(t%8)*tau/8
  const ink=light?'#12141a':'#fcfdff'
  const silver=light?'#565c67':'#bfccdd'
  const size=r*(.98+energy*.12)
  pen.clearRect(-half,-h/2,half*2,h)
  pen.save()
  pen.lineCap='round'
  const halo=pen.createRadialGradient(0,0,size*.55,0,0,h*.5)
  halo.addColorStop(0,ink+(light?'23':'38'))
  halo.addColorStop(.43,silver+'1c')
  halo.addColorStop(1,silver+'00')
  pen.fillStyle=halo
  pen.fillRect(-half,-h/2,half*2,h)
  const span=half-size*1.18
  const height=h*(.19+.23*energy)
  for(const side of [-1,1]){
    const fade=pen.createLinearGradient(0,0,side*half,0)
    fade.addColorStop(0,ink+'00')
    fade.addColorStop(.18,ink)
    fade.addColorStop(.52,silver)
    fade.addColorStop(1,silver+'00')
    pen.strokeStyle=fade
    // Opposing folds travel out of the mark. Each strand shares the same
    // envelope, so both ends meet without a visible seam at the center.
    for(let line=0;line<=22;line++){
      const f=line/22,edge=Math.abs(2*f-1)
      pen.lineWidth=line===0?1.35:line===22?1:.7
      pen.globalAlpha=(.135+.23*edge**3+(line===0?.38:0))*(light?1:.94)
      pen.beginPath()
      for(const {u,window} of samples){
        const carrier=u*11-3*phase+side*.38
        const a=Math.sin(carrier+f*2.8)*.68
        const b=Math.sin(u*19-phase*5-f*1.7+side*.56)*.24
        const tilt=Math.cos(u*7+phase*2)*.18
        pen.lineTo(side*(size*1.18+span*u),height*window*(a+b+tilt))
      }
      pen.stroke()
    }
    // Subtle glints follow the wave crests. Fade over both ends of the path.
    pen.fillStyle=ink
    for(let i=0;i<9;i++){
      const u=(i/9+phase*2/tau)%1
      const envelope=Math.sin(Math.PI*u)
      pen.globalAlpha=envelope*envelope*(.18+energy*.55)
      const y=height*envelope**1.18*(.68*Math.sin(u*11-3*phase+side*.38)+
        .24*Math.sin(u*19-phase*5+side*.56)+.18*Math.cos(u*7+phase*2))
      pen.beginPath()
      pen.arc(side*(size*1.18+span*u),y,.7+energy*.8,0,tau)
      pen.fill()
    }
  }
  for(let band=0;band<8;band++){
    const offset=band/7
    pen.strokeStyle=band%3?silver:ink
    pen.lineWidth=band===0?1.35:.8
    pen.globalAlpha=band===0?.85:.21+.18*(1-offset)
    pen.beginPath()
    for(let j=0;j<96;j++){
      const a=tau*j/96
      const radius=size*(1+offset*.23+(.04+.054*energy)*Math.sin(3*a-3*phase+offset*4)
        +.042*Math.cos(5*a+2*phase+offset*3))
      pen.lineTo(radius*Math.cos(a),radius*Math.sin(a))
    }
    pen.closePath()
    pen.stroke()
  }
  pen.restore()
}
