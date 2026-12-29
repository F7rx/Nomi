import test from 'node:test'
import assert from 'node:assert/strict'
import {traceState,flowState,elapsed} from '../web/js/pages/trace-facts.js'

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
  assert.equal(traceState({stats:{total:430}}).status,'Answered in chat')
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
