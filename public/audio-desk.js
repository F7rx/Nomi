// The browser decodes audio locally. Only 16 kHz mono PCM reaches /transcribe.
const rate=16000, maxSeconds=30
const models=new Map([['base.en','Whisper Base'],['tiny.en','Whisper Tiny'],['base','Whisper Base · Multilingual'],['small','Whisper Small · Multilingual'],['turbo','Whisper Large v3 Turbo']])
const cloudNames={openai:'OpenAI',groq:'Groq'}
const noSpeech='No clear speech. Try a quieter room or move closer to the microphone.'

// Count 20 ms frames, independent of the device sample rate and packet boundaries.
// A click alone cannot start the silence countdown. Allow a natural pause mid-sentence.
export function voiceActivity(hz){
  const frame=Math.round(hz/50)
  let frames=0,used=0,energy=0,noise=.001,voiced=0,first=0,last=0
  return {
    push(samples){
      for(const s of samples){
        energy+=s*s
        if(++used<frame)continue
        const rms=Math.sqrt(energy/used)
        frames++
        if(rms>Math.max(.006,noise*3)){
          if(!voiced)first=frames-1
          last=frames
          voiced++
        }else noise=Math.min(.006,.95*noise+.05*rms)
        used=energy=0
      }
    },
    get detected(){return voiced>=6},
    get silenceMs(){return (frames-last)*20},
    get done(){return this.detected?this.silenceMs>=900:frames>=350},
    get bounds(){return [Math.max(0,(first-10)*frame),(last+15)*frame]}
  }
}

// Use Web Audio's resampler for the microphone. decodeAudioData already resamples uploads.
export async function mono16k(samples,sampleRate){
  if(sampleRate===rate)return samples
  const ctx=new OfflineAudioContext(1,Math.ceil(samples.length*rate/sampleRate),rate)
  const source=ctx.createBufferSource()
  source.buffer=ctx.createBuffer(1,samples.length,sampleRate)
  source.buffer.copyToChannel(samples,0)
  source.connect(ctx.destination)
  source.start()
  return (await ctx.startRendering()).getChannelData(0)
}

export function speechPcm(samples,arabic=false){
  if(samples.length>rate*maxSeconds)throw Error('Choose a recording of 30 seconds or less.')
  if(samples.length<rate*.15)throw Error('The recording is too short. Try a full question.')
  const vad=voiceActivity(rate)
  vad.push(samples)
  if(!vad.detected)throw Error(noSpeech)
  const [begin,end]=vad.bounds
  // Keep quiet consonants and a short tail before Whisper's zero padding.
  const clip=samples.subarray(arabic?Math.max(0,begin-3200):begin,arabic?end+2400:end)
  let peak=0
  for(const s of clip)peak=Math.max(peak,Math.abs(s))
  const gain=Math.min(4,.95/peak)
  return Int16Array.from(clip,s=>Math.round(32767*s*gain))
}

export function validateRecording(file){
  if(!file.size)throw Error('That audio file is empty.')
  if(file.size>8*1024*1024)throw Error('Choose an audio file under 8 MB.')
  if(!file.type.startsWith('audio/')&&!/\.(wav|mp3|m4a|webm|ogg|opus|flac|aac)$/i.test(file.name))
    throw Error('Choose an audio recording, such as WAV or MP3.')
}

// Check metadata before requesting a full decode. Some WebM clips have no duration.
async function duration(file,signal){
  const audio=new Audio()
  const url=URL.createObjectURL(file)
  try{
    return await new Promise((resolve,reject)=>{
      const abort=()=>reject(signal.reason)
      signal.addEventListener('abort',abort,{once:true})
      const finish=()=>{
        signal.removeEventListener('abort',abort)
        resolve(audio.duration)
      }
      audio.preload='metadata'
      audio.onloadedmetadata=audio.onerror=finish
      audio.src=url
    })
  }finally{
    audio.onloadedmetadata=audio.onerror=null
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(url)
  }
}

export async function decodeRecording(file,signal){
  validateRecording(file)
  signal.throwIfAborted()
  const seconds=await duration(file,AbortSignal.any([signal,AbortSignal.timeout(8000)]))
  if(Number.isFinite(seconds)&&seconds>maxSeconds+.1)throw Error('Choose a recording of 30 seconds or less.')
  signal.throwIfAborted()
  let audio
  try{
    const decoder=new OfflineAudioContext(1,1,rate)
    audio=await decoder.decodeAudioData(await file.arrayBuffer())
  }catch{throw Error('Could not read that recording. Try a WAV or MP3 file.')}
  signal.throwIfAborted()
  if(audio.duration>maxSeconds)throw Error('Choose a recording of 30 seconds or less.')
  const mono=new Float32Array(audio.length)
  for(let i=0;i<audio.numberOfChannels;i++){
    const channel=audio.getChannelData(i)
    for(let j=0;j<mono.length;j++)mono[j]+=channel[j]/audio.numberOfChannels
  }
  return mono
}

export function speechInput(available=[],selected,locale=''){
  const language={'fr-FR':'french',ar:'arabic','ar-MA':'arabic','en-US':'english'}[locale]||''
  const preferred=available.includes(selected)?selected:''
  const multi=['small','base','turbo']
  // Default English-only packs cannot detect another language. Honor a chosen
  // multilingual model, otherwise route each language to an installed pack.
  if(multi.includes(preferred))return {model:preferred,language}
  const order=language==='arabic'?['turbo','small','base']:
    language==='french'?multi:language==='english'?(preferred?[preferred]:['small','base.en','tiny.en','base','turbo']):['small','base','turbo']
  const model=order.find(id=>available.includes(id))
  if(model)return {model,language:model.endsWith('.en')?'':language}
  if(language==='arabic'||language==='french')return {model:undefined,language}
  return {model:preferred||available[0],language:''}
}

