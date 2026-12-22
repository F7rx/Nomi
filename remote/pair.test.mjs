import test from 'node:test'
import assert from 'node:assert/strict'
import {discover} from './laptop.mjs'
import {execute} from './telegram.mjs'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const env={NOMI_HOME:'https://desktop.personal.ts.net',NOMI_BRIDGE_KEY:'b'.repeat(64),NOMI_USE_DESKTOP:'1'}
const tags={models:[{name:'local-test'}]}
test('pairing file generated once, secrets stay out of output',()=>{
  const cwd=mkdtempSync(join(tmpdir(),'nomi-test-'))
  const file=join(cwd,'nomi-pair.env')
  const make=()=>spawnSync(process.execPath,[fileURLToPath(new URL('pair.mjs',import.meta.url))],{input:env.NOMI_HOME+'\n',encoding:'utf8',cwd})
  try{
    const r=make()
    assert.equal(r.status,0,r.stderr)
    const text=readFileSync(file,'utf8')
    assert.match(text,/NOMI_BRIDGE_KEY=[0-9a-f]{64}/)
    assert.doesNotMatch(r.stdout+r.stderr,/[0-9a-f]{64}/)
    assert.equal(make().status,1)
    assert.equal(readFileSync(file,'utf8'),text)
  }finally{try{unlinkSync(file)}catch{}rmdirSync(cwd)}
})
test('laptop discovers only the paired model with no redirect',async()=>{
  const d=await discover(env,async(url,o)=>{
    assert.equal(url,env.NOMI_HOME+'/api/tags')
    assert.equal(o.redirect,'error')
    assert.equal(o.headers.Authorization,'Bearer '+env.NOMI_BRIDGE_KEY)
    return Response.json(tags)
  })
  assert.equal(d.model,'local-test')
  await assert.rejects(discover(env,async()=>new Response(null,{status:401})),/keys do not match/)
  await assert.rejects(discover(env,async()=>Response.json({models:[{name:'paid-cloud'}]})),/No matching/)
  await assert.rejects(discover({...env,NOMI_HOME:'http://example.com'},()=>assert.fail()),/HTTPS/)
})
test('phone uses the existing paired model, presentation mode avoids inference',async()=>{
  const calls=[]
  const ask={op:'ask',text:'Hello'}
  const out=await execute(ask,env,async(url,o)=>{
    assert.equal(o.headers.Authorization,'Bearer '+env.NOMI_BRIDGE_KEY)
    calls.push(url)
    if(url.endsWith('tags'))return Response.json(tags)
    assert.equal(JSON.parse(o.body).model,'local-test')
    return Response.json({message:{content:'ok'}})
  })
  assert.deepEqual(calls,['http://127.0.0.1:3212/api/tags','http://127.0.0.1:3212/api/chat'])
  assert.equal(out,'ok')
  assert.match(await execute(ask,{...env,NOMI_DEMO:'1'},()=>assert.fail()),/paused/)
})
test('focus events have no access to the bridge token',async()=>{
  await execute({op:'focus'},{...env,NOMI_N8N_KEY:'local-key'},async(url,o)=>{
    assert.equal(url,'http://127.0.0.1:5678/webhook/nomi-focus')
    assert.equal(o.headers.Authorization,undefined)
    assert.equal(o.headers['X-Nomi-Key'],'local-key')
    return Response.json({})
  })
})
import {check} from './check.mjs'
test('laptop checks a real answer through the paired host only',async()=>{
  const request=async(url,opts)=>{
    if(url.endsWith('/tags'))return Response.json(tags)
    assert.equal(url,env.NOMI_HOME+'/api/chat')
    assert.equal(opts.redirect,'error')
    assert.equal(opts.headers.Authorization,'Bearer '+env.NOMI_BRIDGE_KEY)
    assert.equal(JSON.parse(opts.body).model,'local-test')
    return Response.json({done:true,message:{content:'42'}})
  }
  assert.equal((await check(env,request)).model,'local-test')
  await assert.rejects(check(env,async url=>Response.json(url.endsWith('/tags')?tags:{done:false,message:{content:'42'}})),/answer check failed/)
})
import {pairingOrigin,checkRoutes,pair} from './connect.mjs'
test('desktop requires another online Windows peer and preserves existing Tailscale routes',()=>{
  const state={BackendState:'Running',Self:{Online:true,UserID:1,DNSName:'desktop.test.ts.net.'},Peer:{laptop:{OS:'windows',UserID:1,Online:true}}}
  assert.equal(pairingOrigin(state),'https://desktop.test.ts.net')
  state.Peer.laptop.Online=false
  assert.throws(()=>pairingOrigin(state),/No other/)
  state.Peer.laptop.Online=true
  state.Peer.laptop.UserID=2
  assert.throws(()=>pairingOrigin(state),/No other/)
  checkRoutes({})
  assert.throws(()=>checkRoutes({Web:{existing:{}}}),/unchanged/)
  assert.throws(()=>checkRoutes({AllowFunnel:{host:true}}),/unchanged/)
})
test('desktop reuses the same private file and refuses a different hostname',()=>{
  const cwd=mkdtempSync(join(tmpdir(),'nomi-connect-'))
  const file=join(cwd,'nomi-pair.env')
  try{
    const key=pair(env.NOMI_HOME,file)
    assert.match(key,/^[a-f0-9]{64}$/)
    assert.equal(pair(env.NOMI_HOME,file),key)
    assert.throws(()=>pair('https://other.test.ts.net',file),/preserved/)
    assert.equal(pair(env.NOMI_HOME,file),key)
  }finally{unlinkSync(file);rmdirSync(cwd)}
})
