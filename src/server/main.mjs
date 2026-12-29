// The web server behind the page. It listens on this computer only and accepts requests
// from its own page only. The launcher in src/launcher/start.mjs starts it.
import {createServer} from 'node:http'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {freemem,totalmem} from 'node:os'
import {join} from 'node:path'
import {WebSocketServer} from 'ws'
import {ports} from '../ports.mjs'
import {settings,reply as modelReply,cloudTranscribe,contextSize} from '../models/chat.mjs'
import {keyring,providers as cloudProviders} from '../models/keys.mjs'
import {createHub} from '../models/hub.mjs'
import * as speech from '../speech/ai.mjs'
import * as voices from '../speech/voices.mjs'
import {warmPiper} from '../speech/piper.mjs'
import {download} from '../speech/packs.mjs'
import {activeDesk,chooseDesk,deskFile,listDesks,loadDesk,removeDesk,saveDesk,summary} from '../desk/desk.mjs'
import {followUp} from '../desk/follow-up.mjs'
import {collectAssets,longLived,root,typeOf} from './assets.mjs'
import {openStore} from './store.mjs'
import {chatMessages} from './prompt.mjs'

process.chdir(root)
const env=process.env,port=Number(env.PORT||ports.ui),boot=Date.now()
const {assets,voiceActivity,wakeWord}=collectAssets()
const kokoro=voices.installed&&env.NOMI_KOKORO!=='0'
// The desk needs the encoder for its guides and n8n for its workflow.
const deskReady=['weights/encoder/onnx/model_quantized.onnx','src/workflow/engine/node_modules/n8n/bin/n8n'].every(f=>existsSync(join(root,f)))

const config=settings()
if(!config.history)env.NOMI_N8N_HISTORY='0'
let model=env.OLLAMA_MODEL??(config.preferred||''),models=env.NOMI_LOCAL_MODELS?JSON.parse(env.NOMI_LOCAL_MODELS):[model].filter(Boolean)
let vision=(env.VISION_MODEL||config.vision)||null
const ollama='http://127.0.0.1:'+Number(env.OLLAMA_PORT||11434)
let speechModels=speech.speechModels()

mkdirSync('data',{recursive:true})
const store=openStore(env.NOMI_DB||'data/nomi.sqlite')

// The workflow loads on the first desk question. It asks for the desk on every turn.
let service
const desk=()=>service??=import('../desk/service.mjs').then(loaded=>{
  loaded.configure({origin:ollama,model,vision,ticketFile:env.NOMI_DB===':memory:'?null:'data/tickets.json'})
  return loaded
})
const currentDesk=()=>{try{return activeDesk()}catch{return null}}
const deskConfig=()=>{const d=deskReady&&currentDesk();return d?summary(d):null}

// Load voice and listener beside the chat model, so the first spoken question is not slower.
if(kokoro)speech.warmVoice().catch(()=>{})
if(voices.voices.includes('en_lessac'))warmPiper('en_lessac').catch(()=>{})
if(speechModels.length)speech.transcribe(Buffer.alloc(32000),speechModels.includes('small')?'small':speechModels[0]).catch(()=>{})

// ---- Launcher ------------------------------------------------------------------------
// The launcher owns Ollama. A bare `node src/server/main.mjs` has no model page.
const setup=process.send&&env.NOMI_HUB?JSON.parse(env.NOMI_HUB):null
const keys=keyring({initial:config.keys,file:setup?.keys??null})
await keys.loaded
let warming=env.NOMI_WARMING==='1'&&!!process.send,placement,hub=null
const asks=new Map()
let askId=0
const launcher=(op,data={})=>new Promise((resolve,reject)=>{
  const id=++askId
  asks.set(id,{resolve,reject})
  process.send({type:'hub',id,op,...data})
})
if(process.send){
  process.on('message',async message=>{
    if(message==='ready')warming=false
    if(message?.type==='placement')placement=message
    if(message?.type==='hub'&&asks.has(message.id)){
      const {resolve,reject}=asks.get(message.id)
      asks.delete(message.id)
      message.error?reject(Object.assign(Error(message.error),{code:message.code})):resolve(message.result)
    }
    if(message==='shutdown'){
      for(const socket of sockets.clients)socket.close(1001,'Nomi stopped')
      server.close()
      await stopServices()
      process.send?.('stopped')
    }
  })
  process.once('disconnect',async()=>{await stopServices();process.exit(0)})
}
async function stopServices(){hub?.close();if(service)await (await service).closeServices()}

