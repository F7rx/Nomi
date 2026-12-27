// Only the local model and voice choices survive a reload. Cloud and
// companion consent belong to this tab and must be enabled explicitly.
export function studio({config,prefs,voiceDesk,availableVoices,playbackLanguage,modal,dialog,button,el,render,notice,update,preview,preferences,onChange,readAloud}){
  const installed=config.models||[config.model]
  const model=installed.includes(localStorage.nomiTextModel)?localStorage.nomiTextModel:config.model
  const engine={model,mode:config.hybrid?'gemini':'local'}
  const state={engine,external:false,open,confirm}
  function confirm(question,proceed){
    modal(engine.mode==='backup'?'Allow a Gemini backup?':'Send this question to Gemini?')
    el('p',engine.mode==='backup'?'If Ollama fails before it replies, Nomi can send the following text to Google.':'Nomi will send the following text to Google.',dialog)
    el('div',question,dialog).className='entry'
    el('p','Use fictional data only. Campus requests also include up to three guide passages, tool results and your last four desk questions. Photos, recordings, notes and other chats stay here.',dialog)
    button(dialog,'Allow for this question',()=>{dialog.close();proceed()},'cloud').className='primary'
    button(dialog,'Keep draft',()=>dialog.close(),'arrow-left')
    render()
  }
  function open(){
    modal('Models & voice')
    const tabs=el('div','',dialog)
    tabs.className='engine-tabs'
    const panel=el('div','',dialog)
    panel.className='engine-panel'
    const section=name=>{
      const set=el('fieldset','',panel)
      el('legend',name,set)
      return set
    }
    function select(parent,label,choices,value,onChange){
      const menu=el('select','',el('label',label,parent))
      for(const [id,name] of choices)el('option',name,menu).value=id
      menu.value=value
      menu.onchange=()=>onChange(menu.value)
      return menu
    }
    function toggle(parent,label,value,onChange){
      const check=el('input','',el('label',label,parent))
      check.type='checkbox'
      check.checked=value
      check.onchange=()=>onChange(check.checked)
      return check
    }
    const text=section('Text generation')
    const modes=config.hybrid?[]:[['local','Local only']]
    if(config.gemini){
      if(!config.hybrid)modes.push(['backup','Local + Gemini backup'])
      modes.push(['gemini','Gemini'])
    }
    const route=select(text,'Provider',modes,engine.mode,v=>{
      engine.mode=v
      if(v!=='local'){state.external=false;companion.checked=false}
      companion.disabled=v!=='local'
      refresh();onChange()
    })
    const local=installed.length&&select(text,'Ollama model',installed.map(m=>[m,m]),engine.model,v=>{
      localStorage.nomiTextModel=engine.model=v
      onChange()
    })
    const help=el('small','',text)
    function refresh(){
      if(local)local.parentElement.hidden=route.value==='gemini'
      help.textContent=route.value!=='local'?config.gemini+' · Confirm each question. Only use fictional data.':
        (config.gemini?'Cloud access is off.':'For Gemini backup, set GEMINI_API_KEY in .env and restart.')+
        (installed.length===1?' Restart after adding local models.':'')
    }
    refresh()
    const audio=section('Speech input and output')
    const lang=playbackLanguage()
    const choices=availableVoices(lang)
    if(choices.length){
      const chosen=choices.find(v=>v.name===prefs.voiceName)||choices[0]
      select(audio,'Speaking voice',choices.map(v=>[v.name,v.name]),chosen.name,v=>{prefs.voiceName=v})
      const sample=lang==='fr-FR'?'Bonjour, je suis Nomi. Comment puis-je vous aider ?':lang==='ar-MA'?'سلام، كيفاش نقدر نعاونك؟':lang==='ar'?'مرحبًا، كيف يمكنني مساعدتك؟':'Hello, I am Nomi. How can I help you today?'
      button(audio,'Test speaker',()=>preview(sample),'volume-2')
    }else el('small','No voice installed for this language. Choose a different language under Voice preferences.',audio)
    toggle(audio,'Read replies aloud',readAloud.get(),readAloud.set)
    const extras=el('details','',panel)
    el('summary','Optional wake companion',extras)
    const companion=toggle(extras,'Listen for the wake companion',state.external,v=>{
      state.external=v
      if(v)notice('Wake companion enabled in this tab. Escape disables it.')
    })
    companion.disabled=engine.mode!=='local'
    el('small','Optional openWakeWord listener · Say “Hey Jarvis” and wait for Listening. One question per wake. Stop the listener with Ctrl+C.',extras)
    const actions=el('div','',panel)
    actions.className='engine-actions'
    button(actions,'Voice preferences',()=>{dialog.close();preferences()},'sliders-horizontal')
    button(actions,'Done',()=>{dialog.close();update()},'check').className='primary'
    voiceDesk.settings(dialog)
    audio.querySelector('legend').after(dialog.querySelector('.audio-settings'))
    const views=[[text],[audio,extras]]
    const labels=['Text model','Voice & mic']
    function activate(i){
      views.forEach((group,j)=>{
        for(const section of group)section.hidden=j!==i
        tabs.children[j].setAttribute('aria-pressed',String(i===j))
      })
    }
    labels.forEach((label,i)=>button(tabs,label,()=>activate(i),i?'audio-lines':'cpu'))
    activate(0)
    render()
  }
  return state
}
