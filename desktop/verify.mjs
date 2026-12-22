import assert from 'node:assert/strict'
import {once} from 'node:events'
import {spawn,spawnSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {resolve} from 'node:path'
import {createConnection} from 'node:net'
const bin=resolve('Nomi.exe')
const options={windowsHide:true,env:{...process.env,NOMI_DB:':memory:'}}
const command=arg=>spawnSync(bin,[arg],{...options,timeout:4000}).status
const portOpen=port=>new Promise(resolve=>{
 const s=createConnection({host:'127.0.0.1',port})
 s.once('error',()=>resolve(false))
 s.once('connect',()=>{s.destroy();resolve(true)})
})
const wait=async(fn,seconds=30)=>{for(let i=0;i<seconds*4;i++){if(await fn())return;await sleep(250)}throw Error('Timeout '+fn)}
const base='http://127.0.0.1:13219'
const ports=[13219,13221,5689,5690]
const allOff=async()=>!(await Promise.all(ports.map(portOpen))).some(Boolean)
assert.equal(command('--status'),1,'another instance already open')
assert.ok(await allOff(),'Another program using Nomi ports')
for(const warm of [false,true]){
 const child=spawn(bin,['--background'],options)
 try{
  await wait(async()=>{if(child.exitCode!=null)throw Error('Stopped during startup '+child.exitCode);return portOpen(13219)})
  console.log('Started hidden Windows launcher, warming',warm)
  assert.equal(command('--status'),0)
  assert.equal(command('--background'),0)
  assert.equal(child.exitCode,null)
  const ws=new WebSocket('ws://127.0.0.1:13219/wake')
  await once(ws,'open')
  const closed=once(ws,'close')
  if(warm){
   await wait(async()=>{const h=await fetch(base+'/health').then(r=>r.json());return !h.warming&&h.models?.includes((await fetch(base+'/config').then(r=>r.json())).model)},205)
   console.log('Model warmed')
   const res=await fetch(base+'/prepare-services',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
   assert.equal((await res.json()).ready,true)
   console.log('n8n ready')
  }
  const t=Date.now()
  assert.equal(command('--stop'),0)
  const [event]=await Promise.race([closed,sleep(12500,null,{ref:false}).then(()=>{throw Error('No socket close')})])
  assert.equal(event.reason,'Nomi stopped')
  await wait(()=>child.exitCode!=null,35)
  assert.equal(child.exitCode,0)
  await wait(allOff)
  assert.equal(command('--status'),1)
  console.log('PASS one instance, graceful shutdown in '+(Date.now()-t)+' ms, ports clear')
 }finally{if(child.exitCode==null)command('--stop')}
}
