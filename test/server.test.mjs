import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {createServer as tcp} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {listening,makeRoom,trayApp} from '../src/launcher/takeover.mjs'

const root=new URL('../',import.meta.url)
const ask=(content,extra={})=>({role:'user',content,...extra}),reply=content=>({role:'assistant',content})
const freePort=async()=>{const s=tcp().listen(0,'127.0.0.1');await once(s,'listening');const {port}=s.address();s.close();await once(s,'close');return port}
async function start(t,extra={}){
  const port=await freePort(),desks=mkdtempSync(join(tmpdir(),'nomi-desks-'))
  const child=spawn(process.execPath,['src/server/main.mjs'],{cwd:root,env:{...process.env,PORT:String(port),NOMI_DB:':memory:',NOMI_KOKORO:'0',NOMI_HUB:'',NOMI_WARMING:'',NOMI_DESK:'',NOMI_DESKS:desks,...extra},stdio:['ignore','pipe','pipe','ipc']})
  const stop=async()=>{if(child.exitCode!==null||child.signalCode!==null)return;const end=once(child,'exit');child.kill();await end}
  t.after(async()=>{await stop();rmSync(desks,{recursive:true,force:true})})
  let said=''
  child.stderr.on('data',d=>{said+=d})
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Startup failed: '+said)})])
  const url='http://127.0.0.1:'+port
  const get=path=>fetch(url+path)
  return {child,port,url,stop,get,json:async path=>(await get(path)).json(),post:(path,data,headers={})=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)})}
}

