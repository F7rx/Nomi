import {test} from 'node:test'
import assert from 'node:assert/strict'
import {speechStream,openingPhrase} from '../web/js/voice/speech-stream.js'
import {drawPlayback,followLevel} from '../web/js/voice/waveform.js'

function stream(){
  const items=[]
  return {items,voice:speechStream({
    synth:{speak:item=>items.push(item),cancel(){}},early:true,
    make:text=>({text}),onStart(){},onIdle(){},onError:assert.fail
  })}
}

test('Kokoro can start at a stable clause before the first full sentence',()=>{
  const {items,voice}=stream()
  const phrase='If you print forty pages,'
  voice.push(phrase)
  assert.equal(items.length,0)
  voice.push(' the estimate')
  assert.equal(items[0].text,phrase)
  voice.push(' is twenty dirhams. How about colour?')
  voice.finish()
  items[0].onend()
  items[1].onend()
  assert.deepEqual(items.map(i=>i.text),[phrase,'the estimate is twenty dirhams.','How about colour?'])
})

test('A long streamed definition can begin before the explanatory clause',()=>{
  const intro='A rainbow is an optical phenomenon'
  assert.equal(openingPhrase(intro+' caused by the reflection'),intro.length)
  assert.equal(openingPhrase(intro+' caused by'),0)
})

test('Short intros, numbers, links and unfinished code cannot start a partial voice clip',()=>{
  for(const raw of ['Hello, my friend','Your total for this job is 1,200.00 dirhams',
    'The time at the desk is 12:30 in the afternoon',
    'Here is a [link with a comma, inside](https://example.org)',
    'A useful example follows, '+String.fromCharCode(96)+'something, more',
    'Try the following example, ']){
    assert.equal(openingPhrase(raw),0,raw)
  }
})

test('Verified desk responses preserve the exact sentence for approved audio',()=>{
  const {items,voice}=stream()
  const quote='For 40 black and white A4 sides, the estimate is 20 dirhams.'
  voice.push(quote,true)
  voice.finish()
  assert.deepEqual(items.map(i=>i.text),[quote])
})

test('A cancelled early clause cannot start another sentence',()=>{
  const {items,voice}=stream()
  voice.push('If you print forty pages, the estimate is twenty dirhams. Another answer.')
  voice.cancel()
  items[0].onend()
  voice.finish()
  assert.equal(items.length,1)
})

test('Voice energy responds quickly and decays smoothly at different frame rates',()=>{
  const rise=followLevel(0,1,50)
  assert.ok(rise>.6&&rise<1)
  const fall=followLevel(1,0,50)
  assert.ok(fall>.7&&fall<1)
  let level=0
  for(let i=0;i<5;i++)level=followLevel(level,1,10)
  assert.ok(Math.abs(level-rise)<1e-8)
  assert.equal(followLevel(0,0,100),0)
})

test('The voice ribbon and orbit join seamlessly across the loop point',()=>{
  const coords=[]
  const gradient={addColorStop(){}}
  const pen={createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,
    clearRect(){},save(){},restore(){},fillRect(){},beginPath(){},closePath(){},stroke(){},fill(){},
    lineTo:(x,y)=>coords.push(x,y),
    // A travelling glint wraps back to the center only at zero opacity.
    arc(x,y){coords.push(x*this.globalAlpha,y*this.globalAlpha)}}
  function draw(t){
    coords.length=0
    drawPlayback(pen,{half:330,h:90,r:27,t,energy:.5,light:false})
    return [...coords]
  }
  const start=draw(0)
  assert.ok(start.length>100&&start.every(Number.isFinite))
  assert.deepEqual(draw(8),start)
  assert.ok(draw(7.99999).every((n,i)=>Math.abs(n-start[i])<.01))
  assert.notDeepEqual(draw(1),start)
})

import {neuralSynth} from '../web/js/voice/voices.js'

test('A transient local audio failure retries the same clip exactly once',async()=>{
  let attempts=0,starts=0
  const ctx={state:'running',decodeAudioData:async b=>b,
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({start(){this.onended()},connect(){},disconnect(){}})}
  const synth=neuralSynth('af_heart',1,1,ctx,async(url,options)=>{
    assert.equal(url,'/voice')
    assert.equal(JSON.parse(options.body).text,'A short answer.')
    attempts++
    return attempts===1?new Response('',{status:503}):new Response(new Uint8Array(42))
  })
  let finished=false
  await synth.speak({text:'A short answer.',onstart(){starts++},onend(){finished=true},onerror:assert.fail})
  assert.equal(attempts,2)
  assert.equal(starts,1)
  assert.equal(finished,true)
})

test('Stopping during a failed clip prevents retries and late playback',async()=>{
  let calls=0
  const synth=neuralSynth('af_heart',1,1,{state:'running'},async()=>{
    calls++
    return new Response('',{status:503})
  })
  const done=synth.speak({text:'Cancelled.',onstart:assert.fail,onend:assert.fail,onerror:assert.fail})
  await new Promise(resolve=>setTimeout(resolve,10))
  synth.cancel()
  await done
  assert.equal(calls,1)
})
