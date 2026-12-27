import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {reply,chooseLocal,cloudInput,childEnvironment} from '../providers.mjs'

const config={key:randomUUID(),gemini:'gemini-test'}
const body={model:'tiny',messages:[{role:'system',content:'private notes'},{role:'user',content:'Explain the water cycle.'}],stream:false}
const origin='http://127.0.0.1:11434'
const signal=new AbortController().signal
const call=(mode,request,overrides)=>reply({config,mode,origin,signal,body,request,...overrides})
const response=()=>Response.json({status:'completed',steps:[
  {type:'thought',content:[{type:'text',text:'hidden'}]},
  {type:'model_output',content:[{type:'text',text:'Answer'}]}
]})
test('only installed local text models can be chosen, with a stable default',()=>{
  const models=[{name:'tiny'},{name:'nomi-qwen3.5:9b'},{name:'embed-text'},{name:'online',remote_host:'cloud'},{name:'other:cloud'}]
  assert.deepEqual(chooseLocal(models),{name:'nomi-qwen3.5:9b',names:['nomi-qwen3.5:9b','tiny']})
  assert.equal(chooseLocal(models,'tiny').name,'tiny')
  assert.throws(()=>chooseLocal(models,'other:cloud'))
  assert.deepEqual(childEnvironment({GEMINI_API_KEY:config.key,GOOGLE_API_KEY:config.key,PATH:'bin'}),{PATH:'bin'})
})
test('local outage cannot initiate cloud use in local mode',async()=>{
  const calls=[]
  await assert.rejects(call('local',async url=>{calls.push(url);return new Response('',{status:503})}))
  assert.deepEqual(calls,[origin+'/api/chat'])
})
test('backup calls Gemini only after a failed local request, without secrets in URLs or history',async()=>{
  const calls=[]
  const result=await call('backup',async (url,options)=>{
    calls.push(url)
    if(url.startsWith(origin))return new Response('',{status:503})
    assert.equal(options.redirect,'error')
    assert.equal(options.headers['x-goog-api-key'],config.key)
    assert.ok(!options.body.includes('private notes')&&!options.body.includes(config.key))
    const cloud=JSON.parse(options.body)
    assert.equal(cloud.store,false)
    assert.equal(cloud.input,body.messages[1].content)
    return response()
  })
  assert.deepEqual(calls,[origin+'/api/chat','https://generativelanguage.googleapis.com/v1beta/interactions'])
  assert.equal(result.message.content,'Answer')
  assert.equal(result.fallback,true)
})
test('Gemini-only requests skip Ollama, and rate limits are not transmitted to the UI',async()=>{
  const result=await call('gemini',async url=>{assert.ok(!url.startsWith(origin));return response()})
  assert.equal(result.fallback,false)
  await assert.rejects(call('gemini',async()=>new Response(config.key,{status:429})),{message:'Gemini unavailable'})
})
test('cancellation, contact details, banking and empty responses never form valid cloud answers',async()=>{
  const seen=[]
  await assert.rejects(call('backup',async url=>{seen.push(url);throw Error()},{signal:AbortSignal.abort()}))
  assert.ok(seen.every(s=>s.startsWith(origin)))
  for(const content of ['me@example.invalid','My bank details','My password','555-123-4567']){
    assert.throws(()=>cloudInput({messages:[{content}]},false))
  }
  await assert.rejects(call('gemini',async()=>Response.json({steps:[]})))
})
test('the campus cloud prompt includes only guide excerpts, the question and safe quote slots',()=>{
  const previous=[{question:'private note',reply:'private answer',quote:{ink:'mono',sides:60,other:'private'}}]
  const content=JSON.stringify({question:'And in color?',previous,passages:[{id:'printing1'}]})
  const packet=cloudInput({messages:[{content:'desk rules'},{content}]},true)
  assert.deepEqual(JSON.parse(packet.input),{question:'And in color?',previous:[{quote:{sides:60,ink:'mono'}}],passages:[{id:'printing1'}]})
})
test('the app routes a selected local model, protects config and requires explicit cloud consent',async t=>{
  let forwarded
  const local=createServer(async(req,res)=>{
    let raw=''
    for await(const chunk of req)raw+=chunk
    forwarded=JSON.parse(raw)
    res.end(JSON.stringify({message:{content:forwarded.model},done:true})+'\n')
  })
  local.listen(0,'127.0.0.1')
  await once(local,'listening')
  t.after(()=>local.close())
  const app=spawn(process.execPath,['server.js','--classic'],{cwd:new URL('../',import.meta.url),env:{
    ...process.env,NOMI_DB:':memory:',PORT:'13226',OLLAMA_MODEL:'big',NOMI_LOCAL_MODELS:'["big","tiny"]',
    OLLAMA_PORT:String(local.address().port),GEMINI_API_KEY:config.key,GEMINI_MODEL:config.gemini
  }})
  t.after(()=>app.kill())
  await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Startup failed')})])
  const base='http://127.0.0.1:13226'
  const cfg=await fetch(base+'/config').then(r=>r.json())
  assert.ok(!JSON.stringify(cfg).includes(config.key))
  assert.equal(cfg.gemini,config.gemini)
  assert.deepEqual(cfg.models,['big','tiny'])
  for(const path of ['/.env','/providers.mjs','/campus/.runtime/export.json'])assert.equal((await fetch(base+path)).status,404)
  const post=(engine,extra={})=>fetch(base+'/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'trial',engine,messages:[body.messages[1]],...extra})})
  assert.equal((await (await post({model:'tiny'})).json()).message.content,'tiny')
  const memory=async record=>{
    const response=await fetch(base+'/record',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:'sample',record})})
    assert.equal(response.status,200)
  }
  const saved={kind:'memory',id:'sample',text:'I prefer cobalt'}
  await memory(saved)
  async function prompt(extra={},mode='local'){
    const response=await post({model:'tiny',mode},extra)
    assert.equal(response.status,200)
    await response.text()
    return forwarded.messages[0].content
  }
  assert.match(await prompt(),/I prefer cobalt/)
  assert.doesNotMatch(await prompt({temporary:true}),/cobalt/)
  assert.doesNotMatch(await prompt({cloudConfirmed:true},'backup'),/cobalt/)
  await memory({...saved,paused:true})
  assert.doesNotMatch(await prompt(),/cobalt/)
  await memory(null)
  assert.doesNotMatch(await prompt(),/cobalt/)
  assert.match(await prompt({replyLanguage:'ar-MA'}),/Moroccan Darija/)
  assert.doesNotMatch(await prompt({replyLanguage:'arbitrary prompt'}),/arbitrary prompt/)
  assert.equal((await post({model:'unknown'})).status,400)
  for(const mode of ['gemini','backup']){
    assert.equal((await post({mode})).status,403)
    assert.equal((await post({mode},{cloudConfirmed:true,excerpts:['private']})).status,403)
  }
})
