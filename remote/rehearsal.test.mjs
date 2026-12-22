import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {createServer} from 'node:http'
import {execute} from './telegram.mjs'
import {schedule,freeSlots,rank,passages,command} from '../public/logic.js'
import {extract} from '../public/library.js'

test('Nomi text fallback streams without loading account or persistent history',{timeout:9000},async t=>{
  let input
  const fake=createServer(async(req,res)=>{
    if(req.url==='/api/tags')return res.end(JSON.stringify({models:[{name:'example'}]}))
    let raw=''
    for await(const p of req)raw+=p
    input=JSON.parse(raw)
    res.end(JSON.stringify({message:{content:'Test'},done:true})+'\n')
  })
  fake.listen(0,'127.0.0.1')
  await once(fake,'listening')
  t.after(()=>fake.close())
  const app=spawn(process.execPath,['server.js','--text-only'],{cwd:fileURLToPath(new URL('../',import.meta.url)),env:{...process.env,PORT:'13223',OLLAMA_MODEL:'example',OLLAMA_PORT:String(fake.address().port),SCHOOL_EMAIL:'private@example.invalid'}})
  t.after(()=>app.kill())
  await once(app.stdout,'data')
  const get=(path,opts)=>fetch('http://127.0.0.1:13223'+path,opts)
  assert.match(await (await get('/')).text(),/What are we studying/)
  for(const asset of ['/chat.css','/chat.js','/session.js','/local-voice.js'])assert.equal((await get(asset)).status,200)
  assert.deepEqual(await (await get('/config')).json(),{model:'example',remote:false})
  assert.deepEqual((await (await get('/health')).json()).models,['example'])
  for(const path of ['/records','/chats','/app.js','/.env','/save','/title'])assert.equal((await get(path)).status,404)
  assert.equal((await get('/health',{headers:{origin:'https://example.org'}})).status,403)
  const r=await get('/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'text',temporary:true,messages:[{role:'user',content:'hi'}]})})
  assert.equal((await r.json()).message.content,'Test')
  assert.equal(input.think,false)
  assert.equal(input.options.num_predict,512)
  assert.equal(input.messages.at(-1).content,'hi')
})
test('phone status checks the configured local tag',async()=>{
  const out=await execute({op:'status'},{OLLAMA_MODEL:'test'},async url=>{assert.equal(url,'http://127.0.0.1:11434/api/tags');return Response.json({models:[{name:'test'}]})})
  assert.match(out,/installed/)
})
test('no focus request with missing credentials',async()=>{
  assert.match(await execute({op:'focus'},{},()=>assert.fail()),/disabled/)
})
test('review interval, conflict check and document labels',async()=>{
  const now=new Date(2026,1,3,8)
  assert.equal(schedule({},false,0).due,600000)
  assert.equal(schedule({},true,0).due,86400000)
  assert.equal(freeSlots([{from:+now+3600000,to:+now+7200000}],120,now)[0],+now+7200000)
  const doc=await extract(new File(['hello world'],'test.md'))
  assert.equal(rank(passages([doc]),'world')[0].label,'test.md · section 1')
  assert.equal(command('Please explain memory'),null)
})

