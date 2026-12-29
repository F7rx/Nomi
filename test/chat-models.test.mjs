import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {reply,chooseLocal,cloudInput,childEnvironment} from '../src/models/chat.mjs'

const config={key:randomUUID(),gemini:'gemini-test'}
const body={model:'tiny',messages:[{role:'system',content:'private notes'},{role:'user',content:'Explain the water cycle.'}],stream:false}
const origin='http://127.0.0.1:11434'
const signal=new AbortController().signal
const call=(mode,request,overrides)=>reply({config,mode,origin,signal,body,request,...overrides})
const response=()=>Response.json({status:'completed',steps:[
  {type:'thought',content:[{type:'text',text:'hidden'}]},
  {type:'model_output',content:[{type:'text',text:'Answer'}]}
]})
test('only installed local text models can be chosen, with a stable default',()=>{
  const models=[{name:'tiny'},{name:'nomi-qwen3.5:9b'},{name:'embed-text'},{name:'online',remote_host:'cloud'},{name:'other:cloud'}]
  assert.deepEqual(chooseLocal(models),{name:'nomi-qwen3.5:9b',names:['nomi-qwen3.5:9b','tiny']})
  assert.equal(chooseLocal(models,'tiny').name,'tiny')
  assert.throws(()=>chooseLocal(models,'other:cloud'))
  assert.deepEqual(childEnvironment({GEMINI_API_KEY:config.key,GOOGLE_API_KEY:config.key,PATH:'bin'}),{PATH:'bin'})
})
test('local outage cannot initiate cloud use in local mode',async()=>{
  const calls=[]
  await assert.rejects(call('local',async url=>{calls.push(url);return new Response('',{status:503})}))
  assert.deepEqual(calls,[origin+'/api/chat'])
})
test('backup calls Gemini only after a failed local request, without secrets in URLs or history',async()=>{
  const calls=[]
  const result=await call('backup',async (url,options)=>{
    calls.push(url)
    if(url.startsWith(origin))return new Response('',{status:503})
    assert.equal(options.redirect,'error')
    assert.equal(options.headers['x-goog-api-key'],config.key)
    assert.ok(!options.body.includes('private notes')&&!options.body.includes(config.key))
    const cloud=JSON.parse(options.body)
    assert.equal(cloud.store,false)
    assert.equal(cloud.input,body.messages[1].content)
    return response()
  })
  assert.deepEqual(calls,[origin+'/api/chat','https://generativelanguage.googleapis.com/v1beta/interactions'])
  assert.equal(result.message.content,'Answer')
  assert.equal(result.fallback,true)
})
test('Gemini-only requests skip Ollama, and rate limits are not transmitted to the UI',async()=>{
  const result=await call('gemini',async url=>{assert.ok(!url.startsWith(origin));return response()})
  assert.equal(result.fallback,false)
  await assert.rejects(call('gemini',async()=>new Response(config.key,{status:429})),{message:'Gemini unavailable'})
})
test('cancellation, contact details, banking and empty responses never form valid cloud answers',async()=>{
  const seen=[]
  await assert.rejects(call('backup',async url=>{seen.push(url);throw Error()},{signal:AbortSignal.abort()}))
  assert.ok(seen.every(s=>s.startsWith(origin)))
  for(const content of ['me@example.invalid','My bank details','My password','555-123-4567']){
    assert.throws(()=>cloudInput({messages:[{role:'user',content}]},false))
  }
  await assert.rejects(call('gemini',async()=>Response.json({steps:[]})))
})
test('a Gemini desk turn carries tools and keeps call signatures, but no photo or contact details',async()=>{
  const tools=[{type:'function',function:{name:'quote',description:'Price',parameters:{type:'object'}}}]
  const messages=[{role:'system',content:'desk rules'},{role:'user',content:'40 mono pages'}]
  const requests=[]
  const cloud=(content,tool_calls)=>async(url,o)=>{requests.push(JSON.parse(o.body));assert.ok(url.endsWith('/openai/chat/completions'));return Response.json({choices:[{message:{content,tool_calls}}]})}
  const first=await reply({config,mode:'gemini',origin,signal,desk:true,body:{messages,tools},request:cloud(null,[{function:{name:'quote',arguments:'{"sides":40}'},extra_content:{google:{thought_signature:'sig'}}}])})
  assert.deepEqual(first.message.tool_calls[0].function,{name:'quote',arguments:{sides:40}})
  const last=await reply({config,mode:'gemini',origin,signal,desk:true,body:{messages:[...messages,first.message,{role:'tool',content:'{"total":20}'}],tools},request:cloud('20 dirhams.')})
  assert.equal(last.message.content,'20 dirhams.')
  const sent=requests[1].messages
  assert.equal(sent[2].tool_calls[0].extra_content.google.thought_signature,'sig')
  assert.equal(sent[3].tool_call_id,sent[2].tool_calls[0].id)
  for(const extra of [{content:'Look',images:['abc']},{content:'me@example.invalid'}])
    assert.throws(()=>cloudInput({messages:[...messages,{role:'user',...extra}]},true),/local/)
})
