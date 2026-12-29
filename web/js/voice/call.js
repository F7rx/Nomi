// Speaking and listening. Dictation fills the message box. A voice chat works like a phone
// call: Nomi listens, answers aloud and listens again until somebody ends it, and a new
// question can cut into the answer.
import {$,box,button,dialog,el,modal,notice,render,toggle} from '../shared/dom.js'
import {app,present,providerName,saved} from '../shared/state.js'
import {replyLocale,voiceCommand} from './language.js'
import {speechStream} from './speech-stream.js'
import {audioContext,enableAudio,localVoices,neuralSynth,voiceChoices} from './voices.js'
import {record,freeMicrophone} from './microphone.js'
import {speechInput} from './transcribe.js'
import {watchReply,pauseRequest} from './interrupt.js'
import {listener,review} from './review.js'
import {hasDraft,update,input} from '../chat/composer.js'
import {send} from '../chat/send.js'
import {readableTurn} from '../chat/chats.js'

app.call=false;app.quietTurns=0;app.listening=null;app.speaking=null;app.followUp=null
let replyMic=null,attempt=0,allowed=false
app.lastPlayback=0
/** True while the call was started by a wake word. Then one silent turn is enough to end it. */
app.awake=false

// ---- Settings ----------------------------------------------------------------------
export const speechLanguage=()=>present?'en-US':saved.get('language')
export const playbackLanguage=()=>speechLanguage()||(app.config.kokoro?'en-US':navigator.language)
export const availableVoices=locale=>voiceChoices(app.config,locale,localVoices(globalThis.speechSynthesis,locale))
export const voiceFor=locale=>{const voices=availableVoices(locale);return voices.find(v=>v.name===saved.get('voice'))||voices[0]}
/** When answers are read aloud: 'voice' (only spoken questions), 'on' (always) or 'off'. */
export const readAloudChoice=()=>saved.get('readAloud',present?'on':'voice')
export const readsAloud=spoken=>readAloudChoice()==='on'||!!spoken&&readAloudChoice()==='voice'
export function setReadAloud(value){
  saved.set('readAloud',value)
  if(value==='off'&&app.speaking){silence();if(!app.busy)listenAgain()}
  update()
}
const canInterrupt=()=>saved.on('interrupt')&&allowed&&readsAloud(true)&&!document.hidden&&!dialog.open&&!hasDraft()&&!app.listening&&(app.engine.mode==='local'||app.consent)

// ---- The call ----------------------------------------------------------------------
export function endCall(message){
  if(!app.call)return
  app.call=app.awake=false
  app.quietTurns=0
  freeMicrophone()
  document.dispatchEvent(new Event('nomi:call'))
  if(message)notice(message)
}
/** Open the microphone for the next turn of a call. */
export function listenAgain(delay=120){
  if(!app.call)return
  clearTimeout(app.followUp)
  app.followUp=setTimeout(()=>{
    app.followUp=null
    if(!document.hidden&&!dialog.open&&!hasDraft()&&!app.busy)listen(true)
    else endCall()
    update()
  },delay)
  update()
}
export function startCall({awake=false}={}){
  allowed||=awake
  app.call=saved.on('continuous')||awake
  app.awake=awake
  app.quietTurns=0
  document.dispatchEvent(new Event('nomi:call'))
  listen(true)
}
/** Phrases that control the call instead of asking something. Returns true when handled. */
function controls(text){
  const command=voiceCommand(text)
  if(command==='off'||command==='standby'){endCall(app.awake?'Asleep again. Call me when you need me.':'Voice chat ended.');update();return true}
  if(pauseRequest(text)||command==='cancel'){listenAgain();return true}
  if(command==='mute'||command==='unmute'){setReadAloud(command==='unmute'?'voice':'off');listenAgain();return true}
  if(command==='repeat'){
    const before=readableTurn()
    if(before)speak(before.content,{auto:true});else listenAgain()
    return true
  }
  return false
}
/** Stop whatever is running: the answer, the voice and the microphone. */
export function stop({refresh=true,keepCall=false}={}){
  if(!keepCall)endCall()
  attempt++
  clearTimeout(app.followUp)
  app.followUp=null
  app.busy?.abort()
  if(app.listening){const old=app.listening;app.listening=null;old.abort()}
  silence()
  if(refresh)update()
}

