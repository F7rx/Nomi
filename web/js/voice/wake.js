// The wake word: "Hey Jarvis" has a trained model, any other phrase is read by Whisper.
// Either way the sound stays on this computer and is dropped at once.
import {$,box,button,dialog,el,modal,notice,render} from '../shared/dom.js'
import {app,saved} from '../shared/state.js'
import {microphoneNode} from './microphone.js'
import {greet,prepareGreeting} from './greeting.js'
import {phraseProblem} from './phrase.js'
import {phraseModel} from './wake-phrase.js'
import {startCall} from './call.js'
import {hasDraft,input,update} from '../chat/composer.js'
import {send} from '../chat/send.js'

export const wakeWords=[
  ['jarvis','Hey Jarvis','A model trained for exactly this phrase. The most reliable choice.'],
  ['nomi','Hey Nomi','Read by Whisper after each short remark. Uses a little more power.'],
  ['own','Your own phrase','Two to four words, for example “Hey Luna” or “Okay computer”.']
]
export const chosenWord=()=>{const id=saved.get('wakeWord',app.config.wakeWord?'jarvis':'nomi');return wakeWords.some(([w])=>w===id)?id:'jarvis'}
export const ownPhrase=()=>saved.get('wakePhrase','Hey Luna')
export const wakePhrase=()=>({jarvis:'Hey Jarvis',nomi:'Hey Nomi',own:ownPhrase()})[chosenWord()]
export const wordReady=id=>id==='jarvis'?!!app.config.wakeWord:!!app.config.voiceActivity&&!!phraseModel(app.config.speechModels)

const control=$('#wake')
let ears=null,starting=0
export const wakeState=()=>app.awake?'awake':ears?'asleep':starting?'starting':'off'
export function showWake(problem=''){
  const state=wakeState()
  control.dataset.state=state
  control.setAttribute('aria-pressed',String(state!=='off'))
  control.querySelector('strong').textContent='“'+wakePhrase()+'”'
  control.querySelector('small').textContent=problem||{starting:'Starting…',off:'Wake word off',awake:'Awake, just talk',asleep:'Asleep, call me'}[state]
  control.title=ears?'Stop listening for “'+wakePhrase()+'”':'Listen for “'+wakePhrase()+'” on this computer'
  document.dispatchEvent(new Event('nomi:wake'))
}
const resting=()=>app.call||!!app.busy||!!app.listening||!!app.speaking||!!app.followUp||!!app.greeting||document.hidden||dialog.open

async function called(question=''){
  if(app.warming||app.offline||app.needsModel||hasDraft()||Date.now()-app.lastPlayback<1200)return
  if(app.engine.mode!=='local'&&!app.consent)return notice('Allow cloud answers for this tab first, then call me again.')
  // "Hey Nomi, how much is a latte?" needs no answer in between.
  if(question.split(/\s+/).filter(Boolean).length>1){
    app.call=saved.on('continuous');app.awake=true
    showWake()
    input.value=question
    update()
    send({auto:true})
    return
  }
  app.greeting=true
  update()
  await greet().catch(()=>{})
  app.greeting=false
  if(document.hidden||dialog.open||hasDraft()||app.busy)return update()
  startCall({awake:true})
}
export function stopWake(){
  starting=0
  ears?.close()
  ears=null
  showWake()
}
export async function startWake(){
  if(ears||starting)return
  const word=chosenWord()
  if(!wordReady(word))return notice('This wake word needs a file that is not installed yet. Close Nomi and open Start Nomi.cmd again.')
  const token=starting=performance.now()
  showWake()
  prepareGreeting()
  const options={microphone:microphoneNode,paused:resting,onWake:rest=>called(typeof rest==='string'?rest.replace(/^\p{Ll}/u,c=>c.toUpperCase()):''),onLost(){ears=null;showWake('The microphone was disconnected')}}
  try{
    const next=word==='jarvis'?await (await import('./wake-jarvis.js')).wakeListener(options)
      :await (await import('./wake-phrase.js')).phraseListener({...options,phrase:wakePhrase(),models:app.config.speechModels})
    if(starting!==token)return next.close()
    ears=next
    starting=0
    showWake()
  }catch(error){
    if(starting!==token)return
    starting=0
    showWake(error.name==='NotAllowedError'?'Microphone not allowed':'Could not start')
    if(error.name!=='NotAllowedError')notice(error.message)
  }
}
/** Change the word. A running listener restarts with the new one. */
export function useWord(id,phrase){
  if(phrase!==undefined){
    const problem=phraseProblem(phrase)
    if(problem)return problem
    saved.set('wakePhrase',phrase.trim())
  }
  saved.set('wakeWord',id)
  const on=!!ears
  stopWake()
  if(on)startWake()
  return ''
}
export function toggleWake(){
  if(ears||starting)return stopWake()
  if(saved.on('wakeExplained',false))return startWake()
  modal('Listen for “'+wakePhrase()+'”?')
  el('p','While this is on, the microphone stays open in this tab. The sound is checked on this computer and dropped at once. Nothing is recorded.',dialog)
  el('p','Say “'+wakePhrase()+'”, wait for the answer, then talk. You can choose another phrase under Settings, Voice.',dialog)
  const row=box(dialog,'actions')
  button(row,'Not now',()=>dialog.close())
  button(row,'Turn on',()=>{saved.turn('wakeExplained',true);dialog.close();startWake()},'mic').className='primary'
  render(dialog)
}
export function startWakeWord(){
  control.hidden=!wakeWords.some(([id])=>wordReady(id))||!navigator.mediaDevices?.getUserMedia
  control.onclick=toggleWake
  document.addEventListener('nomi:call',()=>showWake())
  addEventListener('pagehide',()=>ears?.close())
  showWake()
}
