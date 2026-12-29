// The entry of the page: loads the configuration, connects the buttons and opens a chat.
import {$,dialog,icon,notice,render} from './shared/dom.js'
import {api,dropTabPhotos,photoSource} from './shared/api.js'
import {changeLook,isLight,onLook} from './shared/appearance.js'
import {spread,startMotion} from './shared/motion.js'
import {startPulse} from './shared/pulse.js'
import {app,cloudOnly,present,saved} from './shared/state.js'
import {closeOnPhone,phoneSidebarOpen,startSidebar,toggleSidebar} from './shared/sidebar.js'
import {addMenu,hasDraft,input,setDraft,update} from './chat/composer.js'
import {chatOptions,goTo,openChat,refresh,searchPanel,startChat,toggleTemporary} from './chat/chats.js'
import {plugins,send} from './chat/send.js'
import {slashMenu} from './chat/slash-menu.js'
import {without} from './chat/sent.js'
import {listen,skipAnswer,startCall,stop} from './voice/call.js'
import {loadVoiceModel} from './voice/detector.js'
import {uploadRecording} from './voice/review.js'
import {welcomeWave} from './voice/scene.js'
import {enableAudio} from './voice/voices.js'
import {startWakeWord,stopWake,wakeState} from './voice/wake.js'
import {startDesk} from './pages/desk.js'
import {libraryPanel} from './pages/library.js'
import {openModels,syncModels} from './pages/models.js'
import {pluginPanel} from './pages/plugins.js'
import {openSettings,settingsActions} from './pages/settings.js'

try{app.config=await api('config')}
catch{notice('Nomi did not answer. Start it again from its shortcut.');throw Error('No configuration')}
const {config}=app
app.engine.model=config.model
app.warming=!!config.warming
document.body.classList.toggle('present',present)
if(config.voiceActivity)loadVoiceModel()
for(const type of ['pointerdown','keydown'])document.addEventListener(type,enableAudio,{once:true})

// ---- Connection --------------------------------------------------------------------
let checking=false,nextCheck
async function check(){
  if(checking)return
  clearTimeout(nextCheck)
  checking=true
  let health=null
  try{const response=await fetch('/health',{signal:AbortSignal.timeout(10000)});if(response.ok)health=await response.json()}catch{}
  const wasOffline=app.offline
  app.warming=!!health?.warming
  app.needsModel=!!health?.setup
  if(health&&config.hub&&'model' in health&&health.model!==app.engine.model)syncModels()
  app.offline=!health||!health.warming&&!health.setup&&!cloudOnly()&&!health.models?.includes(app.engine.model)
  const state=app.offline?'offline':app.warming?'warming':'online'
  $('#model').dataset.state=state
  const banner=$('#offline')
  banner.hidden=!app.offline
  banner.querySelector('span').textContent=health?'The model on this computer is not answering.':'Nomi is not running. Start it again from its shortcut.'
  if(wasOffline&&!app.offline)notice(hasDraft()?'Connected again. Your draft is ready to send.':'Connected again.')
  if(!wasOffline&&app.offline&&!cloudOnly()){stopWake();stop()}
  if(health)watch()
  update()
  checking=false
  nextCheck=setTimeout(check,app.warming?1500:app.offline?4000:document.hidden?60000:20000)
}
/** One open socket tells the page at once when Nomi stops. */
let socket=null
function watch(){
  if(socket)return
  const mine=socket=new WebSocket(location.origin.replace(/^http/,'ws')+'/alive')
  mine.onclose=()=>{if(socket===mine){socket=null;check()}}
}
document.addEventListener('nomi:check',check)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()})
$('#offline button').onclick=check