// ---- Playback ----------------------------------------------------------------------
function releaseMicrophone(){
  const old=replyMic
  replyMic=null
  app.interruptible=false
  old?.cancel()
  if(old&&app.speaking?.waitingForTranscript){app.speaking=null;app.lastPlayback=Date.now()}
}
export function silence(){
  releaseMicrophone()
  caption()
  const old=app.speaking
  app.speaking=null
  old?.cancel()
}
function caption(sentence=''){
  const strip=$('#caption')
  strip.hidden=!sentence||!saved.on('captions',present)
  strip.textContent=strip.hidden?'':sentence
}
/** Called by update(): drop the interruption microphone when it is no longer allowed. */
export function checkMicrophone(){if(replyMic&&!canInterrupt())releaseMicrophone()}
/** A stream that speaks sentences while the answer is still being written. */
export function playback(locale,{auto=false,onFirst=()=>{}}={}){
  enableAudio()
  const voice=voiceFor(locale)
  if(!voice){notice('There is no voice for this language yet. Add one under Models, Voice.');return null}
  const rate=Number(saved.get('rate','1')),volume=Number(saved.get('volume','1'))
  const synth=voice.id?neuralSynth(voice.id,rate,volume,audioContext()):globalThis.speechSynthesis
  const source=speechInput(app.config.speechModels,listener(),speechLanguage())
  const mine=()=>app.speaking===stream
  function idle(){
    if(!mine())return
    releaseMicrophone()
    app.speaking=null
    app.lastPlayback=Date.now()
    caption()
    if(auto)listenAgain()
    update()
  }
  async function cutIn(text,ms){
    if(!mine()||!canInterrupt())return
    const running=app.busy
    stop({keepCall:true})
    const token=attempt
    if(running)await running.finished
    if(token!==attempt||app.busy)return
    if(!canInterrupt()){endCall();return update()}
    app.quietTurns=0
    if(controls(text))return
    input.value=text
    update()
    send({auto:true,heard:ms})
    if(!app.busy){endCall();update()}
  }
  const stream=speechStream({
    synth,early:!voice.id?false:/^[ab][fm]_/.test(voice.id)?'always':true,
    make(text){
      if(voice.id)return {text}
      return Object.assign(new SpeechSynthesisUtterance(text),{lang:locale,voice,rate,volume})
    },
    onStart(sentence,event){
      if(!mine())return
      stream.started=true
      if(auto&&source.model&&canInterrupt()){
        replyMic??=watchReply({
          allowed:()=>mine()&&canInterrupt(),
          record:options=>record({...source,...options,interrupting:true,hold:app.call,onPhase(){}}),
          hold(on){
            if(synth.hold)synth.hold(on);else on?synth.pause():synth.resume()
            if(!mine()||!!stream.held===on)return
            stream.held=on
            update()
          },
          interrupt:cutIn,finished:idle,
          fail(message){saved.turn('interrupt',false);releaseMicrophone();notice(message);update()}
        })
        replyMic.add(sentence)
        app.interruptible=true
      }
      caption(sentence)
      onFirst(event)
      update()
    },
    onIdle(){
      if(!mine())return
      if(replyMic?.finish()){stream.waitingForTranscript=true;caption();return update()}
      idle()
    },
    onError(){
      if(!mine())return
      idle()
      notice('The voice stopped working. The answer is still on the screen.')
    }
  })
  stream.neural=!!voice.id
  return app.speaking=stream
}
export function speak(text,{auto=false,locale=''}={}){
  if(app.busy)return notice('Wait for this answer or stop it first.')
  stop({refresh:false,keepCall:auto})
  const stream=playback(locale||replyLocale(text,speechLanguage())||playbackLanguage(),{auto})
  stream?.push(text)
  stream?.finish()
  update()
}
/** Skip the rest of the spoken answer. A call goes on listening. */
export function skipAnswer(){
  silence()
  if(app.call&&!app.busy)listenAgain()
  update()
}

// ---- Listening ---------------------------------------------------------------------
function askFirst(auto,source,go){
  modal(auto?'Start a voice chat?':'Use the microphone?')
  el('p',source.provider?'Your recordings are sent to '+providerName(source.provider)+'.':'Your voice is turned into text on this computer. Nothing is uploaded.',dialog)
  el('p',auto?'Just talk, like on a call. Nomi answers aloud and then listens again. End it with the red button, Escape or by saying “that’s all”.':'Speak and then pause. The text goes into the message box, where you can check it before sending.',dialog)
  if(auto)toggle(dialog,'Let me interrupt',saved.on('interrupt'),on=>saved.turn('interrupt',on),'Keeps the microphone on while Nomi speaks. Headphones work best.')
  const row=box(dialog,'actions')
  button(row,'Not now',()=>dialog.close())
  button(row,auto?'Start talking':'Use the microphone',()=>{allowed=true;dialog.close();go()},'mic').className='primary'
  render(dialog)
}
export async function listen(auto=false,file=null){
  if(app.busy)return notice('Wait for the answer or stop it first.')
  const inCall=app.call,awake=app.awake
  stop({keepCall:auto})
  const cloud=app.config.providers.some(p=>p.id===app.cloudEar)?{provider:app.cloudEar}:{}
  const source={...speechInput(app.config.speechModels,listener(),speechLanguage()),...cloud}
  if(!source.model&&!source.provider){endCall();return notice('Install a listener under Models, Voice first.')}
  if(!file&&!navigator.mediaDevices?.getUserMedia){endCall();return notice('This browser gives no access to a microphone here.')}
  if(!allowed&&!file){
    endCall()
    update()
    return askFirst(auto,source,()=>{app.call=inCall;app.awake=awake;listen(auto)})
  }
  const mine=attempt
  const turn=record({
    ...source,file,hold:app.call,onPhase:update,
    onText(text,ms,details){
      if(app.listening!==turn||attempt!==mine)return
      app.listening=null
      app.quietTurns=0
      if(auto&&controls(text))return
      review(text,details,{auto})
      update()
      if(!auto)return input.focus()
      send({auto:true,heard:ms})
      if(!app.busy){endCall();update()}
    },
    onError(message){
      if(app.listening!==turn)return
      app.listening=null
      // Silence does not end a call at once. After about a minute the microphone closes.
      const patience=app.awake?1:8,slept=app.awake
      if(app.call&&/^(?:No clear speech|The recording is too short)/.test(message)&&++app.quietTurns<patience)return listenAgain(0)
      const silent=app.quietTurns>=patience
      endCall()
      update()
      notice(silent?slept?'Asleep again. Call me when you need me.':'The voice chat ended after a minute of silence.':message)
    }
  })
  app.listening=turn
  update()
}
document.addEventListener('nomi:dialog',()=>{
  releaseMicrophone()
  if(app.followUp||app.call)stop()
})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&(app.listening||app.call))stop()
  if(document.hidden&&app.speaking){silence();update()}
})
