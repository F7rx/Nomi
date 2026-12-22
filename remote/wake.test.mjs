import test from 'node:test'
import assert from 'node:assert/strict'
import {wakeLoop,question,pack,distinctSpeech,pauseRequest} from '../public/wake.js'
function rig(now=()=>0,acknowledge,extra={}){
  const engines=[],sent=[],states=[],timers=new Map(),errors=[]
  let ready=true,id=0
  class Recognition{
    processLocally=false
    start(){assert.equal(this.processLocally,true);engines.push(this);this.onstart()}
    abort(){this.aborted=true;this.onend()}
    hear(text,final=true){this.results??=[];this.results.push({0:{transcript:text},isFinal:final});this.onresult({resultIndex:0,results:this.results})}
  }
  const loop=wakeLoop({...extra,Recognition,now,acknowledge,allowed:()=>ready,submit:q=>sent.push(q),status:s=>states.push(s),fail:e=>errors.push(e),
    delay:(fn,ms)=>{timers.set(++id,{fn,ms});return id},cancel:n=>timers.delete(n)})
  loop.enable('en-US')
  return {loop,engines,sent,states,errors,block(value){ready=!value;loop.sync()},tick(ms){
    for(const [n,t] of [...timers])if(t.ms===ms){timers.delete(n);t.fn()}
  }}
}
test('leading wake phrase only, ignores ordinary conversation and incomplete words',()=>{
  for(const s of ['tell me hey Nomi','hey nominal','Nomi is online','hey no','hey NaomiXYZ'])assert.equal(question(s),null)
  assert.equal(question('Hey, Nomi! What is SQL?'),'What is SQL?')
  assert.equal(question('Hey know me.'),'')
})
test('ambient, partial, duplicate and late results never submit extra turns',()=>{
  const r=rig(),e=r.engines[0]
  e.hear('ordinary speech')
  e.hear('Hey Nomi, test',false)
  assert.deepEqual(r.sent,[])
  e.hear('Hey Nomi, test')
  e.hear('Hey Nomi, duplicate')
  assert.deepEqual(r.sent,['test'])
  assert.ok(e.aborted)
  r.tick(700)
  assert.equal(r.engines.length,2)
})
test('two-part question works, wake-only expires and cannot submit ambient speech',()=>{
  const r=rig()
  r.engines[0].hear('Hey Nomi')
  assert.equal(r.states.at(-1),'Ask now')
  r.tick(8000);r.tick(200)
  r.engines[1].hear('background')
  r.engines[1].hear('Hey Nomi')
  r.engines[1].hear('explain SQL')
  assert.deepEqual(r.sent,['explain SQL'])
})
test('pause protects drafts, hidden tabs and playback. Disable cancels restarts',()=>{
  const r=rig()
  r.engines[0].hear('Hey Nomi')
  r.block(true)
  r.engines[0].hear('private words')
  r.block(false)
  r.engines[1].hear('another sentence')
  r.engines[1].onend()
  r.loop.disable()
  r.tick(300)
  assert.equal(r.engines.length,2)
  assert.deepEqual(r.sent,[])
})
test('permission errors fail closed and missing local support never installs automatically',async()=>{
  const r=rig()
  r.engines[0].onerror({error:'not-allowed'})
  assert.equal(r.loop.enabled,false)
  assert.equal(r.errors.length,1)
  assert.equal(await pack(undefined,'en-US'),'unsupported')
  let installs=0
  class Local{
    processLocally=false
    static async available(o){assert.equal(o.processLocally,true);return installs?'available':'downloadable'}
    static async install(){installs++}
  }
  assert.equal(await pack(Local,'en-US'),'downloadable')
  assert.equal(installs,0)
  assert.equal(await pack(Local,'en-US',true),'available')
})

