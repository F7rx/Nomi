// Draws one message. A question sits in a bubble on the right, an answer uses the full width.
import {$,box,button,copyText,dialog,el,iconButton,modal,notice,render} from '../shared/dom.js'
import {app,cloudOnly} from '../shared/state.js'
import {photoSource} from '../shared/api.js'
import {format} from './markdown.js'
import {shapeOf} from './content.js'
import {deskCards} from './desk-cards.js'
import {branch} from './chats.js'
import {hasDraft,input,restoreAttachment,update} from './composer.js'
import {send} from './send.js'
import {speak} from '../voice/call.js'

export const log=$('#log')
const latest=$('#latest')
export const nearBottom=()=>log.scrollHeight-log.scrollTop-log.clientHeight<80
export const updateLatest=()=>{latest.hidden=nearBottom()||!app.current?.messages.length}
export function jumpToEnd(){log.scrollTop=log.scrollHeight;updateLatest()}
latest.onclick=()=>log.scrollTo({top:log.scrollHeight,behavior:'smooth'})
log.addEventListener('scroll',updateLatest,{passive:true})
new ResizeObserver(updateLatest).observe(log)

const questionOf=m=>m.file?m.content.slice(0,m.file.offset).trim():m.content
/** Put a sent question back into the message box, with its file. */
export function editPrompt(m){
  input.value=questionOf(m)
  if(m.file&&!m.file.long)restoreAttachment({name:m.file.name,text:m.content.slice(m.file.offset).trim(),code:m.file.code})
  update()
  input.focus()
}
export function retry(index){
  if(app.busy||hasDraft())return notice('Finish your draft or the current answer first.')
  if(!cloudOnly()&&(app.offline||app.warming))return notice('Wait until the model is ready.')
  const question=app.current.messages[index-1]
  if(!question)return
  branch(app.current,index-1,()=>{
    editPrompt(question)
    if(question.hadImage)return notice('Attach the picture again before you send.')
    send()
  })
}
function reading(text){
  modal('Answer','wide reading')
  format(el('div','',dialog),text)
  render(dialog)
}
/** The row of actions below a finished answer. */
export function answerActions(article,m,index){
  article.querySelector('.message-actions')?.remove()
  const row=box(article,'message-actions')
  iconButton(row,'Copy',()=>copyText(m.content),'copy')
  iconButton(row,'Read aloud',()=>speak(m.content),'volume-2')
  if(index>0)iconButton(row,app.current.temporary?'Try again':'Try again in a new branch',()=>retry(index),'refresh-cw')
  if(!app.current.temporary)iconButton(row,'Continue from here in a new branch',()=>branch(app.current,index+1),'git-branch')
  if(m.content.length>900)iconButton(row,'Open in a reading window',()=>reading(m.content),'maximize-2')
  if(m.by)el('small',m.by,row)
  render(row)
}
export function interrupted(article,m,index){
  if(!m.incomplete)return
  const row=box(article,'interrupted')
  el('span',m.limit?'The answer reached its length limit.':'The answer was interrupted.',row)
  button(row,'Try again',()=>retry(index),'refresh-cw')
}
export function showPicture(article,source){
  const picture=el('img','')
  picture.className='sent-photo'
  picture.alt='Attached picture'
  picture.onerror=()=>picture.remove()
  picture.src=source
  article.prepend(picture)
}
/** Build the article of a message and return the element that holds its text. */
export function drawMessage(m,index=app.current.messages.length-1){
  const article=el('article','',log)
  article.className=m.role
  if(m.role==='user'){
    const text=questionOf(m)
    if(m.photo&&photoSource(m.photo))showPicture(article,photoSource(m.photo))
    if(m.file){
      const file=box(article,'sent-file','details')
      el('summary',m.file.name,file)
      el('pre',m.content.slice(m.file.offset).trim(),file)
    }
    const bubble=box(article,'bubble','div',text)
    bubble.dir='auto'
    const row=box(article,'message-actions')
    iconButton(row,'Copy',()=>copyText(text),'copy')
    iconButton(row,app.current.temporary?'Edit':'Edit in a new branch',()=>branch(app.current,index,()=>editPrompt(m)),'pencil')
    return bubble
  }
  const content=el('div','',article)
  content.dir='auto'
  if(m.content){
    article.dataset.shape=shapeOf(m.content)
    format(content,m.content)
    deskCards(article,m.service)
    sources(article,m)
    interrupted(article,m,index)
    answerActions(article,m,index)
  }
  return content
}
/** Which parts of a long file were used. The numbers match the ones in the answer. */
export function sources(article,m){
  if(!m.sources?.length)return
  const row=box(article,'file-sources')
  m.sources.forEach((label,i)=>el('span',(i+1)+' · '+label,row))
}
