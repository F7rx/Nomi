import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {gateway,toolList} from '../src/launcher/gateway.mjs'

async function open(t,options){
  const server=gateway(options)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  const url='http://127.0.0.1:'+server.address().port
  return (data,{path='/api/chat',method='POST',headers={}}={})=>fetch(url+path,{method,headers,...(method==='POST'?{body:typeof data==='string'?data:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(5000)})
}
const messages=[{role:'user',content:'Hi'}]
const refuse=()=>assert.fail('this request must not reach Ollama')

test('only chat requests from this computer for known models pass',async t=>{
  const ask=await open(t,{allowed:['big'],route:()=>'http://ollama',request:refuse})
  assert.equal((await ask({model:'big',messages},{headers:{Origin:'http://example.org'}})).status,403)
  assert.equal((await ask({},{path:'/api/pull'})).status,404)
  assert.equal((await ask(null,{path:'/api/tags',method:'GET'})).status,404)
  assert.equal((await ask({model:'other',messages})).status,403)
  assert.equal((await ask('not json')).status,400)
  for(const bad of [[],[{role:'root',content:'x'}],[{role:'user',content:1}],[{role:'user',content:'x',images:[1]}]])assert.equal((await ask({model:'big',messages:bad})).status,400)
})
test('unknown fields are left out, and the reply streams through',async t=>{
  let sent,release
  const hold=new Promise(resolve=>{release=resolve})
  const ask=await open(t,{allowed:['big'],route:()=>'http://ollama',request:async(url,init)=>{
    sent={url,body:JSON.parse(init.body)}
    return new Response(new ReadableStream({async start(c){c.enqueue(Buffer.from('one\n'));await hold;c.enqueue(Buffer.from('two\n'));c.close()}}))
  }})
  const r=await ask({model:'big',messages:[{...messages[0],secret:1}],options:{num_ctx:4096,num_gpu:99,num_predict:'x'},keep_alive:0})
  const reader=r.body.getReader()
  try{assert.equal(Buffer.from((await reader.read()).value).toString(),'one\n')}finally{release()}
  assert.equal(Buffer.from((await reader.read()).value).toString(),'two\n')
  assert.equal(sent.url,'http://ollama/api/chat')
  assert.deepEqual(sent.body,{model:'big',stream:true,think:false,options:{num_ctx:4096},messages})
})
test('a model from the shared Ollama folder has its own route',async t=>{
  const allowed=['big'],seen=[]
  const ask=await open(t,{allowed,route:name=>name==='shared'?'http://second':'http://first',request:async url=>{seen.push(url);return Response.json({})}})
  assert.equal((await ask({model:'shared',messages})).status,403)
  allowed.push('shared')
  await ask({model:'shared',messages});await ask({model:'big',messages})
  assert.deepEqual(seen,['http://second/api/chat','http://first/api/chat'])
})
test('tool definitions are checked and rebuilt field by field',()=>{
  const tool={type:'function',function:{name:'quote',description:'Price',parameters:{type:'object'},url:'http://example.org'}}
  assert.deepEqual(toolList([tool]),[{type:'function',function:{name:'quote',description:'Price',parameters:{type:'object'}}}])
  assert.deepEqual(toolList(undefined),[])
  for(const bad of [{},[{}],Array(9).fill(tool),[{type:'function',function:{name:'../x',description:'',parameters:{type:'object'}}}]])assert.equal(toolList(bad),null)
})
