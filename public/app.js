import {marked} from '/marked.js'
import {workspace} from './study.js'
import {command,semantic} from './logic.js'
import {capture,extract} from './library.js'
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
let image='',lastStats={},followup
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
  if(followup)stop()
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
    button(row,c.title,()=>openChat(structuredClone(c)))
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
  option('Print or save PDF',()=>{openChat(c);window.print()},'printer')
  option('Branch conversation',()=>branch(c,c.messages.length),'git-branch')
  if(c.temporary){option('Discard temporary chat',()=>openChat(),'trash-2');return}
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
  const smart=button(dialog,'Semantic search',async()=>{
    if(!q.value.trim())return
    results.textContent='Searching with local embeddings…'
    try{
      const ranked=await semantic(chats.map(c=>({c,text:c.title+' '+c.messages.map(m=>m.content).join(' ')})),q.value,api)
      historyList(results,ranked.map(r=>r.c))
    }catch{results.textContent='Cannot reach '+config.embed+'. Type to use keyword search.'}
  },'sparkles')
  results.before(smart)
  q.oninput()
  q.focus()
}
function branch(c,count){
  const next=structuredClone(c)
  next.id=crypto.randomUUID()
  next.messages=next.messages.slice(0,count)
  next.title='Branch · '+c.title.slice(0,44)
  openChat(next)
  notice('New branch. Send a message to save it.')
}
function format(out,text){
  out.className='markdown'
  out.innerHTML=DOMPurify.sanitize(marked.parse(text),{
    ALLOWED_TAGS:['p','strong','em','blockquote','li','ol','ul','pre','code','table','thead','tbody','tr','th','td','h1','h2','h3','h4','hr','br','del'],
    ALLOWED_ATTR:[]
  })
  for(const code of out.querySelectorAll('pre code')){
    if(code.textContent.length<12000)hljs.highlightElement(code)
    const copy=button(code.parentElement,'Copy code',async()=>{await navigator.clipboard.writeText(code.textContent);notice('Copied')})
    code.before(copy)
  }
}
function message(m,index=current.messages.length-1){
  const article=el('article','',log)
  article.className=m.role
  if(m.role==='assistant'){
    const bar=el('div','',article)
    bar.className='bar'
    bar.innerHTML='<span class="mark"></span><strong>Nomi</strong>'
    button(bar,'',()=>speak(m.content),'volume-2').title='Read aloud'
    button(bar,'',async()=>{await navigator.clipboard.writeText(m.content);notice('Copied')},'copy').title='Copy'
    button(bar,'',()=>branch(current,index+1),'git-branch').title='Branch here'
    button(bar,'',()=>{
      if(busy||index<1)return
      const prompt=current.messages[index-1].content
      branch(current,index-1)
      input.value=prompt
      send()
    },'refresh-cw').title='Regenerate in new branch'
    button(bar,'',()=>artifact(m.content),'panel-right').title='Open reading panel'
    render()
  }
  const content=el('div',m.content,article)
  content.dir='auto'
  if(m.role==='assistant'&&m.content)format(content,m.content)
  if(m.role==='user'){
    button(article,'Edit in branch',()=>{branch(current,index);input.value=m.content;update();input.focus()})
  }
  log.scrollTop=log.scrollHeight
  return content
}
function openChat(c){
  stop()
  dialog.close()
  if(mobile())document.body.classList.add('closed')
  current=c||{id:crypto.randomUUID(),messages:[],title:''}
  $('main').classList.toggle('chat',!!current.messages.length)
  $('#private').classList.toggle('active',!!current.temporary)
  $('#private').title=current.temporary?'Leave temporary chat':'Start temporary chat'
  $('#intro h1').textContent=current.temporary?'Temporary chat':'How can I help you today?'
  log.replaceChildren()
  current.messages.forEach(message)
  input.value=''
  clearFile()
  update()
  historyList($('nav'),chats)
}
$('#fresh').onclick=()=>openChat()
$('#private').onclick=()=>openChat(current.temporary?null:{id:crypto.randomUUID(),temporary:true,messages:[],title:''})
function update(){
  input.style.height='auto'
  input.style.height=input.scrollHeight+'px'
  const active=busy||listening||speaking||followup
  $('#state').textContent=[current?.temporary?'Temporary':'',listening?'Listening':speaking?'Speaking':busy?'Thinking':followup?'Follow-up':''].filter(Boolean).join(' · ')
  action.title=active?'Stop':input.value.trim()||attachment||image?'Send message':'Start voice chat'
  action.innerHTML=icon(active?'square':input.value.trim()||attachment||image?'arrow-up':'audio-lines')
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
  image=''
  $('#file').value=''
  $('#attachment').hidden=true
}
$('#add').onclick=()=>$('#file').click()
function preview(name){
  const box=$('#attachment')
  box.hidden=false
  box.replaceChildren()
  if(image)el('img','',box).src=image
  button(box,name,()=>{clearFile();update()},'x')
  update()
}
async function attach(file){
  const chat=current
  try{
    if(!file||file.type.startsWith('image/')){
      const shot=await capture(file)
      if(chat!==current)return
      clearFile()
      image=shot
      preview('Image · local vision only')
    }else{
      const doc=await extract(file)
      if(chat!==current)return
      const content=doc.pages.map((p,i)=>'['+doc.text+' · '+doc.unit+' '+(i+1)+']\n'+p).join('\n')
      if(content.length>64000)return notice('Use Library to search this long document.')
      clearFile()
      attachment='\n\n'+content
      preview(doc.text)
    }
  }catch(e){notice(e.message)}
}
$('#file').onchange=()=>{if($('#file').files[0])attach($('#file').files[0])}
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();if(!dialog.open&&e.dataTransfer.files.length)attach(e.dataTransfer.files[0])}
const ideas=['Create a study plan for ','Summarize these notes:\n','Brainstorm project ideas about ','Help me debug this code:\n']
function promptFor(i){input.value=ideas[i];input.focus();update()}
const chips=[...document.querySelectorAll('#ideas button')]
chips.forEach((b,i)=>b.onclick=()=>promptFor(i))
$('#tool').onclick=()=>{
  modal('Prompt tools')
  option('Capture one screen frame',()=>attach(),'monitor')
  option('Search documents',desk.library,'library')
  option('Daily briefing',desk.briefing,'sunrise')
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
  const text=(input.value.trim()||(image?'Explain this image.':''))+attachment
  if(!text)return
  if(image&&prefs.mode!=='local')return notice('Choose the local model to analyze an image.')
  const requested=!attachment&&!image&&!current.temporary&&command(text)
  if(requested)return desk.edit(requested,()=>{input.value='';update();notice('Saved')})
  if(!attachment&&!image&&!current.temporary&&/^\/?(briefing|daily briefing)$/i.test(text))return desk.briefing()
  stop()
  const shot=image.split(',')[1]
  const started=performance.now(),local=prefs.mode==='local'
  const stats={mode:local?(shot?config.vision:config.model):'Demo'}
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
  const out=message(answer,c.messages.length)
  out.textContent='…'
  function append(s){
    if(s&&!stats.first)stats.first=Math.round(performance.now()-started)
    answer.content+=s
    out.textContent=answer.content
    log.scrollTop=log.scrollHeight
  }
  function consume(line){
    const part=JSON.parse(line)
    if(part.error)throw Error()
    if(part.eval_duration)stats.speed=(part.eval_count*1e9/part.eval_duration).toFixed(1)
    append(part.message?.content||'')
  }
  try{
    if(!c.temporary)await api('save',c)
    if(local){
      const res=await fetch('/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...c,image:shot}),signal:task.signal})
      if(!res.ok)throw Error()
      let buffer=''
      for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
        const lines=(buffer+chunk).split('\n')
        buffer=lines.pop()
        for(const line of lines)if(line)consume(line)
      }
      if(buffer)consume(buffer)
      if(!answer.content)throw Error()
    }else{
      for(const part of demo(text).match(/\S+\s*/g)){
        if(task.signal.aborted)break
        append(part)
        await new Promise(resolve=>setTimeout(resolve,36))
      }
    }
  }catch{
    if(!task.signal.aborted)append(' Request failed. Check the server, conversation size and local model settings.')
  }finally{
    if(!answer.content)append('Stopped.')
    lastStats={...stats,total:Math.round(performance.now()-started)}
    c.messages.push(answer)
    format(out,answer.content)
    if(busy===task){
      busy=null
      if(auto&&!task.signal.aborted)speak(answer.content,true)
      update()
    }
    if(!c.temporary)try{
      await api('save',c)
      await refresh()
      if(local&&stats.first&&c.messages.length===2&&!task.signal.aborted){
        api('title',c).then(async()=>{
          await refresh()
          const saved=chats.find(x=>x.id===c.id)
          if(saved&&current.id===c.id)current.title=saved.title
        }).catch(()=>{})
      }
    }catch{notice('Could not save chat. Export a copy from chat options.')}
  }
}

