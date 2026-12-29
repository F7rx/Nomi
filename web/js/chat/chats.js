// The list of chats, and opening, searching, branching, renaming and deleting them.
import {$,box,button,confirmStep,dialog,el,glyph,iconButton,modal,notice,option,render,saveFile} from '../shared/dom.js'
import {api,dropTabPhotos} from '../shared/api.js'
import {app} from '../shared/state.js'
import {chatDrafts,searchChats} from './history.js'
import {semantic} from './search.js'
import {chatIcon} from './desk-cards.js'
import {clearAttachment,hasDraft,input,restoreAttachment,update} from './composer.js'
import {drawMessage,jumpToEnd,log} from './messages.js'
import {showFooter} from './send.js'
import {stop} from '../voice/call.js'
import {resetReview} from '../voice/review.js'
import {traceUpdate} from '../pages/trace.js'
import {closeOnPhone} from '../shared/sidebar.js'
import {showMode} from '../pages/desk.js'

export const drafts=chatDrafts()
/** Branches that have a draft but no new message yet. */
export const unsaved=new Map()
const newChat=(more={})=>({id:crypto.randomUUID(),messages:[],title:'',...more})
const findChat=id=>id===app.current?.id?app.current:unsaved.get(id)||app.chats.find(c=>c.id===id)
export const readableTurn=()=>app.current.messages.findLast(m=>m.role==='assistant'&&!m.incomplete)

// ---- The list ----------------------------------------------------------------------
const day=864e5
function period(time,now=new Date()){
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime()
  return time>=today?'Today':time>=today-day?'Yesterday':time>=today-7*day?'Last 7 days':time>=today-30*day?'Last 30 days':'Older'
}
function row(parent,{chat,index,snippet}){
  const line=box(parent,'chat-row')
  line.dataset.chat=chat.id
  const here=chat.id===app.current?.id
  if(here)line.classList.add('current')
  const open=button(line,'',()=>goTo(chat.id,index)),symbol=chatIcon(chat)
  open.title=chat.title
  open.dir='auto'
  if(symbol)glyph(open,symbol)
  const copy=el('span',chat.title||'New chat',open)
  if(snippet)el('small',snippet,copy)
  if(drafts.has(chat.id))box(open,'draft-tag','em','Draft')
  if(here)open.setAttribute('aria-current','page')
  iconButton(line,'Options for '+chat.title,()=>chatOptions(findChat(chat.id)),'ellipsis')
}
export function showChats(){
  const list=$('#history')
  list.replaceChildren()
  let group=''
  for(const chat of [...unsaved.values(),...app.chats]){
    const name=unsaved.has(chat.id)?'Drafts':period(chat.updated)
    if(name!==group){group=name;el('h3',name,list)}
    row(list,{chat})
  }
  if(!list.childElementCount)el('p','Your chats appear here.',list)
  render(list)
}
let turn=0
export async function refresh(){
  const mine=++turn,chats=await api('chats')
  if(mine!==turn)return
  app.chats=chats
  showChats()
}

// ---- Opening -----------------------------------------------------------------------
export function openChat(chat,{discard=false}={}){
  const {current}=app
  if(!discard&&current&&!current.temporary){
    drafts.keep(current,{text:input.value,attachment:app.attachment})
    if(current.branch)drafts.has(current.id)?unsaved.set(current.id,current):unsaved.delete(current.id)
  }
  stop()
  resetReview()
  app.stats={}
  if(dialog.open)dialog.close()
  closeOnPhone()
  app.current=chat||newChat()
  const last=app.current.messages.at(-1)
  // A chat with the desk goes on at the desk.
  if(app.current.messages.length)app.mode=last?.service&&app.config.desk?.id===last.service.desk?'desk':'chat'
  traceUpdate({service:last?.service??null})
  $('main').classList.toggle('chat',!!app.current.messages.length)
  const temporary=$('#temporary')
  temporary.setAttribute('aria-pressed',String(!!app.current.temporary))
  temporary.title=app.current.temporary?'Leave the temporary chat':'Temporary chat: not saved, no memory'
  showFooter()
  log.tabIndex=app.current.messages.length?0:-1
  log.replaceChildren()
  app.current.messages.forEach((m,i)=>drawMessage(m,i))
  render(log)
  const draft=drafts.take(app.current)
  input.value=draft?.text||''
  clearAttachment()
  restoreAttachment(draft?.attachment??null)
  showMode()
  update()
  showChats()
  jumpToEnd()
}
/** Open a chat, but never lose a temporary one without asking. */
export function navigate(chat,after){
  const go=()=>{openChat(chat);after?.()}
  if(app.current?.temporary&&(app.current.messages.length||hasDraft()))
    return confirmStep({title:'Leave the temporary chat?',text:'It was never saved, so it will be gone.',yes:'Leave',no:'Stay'},go)
  go()
}
export function goTo(id,index){
  const show=()=>{
    const match=index===undefined?null:log.children[index]
    match?.scrollIntoView({block:'center'})
    match?.classList.add('match')
    setTimeout(()=>match?.classList.remove('match'),2500)
  }
  if(id===app.current?.id){
    if(dialog.open)dialog.close()
    closeOnPhone()
    return show()
  }
  const chat=findChat(id)
  if(chat)navigate(structuredClone(chat),show)
  else notice('This chat is no longer there.')
}
export const startChat=()=>navigate(null,()=>input.focus())
export const toggleTemporary=()=>navigate(app.current.temporary?null:newChat({temporary:true}))

