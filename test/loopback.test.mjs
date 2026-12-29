import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import net from 'node:net'
const {allowed}=createRequire(import.meta.url)('../src/workflow/local-only.cjs')
test('The n8n runtime permits only the desk and its two local services',()=>{
 for(const port of [13221,5689,5690])assert.ok(allowed('127.0.0.1',port))
 for(const host of ['api.n8n.io','example.invalid','192.0.2.1',undefined])assert.equal(allowed(host,13221),false)
 assert.equal(allowed('127.0.0.1',443),false)
})
test('A disallowed connection is rejected before DNS',async()=>{
 let lookedUp=false
 await new Promise((resolve,reject)=>{
  const socket=net.connect({host:'example.invalid',port:443,lookup(){lookedUp=true;reject(Error('Unexpected DNS lookup'))}})
  socket.on('error',e=>{assert.equal(e.code,'EACCES');resolve()})
 })
 assert.equal(lookedUp,false)
})
