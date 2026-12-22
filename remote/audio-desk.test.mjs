import test from 'node:test'
import assert from 'node:assert/strict'
import {voiceActivity,validateRecording,speechPcm,transcribe,audioDesk} from '../public/audio-desk.js'
import {neuralSynth} from '../public/neural.js'
import {speechStream} from '../public/live.js'

const tone=(length,level=.1)=>Float32Array.from({length},(_,i)=>level*Math.sin(i*.15))
test('voice activity ignores isolated sounds and ends after a sustained pause',()=>{
  for(const hz of [16000,44100,48000]){
    const vad=voiceActivity(hz)
    vad.push(tone(.02*hz))
    vad.push(new Float32Array(hz))
    assert.equal(vad.done,false)
    const phrase=tone(hz)
    for(let i=0;i<hz;i+=1024)vad.push(phrase.subarray(i,i+1024))
    vad.push(new Float32Array(.88*hz))
    assert.equal(vad.detected,true)
    assert.equal(vad.done,false)
    vad.push(new Float32Array(.02*hz))
    assert.equal(vad.done,true)
    assert.equal(vad.silenceMs,900)
  }
  const silent=voiceActivity(16000)
  silent.push(new Float32Array(7*16000))
  assert.equal(silent.done,true)
  assert.equal(silent.detected,false)
})

test('uploads and speech reject invalid, silent and oversized clips, then trim silence',()=>{
  assert.throws(()=>validateRecording({name:'invoice.pdf',type:'application/pdf',size:99}),/audio recording/)
  assert.throws(()=>validateRecording({size:9*1024*1024}),/8 MB/)
  assert.throws(()=>speechPcm(new Float32Array(480001)),/30 seconds/)
  assert.throws(()=>speechPcm(new Float32Array(16000)),/No clear speech/)
  const raw=new Float32Array(48000)
  raw.set(tone(16000),16000)
  assert.equal(speechPcm(raw).length,24000)
})

test('only mono PCM and the selected model are sent to local Whisper',async()=>{
  const c=new AbortController()
  const samples=tone(16000)
  const reply=await transcribe(samples,'tiny.en',c.signal,async (url,opts)=>{
    assert.equal(url,'/transcribe')
    assert.equal(opts.headers['X-Nomi-Speech'],'tiny.en')
    assert.ok(opts.body instanceof Int16Array)
    assert.equal(opts.body.byteLength,32000)
    return Response.json({text:' Check order 1042. ',ms:74})
  })
  assert.deepEqual(reply,{text:'Check order 1042.',ms:74})
  await assert.rejects(transcribe(samples,'unknown',c.signal),/installed Whisper/)
  await assert.rejects(transcribe(samples,'base.en',c.signal,async()=>{
    c.abort()
    return Response.json({text:'stale',ms:800})
  }),{name:'AbortError'})
})

test('transcript is editable, can restore a prior draft, and stays out of preferences',t=>{
  const node=()=>({children:[],append(child){this.children.push(child)},focus(){}})
  const body=node(),before=[]
  const input={value:'Prior text',before:bar=>before.push(bar),focus(){},addEventListener(){}}
  const storage={}
  for(const [key,value] of [['document',{body,createElement:node}],['localStorage',storage]]){
    const old=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{configurable:true,value})
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key])
  }
  const desk=audioDesk({config:{speechModels:['base.en','tiny.en']},input,update(){}})
  assert.equal(desk.model,'base.en')
  desk.review('What time is pickup?',{ms:84,model:desk.model,source:'file'})
  assert.equal(input.value,'Prior text What time is pickup?')
  assert.equal(before[0].hidden,false)
  before[0].children[1].onclick()
  assert.equal(input.value,'Prior text')
  assert.equal(desk.details,undefined)
  assert.deepEqual(storage,{})
})

test('Kokoro reports decode-ready latency to the first spoken sentence',async()=>{
  const ctx={state:'running',decodeAudioData:async b=>b,createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({connect(){},disconnect(){},start(){queueMicrotask(()=>this.onended())}})}
  const synth=neuralSynth('af_heart',1,1,ctx,async()=>new Response(new Uint8Array(80)))
  const event=await new Promise((resolve,reject)=>{
    const stream=speechStream({synth,make:text=>({text}),onStart:(_,event)=>resolve(event),onIdle(){},onError:reject})
    stream.push('Ready.')
    stream.finish()
  })
  assert.ok(Number.isFinite(event.tts)&&event.tts>=0)
})
