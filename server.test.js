import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import WebSocket from 'ws'

test('Local Nomi server', {timeout:12000},async t=>{
  const child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'13211',NOMI_DB:':memory:'}})
  t.after(()=>child.kill())
  await once(child.stdout,'data')
  const url='http://127.0.0.1:13211'
  const post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})
  const list=async()=> (await fetch(url+'/chats')).json()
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
