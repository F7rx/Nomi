import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

test('classic sidebar assets and local chat history survive a restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'nomi-history-'))
  let app
  async function start(){
    app=spawn(process.execPath,['server.js','--classic'],{
      cwd:fileURLToPath(new URL('../',import.meta.url)),
      env:{...process.env,PORT:'13225',NOMI_DB:join(dir,'test.sqlite'),OLLAMA_MODEL:'nomi-qwen3.5:9b'}
    })
    await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Startup failed')})])
  }
  async function stop(){
    if(!app||app.exitCode!==null||app.signalCode!==null)return
    const end=once(app,'exit')
    app.kill()
    await end
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  const request=(path,body)=>fetch('http://127.0.0.1:13225'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  const history=async()=> (await request('/chats')).json()
  await start()
  assert.match(await (await request('/')).text(),/Recent chats/)
  for(const path of ['app.js','study.js','style.css','present','live.js','neural.js','wake.js','local-voice.js','icons.js','marked.js','inter.woff2','purify.js','highlight.js','pdf.js','worker.js','zip.js']){
    const res=await request('/'+path)
    assert.equal(res.status,200,path)
    await res.arrayBuffer()
  }
  const chat={id:'test',title:'Study',messages:[{role:'user',content:'Hello'}]}
  assert.equal((await request('/save',chat)).status,200)
  assert.notEqual((await request('/save',{...chat,id:'private',temporary:true})).status,200)
  await stop()
  await start()
  const rows=await history()
  assert.equal(rows.length,1)
  assert.deepEqual(rows[0].messages,chat.messages)
  const messages=[...chat.messages,{role:'assistant',content:'A more recent reply'}]
  await request('/save',{...chat,messages})
  assert.equal((await request('/rename',{...chat,title:'Renamed'})).status,200)
  const [renamed]=await history()
  assert.equal(renamed.title,'Renamed')
  assert.deepEqual(renamed.messages,messages)
  assert.equal((await request('/rename',{id:chat.id,title:'  '})).status,400)
  assert.equal((await request('/rename',{id:'absent',title:'Missing'})).status,404)
  await request('/delete',{id:chat.id})
  assert.deepEqual(await history(),[])
})
