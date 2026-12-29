import test from 'node:test'
import assert from 'node:assert/strict'
import {wakeGate,wakeScorer,cooldown} from '../web/js/voice/wake-jarvis.js'
import {tabHistory} from '../web/js/chat/history.js'

test('Hey Jarvis needs two high scores, a release and a pause before it wakes again',()=>{
  const gate=wakeGate()
  assert.equal(gate(.9,0),false);assert.equal(gate(.1,80),false)
  assert.equal(gate(.9,160),false);assert.equal(gate(.9,240),true)
  assert.equal(gate(.9,240+cooldown),false,'one long sound counts once')
  assert.equal(gate(.1,320+cooldown),false);assert.equal(gate(.9,400+cooldown),false);assert.equal(gate(.9,480+cooldown),true)
  const other=wakeGate()
  for(const score of [NaN,1.4,.49,NaN,2])assert.equal(other(score,0),false)
})
test('the wake word models receive the windows openWakeWord was trained with',async()=>{
  const seen={mel:[],embed:[],wake:[]}
  class Tensor{constructor(type,data,dims){this.data=data;this.dims=dims}}
  const model=(name,make)=>({inputNames:['x'],outputNames:['y'],async run({x}){seen[name].push(x.dims.join());return {y:{data:make(x)}}}})
  const scorer=wakeScorer({Tensor,mel:model('mel',x=>new Float32Array(Math.floor((x.data.length-400)/160+1)*32)),embed:model('embed',()=>new Float32Array(96)),wake:model('wake',()=>[.7])})
  assert.equal(await scorer.push(new Float32Array(1280)),0,'nothing is scored before the memory is full')
  await scorer.prime()
  let score;for(let i=0;i<6;i++)score=await scorer.push(new Float32Array(1280))
  assert.equal(score,.7)
  assert.equal(seen.mel.at(-1),'1,1760');assert.equal(seen.embed.at(-1),'1,76,32,1');assert.equal(seen.wake.at(-1),'1,16,96')
})
test('presentation history survives a reload, sorts by use and can be cleared',()=>{
  const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}
  const first=tabHistory(storage),chat=(id,n=1)=>({id,title:id,messages:Array(n).fill({role:'user',content:'x'})})
  first.save(chat('a'));first.save(chat('b'));first.save(chat('a',3))
  const again=tabHistory(storage)
  assert.deepEqual(again.chats().map(c=>c.id).sort(),['a','b'])
  assert.equal(again.chats().find(c=>c.id==='a').messages.length,3)
  again.chats()[0].messages.length=0
  assert.ok(again.chats()[0].messages.length,'callers get a copy')
  again.rename({id:'b',title:'New name'});again.delete({id:'a'})
  assert.deepEqual(again.chats().map(c=>c.title),['New name'])
  again.clear();assert.deepEqual(tabHistory(storage).chats(),[])
  assert.deepEqual(tabHistory({getItem(){return '{broken'},setItem(){throw Error('full')}}).save(chat('c')),{})
})