if(setup){
  const shared=new Map(),gpu={...setup.gpu}
  hub=createHub({gpu,store:setup.store,file:setup.engine,download,
    speech:{
      installed:()=>[...speechModels,...voices.voices,...(kokoro?['kokoro']:[])],
      changed(){speechModels=speech.speechModels();voices.refreshVoices()}
    },
    host:{
      origin:id=>shared.get(id)??(setup.origin||null),
      library:()=>setup.library,
      allow:names=>launcher('allow',{names}),
      async openLibrary(id){if(!shared.has(id))shared.set(id,await launcher('open',{model:id}))},
      async retry(){const found=await launcher('retry');setup.origin=found.origin;Object.assign(gpu,found.gpu)}
    },
    onChange(state){
      models=state.installed.filter(m=>!m.library||shared.has(m.id)).map(m=>m.id)
      model=state.current
      vision=state.vision
      placement=state.placement??placement
      service?.then(loaded=>loaded.configure({model,vision}))
    }})
  hub.start(model)
  hub.refresh().catch(()=>{})
}
/** The cloud model for one request, or null when that provider has no key. */
function cloudTarget({mode,provider='',cloudModel}){
  const id=mode==='gemini'?'gemini':provider
  if(!Object.hasOwn(cloudProviders,id)||!keys.has(id))return null
  const name=cloudModel??(id==='gemini'?config.gemini:null)
  return /^[\w.:\/~-]{1,120}$/.test(name)?{id,key:keys.get(id),model:name}:null
}

