import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {connect} from 'node:net'
import {once} from 'node:events'
import {gunzipSync} from 'node:zlib'
import {request} from 'node:http'
import {refusal,localHeaders,checkpoint,identity,checkRoutes} from '../src/launcher/laptop.mjs'

const host='desk.example.ts.net',login='student@example.com',rules={host,login}
const good={host,'tailscale-user-login':login}
const listen=async(t,server)=>{server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.close();server.closeAllConnections()});return server.address().port}
const ask=(port,{path='/',method='GET',headers=good,body}={})=>new Promise((resolve,reject)=>{
  const req=request({host:'127.0.0.1',port,path,method,headers},async res=>{const parts=[];for await(const c of res)parts.push(c);resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts)})})
  req.on('error',reject);req.end(body)
})

test('only the owner of this computer passes the checkpoint',()=>{
  assert.equal(refusal(good,rules),null)
  assert.equal(refusal({...good,origin:'https://'+host},rules),null)
  assert.equal(refusal({host},rules),'account')
  assert.equal(refusal({...good,'tailscale-user-login':'someone@example.com'},rules),'account')
  assert.equal(refusal({host,'tailscale-user-login':''},{host,login:''}),'account')
  assert.equal(refusal({...good,host:'127.0.0.1:13219'},rules),'host')
  assert.equal(refusal({...good,origin:'https://evil.example'},rules),'origin')
  assert.equal(refusal({...good,origin:'null'},rules),'origin')
  assert.equal(refusal({...good,'tailscale-funnel-request':'?1'},rules),'public')
})
test('the local server never sees the account or the outside name',()=>{
  const sent=localHeaders({...good,origin:'https://'+host,'x-forwarded-for':'100.64.0.9','tailscale-user-name':'A Student',cookie:'a=1','content-type':'application/json'},13219)
  assert.deepEqual(sent,{host:'127.0.0.1:13219',origin:'http://127.0.0.1:13219',cookie:'a=1','content-type':'application/json'})
})
test('pages are passed on, scripts are compressed and streams stay as they are',async t=>{
  const seen=[]
  const local=await listen(t,createServer(async(req,res)=>{
    let body='';for await(const c of req)body+=c
    seen.push([req.method,req.url,req.headers.host,body])
    if(req.url==='/app.js'){res.setHeader('Content-Type','text/javascript');return res.end('let a=1;'.repeat(200))}
    res.setHeader('Content-Type','application/x-ndjson');res.end('{"done":true}\n')
  }))
  const gate=await listen(t,checkpoint({port:local,home:'/present',closed:url=>/^\/+webhook/i.test(url),...rules}))
  const front=await ask(gate)
  assert.equal(front.status,302);assert.equal(front.headers.location,'/present')
  const script=await ask(gate,{path:'/app.js',headers:{...good,'accept-encoding':'gzip'}})
  assert.equal(gunzipSync(script.body).toString(),'let a=1;'.repeat(200))
  const stream=await ask(gate,{path:'/generate',method:'POST',body:'{"q":1}',headers:{...good,'accept-encoding':'gzip'}})
  assert.equal(stream.headers['content-encoding'],undefined);assert.equal(stream.body.toString(),'{"done":true}\n')
  assert.deepEqual(seen.at(-1),['POST','/generate','127.0.0.1:'+local,'{"q":1}'])
  const before=seen.length
  assert.equal((await ask(gate,{path:'/webhook/nomi-desk',method:'POST',body:'{}'})).status,403)
  assert.equal((await ask(gate,{path:'/app.js',headers:{host}})).status,403)
  assert.equal(seen.length,before,'refused requests never reach Nomi')
})
test('a refused WebSocket is closed and an accepted one is joined to the local server',async t=>{
  const origin=createServer()
  origin.on('upgrade',(req,socket)=>{socket.write('HTTP/1.1 101 Switching Protocols\r\nX-Host: '+req.headers.host+'\r\n\r\n');socket.end()})
  const gate=await listen(t,checkpoint({port:await listen(t,origin),...rules}))
  const upgrade=async headers=>{
    const socket=connect(gate,'127.0.0.1');let said='';socket.on('data',d=>{said+=d});socket.on('error',()=>{})
    socket.write('GET /alive HTTP/1.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n'+Object.entries(headers).map(([k,v])=>k+': '+v).join('\r\n')+'\r\n\r\n')
    await once(socket,'close');return said
  }
  assert.match(await upgrade({host}),/^HTTP\/1\.1 403/)
  assert.match(await upgrade(good),/^HTTP\/1\.1 101[\s\S]+X-Host: 127\.0\.0\.1:/)
})
test('the account comes from Tailscale itself, and a missing connection is explained',()=>{
  const state={BackendState:'Running',CertDomains:[host],Self:{Online:true,UserID:7,DNSName:'Desk.example.ts.net.'},User:{7:{LoginName:login}},Peer:{a:{Online:true,UserID:7}}}
  assert.deepEqual(identity(state),{host,login,secure:true,ready:true})
  assert.equal(identity({...state,Peer:{a:{Online:true,UserID:8}}}).ready,false)
  assert.throws(()=>identity({...state,BackendState:'Stopped'}),/Connect Tailscale/)
  assert.throws(()=>identity({...state,User:{}}),/account/)
})
test('an existing Tailscale share is never touched',()=>{
  for(const free of [{},{TCP:{}},{Web:null}])assert.doesNotThrow(()=>checkRoutes(free))
  for(const taken of [null,{TCP:{443:{HTTPS:true}}},{Web:'x'}])assert.throws(()=>checkRoutes(taken),/left it unchanged/)
})
