import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {sentItems,findItems,without} from '../public/storage.js'
import {listening,makeRoom,trayApp} from './takeover.mjs'

const root=new URL('../',import.meta.url)
const chat=(id,messages,updated=1)=>({id,title:'Chat '+id,messages,updated})
const ask=(content,extra={})=>({role:'user',content,...extra}),reply=content=>({role:'assistant',content})

test('the library lists every message the student sent, once',()=>{
  const spoken=ask('Hello',{at:30,via:'voice'})
  const file=ask('Explain\n\nPage one',{at:20,file:{name:'notes.pdf',offset:7}})
  const items=sentItems([
    chat('a',[spoken,reply('Hi'),file,reply('It says…')]),
    chat('b',[spoken,reply('Hi')]), // a branch of a
    chat('old',[ask('Before dates were kept',{hadImage:true}),reply('Ok')],10)
  ])
  assert.deepEqual(items.map(i=>[i.kind,i.at,i.places.length]),[['voice',30,2],['document',20,1],['photo',10,1]])
  assert.equal(items[1].text,'Explain')
  assert.deepEqual(items[1].file,{name:'notes.pdf',content:'Page one'})
  assert.equal(items[2].dated,false)
  assert.deepEqual(findItems(items,{kind:'voice'}).map(i=>i.text),['Hello'])
  assert.deepEqual(findItems(items,{query:'PAGE notes'}).map(i=>i.kind),['document'])
})
test('deleting an entry removes the question with its answer',()=>{
  const c=chat('a',[ask('1'),reply('one'),ask('2'),reply('two')])
  assert.deepEqual(without(c,0).messages.map(m=>m.content),['2','two'])
  assert.equal(c.messages.length,4)
})

const freePort=async()=>{const s=createServer().listen(0,'127.0.0.1');await once(s,'listening');const {port}=s.address();s.close();await once(s,'close');return port}
async function start(t){
  const port=await freePort()
  const child=spawn(process.execPath,['server.js','--classic'],{cwd:root,env:{...process.env,PORT:String(port),NOMI_DB:':memory:',NOMI_KOKORO:'0',NOMI_HUB:'',NOMI_WARMING:''},stdio:['ignore','pipe','pipe','ipc']})
  t.after(()=>child.kill())
  await once(child.stdout,'data')
  const url='http://127.0.0.1:'+port
  return {child,port,url,post:(path,data,headers={})=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)})}
}
test('a sent photo is stored with its chat and deleted with the last chat that shows it',async t=>{
  const {url,post}=await start(t)
  const id=crypto.randomUUID(),image=Buffer.from([0xff,0xd8,0xff,1,2,3]).toString('base64')
  const messages=[ask('Look',{hadImage:true,photo:id}),reply('I see it')]
  assert.equal((await post('/photo',{id,image})).status,400,'needs a saved chat')
  await post('/save',{id:'one',title:'One',messages})
  assert.equal((await post('/photo',{id,image:Buffer.from('<svg onload=alert(1)>').toString('base64')})).status,400)
  assert.equal((await post('/photo',{id:'../x',image})).status,400)
  assert.equal((await post('/photo',{id,image})).status,200)
  const shown=await fetch(url+'/photo/'+id)
  assert.equal(shown.headers.get('content-type'),'image/jpeg')
  assert.deepEqual([...new Uint8Array(await shown.arrayBuffer())],[255,216,255,1,2,3])
  await post('/save',{id:'two',title:'Branch',messages})
  await post('/delete',{id:'one'})
  assert.equal((await fetch(url+'/photo/'+id)).status,200,'the branch still shows it')
  await post('/save',{id:'two',title:'Branch',messages:[ask('Something else')]})
  assert.equal((await fetch(url+'/photo/'+id)).status,404)
})
test('only a page on this computer can ask Nomi to close',async t=>{
  const {child,post}=await start(t)
  let quits=0
  child.on('message',m=>{if(m==='quit')quits++})
  assert.equal((await post('/quit',{},{Origin:'http://example.com'})).status,403)
  assert.equal(quits,0)
  assert.equal((await post('/quit',{})).status,200)
  await new Promise(r=>setTimeout(r,100))
  assert.equal(quits,1)
})
test('a second window closes the first and waits for its ports',async t=>{
  const {child,port}=await start(t)
  child.on('message',m=>{if(m==='quit')setTimeout(()=>child.kill(),300)})
  let entered=0
  const said=[]
  assert.equal(await makeRoom({ui:port,ports:[],enter:async()=>{entered++},say:line=>said.push(line)}),true)
  assert.equal(entered,1)
  assert.match(said.join(),/already open/)
  assert.equal(await listening(port),false)
  assert.equal(await makeRoom({ui:port,ports:[],enter:()=>assert.fail('nothing to close')}),false)
})
test('the tray app is noticed, because two models do not fit on one graphics card',{skip:process.platform!=='win32'},async()=>{
  const answer=(error,out)=>trayApp((_,__,___,done)=>done(error,out))
  assert.equal(await answer(null,'"Nomi.exe","31596","Console","1","46,000 K"\r\n'),true)
  assert.equal(await answer(null,'INFO: No tasks are running which match the specified criteria.\r\n'),false)
  assert.equal(await answer(Error('no tasklist'),''),false)
})
test('another program on a needed port gets a plain explanation',async t=>{
  const other=createServer().listen(0,'127.0.0.1')
  await once(other,'listening')
  t.after(()=>other.close())
  const {port}=other.address(),ui=await freePort()
  await assert.rejects(makeRoom({ui,ports:[port],enter:()=>assert.fail('must not ask')}),e=>e.message.includes('port '+port))
})
