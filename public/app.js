const $=s=>document.querySelector(s)
const el=(tag,text,parent)=>{
  const item=document.createElement(tag)
  item.textContent=text
  parent?.append(item)
  return item
}
const icon=name=>'<i data-lucide="'+name+'"></i>'
const render=()=>lucide.createIcons()
const dialog=$('dialog'), input=$('textarea'), log=$('#log'), action=$('#action')
const prefs=localStorage
const mobile=()=>matchMedia('(max-width:800px)').matches
let chats=[], current, busy, attachment='', timer, listening, speaking, voice=false
async function api(path,data){
  const res=await fetch('/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  if(!res.ok) throw Error('Request failed')
  return res.json()
}
const config=await api('config')
const account=config.email.split('@')[0]||'Local user'
$('#account').textContent=config.email||account
$('#avatar').textContent=account.split(/[. ]/).map(x=>x[0]).join('').slice(0,2).toUpperCase()
const toggle=()=>document.body.classList.toggle('closed')
if(mobile()) toggle()
$('#collapse').onclick=$('#expand').onclick=$('#shade').onclick=toggle
function theme(){
  const light=prefs.theme==='light'
  document.body.classList.toggle('light',light)
  $('#theme').innerHTML=icon(light?'moon':'sun')
  render()
}
$('#theme').onclick=()=>{prefs.theme=prefs.theme==='light'?'dark':'light';theme()}
theme()
// Fine waveform behind the logo, mirrored around the quiet center
for(let i=0;i<36;i++){
  const f=i/35
  let d=''
  for(let x=0;x<=780;x+=2){
    const t=(x-390)/390
    const y=70+Math.sin(t*10+f*3.9)*Math.sin(t*Math.PI)**2*42*(.5+.5*f)+Math.sin(t*6)*10
    d+=(x?'L':'M')+x+' '+y.toFixed(1)
  }
  $('.art svg').insertAdjacentHTML('beforeend','<path d="'+d+'" fill="none" stroke="currentColor" stroke-width=".65" opacity="'+(.065+f*.18)+'"/>')
}
function notice(msg){
  clearTimeout(timer)
  $('#notice').textContent=msg
  $('#notice').hidden=false
  timer=setTimeout(()=>$('#notice').hidden=true,4200)
}
function button(parent,label,fn,symbol){
  const b=el('button',label,parent)
  if(symbol)b.insertAdjacentHTML('afterbegin',icon(symbol))
  b.onclick=fn
  b.title=label
  return b
}
function modal(title){
  dialog.replaceChildren()
  button(el('h2',title,dialog),'',()=>dialog.close(),'x').ariaLabel='Close'
  dialog.showModal()
  render()
}
dialog.onclick=e=>{if(e.target===dialog && !dialog.matches(':hover')) dialog.close()}
function option(label,fn,symbol){
  const b=button(dialog,label,()=>{dialog.close();fn()},symbol)
  render()
  return b
}
function historyList(parent,items){
  parent.replaceChildren()
  if(!items.length) el('p',parent=== $('nav')?'No chats yet':'No matches',parent)
  for(const c of items){
    const row=el('div','',parent)
    if(c.id===current?.id)row.className='current'
    button(row,c.title,()=>openChat(c))
    button(row,'',()=>options(c),'ellipsis').ariaLabel='Options for '+c.title
  }
  render()
}
async function refresh(){
  chats=await api('chats')
  historyList($('nav'),chats)
}
function options(c){
  if(busy && current.id===c.id)return notice('Stop the reply before editing this chat.')
  modal('Chat options')
  if(!c.messages.length){el('p','Send a message to start a chat.',dialog);return}
  option('Rename',()=>{
    modal('Rename chat')
    const name=el('input','',dialog)
    name.value=c.title
    name.maxLength=100
    name.select()
    const save=option('Save',async()=>{
      if(!name.value.trim())return
      c.title=name.value.trim()
      await api('save',c)
      if(current.id===c.id)current.title=c.title
      await refresh()
    },'check')
    name.onkeydown=e=>{if(e.key==='Enter')save.click()}
  },'pencil')
  option('Export as text',()=>{
    const a=el('a')
    a.href=URL.createObjectURL(new Blob([c.messages.map(m=>(m.role==='user'?'You':'Nomi')+'\n'+m.content).join('\n\n')],{type:'text/plain'}))
    a.download='Nomi.txt'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  },'download')
  option('Delete',()=>{
    modal('Delete this chat?')
    el('p',c.title,dialog)
    option('Delete permanently',async()=>{
      if(current.id===c.id)openChat()
      await api('delete',{id:c.id})
      await refresh()
    },'trash-2')
  },'trash-2')
}
$('#more').onclick=()=>options(current)
$('#search').onclick=()=>{
  modal('Search chats')
  const q=el('input','',dialog), results=el('nav','',dialog)
  q.placeholder='Search titles and messages'
  q.oninput=()=>historyList(results,chats.filter(c=>[c.title,...c.messages.map(m=>m.content)].some(s=>s.toLowerCase().includes(q.value.toLowerCase()))))
  q.oninput()
  q.focus()
}
function message(m){
  const article=el('article','',log)
  article.className=m.role
  if(m.role==='assistant'){
    const bar=el('div','',article)
    bar.innerHTML='<span class="mark"></span><strong>Nomi</strong>'
    button(bar,'',()=>speak(m.content),'volume-2').title='Read aloud'
    button(bar,'',async()=>{await navigator.clipboard.writeText(m.content);notice('Copied')},'copy').title='Copy'
    render()
  }
  const content=el('span',m.content,article)
  log.scrollTop=log.scrollHeight
  return content
}
function openChat(c){
  stop()
  dialog.close()
  if(mobile())document.body.classList.add('closed')
  current=c||{id:crypto.randomUUID(),messages:[],title:''}
  $('main').classList.toggle('chat',!!c)
  log.replaceChildren()
  current.messages.forEach(message)
  input.value=''
  clearFile()
  update()
  historyList($('nav'),chats)
}
$('#fresh').onclick=()=>openChat()
function update(){
  input.style.height='auto'
  input.style.height=input.scrollHeight+'px'
  const active=busy||listening||speaking
  action.title=active?'Stop':input.value.trim()||attachment?'Send message':'Start voice chat'
  action.innerHTML=icon(active?'square':input.value.trim()||attachment?'arrow-up':'audio-lines')
  $('#mic').classList.toggle('active',!!listening)
  $('#model span').textContent=prefs.mode==='local'?config.model:'Nomi Demo'
  render()
}
input.oninput=update
input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}
}
document.onkeydown=e=>{
  if(e.key==='Escape'&&!dialog.open)stop()
  if(e.ctrlKey&&['k','i'].includes(e.key)){e.preventDefault();$(e.key==='i'?'#fresh':'#search').click()}
}
function clearFile(){
  attachment=''
  $('#file').value=''
  $('#attachment').hidden=true
}
$('#add').onclick=()=>$('#file').click()
$('#file').onchange=async()=>{
  const file=$('#file').files[0]
  if(!file)return
  if(file.size>64000||!file.name.match(/\.(txt|md|csv)$/i))return notice('Choose a TXT, MD or CSV file under 64 KB.')
  attachment='\n\n'+file.name+'\n'+await file.text()
  const box=$('#attachment')
  box.hidden=false
  box.replaceChildren()
  button(box,file.name,()=>{clearFile();update()},'x')
  update()
}
const ideas=['Create a study plan for ','Summarize these notes:\n','Brainstorm project ideas about ','Help me debug this code:\n']
function promptFor(i){input.value=ideas[i];input.focus();update()}
const chips=[...document.querySelectorAll('#ideas button')]
chips.forEach((b,i)=>b.onclick=()=>promptFor(i))
$('#tool').onclick=()=>{
  modal('Prompt tools')
  chips.forEach((b,i)=>option(b.textContent,()=>promptFor(i)))
}
$('#model').onclick=()=>{
  modal('Choose a model')
  option('Nomi Demo',()=>{prefs.mode='demo';update()},'message-circle')
  el('small','Built-in examples and simple commands',dialog)
  option(config.model,()=>{prefs.mode='local';update()},'cpu')
  el('small','Requires Ollama running on this computer',dialog)
}
function demo(text){
  if(/study plan/i.test(text)) return 'Try this 45-minute study session.\n\n1. Spend 5 minutes listing what you remember.\n2. Review the hardest topic for 15 minutes.\n3. Close your notes and practice for 20 minutes.\n4. Use the last 5 minutes to mark what needs more work tomorrow.'
  if(/summarize/i.test(text))return text.split('\n').slice(1).join(' ').trim().match(/[^.!?]+[.!?]?/g)?.slice(0,2).join('').slice(0,600)||'Paste your notes on the next line for a short extract.'
  if(/brainstorm/i.test(text))return 'Three project ideas to try\n\n• A flashcard app that repeats difficult questions\n• A calendar that finds gaps between classes\n• A voice-controlled revision timer'
  if(/code|debug/i.test(text))return 'Start by reproducing the error with the smallest input possible. Check the expected output against the actual result, then test one change at a time. Switch to a local model for a code review.'
  if(/\b(time|date|today)\b/i.test(text))return new Date().toLocaleString()
  if(/calendar/i.test(text))return 'Open Calendar in the sidebar to check your school schedule and Microsoft connection.'
  return 'Hi! I’m Nomi. In demo mode I can suggest a study plan, brainstorm project ideas or tell you the time. Choose a local model from the top menu for open-ended questions.'
}
async function send(auto=false){
  if(busy||listening)return
  const text=input.value.trim()+attachment
  if(!text)return
  stop()
  const c=current, task=busy=new AbortController()
  const user={role:'user',content:text}
  if(!c.title)c.title=text.trim().slice(0,52)
  c.messages.push(user)
  input.value=''
  clearFile()
  $('main').classList.add('chat')
  update()
  message(user)
  const answer={role:'assistant',content:''}
  const out=message(answer)
  out.textContent='…'
  function append(s){
    answer.content+=s
    out.textContent=answer.content
    log.scrollTop=log.scrollHeight
  }
  try{
    if(prefs.mode==='local'){
      const res=await fetch('/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(c),signal:task.signal})
      if(!res.ok)throw Error()
      let buffer=''
      for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
        const lines=(buffer+chunk).split('\n')
        buffer=lines.pop()
        for(const line of lines)if(line)append(JSON.parse(line).message?.content||'')
      }
      if(buffer)append(JSON.parse(buffer).message?.content||'')
      if(!answer.content)throw Error()
    }else{
      for(const part of demo(text).match(/\S+\s*/g)){
        if(task.signal.aborted)break
        append(part)
        await new Promise(resolve=>setTimeout(resolve,36))
      }
    }
  }catch{
    if(!task.signal.aborted)append(' Local model unavailable. Check Ollama and '+config.model+' or select Nomi Demo.')
  }finally{
    if(!answer.content)append('Stopped.')
    c.messages.push(answer)
    if(busy===task){
      busy=null
      if(auto&&!task.signal.aborted)speak(answer.content)
      update()
    }
    try{await api('save',c);await refresh()}catch{notice('Could not save chat. Export a copy from chat options.')}
  }
}

