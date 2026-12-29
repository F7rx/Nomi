// The strip above the message box after dictation: what was heard, how long it took, undo.
// It also remembers which Whisper model should listen.
import {$,el,iconButton,notice,render} from '../shared/dom.js'
import {app,saved} from '../shared/state.js'
import {listeners,validateRecording} from './transcribe.js'

const cloudNames={openai:'OpenAI',groq:'Groq'}
const input=$('#message')
const installed=()=>(app.config.speechModels??[]).filter(id=>listeners.has(id))
const several=models=>models.some(id=>['base','small','turbo'].includes(id))
/** The chosen listener, 'recommended', or '' when no Whisper model is installed. */
export function listener(){
  const models=installed(),choice=saved.get('listener')
  return models.includes(choice)?choice:several(models)?'recommended':models[0]||''
}
export const chooseListener=id=>saved.set('listener',id)

let details=null,before='',after=''
const bar=$('#review'),summary=el('div','',bar),label=el('strong','',summary),hint=el('small','',summary)
summary.setAttribute('role','status')
const undo=el('button','Undo',bar)
undo.type='button'
undo.title='Restore your draft from before the dictation'
iconButton(bar,'Close',()=>{bar.hidden=true;input.focus()},'x')
render(bar)

export const heardDetails=()=>details
export function resetReview(){
  details=null
  before=after=''
  bar.hidden=true
}
undo.onclick=()=>{
  if(input.value!==after)return
  input.value=before
  resetReview()
  input.dispatchEvent(new Event('input'))
  input.focus()
}
input.addEventListener('input',()=>{
  if(!details)return
  if(!input.value.trim())return resetReview()
  undo.hidden=input.value!==after
  hint.textContent=undo.hidden?'Edited · ready to send':'Check the text before you send it.'
})
/** Put the transcript into the message box. A call sends it at once and needs no strip. */
export function review(text,result,{auto=false}={}){
  before=input.value
  after=input.value=before+(before&&!/\s$/.test(before)?' ':'')+text
  details=result
  bar.hidden=auto
  if(auto)return
  label.textContent=[result.source==='file'?'Recording':'Dictation',listeners.get(result.model)||cloudNames[result.model]||result.model,Number.isFinite(result.ms)?result.ms+' ms':''].filter(Boolean).join(' · ')
  hint.textContent='Check the text before you send it.'
  undo.hidden=false
}
/** Choose an audio file and hand it to the listener. */
export function uploadRecording(use){
  if(!listener())return notice('Install a listener under Models, Voice first.')
  const chooser=document.createElement('input')
  chooser.type='file'
  chooser.accept='audio/*,.wav,.mp3,.m4a,.webm,.ogg,.opus,.flac,.aac'
  chooser.onchange=()=>{
    const [file]=chooser.files
    if(!file)return
    try{validateRecording(file)}catch(error){return notice(error.message)}
    use(file)
  }
  chooser.click()
}