test('the page and its files load, and nothing else on the disk has an address',async t=>{
  const {get,url}=await start(t)
  const page=await (await get('/')).text()
  assert.match(page,/<title>Nomi/)
  const files=[...page.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(m=>m[1])
  assert.ok(files.length>3)
  for(const path of [...files,'/present','/vendor/marked.js','/vendor/purify.js','/vendor/highlight.js','/vendor/pdf.js','/vendor/pdf.worker.js','/vendor/fflate.js','/vendor/inter.woff2','/samples/print/damaged-print.jpg']){
    const res=await get(path)
    assert.equal(res.status,200,path)
    await res.arrayBuffer()
  }
  for(const path of ['/.env','/package.json','/src/server/main.mjs','/data/nomi.sqlite','/samples/print/../desk.json','/samples/print/desk.json','/js/../../package.json'])
    assert.equal((await get(path)).status,404,path)
  const other=await fetch(url+'/config',{headers:{Origin:'http://example.org'}})
  assert.equal(other.status,403)
})
test('chats survive a restart and can be renamed and deleted',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'nomi-history-')),file={NOMI_DB:join(dir,'test.sqlite')}
  const chat={id:'test',title:'Notes',messages:[ask('Hello')]}
  const first=await start(t,file)
  assert.equal((await first.post('/save',chat)).status,200)
  assert.equal((await first.post('/save',{...chat,id:'private',temporary:true})).status,400)
  await first.stop()
  const {json,post}=await start(t,file)
  t.after(()=>rmSync(dir,{recursive:true,force:true})) // Last, because the running server holds the file.
  const rows=await json('/chats')
  assert.deepEqual(rows.map(r=>[r.id,r.messages]),[['test',chat.messages]])
  await post('/save',{...chat,messages:[...chat.messages,reply('Hi')]})
  assert.equal((await post('/rename',{...chat,title:'Renamed'})).status,200)
  assert.deepEqual((await json('/chats')).map(r=>[r.title,r.messages.length]),[['Renamed',2]])
  assert.equal((await post('/rename',{id:chat.id,title:'  '})).status,400)
  assert.equal((await post('/rename',{id:'absent',title:'Missing'})).status,404)
  await post('/delete',{id:chat.id})
  assert.deepEqual(await json('/chats'),[])
})
test('a sent photo is stored with its chat and deleted with the last chat that shows it',async t=>{
  const {get,post}=await start(t)
  const id=crypto.randomUUID(),image=Buffer.from([0xff,0xd8,0xff,1,2,3]).toString('base64')
  const messages=[ask('Look',{hadImage:true,photo:id}),reply('I see it')]
  assert.equal((await post('/photo',{id,image})).status,400,'needs a saved chat')
  await post('/save',{id:'one',title:'One',messages})
  assert.equal((await post('/photo',{id,image:Buffer.from('<svg onload=alert(1)>').toString('base64')})).status,400)
  assert.equal((await post('/photo',{id:'../x',image})).status,400)
  assert.equal((await post('/photo',{id,image})).status,200)
  const shown=await get('/photo/'+id)
  assert.equal(shown.headers.get('content-type'),'image/jpeg')
  assert.deepEqual([...new Uint8Array(await shown.arrayBuffer())],[255,216,255,1,2,3])
  await post('/save',{id:'two',title:'Branch',messages})
  await post('/delete',{id:'one'})
  assert.equal((await get('/photo/'+id)).status,200,'the branch still shows it')
  await post('/save',{id:'two',title:'Branch',messages:[ask('Something else')]})
  assert.equal((await get('/photo/'+id)).status,404)
})
test('the server adds memories only to local chats and asks before a cloud request',async t=>{
  let sent
  const ollama=createServer(async(req,res)=>{let raw='';for await(const c of req)raw+=c;sent=JSON.parse(raw);res.end(JSON.stringify({message:{content:sent.model},done:true})+'\n')})
  ollama.listen(0,'127.0.0.1');await once(ollama,'listening')
  t.after(()=>{ollama.close();ollama.closeAllConnections()})
  const secret='x'.repeat(40)
  const {json,post}=await start(t,{OLLAMA_MODEL:'big',NOMI_LOCAL_MODELS:'["big","tiny"]',OLLAMA_PORT:String(ollama.address().port),GEMINI_API_KEY:secret,GEMINI_MODEL:'gemini-test'})
  const config=await json('/config')
  assert.ok(!JSON.stringify(config).includes(secret))
  assert.deepEqual([config.models,config.gemini],[['big','tiny'],'gemini-test'])
  const generate=(engine,extra={})=>post('/generate',{id:'trial',engine,messages:[ask('Explain the water cycle.')],...extra})
  const prompt=async(extra={},mode='local')=>{const r=await generate({model:'tiny',mode,provider:'gemini'},extra);assert.equal(r.status,200);await r.text();return sent.messages[0].content}
  assert.equal((await (await generate({model:'tiny'})).json()).message.content,'tiny')
  const memory={kind:'memory',id:'sample',text:'I prefer cobalt'},keep=record=>post('/record',{id:'sample',record})
  assert.equal((await keep(memory)).status,200)
  assert.equal((await keep({...memory,kind:'card'})).status,400)
  assert.match(await prompt(),/I prefer cobalt/)
  assert.doesNotMatch(await prompt({temporary:true}),/cobalt/)
  assert.doesNotMatch(await prompt({cloudConfirmed:true},'backup'),/cobalt/)
  await keep({...memory,paused:true})
  assert.doesNotMatch(await prompt(),/cobalt/)
  await keep(null)
  assert.match(await prompt(),/fenced block with its language name/)
  assert.doesNotMatch(await prompt({spoken:true}),/fenced block/)
  assert.match(await prompt({replyLanguage:'ar-MA'}),/Moroccan Darija/)
  assert.doesNotMatch(await prompt({replyLanguage:'arbitrary prompt'}),/arbitrary prompt/)
  assert.equal((await generate({model:'unknown'})).status,400)
  for(const mode of ['gemini','backup']){
    assert.equal((await generate({mode,provider:'gemini'})).status,403)
    assert.equal((await generate({mode,provider:'gemini'},{cloudConfirmed:true,excerpts:['private']})).status,403)
  }
})
test('desks can be listed, opened, switched and edited from the page',async t=>{
  const {json,post}=await start(t)
  const {desk}=await json('/config')
  if(!desk)return t.skip('the desk is not installed')
  assert.equal(desk.id,'cafe')
  const used=await (await post('/desk/use',{id:'print'})).json()
  assert.deepEqual([used.active,used.desk.place],['print','counter two'])
  const full=await (await post('/desk/open',{id:'cafe'})).json()
  assert.ok(full.prices.length&&full.guides.length)
  const saved=await (await post('/desk/save',{id:'cafe',desk:{...full,name:'My café'}})).json()
  assert.ok(saved.desks.some(d=>d.name==='My café'&&d.own))
  const wrong=await post('/desk/save',{id:'cafe',desk:{...full,name:''}})
  assert.equal(wrong.status,400)
  assert.match((await wrong.json()).error,/name/)
  await post('/desk/remove',{id:'cafe'})
  assert.equal((await (await post('/desk/open',{id:'cafe'})).json()).name,'Corner Café')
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
  const other=tcp().listen(0,'127.0.0.1')
  await once(other,'listening')
  t.after(()=>other.close())
  const {port}=other.address(),ui=await freePort()
  await assert.rejects(makeRoom({ui,ports:[port],enter:()=>assert.fail('must not ask')}),e=>e.message.includes('port '+port))
})
