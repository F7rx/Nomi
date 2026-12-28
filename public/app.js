import {drawPlayback,followLevel,enableAudio,neuralSynth,voiceChoices,loadCue,playCue} from './neural.js'
import {languages,replyLocale,voiceCommand,speechStream,metrics,context} from './live.js'
import {whisperTurn,watchReply,wakeLoop,pack,practiceWake,pauseRequest} from './wake.js'
import {localRecognizer,localVoices} from './local-voice.js'
import {studio} from './studio.js'
import {cloudFailure} from './hub.js'
import {createPipeline} from './pipeline.js'
import {audioDesk,speechInput} from './audio-desk.js'
import {marked} from '/marked.js'
import {workspace} from './study.js'
import {memoryRequest,command,semantic,chatDrafts,searchChats,tabHistory} from './logic.js'
import {capture,extract} from './library.js'
import {pluginStore,pluginPanel,slashMenu,expand} from './plugins.js'
import {libraryPanel,without} from './storage.js'
const present=window.location.pathname==='/present'
const $=s=>document.querySelector(s)
const el=(tag,text,parent)=>{
  const item=document.createElement(tag)
  item.textContent=text
  parent?.append(item)
  return item
}
const icon=name=>'<i data-lucide="'+name+'"></i>'
function render(root=document){
  lucide.createIcons({root})
  // Keep Lucide from rebuilding existing icons in long conversations.
  for(const svg of root.querySelectorAll('svg[data-lucide]'))svg.removeAttribute('data-lucide')
}
const dialog=$('dialog'), input=$('textarea'), log=$('#log'), action=$('#action')
const prefs=Object.create(null)
const stored=window.localStorage
for(const k of ['theme','effects','language','volume','rate','voiceName'])Object.defineProperty(prefs,k,{get:()=>stored[k],set:v=>{stored[k]=v}})
const mobile=()=>matchMedia('(max-width:800px)').matches
let chats=[], current, busy, attachment='', timer, listening, speaking, voice=false
// A voice chat works like a call: it keeps listening after each answer until the
// student ends it, and a new question can cut into the answer.
let interruptVoiceChat=(()=>{try{return localStorage.nomiBargeIn!=='off'}catch{return true}})(),replyMic=null
let call=false,quietTurns=0,awake=false
let image='',lastStats={},followup
let attachmentName='',readingFile=null
const drafts=chatDrafts()
const unsavedBranches=new Map()
const hasDraft=()=>!!(input.value||attachment||image||readingFile)
const nearBottom=()=>log.scrollHeight-log.scrollTop-log.clientHeight<64
const latest=$('#latest')
const updateLatest=()=>{latest.hidden=nearBottom()}
function jumpToEnd(){
  log.scrollTop=log.scrollHeight
  updateLatest()
}
latest.onclick=jumpToEnd
log.addEventListener('scroll',updateLatest,{passive:true})
new ResizeObserver(updateLatest).observe(log)
// Chats of a presentation live in this tab. They survive a reload and are gone when
// the tab closes, so they never mix with the saved chats on this computer.
const tabChats=present?tabHistory(window.sessionStorage):null
async function api(path,data){
  if(tabChats&&Object.hasOwn(tabChats,path))return tabChats[path](data)
  const res=await fetch('/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  if(!res.ok) throw Error('Request failed')
  return res.json()
}
const config=await api('config')
// Photos go to the local database, or stay in this tab during a presentation.
const photoKey='nomiPhoto-',shownPhotos=new Map()
const keepPhotos={get:()=>stored.nomiKeepPhotos!=='off',set:on=>{stored.nomiKeepPhotos=on?'on':'off'}}
const photoSource=id=>shownPhotos.get(id)??(present?window.sessionStorage.getItem(photoKey+id):'/photo/'+id)
async function keepPhoto(id,shot){
  if(!present)return api('photo',{id,image:shot})
  // The tab has little room, so it keeps a small copy.
  const picture=await createImageBitmap(await (await fetch('data:image/jpeg;base64,'+shot)).blob())
  const scale=Math.min(1,480/Math.max(picture.width,picture.height)),small=document.createElement('canvas')
  small.width=picture.width*scale;small.height=picture.height*scale
  small.getContext('2d').drawImage(picture,0,0,small.width,small.height)
  window.sessionStorage.setItem(photoKey+id,small.toDataURL('image/jpeg',.75))
}
function dropTabPhotos(){
  const kept=JSON.stringify(tabChats?.chats()??[])
  for(const key of Object.keys(window.sessionStorage))if(key.startsWith(photoKey)&&!kept.includes(key.slice(photoKey.length)))window.sessionStorage.removeItem(key)
}
const plugins=pluginStore(window.localStorage)
const student=config.services?await import('./student.js'):null
if(student&&config.vad)import('./vad.js').then(vad=>vad.loadVoiceModel())
function showService(article,service){
 if(!student||!service)return
 const save=current.temporary||present?null:text=>desk.edit({kind:'task',text},()=>notice('Study task saved.'))
 return student.evidence(article,service,save)
}
const playbackLanguage=()=>prefs.language||(config.kokoro?'en-US':navigator.language)
const availableVoices=lang=>voiceChoices(config,lang,localVoices(window.speechSynthesis,lang))
const selectedVoice=voices=>voices.find(v=>v.name===prefs.voiceName)||voices[0]
if(config.kokoro){
  const unlock=()=>enableAudio()
  document.addEventListener('pointerdown',unlock,{once:true})
  document.addEventListener('keydown',unlock,{once:true})
}
document.body.classList.toggle('present',present)
document.body.classList.toggle('calm',prefs.effects==='off')
const connection=$('#connection')
let offline=false,needsModel=false,checking=false,nextCheck
async function checkLink(){
  if(checking)return
  clearTimeout(nextCheck)
  if(document.hidden){nextCheck=setTimeout(checkLink,10000);return}
  checking=true
  const start=performance.now()
  let h
  try{
    const r=await fetch('/health',{signal:AbortSignal.timeout(10000)})
    if(r.ok)h=await r.json()
  }catch{}
  const elapsed=Math.round(performance.now()-start)
  const wasOffline=offline
  if(h&&warming!==!!h.warming){
    warming=!!h.warming
    update()
  }
  needsModel=!!h?.setup
  if(h&&config.hub&&'model' in h&&h.model!==engine.model)studioPanel.sync()
  offline=!h?.warming&&(!h||(!config.hybrid&&!needsModel&&!h?.models?.includes(engine.model)))
  connection.dataset.state=offline?'offline':h?.warming?'warming':needsModel&&!cloudOnly()?'warming':'online'
  connection.textContent=offline?'Offline · Retry':h?.warming?'Warming up':needsModel&&!cloudOnly()?'No model yet':(cloudOnly()?'Cloud':config.hybrid?'Server':config.remote?'Desktop':'Local')+' · '+elapsed+' ms'
  $('#model').dataset.connection=connection.dataset.state
  connection.title=offline?'Check the model connection again':'Model check took '+elapsed+' ms. Click to refresh.'
  if(wasOffline!==offline){
    if(offline&&!cloudOnly()){wake.disable();stop(false)}
    if(!offline)watchPower()
    update()
    if(!offline)notice(hasDraft()?'Reconnected. Your draft is ready to send.':'Model reconnected.')
  }
  checking=false
  nextCheck=setTimeout(checkLink,offline?4000:20000)
}
connection.onclick=checkLink
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkLink()})
$('#present').onclick=()=>{
  if(busy)return notice('Wait for this reply or press Stop before presenting.')
  wake.disable()
  stop()
  window.open('/present','_blank','noopener')
}
$('#fullscreen').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{notice('Use F11 for full screen.')}
}
$('#resetDemo').onclick=()=>{
  if(busy)return notice('Stop the current reply first.')
  if(chats.length||current.messages.length||input.value||attachment){
    modal('Clear this presentation?')
    el('p','This removes the chats in this tab.',dialog)
    option('Clear and start again',async()=>{tabChats?.clear();dropTabPhotos();drafts.clear();openChat(null,true);await refresh()},'rotate-ccw')
  }else openChat()
}

