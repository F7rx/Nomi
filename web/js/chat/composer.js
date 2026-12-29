// The message box: draft, attachment, suggestions for the draft, and the state of the page.
import {$,button,el,icon,iconButton,modal,dialog,notice,option,render} from '../shared/dom.js'
import {app,cloudOnly,deskMode,present,providerName} from '../shared/state.js'
import {accepted,capture,extract,filePassages,fileText} from './files.js'
import {describe,nextSteps} from './content.js'
import {checkMicrophone} from '../voice/call.js'
import {showVoice} from '../voice/scene.js'

export const input=$('#message')
const action=$('#action'),chip=$('#attachment'),steps=$('#steps'),chooser=$('#file')
export const hasDraft=()=>!!(input.value||app.attachment||app.reading)
export function setDraft(text,select=''){
  input.value=text
  update()
  input.focus()
  const at=select?text.indexOf(select):-1
  if(at>=0)input.setSelectionRange(at,at+select.length)
}
/** Longer files are searched for the parts that fit the question. */
const longerThan=()=>Math.min(28000,(app.config.contextSize||8192)*2)

// ---- Attachment --------------------------------------------------------------------
export function clearAttachment(){
  app.attachment=app.reading=null
  chooser.value=''
  chip.hidden=true
}
export function showAttachment(name,note=''){
  chip.hidden=false
  chip.replaceChildren()
  const {attachment}=app
  if(attachment?.image)el('img','',chip).src=attachment.image
  else chip.insertAdjacentHTML('beforeend',icon(app.reading?'loader-circle':attachment?.code?'file-code':'file-text'))
  const copy=el('span','',chip)
  el('strong',name,copy)
  if(note)el('small',note,copy)
  iconButton(chip,'Remove '+name,()=>{clearAttachment();update();input.focus()},'x')
  chip.classList.toggle('reading',!!app.reading)
  render(chip)
}
export function restoreAttachment(attachment){
  app.attachment=attachment
  if(attachment)showAttachment(attachment.name,attachment.note)
}
function useFile(file){
  const text=fileText(file),pages=file.unit==='page'||file.unit==='slide'?file.pages.length+' '+file.unit+(file.pages.length>1?'s':''):''
  if(text.length<=longerThan())app.attachment={name:file.name,text,code:file.unit==='code',note:pages}
  else app.attachment={name:file.name,passages:filePassages(file),code:file.unit==='code',note:[pages,'long file, searched for each question'].filter(Boolean).join(' · ')}
  showAttachment(file.name,app.attachment.note)
}
export async function attach(file){
  if(app.attachment||app.reading)return notice('Remove the current file first.')
  const picture=!file||file.type.startsWith('image/')
  if(deskMode()&&(!picture||!app.config.desk.photo))return notice(app.config.desk.photo?'This desk can look at a photo. Switch to Chat for other files.':'This desk does not take files. Switch to Chat to ask about one.')
  if(picture&&!app.config.vision)return notice('The current model cannot see pictures. Choose one that can under Models.')
  const token=app.reading={}
  showAttachment(file?.name||'Screen','Reading…')
  update()
  try{
    const result=picture?await capture(file):await extract(file)
    if(app.reading!==token)return
    clearAttachment()
    if(picture){
      app.attachment={name:'Picture',image:result,note:'Stays on this computer'}
      showAttachment('Picture',app.attachment.note)
    }else useFile(result)
  }catch(error){
    if(app.reading!==token)return
    clearAttachment()
    notice(error.message)
  }
  update()
  input.focus()
}
export async function attachSample(url,name,question){
  const photo=await fetch(url).then(r=>r.ok&&r.blob()).catch(()=>null)
  if(!photo)return notice('The sample photo is missing.')
  input.value=question
  attach(new File([photo],name,{type:'image/jpeg'}))
}

// ---- Suggestions for the draft -----------------------------------------------------
let shown=''
function suggest(){
  const {attachment}=app
  const kind=deskMode()||app.busy||input.value.startsWith('/')?'':attachment?.image?'image':attachment?input.value.trim()?'':attachment.code?'code':'document':describe(input.value).kind
  input.classList.toggle('mono',['code','json','error'].includes(kind)&&!attachment)
  const list=nextSteps(kind)
  if(shown===kind+list.length)return
  shown=kind+list.length
  steps.hidden=!list.length
  steps.replaceChildren()
  for(const [label,instruction,symbol] of list)button(steps,label,()=>{
    const draft=input.value.trim()
    setDraft(app.attachment||!draft?instruction:instruction+'\n\n'+draft)
    if(!app.attachment&&draft)input.setSelectionRange(0,instruction.length)
    steps.hidden=true
  },symbol)
  render(steps)
}

