import test from 'node:test'
import assert from 'node:assert/strict'
import {scenarios,feedback,traceState,elapsed} from '../public/pipeline.js'
import {route} from '../campus/routing.mjs'
import {decide} from '../campus/desk.mjs'
import {context} from '../public/live.js'

const questions=id=>scenarios.find(s=>s.id===id).prompts
test('The guided quote exercises three turns through the chat serializer and real rate table',async()=>{
  const messages=[],totals=[]
  for(const content of questions('quote')){
    messages.push({role:'user',content})
    const input=route(context(messages),{campus:true})
    const result=await decide({...input,choice:{action:'quote'}})
    assert.deepEqual(result.steps.map(s=>s.name),['readRates','quotePrint'])
    totals.push(result.tool.output.totalMAD)
    messages.push({role:'assistant',content:result.answer,service:{topic:input.topic,...result}})
  }
  assert.deepEqual(totals,[20,27,108])
  const afterReset=await decide({text:questions('quote')[1],choice:{action:'quote'}})
  assert.equal(afterReset.tool,undefined)
})
test('The guided order, policy, handoff and unsupported checks use the actual demo fixtures',async()=>{
  const [ready,printing]=await Promise.all(questions('order').map(text=>decide({text,choice:{action:'lookup'}})))
  assert.equal(ready.tool.input.order,'1042')
  assert.match(ready.qr,/^data:image\/png;base64,/)
  assert.ok(!printing.qr)
  const policy={hits:[{id:'collection2',score:.75}],choice:{action:'policy',source:'collection2'}}
  const pickup=await decide({text:questions('pickup')[0],...policy})
  assert.equal(pickup.source.file,'collection.md')
  assert.match(pickup.answer,/student card and order number/i)
  assert.equal((await decide({text:questions('handoff')[0],...policy})).guardrail.transaction,false)
  assert.equal((await decide({text:questions('scope')[0],...policy})).kind,'unknown')
})
test('The trace prefers the actual provider, separates synthesis from TTFA and handles zero measurements',()=>{
  const stats={mode:'local-model',provider:'Ollama',total:805,audio:1225,tts:320,speech:{ms:450}}
  const service={provider:'Gemini',model:'backup-model',fallback:true,metrics:{llm:650,rag:40,tools:0,workflow:700}}
  const view=traceState({stats,service})
  assert.equal(view.route,'Cloud · Gemini')
  assert.equal(view.model,'backup-model')
  assert.equal(view.fallback,true)
  assert.deepEqual(view.stages.map(s=>s[3]),[450,40,650,0,320])
  assert.equal(view.audio,1225)
  assert.equal(view.workflow,700)
  assert.equal(elapsed(0),'0 ms')
  assert.equal(elapsed(1090),'1.09 s')
  assert.equal(elapsed(995),'995 ms')
  for(const missing of [undefined,null,'0',NaN,-1,Infinity])assert.equal(elapsed(missing),'—')
})
test('Policy-only and pending turns cannot masquerade as model runs',()=>{
  const view=traceState({service:{provider:'rules',metrics:{llm:0,rag:0}}})
  assert.equal(view.route,'Local · Policy gate')
  assert.deepEqual(view.stages.slice(1,3).map(s=>s[2]),['Skipped','Skipped'])
  assert.equal(view.audio,undefined)
  const pending=traceState({pending:true,stats:{provider:'Ollama',model:'default'}})
  assert.equal(pending.status,'Working')
  assert.ok(!pending.route&&!pending.model)
  assert.equal(traceState({error:true}).status,'Interrupted')
  assert.equal(traceState({service:null}).status,'No reply yet')
  assert.equal(traceState({stats:{total:430}}).status,'Chat reply')
})
test('Feedback export only allows known check IDs and manual ratings',()=>{
  const rows=feedback(new Map([['pickup','pass'],['order','retry'],['quote','private text'],['unexpected','private text']]))
  assert.equal(rows.length,scenarios.length)
  assert.equal(rows.find(row=>row.id==='pickup').result,'pass')
  assert.equal(rows.find(row=>row.id==='order').result,'retry')
  assert.equal(rows.find(row=>row.id==='quote').result,'untested')
  assert.doesNotMatch(JSON.stringify(rows),/private text|unexpected|prompts|metrics/)
})

test('download contains the rating sheet as JSON with no user content',async()=>{
 const {download}=await import('../public/pipeline.js')
 const before=globalThis.document
 let artifact,removed=false
 const link={click(){artifact={name:this.download,data:fetch(this.href).then(r=>r.json())}},remove(){removed=true}}
 globalThis.document={body:{append(){}},createElement(tag){assert.equal(tag,'a');return link}}
 try{
   download(new Map([['pickup','pass'],['order','retry'],['secret','never export']]))
   assert.equal(artifact.name,'nomi-campus-checks.json')
   const data=await artifact.data
   assert.equal(data.length,7)
   assert.equal(data.find(c=>c.id==='order').result,'retry')
   assert.equal(data.find(c=>c.id==='pickup').result,'pass')
   assert.ok(removed&&!JSON.stringify(data).includes('secret'))
 }finally{
   if(before)globalThis.document=before
   else delete globalThis.document
 }
})

test('A rehearsal survives a refresh using only fixed IDs and valid ratings',async()=>{
  const {readRatings,saveRatings,nextScenario}=await import('../public/pipeline.js')
  const data=new Map()
  const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
  const map=new Map([['quote','retry'],['pickup','pass'],['order','my notes'],['unrelated','pass']])
  assert.equal(saveRatings(storage,'present',map),true)
  assert.deepEqual(JSON.parse(data.get('present')),{quote:'retry',pickup:'pass'})
  assert.equal(readRatings(storage,'ordinary').size,0)
  const restored=readRatings(storage,'present')
  assert.equal(restored.size,2)
  assert.equal(nextScenario(restored).id,'order')
  restored.clear()
  saveRatings(storage,'present',restored)
  assert.equal(data.has('present'),false)
})
test('Bad or blocked storage leaves rehearsal usable without adding data to the report',async()=>{
  const {readRatings,saveRatings}=await import('../public/pipeline.js')
  assert.equal(readRatings({getItem:()=>'{malformed'},'checks').size,0)
  assert.equal(readRatings({getItem:()=>'{"voice":"pass","secret":"pass","scope":"private"}'},'checks').size,1)
  assert.equal(saveRatings(null,'checks',new Map([['voice','pass']])),false)
  assert.equal(readRatings(undefined,'checks').size,0)
})
test('Each check has a prompt and retry priority follows untested checks',async()=>{
  const {nextScenario,questions}=await import('../public/pipeline.js')
  const ratings=new Map()
  for(const s of scenarios){
    assert.equal(nextScenario(ratings),s)
    assert.ok(questions(s).every(q=>q.trim()))
    ratings.set(s.id,s.id==='voice'?'retry':'pass')
  }
  assert.equal(nextScenario(ratings).id,'voice')
  ratings.set('voice','pass')
  assert.equal(nextScenario(ratings),undefined)
  assert.equal(questions(scenarios.at(-1)).length,2)
})