test('follow-up allows one sentence after a brief playback gap',()=>{
  const r=rig()
  r.loop.followUp()
  r.engines[0].hear('stale speech')
  assert.equal(r.engines.length,1)
  r.tick(450)
  assert.equal(r.states.at(-1),'Follow-up')
  r.engines[1].hear('Give me an example')
  r.engines[1].hear('late duplicate')
  r.tick(700)
  r.engines[2].hear('ambient')
  assert.deepEqual(r.sent,['Give me an example'])
})
test('late speech is ignored even if the browser delays the timeout',()=>{
  let now=0
  const r=rig(()=>now)
  r.loop.followUp()
  r.tick(450)
  now=8001
  r.engines[1].hear('late')
  assert.equal(r.loop.armed,false)
  r.tick(200)
  r.engines[2].hear('another sentence')
  assert.deepEqual(r.sent,[])
})
test('cancel, timeout and pausing all restore wake phrase requirement',()=>{
  for(const action of ['standby','timeout','pause']){
    const r=rig()
    r.loop.followUp()
    r.tick(450)
    if(action==='standby')r.loop.standby()
    if(action==='timeout')r.tick(8000)
    if(action==='pause'){r.block(true);r.block(false)}
    r.tick(200)
    assert.equal(r.loop.armed,false)
    r.engines.at(-1).hear('ambient')
    assert.deepEqual(r.sent,[])
    r.engines.at(-1).hear('Hey Nomi, ready?')
    assert.deepEqual(r.sent,['ready?'])
  }
})
test('disabling during the playback gap cancels the pending microphone restart',()=>{
  const r=rig()
  r.loop.followUp()
  r.loop.disable()
  r.tick(450)
  assert.equal(r.engines.length,1)
  assert.equal(r.loop.enabled,false)
})
test('Nomi alone confirms once, ignores echo and starts a fresh 8 second window',async()=>{
  let done,stops=0,now=0
  const r=rig(()=>now,()=>({done:new Promise(resolve=>{done=resolve}),stop(){stops++}}))
  r.engines[0].hear('Nomi?')
  r.tick(120)
  assert.equal(r.states.at(-1),'Mhm?')
  assert.equal(r.engines[0].aborted,true)
  r.engines[0].hear('Mhm?')
  now=900
  done()
  await Promise.resolve()
  r.tick(100)
  assert.equal(stops,1)
  assert.equal(r.states.at(-1),'Ask now')
  now=8700
  r.engines[1].hear('How are you?')
  assert.deepEqual(r.sent,['How are you?'])
})
test('one-shot and immediate split questions skip the acknowledgement',()=>{
  let cues=0
  const r=rig(undefined,()=>{cues++})
  r.engines[0].hear('Hey Nomi, define SQL')
  r.tick(700)
  r.engines[1].hear('Hey Nomi')
  r.engines[1].hear('Give me an example')
  r.tick(120)
  assert.equal(cues,0)
  assert.deepEqual(r.sent,['define SQL','Give me an example'])
})
test('turning off during the sound prevents a late restart',async()=>{
  let end,stopped=false
  const r=rig(undefined,()=>({done:new Promise(resolve=>{end=resolve}),stop(){stopped=true}}))
  r.engines[0].hear('Hey Nomi')
  r.tick(120)
  r.loop.disable()
  end()
  await Promise.resolve()
  r.tick(100)
  assert.ok(stopped)
  assert.equal(r.engines.length,1)
})
test('muted acknowledgement leaves the microphone ready',()=>{
  const r=rig(undefined,()=>null)
  r.engines[0].hear('Nomi')
  r.tick(120)
  r.engines[0].hear('Hello')
  assert.deepEqual(r.sent,['Hello'])
})
test('Spoken words do not interrupt themselves, but a new question can cut in',()=>{
  const reply='You can collect the printout at counter two.'
  for(const s of ['You can collect','the printout at counter two','counter two','mhm'])assert.equal(distinctSpeech(s,reply,true),false)
  for(const s of ['Stop!','Wait, tell me more','How much is that?','Hey Nomi'])assert.ok(distinctSpeech(s,reply,false))
  assert.ok(distinctSpeech('Why?',reply,true))
  assert.ok(pauseRequest('Stop speaking, please.'))
  assert.equal(pauseRequest('Stop the timer'),false)
})
test('Cut in on partial speech but send only the final wording once',()=>{
  let cuts=0
  const r=rig(undefined,undefined,{interrupt(){cuts++}})
  r.loop.monitor('The capital of Morocco is Rabat.')
  const e=r.engines.at(-1)
  e.hear('The capital of Morocco is Rabat.')
  assert.equal(cuts,0)
  e.hear('What about Casablanca',false)
  e.hear('What about Casablanca and',false)
  assert.equal(cuts,1)
  assert.equal(r.sent.length,0)
  e.hear('What about Casablanca and Tangier?')
  e.hear('late input')
  assert.deepEqual(r.sent,['What about Casablanca and Tangier?'])
})
test('Back to back follow-ups reuse the active listener and reset its timeout',()=>{
  const r=rig(undefined,undefined,{interrupt:()=>{},followSeconds:()=>20})
  for(const line of ['What about Morocco?','How far away is it?']){
    r.loop.monitor('Here is the answer.')
    const e=r.engines.at(-1)
    r.loop.followUp()
    assert.equal(r.engines.at(-1),e)
    r.tick(8000)
    assert.ok(r.loop.armed)
    e.hear('Here is the answer.')
    e.hear(line)
  }
  assert.deepEqual(r.sent,['What about Morocco?','How far away is it?'])
  r.loop.followUp()
  r.tick(450)
  r.tick(20000)
  r.tick(200)
  r.engines.at(-1).hear('background words')
  assert.equal(r.sent.length,2)
})
test('A hidden tab or disabled microphone cannot interrupt or submit',()=>{
  const r=rig(undefined,undefined,{interrupt(){assert.fail('late interrupt')}})
  r.loop.monitor('Hello.')
  const e=r.engines.at(-1)
  r.block(true)
  e.hear('Stop')
  assert.equal(e.aborted,true)
  r.block(false)
  r.engines.at(-1).hear('background')
  r.loop.monitor('Hello.')
  const latest=r.engines.at(-1)
  r.loop.disable()
  latest.hear('Please change it')
  assert.deepEqual(r.sent,[])
})
test('Speech that starts inside the listening window can finish after its deadline',()=>{
  let now=0
  const r=rig(()=>now,undefined,{followSeconds:()=>20})
  r.loop.followUp()
  r.tick(450)
  now=19300
  r.engines.at(-1).hear('I need to',false)
  now=22100
  r.engines.at(-1).hear('I need to revise SQL')
  assert.deepEqual(r.sent,['I need to revise SQL'])
})
