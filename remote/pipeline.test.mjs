import test from 'node:test'
import assert from 'node:assert/strict'
import {scenarios,feedback,traceState,flowState,elapsed} from '../public/pipeline.js'
import {route} from '../campus/routing.mjs'
import {staffReason} from '../campus/rules.mjs'
import {context} from '../public/live.js'

const questions=id=>scenarios.find(s=>s.id===id).prompts
test('The guided prompts pass or trip the guardrail exactly as the checks say',()=>{
  for(const s of scenarios)for(const text of s.prompts??[])assert.equal(!!staffReason(text),s.id==='handoff',text)
})
test('The guided quote keeps its verified turns through the chat serializer',()=>{
  const messages=[]
  for(const [i,content] of questions('quote').entries()){
    messages.push({role:'user',content})
    const input=route(context(messages),{campus:true})
    assert.equal(input.history.length,i)
    messages.push({role:'assistant',content:'Quote '+i,service:{topic:'print',kind:'quote'}})
  }
})
test('The trace prefers the actual provider, separates synthesis from TTFA and handles zero measurements',()=>{
  const stats={mode:'local-model',provider:'Ollama',total:805,audio:1225,tts:320,speech:{ms:450}}
  const service={provider:'Gemini',model:'backup-model',fallback:true,metrics:{llm:650,rag:40,tools:0,workflow:700}}
  const view=traceState({stats,service})
  assert.equal(view.route,'Cloud · Gemini')
  assert.equal(view.model,'backup-model')
  assert.equal(view.fallback,true)
  assert.deepEqual(view.stages.map(s=>s[3]),[450,40,650,0,320])
  assert.equal(traceState({stats,service:{...service,metrics:{...service.metrics,vision:900,modelCalls:2}}}).stages[2][3],900)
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
   assert.equal(data.length,scenarios.length)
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
test('The route lights only the steps a reply really used',()=>{
  const used=turn=>flowState(turn).nodes.filter(n=>n.on).map(n=>n.name)
  assert.equal(flowState({}),null)
  assert.deepEqual(used({pending:true}),[])
  const quote={provider:'Ollama',metrics:{rag:12,llm:600,audio:900},steps:[{name:'quotePrint'}],grounding:{status:'tool'}}
  assert.deepEqual(used({service:quote}),['Guard','Guides','Agent','Tools','Check','Voice out'])
  assert.deepEqual(used({service:{...quote,metrics:{...quote.metrics,vision:900}},stats:{speech:{ms:300}}}),['Voice in','Guard','Photo','Guides','Agent','Tools','Check','Voice out'])
  // A request the guardrail sends to staff never reaches the model.
  const staff={provider:'rules',metrics:{rag:0,llm:0},guardrail:{reason:'refund'},grounding:{status:'handoff'}}
  assert.deepEqual(used({service:staff}),['Guard'])
  assert.equal(flowState({service:staff}).nodes.find(n=>n.name==='Guard').on,'stop')
})
