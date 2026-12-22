import test from 'node:test'
import assert from 'node:assert/strict'
import {neuralSynth,voiceChoices,splitVoice} from '../public/neural.js'
import {speechStream} from '../public/live.js'
import {setImmediate as next} from 'node:timers/promises'
import {voiceResponse} from '../voice-engine/route.mjs'
test('Kokoro defaults to Heart for English and leaves other languages alone',()=>{
  assert.equal(voiceChoices({kokoro:true},'en-US',[])[0].id,'af_heart')
  assert.deepEqual(voiceChoices({kokoro:true},'fr-FR',[]),[])
  assert.deepEqual(voiceChoices({},'en-US',[]),[])
})
test('neural audio chunks stay bounded and survive long words',()=>{
  const text='A long paragraph. '.repeat(45)+'Z'.repeat(500)
  const parts=splitVoice(text)
  assert.ok(parts.every(p=>p.length<=240))
  assert.equal(parts.join('').replaceAll(' ',''),text.replaceAll(' ',''))
})
test('voice endpoint rejects invalid model names, oversized text and invalid rates',async()=>{
  for(const data of [{voice:'missing',rate:1,text:'test'},{voice:'af_heart',rate:1,text:'x'.repeat(261)},{voice:'af_heart',rate:0,text:'test'}]){
    assert.equal(await voiceResponse(data,{},(_,code)=>code),400)
  }
})
test('local playback prepares one sentence ahead, cancels all outstanding speech',async()=>{
  const calls=[],sources=[],started=[]
  const ctx={state:'running',decodeAudioData:async b=>b,createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource(){const src={start(){sources.push(this)},connect(){},disconnect(){},stop(){this.onended()}};return src}}
  const synth=neuralSynth('af_heart',1,1,ctx,async(url,o)=>{
    assert.equal(url,'/voice')
    calls.push(JSON.parse(o.body).text)
    return new Response(new Uint8Array(80))
  })
  const s=speechStream({synth,make:text=>({text}),onStart:v=>started.push(v),onIdle:()=>assert.fail(),onError:()=>assert.fail()})
  s.push('One. Two. Three. ')
  await next()
  assert.deepEqual(calls,['One.','Two.'])
  assert.deepEqual(started,['One.'])
  sources[0].onended()
  await next()
  assert.deepEqual(calls,['One.','Two.','Three.'])
  assert.equal(sources.length,2)
  s.cancel()
  await next()
  assert.deepEqual(started,['One.','Two.'])
})