// ---- State of the page -------------------------------------------------------------
export const modelName=()=>{
  const {engine}=app
  if(cloudOnly())return providerName(engine.provider)+' · '+(engine.cloudModel||'').split('/').at(-1)
  if(!engine.model)return 'Choose a model'
  return engine.model.replace(/^nomi-/,'').replace(/^([a-z]+)([\d.]*):/i,(_,name,version)=>name[0].toUpperCase()+name.slice(1)+(version?' '+version:'')+' ')+(engine.mode==='backup'?' + '+providerName(engine.provider):'')
}
export function placeholder(){
  return deskMode()?'Ask '+app.config.desk.name:app.current?.temporary?'Ask anything. This chat is not saved':'Ask anything'
}
export function update(){
  checkMicrophone()
  const {busy,listening,speaking,followUp,call,greeting,reading,attachment}=app
  input.placeholder=placeholder()
  input.style.height='auto'
  input.style.height=input.scrollHeight+'px'
  suggest()
  const body=document.body.classList
  body.toggle('generating',!!busy)
  body.toggle('calling',call)
  body.toggle('dictating',!!listening&&!call)
  body.toggle('tall',input.scrollHeight>60||!!attachment||!!reading)
  showVoice()
  const ready=!!(input.value.trim()||attachment),active=busy||listening||speaking||followUp||call||greeting
  const loading=app.warming&&!cloudOnly()
  action.disabled=!!reading&&!active
  action.title=call?'End the voice chat':active?'Stop':reading?'Reading the file':ready?'Send':'Start a voice chat'
  action.setAttribute('aria-label',action.title)
  const symbol=call?'phone-off':active?'square':ready?'arrow-up':'audio-lines'
  if(action.dataset.icon!==symbol){
    action.dataset.icon=symbol
    action.innerHTML=icon(symbol)
    render(action)
  }
  $('#mic').setAttribute('aria-pressed',String(!!listening))
  $('#quiet').hidden=!speaking
  $('#quiet').title=call?'Skip this answer and keep talking':'Stop reading aloud'
  $('#status').textContent=loading?'Loading the model…':''
  const name=modelName()
  $('#model span').textContent=name
  $('#model').title='Models · '+name
}
input.addEventListener('input',update)
chooser.accept=accepted
chooser.onchange=()=>{if(chooser.files[0])attach(chooser.files[0])}

/** Text this long is easier to handle as a file beside the question. */
input.addEventListener('paste',event=>{
  const picture=[...event.clipboardData.files].find(f=>f.type.startsWith('image/'))
  if(picture){event.preventDefault();return attach(picture)}
  const text=event.clipboardData.getData('text/plain')
  if(text.length<2400||app.attachment||app.reading||deskMode())return
  event.preventDefault()
  const found=describe(text),code=['code','json'].includes(found.kind)
  useFile({name:code?'Pasted code':found.kind==='table'?'Pasted table':'Pasted text',pages:[text.replaceAll('\r\n','\n')],unit:code?'code':'section',language:found.language??''})
  update()
})
document.addEventListener('dragover',event=>{event.preventDefault();document.body.classList.add('dropping')})
for(const type of ['dragleave','drop'])document.addEventListener(type,event=>{if(type==='drop'||!event.relatedTarget)document.body.classList.remove('dropping')})
document.addEventListener('drop',event=>{
  event.preventDefault()
  if(!dialog.open&&event.dataTransfer.files.length)attach(event.dataTransfer.files[0])
})
/** The + button. */
export function addMenu({transcribe,plugins}){
  if(deskMode()&&!app.config.desk.photo)return transcribe()
  modal('Add to your message','menu')
  const vision=app.config.vision
  option(deskMode()?'Photo':'File or photo',()=>{chooser.accept=deskMode()?'image/*':accepted+(vision?',image/*':'');chooser.click()},'paperclip')
  if(vision&&!deskMode()&&navigator.mediaDevices?.getDisplayMedia)option('Picture of your screen',()=>attach(),'monitor')
  option('Recording to transcribe',transcribe,'file-audio')
  if(!deskMode())option('Plugins',plugins,'blocks')
  if(!vision&&!present)el('small','The current model reads text only. Models that can also see are marked “Photos” under Models.',dialog)
}
