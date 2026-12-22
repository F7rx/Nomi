import test from 'node:test'
import assert from 'node:assert/strict'
import {localVoices,localRecognizer,voiceControls} from '../public/local-voice.js'

test('remote and mismatched voices excluded',()=>{
  const synth={getVoices:()=>[{lang:'en-US',localService:false},{lang:'en-GB',localService:true},{lang:'fr-FR',localService:true},{lang:'en-US',localService:true}]}
  assert.deepEqual(localVoices(synth,'en-US').map(v=>v.lang),['en-US','en-GB'])
  assert.deepEqual(localVoices(synth,'ar-MA'),[])
})
test('recognition requires on-device support and an installed language',async()=>{
  for(const state of ['downloadable','downloading','unavailable']){
    class Engine{
      processLocally=false
      static async available(){return state}
    }
    assert.equal(await localRecognizer(Engine,'fr-FR'),null)
  }
  assert.equal(await localRecognizer(class {},'en-US'),null)
})
test('capture starts only after click, writes draft, ignores late results and stops playback',async()=>{
  let started=0,instance,spoken,stopped
  class Engine{
    processLocally=false
    static async available(opts){
      assert.deepEqual(opts,{langs:['fr-FR'],processLocally:true})
      return 'available'
    }
    start(){started++;instance=this;assert.equal(this.processLocally,true)}
    abort(){this.aborted=true}
  }
  const ui={'#mic':{},'#play':{},'#language':{value:'fr-FR'},'#audio':{},pre:{textContent:'Bonjour'}}
  const field={value:'',maxLength:3000}
  const doc={querySelector:k=>ui[k],addEventListener(){}}
  const win={SpeechRecognition:Engine,SpeechSynthesisUtterance:class{constructor(text){this.text=text}},
    speechSynthesis:{addEventListener(){},getVoices:()=>[{lang:'fr-FR',localService:true}],speak:u=>spoken=u,cancel:()=>stopped=true},addEventListener(){}}
  const controls=voiceControls(win,doc,field)
  assert.equal(started,0)
  await ui['#mic'].onclick()
  assert.equal(started,1)
  instance.onresult({results:[[{transcript:'Bonjour'}]]})
  assert.equal(field.value,'Bonjour')
  await ui['#mic'].onclick()
  await ui['#mic'].onclick()
  assert.equal(instance.aborted,true)
  instance.onresult({results:[[{transcript:'discard'}]]})
  assert.equal(field.value,'Bonjour')
  ui['#play'].onclick()
  assert.equal(spoken.voice.localService,true)
  controls.setBusy(true)
  assert.equal(stopped,true)
})