// ---- Requests --------------------------------------------------------------------------
const trusted=req=>['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host)&&(!req.headers.origin||req.headers.origin==='http://'+req.headers.host)
async function body(req,limit){
  const parts=[]
  let size=0
  for await(const chunk of req){if((size+=chunk.length)>limit)return null;parts.push(chunk)}
  return Buffer.concat(parts)
}
const memory=()=>({ram:totalmem(),free:freemem(),rss:process.memoryUsage().rss,uptime:process.uptime(),chats:store.count()})
const pages={
  '/config':()=>({
    model,models,vision,hub:!!hub,warming,contextSize,
    providers:keys.view().filter(p=>p.connected).map(({id,name,speech})=>({id,name,speech})),
    gemini:keys.has('gemini')?config.gemini:null,
    speechModels,kokoro,voices:voices.voices,voiceActivity,wakeWord,
    embeddings:deskReady,desk:deskConfig()
  }),
  '/chats':()=>store.chats(),
  '/records':()=>store.records(),
  '/desk':()=>({active:currentDesk()?.id??null,desks:listDesks()}),
  '/tickets':async()=>deskReady?(await desk()).tickets.list().map(({session,...t})=>t):[],
  '/models':async()=>({...(hub?await hub.snapshot():{hub:false}),config:{model,models,vision,speechModels,voices:voices.voices,kokoro},providers:keys.view()}),
  async '/health'(){
    if(warming)return {warming:true,elapsed:Date.now()-boot}
    const origin=hub?setup.origin:ollama
    const found=origin&&await fetch(origin+(hub?'/api/version':'/api/tags'),{signal:AbortSignal.timeout(8000)}).then(r=>r.ok?r.json():null).catch(()=>null)
    // A computer without a model yet is not offline. It needs a choice.
    return {placement,model,setup:!!hub&&!model,models:!found?(hub&&!origin?[]:null):hub?models:found.models.map(m=>m.name),...memory()}
  }
}

async function transcribe(req,json){
  const sound=await body(req,1000000)
  if(!sound)return json({},413)
  if(sound.length<4800||sound.length%2)return json({},400)
  const started=performance.now(),language=req.headers['x-nomi-language']||'',provider=req.headers['x-nomi-provider']
  const took=()=>Math.round(performance.now()-started)
  // Cloud listening is off until the user turns it on in this tab.
  if(provider){
    if(!keys.has(provider)||!cloudProviders[provider]?.speech||req.headers['x-nomi-consent']!=='1')return json({error:'Cloud listening is off'},403)
    const text=await cloudTranscribe({id:provider,key:keys.get(provider)},sound,language,AbortSignal.timeout(30000)).catch(e=>({status:e.status??0}))
    return typeof text==='string'?json({text,ms:took()}):json({error:'cloud',status:text.status},502)
  }
  const chosen=req.headers['x-nomi-speech']||'base.en'
  if(!speechModels.includes(chosen))return json({error:'Speech model unavailable'},400)
  if(language&&(!['base','small','turbo'].includes(chosen)||!['english','french','arabic'].includes(language)))return json({error:'Invalid language'},400)
  return json({text:await speech.transcribe(sound,chosen,language),ms:took()})
}

const modelActions={
  '/keys':({provider,key,remember})=>keys.connect(provider,typeof key==='string'?key.trim():'',remember===true),
  '/keys/models':async({provider})=>({models:await keys.list(provider)}),
  '/keys/forget':({provider})=>{keys.forget(provider);return {}},
  '/models/pull':({name})=>({job:hub.pullChat(typeof name==='string'?name.trim():'').id}),
  '/models/pack':({name})=>({job:hub.pullPack(name).id}),
  '/models/cancel':({id})=>{hub.cancel(id);return {}},
  '/models/refresh':async()=>{await hub.refresh();return {}},
  '/models/retry':async()=>{await hub.retry();return {}},
  '/models/use':async({name})=>{await hub.use(name);return {}},
  '/models/setup':async({name})=>{await hub.applySetup(name);return {}},
  '/models/test':()=>hub.test()
}
async function modelAction(url,data,json){
  if(!url.startsWith('/keys')&&!hub)return json({error:'Start Nomi with its launcher to manage models.'},409)
  if(warming&&['/models/use','/models/setup','/models/test'].includes(url))return json({error:'Nomi is still starting. Try again in a moment.'},409)
  // Keep replies and the reason apart from the key itself.
  try{return json(await modelActions[url](data))}
  catch(e){return json({error:e.code?e.message:'That did not work. Try again.',code:e.code},e.code==='no-ollama'?503:400)}
}

async function deskAction(url,data,json){
  try{
    if(url==='/desk/open')return json(loadDesk(data.id))
    if(url==='/desk/use')chooseDesk(data.id)
    else if(url==='/desk/save')saveDesk(data.id,data.desk)
    else if(url==='/desk/remove')removeDesk(data.id)
    else return json({},404)
    if(service)(await service).setDesk(activeDesk())
    return json({active:activeDesk().id,desks:listDesks(),desk:deskConfig()})
  }catch(e){
    if(e.code!=='DESK')throw e
    return json({error:e.message},400)
  }
}

/** One answer, from the desk or straight from the model, as newline-separated JSON. */
async function generate(data,res,json){
  const {id,temporary,messages,image,excerpts,spoken,readAloud,replyLanguage,engine={},cloudConfirmed}=data
  if(typeof id!=='string'||!id||!Array.isArray(messages)||!messages.length||!messages.every(m=>['user','assistant'].includes(m?.role)&&typeof m.content==='string'))return json({},400)
  const mode=engine.mode??'local',chosen=engine.model??model,target=mode==='local'?null:cloudTarget(engine)
  if(warming&&id!=='rehearsal'&&mode==='local')return json({},503)
  if(image&&(!vision||typeof image!=='string'||image.length>4000000))return json({},400)
  if(excerpts!==undefined&&(!Array.isArray(excerpts)||excerpts.length>4||excerpts.some(s=>typeof s!=='string'||s.length>1200)))return json({},400)
  if(!['gemini','cloud'].includes(mode)&&!models.includes(chosen))return json({error:'Model unavailable'},400)
  if(mode!=='local'&&(!target||!['gemini','cloud','backup'].includes(mode)||cloudConfirmed!==true||image||excerpts?.length||messages.at(-1).role!=='user'||messages.at(-1).file))
    return json({error:'Cloud access disabled for this request'},403)
  const stop=new AbortController()
  res.on('close',()=>stop.abort())
  let cloudStatus
  const answer=(request,signal)=>modelReply({config,mode,cloud:target,origin:ollama,body:request,signal,desk:!!data.desk})
    .catch(e=>{if(target)cloudStatus=e.status??0;throw e})
  const stream=()=>res.setHeader('Content-Type','application/x-ndjson')
  if(data.desk){
    if(!deskReady)return json({error:'Desk unavailable'},503)
    stream()
    res.write(JSON.stringify({stage:'Checking the desk'})+'\n')
    try{
      const running=await desk()
      const result=await running.run(followUp(messages,running.currentDesk()),{model:chosen,signal:stop.signal,chat:answer,id,photo:image})
      if(!res.destroyed)res.end(JSON.stringify(result)+'\n')
    }catch(error){
      if(env.NOMI_DEBUG==='1')console.error(error)
      if(!res.destroyed)res.end(JSON.stringify(cloudStatus===undefined?{error:'desk'}:{error:'cloud',status:cloudStatus})+'\n')
    }
    return
  }
  const records=!temporary&&mode==='local'?store.records():[]
  const reply=await answer({model:image?vision:chosen,messages:chatMessages({messages,records,excerpts,image,language:replyLanguage,readAloud,spoken}),
    stream:true,think:false,options:{num_ctx:contextSize,num_predict:spoken===true?200:1800}},stop.signal).catch(e=>{if(cloudStatus===undefined)throw e})
  if(!reply)return json({error:'cloud',status:cloudStatus},502)
  stream()
  if(reply.provider)return res.end(JSON.stringify(reply)+'\n')
  for await(const chunk of reply.body)res.write(chunk)
  res.end()
}
async function title({id,messages,title:before,engine={}},json){
  const chosen=engine.model??model
  if(!models.includes(chosen)||typeof messages?.[0]?.content!=='string')return json({},400)
  const result=await fetch(ollama+'/api/chat',{method:'POST',signal:AbortSignal.timeout(30000),body:JSON.stringify({
    model:chosen,stream:false,think:false,options:{num_ctx:contextSize,num_predict:24},
    messages:[{role:'system',content:'Return only a short plain title, maximum six words, for this conversation.'},{role:'user',content:messages[0].content.slice(0,1000)}]
  })})
  const name=(await result.json()).message?.content?.trim().split('\n')[0].replace(/^["“]|["”.]$/g,'').slice(0,70)
  if(!name)return json({},502)
  store.retitle(id,name,before)
  return json({title:name})
}

const actions={
  '/quit':(_,json)=>{if(!process.send)return json({},404);json({});process.send('quit')},
  '/voice':(data,json,res)=>voices.voiceResponse(data,res,json),
  async '/prepare-desk'(_,json){
    if(!deskReady)return json({ready:false},503)
    try{await (await desk()).ready();return json({ready:true})}
    catch(error){if(env.NOMI_DEBUG==='1')console.error(error);return json({ready:false},503)}
  },
  '/tickets/resolve':async({id},json)=>json({},deskReady&&(await desk()).tickets.resolve(id)?200:404),
  async '/embed'({input},json){
    if(!deskReady||!Array.isArray(input)||!input.length||input.length>33||input.some(s=>typeof s!=='string'||s.length>3000))return json({},400)
    const embeddings=[]
    for(let i=0;i<input.length;i+=6)embeddings.push(...await speech.embed(input.slice(i,i+6)))
    return json({embeddings})
  },
  '/record':({id,record},json)=>json({},typeof id==='string'&&id&&store.keepRecord(id,record)?200:400),
  '/photo':({id,image},json)=>json({},typeof image==='string'&&store.keepPhoto(id,Buffer.from(image,'base64'))?200:400),
  '/delete':({id},json)=>{store.remove(String(id));return json({})},
  '/rename':({id,title:name},json)=>{
    if(typeof name!=='string'||!name.trim()||name.length>100)return json({},400)
    return json({},store.rename(id,name.trim())?200:404)
  },
  '/save':({id,title:name,messages,temporary},json)=>{
    if(temporary||typeof id!=='string'||!id||typeof name!=='string'||!Array.isArray(messages)||!messages.every(m=>['user','assistant'].includes(m?.role)&&typeof m.content==='string'))return json({},400)
    store.save(id,name,messages)
    return json({})
  },
  '/title':title,
  '/generate':(data,json,res)=>generate(data,res,json)
}

export const server=createServer(async(req,res)=>{
  const url=req.url.split('?')[0]
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  const json=(data,status=200)=>{
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(data))
  }
  if(!trusted(req))return json({},403)
  try{
    if(req.method==='GET'){
      const file=Object.hasOwn(assets,url)?assets[url]:url.startsWith('/samples/')?deskFile(...url.slice(9).split('/')):null
      if(file){
        res.setHeader('Content-Type',typeOf(file))
        if(longLived(url))res.setHeader('Cache-Control','private, max-age=86400')
        return res.end(readFileSync(file))
      }
      if(Object.hasOwn(pages,url))return json(await pages[url]())
      const photo=url.startsWith('/photo/')&&store.photo(url.slice(7))
      if(photo){res.writeHead(200,{'Content-Type':'image/jpeg'});return res.end(photo)}
      return json({},404)
    }
    if(req.method!=='POST')return json({},405)
    if(url==='/transcribe'&&req.headers['content-type']==='application/octet-stream')return await transcribe(req,json)
    if(req.headers['content-type']!=='application/json')return json({},404)
    const raw=await body(req,5000000)
    if(!raw)return json({},413)
    const data=JSON.parse(raw)
    if(Object.hasOwn(modelActions,url))return await modelAction(url,data,json)
    if(url.startsWith('/desk/'))return deskReady?await deskAction(url,data,json):json({error:'Open Start Nomi.cmd to install the desk.'},503)
    if(Object.hasOwn(actions,url))return await actions[url](data,json,res)
    return json({},404)
  }catch(error){
    if(env.NOMI_DEBUG==='1')console.error(url,error)
    if(!res.headersSent)json({},url==='/generate'?502:400)
    else res.destroy()
  }
})
// The page keeps one socket open, only to notice at once when Nomi stops.
const sockets=new WebSocketServer({server,path:'/alive',maxPayload:16,verifyClient:({req})=>trusted(req)})
server.on('close',()=>{void stopServices()})
server.listen(port,'127.0.0.1',()=>console.log('Nomi at http://localhost:'+port))
