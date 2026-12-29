// Starts everything Nomi needs and stops it again: a private Ollama, the model gateway
// and the web server. Nothing here listens outside this computer.
//   --open        open the page and keep running until Enter is pressed
//   --present     temporary chats, and the desk is ready before the page opens
//   --laptop      with --present: show the page on your own laptop (docs/laptop.md)
//   --check-only  start, check every part and stop again
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {appendFileSync,existsSync} from 'node:fs'
import {createServer} from 'node:net'
import {join} from 'node:path'
import {createInterface} from 'node:readline/promises'
import {setTimeout as sleep} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {ports} from '../ports.mjs'
import {settings,childEnvironment,chooseLocal,localModels} from '../models/chat.mjs'
import {parseGpu} from '../models/catalog.mjs'
import {listLibrary,defaultStore} from '../models/library.mjs'
import {readEngine} from '../models/hub.mjs'
import {gateway} from './gateway.mjs'
import {keepRunning} from './keep.mjs'
import {listening,makeRoom,trayApp} from './takeover.mjs'

const flag=name=>process.argv.includes('--'+name)
const checking=flag('check-only'),presenting=flag('present'),tray=flag('tray')
const interactive=!checking,sharing=presenting&&flag('laptop')
// Checks the laptop connection without a certificate. Browsers block the microphone there.
const plain=flag('no-https')
const root=fileURLToPath(new URL('../../',import.meta.url))
const engineFile=join(root,'data/engine.json'),keyFile=join(root,'data/keys.json'),modelStore=join(root,'models')
if(presenting)process.env.NOMI_DB=':memory:'
if(flag('cpu'))process.env.NOMI_CPU='1'

// ---- Stopping ----------------------------------------------------------------------------
const cancel=new AbortController()
let finished
const stopped=new Promise(resolve=>{finished=resolve})
function requestStop(){
  if(cancel.signal.aborted)return
  cancel.abort()
  finished()
}
/** The Windows app shows that Nomi has stopped when this process ends with an error. */
function giveUp(){
  if(!cancel.signal.aborted){process.exitCode=1;requestStop()}
}
async function stopChild(child){
  if(!child?.pid)return
  child.stdout?.destroy()
  child.stderr?.destroy()
  if(child.exitCode!==null||child.signalCode!==null)return
  const ended=once(child,'exit')
  child.kill()
  await Promise.race([ended,sleep(3500,null,{ref:false})])
  if(child.exitCode===null&&child.signalCode===null)throw Error('Child did not exit: '+child.pid)
}
if(tray){
  // Only the Windows app has the write end. Its exit also closes stdin.
  const commands=createInterface({input:process.stdin})
  commands.on('line',line=>{if(line==='stop')requestStop()})
  commands.on('close',requestStop)
}

// ---- Before anything loads -----------------------------------------------------------------
async function availablePort(preferred=0){
  const probe=createServer()
  probe.listen(preferred,'127.0.0.1')
  try{await once(probe,'listening')}
  catch(error){
    if(!preferred||!['EADDRINUSE','EACCES'].includes(error.code))throw error
    const other=await availablePort()
    console.warn('Port '+preferred+' is unavailable. Using '+other+' for Nomi.')
    return other
  }
  const {port}=probe.address()
  await new Promise(resolve=>probe.close(resolve))
  return port
}
// Two models do not fit on one graphics card. Answers then take up to a minute.
async function warnAboutTray(){
  if(interactive&&!tray&&await trayApp())console.log('\n  WARNING: another Nomi app is running near the clock and makes this one very slow.\n  Right-click its icon there and choose “Turn off Nomi”.\n')
}
async function takeOver(){
  const keyboard=createInterface({input:process.stdin})
  try{
    await makeRoom({ui:ports.ui,ports:[ports.n8n,ports.gateway],async enter(){
      await Promise.race([once(keyboard,'line'),once(keyboard,'close').then(()=>{throw Error('Nomi is still open in the other window.')})])
    }})
  }finally{keyboard.close();process.stdin.pause()}
}
try{
  if(sharing){
    const {tailscale}=await import('./laptop.mjs'),{host,ready}=tailscale()
    console.log('Nomi will be shared with your own Tailscale devices only, at https://'+host)
    if(!plain)console.log('The HTTPS certificate puts this computer name in a public certificate list. Your chats and files stay private.')
    if(!ready)console.log('Your laptop is not connected to Tailscale yet. Open Tailscale there and sign in with the same account.')
  }
  if(interactive&&!tray){await takeOver();await warnAboutTray()}
}catch(error){console.error('\n  '+error.message+'\n');process.exit(1)}

