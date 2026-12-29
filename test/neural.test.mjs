import test from 'node:test'
import assert from 'node:assert/strict'
import {neuralSynth,voiceChoices,splitVoice} from '../web/js/voice/voices.js'
import {speechStream} from '../web/js/voice/speech-stream.js'
import {setImmediate as next} from 'node:timers/promises'
import {voiceResponse} from '../src/speech/voices.mjs'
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
test('a paused reply is silent and continues from the same place',async()=>{
  const set=[],param=name=>({cancelScheduledValues(){},setTargetAtTime:v=>set.push([name,v]),setValueAtTime:v=>set.push([name,v])})
  const sources=[]
  const ctx={state:'running',currentTime:0,decodeAudioData:async b=>b,createGain:()=>({gain:param('gain'),connect(){},disconnect(){}}),
    createBufferSource(){return {playbackRate:param('rate'),start(){sources.push(this)},connect(){},disconnect(){},stop(){this.onended()}}}}
  const synth=neuralSynth('af_heart',1,.8,ctx,async()=>new Response(new Uint8Array(80)))
  const speech=synth.speak({text:'One.',onstart(){},onend(){},onerror:()=>assert.fail()})
  await next()
  synth.hold(true)
  assert.deepEqual(set,[['gain',0],['rate',0]])
  synth.hold(false)
  assert.deepEqual(set.slice(2),[['gain',.8],['rate',1]])
  assert.equal(sources.length,1,'the clip is never started again')
  sources[0].onended()
  await speech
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
