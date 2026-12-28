import test from 'node:test'
import assert from 'node:assert/strict'
import {speechInput,speechPcm,transcribe} from '../public/audio-desk.js'
import {whisperTurn,wakeLoop} from '../public/wake.js'

const packs=['base.en','base','small','turbo']
const arabic={model:'turbo',language:'arabic'}

test('automatic detection avoids English-only packs when multilingual models exist',()=>{
  assert.deepEqual(speechInput(packs,'base.en',''),{model:'small',language:''})
  assert.deepEqual(speechInput(packs,'recommended','en-US'),{model:'small',language:'english'})
  assert.deepEqual(speechInput(['small'],'recommended','en-US'),{model:'small',language:'english'})
  assert.deepEqual(speechInput(packs,'recommended','fr-FR'),{model:'small',language:'french'})
})

test('Arabic and Darija prefer Turbo, honor manual multilingual selections and fall back safely',()=>{
  for(const locale of ['ar','ar-MA']){
    assert.deepEqual(speechInput(packs,'recommended',locale),arabic)
    assert.deepEqual(speechInput(packs,'base.en',locale),arabic)
    assert.deepEqual(speechInput(packs,'small',locale),{...arabic,model:'small'})
    assert.equal(speechInput(['base.en','base'],'recommended',locale).model,'base')
    assert.equal(speechInput(['base.en'],'recommended',locale).model,undefined)
  }
})

test('Arabic microphone clips keep quiet edges and send both recognition preferences',async()=>{
  const pcm=new Float32Array(32000)
  pcm.fill(.3,12800,19200)
  pcm[7200]=.001
  pcm[25400]=.001
  const normal=speechPcm(pcm)
  const padded=speechPcm(pcm,true)
  assert.equal(padded.length,normal.length+5600)
  assert.ok(padded[800]>0&&padded[19000]>0)
  assert.throws(()=>speechPcm(new Float32Array(16000),true),/No clear speech/)
  let sent
  const request=async(url,options)=>{
    sent={url,...options}
    return Response.json({text:'شنو هي عاصمة المغرب؟',ms:840})
  }
  await transcribe(pcm,'turbo',new AbortController().signal,request,'arabic')
  assert.equal(sent.url,'/transcribe')
  assert.equal(sent.headers['X-Nomi-Speech'],'turbo')
  assert.equal(sent.headers['X-Nomi-Language'],'arabic')
  assert.deepEqual(sent.body,padded)
})

function rig(){
  const timers=new Map(),sent=[],mics=[],states=[],engines=[]
  let key=0
  class Recognition{
    start(){engines.push(this);this.onstart()}
    abort(){this.closed=true}
    hear(...lines){
      this.onresult({resultIndex:0,results:lines.map(transcript=>({0:{transcript},isFinal:true}))})
    }
  }
  const wake=wakeLoop({
    Recognition,allowed:()=>true,status:s=>states.push(s),fail:assert.fail,
    submit:(text,ms)=>sent.push([text,ms]),interrupt:()=>states.push('Interrupted'),
    delay:(fn,ms)=>{timers.set(++key,{fn,ms});return key},cancel:n=>timers.delete(n)
  })
  const tick=ms=>{
    const timer=[...timers].find(([,t])=>t.ms===ms)
    assert.ok(timer,'missing timer '+ms)
    timers.delete(timer[0])
    timer[1].fn()
  }
  const record=options=>{
    const mic={...options,label:'Listening',abort(){this.closed=true}}
    mics.push(mic)
    return mic
  }
  wake.enable('en-US',monitoring=>whisperTurn(record,arabic,monitoring))
  return {wake,tick,mics,sent,states,engines}
}

test('standby audio stays in the wake engine and only a fresh Arabic question gets sent',()=>{
  const {wake,tick,mics,sent,states,engines}=rig()
  const standby=engines[0]
  assert.ok(standby.processLocally)
  standby.hear('room noise')
  assert.equal(mics.length,0)
  standby.hear('room noise','Hey Nomi a wrong English guess')
  assert.ok(standby.closed)
  assert.deepEqual(sent,[])
  tick(80)
  const mic=mics[0]
  assert.equal(mic.model,'turbo')
  assert.equal(mic.language,'arabic')
  mic.onPhase()
  mic.onSpeech()
  mic.label='Transcribing'
  mic.onPhase()
  assert.equal(states.at(-1),'Transcribing')
  mic.onText('ما هي عاصمة المغرب؟',510)
  assert.deepEqual(sent,[['ما هي عاصمة المغرب؟',510]])
  wake.followUp()
  tick(450)
  mics[1].onPhase()
  assert.equal(states.at(-1),'Follow-up')
  assert.equal(mics[1].language,'arabic')
  wake.disable()
  assert.ok(mics[1].closed)
  mics[1].onText('late',300)
  assert.equal(sent.length,1)
})

test('Arabic playback monitoring rejects echo and allows an interruption',()=>{
  const {wake,tick,mics,states,sent}=rig()
  wake.monitor('الرباط هي عاصمة المغرب')
  assert.ok(mics[0].interrupting)
  mics[0].onText('الرباط هي عاصمة المغرب',200)
  assert.deepEqual(sent,[])
  tick(300)
  mics[1].onText('كم عدد السكان',455)
  assert.ok(states.includes('Interrupted'))
  assert.deepEqual(sent,[['كم عدد السكان',455]])
  wake.disable()
})
