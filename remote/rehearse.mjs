// A self-contained local bench. No account, model download, persistent DB or public listener.
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {settings,childEnvironment,chooseLocal} from '../providers.mjs'
import {bridge} from './bridge.mjs'
import {execute} from './telegram.mjs'
import {performance} from 'node:perf_hooks'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline/promises'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
async function availablePort(preferred=0){
  const probe=createServer()
  probe.listen(preferred,'127.0.0.1')
  try{await once(probe,'listening')}
  catch(err){
    if(!preferred||!['EADDRINUSE','EACCES'].includes(err.code))throw err
    const fallback=await availablePort()
    console.warn('Port '+preferred+' is unavailable. Using '+fallback+' for Nomi.')
    return fallback
  }
  const port=probe.address().port
  await new Promise(resolve=>probe.close(resolve))
  return port
}
const address='127.0.0.1:'+await availablePort()
const base='http://'+address
const services=[]
let started=false
async function serve(opts,port=0){
  const s=bridge(opts)
  services.push(s)
  s.listen(port,'127.0.0.1')
  await once(s,'listening')
  return 'http://127.0.0.1:'+s.address().port
}
const presenting=process.argv.includes('--present')
if(presenting)Object.assign(process.env,{NOMI_DB:':memory:',MS_CLIENT_ID:'',SCHOOL_EMAIL:''})
const hosting=process.argv.includes('--desktop')
const testing=process.argv.includes('--test-pc')
const interactive=hosting||testing||process.argv.includes('--open')
const tray=process.argv.includes('--tray')&&interactive&&!hosting&&!testing
const cancel=new AbortController()
let finished
const stopped=new Promise(resolve=>{finished=resolve})
function requestStop(){
  if(cancel.signal.aborted)return
  cancel.abort()
  finished()
}
if(tray){
  // Only the owning launcher has the write end. Its exit also closes stdin.
  const commands=createInterface({input:process.stdin})
  commands.on('line',line=>{if(line==='stop')requestStop()})
  commands.on('close',requestStop)
}
if(testing){
  if(hosting||process.argv.includes('--text-only'))throw Error('Choose desktop test mode alone.')
  for(const port of [3212,13219,13220]){
    if(await availablePort(port)!==port)throw Error('Port '+port+' is busy. Close the earlier Nomi launcher if it is still running, then retry.')
  }
  process.env.NOMI_DB='data/desktop-test.sqlite'
  process.env.NOMI_PC_TEST='1'
  console.log('Main PC test. Separate test history. No laptop connection needed.')
}
if(hosting&&!/^[a-f0-9]{64}$/i.test(process.env.NOMI_BRIDGE_KEY||''))throw Error('Configure NOMI_BRIDGE_KEY first. See README.md.')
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
const options=settings()
if(options.store)process.env.OLLAMA_MODELS=options.store
const modelStore=fileURLToPath(new URL('../models/',import.meta.url))
if(process.argv.includes('--cpu'))process.env.NOMI_CPU='1'
// Let Ollama size the offload against live VRAM, including partial GPU fits.
// A single high-utilisation sample must not lock a whole session to CPU.
if(process.env.NOMI_CPU==='1'){
  process.env.CUDA_VISIBLE_DEVICES='-1'
  console.log('Using the local model on CPU. For GPU acceleration, free the GPU and restart Nomi.')
}
const service=spawn('ollama',['serve'],{windowsHide:true,env:{...childEnvironment(process.env), ...(!process.env.OLLAMA_MODELS&&existsSync(join(modelStore,'manifests'))?{OLLAMA_MODELS:modelStore}:{}),OLLAMA_HOST:address,OLLAMA_NO_CLOUD:'1',OLLAMA_NOPRUNE:'1',OLLAMA_FLASH_ATTENTION:process.env.OLLAMA_FLASH_ATTENTION??'1',OLLAMA_NUM_PARALLEL:'1',OLLAMA_KEEP_ALIVE:interactive?'30m':'2m'},stdio:['ignore','pipe','pipe']})
let spawnError
service.on('error',err=>{spawnError=err})
let logs=''
for(const stream of [service.stdout,service.stderr])stream.on('data',data=>{
  logs=(logs+data.toString()).slice(-16000)
  if(logs.includes('Listening on '+address)&&logs.includes('Ollama cloud disabled: true'))started=true
})
let model,app
const get=async url=>{
  const r=await fetch(url,{signal:AbortSignal.timeout(30000)})
  if(!r.ok)throw Error('Startup check failed at '+new URL(url).pathname+' ('+r.status+')')
  return r.json()
}
try{
  for(let i=0;!started&&!spawnError&&i<150&&service.exitCode===null;i++)await sleep(200,null,{signal:cancel.signal})
  cancel.signal.throwIfAborted()
  if(spawnError)throw spawnError
  if(!started||service.exitCode!==null){
    const reason=logs.split(/\r?\n/).filter(line=>/^(error:|fatal:)|level=ERROR/i.test(line)&&!line.includes('env=')).at(-1)
    throw Error('Ollama startup failed at '+address+'. '+(reason?.slice(0,350)||
      (service.exitCode!==null?'Exited with code '+service.exitCode:
       logs.includes('Listening on '+address)?'Cloud-off mode unconfirmed. Check your Ollama version.':'No listener confirmed after 30 seconds.')))
  }
  console.log('Ollama is starting. Checking the local model and GPU…')
  const {models}=await get(base+'/api/tags')
  const {name,names}=chooseLocal(models,options.preferred)
  const selected=models.find(m=>m.name===name)
  if(!selected||selected.remote_host||selected.remote_model)throw Error('Missing local model in the local Ollama store. See README.md for the model import command.')
  model=name
  // Use the chat model for photos when it can see, otherwise any installed model that can.
  const sees=async m=>(await fetch(base+'/api/show',{method:'POST',body:JSON.stringify({model:m}),signal:AbortSignal.timeout(15000)}).then(r=>r.json()).catch(()=>null))?.capabilities?.includes('vision')
  let vision=options.vision
  if(vision&&!names.includes(vision))throw Error('VISION_MODEL is not installed. Run ollama pull '+vision+' or clear the setting in .env.')
  for(const m of vision?[]:names)if(await sees(m)){vision=m;break}
  const config={key:hosting?process.env.NOMI_BRIDGE_KEY:randomBytes(32).toString('hex'),models:hosting?[model]:names}
  const desktop=await serve({...config,desktop:true,origin:base},hosting?3212:0)
  const laptop=await serve({...config,desktop:false,origin:desktop})
  assert.equal((await fetch(desktop+'/api/tags')).status,401)
  assert.deepEqual((await get(laptop+'/api/tags')).models.map(m=>m.name).sort(),[...config.models].sort())
  console.log('Local-only model',model,selected.size,'bytes. Gateway checks passed.')
  const uiPort=await availablePort(testing?13220:13219)
  const classic=!hosting&&(interactive||process.argv.includes('--check-only'))&&!process.argv.includes('--text-only')
  app=spawn(process.execPath,['server.js',classic?'--classic':'--text-only'],{cwd:fileURLToPath(new URL('../',import.meta.url)),windowsHide:true,env:{...process.env,NOMI_LOCAL_MODELS:JSON.stringify(config.models),NOMI_WARMING:'1',PORT:String(uiPort),OLLAMA_MODEL:model,VISION_MODEL:vision,OLLAMA_PORT:new URL(laptop).port},stdio:['ignore','pipe','inherit','ipc']})
  await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Could not start Nomi')})])
  const ui='http://127.0.0.1:'+uiPort
  assert.equal((await fetch(ui+'/')).status,200)
  if(classic){
    assert.ok(Array.isArray(await get(ui+'/chats')))
    for(const path of ['/app.js','/style.css','/icons.js','/inter.woff2','/marked.js','/highlight.js','/purify.js','/study.js','/logic.js','/library.js','/present','/live.js','/neural.js','/wake.js','/local-voice.js','/motion.css','/motion.js',...((await get(ui+'/config')).services?['/student.js']:[])]){
      const asset=await fetch(ui+path)
      assert.equal(asset.status,200,'Missing '+path)
      await asset.arrayBuffer()
    }
  }else assert.equal((await fetch(ui+'/chats')).status,404)
  assert.equal((await get(ui+'/config')).model,model)
  console.log(classic?'Nomi classic interface and local history ready.':'Nomi text interface and history isolation passed.')
  const target=testing?ui+'/test':presenting?ui+'/present':ui
  if(presenting){
    if(!(await get(ui+'/config')).services)throw Error('Run Setup-Nomi.cmd to install campus services before presenting.')
    console.log('Preparing the local n8n workflow…')
    const ready=await fetch(ui+'/prepare-services',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(150000)})
    if(!ready.ok)throw Error('Campus workflow failed to start. Close other Nomi sessions and check ports 5689 and 13221.')
    console.log('n8n is ready. Temporary presentation at '+target)
  }
  if(testing){
    assert.equal((await fetch(target)).status,200)
    assert.equal((await get(ui+'/config')).pcTest,true)
  }
  if(tray){
    cancel.signal.throwIfAborted()
    console.log('NOMI_UI='+ui)
    for(const child of [app,service])child.once('exit',()=>{
      if(!cancel.signal.aborted){process.exitCode=1;requestStop()}
    })
  }
  if(interactive&&!hosting&&process.platform==='win32'&&!process.argv.includes('--no-browser')){
    console.log('Open '+target+' now. Keep this window open.')
    const chrome=testing&&[process.env.ProgramFiles,process.env.LOCALAPPDATA,process.env['ProgramFiles(x86)']].filter(Boolean).map(dir=>join(dir,'Google/Chrome/Application/chrome.exe')).find(existsSync)
    const opener=spawn(chrome||'explorer.exe',[target],{stdio:'ignore',windowsHide:true})
    opener.on('error',()=>console.warn('Open '+target+' in your browser.'))
    opener.unref()
  }
  if(process.argv.includes('--check-only')){
    console.log('Startup check passed at '+ui)
  }else{
    if(interactive)console.log('Warming the local model. This can take several minutes.')
    let device='CPU'
    const prompts=interactive?['Reply with the word Ready.']:['Reply with the number only. What is 18 + 24?', 'En SQL, quelle clause filtre les groupes après GROUP BY ? Donne uniquement son nom.', 'Reply only with the number of minutes in two hours.']
    for(const text of prompts){
      const start=performance.now()
      const r=await fetch(ui+'/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'rehearsal',temporary:true,messages:[{role:'user',content:text}]}),signal:AbortSignal.any([cancel.signal,AbortSignal.timeout(185000)])})
      if(!r.ok)throw Error('Bridge HTTP '+r.status)
      let buf='',first,answer='',done
      for await(const part of r.body.pipeThrough(new TextDecoderStream())){
        const lines=(buf+part).split('\n')
        buf=lines.pop()
        for(const line of lines.filter(Boolean)){
          const event=JSON.parse(line)
          if(event.error)throw Error('Ollama stream failed')
          if(event.message?.content){first??=performance.now();answer+=event.message.content}
          if(event.done)done=event
        }
      }
      assert.ok(done&&first&&answer.trim(),'Missing final or visible response')
      const totalMs=Math.round(performance.now()-start)
      const proc=(await get(base+'/api/ps')).models.find(m=>m.name===model)
      assert.ok(proc&&proc.digest===selected.digest,'Ollama did not confirm the selected model')
      if(proc.size_vram>0)device=proc.size_vram>=proc.size?'GPU':'GPU + CPU'
      app.send({type:'placement',model,device,gpuMiB:Math.round(proc.size_vram/1048576),loadedMiB:Math.round(proc.size/1048576)})
      console.log(JSON.stringify({answer,firstMs:Math.round(first-start),totalMs,tokensPerSecond:Math.round(done.eval_count*1e10/done.eval_duration)/10,loadedMiB:Math.round(proc?.size/1048576),gpuMiB:Math.round(proc?.size_vram/1048576)}))
    }
    if(presenting){
      // The first desk question loads the long prompt, the encoder and n8n. Do that before the audience arrives.
      const start=performance.now()
      const r=await fetch(ui+'/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'rehearsal',temporary:true,campus:true,messages:[{role:'user',content:'What do I need to collect my order?'}]}),signal:AbortSignal.any([cancel.signal,AbortSignal.timeout(60000)])}).then(async r=>r.ok&&(await r.text()).includes('"service"')).catch(()=>false)
      cancel.signal.throwIfAborted()
      console.log(r?'Print desk warmed up in '+((performance.now()-start)/1000).toFixed(1)+' s.':'The print desk warm-up did not finish. The first answer may be slow.')
    }
    app.send('ready')
    const offline=(url,opts)=>{assert.ok(url.startsWith('http://127.0.0.1:11434/api/'));return fetch(url.replace('http://127.0.0.1:11434',base),opts)}
    if(hosting&&process.argv.includes('--share')){
      const {share}=await import('./connect.mjs')
      await share()
    }else if(testing&&process.argv.includes('--once')){
      console.log('Model response received. Closing this automated test.')
    }else if(tray){
      console.log('NOMI_READY='+device)
      await stopped
    }else if(interactive){
      console.log(hosting?'Desktop ready on 127.0.0.1:3212. Keep this window open while using the laptop.':'Open '+target+' in your browser.')
      const rl=createInterface({input:process.stdin,output:process.stdout})
      rl.once('SIGINT',()=>rl.close())
      try{
        console.log('Press Enter here when finished to unload the model and stop Nomi.')
        await Promise.race([once(rl,'line'),once(rl,'close')])
      }finally{rl.close();process.stdin.pause()}
    }else console.log('Bot path without contacting Telegram:',await execute({op:'ask',text:'Reply only with the result of 17 + 8.'},{OLLAMA_MODEL:model},offline))
  }
}catch(error){
  if(!tray||!cancel.signal.aborted)throw error
}finally{
  if(tray)requestStop()
  for(const s of services){s.close();s.closeAllConnections()}
  try{
    if(app?.connected&&app.exitCode===null){
      const closed=once(app,'message')
      app.send('shutdown',()=>{})
      await Promise.race([closed,sleep(8500,null,{ref:false})])
    }
    await stopChild(app)
    if(started&&model&&service.exitCode===null){
      const unload=await fetch(base+'/api/generate',{method:'POST',body:JSON.stringify({model,keep_alive:0}),signal:AbortSignal.timeout(12000)}).catch(()=>null)
      if(unload?.ok)await unload.arrayBuffer()
      else console.warn('Unload not confirmed. Stopping the private server.')
    }
  }finally{await stopChild(service)}
}
console.log('Nomi stopped. Private server and interface closed.')
if(interactive)process.exit(process.exitCode??0)
