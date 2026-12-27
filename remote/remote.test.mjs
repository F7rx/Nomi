import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {bridge,remote,toolList} from './bridge.mjs'
import {command,execute} from './telegram.mjs'

const key='a'.repeat(64),models=['qwen3:4b']
async function listen(t,s){
  s.listen(0,'127.0.0.1')
  await once(s,'listening')
  t.after(()=>s.close())
  return 'http://127.0.0.1:'+s.address().port
}
test('only HTTPS tailnet names allowed',()=>{
  for(const u of ['http://home.test.ts.net','https://home.test.ts.net.example.org','https://home.test.ts.net/path'])assert.throws(()=>remote(u))
  assert.equal(remote('https://home.test.ts.net/'),'https://home.test.ts.net')
})
test('two loopback hops, scoped models, restricted endpoints and streaming',async t=>{
  const env={key,models}
  let release
  const hold=new Promise(resolve=>release=resolve)
  const desk=await listen(t,bridge({...env,desktop:true,origin:'http://mock',request:async(url,init)=>{
    assert.equal(init.headers.Authorization,undefined)
    if(url.endsWith('/tags'))return Response.json({models:[{name:'other'},{name:models[0]}]})
    if(url.endsWith('/embed'))return Response.json({embeddings:[[1]]})
    const b=JSON.parse(init.body)
    assert.equal(b.options.num_ctx,4096)
    assert.equal(b.think,false)
    return new Response(new ReadableStream({async start(c){
      c.enqueue(Buffer.from('one\n'));await hold;c.enqueue(Buffer.from('two\n'));c.close()
    }}))
  }}))
  const lap=await listen(t,bridge({...env,desktop:false,origin:desk}))
  assert.equal((await fetch(desk+'/api/tags')).status,401)
  assert.equal((await fetch(lap+'/api/tags',{headers:{Origin:'http://example.org'}})).status,403)
  assert.deepEqual(await (await fetch(lap+'/api/tags')).json(),{models:[{name:models[0]}]})
  const post=(path,data)=>fetch(lap+'/api/'+path,{method:'POST',body:JSON.stringify(data),signal:AbortSignal.timeout(3000)})
  assert.equal((await post('pull',{})).status,404)
  assert.equal((await post('chat',{model:'other'})).status,403)
  assert.deepEqual(await (await post('embed',{model:models[0],input:['hi']})).json(),{embeddings:[[1]]})
  const r=await post('chat',{model:models[0],messages:[{role:'user',content:'test'}],options:{num_ctx:200000}})
  const reader=r.body.getReader()
  try{assert.equal(Buffer.from((await reader.read()).value).toString(),'one\n')}finally{release()}
  assert.equal(Buffer.from((await reader.read()).value).toString(),'two\n')
})
test('tool definitions are checked and rebuilt field by field',()=>{
  const tool={type:'function',function:{name:'quote_print',description:'Price',parameters:{type:'object'},url:'http://example.org'}}
  assert.deepEqual(toolList([tool]),[{type:'function',function:{name:'quote_print',description:'Price',parameters:{type:'object'}}}])
  assert.deepEqual(toolList(undefined),[])
  for(const bad of [{},[{}],Array(9).fill(tool),[{type:'function',function:{name:'../x',description:'',parameters:{type:'object'}}}]])assert.equal(toolList(bad),null)
})
test('private fresh owner commands only',()=>{
  const message={date:1000,chat:{id:42,type:'private'},from:{id:42},text:'/ask hi'}
  const run=over=>command({message:{...message,...over}},'42',1000000)
  assert.deepEqual(run({}),{op:'ask',text:'hi'})
  for(const bad of [{from:{id:43}},{chat:{id:42,type:'group'}},{date:20},{forward_origin:{}}])assert.equal(run(bad),undefined)
})
test('presentation mode skips phone inference',async()=>{
  assert.match(await execute({op:'ask'},{NOMI_DEMO:'1'},()=>assert.fail()),/paused/)
})
test('focus hook matches disabled workflow and discloses no prompt',async()=>{
  const f=JSON.parse(readFileSync(new URL('focus.json',import.meta.url)))
  assert.equal(f.active,false)
  assert.equal(f.nodes[0].parameters.authentication,'headerAuth')
  const result=await execute({op:'focus',text:'secret'},{NOMI_N8N_KEY:key},async(url,o)=>{
    assert.ok(url.endsWith('/webhook/'+f.nodes[0].parameters.path))
    assert.equal(o.headers['X-Nomi-Key'],key)
    assert.deepEqual(JSON.parse(o.body),{minutes:f.nodes[1].parameters.amount})
    return Response.json({})
  })
  assert.match(result,/accepted/)
})