let warming=config.warming
async function pollWarmup(){
  if(!warming)return
  try{
    const health=await api('health')
    warming=!!health.warming
    update()
  }catch{ $('#state').textContent='Reconnecting…' }
  if(warming)setTimeout(pollWarmup,1500)
}
const account=config.email.split('@')[0]||'Local user'
$('#account').textContent=present?'':config.email||account
$('#avatar').textContent=present?'':account.split(/[. ]/).map(x=>x[0]).join('').slice(0,2).toUpperCase()
// On a computer the sidebar stays open until the student closes it, and that choice is
// remembered. On a phone it is a drawer.
const sidebarOpen=()=>!mobile()&&stored.nomiSidebar!=='closed'
function sidebar(open){
  document.body.classList.toggle('closed',!open)
  $('#sidebar').inert=!open
  $('main').inert=mobile()&&open
  $('#expand').setAttribute('aria-expanded',String(open))
}
sidebar(sidebarOpen())
matchMedia('(max-width:800px)').addEventListener('change',()=>sidebar(sidebarOpen()))
function toggleSidebar(open){
  if(!mobile())stored.nomiSidebar=open?'open':'closed'
  sidebar(open)
  $(open?'#collapse':'#expand').focus()
}
$('#expand').onclick=()=>toggleSidebar(true)
$('#collapse').onclick=$('#shade').onclick=()=>toggleSidebar(false)
function theme(){
  const light=prefs.theme==='light'
  document.body.classList.toggle('light',light)
  $('#theme').innerHTML=icon(light?'moon':'sun')
  $('#theme').title=light?'Use dark theme':'Use light theme'
  render()
}
$('#theme').onclick=()=>{
  const swap=()=>{
    prefs.theme=prefs.theme==='light'?'dark':'light'
    theme()
    if(reduceMotion.matches&&phase)drawVoice(performance.now())
  }
  if(!document.startViewTransition||reduceMotion.matches||prefs.effects==='off')return swap()
  // The new theme spreads from the switch.
  const {left,top,width,height}=$('#theme').getBoundingClientRect()
  const x=left+width/2,y=top+height/2,reach=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))
  document.startViewTransition(swap).ready.then(()=>document.documentElement.animate(
    {clipPath:['circle(0 at '+x+'px '+y+'px)','circle('+reach+'px at '+x+'px '+y+'px)']},
    {duration:560,easing:'cubic-bezier(.4,.1,.2,1)',pseudoElement:'::view-transition-new(root)'})).catch(()=>{})
}
theme()
// The same voice graphic follows the interaction from the welcome view into the chat.
const scene=document.createElement('div')
scene.id='voiceScene'
scene.hidden=true
scene.innerHTML='<canvas aria-hidden="true"></canvas><span class="mark" aria-hidden="true"></span><div role="status"></div>'
$('#intro').before(scene)
const surface=scene.querySelector('canvas'),pen=surface.getContext('2d')
const reduceMotion=matchMedia('(prefers-reduced-motion:reduce)')
// The original ribbon rests behind the logo and reacts to typing. Stop drawing
// when it's offscreen, a panel covers it, or the voice visualizer takes over.
function welcomeWave(canvas){
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  let visible=false,animation,last=0,pulse=0,pointer=0,drift=0
  function draw(now){
    if(!reduceMotion.matches){
      animation=requestAnimationFrame(draw)
      if(now-last<40)return
    }
    last=now
    const width=canvas.clientWidth,height=canvas.clientHeight
    if(!width||!height)return
    const d=Math.min(2,devicePixelRatio||1)
    if(canvas.width!==Math.round(width*d)||canvas.height!==Math.round(height*d)){
      canvas.width=Math.round(width*d)
      canvas.height=Math.round(height*d)
    }
    ctx.setTransform(d,0,0,d,0,0)
    ctx.clearRect(0,0,width,height)
    const t=reduceMotion.matches?0:now/1850
    pulse*=.89
    drift+=(pointer-drift)*.07
    const amplitude=height*(.37+(reduceMotion.matches?0:pulse*.09))
    const light=document.body.classList.contains('light')
    const bands=38
    // A soft fold passes along a mesh of strands. The centre stays clear for the mark.
    const ink=ctx.createLinearGradient(0,0,width,0)
    for(const [offset,color] of [[0,'98 108 130'],[.25,'199 213 232'],[.45,'245 248 255'],[.55,'252 252 255'],[.75,'196 209 232'],[1,'113 121 136']]){
      ink.addColorStop(offset,light?'rgb(44 54 73)':'rgb('+color+')')
    }
    ctx.strokeStyle=ink
    const angle=t*.86+drift*.28
    for(let band=0;band<bands;band++){
      const f=band/(bands-1)
      const edge=Math.pow(Math.abs(2*f-1),5)
      ctx.globalAlpha=(light ? .09 : .13)+edge*.36
      ctx.lineWidth=.62+edge*.44
      ctx.beginPath()
      for(let i=0;i<=240;i++){
        const x=i/120-1
        const envelope=Math.sin(Math.PI*x)**2
        const fold=Math.sin(x*9.2+angle+f*3.5)
        const twist=Math.sin(x*16.8-t*.55+f*2.75)
        const wave=fold*(.66+.25*Math.cos(x*7+angle))+.28*twist
        const y=amplitude*(envelope*wave+.12*Math.sin(x*9-t*.52+f*2.6))
        ctx.lineTo(width*i/240,height/2+y)
      }
      ctx.stroke()
    }
  }
  function sync(){
    cancelAnimationFrame(animation)
    if(visible&&!document.hidden&&!dialog.open)draw(performance.now())
  }
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(canvas)
  new ResizeObserver(sync).observe(canvas)
  new MutationObserver(sync).observe(dialog,{attributes:true,attributeFilter:['open']})
  document.addEventListener('visibilitychange',sync)
  reduceMotion.addEventListener('change',sync)
  new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']})
  input.addEventListener('input',()=>{pulse=1})
  canvas.onpointermove=e=>{pointer=e.offsetX/canvas.clientWidth*2-1}
  canvas.onpointerleave=()=>{pointer=0}
}
welcomeWave($('.art canvas'))
let phase='',frame,phaseStart=0,energy=0,lastDraw=0
function voiceMotion(){
  const state=document.body.dataset.wake
  const next=document.hidden||dialog.open?'':call&&followup?'Listening':speaking?.waitingForTranscript||speaking?.held?'Listening':speaking?.started?'Speaking':speaking?.playing?'Preparing voice':
    listening?(['Transcribing','Playing sample','Reading audio'].includes(listening.label)?listening.label:'Listening'):
    state==='Transcribing'?'Transcribing':state==='Mhm?'?'Mhm?':state==='Hearing'?'Listening':state==='Ask now'?'Ask away':
    state==='Follow-up'||state==='Get ready'?'Your turn':
    (busy?.handsFree||speaking||call&&busy)&&!busy?.signal.aborted?'Thinking':''
  const label=scene.querySelector('div')
  const hint=next==='Speaking'&&(state==='Speaking'||replyMic)?'Speaking · interrupt anytime':call&&next==='Listening'?(quietTurns?'Still listening. Ask when you are ready':'Listening · just talk'):next==='Your turn'?'Listening for your next question':next
  if(label.textContent!==hint)label.textContent=hint
  if(phase===next)return
  const entering=!phase
  const pinned=log.scrollHeight-log.scrollTop-log.clientHeight<64
  phase=next
  scene.hidden=!phase
  document.body.dataset.voice=phase
  cancelAnimationFrame(frame)
  if(phase){
    const now=performance.now()
    if(entering){phaseStart=now;energy=0;lastDraw=0}
    drawVoice(now)
  }
  if(pinned)log.scrollTop=log.scrollHeight
}
function drawVoice(now){
  if(!phase||document.hidden)return
  const still=reduceMotion.matches
  if(!still){
    frame=requestAnimationFrame(drawVoice)
    if(now!==phaseStart&&now-lastDraw<(phase==='Speaking'?14:30))return
  }
  const delta=Math.min(100,Math.max(0,now-lastDraw))
  lastDraw=now
  const w=surface.clientWidth,h=surface.clientHeight,d=Math.min(2,window.devicePixelRatio||1)
  if(!w||!h||!pen)return
  if(surface.width!==Math.round(w*d)||surface.height!==Math.round(h*d)){
    surface.width=Math.round(w*d);surface.height=Math.round(h*d)
  }
  const t=still?1:(now-phaseStart)/1000
  const talk=phase==='Speaking',think=phase==='Thinking'||phase==='Transcribing'||phase==='Preparing voice'
  const meter=document.body.style.getPropertyValue(talk?'--level':'--mic-level')
  const target=meter?Number(meter):talk&&speaking?.neural?0:.29+.18*Math.sin(t*(think?4:6))
  energy=still ? .35 : followLevel(energy,target,delta)
  const r=Math.min(h*.3,w*.093),half=w/2,flash=still?0:Math.exp(-t*3.8)
  const light=document.body.classList.contains('light')
  const colors=light?['#000000','#404040','#676767']:['#ffffff','#d7d7d7','#b2b2b2']
  const accent=think?colors[1]:colors[0]
  pen.setTransform(d,0,0,d,half*d,h*d/2)
  if(talk)return drawPlayback(pen,{half,h,r,t,energy,light})
  const glow=pen.createRadialGradient(0,0,r*.24,0,0,Math.min(r*2.7,h/2))
  glow.addColorStop(0,accent+'57');glow.addColorStop(.55,colors[1]+'19');glow.addColorStop(1,colors[1]+'00')
  pen.clearRect(-half,-h/2,w,h)
  pen.fillStyle=glow
  pen.fillRect(-half,-h/2,w,h)
  pen.lineCap='round'
  for(const side of [-1,1]){
    const g=pen.createLinearGradient(side*r,0,side*half,0)
    g.addColorStop(0,accent+'00');g.addColorStop(.14,accent);g.addColorStop(.52,colors[1]);g.addColorStop(1,colors[2]+'00')
    pen.strokeStyle=g
    for(let band=0;band<17;band++){
      const f=band/16
      pen.globalAlpha=.12+.44*Math.pow(1-f,2)
      pen.lineWidth=band===0?1.5:.85
      pen.beginPath()
      for(let x=0;x<=120;x++){
        const u=x/120,angle=u*10-t*(think?3:2.4)+f*2.6+side*.6
        const height=h*(.15+.28*energy+flash*.21)*Math.pow(Math.sin(Math.PI*u),1.2)
        const y=height*(Math.sin(angle)*.76+Math.sin(1.85*angle+side*t*.6)*.24)
        pen.lineTo(side*(r+(half-r)*u),y)
      }
      pen.stroke()
    }
  }
  pen.strokeStyle=accent
  if(flash>.01){pen.globalAlpha=flash;pen.lineWidth=1.5;pen.beginPath();pen.arc(0,0,r*(.88+t*1.55),0,2*Math.PI);pen.stroke()}
  for(let i=0;i<9;i++){
    const f=i/9
    pen.globalAlpha=.27+.35*(1-f)
    pen.lineWidth=i?1:1.6
    pen.strokeStyle=i%3===0?colors[1]:accent
    pen.beginPath()
    for(let j=0;j<=96;j++){
      const a=j*Math.PI/48
      const radius=r*(1+f*.26+energy*.10+(.046+energy*.08)*Math.sin(3*a+t*3+f*4)+.04*Math.cos(5*a-t*2))
      pen.lineTo(radius*Math.cos(a),radius*Math.sin(a))
    }
    pen.stroke()
  }
  pen.globalAlpha=1
}
document.addEventListener('visibilitychange',voiceMotion)
dialog.addEventListener('close',voiceMotion)
reduceMotion.addEventListener('change',()=>{cancelAnimationFrame(frame);drawVoice(performance.now())})
new ResizeObserver(()=>{if(phase&&reduceMotion.matches)drawVoice(performance.now())}).observe(scene)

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
  releaseReplyMic()
  if(followup||call)stop()
  dialog.replaceChildren()
  dialog.classList.remove('shelf')
  const heading=el('h2','',dialog)
  el('span',title,heading).id='dialogTitle'
  button(heading,'',()=>dialog.close(),'x').ariaLabel='Close'
  dialog.showModal()
  dialog.scrollTop=0
  wake.sync()
  voiceMotion()
  render()
}
dialog.onclick=e=>{if(e.target===dialog && !dialog.matches(':hover')) dialog.close()}
function option(label,fn,symbol){
  const b=button(dialog,label,()=>{dialog.close();fn()},symbol)
  render()
  return b
}
/** The picture beside a chat shows what its last answer was about. */
function topicIcon(c){
  const kind=c.messages.findLast(m=>m.service)?.service.kind
  return {quote:'calculator',lookup:'package-check',hours:'clock',ticket:'ticket',handoff:'shield-alert',policy:'book-open',plan:'graduation-cap'}[kind]??(c.messages.some(m=>m.hadImage)?'image':'message-circle')
}
const findChat=id=>id===current.id?current:unsavedBranches.get(id)||chats.find(chat=>chat.id===id)
/** Open a chat, and show one of its messages. */
function goTo(id,index){
  const show=()=>{
    if(index===undefined)return
    const match=log.children[index]
    match?.scrollIntoView({block:'center'})
    match?.classList.add('match')
    setTimeout(()=>match?.classList.remove('match'),2500)
  }
  if(id===current?.id){
    dialog.close()
    if(mobile())sidebar(false)
    return show()
  }
  const chat=findChat(id)
  if(chat)navigate(structuredClone(chat),show)
  else notice('This chat is no longer available.')
}
function historyList(parent,items){
  parent.replaceChildren()
  if(!items.length) el('p',parent===$('#history')?'No chats yet':'No matching chats',parent)
  for(const {chat:c,index,snippet} of items){
    const latestChat=()=>findChat(c.id)
    const row=el('div','',parent)
    row.dataset.chat=c.id
    if(c.id===current?.id)row.className='current'
    const open=button(row,c.title,()=>goTo(c.id,index))
    if(parent.id==='history'){
      open.title=c.title
      open.dir='auto'
      open.insertAdjacentHTML('afterbegin',icon(topicIcon(c)))
    }
    if(snippet)el('small',snippet,open)
    if(drafts.has(c.id))el('span','Draft',row).className='draft-tag'
    if(c.id===current?.id)open.setAttribute('aria-current','page')
    button(row,'',()=>options(latestChat()),'ellipsis').ariaLabel='Options for '+c.title
  }
  render()
}
function recentChats(){
  $('#chatCount').textContent=chats.length
  $('#chatCount').hidden=!chats.length
  historyList($('#history'),[...unsavedBranches.values(),...chats].map(chat=>({chat})))
}
let refreshNumber=0
async function refresh(){
  const number=++refreshNumber
  const saved=await api('chats')
  if(number!==refreshNumber)return
  chats=saved
  recentChats()
}
function effectsOption(){
  option(prefs.effects==='off'?'Turn on animated effects':'Turn off animated effects',()=>{
    prefs.effects=prefs.effects==='off'?'on':'off'
    document.body.classList.toggle('calm',prefs.effects==='off')
  },'waves')
}
function options(c){
  if(!c)return notice('This chat is no longer available.')
  if(busy && current.id===c.id)return notice('Stop the reply before editing this chat.')
  modal('Chat options')
  if(c.branch&&!c.temporary){
    option('Discard branch draft',()=>{
      modal('Discard this branch?')
      el('p','The original chat will stay in your history.',dialog)
      option('Discard branch',()=>{
        unsavedBranches.delete(c.id)
        drafts.remove(c.id)
        if(current.id===c.id)openChat(null,true)
        else recentChats()
      },'trash-2')
    },'trash-2')
    return
  }
  if(!c.messages.length){
    if(!present)option(current.temporary?'Leave temporary chat':'Start temporary chat',()=>$('#private').click(),'message-circle-dashed')
    option('Search chats',()=>$('#search').click(),'search')
    option('Keyboard shortcuts',shortcuts,'keyboard')
    return
  }
  option('Print or save PDF',()=>{
    if(c.id===current.id)window.print()
    else navigate(structuredClone(c),()=>window.print())
  },'printer')
  if(c.temporary){option('Discard temporary chat',()=>navigate(),'trash-2');return}
  option('Branch conversation',()=>branch(c,c.messages.length),'git-branch')
  option('Rename',()=>{
    modal('Rename chat')
    const name=el('input','',dialog)
    name.ariaLabel='Chat name'
    name.value=c.title
    name.maxLength=100
    name.select()
    const save=option('Save',async()=>{
      if(!name.value.trim())return
      const title=name.value.trim()
      await api('rename',{id:c.id,title})
      c.title=title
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
      await api('delete',{id:c.id})
      if(current.id===c.id)openChat(null,true)
      drafts.remove(c.id)
      await refresh()
    },'trash-2')
  },'trash-2')
}
$('#more').onclick=()=>options(current)
function shortcuts(){
  modal('Keyboard shortcuts')
  const keys=[['Send','Enter'],['New line','Shift + Enter'],['Stop voice or reply','Esc'],['New chat','Ctrl + I'],['Search chats','Ctrl + K'],['Close or open the sidebar','Ctrl + B']]
  for(const [action,key] of keys)el('kbd',key,el('p',action,dialog))
}
$('#search').onclick=()=>{
  modal('Search chats')
  const q=el('input','',dialog), results=el('nav','',dialog)
  q.placeholder='Search titles and messages'
  q.ariaLabel=q.placeholder
  let queryVersion=0
  q.oninput=()=>{
    queryVersion++
    historyList(results,searchChats(chats,q.value))
  }
  q.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)results.querySelector('button')?.click()}
  const smart=config.embed&&button(dialog,'Semantic search',async()=>{
    if(!q.value.trim())return
    const version=++queryVersion
    results.textContent='Searching with local embeddings…'
    try{
      const ranked=await semantic(chats.map(c=>({c,text:c.title+' '+c.messages.map(m=>m.content).join(' ')})),q.value,api)
      if(version===queryVersion&&q.isConnected)historyList(results,ranked.map(r=>({chat:r.c})))
    }catch{if(version===queryVersion)results.textContent='Cannot reach '+config.embed+'. Type to use keyword search.'}
  },'text-search')
  if(smart)results.before(smart)
  q.oninput()
  q.focus()
}
function branch(c,count,after){
  if(busy)return notice('Stop the current reply before branching.')
  if(current.temporary&&hasDraft())return notice('Finish your temporary draft before branching.')
  if(current.temporary&&!c.temporary){
    return navigate(c,()=>branch(c,count,after))
  }
  const next=structuredClone(c)
  next.id=crypto.randomUUID()
  next.branch=!c.temporary
  next.messages=next.messages.slice(0,count)
  next.title='Branch · '+c.title.slice(0,44)
  if(c.temporary){
    modal('Replace temporary messages?')
    el('p','Continuing from here removes the selected message and everything after it. This chat is not saved.',dialog)
    option('Replace and continue',()=>{openChat(next);after?.()},'rotate-ccw')
    option('Keep conversation',()=>{},'arrow-left')
    return
  }
  openChat(next)
  notice('New branch. Send a message to save it.')
  after?.()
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
function editPrompt(prompt){
  const file=prompt.file
  input.value=file?prompt.content.slice(0,file.offset):prompt.content
  if(file){
    attachment=prompt.content.slice(file.offset)
    preview(file.name)
  }
  update()
  input.focus()
}
function retryReply(index){
  if(busy||hasDraft())return notice('Finish your current draft or reply first.')
  if(!cloudOnly()&&(offline||warming)){checkLink();return notice('Wait for the model to be ready.')}
  const prompt=current.messages[index-1]
  if(!prompt)return
  branch(current,index-1,()=>{
    editPrompt(prompt)
    if(prompt.hadImage)return notice('Reattach the original image before sending.')
    send()
  })
}
function incomplete(article,m,index){
  if(!m.incomplete)return
  const row=el('div',m.limit?'Reply reached the length limit.':'Reply interrupted.',article)
  row.className='interrupted'
  button(row,current.temporary?'Retry':'Retry in new branch',()=>retryReply(index),'refresh-cw')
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
    if(!current.temporary)button(bar,'',()=>branch(current,index+1),'git-branch').title='Branch here'
    if(index>0)button(bar,'',()=>retryReply(index),'refresh-cw').title=current.temporary?'Regenerate':'Regenerate in new branch'
    if(!current.temporary&&!present&&index>0){
      button(bar,'',()=>{
        const question=current.messages[index-1].content.split('\n')[0]
        const answer=content.innerText.replace(/^Copy code\s*$/gm,'').trim()
        desk.edit({kind:'card',text:question,answer},()=>notice('Flashcard saved.'))
      },'layers').title='Make flashcard'
    }
    button(bar,'',()=>artifact(m.content),'panel-right').title='Open reading panel'
  }
  const content=el('div',m.file?m.content.slice(0,m.file.offset):m.content,article)
  content.dir='auto'
  if(m.role==='assistant'&&m.content){format(content,m.content);showService(article,m.service)}
  if(m.role==='user'){
    if(m.file){
      const file=el('details','',article)
      el('summary',m.file.name,file)
      el('pre',m.content.slice(m.file.offset).trim(),file)
    }
    if(m.photo&&photoSource(m.photo)){
      const thumb=el('img','',article)
      thumb.className='sent-photo'
      thumb.alt='Attached photo'
      thumb.onerror=()=>thumb.remove()
      thumb.src=photoSource(m.photo)
    }
    button(article,current.temporary?'Edit message':'Edit in branch',()=>branch(current,index,()=>editPrompt(m)),'pencil')
  }else{
    if(m.by)el('small',m.by,article).className='provider-mark'
    incomplete(article,m,index)
  }
  return content
}
function navigate(c,after){
  const go=()=>{openChat(c);after?.()}
  if(current.temporary&&(current.messages.length||hasDraft())){
    modal('Leave temporary chat?')
    el('p','This conversation and its draft will be discarded.',dialog)
    option('Discard and continue',go,'trash-2')
    option('Stay here',()=>{},'arrow-left')
  }else go()
}
function openChat(c,discard=false){
  if(!discard&&current&&!current.temporary){
    drafts.keep(current,{text:input.value,attachment,image,attachmentName:readingFile?'':attachmentName})
    if(current.branch){
      if(drafts.has(current.id))unsavedBranches.set(current.id,current)
      else unsavedBranches.delete(current.id)
    }
  }
  stop()
  lastStats={}
  voiceDesk.reset()
  $('#metrics').textContent=present?'Presentation · Chats stay in this tab':'Nomi can make mistakes. Check important information.'
  dialog.close()
  if(mobile())sidebar(false)
  current=c||{id:crypto.randomUUID(),messages:[],title:''}
  const last=current.messages.at(-1)
  campus=!!student&&(present||last?.service?.topic==='print')
  pipeline.hideGuide()
  pipeline.update({service:last?.service??null})
  showScope()
  $('main').classList.toggle('chat',!!current.messages.length)
  $('#private').classList.toggle('active',!!current.temporary)
  $('#private').setAttribute('aria-pressed',String(!!current.temporary))
  $('#private').title=current.temporary?'Leave temporary chat':'Start temporary chat'
  if(current.temporary)$('#metrics').textContent='Temporary chat · No history or saved memories'
  log.tabIndex=current.messages.length?0:-1
  log.replaceChildren()
  current.messages.forEach(message)
  const draft=drafts.take(current)
  input.value=draft?.text||''
  clearFile()
  if(draft?.attachmentName){
    attachment=draft.attachment
    image=draft.image
    preview(draft.attachmentName)
  }
  update()
  recentChats()
  jumpToEnd()
}
$('#fresh').onclick=()=>navigate(null,()=>input.focus())
$('#private').onclick=()=>navigate(current.temporary?null:{id:crypto.randomUUID(),temporary:true,messages:[],title:''})
function update(){
  if(replyMic&&!canMonitorReply())releaseReplyMic()
  wake.sync()
  input.style.height='auto'
  input.style.height=input.scrollHeight+'px'
  const loading=warming&&!cloudOnly()
  action.disabled=!!readingFile&&!busy&&!listening&&!speaking
  document.body.classList.toggle('generating',!!busy)
  document.body.classList.toggle('reading',!!speaking?.started&&!speaking.waitingForTranscript&&!speaking.held)
  voiceMotion()
  const active=busy||listening||speaking||followup||call
  document.body.classList.toggle('calling',call)
  $('#quiet').hidden=!speaking
  $('#quiet').title=call?'Skip this answer and keep talking':'Stop audio and keep generating text'
  $('#state').textContent=[current?.temporary?'Temporary':'',loading?'Loading model…':listening?listening.label||'Listening':call&&followup?'Listening':speaking?.waitingForTranscript||speaking?.held?'Listening':speaking?.started?'Speaking':speaking?.playing?'Preparing voice':busy?'Thinking':followup?'Follow-up':''].filter(Boolean).join(' · ')
  const ready=input.value.trim()||attachment||image
  action.title=call?'End voice chat':active?'Stop':readingFile?'Reading file':ready?'Send message':'Start voice chat'
  const symbol=call?'phone-off':active?'square':ready?'arrow-up':'audio-lines'
  if(action.dataset.icon!==symbol){
    action.dataset.icon=symbol
    action.innerHTML=icon(symbol)
    render(action)
  }
  action.ariaLabel=action.title
  document.body.classList.toggle('dictating',!!listening)
  $('#mic').classList.toggle('active',!!(listening||replyMic))
  const name=engine.model==='nomi-qwen3.5:9b'?'Nomi 9B':engine.model
  const service=config.providers?.find(p=>p.id===engine.provider)?.name||'Cloud'
  $('#model span').textContent=cloudOnly()?service+' · '+(engine.cloudModel||'').split('/').at(-1):!name?'Choose a model':name+(engine.mode==='backup'?' + '+service:'')
  $('#model').title='Models · '+(cloudOnly()?engine.cloudModel:name||'None yet')
}
input.oninput=update
input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}
}
document.onkeydown=e=>{
  if(e.key==='Escape'){
    if(jarvis&&!call&&!busy&&!speaking&&!dialog.open)setJarvis(false)
    if(studioPanel.external){studioPanel.external=false;notice('Wake companion disabled in this tab.')}
    if(!dialog.open&&mobile()&&!document.body.classList.contains('closed'))return $('#collapse').click()
    wake.disable();if(!dialog.open||speaking)stop()
  }
  if(dialog.open)return
  if(e.ctrlKey&&e.key==='b'){e.preventDefault();return toggleSidebar(document.body.classList.contains('closed'))}
  if(e.ctrlKey&&['k','i'].includes(e.key)){e.preventDefault();$(e.key==='i'?'#fresh':'#search').click()}
}
function clearFile(){
  readingFile=null
  attachment=''
  image=''
  attachmentName=''
  $('#file').value=''
  $('#attachment').hidden=true
}
$('#add').onclick=()=>$('#file').click()
function preview(name){
  attachmentName=name
  const box=$('#attachment')
  box.hidden=false
  box.replaceChildren()
  if(image)el('img','',box).src=image
  button(box,name,()=>{clearFile();update()},'x').title='Remove '+name
  render()
  update()
}
async function attach(file){
  if(attachment||image||readingFile)return notice('Remove the current file before attaching another.')
  if((!file||file.type.startsWith('image/'))&&!config.vision)return notice('This model accepts text and documents only.')
  const token=readingFile={}
  preview('Reading '+(file?.name||'screen')+'…')
  try{
    if(!file||file.type.startsWith('image/')){
      const shot=await capture(file)
      if(readingFile!==token)return
      clearFile()
      image=shot
      preview('Photo · stays on this computer')
    }else{
      const doc=await extract(file)
      if(readingFile!==token)return
      const content=doc.pages.map((p,i)=>'['+doc.text+' · '+doc.unit+' '+(i+1)+']\n'+p).join('\n')
      if(content.length>64000)throw Error('Use Library to search this long document.')
      clearFile()
      attachment='\n\n'+content
      preview(doc.text)
    }
  }catch(e){if(readingFile===token){clearFile();update();notice(e.message)}}
}
$('#file').onchange=()=>{if($('#file').files[0])attach($('#file').files[0])}
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();if(!dialog.open&&e.dataTransfer.files.length)attach(e.dataTransfer.files[0])}
const ideas=['Create a study plan for ','Summarize these notes in key points:\n','Quiz me on biology. Ask one question at a time and wait for my answer.','Brainstorm project ideas about ','Help me debug this code:\n']
function promptFor(i){
  if(input.value.trim())return notice('Finish your draft first.')
  const timed=i===0&&student
  input.value=timed?'Plan a 45 minute study session for SQL.':ideas[i]
  input.focus()
  if(timed)input.setSelectionRange(input.value.indexOf('SQL'),input.value.length-1)
  if(i===2)input.setSelectionRange(input.value.indexOf('biology'),input.value.indexOf('biology')+7)
  update()
}
const chips=[...document.querySelectorAll('#ideas button')]
chips.forEach((b,i)=>b.onclick=()=>promptFor(i))
$('#tool').onclick=()=>{
  modal('Prompt tools')
  if(student)option('Student services',()=>student.menu({modal,option,el,dialog,api,draft:text=>{
    if(input.value.trim())return notice('Finish your draft first.')
    input.value=text;update();input.focus()
  }}),'graduation-cap')
  if(config.vision)option('Capture one screen frame',()=>attach(),'monitor')
  if(voiceDesk.model)option('Transcribe a recording',voiceDesk.upload,'file-audio')
  option('Library',library.open,'library')
  option('Plugins',pluginPage.open,'blocks')
  if(!present)option('Search documents',desk.library,'text-search')
  if(!present)option('Daily briefing',desk.briefing,'sunrise')
  chips.forEach((b,i)=>option(b.textContent,()=>promptFor(i)))
}
$('#model').onclick=()=>{
  if(!call&&(busy||listening))return notice('Finish this turn before changing models.')
  studioPanel.open()
}
async function send(auto=false,handsFree=false,stt,confirmed=false){
  if(busy||listening)return
  if(readingFile)return notice('Wait for the file to finish loading.')
  const question=input.value.trim()||(image?campus?'What is wrong with this print?':'Explain this image.':attachment?'Summarize this document.':'')
  const text=question+attachment
  if(!text)return
  if(image&&engine.mode!=='local')return notice('Photos stay on this computer. Choose a local model to send one.')
  const asked=handsFree||image?null:plugins.match(input.value)
  const about=asked&&(asked.text+attachment).trim(),plugin=asked?.plugin
  if(asked){
    if(!plugin.on)return notice('Turn on '+plugin.name+' in Plugins first.')
    if(!about&&plugin.id!=='date')return notice(plugin.example?'Add your text, for example: /'+plugin.command+' '+plugin.example:'Write your text after /'+plugin.command+'.')
    // The page labels in an attached file are ours, not part of the text.
    if(plugin.run)return runTool(plugin,about.replace(/^\[.* · (?:page|slide|section) \d+\]$/gm,'').trim(),text)
  }
  if(needsModel&&!cloudOnly()){studioPanel.open('setups');return notice('Choose a model first. Your draft is safe.')}
  const memory=!present&&!asked&&!attachment&&!image&&memoryRequest(text)
  if(memory){
    if(current.temporary||campus||engine.mode!=='local')return notice('Personal memory is available in a normal local chat. Nothing was stored.')
    if(memory.show){
      input.value=''
      update()
      return desk.memory()
    }
    return desk.edit(memory,()=>{input.value='';update();notice('Saved to personal memory.')})
  }
  const requested=!present&&!handsFree&&!attachment&&!image&&!current.temporary&&command(text)
  if(requested)return desk.edit(requested,()=>{input.value='';update();notice('Saved')})
  if(!present&&!handsFree&&!attachment&&!image&&!current.temporary&&/^\/?(briefing|daily briefing)$/i.test(text))return desk.briefing()
  if(campus&&!asked&&(attachment||text.length>400))return notice('Ask the print desk a question under 400 characters. You can attach one photo.')
  if(engine.mode!=='local'){
    if(attachment||image||handsFree&&!studioPanel.consent)return notice('Choose a local model for hands-free chat or documents.')
    if(studioPanel.consent)confirmed=true
    if(!confirmed){
      if(text.length>1200)return notice('Shorten the question or use a local model.')
      const calling=call
      return studioPanel.confirm(asked?expand(plugin,about):text,()=>{if(input.value.trim()===text){call=calling;send(auto,handsFree,stt,true)}})
    }
  }
  if(offline&&!cloudOnly()){checkLink();return notice('Model offline. Draft kept. Send again after reconnecting.')}
  if(warming&&!cloudOnly())return notice('The model is loading. Your draft is safe.')
  stop(true,true)
  const shot=image.split(',')[1]
  const started=performance.now()
  let showFirstAudio,serviceError=false,cloudError
  stt??=voiceDesk.details?.ms
  const stats={mode:shot?config.vision:engine.model,stt,speech:voiceDesk.details,provider:'Ollama',model:engine.model}
  pipeline.update({pending:true,stats})
  voiceDesk.reset()
  $('#metrics').textContent='Waiting for first text…'
  const c=current, task=busy=new AbortController(),deskTurn=campus&&!asked
  task.handsFree=handsFree
  let finished
  task.finished=new Promise(resolve=>{finished=resolve})
  const aloud=!muted&&Number(prefs.volume??1)>0
  const replyLanguage=deskTurn||asked||present?'':replyLocale(question,handsFree?wakeLang:prefs.language)
  const audio=aloud&&!document.hidden?playback(replyLanguage||(handsFree||(!auto&&present)?wakeLang:playbackLanguage()),auto&&!handsFree,event=>{
    if(stats.audio!=null||current!==c)return
    stats.audio=Math.round(performance.now()-started)
    if(Number.isFinite(event?.tts))stats.tts=event.tts
    if(stats.total!=null)lastStats.audio=stats.audio
    if(showFirstAudio){showFirstAudio(stats.audio,stats.tts);Object.assign(answer.service.metrics,{audio:stats.audio,tts:stats.tts})}
    pipeline.update({service:answer.service,stats})
    $('#metrics').textContent=metrics(stats)
  },handsFree):null
  const user={role:'user',content:text,at:Date.now()}
  if(auto||stats.speech)user.via='voice'
  if(asked)user.to=plugin.name
  if(attachment)user.file={name:attachmentName,offset:question.length}
  if(image)user.hadImage=true
  if(image&&!c.temporary&&keepPhotos.get()){
    user.photo=crypto.randomUUID()
    shownPhotos.set(user.photo,image)
  }
  if(!c.title)c.title=(input.value.trim()||attachmentName||question).slice(0,52)
  unsavedBranches.delete(c.id)
  delete c.branch
  c.messages.push(user)
  input.value=''
  clearFile()
  $('main').classList.add('chat')
  log.tabIndex=0
  update()
  if(audio&&handsFree&&conversation&&canInterrupt)wake.monitor('')
  const sent=message(user).parentElement
  sent.classList.add('new-turn')
  if(shot&&!user.photo){
    // Not kept: shown until this chat is closed, and never written down.
    const thumb=el('img','',sent)
    thumb.className='sent-photo'
    thumb.alt='Attached photo'
    thumb.src='data:image/jpeg;base64,'+shot
  }
  const answer={role:'assistant',content:''}
  const out=message(answer,c.messages.length)
  out.parentElement.classList.add('new-turn')
  out.parentElement.classList.add('pending')
  out.className='waiting'
  out.ariaLabel='Waiting for Nomi'
  out.innerHTML='<span></span><span></span><span></span>'
  render()
  jumpToEnd()
  function append(s){
    if(!s)return
    const follow=current===c&&nearBottom()
    if(out.classList.contains('waiting')){
      out.classList.remove('waiting')
      out.removeAttribute('aria-label')
    }
    if(s&&stats.first==null){stats.first=Math.round(performance.now()-started);if(current===c)$('#metrics').textContent=metrics(stats)}
    answer.content+=s
    out.textContent=answer.content
    if(follow)jumpToEnd()
  }
  function consume(line){
    const part=JSON.parse(line)
    if(part.stage){out.textContent=part.stage+'…';out.className='checking';out.removeAttribute('aria-label');return}
    if(part.error==='cloud')cloudError=part.status
    if(part.error){serviceError=part.error==='services';throw Error()}
    if(part.provider||part.service?.provider){
      const meta=part.service||part
      Object.assign(stats,{provider:meta.provider,model:meta.model,fallback:!!meta.fallback})
    }
    if(part.service){
      out.classList.remove('checking')
      answer.service=part.service
      if(Number.isFinite(stt))answer.service.metrics.stt=stt
    }
    if(part.done){stats.done=true;stats.limited=part.done_reason==='length'}
    if(part.eval_duration)stats.speed=(part.eval_count*1e9/part.eval_duration).toFixed(1)
    const chunk=part.message?.content||''
    append(chunk)
    if(!task.signal.aborted)audio?.push(part.spoken||chunk,!!part.service)
  }
  const messages=context(c.messages)
  if(asked)messages.at(-1).content=expand(plugin,about)
  try{
    if(!c.temporary){
      await api('save',c)
      if(user.photo)await keepPhoto(user.photo,shot).catch(()=>notice('This photo could not be kept.'))
      await refresh()
    }
    const res=await fetch('/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:c.id,temporary:present||c.temporary,messages,plugin:!!asked,image:shot,replyLanguage,spoken:auto,readAloud:!!audio&&!asked,campus:deskTurn,engine,cloudConfirmed:confirmed}),signal:task.signal})
    if(!res.ok){const why=await res.json().catch(()=>({}));if(why.error==='cloud')cloudError=why.status;throw Error()}
    let buffer=''
    for await(const chunk of res.body.pipeThrough(new TextDecoderStream())){
      const lines=(buffer+chunk).split('\n')
      buffer=lines.pop()
      for(const line of lines)if(line)consume(line)
    }
    if(buffer)consume(buffer)
    if(!answer.content||!stats.done)throw Error()
  }catch{
    if(!task.signal.aborted){answer.incomplete=true;checkLink();out.classList.remove('checking');append(engine.mode!=='local'?cloudFailure(cloudError):serviceError?'Student services could not verify this answer. Check Tools → Student services, then retry.':' Request interrupted. Retry when connected.')}
  }finally{
    if(!answer.content)append('Stopped.')
    if(task.signal.aborted||stats.limited)answer.incomplete=true
    if(stats.limited)answer.limit=true
    const follow=current===c&&nearBottom()
    if(current===c){
      stats.total=Math.round(performance.now()-started)
      lastStats={...stats}
      pipeline.update({service:answer.service??null,stats,error:!!answer.incomplete})
      $('#pipeline').classList.toggle('ready',!!answer.service)
      if(!['Ollama','rules'].includes(stats.provider))el('small',stats.provider+' · '+stats.model+(stats.fallback?' · Backup used':''),out.parentElement).className='provider-mark'
      $('#metrics').textContent=answer.incomplete?'Incomplete reply':metrics(lastStats)
    }
    c.messages.push(answer)
    out.parentElement.classList.remove('pending')
    out.classList.remove('checking')
    format(out,answer.content)
    incomplete(out.parentElement,answer,c.messages.length-1)
    if(answer.service&&current===c){
      showFirstAudio=showService(out.parentElement,answer.service)
      if(stats.audio!=null&&showFirstAudio){showFirstAudio(stats.audio,stats.tts);Object.assign(answer.service.metrics,{audio:stats.audio,tts:stats.tts})}
    }
    if(current===c){render();if(follow)jumpToEnd();else updateLatest()}
    if(busy===task){
      busy=null
      if(audio&&speaking===audio){
        if(answer.incomplete||document.hidden||(handsFree&&!wake.enabled)){
          if(wake.monitoring)wake.standby()
          silence()
        }
        else audio.finish()
      }
      // Without a spoken answer the call goes straight back to listening.
      if(call&&!speaking)task.signal.aborted?null:answer.incomplete?endCall():listenAgain()
      update()
    }
    if(!c.temporary)try{
      await api('save',c)
      await refresh()
      if(!answer.incomplete&&!answer.service&&!handsFree&&engine.mode==='local'&&stats.first&&c.messages.length===2&&!task.signal.aborted){
        api('title',{...c,engine}).then(async({title})=>{
          tabChats?.rename({id:c.id,title})
          await refresh()
          const saved=chats.find(x=>x.id===c.id)
          if(saved&&current.id===c.id)current.title=saved.title
        }).catch(()=>{})
      }
    }catch{notice('Could not save chat. Export a copy from chat options.')}
    finished()
  }
}

/** A tool answers at once, without a model. */
async function runTool(plugin,about,content){
  let result
  try{result=plugin.run(about)}catch(error){return notice(error.message)}
  stop()
  const c=current,user={role:'user',content,at:Date.now(),to:plugin.name}
  if(attachment)user.file={name:attachmentName,offset:content.length-attachment.length}
  if(!c.title)c.title=input.value.trim().slice(0,52)
  unsavedBranches.delete(c.id)
  delete c.branch
  c.messages.push(user,{role:'assistant',content:result,by:plugin.name+' · exact, no model used'})
  input.value=''
  clearFile()
  $('main').classList.add('chat')
  log.tabIndex=0
  for(const index of [c.messages.length-2,c.messages.length-1])message(c.messages[index],index).parentElement.classList.add('new-turn')
  render()
  update()
  jumpToEnd()
  if(c.temporary)return
  try{await api('save',c);await refresh()}catch{notice('Could not save chat. Export a copy from chat options.')}
}

let voiceAttempt=0
function endCall(message){
  if(!call)return
  call=awake=false
  showJarvis()
  quietTurns=0
  student?.freeMicrophone()
  if(message)notice(message)
}
/** Open the microphone for the next turn of a call. */
function listenAgain(delay=120){
  if(!call)return
  clearTimeout(followup)
  followup=setTimeout(()=>{
    followup=null
    if(!document.hidden&&!dialog.open&&!hasDraft()&&!busy)listen(true)
    else endCall()
    update()
  },delay)
  update()
}
/** Phrases that control the chat instead of asking something. Returns true when handled. */
function controlPhrase(text){
  const command=voiceCommand(text)
  if(command==='off'||command==='standby'){endCall(awake?'Asleep again. Say “Hey Jarvis” to continue.':'Voice chat ended.');update();return true}
  if(pauseRequest(text)||command==='cancel'){listenAgain();return true}
  if(command==='mute'||command==='unmute'){setReadAloud(command==='unmute');listenAgain();return true}
  if(command==='repeat'){
    const previous=current.messages.findLast(m=>m.role==='assistant'&&!m.incomplete)
    if(previous)speak(previous.content,true);else listenAgain()
    return true
  }
  return false
}
function stop(refresh=true,keepCall=false){
  if(!keepCall)endCall()
  if(wake.armed||wake.monitoring)wake.standby()
  voiceAttempt++
  clearTimeout(followup)
  followup=null
  busy?.abort()
  if(listening){const old=listening;listening=null;old.abort()}
  silence()
  input.placeholder=campus?'Ask about your print job…':'Ask Nomi anything…'
  if(refresh)update()
}
function releaseReplyMic(){
  const mic=replyMic
  replyMic=null
  mic?.cancel()
  if(mic&&speaking?.waitingForTranscript){
    speaking=null
    lastPlayback=Date.now()
    document.body.classList.remove('reading')
  }
  if(mic)$('#mic').classList.toggle('active',!!listening)
}
function canMonitorReply(){
  return interruptVoiceChat&&voice&&!document.hidden&&!dialog.open&&!hasDraft()&&
    !listening&&!wake.enabled&&!studioPanel.external&&(engine.mode==='local'||studioPanel.consent)&&!muted
}
function silence(){
  releaseReplyMic()
  showCaption()
  const old=speaking
  speaking=null
  old?.cancel()
}
function showCaption(sentence=''){
  const pinned=log.scrollHeight-log.scrollTop-log.clientHeight<64
  const box=$('#caption')
  box.hidden=!captions||!sentence
  box.textContent=box.hidden?'':sentence
  if(pinned)log.scrollTop=log.scrollHeight
  if(!box.hidden){box.scrollTop=0;if(window.matchMedia?.('(prefers-reduced-motion:no-preference)').matches)box.animate?.([{opacity:.55},{opacity:1}],{duration:160})}
}
function playback(lang,auto=false,firstAudio=()=>{},handsFree=false){
  if(config.kokoro)enableAudio()
  const voices=availableVoices(lang)
  const local=selectedVoice(voices)
  if(!local){notice('No installed voice for this language. Text remains available.');return null}
  const synth=local.id?neuralSynth(local.id,Number(prefs.rate||1),Number(prefs.volume||1)):window.speechSynthesis
  const source=speechInput(config.speechModels,voiceDesk.model,present?'en-US':prefs.language)
  function idle(played){
    if(speaking!==stream)return
    releaseReplyMic()
    speaking=null
    lastPlayback=Date.now()
    showCaption()
    const preview=$('#voice-preview');if(preview)preview.textContent='Sample finished.'
    if(played&&handsFree&&conversation&&wake.enabled)wake.followUp()
    else if(handsFree&&wake.monitoring)wake.standby()
    if(auto&&!wake.enabled)listenAgain()
    update()
  }
  async function cutIn(text,ms){
    if(speaking!==stream||!canMonitorReply())return
    const task=busy
    stop(true,true)
    const token=voiceAttempt
    if(task)await task.finished
    if(token!==voiceAttempt||busy)return
    if(!canMonitorReply()){endCall();return update()}
    quietTurns=0
    if(controlPhrase(text))return
    input.value=text
    update()
    send(true,false,ms)
    if(!busy){endCall();update()}
  }
  const stream=speechStream({
    // Kokoro takes longer per sentence, so always let it start at the first natural pause.
    synth,early:local.id?/^[ab][fm]_/.test(local.id)?'always':true:false,
    make:text=>{
      if(local.id)return {text}
      const item=new SpeechSynthesisUtterance(text)
      item.lang=lang
      item.voice=local
      item.rate=Number(prefs.rate||1)
      item.volume=Number(prefs.volume||1)
      return item
    },
    onStart(sentence,event){if(speaking===stream){
      stream.started=true
      if(handsFree&&conversation&&canInterrupt)wake.monitor(sentence)
      if(auto&&student&&source.model&&canMonitorReply()){
        replyMic??=watchReply({
          allowed:()=>speaking===stream&&canMonitorReply(),
          record:opts=>student.record({...source,...opts,interrupting:true,hold:call,onPhase(){}}),
          hold(on){
            if(synth.hold)synth.hold(on);else on?synth.pause():synth.resume()
            if(speaking!==stream||!!stream.held===on)return
            stream.held=on
            update()
          },
          interrupt:cutIn,finished:()=>idle(true),
          fail:message=>{interruptVoiceChat=false;releaseReplyMic();notice(message);update()}
        })
        replyMic.add(sentence)
      }
      showCaption(sentence);const preview=$('#voice-preview');if(preview)preview.textContent='Playing sample';firstAudio(event);update()}},
    onIdle(played){
      if(speaking!==stream)return
      if(replyMic?.finish()){
        stream.waitingForTranscript=true
        showCaption()
        update()
        return
      }
      idle(played)
    },
    onError(){
      if(speaking!==stream)return
      releaseReplyMic()
      speaking=null
      lastPlayback=Date.now()
      showCaption()
      if(wake.monitoring)wake.standby()
      if(auto)listenAgain()
      const preview=$('#voice-preview');if(preview)preview.textContent='Voice failed. Check the launcher and try again.'
      notice('Playback unavailable. Your answer is still on screen.')
      update()
    }
  })
  stream.neural=!!local.id
  speaking=stream
  return stream
}
function speak(text,auto=false,locale=null,handsFree=false){
  if(busy)return notice('Finish the current reply or press Stop first.')
  stop(false,auto)
  const stream=playback(locale||replyLocale(text,prefs.language)||playbackLanguage(),auto,()=>{},handsFree)
  stream?.push(text)
  stream?.finish()
  update()
}
$('#quiet').onclick=()=>{
  const resume=wake.monitoring
  silence()
  if(resume){wake.standby();if(!busy)wake.followUp()}
  else if(call&&!busy)listenAgain()
  update()
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&(listening||call))stop()
  if(document.hidden&&speaking){silence();update()}
})