function stop(){
  busy?.abort()
  if(listening){const old=listening;listening=null;old.abort()}
  if(speaking){speaking=null;speechSynthesis.cancel()}
  input.placeholder='Ask Nomi anything...'
  update()
}
function speak(text){
  if(!window.speechSynthesis)return notice('Speech playback unavailable.')
  stop()
  const utterance=speaking=new SpeechSynthesisUtterance(text)
  utterance.onend=utterance.onerror=()=>{if(speaking===utterance){speaking=null;update()}}
  speechSynthesis.speak(utterance)
  update()
}
function listen(auto){
  stop()
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
  if(!Recognition)return notice('Speech recognition unavailable. Try Chrome or Edge.')
  if(!voice){
    modal('Enable browser voice?')
    el('p','Your browser may send audio to its speech service. The microphone button fills the draft. Voice chat sends one instruction and reads the reply aloud. Press Escape to interrupt.',dialog)
    option('Enable for this tab',()=>{voice=true;listen(auto)},'mic')
    return
  }
  const rec=listening=new Recognition()
  rec.lang=navigator.language
  rec.onresult=e=>{
    if(listening!==rec)return
    input.value+=(input.value?' ':'')+e.results[0][0].transcript
    listening=null
    input.placeholder='Ask Nomi anything...'
    update()
    if(auto)send(true)
  }
  rec.onerror=e=>{if(listening===rec)notice('Microphone error • '+e.error)}
  rec.onend=()=>{if(listening===rec){listening=null;input.placeholder='Ask Nomi anything...';update()}}
  input.placeholder='Listening…'
  try{rec.start();update()}catch{listening=null;stop();notice('Could not start microphone.')}
}
$('#mic').onclick=()=>listening?stop():listen(false)
action.onclick=()=>busy||listening||speaking?stop():input.value.trim()||attachment?send():listen(true)
let socket,wake=false
function connect(){
  socket=new WebSocket('ws://'+location.host+'/wake')
  socket.onmessage=e=>{
    if(wake&&e.data==='wake'&&!dialog.open&&!document.hidden&&!input.value&&!attachment)listen(true)
  }
  socket.onclose=()=>setTimeout(connect,3000)
}
connect()
$('#settings').onclick=()=>{
  modal('Settings')
  option('Switch theme',$('#theme').onclick,'sun-moon')
  option('Choose model',$('#model').onclick,'cpu')
  option('School calendar',()=>$('#calendar').click(),'calendar-days')
  const label=el('label','',dialog)
  const check=el('input','',label)
  check.type='checkbox'
  check.checked=wake
  check.onchange=()=>{wake=check.checked;voice=wake}
  label.append(' Allow voice wake for this tab')
  el('small','A local WebSocket wake signal can start your microphone while this tab is visible. Browser speech recognition may send audio to its provider.',dialog)
  el('p',socket.readyState===1?'Wake socket connected':'Wake socket reconnecting',dialog)
}
let auth
$('#calendar').onclick=async()=>{
  modal('School calendar')
  el('p',config.email||'Microsoft school account',dialog)
  if(!config.clientId){
    el('p','Microsoft is not connected. Add MS_CLIENT_ID to your local .env file and restart Nomi. Setup instructions are in README.md.',dialog)
    return
  }
  const status=el('p','Preparing sign-in…',dialog)
  try{
    if(!auth){
      const lib=el('script','',document.head)
      await new Promise((resolve,reject)=>{lib.onload=resolve;lib.onerror=reject;lib.src='/msal.js'})
      const client=new msal.PublicClientApplication({auth:{clientId:config.clientId,authority:'https://login.microsoftonline.com/organizations',redirectUri:location.origin+'/'},cache:{cacheLocation:'memoryStorage'}})
      await client.initialize()
      auth=client
    }
    if(!status.isConnected)return
    status.textContent='Read the next seven days from Microsoft Outlook.'
    const sign=button(dialog,'Sign in and load events',async()=>{
      sign.disabled=true
      try{
        const {accessToken}=await auth.loginPopup({scopes:['Calendars.ReadBasic'],loginHint:config.email})
        const now=Date.now()
        const query=new URLSearchParams({startDateTime:new Date(now).toISOString(),endDateTime:new Date(now+604800000).toISOString(),$select:'subject,start,isAllDay',$orderby:'start/dateTime',$top:'50'})
        const res=await fetch('https://graph.microsoft.com/v1.0/me/calendarView?'+query,{headers:{Authorization:'Bearer '+accessToken}})
        if(!res.ok)throw Error()
        const {value}=await res.json()
        if(!status.isConnected)return
        status.textContent=value.length?'Upcoming events':'No upcoming events this week.'
        for(const event of value){
          const date=new Date(event.start.dateTime+'Z')
          el('p',(event.isAllDay?date.toLocaleDateString():date.toLocaleString())+' · '+event.subject,dialog)
        }
        sign.remove()
      }catch{status.textContent='Unable to load events. Check sign-in and calendar permissions.';sign.disabled=false}
    },'calendar-days')
    render()
  }catch{status.textContent='Could not initialize Microsoft sign-in.'}
}
window.addEventListener('unhandledrejection',()=>notice('Action failed. Check the local server.'))
openChat()
await refresh()
