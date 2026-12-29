import test from 'node:test'
import assert from 'node:assert/strict'

// A stand-in microphone. Packets are pushed by hand, so no device is opened.
let node,streams=[],requests=[]
globalThis.document={body:{style:{setProperty(){},removeProperty(){}}}}
globalThis.AudioContext=class{
  sampleRate=16000;state='running';destination={}
  async resume(){}
  async close(){this.state='closed'}
  createMediaStreamSource(){return {connect(){},disconnect(){}}}
  createScriptProcessor(){return node={connect(){},disconnect(){}}}
}
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:{async getUserMedia(){
  const track={readyState:'live',stop(){this.readyState='ended'}}
  const stream={getTracks:()=>[track],track};streams.push(stream);return stream
}}}})
globalThis.fetch=async(url,{signal,body})=>{
  const n=requests.push({signal,size:body.length})
  await new Promise((done,fail)=>{setTimeout(done,20);signal.addEventListener('abort',()=>fail(signal.reason))})
  return {ok:true,json:async()=>({text:'answer '+n,ms:20})}
}
const {record,freeMicrophone}=await import('../web/js/voice/microphone.js')
const later=ms=>new Promise(r=>setTimeout(r,ms))
const push=(ms,level)=>{for(let i=0;i<ms/20;i++)node?.onaudioprocess?.({inputBuffer:{getChannelData:()=>Float32Array.from({length:320},(_,k)=>level*Math.sin(k/3))}})}
async function turn(options={}){
  node=null
  const out={}
  out.done=new Promise(r=>{out.api=record({model:'small',language:'english',onPhase(){},onText:(text,ms,details)=>r({text,details}),onError:error=>r({error}),...options})})
  while(!node?.onaudioprocess||out.api.label!=='Listening')await later(1)
  return out
}

test('transcription starts during the pause, and is dropped when the person goes on talking',async()=>{
  requests=[]
  const t=await turn()
  push(200,0);push(600,.3);push(400,0)
  await later(1)
  assert.equal(requests.length,1,'an early draft is requested before the turn ends')
  push(400,.3)
  assert.ok(requests[0].signal.aborted,'the draft is cancelled when speech resumes')
  push(400,0);await later(1);push(600,0)
  assert.equal((await t.done).text,'answer 2')
  assert.equal(requests.length,2,'the finished turn reuses the second draft')
  assert.ok(requests[1].size>requests[0].size)
})

test('a voice chat keeps one microphone stream for all its turns, then lets it go',async()=>{
  streams=[]
  for(let i=0;i<3;i++){
    const t=await turn({hold:true})
    push(600,.3);push(1000,0)
    assert.ok((await t.done).text)
  }
  assert.equal(streams.length,1)
  assert.equal(streams[0].track.readyState,'live')
  freeMicrophone()
  assert.equal(streams[0].track.readyState,'ended')
  const t=await turn()
  t.api.abort()
  assert.equal(streams.length,2)
  assert.equal(streams[1].track.readyState,'ended','a single turn always closes its own stream')
})

test('silence reports no speech and a cloud listener never receives early drafts',async()=>{
  requests=[]
  const quiet=await turn();push(7200,0)
  assert.match((await quiet.done).error,/^No clear speech/)
  assert.equal(requests.length,0)
  const cloud=await turn({provider:'openai'});push(600,.3);push(500,0);await later(1)
  assert.equal(requests.length,0)
  push(600,0);await cloud.done
  assert.equal(requests.length,1)
})