export function branch(chat,count,after){
  if(app.busy)return notice('Stop the answer first.')
  if(app.current.temporary&&!chat.temporary)return navigate(chat,()=>branch(chat,count,after))
  if(hasDraft()&&app.current.temporary)return notice('Send or remove your draft first.')
  const next={...structuredClone(chat),id:crypto.randomUUID(),branch:!chat.temporary}
  next.messages=next.messages.slice(0,count)
  next.title=chat.title.replace(/^Branch · /,'').replace(/^/,'Branch · ').slice(0,60)
  const long=app.longFiles.get(chat.id)
  if(long)app.longFiles.set(next.id,long)
  if(chat.temporary)return confirmStep({title:'Go back to this point?',text:'The messages after it are removed. This chat is not saved.',yes:'Go back',no:'Keep them',symbol:'rotate-ccw'},()=>{openChat(next,{discard:true});after?.()})
  openChat(next)
  notice('New branch. The original chat stays as it is.')
  after?.()
}

// ---- Options -----------------------------------------------------------------------
function rename(chat){
  modal('Rename chat')
  const form=el('form','',dialog),name=el('input','',form)
  name.setAttribute('aria-label','Chat name')
  name.value=chat.title
  name.maxLength=100
  form.onsubmit=async event=>{
    event.preventDefault()
    const title=name.value.trim()
    if(!title)return
    await api('rename',{id:chat.id,title})
    chat.title=title
    if(app.current.id===chat.id)app.current.title=title
    dialog.close()
    refresh()
  }
  const actions=box(form,'actions')
  button(actions,'Cancel',()=>dialog.close())
  const save=button(actions,'Save',()=>{},'check')
  save.type='submit'
  save.className='primary'
  render(dialog)
  name.select()
}
const plain=chat=>chat.messages.map(m=>'## '+(m.role==='user'?'You':'Nomi')+'\n\n'+m.content).join('\n\n')
export function chatOptions(chat){
  if(!chat)return notice('This chat is no longer there.')
  if(app.busy&&app.current.id===chat.id)return notice('Stop the answer first.')
  if(!chat.messages.length&&!chat.branch)return notice('This chat is still empty.')
  modal(chat.title||'Chat','menu')
  const forget=()=>{
    unsaved.delete(chat.id)
    drafts.remove(chat.id)
    if(app.current.id===chat.id)openChat(null,{discard:true})
    else showChats()
  }
  if(chat.branch)return option('Discard this branch',forget,'trash-2')
  if(!chat.temporary)option('Rename',()=>rename(chat),'pencil')
  if(!chat.temporary)option('Branch',()=>branch(chat,chat.messages.length),'git-branch')
  option('Export as Markdown',()=>saveFile((chat.title||'chat').replace(/[^\p{L}\p{N} -]/gu,'').trim().slice(0,60)+'.md','# '+chat.title+'\n\n'+plain(chat)+'\n','text/markdown'),'download')
  option('Print or save as PDF',()=>chat.id===app.current.id?print():navigate(structuredClone(chat),()=>print()),'printer')
  if(chat.temporary)return
  const remove=option('Delete',()=>confirmStep({title:'Delete this chat?',text:chat.title,yes:'Delete'},async()=>{
    await api('delete',{id:chat.id})
    forget()
    dropTabPhotos()
    refresh()
  }),'trash-2')
  remove.classList.add('danger')
}

// ---- Search ------------------------------------------------------------------------
export function searchPanel(){
  modal('Search chats','search')
  const query=el('input','',dialog),results=box(dialog,'results','nav')
  query.type='search'
  query.placeholder='Search titles and messages'
  query.setAttribute('aria-label',query.placeholder)
  let version=0
  function show(found){
    results.replaceChildren()
    for(const item of found.slice(0,60))row(results,item)
    if(!found.length)el('p','Nothing found.',results)
    render(results)
  }
  const words=()=>{version++;show(searchChats(app.chats,query.value))}
  query.oninput=words
  query.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing)results.querySelector('button')?.click()}
  if(app.config.embeddings&&app.chats.length)button(dialog,'Search by meaning',async()=>{
    if(!query.value.trim())return query.focus()
    const mine=++version
    results.textContent='Comparing on this computer…'
    try{
      const found=await semantic(app.chats.map(chat=>({chat,text:chat.title+' '+chat.messages.map(m=>m.content).join(' ')})),query.value,api)
      if(mine===version&&query.isConnected)show(found.slice(0,12))
    }catch{if(mine===version)words()}
  },'text-search').classList.add('row')
  render(dialog)
  words()
  query.focus()
}
