// From sound to text. The page prepares 16 kHz mono sound and Whisper on this computer reads it.
const rate=16000, maxSeconds=30
export const listeners=new Map([['base.en','Whisper Base'],['tiny.en','Whisper Tiny'],['base','Whisper Base · Multilingual'],['small','Whisper Small · Multilingual'],['turbo','Whisper Large v3 Turbo']])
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
  if(!provider&&!listeners.has(model))throw Error('Select an installed Whisper model under Models, Voice.')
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