function stop(){
  clearTimeout(followup)
  followup=null
  busy?.abort()
  if(listening){const old=listening;listening=null;old.abort()}
  if(speaking){speaking=null;speechSynthesis.cancel()}
  input.placeholder='Ask Nomi anything...'
  update()
}
function speak(text,auto=false){
  if(!window.speechSynthesis)return notice('Speech playback unavailable.')
  stop()
  const utterance=speaking=new SpeechSynthesisUtterance(text)
  utterance.lang=prefs.language||(/[؀-ۿ]/.test(text)?'ar-MA':navigator.language)
  utterance.rate=Number(prefs.rate||1)
  utterance.volume=Number(prefs.volume||1)
  utterance.onend=utterance.onerror=e=>{
    if(speaking!==utterance)return
    speaking=null
    if(auto&&continuous&&e.type==='end')followup=setTimeout(()=>{
      followup=null
      if(!document.hidden&&!dialog.open&&!input.value&&!attachment&&!image)listen(true)
      else update()
    },900)
    update()
  }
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
  rec.lang=prefs.language||navigator.language
  rec.interimResults=true
  rec.onresult=e=>{
    if(listening!==rec)return
    const result=e.results[e.resultIndex]
    if(!result.isFinal){input.placeholder=result[0].transcript;return}
    input.value+=(input.value?' ':'')+result[0].transcript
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
action.onclick=()=>busy||listening||speaking||followup?stop():input.value.trim()||attachment||image?send():listen(true)
let socket,wake=false,continuous=false
function connect(){
  socket=new WebSocket('ws://'+location.host+'/wake')
  socket.onmessage=e=>{
    if(wake&&e.data==='wake'&&!dialog.open&&!document.hidden&&!input.value&&!attachment&&!image)listen(true)
  }
  socket.onclose=()=>setTimeout(connect,3000)
}
connect()
$('#settings').onclick=()=>{
  modal('Settings')
  option('Switch theme',$('#theme').onclick,'sun-moon')
  option('Choose model',$('#model').onclick,'cpu')
  option('Voice preferences',voiceSettings,'audio-lines')
  option('System health & performance',health,'activity')
  option('Study desk',desk.home,'graduation-cap')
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
        const query=new URLSearchParams({startDateTime:new Date(now).toISOString(),endDateTime:new Date(now+604800000).toISOString(),$select:'subject,start,end,isAllDay',$orderby:'start/dateTime',$top:'50'})
        const res=await fetch('https://graph.microsoft.com/v1.0/me/calendarView?'+query,{headers:{Authorization:'Bearer '+accessToken}})
        if(!res.ok)throw Error()
        const data=await res.json()
        const {value}=data
        desk.setEvents(data['@odata.nextLink']?null:value.map(e=>({title:e.subject,from:Date.parse(e.start.dateTime+'Z'),to:Date.parse(e.end.dateTime+'Z')})))
        if(!status.isConnected)return
        status.textContent=value.length?'Upcoming events':'No upcoming events this week.'
        for(const event of value){
          const date=new Date(event.start.dateTime+'Z')
          el('p',(event.isAllDay?date.toLocaleDateString():date.toLocaleString())+' · '+event.subject,dialog)
        }
        sign.remove()
        if(!data['@odata.nextLink'])option('Plan study time',desk.briefing,'clock')
      }catch{status.textContent='Unable to load events. Check sign-in and calendar permissions.';sign.disabled=false}
    },'calendar-days')
    render()
  }catch{status.textContent='Could not initialize Microsoft sign-in.'}
}
window.addEventListener('unhandledrejection',()=>notice('Action failed. Check the local server.'))
const desk=workspace({api,el,dialog,modal,button,option,notice,render,draft:(prompt,source)=>{
  if(mobile())document.body.classList.add('closed')
  clearFile()
  input.value=prompt
  attachment='\n\n'+source
  preview('Source passages')
  input.focus()
}})
$('#study').onclick=desk.home
$('#library').onclick=desk.library
function artifact(text){
  modal('Reading panel')
  dialog.classList.add('wide')
  dialog.addEventListener('close',()=>dialog.classList.remove('wide'),{once:true})
  format(el('div','',dialog),text)
}
function voiceSettings(){
  modal('Voice preferences')
  const select=el('select','',el('label','Speech language ',dialog))
  for(const [value,name] of Object.entries({'':'Browser default','en-US':'English','fr-FR':'Français','ar-MA':'العربية (المغرب)'})){
    el('option',name,select).value=value
  }
  select.value=prefs.language||''
  select.onchange=()=>{prefs.language=select.value}
  for(const key of ['rate','volume']){
    const label=el('label','',dialog)
    const caption=el('span','',label)
    const slider=el('input','',label)
    Object.assign(slider,{type:'range',min:key==='rate'?0.5:0,max:key==='rate'?2:1,step:0.1,value:prefs[key]||1})
    slider.oninput=()=>{caption.textContent='Speech '+key+' · '+slider.value;prefs[key]=slider.value}
    slider.oninput()
  }
  const wrap=el('label','',dialog)
  const check=el('input','',wrap)
  check.type='checkbox'
  check.checked=continuous
  check.onchange=()=>{continuous=check.checked}
  wrap.append(' Listen again after each voice reply in this tab')
  el('small','Press Stop or Escape to interrupt. Your browser may process speech online.',dialog)
}
function health(){
  modal('System health')
  const panel=el('div','',dialog)
  async function poll(){
    if(!panel.isConnected||!dialog.open)return
    try{
      const h=await api('health')
      const gb=n=>(n/2**30).toFixed(1)
      panel.replaceChildren()
      const rows={
        'WebSocket':socket.readyState===1?'Connected':'Reconnecting',
        'SQLite':h.db+' chats',
        'System RAM':gb(h.ram-h.free)+' / '+gb(h.ram)+' GB',
        'Server memory':Math.round(h.rss/2**20)+' MB',
        'Ollama':h.models?.join(', ')??'Unavailable',
        'Last response':lastStats.mode,
        'First text':lastStats.first&&lastStats.first+' ms',
        'Duration':lastStats.total&&lastStats.total+' ms',
        'Generation':lastStats.speed&&lastStats.speed+' tokens/s'
      }
      for(const [name,value] of Object.entries(rows)){
        const row=el('p','',panel)
        el('strong',name+'  ',row)
        row.append(value||'—')
      }
    }catch{panel.textContent='Server disconnected'}
    setTimeout(poll,3000)
  }
  poll()
}
openChat()
await refresh()
if(chats[0]?.messages.at(-1)?.role==='user'){
  const interrupted=chats[0]
  modal('Unfinished message')
  el('p',interrupted.title,dialog)
  option('Recover draft',()=>{
    const draft=structuredClone(interrupted)
    const prompt=draft.messages.pop()
    openChat(draft)
    input.value=prompt.content
    update()
  },'rotate-ccw')
}