// ---- Pages -------------------------------------------------------------------------
async function clearChats(){
  if(app.busy){notice('Wait for this answer first.');return false}
  for(const {id} of app.chats)await api('delete',{id})
  if(!app.current.temporary)openChat(null,{discard:true})
  dropTabPhotos()
  await refresh()
  return true
}
settingsActions({clearChats})
const library=libraryPanel({
  present,photo:photoSource,chats:()=>app.chats,
  keepPhotos:{get:()=>saved.on('keepPhotos'),set:on=>saved.turn('keepPhotos',on)},
  openAt:({chat,index})=>goTo(chat,index),
  async remove({places}){
    if(app.busy){notice('Wait for this answer first.');return false}
    for(const {chat,index} of places){
      const kept=app.chats.find(c=>c.id===chat)
      if(!kept)continue
      const next=without(kept,index),empty=!next.messages.length
      await (empty?api('delete',{id:chat}):api('save',next))
      if(app.current.id===chat)openChat(empty?null:next,{discard:empty})
    }
    dropTabPhotos()
    await refresh()
    return true
  },
  clear:clearChats
})
const pluginPage=pluginPanel({store:plugins,use(plugin){
  closeOnPhone()
  if(hasDraft())return notice('Send or remove your draft first.')
  setDraft('/'+plugin.command+' '+plugin.example,plugin.example)
}})

// ---- Buttons and keys --------------------------------------------------------------
const transcribe=()=>uploadRecording(file=>listen(false,file))
$('#action').onclick=()=>{
  if(app.call||app.busy||app.listening||app.speaking||app.followUp)return stop()
  if(input.value.trim()||app.attachment)return send()
  startCall()
}
$('#mic').onclick=()=>{
  const {listening}=app
  if(!listening)return listen()
  listening.label==='Listening'&&listening.finish?listening.finish():stop()
}
$('#quiet').onclick=skipAnswer
$('#add').onclick=()=>addMenu({transcribe,plugins:pluginPage.open})
$('#model').onclick=()=>openModels()
$('#fresh').onclick=$('#freshTop').onclick=startChat
$('#temporary').onclick=toggleTemporary
$('#more').onclick=()=>app.current.messages.length?chatOptions(app.current):openSettings()
function showTheme(){
  const node=$('#theme'),light=isLight()
  if(node.dataset.light===String(light))return
  node.dataset.light=light
  node.innerHTML=icon(light?'moon':'sun')
  node.title=light?'Use the dark theme':'Use the light theme'
  node.setAttribute('aria-label',node.title)
  render(node)
}
$('#theme').onclick=()=>spread($('#theme'),()=>changeLook({theme:isLight()?'dark':'light'}))
onLook(showTheme)
showTheme()
$('#search').onclick=searchPanel
$('#library').onclick=library.open
$('#plugins').onclick=pluginPage.open
$('#settings').onclick=()=>openSettings()
dialog.addEventListener('click',event=>{if(event.target===dialog&&!dialog.matches(':hover'))dialog.close()})
dialog.addEventListener('close',update)
input.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();send()}
})
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!dialog.open){
    if(phoneSidebarOpen())return toggleSidebar(false)
    if(wakeState()==='asleep'&&!app.call&&!app.busy&&!app.speaking)return stopWake()
    return stop()
  }
  if(dialog.open||!event.ctrlKey||event.altKey||event.shiftKey)return
  const action={b:toggleSidebar,i:startChat,k:searchPanel}[event.key.toLowerCase()]
  if(!action)return
  event.preventDefault()
  action()
})
window.addEventListener('unhandledrejection',event=>{
  if(event.reason?.name==='AbortError')return
  console.error(event.reason)
  notice('That did not work. Try again.')
})

// ---- Start -------------------------------------------------------------------------
startSidebar()
startPulse()
startDesk()
slashMenu({store:plugins,input,box:$('#slash'),render,update})
welcomeWave($('#wave'))
if(present&&config.desk)app.mode='desk'
openChat()
startWakeWord()
render()
document.body.classList.add('ready')
startMotion()
await refresh()
if(config.hub)syncModels()
check()