// ---- Ollama --------------------------------------------------------------------------------
const options=settings()
if(options.store)process.env.OLLAMA_MODELS=options.store
// Ollama decides how much of a model fits on the graphics card, unless the card is off.
if(process.env.NOMI_CPU==='1'){
  process.env.CUDA_VISIBLE_DEVICES='-1'
  console.log('Using the processor only. Start Nomi without --cpu to use the graphics card.')
}
const ownStore=process.env.OLLAMA_MODELS||(existsSync(join(modelStore,'manifests'))?modelStore:'')
const servers=[]
/** Start a private, cloud-off Ollama on a random loopback port. */
async function startOllama(store){
  const address='127.0.0.1:'+await availablePort()
  const env={...childEnvironment(process.env),...(store?{OLLAMA_MODELS:store}:{}),OLLAMA_HOST:address,OLLAMA_NO_CLOUD:'1',OLLAMA_NOPRUNE:'1',OLLAMA_FLASH_ATTENTION:process.env.OLLAMA_FLASH_ATTENTION??'1',OLLAMA_NUM_PARALLEL:'1',OLLAMA_KEEP_ALIVE:'30m'}
  // A fresh install is not on this window's PATH yet, so also try its usual folder.
  let child
  for(const file of ['ollama',...(process.env.LOCALAPPDATA?[join(process.env.LOCALAPPDATA,'Programs/Ollama/ollama.exe')]:[])]){
    child=spawn(file,['serve'],{windowsHide:true,env,stdio:['ignore','pipe','pipe']})
    if(await Promise.race([once(child,'spawn').then(()=>true),once(child,'error').then(()=>false)]).catch(()=>false))break
    child=null
  }
  if(!child)throw Object.assign(Error('Ollama is not installed. Get it from https://ollama.com/download'),{code:'NO_OLLAMA'})
  const server={child,origin:'http://'+address,logs:''}
  servers.push(server)
  child.on('error',()=>{})
  for(const stream of [child.stdout,child.stderr])stream.on('data',data=>{server.logs=(server.logs+data).slice(-16000);if(!server.gpu)server.gpu=parseGpu(server.logs)})
  const listening=()=>server.logs.includes('Listening on '+address),up=()=>listening()&&server.logs.includes('Ollama cloud disabled: true')
  for(let i=0;!up()&&i<150&&child.exitCode===null;i++)await sleep(200,null,{signal:cancel.signal})
  if(!up()||child.exitCode!==null){
    const reason=server.logs.split(/\r?\n/).filter(line=>/^(error:|fatal:)|level=ERROR/i.test(line)&&!line.includes('env=')).at(-1)
    throw Error('Ollama did not start. '+(reason?.slice(0,350)||(child.exitCode!==null?'It stopped with code '+child.exitCode+'.':listening()?'Its cloud-off mode is unconfirmed. Update Ollama.':'It did not answer within 30 seconds.')))
  }
  // The graphics card is reported a moment after the port opens.
  for(let i=0;!server.gpu&&!/inference compute/.test(server.logs)&&i<40;i++)await sleep(150,null,{signal:cancel.signal})
  return server
}
async function get(url){
  const r=await fetch(url,{signal:AbortSignal.timeout(30000)})
  if(!r.ok)throw Error('Startup check failed at '+new URL(url).pathname+' ('+r.status+')')
  return r.json()
}

let main=null,shared=null,app=null,laptopPage=null,placement=null,closing=false
const routes=new Map(),allowed=[],gates=[]
const library=()=>!ownStore||ownStore===defaultStore()?[]:listLibrary()
/** What the model page may ask for. Only this process starts or stops Ollama. */
const hubActions={
  allow({names}){
    allowed.splice(0,allowed.length,...new Set([...names.filter(n=>typeof n==='string'),...routes.keys()]))
    return true
  },
  async open({model:id}){
    if(!library().some(m=>m.id===id))throw Error('Unknown model')
    shared??=startOllama(defaultStore()).catch(e=>{shared=null;throw e})
    const {origin}=await shared
    routes.set(id,origin)
    if(!allowed.includes(id))allowed.push(id)
    return origin
  },
  async retry(){
    main??=await startOllama(ownStore)
    return {origin:main.origin,gpu:main.gpu??null}
  }
}
async function openGate(options){
  const gate=gateway(options)
  gates.push(gate)
  gate.listen(0,'127.0.0.1')
  await once(gate,'listening')
  return gate.address().port
}
const post=(url,data,ms)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.any([cancel.signal,AbortSignal.timeout(ms)])})
/** Ask one question and read the whole answer, so the model is loaded before a person waits. */
async function warmUp(ui,question,extra={}){
  const started=performance.now()
  const r=await post(ui+'/generate',{id:'rehearsal',temporary:true,messages:[{role:'user',content:question}],...extra},180000)
  if(!r.ok||!(await r.text()).trim())throw Error('The model did not answer.')
  return ((performance.now()-started)/1000).toFixed(1)
}