export async function transcribe(samples,model,signal,request=fetch,language='',provider=''){
  if(!provider&&!models.has(model))throw Error('Select an installed Whisper model in Voice preferences.')
  signal.throwIfAborted()
  const body=speechPcm(samples,language==='arabic')
  let response
  try{
    response=await request('/transcribe',{method:'POST',body,
      headers:{'Content-Type':'application/octet-stream',...(provider?{'X-Nomi-Provider':provider,'X-Nomi-Consent':'1'}:{'X-Nomi-Speech':model}),...(language?{'X-Nomi-Language':language}:{})},
      signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])})
  }catch(err){
    signal.throwIfAborted()
    if(err.name==='TimeoutError')throw Error('Transcription timed out. Try a shorter recording or Whisper Tiny.')
    throw Error('Could not reach local speech recognition. Check the Nomi launcher.')
  }
  if(!response.ok&&provider)throw Error('The cloud listener did not answer. Choose a listener on this computer under Models, Voice.')
  if(!response.ok)throw Error('Whisper is unavailable. Check your installed speech model and try again.')
  const result=await response.json()
  signal.throwIfAborted()
  const text=result.text?.trim()
  if(!text||!/[\p{L}\p{N}]/u.test(text)||/^\[[^\]]+\]$/.test(text))throw Error(noSpeech)
  return {text,ms:result.ms}
}

export function audioDesk({config,input,update,notice,onUpload,onResult}){
  // Read each time. A listener can be downloaded while the page is open.
  const list=()=>(config.speechModels||[]).filter(k=>models.has(k))
  const multilingual=installed=>installed.some(k=>['base','small','turbo'].includes(k))
  function pick(){
    const installed=list(),selected=localStorage.nomiSpeech
    return installed.includes(selected)?selected:multilingual(installed)?'recommended':installed[0]||''
  }
  const choose=id=>{localStorage.nomiSpeech=id}
  let details,previous='',original=''
  function element(tag,parent,text=''){
    const node=document.createElement(tag)
    node.textContent=text
    parent.append(node)
    return node
  }
  const chooser=element('input',document.body)
  chooser.type='file'
  chooser.accept='audio/*,.wav,.mp3,.m4a,.webm,.ogg,.opus,.flac,.aac'
  chooser.hidden=true
  chooser.onchange=()=>{
    const file=chooser.files[0]
    chooser.value=''
    if(!file)return
    try{validateRecording(file)}catch(err){return notice(err.message)}
    onUpload(file)
  }
  function upload(){
    if(!pick())return notice('Install local Whisper with Nomi setup to transcribe recordings.')
    chooser.click()
  }
  function settings(dialog){
    const group=element('div',dialog)
    group.className='audio-settings'
    const installed=list(),adaptive=multilingual(installed),model=pick()
    if(!model){
      element('small',group,'Run Nomi setup to enable local Whisper dictation and audio uploads.')
      return
    }
    const select=element('select',element('label',group,'Whisper model'))
    select.id='speech-model'
    if(adaptive)element('option',select,'Recommended by language').value='recommended'
    for(const key of installed)element('option',select,models.get(key)).value=key
    select.value=model
    select.onchange=()=>choose(select.value)
    element('small',group,adaptive?'Arabic uses multilingual Whisper. Choose Recommended to use the best installed model for each language.':'Whisper runs locally on this device.')
    const pick=element('button',group,'Transcribe a recording')
    pick.onclick=()=>{dialog.close();upload()}
    element('small',group,'Choose up to 30 seconds of audio (8 MB). You can edit the transcript before sending.')
  }

  const bar=document.createElement('div')
  bar.className='audio-review'
  bar.hidden=true
  input.before(bar)
  const summary=element('div',bar)
  summary.role='status'
  const label=element('strong',summary)
  const hint=element('small',summary)
  const undo=element('button',bar,'Undo')
  undo.title='Restore your draft before dictation'
  const dismiss=element('button',bar,'×')
  dismiss.ariaLabel='Dismiss transcript details'
  dismiss.onclick=()=>{bar.hidden=true;input.focus()}
  function reset(){
    details=undefined
    previous=original=''
    bar.hidden=true
    label.textContent=hint.textContent=''
  }
  undo.onclick=()=>{
    if(input.value!==original)return
    input.value=previous
    reset()
    update()
    input.focus()
  }
  input.addEventListener('input',()=>{
    if(!details)return
    if(!input.value.trim())return reset()
    undo.hidden=input.value!==original
    hint.textContent=undo.hidden?'Edited · Ready to send':'Review the text below before sending.'
  })
  function review(text,result,{auto=false}={}){
    previous=input.value
    original=input.value=previous+(previous&&!/\s$/.test(previous)?' ':'')+text
    details=result
    bar.hidden=auto
    if(!auto){
      const source=result.source==='file'?'Recording':'Microphone'
      label.textContent=['Transcript',source,models.get(result.model)||cloudNames[result.model]||result.model,
        Number.isFinite(result.ms)?result.ms+' ms':''].filter(Boolean).join(' · ')
      hint.textContent='Review the text below before sending.'
      undo.hidden=false
    }
    update()
    if(!auto)input.focus()
    onResult?.(result)
  }
  return {upload,settings,review,reset,choose,get chosen(){return pick()},get model(){return pick()},get details(){return details}}
}
