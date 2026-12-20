import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import WebSocket from 'ws'
import {createServer} from 'node:http'
import {schedule,freeSlots,rank,passages,semantic,command} from './public/logic.js'
import {extract} from './public/library.js'

test('Local Nomi server', {timeout:12000},async t=>{
  let payload
  const fake=createServer(async(req,res)=>{
    let data=''
    for await(const chunk of req)data+=chunk
    payload=data&&JSON.parse(data)
    if(req.url==='/api/embed')return res.end(JSON.stringify({embeddings:[[1,0],[0,1],[1,0]]}))
    if(req.url==='/api/tags')return res.end(JSON.stringify({models:[{name:'test'}]}))
    res.end(JSON.stringify({message:{content:'Example'}})+'\n')
  })
  fake.listen(0,'127.0.0.1')
  await once(fake,'listening')
  t.after(()=>fake.close())
  const child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'13211',NOMI_DB:':memory:',OLLAMA_PORT:String(fake.address().port),VISION_MODEL:'eyes'}})
  t.after(()=>child.kill())
  await once(child.stdout,'data')
  const url='http://127.0.0.1:13211'
  const post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})
  const list=async()=> (await fetch(url+'/chats')).json()
  await t.test('serve offline assets and health',async()=>{
    for(const path of ['/', '/study.js','/logic.js','/library.js','/pdf.js','/worker.js','/zip.js','/purify.js','/marked.js','/highlight.js']){
      const r=await fetch(url+path)
      assert.equal(r.status,200,path)
      await r.arrayBuffer()
    }
    assert.deepEqual((await (await fetch(url+'/health')).json()).models,['test'])
  })
  await t.test('memory, temporary isolation, vision and automatic titles through a fake model',async()=>{
    const record={id:'m',kind:'memory',text:'study SQL'}
    const c={id:'b',title:'Test',messages:[{role:'user',content:'Hi'}]}
    await post('/record',{id:'m',record})
    assert.deepEqual(await (await fetch(url+'/records')).json(),[record])
    assert.equal((await post('/generate',{...c,image:'test'})).status,200)
    assert.match(payload.messages[0].content,/study SQL/)
    assert.deepEqual(payload.messages.at(-1).images,['test'])
    assert.equal(payload.model,'eyes')
    await post('/generate',{...c,temporary:true})
    assert.doesNotMatch(payload.messages[0].content,/study SQL/)
    assert.equal((await post('/save',{...c,temporary:true})).status,404)
    assert.deepEqual(await list(),[])
    await post('/save',c)
    await post('/title',c)
    assert.equal((await list())[0].title,'Example')
    await post('/delete',c)
    await post('/record',{id:'m',record:null})
    assert.deepEqual(await (await fetch(url+'/records')).json(),[])
  })
  await t.test('embedding ranking with test vectors',async()=>{
    const sorted=await semantic([{text:'a'},{text:'b'}],'q',async(path,data)=>(await post('/'+path,data)).json())
    assert.equal(sorted[0].text,'b')
  })
  await t.test('save, rename and delete', async()=>{
    const c={id:'a',title:'First',messages:[{role:'user',content:'Hello'}]}
    assert.equal((await post('/save',c)).status,200)
    assert.deepEqual((await list())[0].messages,c.messages)
    await post('/save',{...c,title:'Second'})
    assert.deepEqual((await list()).map(x=>x.title),['Second'])
    await post('/delete',c)
    assert.deepEqual(await list(),[])
  })
  await t.test('reject cross-origin reads and private paths',async()=>{
    assert.equal((await fetch(url+'/config',{headers:{Origin:'https://example.org'}})).status,403)
    assert.equal((await fetch(url+'/.env')).status,404)
  })
  await t.test('relay wake signals',async()=>{
    const [a,b]=[1,2].map(()=>new WebSocket('ws://127.0.0.1:13211/wake'))
    try{
      await Promise.all([once(a,'open'),once(b,'open')])
      const received=once(b,'message')
      a.send('wake')
      assert.equal((await received)[0].toString(),'wake')
    }finally{a.terminate();b.terminate()}
  })
})

test('spaced review rewards recall and resets on misses',()=>{
  const good=schedule({},true,0)
  assert.equal(good.due,86400000)
  assert.equal(schedule(good,true,0).due,172800000)
  assert.deepEqual(schedule(good,false,0),{streak:0,due:600000,reviews:2,hits:1})
})
test('calendar planner skips overlapping events',()=>{
  const now=new Date(2026,1,3,8)
  const from=+now+3600000
  assert.equal(freeSlots([{from,to:from+3600000}],120,now)[0],from+3600000)
})
test('text extraction preserves source labels and commands are explicit',async()=>{
  const doc=await extract(new File(['hello world'],'test.md'))
  assert.equal(rank(passages([doc]),'world')[0].label,'test.md · section 1')
  assert.equal(command('Please explain memory'),null)
  assert.deepEqual(command('Remember that I study SQL'),{text:'I study SQL',kind:'memory'})
})
