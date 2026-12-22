import {voiceControls} from './local-voice.js'
import {context,selectNotes,splitNotes,streamAnswer,transcript} from './session.js'
const $=s=>document.querySelector(s)
const field=$('textarea'),thread=$('#thread'),status=$('#status'),form=$('form')
const ask=$('#ask'),stop=$('#stop'),save=$('#save'),clear=$('#clear'),check=$('#check')
const voice=voiceControls(window,document,field)
const turns=[]
let active=null,ready=false,checking=false,loading=false,notes=null,config,refreshTimer
function el(tag,cls,text,parent){
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text)node.textContent=text
  parent.append(node)
  return node
}
function button(label,parent,action){
  const b=el('button','',label,parent)
  b.type='button'
  b.onclick=()=>action(b)
  return b
}
function update(){
  const busy=!!active
  ask.disabled=!ready||busy||loading||!field.value.trim()
  ask.hidden=busy
  stop.hidden=!busy
  save.disabled=busy||!turns.length
  clear.disabled=busy||loading
  $('#attach').disabled=busy||loading
  $('#remove').disabled=busy||loading
  $('#starters').hidden=$('#welcome').hidden=turns.length>0
  document.body.classList.toggle('chat',!!turns.length)
  field.rows=turns.length?1:2
  field.style.height='auto'
  field.style.height=field.scrollHeight+'px'
  field.placeholder=turns.length?'Ask a follow-up…':'Ask a question or add your notes…'
  $('#attached').hidden=!notes
  $('#attached span').textContent=notes?notes.name+' · '+notes.sections.length+(notes.sections.length===1?' section':' sections'):''
  for(const b of thread.querySelectorAll('[data-retry]'))b.disabled=busy||!ready||loading
}
function connection(mode,label){
  ready=mode==='ready'
  check.dataset.state=mode
  $('#state').textContent=label
  update()
}
async function health(){
  if(checking||active)return
  clearTimeout(refreshTimer)
  checking=true
  try{
    const read=async path=>{
      const response=await fetch(path,{signal:AbortSignal.timeout(10000)})
      if(!response.ok)throw Error()
      return response.json()
    }
    config=await read('/config')
    $('#model').textContent=(config.remote?'Desktop · ':'Local · ')+config.model
    const h=await read('/health')
    if(h.warming){
      connection('warming','Loading · '+Math.floor(h.elapsed/1000)+'s')
      status.textContent='Warming up Qwen. Draft a question while you wait.'
    }else{
      if(!h.models?.includes(config.model))throw Error()
      const wasReady=ready
      connection('ready','Ready')
      if(!wasReady&&!active)status.textContent=notes?'Notes attached. Review excerpts below each reply.':'Enter to send · Shift+Enter for a new line'
    }
  }catch{
    connection('offline','Reconnect')
    status.textContent='Connection lost. Your draft is here. Retrying…'
  }finally{
    checking=false
    if(!ready)refreshTimer=setTimeout(health,check.dataset.state==='warming'?1500:5000)
  }
}
function format(root,text){
  root.replaceChildren()
  // Render a limited Markdown subset using text nodes only.
  for(const [i,block] of text.split('```').entries()){
    if(i%2){el('pre','',block.replace(/^[\w+#-]*\n/,'').trimEnd(),root);continue}
    for(const s of block.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g)){
      if(s.startsWith('**')&&s.endsWith('**')&&s.length>4)el('strong','',s.slice(2,-2),root)
      else if(s.startsWith('`')&&s.endsWith('`')&&s.length>2)el('code','',s.slice(1,-1),root)
      else root.append(document.createTextNode(s))
    }
  }
}
function addTurn(turn){
  const article=el('article','','',thread)
  const question=el('div','question',turn.question,article)
  question.dir='auto'
  const sender=el('div','sender','',article)
  const img=el('img','','',sender);img.src='/white.png';img.alt=''
  sender.append('Nomi')
  const answer=el('div','answer dots','Thinking…',article)
  answer.dir='auto'
  return {article,answer}
}
function finish(turn,article,answer){
  answer.classList.remove('dots')
  format(answer,turn.answer)
  if(turn.refs.length){
    const details=el('details','','',article)
    el('summary','',turn.file+' · View supplied excerpts',details)
    turn.refs.forEach((ref,i)=>{
      el('b','','['+(i+1)+'] Section '+ref.id,details)
      el('p','',ref.text,details).dir='auto'
    })
  }
  const actions=el('div','actions','',article)
  if(turn.answer)button('Copy',actions,async b=>{
    try{await navigator.clipboard.writeText(turn.answer);b.textContent='Copied'}
    catch{b.textContent='Select text to copy'}
    setTimeout(()=>b.textContent='Copy',2000)
  })
  const retry=button(turn.state==='done'?'Regenerate':'Retry',actions,()=>{
    if(active||!ready||turns.at(-1)!==turn)return
    if(turn.state==='done'&&!confirm('Replace this reply with a new one?'))return
    turns.pop();article.remove()
    return send(turn.question,true)
  })
  retry.dataset.retry='1'
  const msg={stopped:'Stopped · Partial reply excluded',failed:'Connection interrupted · Retry',limited:'Length limit reached',done:turn.stats}
  el('span','',msg[turn.state],actions)
  $('#spoken').textContent=turn.answer
}
function nearEnd(){return document.documentElement.scrollHeight-window.innerHeight-window.scrollY<115}
function scrollEnd(){window.scrollTo(0,document.documentElement.scrollHeight)}
async function send(question,regenerate=false){
  if(!question||active||!ready||loading)return
  const refs=notes?selectNotes(notes.sections,question):[]
  const turn={question,refs,file:notes?.name??'',state:'working',answer:''}
  const messages=context(turns,question,!!refs.length)
  for(const b of thread.querySelectorAll('[data-retry]'))b.remove()
  if(!regenerate)field.value=''
  voice.setBusy(true)
  active=new AbortController()
  const {signal}=active
  turns.push(turn)
  const {article,answer}=addTurn(turn)
  const start=performance.now()
  let first
  update()
  scrollEnd()
  const count=(messages.length-1)/2
  status.textContent=count?'Using '+count+' recent '+(count===1?'exchange':'exchanges'):'Waiting for Nomi…'
  try{
    const response=await fetch('/generate',{method:'POST',signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:'session',temporary:true,messages,excerpts:refs.map(r=>r.text)})})
    const metrics=await streamAnswer(response,chunk=>{
      signal.throwIfAborted()
      const follow=nearEnd()
      if(!first){
        first=performance.now()
        answer.classList.remove('dots')
        answer.textContent=''
      }
      turn.answer+=chunk
      answer.append(document.createTextNode(chunk))
      if(follow)scrollEnd()
    })
    signal.throwIfAborted()
    turn.state=metrics.limited?'limited':'done'
    turn.stats=Math.round(first-start)+' ms to first text'+(metrics.speed?' · '+metrics.speed+' tok/s':'')
    status.textContent=metrics.limited?'Try asking for a shorter explanation.':'Enter to send · Shift+Enter for a new line'
  }catch{
    turn.state=signal.aborted?'stopped':'failed'
    status.textContent=signal.aborted?'Stopped. Retry or ask another question.':'Reply interrupted. Check the connection and retry.'
  }finally{
    const follow=nearEnd()
    finish(turn,article,answer)
    active=null
    voice.setBusy(false)
    update()
    if(follow)scrollEnd()
    if(turn.state==='failed')health()
  }
}
field.oninput=update
field.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
    e.preventDefault()
    if(!ask.disabled)form.requestSubmit()
  }
}
form.onsubmit=e=>{e.preventDefault();return send(field.value.trim())}
stop.onclick=()=>active?.abort()
window.addEventListener('keydown',e=>{if(e.key==='Escape')active?.abort()})
check.onclick=health
window.addEventListener('online',health)
for(const b of document.querySelectorAll('[data-prompt]'))b.onclick=()=>{
  if(field.value.trim()&&!confirm('Replace the current draft?'))return
  field.value=b.dataset.prompt;update();field.focus()
}
$('#attach').onclick=()=>$('#notes').click()
$('#notes').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file||active||loading)return
  loading=true
  update()
  try{
    if(!/\.(txt|md|csv)$/i.test(file.name)||file.size>1000000)throw Error('Choose a TXT, Markdown or CSV file up to 1 MB.')
    const sections=splitNotes(await file.text())
    notes={name:file.name,sections}
    status.textContent='Up to three excerpts will accompany each question.'
  }catch(err){status.textContent=err.message}
  finally{loading=false;update()}
}
$('#remove').onclick=()=>{notes=null;status.textContent='Notes detached. New chat clears earlier replies.';update()}
clear.onclick=()=>{
  if((turns.length||notes||field.value.trim())&&!confirm('Clear this temporary conversation, notes and draft?'))return
  notes=null;turns.length=0;thread.replaceChildren();field.value='';$('#spoken').textContent=''
  voice.setBusy(false)
  status.textContent='New temporary chat'
  update();field.focus()
}
save.onclick=()=>{
  const url=URL.createObjectURL(new Blob([transcript(turns)],{type:'text/markdown;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url;link.download='Nomi-'+new Date().toISOString().slice(0,10)+'.md';link.click()
  setTimeout(()=>URL.revokeObjectURL(url),2000)
}
update()
health()