try{
  // Without Ollama or a model, Nomi still opens and helps the person set it up.
  main=await startOllama(ownStore).catch(error=>{
    if(error.code!=='NO_OLLAMA')throw error
    console.log(error.message+'. Nomi will open and help you set it up.')
    return null
  })
  cancel.signal.throwIfAborted()
  if(main)console.log('Ollama is starting. Checking the local model and graphics card…')
  const {models}=main?await get(main.origin+'/api/tags'):{models:[]}
  const names=[]
  let model=''
  try{
    const remembered=readEngine(engineFile).model
    const choice=chooseLocal(models,options.preferred||(localModels(models).includes(remembered)?remembered:''))
    model=choice.name;names.push(...choice.names)
  }catch{
    names.push(...localModels(models));model=names[0]??''
    if(options.preferred&&model)console.warn('OLLAMA_MODEL in .env is not installed. Using '+model+'.')
  }
  const selected=models.find(m=>m.name===model)
  // Use the chat model for photos when it can see, otherwise any installed model that can.
  const sees=async m=>(await fetch(main.origin+'/api/show',{method:'POST',body:JSON.stringify({model:m}),signal:AbortSignal.timeout(15000)}).then(r=>r.json()).catch(()=>null))?.capabilities?.includes('vision')
  let vision=options.vision
  if(vision&&!names.includes(vision)){
    console.warn('VISION_MODEL in .env is not installed. Choosing another model for photos.')
    vision=''
  }
  for(const m of vision?[]:names)if(await sees(m)){vision=m;break}

  allowed.push(...names)
  const modelPort=await openGate({allowed,route:name=>routes.get(name)??main?.origin})
  console.log(model?'Local model '+model+' ('+(selected.size/1e9).toFixed(1)+' GB).':'No local model yet. Nomi will suggest one that fits this computer.')

  const uiPort=await availablePort(ports.ui),ui='http://127.0.0.1:'+uiPort
  // The first start warms up behind a notice. A restart does not, so the page can be used at once.
  async function startServer(warming='1'){
    const child=app=spawn(process.execPath,['src/server/main.mjs'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','inherit','ipc'],env:{...process.env,
      PORT:String(uiPort),OLLAMA_PORT:String(modelPort),OLLAMA_MODEL:model,VISION_MODEL:vision||'',NOMI_LOCAL_MODELS:JSON.stringify(allowed),NOMI_WARMING:warming,
      NOMI_HUB:JSON.stringify({origin:main?.origin??'',gpu:main?.gpu??null,store:ownStore||defaultStore(),engine:engineFile,keys:keyFile,library:library()})}})
    child.on('message',async message=>{
      // A new Nomi window asked this one to make room.
      if(message==='quit'){console.log('Another Nomi window is taking over. Closing this one.');return requestStop()}
      if(message?.type!=='hub')return
      const answer={type:'hub',id:message.id}
      try{answer.result=await hubActions[message.op](message)}catch(e){answer.error=e.message;answer.code=e.code}
      if(child.connected)child.send(answer)
    })
    await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('The Nomi server did not start.')})])
    return child
  }
  await startServer()
  const page=await fetch(ui+'/').then(r=>r.text())
  // Every script and style that the page asks for has to be there.
  for(const [,file] of page.matchAll(/(?:src|href)="(\/[^"]+)"/g))if(!(await fetch(ui+file)).ok)throw Error('Missing file '+file)
  if((await get(ui+'/config')).model!==model)throw Error('The server started with another model.')

  const target=presenting?ui+'/present':ui
  if(presenting){
    if(!(await get(ui+'/config')).desk)throw Error('Open Start Nomi.cmd once to install the desk before presenting.')
    console.log('Preparing the local n8n workflow…')
    const began=Date.now(),patience=setInterval(()=>console.log('  Still starting n8n ('+Math.round((Date.now()-began)/1000)+' s). The first start on a computer takes the longest.'),20000)
    const ready=await post(ui+'/prepare-desk',{},290000).catch(()=>null).finally(()=>clearInterval(patience))
    if(!ready?.ok)throw Error('The n8n workflow did not start. Close any other Nomi or n8n window, then start Nomi again.')
    console.log('n8n is ready.')
  }
  if(tray){
    console.log('NOMI_UI='+ui)
    main?.child.once('exit',giveUp)
  }
  if(checking)console.log('Startup check passed at '+ui)
  else{
    if(process.platform==='win32'&&!flag('no-browser')){
      const opener=spawn('explorer.exe',[target],{stdio:'ignore',windowsHide:true})
      opener.on('error',()=>{})
      opener.unref()
    }
    console.log('Open '+target+' in Chrome or Edge.')
    let device='CPU'
    if(model){
      console.log('Loading the model…')
      const seconds=await warmUp(ui,'Reply with the word Ready.')
      const loaded=(await get(main.origin+'/api/ps')).models.find(m=>m.name===model)
      if(loaded?.size_vram>0)device=loaded.size_vram>=loaded.size?'GPU':'GPU + CPU'
      if(loaded)placement={type:'placement',model,device,gpuMiB:Math.round(loaded.size_vram/1048576),loadedMiB:Math.round(loaded.size/1048576)}
      if(placement)app.send(placement)
      console.log('Model ready on '+device+' in '+seconds+' s.')
      // The first desk question loads the long prompt, the encoder and n8n.
      if(presenting)await warmUp(ui,'When are you open?',{desk:true}).then(s=>console.log('Desk warmed up in '+s+' s.'),()=>console.log('The desk warm-up did not finish. The first answer may be slow.'))
    }
    app.send('ready')
    keepRunning(app,{
      start:()=>startServer('0'),
      stopping:()=>closing||cancel.signal.aborted,
      lost(why){
        console.log('\n  The Nomi server stopped by itself ('+why+'). Starting it again. The page reconnects in a few seconds.')
        try{appendFileSync(join(root,'data/server-stops.txt'),new Date().toISOString()+' '+why+'\n')}catch{}
      },
      async back(child){
        if(placement)child.send(placement)
        console.log('  Nomi is back.')
        // The earlier n8n notices that its server is gone and needs a moment to leave.
        for(let i=0;i<30&&(await Promise.all([ports.n8n,ports.broker].map(listening))).some(Boolean);i++)await sleep(300)
        await post(ui+'/prepare-desk',{},290000).then(r=>r.arrayBuffer()).catch(()=>{})
      },
      gaveUp(){
        console.log('  Nomi keeps stopping. Close it and open it again.')
        if(tray)giveUp()
      }
    })
    // Everyday chats open at once. n8n starts behind them, so the first desk question does not wait for it.
    if(!presenting)post(ui+'/prepare-desk',{},290000).then(r=>r.arrayBuffer()).catch(()=>{})
    if(tray){
      console.log('NOMI_READY='+device)
      await stopped
    }else{
      if(sharing){
        const {shareWithLaptop}=await import('./laptop.mjs')
        laptopPage=await shareWithLaptop({ui:uiPort,n8n:ports.n8n,scheme:plain?'http':'https'})
        for(const child of laptopPage.children)child.once('exit',()=>{if(!cancel.signal.aborted&&laptopPage)console.log('The laptop page has closed. Close Nomi and start it again to share it.')})
        console.log('\n  On your laptop, open Chrome or Edge at:\n\n     '+laptopPage.url+'\n\n  n8n editor for the laptop: '+laptopPage.n8n+'/workflow/NomiDesk01\n  Keep this computer on, awake and online until you are done.\n')
      }
      await warnAboutTray()
      const keyboard=createInterface({input:process.stdin,output:process.stdout})
      keyboard.once('SIGINT',()=>keyboard.close())
      console.log('Press Enter here when finished to stop Nomi.')
      try{await Promise.race([once(keyboard,'line'),once(keyboard,'close'),stopped])}
      finally{keyboard.close();process.stdin.pause()}
    }
  }
}catch(error){
  if(!cancel.signal.aborted){
    // A person at a desk needs the reason, not a stack trace.
    console.error('\n  '+error.message+'\n')
    if(process.env.NOMI_DEBUG==='1')console.error(error.stack)
    process.exitCode=1
  }
}finally{
  closing=true
  if(tray)requestStop()
  const page=laptopPage
  laptopPage=null
  await page?.stop()
  for(const gate of gates){gate.close();gate.closeAllConnections()}
  try{
    if(app?.connected&&app.exitCode===null){
      const closed=once(app,'message')
      app.send('shutdown',()=>{})
      await Promise.race([closed,sleep(8500,null,{ref:false})])
    }
    await stopChild(app)
    for(const {child,origin} of servers.filter(s=>s.child.exitCode===null)){
      const loaded=await fetch(origin+'/api/ps',{signal:AbortSignal.timeout(5000)}).then(r=>r.json()).catch(()=>null)
      for(const m of loaded?.models??[])await fetch(origin+'/api/generate',{method:'POST',body:JSON.stringify({model:m.name,keep_alive:0}),signal:AbortSignal.timeout(12000)}).then(r=>r.arrayBuffer()).catch(()=>{})
    }
  }finally{for(const server of servers)await stopChild(server.child)}
}
console.log(process.exitCode?'Nomi closed.':'Nomi stopped.')
await sleep(100) // Windows needs a moment to close the last connections.
process.exit(process.exitCode??0)