async function listen(auto,file){
  if(busy)return notice('Wait for the reply or stop it first.')
  wake.disable()
  stop(true,auto)
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
  const source={...speechInput(config.speechModels,voiceDesk.model,present?'en-US':prefs.language),...(studioPanel.ear&&config.providers.some(p=>p.id===studioPanel.ear)?{provider:studioPanel.ear}:{})}
  const useWhisper=student&&source.model&&window.AudioContext&&(file||navigator.mediaDevices?.getUserMedia)
  if(file&&!useWhisper)return notice('Local transcription is unavailable. Check Whisper setup.')
  if(!Recognition&&!useWhisper)return notice('Speech recognition unavailable. Try Chrome or Edge.')
  if(!voice&&!file&&!studioPanel.external){
    const calling=call
    endCall()
    update()
    modal(auto?'Start a voice chat?':'Enable local voice?')
    el('p',source.provider?'Your recordings are sent to '+config.providers.find(p=>p.id===source.provider).name+'.':useWhisper?'Your voice is turned into text on this computer.':'Dictation uses an installed on-device speech pack.',dialog)
    el('p',!auto?'Pause to finish speaking. The text goes into the message box, so you can check it before sending.':calling?'Just talk, like on a call. Nomi answers aloud and then listens for your next question. End it with the red button, Escape or by saying “that’s all”.':'Ask one question and pause. Nomi answers aloud.',dialog)
    if(useWhisper)interruptOption()
    option(auto?'Start talking':'Use the microphone',()=>{voice=true;call=calling;listen(auto)},'mic')
    return
  }
  const attempt=voiceAttempt
  if(useWhisper){
    const turn=student.record({
      ...source,file,hold:call,onPhase:update,
      onText(text,ms,details){
        if(listening!==turn||voiceAttempt!==attempt)return
        listening=null
        quietTurns=0
        if(auto&&controlPhrase(text))return
        voiceDesk.review(text,details,{auto})
        if(auto){send(true,false,ms);if(!busy){endCall();update()}}
        else input.focus()
      },
      onError(msg){
        if(listening!==turn)return
        listening=null
        // Silence does not end a call. After about a minute the microphone closes by itself.
        // After “Hey Jarvis” one silent turn of about seven seconds is enough to go back to sleep.
        const patience=awake?1:8,slept=awake
        if(call&&/^(?:No clear speech|The recording is too short)/.test(msg)&&++quietTurns<patience)return listenAgain(0)
        const silent=quietTurns>=patience
        endCall()
        update()
        notice(silent?slept?'Asleep again. Say “Hey Jarvis” to continue.':'Voice chat ended after a minute of silence.':msg)
      }
    })
    listening=turn
    update()
    return
  }
  const rec=await localRecognizer(Recognition,prefs.language||navigator.language)
  if(voiceAttempt!==attempt||document.hidden||dialog.open||busy)return
  if(!rec)return notice('On-device dictation unavailable for this language.')
  listening=rec
  rec.interimResults=true
  rec.onresult=e=>{
    if(listening!==rec)return
    const result=e.results[e.resultIndex]
    if(!result.isFinal){input.placeholder=result[0].transcript;return}
    input.value+=(input.value?' ':'')+result[0].transcript
    listening=null
    input.placeholder=campus?'Ask about your print job…':'Ask Nomi anything…'
    update()
    if(auto)send(true)
  }
  rec.onerror=e=>{if(listening===rec)notice('Microphone error • '+e.error)}
  rec.onend=()=>{if(listening===rec){listening=null;input.placeholder=campus?'Ask about your print job…':'Ask Nomi anything…';update()}}
  input.placeholder='Listening…'
  try{rec.start();update()}catch{listening=null;stop();notice('Could not start microphone.')}
}
$('#mic').onclick=()=>listening?(listening.label==='Listening'&&listening.finish?listening.finish():stop()):listen(false)
action.onclick=()=>{
  if(call||busy||listening||speaking||followup)return stop()
  if(input.value.trim()||attachment||image)return send()
  call=continuous
  quietTurns=0
  listen(true)
}
let continuous=stored.nomiContinuous!=='off'
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
const wakeButton=$('#wake')
let cueEnabled=true
let wakeLang=['en-US','fr-FR','ar','ar-MA'].includes(stored.nomiWakeLanguage)?stored.nomiWakeLanguage:prefs.language||'en-US',muted=stored.nomiReadReplies==='off',captions=present
const autoVoice=$('#autoVoice')
function showReadAloud(){
  autoVoice.setAttribute('aria-pressed',String(!muted))
  autoVoice.title=muted?'Enable spoken replies':'Mute spoken replies'
  autoVoice.innerHTML=icon(muted?'volume-x':'volume-2')
  render(autoVoice)
}
function setReadAloud(enabled,remember=true){
  muted=!enabled
  if(remember)stored.nomiReadReplies=enabled?'on':'off'
  if(muted&&speaking){
    if(wake.monitoring)wake.standby()
    silence()
    if(!busy)listenAgain()
  }
  showReadAloud()
  update()
}
autoVoice.onclick=()=>setReadAloud(muted)
showReadAloud()
let conversation=stored.nomiConversation!=='off',canInterrupt=stored.nomiInterrupt!=='off'
let pauseSeconds=[10,20,45].includes(Number(stored.nomiPause))?Number(stored.nomiPause):20
const wake=wakeLoop({
  Recognition,
  allowed:duringReply=>!document.hidden&&!dialog.open&&!offline&&!warming&&!listening&&!followup&&!hasDraft()&&engine.mode==='local'&&(duringReply||(!busy&&!speaking)),
  followSeconds:()=>pauseSeconds,
  interrupt(){silence();busy?.abort();update()},
  status:(state,seconds)=>{
    document.body.dataset.wake=state
    $('#standby').hidden=!['Follow-up','Get ready','Speaking','Ask now','Hearing'].includes(state)
    wakeButton.dataset.listening=String(['Listening','Ask now','Follow-up','Speaking','Hearing'].includes(state))
    wakeButton.dataset.follow=String(state==='Follow-up')
    wakeButton.textContent=state==='Follow-up'?'Listening · '+seconds+' s':state==='Off'?'Hey Nomi':state==='Listening'?'Hey Nomi · Standby':state==='Speaking'?'Voice on':state==='Hearing'?'Listening…':state==='Paused'?'Hey Nomi':state
    voiceMotion()
    wakeButton.setAttribute('aria-pressed',String(state!=='Off'))
    wakeButton.title=state==='Off'?'Enable hands-free voice':'Turn off hands-free voice (Escape)'
  },
  fail:notice,
  acknowledge:()=>!muted&&cueEnabled?playCue(Number(prefs.volume||1)):null,
  submit:async (text,ms)=>{
    if(busy?.signal.aborted){
      const token=voiceAttempt
      await busy.finished
      if(token!==voiceAttempt||!wake.enabled||document.hidden||dialog.open||input.value||attachment||image||busy)return
    }
    if(pauseRequest(text)){
      if(conversation)wake.followUp()
      return
    }
    const cmd=voiceCommand(text)
    if(cmd==='standby')return notice('Waiting for “Hey Nomi”.')
    if(cmd==='off'){wake.disable();return notice('Hands-free mode off.')}
    if(cmd==='cancel')return notice('Cancelled.')
    if(cmd==='mute'||cmd==='unmute'){
      setReadAloud(cmd!=='mute',false)
      return notice(muted?'Spoken replies muted.':'Spoken replies enabled.')
    }
    if(cmd==='repeat'){
      const last=current.messages.findLast(m=>m.role==='assistant'&&!m.incomplete)
      if(!last)return notice('No completed answer to repeat yet.')
      return speak(last.content,false,wakeLang,true)
    }
    input.value=text
    update()
    send(true,true,ms)
  }
})
$('#standby').onclick=()=>{wake.standby();silence();update()}
function arabicSource(locale){
  if(present||!student||!locale.startsWith('ar')||!navigator.mediaDevices?.getUserMedia)return null
  const source=speechInput(config.speechModels,voiceDesk.model,locale)
  return source.model?source:null
}
function wakeSettings(){
  modal('Hey Nomi')
  const instructions=el('p','Say “Hey Nomi” and wait for “Mhm?” or ask your question in the same breath. Say “that’s all” to return to standby.',dialog)
  el('small','While enabled, this visible tab listens on this device. Anyone nearby can trigger it. Questions are sent as text to your model and saved in normal chats. Escape turns listening off.',dialog)
  const select=el('select','',el('label','Speech language ',dialog))
  for(const [value,label] of languages.slice(1)){
    el('option',label,select).value=value
  }
  select.value=wakeLang
  const defaultHelp=instructions.textContent
  const voices=el('select','',el('label','Local voice ',dialog))
  function populate(){
    voices.replaceChildren()
    const available=availableVoices(select.value)
    if(!available[0]?.id)el('option',available.length?'Automatic':'Text replies only',voices).value=''
    for(const v of available)el('option',v.name,voices).value=v.name
    if(prefs.voiceName&&available.some(v=>v.name===prefs.voiceName))voices.value=prefs.voiceName
  }
  voices.onchange=()=>{prefs.voiceName=voices.value}
  populate()
  window.speechSynthesis?.addEventListener?.('voiceschanged',populate)
  dialog.addEventListener('close',()=>window.speechSynthesis?.removeEventListener?.('voiceschanged',populate),{once:true})
  const previewInfo=el('small','',dialog)
  previewInfo.id='voice-preview'
  const testSpeaker=button(dialog,'Test speaker',()=>{
    if(!availableVoices(select.value).length){
      previewInfo.textContent='No matching local voice installed. Text replies still work.'
      return
    }
    if(config.kokoro)enableAudio()
    previewInfo.textContent=voices.value.startsWith('Kokoro')?'Generating on this PC…':''
    const samples={'en-US':'Hello, I am Nomi. Your speaker is ready.','fr-FR':'Bonjour, je suis Nomi. Le son fonctionne.','ar-MA':'مرحبا، أنا نومي. الصوت يعمل.'}
    speak(samples[select.value]||samples['ar-MA'],false,select.value)
  },'volume-2')
  const say=el('input','',el('label','Read replies aloud ',dialog))
  say.type='checkbox'
  say.checked=!muted
  const cueCheck=el('input','',el('label','Say “Mhm?” when called ',dialog))
  cueCheck.type='checkbox'
  cueCheck.checked=cueEnabled
  cueCheck.onchange=()=>{cueEnabled=cueCheck.checked}
  const cueVoice=()=>availableVoices(select.value).find(v=>v.name===voices.value&&/^(af|am)_/.test(v.id))?.id||'af_heart'
  const previewCue=button(dialog,'Preview “Mhm?”',async()=>{
    if(busy||speaking||listening)return
    previewCue.disabled=true
    try{
      enableAudio()
      await loadCue(cueVoice())
      if(!dialog.open||!previewCue.isConnected||document.hidden)return
      const clip=playCue(Number(prefs.volume||1))
      if(!clip){previewInfo.textContent='Check your volume and restart the updated PC launcher.';return}
      dialog.addEventListener('close',clip.stop,{once:true})
      await clip.done
      dialog.removeEventListener('close',clip.stop)
    }finally{previewCue.disabled=false}
  },'volume-2')
  const chat=el('input','',el('label','Conversation mode ',dialog))
  chat.type='checkbox'
  chat.id='conversation'
  chat.checked=conversation
  const barge=el('input','',el('label','Interrupt Nomi by voice ',dialog))
  barge.type='checkbox'
  barge.id='interrupt'
  barge.checked=canInterrupt
  const duration=el('select','',el('label','Wait for my next question ',dialog))
  for(const n of [10,20,45])el('option',n+' seconds',duration).value=n
  duration.value=String(pauseSeconds)
  function configure(){
    chat.disabled=!say.checked
    duration.disabled=barge.disabled=!say.checked||!chat.checked
  }
  chat.onchange=say.onchange=configure
  configure()
  el('small','Conversation mode accepts follow-ups without the wake word. With interruption on, your microphone stays active during replies. Say “stop” to pause, or speak a new question. Nearby voices may be sent too. Headphones help prevent echo.',dialog)
  const subs=el('input','',el('label','Show the sentence being spoken ',dialog))
  subs.type='checkbox'
  subs.checked=captions
  subs.onchange=()=>{captions=subs.checked;if(!captions)showCaption()}
  el('small','After “Hey Nomi”, try “repeat that”, “mute replies”, “unmute replies”, “cancel” or “stop listening”.',dialog)
  render()
  const info=el('p','',dialog)
  info.role='status'
  const start=button(dialog,'Check local speech',()=>{})
  let mode,cancelTest
  const practice=button(dialog,'Practice wake phrase',()=>{
    if(cancelTest)return cancelTest()
    if(busy||listening||document.hidden){info.textContent='Finish your current turn first.';return}
    stop()
    testSpeaker.disabled=start.disabled=select.disabled=true
    practice.textContent='Stop practice'
    info.textContent='Allow microphone access to practice for up to 12 seconds.'
    let done=false
    const cancel=practiceWake(Recognition,arabicSource(select.value)?'en-US':select.value,(msg,finished)=>{
      info.textContent=msg
      if(finished){
        done=true
        cancelTest=null
        testSpeaker.disabled=start.disabled=select.disabled=false
        practice.textContent='Practice wake phrase'
      }
    })
    if(!done)cancelTest=cancel
  })
  const extras=el('details','',dialog)
  el('summary','Voice, captions and microphone tests',extras)
  const additional=Array.from(dialog.querySelectorAll(':scope > small')).at(-1)
  extras.append(select.parentElement,voices.parentElement,testSpeaker,cueCheck.parentElement,previewCue,previewInfo,subs.parentElement,practice,additional)
  dialog.append(info,start)
  const pauseTest=()=>{if(document.hidden)cancelTest?.()}
  document.addEventListener('visibilitychange',pauseTest)
  dialog.addEventListener('close',function clean(){
    if(dialog.open&&info.isConnected)return
    cancelTest?.()
    document.removeEventListener('visibilitychange',pauseTest)
    dialog.removeEventListener('close',clean)
  })
  async function check(install=false){
    practice.hidden=true
    const source=arabicSource(select.value)
    const locale=source?'en-US':select.value
    instructions.textContent=source?'Say “Hey Nomi” in English, pause for “Ask away”, then ask in Arabic. Only the wake phrase uses the English browser pack. After activation, this tab sends microphone clips to local Whisper for questions and voice interruptions.':defaultHelp
    start.disabled=select.disabled=true
    info.textContent=install?'Installing the speech pack…':'Checking local speech…'
    try{
      mode=await pack(Recognition,locale,install)
      if(!info.isConnected||!dialog.open)return
      if(mode==='available'){
        practice.hidden=false
        info.textContent=source?'Ready · English wake phrase and local Arabic transcription.':'Ready. Allow microphone access when prompted.'
        start.textContent='Enable for this tab'
      }else if(mode==='downloadable'&&Recognition.install){
        info.textContent='Download a browser speech pack once for local recognition.'
        start.textContent='Install speech pack'
      }else{
        info.textContent=mode==='downloading'?'Speech pack downloading. Check again when complete.':'Local speech unavailable. Try English (US) in an updated desktop Chrome browser.'
        start.textContent='Check again'
      }
    }catch{
      mode=null
      info.textContent='Local speech check failed. Check browser permissions and try again.'
      start.textContent='Check again'
    }finally{start.disabled=select.disabled=false}
  }
  select.onchange=()=>{populate();previewInfo.textContent='';check()}
  start.onclick=()=>{
    if(mode!=='available')return check(mode==='downloadable')
    if(busy){info.textContent='Wait for the current answer before enabling voice.';return}
    if(engine.mode!=='local'){info.textContent='Choose the local model first.';return}
    stop()
    if(config.kokoro)enableAudio()
    stored.nomiWakeLanguage=wakeLang=select.value
    if(!present&&wakeLang.startsWith('ar')){prefs.language=wakeLang;showLanguage()}
    setReadAloud(say.checked)
    conversation=chat.checked&&!muted
    canInterrupt=barge.checked
    pauseSeconds=Number(duration.value)
    stored.nomiConversation=chat.checked?'on':'off'
    stored.nomiInterrupt=canInterrupt?'on':'off'
    stored.nomiPause=String(pauseSeconds)
    dialog.close()
    enableAudio()
    if(cueEnabled)loadCue(cueVoice())
    const source=arabicSource(wakeLang)
    if(source)wake.enable('en-US',monitoring=>whisperTurn(student.record,source,monitoring))
    else wake.enable(wakeLang)
  }
  check()
}
wakeButton.onclick=()=>{
  if(engine.mode!=='local')return notice('Choose a local model to use hands-free voice.')
  if(!wake.enabled)return wakeSettings()
  wake.disable()
  silence()
  update()
}
dialog.addEventListener('close',wake.sync)
document.addEventListener('visibilitychange',wake.sync)
window.addEventListener('pagehide',wake.disable)

