import test from 'node:test'
import assert from 'node:assert/strict'
import {spokenTens} from '../src/speech/numbers.mjs'
import {replyLocale,voiceCommand} from '../web/js/voice/language.js'
import {voiceChoices} from '../web/js/voice/voices.js'
import {speechInput} from '../web/js/voice/transcribe.js'
import {watchReply,distinctSpeech,pauseRequest} from '../web/js/voice/interrupt.js'
import {memoryRequest} from '../web/js/chat/memory.js'
import {installedVoices,renderVoice} from '../src/speech/piper.mjs'

test('Voice locale is bounded, respects explicit preference and distinguishes Darija',()=>{
  assert.equal(replyLocale('What is a cat?'),'')
  assert.equal(replyLocale('Bonjour, comment ça va ?'),'fr-FR')
  assert.equal(replyLocale('ما هي عاصمة المغرب؟'),'ar')
  assert.equal(replyLocale('شنو هي عاصمة المغرب؟'),'ar-MA')
  assert.equal(replyLocale('ch7al kayn?'),'ar-MA')
  assert.equal(replyLocale('Comment ça va ?','en-US'),'en-US')
  assert.equal(replyLocale('Hello','constructor'),'')
  assert.ok(pauseRequest('حبس!'))
  assert.ok(pauseRequest('Arrête.'))
  assert.ok(distinctSpeech('Why now?','Here is some text.',false))
  assert.ok(distinctSpeech('Stop','Try a stop sign',true))
  assert.equal(voiceCommand('صافي'),'standby')
  assert.equal(voiceCommand('Répète !'),'repeat')
})

test('Whisper selection never silently uses an English-only recognizer for Arabic',()=>{
  assert.equal(speechInput(['base.en'],'base.en','ar-MA').model,undefined)
  assert.deepEqual(speechInput(['base','small'],'base.en','ar-MA'),{model:'small',language:'arabic'})
  assert.deepEqual(speechInput(['base'],'base.en','fr-FR'),{model:'base',language:'french'})
  assert.deepEqual(speechInput(['base.en'],'base.en',''),{model:'base.en',language:''})
})
test('Local voice packs only appear when installed and accept fixed IDs',async()=>{
  const config={voices:['en_lessac','fr_siwis','ar_kareem'],kokoro:true}
  assert.equal(voiceChoices(config,'fr-FR',[])[0].id,'fr_siwis')
  assert.equal(voiceChoices(config,'ar-MA',[])[0].id,'ar_kareem')
  assert.equal(voiceChoices(config,'en-US',[])[0].id,'en_lessac')
  assert.deepEqual(voiceChoices({},'ar',[]),[])
  assert.ok(installedVoices().every(v=>config.voices.includes(v)))
  await assert.rejects(renderVoice('Hello','../anything',1),/Unknown voice/)
})
function microphone(){
  const calls=[],levels=[],sent=[]
  let allowed=true,finished=0
  const mic=watchReply({
    allowed:()=>allowed,
    record:opts=>{const capture={...opts,abort(){this.closed=true}};calls.push(capture);return capture},
    hold:value=>levels.push(value),interrupt:q=>sent.push(q),finished:()=>finished++,fail:assert.fail
  })
  mic.add('The capital of Morocco is Rabat.')
  return {calls,mic,levels,sent,block:()=>{allowed=false},get finished(){return finished}}
}
test('Speech pauses the reply, an echo lets it go on, then handles one interruption',()=>{
  const {calls,mic,levels,sent}=microphone()
  calls[0].onSpeech()
  assert.equal(levels.at(-1),true)
  calls[0].onText('The capital of Morocco')
  assert.equal(levels.at(-1),false)
  assert.equal(calls.length,2)
  mic.add('This is the second sentence.')
  calls[1].onSpeech()
  assert.equal(mic.finish(),true)
  calls[1].onText('What about France?')
  calls[1].onText('late results')
  assert.deepEqual(sent,['What about France?'])
  assert.equal(calls[1].closed,true)
})
test('Cancellation, stale recognition, silence and draft protection release the microphone',()=>{
  for(const reason of ['cancel','draft','idle','echo']){
    const r=microphone()
    const c=r.calls[0]
    if(reason!=='idle')c.onSpeech()
    if(reason==='cancel')r.mic.cancel()
    if(reason==='draft')r.block()
    if(reason==='idle')assert.equal(r.mic.finish(),false)
    if(reason==='echo'){r.mic.finish();c.onText('Morocco is Rabat.');assert.equal(r.finished,1)}
    c.onText('ignored new question')
    assert.equal(c.closed,true)
    assert.equal(r.levels.at(-1),false)
    assert.deepEqual(r.sent,[])
  }
})
test('Personal preferences require a specific request',()=>{
  for(const text of ['remember that I prefer examples','/remember I prefer examples','retiens que I prefer examples','عقل بلي I prefer examples'])
    assert.deepEqual(memoryRequest(text),{text:'I prefer examples'})
  assert.ok(memoryRequest('What do you remember about me?').show)
  assert.equal(memoryRequest('Do you remember my name?'),null)
  assert.equal(memoryRequest('I like blue.'),null)
})

test('a misheard echo of the reply never interrupts it, while real questions do',()=>{
  const reply='According to our Collection guide, you need to bring your student card and order number to pick up your print job at counter two in the library. No payment was taken.'
  for(const echo of ['election','to bring your students.','number to pay.','You need to bring your students cards.','The library.','According to our guy.','No payment taken.','no payments were taken','Collections guide, you need to','A bit counter.'])
    assert.equal(distinctSpeech(echo,reply,true),false,echo)
  for(const real of ['Repeat that','Order 1043','Where is counter two again?','Can you make it 60?','Wait, what time do you open on Saturday?','Stop.','What about order 1043?','Can you make that 60?','And in color?','No, I meant sixty pages','Actually make it colour','How much for twenty pages?'])
    assert.equal(distinctSpeech(real,reply,true),true,real)
})

test('a spoken forty written as 4T is priced as 40, and ordinary text is left alone',()=>{
  assert.equal(spokenTens('How much for 4T black and white pages?'),'How much for 40 black and white pages?')
  assert.equal(spokenTens('6TY color pages'),'60 color pages')
  for(const same of ['order 1042','4 t-shirts','a 4TB disk','40 pages','the T4 card'])assert.equal(spokenTens(same),same)
})

test('after a confirmed echo, only a louder voice freezes the reply at once',()=>{
  const {calls,levels,sent}=microphone()
  calls[0].onSpeech()
  assert.equal(levels.at(-1),true,'the first voice freezes playback')
  calls[0].onText('capital of Morocco is',0,{loudness:.04})
  assert.equal(levels.at(-1),false,'an echo lets it continue')
  calls[1].onSpeech()
  assert.equal(levels.at(-1),true,'one echo proves nothing yet')
  calls[1].onText('Morocco is Rabat',0,{loudness:.04})
  const before=levels.length
  calls[2].onSpeech()
  calls[2].onLevel(.04)
  assert.equal(levels.length,before,'the same echo is ignored')
  calls[2].onLevel(.09)
  assert.equal(levels.at(-1),true)
  calls[2].onText('What about France?',0,{loudness:.03})
  assert.deepEqual(sent,['What about France?'])
  const next=microphone()
  next.calls[0].onSpeech()
  assert.equal(next.levels.at(-1),true,'a quiet real question resets what was learned')
})
