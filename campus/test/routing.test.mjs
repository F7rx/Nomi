import {test} from 'node:test'
import assert from 'node:assert/strict'
import {route} from '../routing.mjs'
import {planStudy} from '../tools.mjs'
import {context} from '../../public/live.js'

const ask=content=>({role:'user',content})
const answer=(topic,kind,tool)=>({role:'assistant',content:'Done',service:{topic,kind,tool}})
const turns=[ask('Plan a 45 minute study session for SQL.'),answer('plan','plan',{name:'planStudy',input:planStudy({subject:'SQL',minutes:45}).input})]
test('Normal chat stays outside student services, including after a plan',()=>{
 for(const text of ['Hi there','How does print() work in Python?', 'Make that uppercase','Write a poem about the ocean.','What is SQL?']){
  assert.equal(route([...turns,ask(text)]),null,text)
 }
 assert.equal(route([ask('Make that 60 minutes')]),null)
 assert.equal(route([ask('What happens if I miss a flash card?')]).topic,'study')
})
test('Same follow-up changes only the active tool',()=>{
 const end=ask('Make that 60.')
 assert.equal(route([...turns,end]).topic,'plan')
 const r=route([...turns,ask('40 black and white pages'),answer('print','quote',{name:'quotePrint',input:{ink:'mono',sides:40}}),end])
 assert.equal(r.topic,'print')
 assert.equal(r.history.length,1)
})
test('Memory is bounded and excludes failed or unrelated exchanges',()=>{
 const q=ask('Plan a 30 minute study session')
 assert.equal(route([...Array(6).fill(turns).flat(),q]).history.length,4)
 for(const end of [{...turns[1],incomplete:true},{role:'assistant',content:'Hello'}]){
  assert.deepEqual(route([...turns,ask('Other'),end,q]).history,[])
 }
})
test('A handoff leaves the thread intact but never enters memory',()=>{
 const quote=answer('print','quote',{name:'quotePrint',input:{ink:'mono',sides:40}})
 const r=route([ask('40 black and white pages'),quote,ask('Approve my refund'),answer('print','handoff'),ask('Make that 60.')])
 assert.deepEqual(r.history.map(h=>h.question),['40 black and white pages'])
})
test('Desk scope catches everything, and long input becomes a clarification',()=>{
 assert.equal(route([ask('What is the capital of Morocco?')]),null)
 assert.equal(route([ask('What is the capital of Morocco?')],{campus:true}).topic,'print')
 assert.equal(route([ask('x'.repeat(401))],{campus:true}).clarify,true)
})