$('#settings').onclick=()=>{
  modal('Settings')
  option('Switch theme',$('#theme').onclick,'sun-moon')
  effectsOption()
  option('Models & API keys',$('#model').onclick,'cpu')
  option('Voice preferences',voiceSettings,'audio-lines')
  if(!present&&!current.temporary&&!campus&&engine.mode==='local')option('Personal memory',desk.memory,'brain')
  option('Keyboard shortcuts',shortcuts,'keyboard')
  option('System health & performance',health,'activity')
  if(!present)option('Study desk',desk.home,'graduation-cap')
  if(!present)option('School calendar',()=>$('#calendar').click(),'calendar-days')
  option(wake.enabled?'Turn off Hey Nomi':'Set up Hey Nomi',wakeButton.onclick,'mic')
}
let auth
$('#calendar').onclick=async()=>{
  modal('School calendar')
  el('p',config.email||'Microsoft school account',dialog)
  if(!config.clientId){
    el('p','Microsoft is not connected. For optional calendar access, set MS_CLIENT_ID in the launch environment and restart Nomi.',dialog)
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
const desk=present?{}:workspace({embeddings:!!config.embed,api,el,dialog,modal,button,option,notice,render,draft:(prompt,source)=>{
  if(mobile())sidebar(false)
  if(attachment||image||readingFile)return notice('Remove the current file before attaching passages.')
  clearFile()
  if(!input.value.trim())input.value=prompt
  attachment='\n\n'+source
  preview('Source passages')
  input.focus()
}})
$('#study').onclick=desk.home
$('#focusTimer').onclick=desk.focus
// The Library reads the saved chats, so it never holds a second copy.
const library=libraryPanel({
  modal,dialog,button,el,render,notice,present,keepPhotos,photo:photoSource,study:desk.library,
  chats:()=>chats,
  openAt:({chat,index})=>goTo(chat,index),
  async remove({places}){
    if(busy){notice('Wait for this reply first.');return false}
    for(const {chat,index} of places){
      const saved=chats.find(c=>c.id===chat)
      if(!saved)continue
      const next=without(saved,index),empty=!next.messages.length
      await (empty?api('delete',{id:chat}):api('save',next))
      if(current.id===chat)openChat(empty?null:next,empty)
    }
    dropTabPhotos()
    await refresh()
    return true
  },
  async clear(){
    if(busy){notice('Wait for this reply first.');return false}
    for(const {id} of chats){
      await api('delete',{id})
      if(current.id===id)openChat(null,true)
    }
    dropTabPhotos()
    await refresh()
    return true
  }
})
const pluginPage=pluginPanel({store:plugins,modal,dialog,button,el,render,notice,use(plugin){
  if(mobile())sidebar(false)
  if(hasDraft())return notice('Finish your draft first.')
  input.value='/'+plugin.command+' '+plugin.example
  update()
  input.focus()
  input.setSelectionRange(plugin.command.length+2,input.value.length)
}})
$('#library').onclick=library.open
$('#plugins').onclick=pluginPage.open
slashMenu({store:plugins,input,box:$('#slash'),render,update})
function artifact(text){
  modal('Reading panel')
  dialog.classList.add('wide')
  dialog.addEventListener('close',()=>dialog.classList.remove('wide'),{once:true})
  format(el('div','',dialog),text)
}
function interruptOption(){
  const check=el('input','',el('label','Interrupt voice chat by speaking ',dialog))
  check.type='checkbox'
  check.id='voice-chat-interrupt'
  check.checked=interruptVoiceChat
  check.onchange=()=>{interruptVoiceChat=check.checked;stored.nomiBargeIn=check.checked?'on':'off'}
  el('small','Keeps the microphone on while Nomi answers. Say “stop” or ask a new question. Headphones work best.',dialog)
}
const languageButton=$('#language')
const shortName={'':'Auto','en-US':'English','fr-FR':'Français',ar:'العربية','ar-MA':'الدارجة'}
function showLanguage(){
  const locale=prefs.language||''
  languageButton.querySelector('span').textContent=shortName[locale]||'Auto'
  languageButton.title='Speech language · '+(languages.find(([key])=>key===locale)?.[1]||'Automatic')
  languageButton.setAttribute('aria-label',languageButton.title)
}
function changeLanguage(locale){
  prefs.language=locale
  showLanguage()
  if(wake.enabled){
    wake.disable()
    notice('Speech language changed. Enable Hey Nomi again to check its speech pack.')
  }
  wakeLang=locale||'en-US'
  stored.nomiWakeLanguage=wakeLang
}
languageButton.onclick=()=>{
  if(listening||speaking||busy)return notice('Stop the current turn before changing languages.')
  modal('Speech language')
  const menu=el('div','',dialog)
  menu.className='language-list'
  for(const [locale,name] of languages){
    const item=button(menu,'',()=>{
      changeLanguage(locale)
      dialog.close()
    })
    const copy=el('span','',item)
    el('strong',name,copy)
    const source=speechInput(config.speechModels,voiceDesk.model,locale)
    el('small',locale?(source.model?'Whisper '+source.model:'Browser speech pack')+
      (locale==='ar-MA'?' · Moroccan Arabic, experimental':''):'Detect language from your question',copy)
    const checked=(prefs.language||'')===locale
    item.setAttribute('aria-pressed',String(checked))
    if(checked)item.insertAdjacentHTML('beforeend',icon('check'))
  }
  option('Voice preferences',voiceSettings,'sliders-horizontal')
  render()
}
showLanguage()
function voiceSettings(){
  modal('Voice preferences')
  voiceDesk.settings(dialog)
  const select=el('select','',el('label','Speech language ',dialog))
  for(const [value,name] of languages){
    el('option',name,select).value=value
  }
  select.id='reply-language'
  select.value=prefs.language||''
  const info=el('small','',dialog)
  function explain(){
    const lang=select.value
    const source=speechInput(config.speechModels,voiceDesk.model,lang)
    const name=selectedVoice(availableVoices(playbackLanguage()))?.name
    info.textContent=lang?[
      source.model?'Whisper '+source.model:'Needs an installed browser speech pack',
      name||'Text only',lang==='ar-MA'?'Darija is experimental. Review the transcript before sending.':''
    ].filter(Boolean).join(' · '):(source.language||['base','small','turbo'].includes(source.model)?'Automatic detects the spoken language. Select Arabic or Darija for short questions.':'English transcription only. Install multilingual Whisper for Arabic.')
  }
  select.onchange=()=>{changeLanguage(select.value);explain()}
  dialog.querySelector('#speech-model')?.addEventListener('change',explain)
  explain()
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
  const typed=el('input','',el('label','Read replies aloud ',dialog))
  typed.type='checkbox'
  typed.checked=!muted
  typed.onchange=()=>setReadAloud(typed.checked)
  check.checked=continuous
  check.onchange=()=>{continuous=check.checked;stored.nomiContinuous=check.checked?'on':'off'}
  wrap.append(' Keep listening after each answer, like a call')
  if(student&&voiceDesk.model)interruptOption()
  el('small','Press Stop or Escape to interrupt. Speech uses installed on-device packs.',dialog)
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
        'At startup':h.placement&&h.placement.model+' · '+h.placement.device,
        'Model in VRAM':h.placement&&h.placement.gpuMiB+' / '+h.placement.loadedMiB+' MiB',
        'English speech':selectedVoice(availableVoices('en-US'))?.name||'No installed voice',
        'Local voices':config.voices?.join(', ')||'System defaults',
        'Recognition':config.speechModels?.join(', ')||'Browser',
        'Hey Nomi':wakeButton.textContent,
        'SQLite':h.db+' chats',
        'System RAM':gb(h.ram-h.free)+' / '+gb(h.ram)+' GB',
        'Server memory':Math.round(h.rss/2**20)+' MB',
        'Ollama':h.models?.join(', ')??'Unavailable',
        'Last response':lastStats.mode,
        'First audio':lastStats.audio!=null&&lastStats.audio+' ms',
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
// A shutdown signal is read-only. A browser tab cannot turn off the host.
let campus=false,lastPlayback=0
const voiceDesk=audioDesk({config,input,update,notice,onUpload:file=>listen(false,file)})
const studioPanel=studio({
  config,prefs,voiceDesk,availableVoices,playbackLanguage,modal,dialog,button,el,render,notice,update,
  preview:text=>speak(text),preferences:voiceSettings,
  onChange(){wake.disable();update();checkLink()},onConfig:showVision,
  readAloud:{get:()=>!muted,set:setReadAloud}
})
const {engine}=studioPanel
function cloudOnly(){return engine.mode==='cloud'}
function showVision(){
  $('#photo').hidden=$('#badPrint').hidden=!student||!config.vision
  $('#file').accept='.txt,.md,.csv,.pdf,.docx,.pptx'+(config.vision?',image/*':'')
  $('#upload').hidden=!voiceDesk.model
  update()
}
const pipeline=createPipeline({
  prompt:campusPrompt,icons:render,modal,prepare:()=>api('prepare-services',{}),
  tickets:()=>api('tickets'),resolve:id=>api('tickets/resolve',{id}),
  canGuide:()=>{
    if(busy||listening||hasDraft()){notice('Finish the current message before moving on.');return false}
    if(speaking)silence()
    campus=true
    showScope()
    update()
    return true
  },
  reset:after=>navigate(null,()=>{campus=true;showScope();input.focus();after?.()})
})
function showScope(){
  document.body.classList.toggle('campus',campus)
  $('#scope').hidden=!campus
  $('#scope').title='Leave campus desk'
  $('#campus').setAttribute('aria-pressed',String(campus))
  $('#pipeline').classList.toggle('ready',!!current?.messages.at(-1)?.service)
  $('#intro h1').textContent=campus?'Campus print desk':present?'Ask Nomi a question':current?.temporary?'Temporary chat':'How can I help today?'
  input.placeholder=campus?'Ask about your print job…':'Ask Nomi anything…'
}
function campusPrompt(text){
  if(busy||listening||hasDraft())return notice('Finish the current message first.')
  campus=true
  showScope()
  input.value=text
  update()
  input.focus()
}
$('#scope').onclick=()=>{pipeline.hideGuide();campus=false;showScope();input.focus()}
$('#campus').hidden=$('#pipeline').hidden=!student
$('#photo').onclick=()=>$('#photoFile').click()
$('#photoFile').onchange=()=>{const [file]=$('#photoFile').files;$('#photoFile').value='';if(file)attach(file)}
$('#badPrint').onclick=async()=>{
  if(busy||listening||hasDraft())return notice('Finish the current message first.')
  const photo=await fetch('/samples/damaged-print.jpg').then(r=>r.ok&&r.blob()).catch(()=>null)
  if(!photo)return notice('Sample photo unavailable. Attach your own photo instead.')
  campusPrompt('My print came out like this. What can I do?')
  attach(new File([photo],'damaged-print.jpg',{type:'image/jpeg'}))
}
$('#upload').onclick=()=>voiceDesk.upload()
$('#sample').onclick=$('#clips').onclick=()=>{
  if(busy||listening||speaking||hasDraft())return notice('Finish the current message first.')
  if(!voiceDesk.model)return notice('Install Whisper in Nomi setup first.')
  modal('Try a recording')
  el('p','Play a synthetic question through local Whisper. Review the transcript before sending. Nomi will read the reply aloud.',dialog)
  for(const [key,label] of [['pickup','Pickup requirements'],['quote','Request a print quote'],['revise','Change the quantity'],['order','Find an order'],['refund','Attempt a refund override']]){
    option(label,()=>playSample(key),'circle-play')
  }
}
async function playSample(key){
  stop()
  const controller=new AbortController()
  const player=new Audio()
  const turn=listening={label:'Playing sample',abort(){controller.abort();player.pause();player.removeAttribute('src')}}
  update()
  let url
  try{
    const res=await fetch('/samples/'+key+'.wav',{signal:controller.signal})
    if(!res.ok)throw Error()
    const file=new File([await res.blob()],key+'.wav',{type:'audio/wav'})
    if(listening!==turn)return
    url=URL.createObjectURL(file)
    player.src=url
    await new Promise((resolve,reject)=>{
      player.onended=resolve
      player.onerror=reject
      controller.signal.addEventListener('abort',resolve,{once:true})
      player.play().catch(reject)
    })
    if(listening!==turn||hasDraft())return
    listening=null
    listen(false,file)
  }catch{if(!controller.signal.aborted)notice('Unable to play sample. Try uploading the WAV from samples.')}
  finally{
    if(listening===turn){listening=null;update()}
    if(url)URL.revokeObjectURL(url)
  }
}
$('#campus').onclick=()=>{
  if(busy||listening)return notice('Finish this turn first.')
  if(campus)return pipeline.open('tests')
  const start=()=>{
    campus=true;showScope();input.focus()
    if(mobile())sidebar(false)
    api('prepare-services',{}).catch(()=>notice('Could not start n8n. Open Pipeline to retry.'))
  }
  if(current.messages.length||hasDraft())navigate(null,start)
  else start()
}
$('#pipeline').onclick=()=>pipeline.open()
$('#deskGuide button').onclick=()=>pipeline.open('tests')
const examples=['What do I need to collect my order?','How much for 40 black and white pages?','Check order 1042.']
document.querySelectorAll('#deskIdeas button:not(#badPrint)').forEach((node,i)=>node.onclick=()=>campusPrompt(examples[i]))
// "Hey Jarvis" runs openWakeWord in this page. It wakes a normal voice chat, which goes
// back to sleep after a short silence. The phrase is needed again after that.
let jarvis=null,jarvisStarting=0
const jarvisButton=$('#jarvis')
function showJarvis(problem=''){
  const state=jarvisStarting?'starting':!jarvis?'off':awake?'awake':'asleep'
  jarvisButton.dataset.state=state
  jarvisButton.setAttribute('aria-pressed',String(!!jarvis))
  jarvisButton.querySelector('small').textContent=problem||{starting:'Starting…',off:'Off · click to turn on',awake:'Awake · just talk',asleep:'Asleep · say the name'}[state]
  jarvisButton.title=jarvis?'Turn off hands-free voice':'Listen for “Hey Jarvis” on this device'
}
async function setJarvis(on){
  if(!on){
    jarvisStarting=0
    jarvis?.close()
    jarvis=null
    return showJarvis()
  }
  if(jarvis||jarvisStarting)return
  if(engine.mode!=='local'&&!studioPanel.consent)return notice('Choose a local model to use the wake word.')
  wake.disable()
  studioPanel.external=false
  const token=jarvisStarting=performance.now()
  showJarvis()
  try{
    const {wakeListener}=await import('./jarvis.js')
    const ears=await wakeListener({
      microphone:student.microphoneNode,
      paused:()=>call||!!busy||!!listening||!!speaking||!!followup||document.hidden||dialog.open,
      onWake(){
        if(warming||offline||hasDraft()||Date.now()-lastPlayback<1200)return
        voice=call=awake=true
        quietTurns=0
        showJarvis()
        listen(true)
      },
      onLost(){jarvis=null;showJarvis('The microphone was disconnected')}
    })
    if(jarvisStarting!==token)return ears.close()
    jarvis=ears
    jarvisStarting=0
    showJarvis()
  }catch(error){
    if(jarvisStarting!==token)return
    jarvisStarting=0
    showJarvis(error.name==='NotAllowedError'?'Microphone not allowed':'Could not start')
  }
}
jarvisButton.hidden=!config.wakeWord||!student||!navigator.mediaDevices?.getUserMedia
document.body.classList.toggle('has-jarvis',!jarvisButton.hidden)
jarvisButton.onclick=()=>setJarvis(!jarvis)
window.addEventListener('pagehide',()=>jarvis?.close())
showJarvis()
let powerSocket
function watchPower(){
  if(powerSocket||!window.WebSocket)return
  const socket=powerSocket=new WebSocket(location.origin.replace(/^http/,'ws')+'/wake')
  socket.onmessage=event=>{
    if(event.data!=='wake'||!studioPanel.external||jarvis||engine.mode!=='local'||document.hidden||!document.hasFocus()||
       busy||warming||offline||listening||speaking||followup||dialog.open||hasDraft()||Date.now()-lastPlayback<1800)return
    listen(true)
  }
  socket.onclose=event=>{
    if(powerSocket!==socket)return
    powerSocket=null
    if(event.reason!=='Nomi stopped'){checkLink();return}
    wake.disable()
    warming=false
    offline=true
    stop()
    connection.dataset.state='offline'
    connection.textContent='Nomi is off'
    notice('Nomi is off. Use the desktop shortcut to start it again.')
    clearTimeout(nextCheck)
    nextCheck=setTimeout(checkLink,4000)
  }
}
watchPower()
openChat()
showVision()
if(config.hub){studioPanel.welcome($('#setupCard'));studioPanel.sync()}
pollWarmup()
checkLink()
await refresh()
if(chats[0]?.messages.at(-1)?.role==='user'){
  const interrupted=chats[0]
  modal('Unfinished message')
  el('p',interrupted.title,dialog)
  option('Recover draft',()=>{
    const draft=structuredClone(interrupted)
    const prompt=draft.messages.pop()
    openChat(draft)
    editPrompt(prompt)
  },'rotate-ccw')
}
