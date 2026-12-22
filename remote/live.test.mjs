import test from 'node:test'
import assert from 'node:assert/strict'
import {voiceCommand,speechText,metrics,context} from '../public/live.js'
import {practiceWake} from '../public/wake.js'

test('practice only reports the match and ignores late results',()=>{
  let rec
  const updates=[]
  class R{
    start(){rec=this;assert.equal(this.processLocally,true);this.onstart()}
    abort(){this.aborted=true;this.onend()}
    say(t){this.onresult({resultIndex:0,results:[{isFinal:true,0:{transcript:t}}]})}
  }
  const cancel=practiceWake(R,'en-US',(...args)=>updates.push(args))
  rec.say('private sentence')
  rec.say('hey nomi, private question')
  assert.ok(rec.aborted)
  assert.match(updates.at(-1)[0],/detected/)
  assert.equal(updates.at(-1)[1],true)
  rec.say('hey nomi')
  cancel()
  assert.equal(updates.length,3)
  assert.doesNotMatch(JSON.stringify(updates),/private/)
})
test('voice commands only match a complete command',()=>{
  assert.equal(voiceCommand('Repeat that!'),'repeat')
  assert.equal(voiceCommand('stop listening'),'off')
  assert.equal(voiceCommand('How do I stop listening?'),null)
  assert.equal(voiceCommand('never mind'),'cancel')
  assert.equal(voiceCommand('mute replies'),'mute')
  assert.equal(voiceCommand('unmute replies'),'unmute')
})
test('speech removes fenced code and link URLs',()=>{
  assert.equal(speechText('**Answer** [here](https://example.org)\n```js\nalert(1)\n```'),'Answer here See the code on screen.')
})
test('model context excludes interrupted exchanges and preserves latest question',()=>{
  const good=[{role:'user',content:'1'},{role:'assistant',content:'2'}]
  const prompt={role:'user',content:'3'}
  assert.deepEqual(context([...good,{role:'user',content:'a'},{role:'assistant',content:'b',incomplete:true},prompt]),[...good,prompt])
  assert.equal(context([...Array(12).fill(good).flat(),prompt]).length,13)
})
test('presentation metrics omit unavailable generation rates',()=>{
  assert.equal(metrics({first:1200}),'First text 1.20 s')
  assert.match(metrics({total:1350,speed:'10.2'}),/10.2 tokens\/s/)
})

import {speechStream,sentenceEnd} from '../public/live.js'
function output(){
  const played=[],events=[]
  const stream=speechStream({
    synth:{speak:item=>played.push(item),cancel:()=>events.push('cancel')},
    make:text=>({text}),onStart:()=>events.push('start'),
    onIdle:()=>events.push('idle'),onError:()=>events.push('error')
  })
  return {stream,played,events}
}
test('speech starts before generation finishes and drains sequentially',()=>{
  const {stream,played,events}=output()
  stream.push('First sen')
  stream.push('tence.')
  assert.equal(played.length,0)
  stream.push(' Next sentence. Final')
  assert.deepEqual(played.map(x=>x.text),['First sentence.'])
  played[0].onstart()
  played[0].onend()
  assert.equal(played[1].text,'Next sentence.')
  played[0].onend()
  stream.push(' part')
  stream.finish()
  assert.equal(played.length,2)
  played[1].onend()
  assert.equal(played[2].text,'Final part')
  played[2].onend()
  assert.deepEqual(events,['start','idle'])
})
test('generation gaps do not rearm the microphone',()=>{
  const {stream,played,events}=output()
  stream.push('One sentence. ')
  played[0].onend()
  assert.deepEqual(events,[])
  stream.finish()
  stream.finish()
  assert.deepEqual(events,['idle'])
})
test('muting discards queued audio and late callbacks',()=>{
  const {stream,played,events}=output()
  stream.push('Read this. Do not play this. ')
  stream.cancel()
  stream.push('Another sentence. ')
  stream.finish()
  played[0].onend()
  played[0].onerror()
  assert.equal(played.length,1)
  assert.deepEqual(events,['cancel'])
})
test('speech errors stop playback without consuming later text',()=>{
  const {stream,played,events}=output()
  stream.push('First. Second. ')
  played[0].onerror()
  stream.finish()
  assert.deepEqual(events,['cancel','error'])
  assert.equal(played.length,1)
})
test('speech waits for code, links and decimals and handles multilingual punctuation',()=>{
  assert.equal(sentenceEnd('Dr. Smith recommends 1.25'),0)
  assert.equal(sentenceEnd('Read [this. example](https://test.test)'),0)
  assert.equal(sentenceEnd('```js\ncode. more'),0)
  assert.equal(sentenceEnd('مرحبا؟ نعم'),6)
  const {stream,played}=output()
  stream.push('Voici le résultat. ')
  stream.push('```js\ncode. more. ')
  stream.push('```\nDone.')
  stream.finish()
  played[0].onend()
  assert.equal(played[1].text,'See the code on screen. Done.')
  assert.match(metrics({audio:1560}),/First audio 1.56 s/)
})
