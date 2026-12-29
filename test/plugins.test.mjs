import test from 'node:test'
import assert from 'node:assert/strict'
import {calculate,convert,describeDate,count,checkPlugin,pluginStore,expand,builtIn} from '../web/js/chat/plugins.js'

const memory=(start={})=>{const data={...start};return {data,getItem:k=>data[k]??null,setItem(k,v){data[k]=v}}}

test('the calculator follows the usual order and never runs code',()=>{
  for(const [sum,answer] of [['2+3*4',14],['(40 * 0.5) * 0.9',18],['-2^2',-4],['2^3^2',512],['10%*50',5],['sqrt(16)+1',5],['1,250 / 5',250],['7 - 2 - 1',4],['0.1+0.2',.3],['12 × 3 ÷ 4 =',9]])assert.equal(calculate(sum),answer,sum)
  for(const bad of ['','2+','(2','2)','process.exit()','alert(1)','2 3','a','__proto__','1..2'])assert.throws(()=>calculate(bad),/numbers|answer/,bad)
  assert.throws(()=>calculate('1/0'),/Dividing by zero/)
  assert.throws(()=>calculate('sqrt(-4)'),/negative/)
  assert.throws(()=>calculate('('.repeat(190)+'1'),/numbers/)
})
test('units convert within a kind only',()=>{
  assert.equal(convert('12 km to miles'),'12 km = 7.456454 mi')
  assert.equal(convert('20 c to f'),'20 °C = 68 °F')
  assert.equal(convert('2,5 kg in pounds'),'2.5 kg = 5.511557 lb')
  assert.equal(convert('90 minutes to hours'),'90 min = 1.5 h')
  assert.throws(()=>convert('3 km to kg'),/different things/)
  assert.throws(()=>convert('3 constructor to km'),/Write it like/)
})
test('dates and word counts are exact',()=>{
  const now=new Date(2026,11,28,22,0)
  assert.equal(describeDate('2027-01-15',now),'Friday 15 January 2027 is 18 days from today.')
  assert.equal(describeDate('',now),'Monday 28 December 2026 is today.')
  assert.throws(()=>describeDate('2027-02-30',now),/year-month-day/)
  assert.equal(count('L’école est ouverte.'),'3 words, 20 characters, about 1 minute to read.')
})
test('a plugin file is checked, and only its text is kept',()=>{
  const good={name:'Summary',command:'/Summary',about:'Short',prompt:'Summarize: {text}',run:'alert(1)',id:'calc'}
  assert.deepEqual(checkPlugin(good),{name:'Summary',command:'summary',about:'Short',prompt:'Summarize: {text}'})
  for(const change of [{name:''},{command:'a b'},{command:'desk'},{command:'remember'},{prompt:''},{prompt:'x'.repeat(4001)},{name:{}}])assert.throws(()=>checkPlugin({...good,...change}))
  assert.throws(()=>checkPlugin(good,['summary']),/already used/)
})
test('plugins are matched by command, switched and remembered',()=>{
  const storage=memory(),store=pluginStore(storage)
  assert.equal(store.match('/calc 1+1').plugin.id,'calc')
  assert.equal(store.match('/calc 1+1').text,'1+1')
  assert.equal(store.match('/calculus is hard'),null)
  assert.equal(store.match('what is /calc'),null)
  store.toggle('calc',false)
  const mine=store.add({name:'Pirate',command:'pirate',prompt:'Be a pirate.'})
  const again=pluginStore(storage)
  assert.equal(again.match('/calc 1').plugin.on,false)
  assert.equal(expand(again.match('/pirate hello').plugin,'hello'),'Be a pirate.\n\nhello')
  assert.equal(expand({prompt:'A {text} B {text}'},'$&'),'A $& B $&')
  again.remove(mine.id)
  assert.equal(pluginStore(storage).match('/pirate hello'),null)
  assert.equal(pluginStore(memory({nomiPlugins:'{broken'})).list().length,builtIn.length)
  assert.equal(pluginStore(memory({nomiPlugins:'{"set":{},"own":[{"id":"x","name":"No prompt"}]}'})).list().length,builtIn.length)
})
test('every shipped plugin has a working example',()=>{
  assert.equal(new Set(builtIn.map(p=>p.command)).size,builtIn.length)
  for(const p of builtIn)p.run?assert.ok(p.run(p.example)):assert.match(p.prompt,/\{text\}/)
})
