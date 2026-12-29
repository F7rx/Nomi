import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {keepRunning,exitReason} from '../src/launcher/keep.mjs'

function child(){
  const c=Object.assign(new EventEmitter(),{exitCode:null,signalCode:null})
  c.end=code=>{c.exitCode=code;c.emit('exit',code,null)}
  return c
}
function setup(more={}){
  const seen=[],started=[];let stopping=false
  const first=child()
  keepRunning(first,{pause:1,stopping:()=>stopping,lost:why=>seen.push('lost '+why),back:()=>seen.push('back'),gaveUp:why=>seen.push('gave up '+why),
    start:async()=>{const c=child();started.push(c);return c},...more})
  return {first,seen,started,close(){stopping=true}}
}
test('a server that crashes is started again, more than once',async()=>{
  const {first,seen,started}=setup()
  first.end(3221225477);await sleep(20)
  assert.deepEqual(seen,['lost 0xC0000005','back'])
  started[0].end(1);await sleep(20)
  assert.deepEqual(seen.slice(2),['lost 1','back'])
  assert.equal(started.length,2)
})
test('closing Nomi does not start the server again',async()=>{
  const {first,seen,started,close}=setup()
  close();first.end(0);await sleep(20)
  assert.deepEqual([seen,started.length],[[],0])
})
test('a failed start is tried again, and Nomi gives up when that does not help',async()=>{
  let tries=0
  const once=setup({start:async()=>{if(++tries<3)throw Error('no');return child()}})
  once.first.end(1);await sleep(40)
  assert.deepEqual([once.seen,tries],[['lost 1','back'],3])
  tries=0
  const never=setup({limit:3,start:async()=>{tries++;throw Error('no')}})
  never.first.end(1);await sleep(40)
  assert.deepEqual([never.seen,tries],[['lost 1','gave up 1'],3])
})
test('a server that stopped before the watch began is noticed',async()=>{
  const early=child();early.exitCode=7
  const seen=[]
  keepRunning(early,{pause:1,stopping:()=>false,lost:why=>seen.push(why),back:()=>seen.push('back'),gaveUp(){},start:async()=>child()})
  await sleep(20)
  assert.deepEqual(seen,['7','back'])
  assert.equal(exitReason({exitCode:null,signalCode:'SIGTERM'}),'SIGTERM')
})
