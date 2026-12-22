import {createServer} from 'node:net'
import {once} from 'node:events'
import {bridge} from './bridge.mjs'
import {readFileSync,existsSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {createInterface} from 'node:readline/promises'
import assert from 'node:assert/strict'

import {settings} from '../providers.mjs'
async function free(port){
  const server=createServer()
  server.listen(port,'127.0.0.1')
  try{await once(server,'listening')}
  catch(e){if(e.code==='EADDRINUSE')return false;throw e}
  await new Promise(resolve=>server.close(resolve))
  return true
}
const port=process.argv.includes('--once')?13229:13220
async function attach(){
  const origin='http://127.0.0.1:3212'
  const ui='http://127.0.0.1:'+port
  const model=settings().preferred||'nomi-qwen3.5:9b'
  const probe=await fetch(origin+'/api/tags',{redirect:'error',signal:AbortSignal.timeout(3500)})
  if(probe.status!==401)throw Error('Port 3212 is occupied by an unrecognized service. Close it and retry.')
  const {NOMI_BRIDGE_KEY:key}=parseEnv(readFileSync('nomi-pair.env','utf8'))
  const client=bridge({desktop:false,origin,key,models:[model]})
  let app
  try{
    client.listen(0,'127.0.0.1')
    await once(client,'listening')
    Object.assign(process.env,{NOMI_DB:'data/desktop-test.sqlite',NOMI_PC_TEST:'1',NOMI_WARMING:'0',PORT:String(port),OLLAMA_PORT:String(client.address().port),OLLAMA_MODEL:model})
    process.argv.push('--classic')
    app=(await import('../server.js')).server
    if(!app.listening)await once(app,'listening')
    const check=async path=>fetch(ui+path,{signal:AbortSignal.timeout(12000)})
    const health=await (await check('/health')).json()
    if(!health.models?.includes(model))throw Error('Desktop model unavailable. Wait for Desktop ready and check the pairing file.')
    assert.equal((await check('/config').then(r=>r.json())).pcTest,true)
    for(const path of ['/test','/','/present','/app.js','/live.js','/wake.js'])assert.equal((await check(path)).status,200,path)
    console.log('Using the running Nomi desktop host. Test history is separate.')
    if(process.argv.includes('--once')){
      const r=await fetch(ui+'/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'pc-check',temporary:true,spoken:true,messages:[{role:'user',content:'What is 18 plus 24? Reply with the number only.'}]}),signal:AbortSignal.timeout(170000)})
      assert.equal(r.status,200)
      const parts=(await r.text()).trim().split('\n').map(line=>JSON.parse(line))
      assert.equal(parts.at(-1).done,true)
      assert.match(parts.map(p=>p.message?.content||'').join(''),/\b42\b/)
      console.log('Model generation and streaming passed. Answer 42.')
      if((await (await check('/config')).json()).kokoro){
        const answer=parts.map(p=>p.message?.content||'').join('').trim()
        for(const voice of ['af_heart','af_bella','am_michael']){
          const start=performance.now()
          const wav=await fetch(ui+'/voice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({voice,rate:1,text:'Hello, I am Nomi. The answer to your question is '+answer})})
          assert.equal(wav.status,200)
          const samples=Buffer.from(await wav.arrayBuffer())
          assert.equal(samples.toString('ascii',0,4),'RIFF')
          assert.equal(samples.readUInt32LE(24),24000)
          let power=0
          for(let i=44;i<samples.length;i+=4)power+=samples.readFloatLE(i)**2
          assert.ok(power>1&&Number.isFinite(power))
          console.log('Kokoro',voice,'passed.',Math.round(performance.now()-start),'ms for',((samples.length-44)/96000).toFixed(2),'seconds.')
        }
      }
      const outage=await fetch(ui+'/simulate-offline',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
      assert.equal(outage.status,200)
      assert.equal((await (await check('/health')).json()).simulated,true)
      console.log('Simulated outage isolated to the test server.')
      return
    }
    console.log('Open '+ui+'/test in Chrome. Press Enter here to end the test.')
    const chrome=[process.env.ProgramFiles,process.env.LOCALAPPDATA,process.env['ProgramFiles(x86)']].filter(Boolean).map(dir=>join(dir,'Google/Chrome/Application/chrome.exe')).find(existsSync)
    const opener=spawn(chrome||'explorer.exe',[ui+'/test'],{stdio:'ignore',windowsHide:true})
    opener.on('error',()=>console.log('Open the address above manually.'))
    opener.unref()
    const rl=createInterface({input:process.stdin,output:process.stdout})
    try{await rl.question('')}finally{rl.close()}
  }finally{
    app?.close()
    app?.closeAllConnections()
    client.close()
    client.closeAllConnections()
  }
}
try{
  if(!await free(port)){
    const config=await fetch('http://127.0.0.1:'+port+'/config',{redirect:'error',signal:AbortSignal.timeout(2000)}).then(r=>r.json()).catch(()=>null)
    if(config?.pcTest&&!config.kokoro)throw Error('The previous desktop test is still running. Press Enter in its terminal to stop it. Then run Test-Nomi.cmd again for Kokoro.')
    throw Error('Port '+port+' is busy. If Nomi is already testing, open http://127.0.0.1:'+port+'/test.')
  }
  if(await free(3212)){
    process.argv.push('--test-pc')
    if(process.argv.includes('--once'))process.argv.push('--no-browser')
    await import('./rehearse.mjs')
  }else{
    await attach()
    process.exit(0)
  }
}catch(e){console.error('PC test failed:',e.message);process.exit(1)}
