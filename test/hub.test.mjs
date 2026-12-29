import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {chatModels,speechPacks,voicePacks,setups,fit,recommend,validName,fullName,parseGpu} from '../src/models/catalog.mjs'
import {keyring,providers} from '../src/models/keys.mjs'
import {listLibrary} from '../src/models/library.mjs'
import {createHub,readEngine} from '../src/models/hub.mjs'
import {compatibleChat,cloudTranscribe,childEnvironment,settings} from '../src/models/chat.mjs'
import {remaining,pace,dotRow,size,cloudFailure} from '../web/js/pages/model-facts.js'

const folder=t=>{const dir=mkdtempSync(join(tmpdir(),'nomi-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir}
const settled=async check=>{for(let i=0;i<100;i++){if(check())return;await sleep(10)}assert.fail('Timed out')}

test('every setup names a model, listener and voice that Nomi knows',()=>{
  for(const s of setups){
    assert.ok(chatModels.some(m=>m.id===s.chat),s.chat)
    assert.ok(speechPacks.some(p=>p.id===s.speech),s.speech)
    assert.ok(voicePacks.some(p=>p.id===s.voice),s.voice)
  }
})
test('each kind of computer gets a setup it can run',()=>{
  assert.equal(recommend({vram:24,ram:64,cores:12}),'max')
  assert.equal(recommend({vram:12,ram:32,cores:8}),'studio')
  assert.equal(recommend({vram:8,ram:16,cores:8}),'studio')
  assert.equal(recommend({vram:6,ram:16,cores:6}),'balanced')
  assert.equal(recommend({vram:4,ram:16,cores:4}),'balanced')
  assert.equal(recommend({vram:3,ram:8,cores:4}),'light')
  assert.equal(recommend({vram:0,ram:16,cores:8}),'balanced')
  assert.equal(recommend({vram:0,ram:8,cores:4}),'light')
  assert.equal(recommend({vram:0,ram:4,cores:2}),'cloud')
  assert.equal(fit(5.3,{vram:12,ram:32}),'gpu')
  assert.equal(fit(18,{vram:12,ram:32}),'shared')
  assert.equal(fit(3.4,{vram:0,ram:16}),'cpu')
  assert.equal(fit(18,{vram:0,ram:16}),'no')
})
test('the graphics card is read from the Ollama log, whatever the brand',()=>{
  const line=(library,name,total)=>'time=x level=INFO source=types.go:32 msg="inference compute" id=0 library='+library+' name=GPU0 description="'+name+'" type=discrete total="'+total+' GiB" available="1.0 GiB"\n'
  assert.deepEqual(parseGpu(line('CUDA','NVIDIA GeForce RTX 4070 SUPER','12.0')),{name:'NVIDIA GeForce RTX 4070 SUPER',library:'CUDA',vram:12})
  assert.equal(parseGpu(line('Vulkan','Intel Arc','4.0')+line('ROCm','AMD Radeon RX 7800','16.0')).name,'AMD Radeon RX 7800')
  assert.equal(parseGpu(line('cpu','cpu','31.0')),null)
  assert.equal(parseGpu('no card'),null)
})
test('model names are checked before they reach Ollama',()=>{
  for(const name of ['qwen3.5:4b','llama3.2','hf.co/someone/Some-Model-GGUF:Q4_K_M'])assert.ok(validName(name),name)
  for(const name of ['','bad name','../secret','a:b:c','http://x/y','gpt-oss:120b-cloud','x;rm',null])assert.ok(!validName(name),String(name))
  assert.equal(fullName('llama3.2'),'llama3.2:latest')
})
test("models in Ollama's own folder are found without starting it",t=>{
  const store=folder(t)
  const add=(path,size)=>{const file=join(store,path);mkdirSync(join(file,'..'),{recursive:true});writeFileSync(file,JSON.stringify({layers:[{size}]}))}
  add('manifests/registry.ollama.ai/library/llama3.2/3b',2e9)
  add('manifests-v2/ollama.com/library/llama3.2/3b',2e9)
  add('manifests/hf.co/someone/Model-GGUF/Q4',3e9)
  add('manifests/registry.ollama.ai/library/nomic-embed-text/latest',3e8)
  assert.deepEqual(listLibrary(store).map(m=>m.id).sort(),['hf.co/someone/Model-GGUF:Q4','llama3.2:3b'])
  assert.deepEqual(listLibrary(join(store,'missing')),[])
})

const secret='test-key-0123456789'
test('a key is tested first, never returned, and only saved in protected form when asked',async t=>{
  const file=join(folder(t),'keys.json'),seen=[]
  const request=async(url,o)=>{
    seen.push([url,o.headers.Authorization])
    if(o.headers.Authorization!=='Bearer '+secret)return new Response('',{status:401})
    return Response.json({data:[{id:'gpt-9'},{id:'gpt-9-mini'},{id:'gpt-9-audio'},{id:'text-embedding-9'}]})
  }
  const protect={seal:async k=>'sealed:'+Buffer.from(k).toString('base64'),open:async s=>Buffer.from(s.slice(7),'base64').toString()}
  const ring=keyring({file,request,protect})
  await assert.rejects(ring.connect('openai','wrong-key-000000'),{code:'rejected'})
  await assert.rejects(ring.connect('openai','short'),{code:'format'})
  await assert.rejects(ring.connect('nobody',secret),{code:'format'})
  assert.equal(ring.has('openai'),false)
  assert.deepEqual((await ring.connect('openai',secret)).models,['gpt-9-mini','gpt-9'])
  assert.equal(existsSync(file)&&readFileSync(file,'utf8').includes('openai'),false)
  assert.equal((await ring.connect('openai',secret,true)).remembered,true)
  assert.ok(!readFileSync(file,'utf8').includes(secret))
  assert.ok(!JSON.stringify(ring.view()).includes(secret))
  assert.ok(seen.every(([url])=>url.startsWith(providers.openai.base)&&!url.includes(secret)))
  const later=keyring({file,request,protect})
  await later.loaded
  assert.equal(later.get('openai'),secret)
  later.forget('openai')
  assert.equal(existsSync(file),false)
})
test('OpenRouter keys are checked on their own, because its model list is public',async()=>{
  const ring=keyring({request:async url=>url.endsWith('/key')?new Response('',{status:401}):Response.json({data:[{id:'a/b'}]})})
  await assert.rejects(ring.connect('openrouter',secret),{code:'rejected'})
})
test('keys from .env stay out of the Ollama and n8n processes',()=>{
  const env=Object.fromEntries(Object.values(providers).map(p=>[p.env,secret]))
  assert.deepEqual(childEnvironment({...env,PATH:'bin'}),{PATH:'bin'})
  assert.equal(settings(env,new URL('./missing.env',import.meta.url)).keys.groq,secret)
})
test('cloud chat sends one checked question, and the desk adds its tools',async()=>{
  const sent=[]
  const request=async(url,o)=>{sent.push({url,...JSON.parse(o.body)});return Response.json({choices:[{message:{content:'Hello'}}]})}
  const signal=new AbortController().signal,messages=[{role:'system',content:'private notes'},{role:'user',content:'What is SQL?'}]
  const chat=(id,body,o)=>compatibleChat({id,key:secret,model:'m'},body,signal,{request,...o})
  const reply=await chat('openai',{messages})
  assert.equal(reply.provider,'OpenAI')
  assert.ok(!JSON.stringify(sent[0]).includes('private notes')&&!JSON.stringify(sent[0]).includes(secret))
  assert.equal(sent[0].store,false)
  assert.equal(sent[0].temperature,undefined)
  await chat('groq',{messages,tools:[{type:'function',function:{name:'quote_print'}}]},{desk:true})
  assert.equal(sent[1].tools.length,1)
  assert.equal(sent[1].temperature,0)
  await assert.rejects(chat('groq',{messages:[{role:'user',content:'my email is a@example.invalid'}]}),{status:'private'})
  await assert.rejects(chat('groq',{messages},{request:async()=>new Response(secret,{status:429})}),{message:'Groq unavailable',status:429})
  assert.equal(sent.length,2)
})
test('cloud listening uploads a valid WAV and no other data',async()=>{
  let form
  const text=await cloudTranscribe({id:'groq',key:secret},Buffer.alloc(3200),'french',new AbortController().signal,async(url,o)=>{assert.ok(url.endsWith('/audio/transcriptions'));form=o.body;return Response.json({text:' Bonjour '})})
  assert.equal(text,'Bonjour')
  const wav=Buffer.from(await form.get('file').arrayBuffer())
  assert.equal(wav.toString('ascii',0,4),'RIFF')
  assert.equal(wav.readUInt32LE(24),16000)
  assert.equal(wav.readUInt32LE(40),3200)
  assert.equal(form.get('language'),'fr')
  await assert.rejects(cloudTranscribe({id:'gemini',key:secret},Buffer.alloc(10),'',new AbortController().signal))
})

// A small stand-in for Ollama. It installs what is pulled and records every call.
function fakeOllama({models=[],pull}={}){
  const calls=[]
  const request=async(url,o={})=>{
    const path=new URL(url).pathname,body=o.body?JSON.parse(o.body):null
    calls.push([path,body,new URL(url).port])
    if(path==='/api/tags')return Response.json({models:models.map(name=>({name,digest:'d'+name,size:2e9}))})
    if(path==='/api/show')return Response.json({capabilities:body.model.includes('blind')?['completion']:['completion','vision','tools'],details:{parameter_size:'2B'}})
    if(path==='/api/ps')return Response.json({models:[{name:models[0],size:2e9,size_vram:2e9}]})
    if(path==='/api/generate')return new Response('{}',{status:body.model.includes('broken')?500:200})
    if(path==='/api/pull')return pull?pull(body,o,models):(models.push(body.model),new Response('{"status":"pulling a","digest":"a","total":100,"completed":100}\n{"status":"success"}\n'))
  }
  return {calls,request}
}
function bench(t,options={}){
  const ollama=fakeOllama(options),file=join(folder(t),'engine.json'),allowed=[],packs=options.packs??['base.en','tiny.en','en_lessac','kokoro']
  const hub=createHub({gpu:{name:'Test GPU',vram:12},file,request:ollama.request,download:async id=>{packs.push(id)},speech:{installed:()=>packs},
    host:{origin:id=>options.origin===null?null:id.startsWith('other')?'http://127.0.0.1:2':'http://127.0.0.1:1',allow:async n=>{allowed.splice(0,99,...n)},library:()=>options.library??[],openLibrary:async()=>{options.opened=true}}})
  return {hub,file,allowed,...ollama}
}
test('switching frees the old model, loads the new one and remembers it',async t=>{
  const {hub,file,calls,allowed}=bench(t,{models:['small:1b','blind:1b']})
  await hub.refresh()
  assert.deepEqual(allowed,['small:1b','blind:1b'])
  await hub.use('small:1b')
  assert.equal(hub.state.vision,'small:1b')
  await hub.use('blind:1b')
  const loads=calls.filter(c=>c[0]==='/api/generate').map(c=>[c[1].model,c[1].keep_alive])
  assert.deepEqual(loads,[['small:1b','30m'],['small:1b',0],['blind:1b','30m']])
  assert.deepEqual(readEngine(file),{model:'blind:1b'})
  assert.equal(hub.state.vision,'small:1b','photos keep a model that can see')
  await assert.rejects(hub.use('absent:1b'),{code:'missing'})
})
test('a model that cannot start leaves the working one in place',async t=>{
  const {hub}=bench(t,{models:['small:1b','broken:1b']})
  await hub.refresh()
  await hub.use('small:1b')
  await assert.rejects(hub.use('broken:1b'),{code:'load'})
  assert.equal(hub.state.current,'small:1b')
  assert.equal(hub.state.loading,'')
})
test('one click on a setup downloads the missing parts, then switches',async t=>{
  const {hub,calls}=bench(t,{packs:['en_lessac']})
  await hub.refresh()
  await hub.applySetup('balanced')
  await settled(()=>hub.state.current==='qwen3.5:4b')
  assert.equal(calls.filter(c=>c[0]==='/api/pull').length,1)
  const view=await hub.snapshot()
  assert.ok(view.setups.find(s=>s.id==='balanced').active)
  assert.deepEqual(view.jobs.map(j=>[j.target,j.status]),[['qwen3.5:4b','done'],['base.en','done']])
})
test('a failed download is explained and never switches the model',async t=>{
  const pull=async()=>new Response('{"status":"pulling manifest"}\n{"error":"pull model manifest: file does not exist"}\n')
  const {hub}=bench(t,{models:['small:1b'],pull})
  await hub.refresh();await hub.use('small:1b')
  hub.pullChat('no-such-model:1b')
  await settled(()=>hub.state.jobs[0].status==='failed')
  assert.match(hub.state.jobs[0].error,/no model with that name/)
  assert.equal(hub.state.current,'small:1b')
})
test('a download can be cancelled and the next one still runs',async t=>{
  const pull=(body,o,models)=>body.model==='slow:1b'?new Promise((_,reject)=>o.signal.addEventListener('abort',()=>reject(o.signal.reason))):(models.push(body.model),new Response('{"status":"success"}\n'))
  const {hub}=bench(t,{pull})
  const slow=hub.pullChat('slow:1b')
  hub.pullChat('quick:1b')
  hub.cancel(slow.id)
  await settled(()=>hub.state.jobs.every(j=>['done','cancelled'].includes(j.status)))
  assert.deepEqual(hub.state.jobs.map(j=>j.status),['cancelled','done'])
})
test('a model from the Ollama folder is opened only when chosen',async t=>{
  const options={models:['small:1b'],library:[{id:'other:7b',gb:4}]}
  const {hub,calls,allowed}=bench(t,options)
  await hub.refresh()
  assert.deepEqual(allowed,['small:1b'])
  assert.equal(options.opened,undefined)
  await hub.use('other:7b')
  assert.equal(options.opened,true)
  assert.equal(calls.findLast(c=>c[0]==='/api/generate')[2],'2')
})
test('without Ollama the page still loads and says what is missing',async t=>{
  const {hub}=bench(t,{origin:null})
  await hub.refresh()
  assert.equal((await hub.snapshot()).ollama,false)
  assert.equal((await hub.snapshot()).recommend,null)
  assert.throws(()=>hub.pullChat('qwen3.5:4b'),{code:'no-ollama'})
  await assert.rejects(hub.retry(),/not found/)
})
test('the page turns numbers into plain words',()=>{
  assert.equal(size(.043),'43 MB')
  assert.equal(size(6.55),'6.5 GB'.replace('6.5',(6.55).toFixed(1)))
  assert.equal(remaining({total:100e6,done:40e6,speed:1e6}),'about 1 min left')
  assert.equal(remaining({total:100,done:0,speed:0}),'')
  assert.match(pace(2),/Slower/)
  assert.match(pace(70),/20 times/)
  assert.deepEqual(dotRow(4,2,1),['full','full','half','empty'])
  assert.match(cloudFailure('private'),/personal/)
  assert.match(cloudFailure(429),/limit/)
  assert.match(cloudFailure(undefined),/did not answer/)
})
