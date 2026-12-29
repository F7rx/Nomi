// Personalization: how Nomi should answer, and what it should remember. Both are used in
// normal chats with a local model, and never in temporary chats, at a desk or in the cloud.
import {box,button,dialog,el,iconButton,modal,notice,render} from '../shared/dom.js'
import {api} from '../shared/api.js'

const newest=(a,b)=>(b.at??0)-(a.at??0)
/** The part of the settings page that belongs to this module. */
export async function memorySection(parent){
  let records
  try{records=await api('records')}catch{return el('p','Memories are not available right now.',parent)}
  if(!parent.isConnected)return
  const rule=records.find(r=>r.kind==='instructions')
  el('h3','How should Nomi answer?',parent)
  const text=el('textarea','',parent)
  text.placeholder='For example: Keep answers short. Use simple English. Show code before the explanation.'
  text.setAttribute('aria-label','How should Nomi answer?')
  text.maxLength=1500
  text.value=rule?.text??''
  const row=box(parent,'actions')
  button(row,'Save',async()=>{
    const id=rule?.id??'instructions'
    await api('record',{id,record:text.value.trim()?{id,kind:'instructions',text:text.value.trim(),at:Date.now()}:null})
    notice(text.value.trim()?'Saved. New answers follow it.':'Removed.')
  },'check').className='primary'
  el('h3','What Nomi remembers',parent)
  const memories=records.filter(r=>r.kind==='memory').sort(newest),list=box(parent,'memories')
  for(const memory of memories){
    const line=box(list,'memory')
    line.dataset.paused=String(!!memory.paused)
    el('span',memory.text,line)
    iconButton(line,memory.paused?'Use again':'Pause',async()=>{await api('record',{id:memory.id,record:{...memory,paused:!memory.paused}});again()},memory.paused?'play':'pause')
    iconButton(line,'Edit',()=>editMemory(memory),'pencil')
    iconButton(line,'Forget',async()=>{await api('record',{id:memory.id,record:null});again()},'trash-2')
  }
  if(!memories.length)el('p','Nothing yet. Write “remember that I …” in a chat, or add something here.',list)
  button(parent,'Add a memory',()=>editMemory({text:''}),'plus')
  function again(){parent.replaceChildren();memorySection(parent)}
  render(parent)
}
export function openMemory(){
  modal('What Nomi remembers','wide')
  memorySection(box(dialog,'section'))
}
/** Nothing is remembered without a look at the exact words first. */
export function editMemory(memory){
  modal(memory.id?'Edit memory':'Remember this?')
  const text=el('textarea','',dialog)
  text.value=memory.text
  text.maxLength=600
  text.setAttribute('aria-label','What to remember')
  el('small','Stored on this computer. Used in normal chats with a local model.',dialog)
  const row=box(dialog,'actions')
  button(row,'Cancel',()=>dialog.close())
  button(row,'Remember',async()=>{
    if(!text.value.trim())return
    const id=memory.id??crypto.randomUUID()
    await api('record',{id,record:{at:Date.now(),...memory,id,kind:'memory',text:text.value.trim()}})
    openMemory()
    notice('Nomi will remember that.')
  },'check').className='primary'
  render(dialog)
  text.focus()
}
