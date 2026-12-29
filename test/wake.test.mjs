import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {afterPhrase,phraseProblem} from '../web/js/voice/phrase.js'
import {greetings,pickRecording} from '../web/js/voice/greeting.js'
import {distinctSpeech,pauseRequest} from '../web/js/voice/interrupt.js'

test('“Hey Nomi” is recognized in the ways Whisper writes it',()=>{
  for(const text of ['Hey Nomi','Hey, Naomi.','Hey know me','Hey, no me!','Hey Nomie','Hi Nomi.','Okay Nomi'])assert.equal(afterPhrase(text,'Hey Nomi'),'',text)
})
test('a question in the same breath is kept',()=>{
  assert.equal(afterPhrase('Hey Nomi, what time do you open?','Hey Nomi'),'what time do you open?')
  assert.equal(afterPhrase('Hey Naomi how much is a latte','Hey Nomi'),'how much is a latte')
})
test('ordinary sentences do not wake Nomi',()=>{
  for(const text of ['Nomi is a good name.','Hey, not me.','Hey there','Hey mommy','I told Nomi about it','Hello everyone','no','',' ','Hey now'])assert.equal(afterPhrase(text,'Hey Nomi'),null,text)
})
test('people can choose their own phrase, and weak ones are explained',()=>{
  assert.equal(afterPhrase('Hey Luna, tell me a joke','Hey Luna'),'tell me a joke')
  assert.equal(afterPhrase('Okay computer.','Okay computer'),'')
  assert.equal(afterPhrase('Hey Nomi','Hey Luna'),null)
  for(const fine of ['Hey Luna','Okay computer','Hello Jupiter'])assert.equal(phraseProblem(fine),'',fine)
  for(const weak of ['Luna','Hey Bo','one two three four five','يا نومي'])assert.ok(phraseProblem(weak),weak)
})
test('every “Mhm” is a recording that ships with Nomi, and “mix” never repeats itself',()=>{
  const recordings=greetings.map(([id])=>id).filter(id=>!['mix','chime','none'].includes(id))
  assert.equal(recordings.length,4)
  for(const id of recordings){
    const file=new URL('../web/sounds/mhm-'+id+'.wav',import.meta.url)
    assert.ok(existsSync(file),id)
    const wav=readFileSync(file),seconds=(wav.length-44)/wav.readUInt32LE(28)
    assert.ok(seconds>.15&&seconds<1.2,id+' lasts '+seconds.toFixed(2)+' s')
  }
  for(const random of [0,.4,.99])assert.notEqual(pickRecording('mix','warm',()=>random),'warm')
  assert.equal(pickRecording('calm','calm'),'calm')
})
test('Nomi does not interrupt itself, but a new question can cut in',()=>{
  const reply='You can collect the printout at counter two.'
  for(const s of ['You can collect','the printout at counter two','counter two','mhm'])assert.equal(distinctSpeech(s,reply,true),false)
  for(const s of ['Stop!','Wait, tell me more','How much is that?','Hey Nomi'])assert.ok(distinctSpeech(s,reply,false))
  assert.ok(distinctSpeech('Why?',reply,true))
  assert.ok(pauseRequest('Stop speaking, please.'))
  assert.equal(pauseRequest('Stop the timer'),false)
})
