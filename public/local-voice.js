// Only use local voices and already-installed recognition packs.
export function localVoices(synthesis,lang){
  const locale=lang.toLowerCase()
  const matches=(synthesis?.getVoices()||[]).filter(v=>v.localService===true&&
    v.lang.toLowerCase().split('-')[0]===locale.split('-')[0])
  return matches.sort((a,b)=>Number(b.lang.toLowerCase()===locale)-Number(a.lang.toLowerCase()===locale))
}
export async function localRecognizer(Recognition,lang){
  if(!Recognition||typeof Recognition.available!=='function')return null
  try{
    const engine=new Recognition()
    if(!('processLocally' in engine))return null
    engine.processLocally=true
    if(engine.processLocally!==true)return null
    const state=await Recognition.available({langs:[lang],processLocally:true})
    if(state!=='available')return null
    engine.lang=lang
    engine.continuous=false
    engine.interimResults=false
    return engine
  }catch{return null}
}
export function voiceControls(win,root,field){
  const synth=win.speechSynthesis
  const input=win.SpeechRecognition||win.webkitSpeechRecognition
  const select=root.querySelector('#language'),mic=root.querySelector('#mic')
  const play=root.querySelector('#play'),hint=root.querySelector('#audio')
  const output=root.querySelector('#spoken')||root.querySelector('pre')
  let active,utterance,timer,busy=false,pending=0
  function refresh(){
    const voice=localVoices(synth,select.value)[0]
    play.disabled=busy||!!active||!output.textContent.trim()||!voice
    play.textContent=utterance?'Stop reading':'Read aloud'
    mic.disabled=busy||!!utterance||!input?.available
    mic.textContent=active?'Cancel mic':'Dictate'
    field.readOnly=!!active
    select.disabled=!!active||!!utterance
  }
  function cancel(){
    pending++
    clearTimeout(timer)
    const previous=active
    active=null
    previous?.abort()
    if(utterance){utterance=null;synth.cancel()}
    hint.textContent=''
    refresh()
  }
  mic.onclick=async()=>{
    if(active){cancel();return}
    const id=++pending
    const lang=select.value
    mic.disabled=true
    hint.textContent='Checking for an installed speech pack…'
    const engine=await localRecognizer(input,lang)
    if(id!==pending||busy)return
    if(!engine){
      hint.textContent='On-device dictation unavailable for this language. Type your question instead.'
      refresh()
      return
    }
    active=engine
    const finish=message=>{
      if(active!==engine)return
      clearTimeout(timer)
      active=null
      hint.textContent=message
      refresh()
    }
    engine.onresult=e=>{
      if(active!==engine)return
      const words=e.results[0][0].transcript.trim()
      if(words)field.value=[field.value.trim(),words].filter(Boolean).join(' ').slice(0,field.maxLength)
      finish('Review the transcript before sending.')
      field.dispatchEvent?.(new Event('input'))
    }
    engine.onerror=()=>finish('Microphone unavailable or no speech detected.')
    engine.onend=()=>finish('Dictation ended.')
    engine.onstart=()=>{if(active===engine)hint.textContent='Listening on this device…'}
    hint.textContent='Waiting for microphone permission…'
    refresh()
    timer=setTimeout(()=>{if(active===engine){cancel();hint.textContent='Dictation timed out.'}},20000)
    try{engine.start()}catch{finish('Could not start on-device dictation.')}
  }
  play.onclick=()=>{
    if(utterance){cancel();return}
    const voice=localVoices(synth,select.value)[0]
    if(!voice||active||busy)return
    const u=new win.SpeechSynthesisUtterance(output.textContent)
    u.voice=voice
    u.lang=voice.lang
    utterance=u
    u.onend=u.onerror=()=>{if(utterance===u){utterance=null;refresh()}}
    refresh()
    try{synth.speak(u)}catch{cancel();hint.textContent='Speech playback unavailable.'}
  }
  function describe(){
    const available=[]
    if(!input?.available)available.push('On-device dictation unavailable')
    if(!localVoices(synth,select.value).length)available.push('No local voice for this language')
    hint.textContent=available.length===2?'Voice unavailable on this device. You can type instead.':available.join(' · ')
    refresh()
  }
  select.onchange=()=>{cancel();describe()}
  synth?.addEventListener('voiceschanged',()=>{if(!active&&!utterance)describe()})
  win.addEventListener('pagehide',cancel)
  root.addEventListener('visibilitychange',()=>{if(root.hidden)cancel()})
  win.addEventListener('keydown',e=>{if(e.key==='Escape')cancel()})
  describe()
  return {setBusy(value){busy=value;cancel();if(!busy)describe()}}
}
