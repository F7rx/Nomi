import {test} from 'node:test'
import assert from 'node:assert/strict'
import {route} from '../routing.mjs'
import {decide,studyPlan} from '../desk.mjs'
import {retrieve} from '../ai.mjs'
import {context} from '../../public/live.js'

const ask=content=>({role:'user',content})
const answer=(topic,kind,tool)=>({role:'assistant',content:'Done',service:{topic,kind,tool}})
const turns=[ask('Plan a 45 minute study session for SQL.'),answer('plan','plan',studyPlan('Plan a 45 minute study session for SQL.').tool)]
test('Normal chat stays outside student services, including after a plan',()=>{
 for(const text of ['Hi there','How does print() work in Python?', 'Make that uppercase','Write a poem about the ocean.','What is SQL?']){
  assert.equal(route([...turns,ask(text)]),null,text)
 }
 assert.equal(route([ask('Make that 60 minutes')]),null)
 assert.equal(route([ask('What happens if I miss a flash card?')]).topic,'study')
})
test('A voice revision inherits the subject through the real chat serializer',async()=>{
 const r=route(context([...turns,ask('Make that sixty minutes.')]))
 assert.equal(r.topic,'plan')
 const plan=await decide({...r,hits:[],choice:{action:'plan'}})
 assert.deepEqual(plan.tool.input,{subject:'SQL',minutes:60})
 assert.deepEqual(plan.tool.output,{recall:12,practice:39,check:9})
})
test('Same follow-up changes only the active tool',()=>{
 const end=ask('Make that 60.')
 assert.equal(route([...turns,end]).topic,'plan')
 const r=route([...turns,ask('40 black and white pages'),answer('print','quote',{name:'quotePrint',input:{ink:'mono',sides:40}}),end])
 assert.equal(r.topic,'print')
 assert.equal(r.history.length,1)
 assert.deepEqual(r.history[0].quote,{ink:'mono',sides:40})
})
test('Memory is bounded and excludes failed or unrelated exchanges',()=>{
 const q=ask('Plan a 30 minute study session')
 assert.equal(route([...Array(6).fill(turns).flat(),q]).history.length,4)
 for(const end of [{...turns[1],incomplete:true},{role:'assistant',content:'Hello'}]){
  assert.deepEqual(route([...turns,ask('Other'),end,q]).history,[])
 }
})
test('Study splits add up, subject positions and ambiguous durations are handled',()=>{
 for(let i=10;i<=180;i++){
  const p=studyPlan('Plan a '+i+'-minute SQL study session.')
  assert.equal(p.tool.input.subject,'SQL')
  assert.equal(Object.values(p.tool.output).reduce((a,b)=>a+b),i)
 }
 assert.equal(studyPlan('I want to study SQL for forty five minutes.').tool.input.subject,'SQL')
 for(const t of ['9 minutes','181 minutes','1 hour 15 minutes','-30 minutes','half an hour','10.5 minutes'])assert.equal(studyPlan(t).kind,'clarify')
})
test('Private study sources are separated from print policies',async()=>{
 const hits=await retrieve('What happens if I miss a flashcard?','study')
 assert.ok(hits.every(c=>/^(study|revision)/.test(c.id)))
 assert.equal(hits[0].id,'study1')
 const r=await decide({text:'Flashcard review',topic:'study',hits,choice:{action:'policy',source:'collection2'}})
 assert.equal(r.kind,'unknown')
})
