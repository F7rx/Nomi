// Small helpers to build the page, plus the one dialog that every panel uses.
export const $=selector=>document.querySelector(selector)
export const el=(tag,text='',parent)=>{
  const node=document.createElement(tag)
  node.textContent=text
  parent?.append(node)
  return node
}
export const box=(parent,className,tag='div',text='')=>{
  const node=el(tag,text,parent)
  node.className=className
  return node
}
export const icon=name=>'<i data-lucide="'+name+'" aria-hidden="true"></i>'
export const glyph=(parent,name)=>{
  const node=el('i','',parent)
  node.dataset.lucide=name
  node.setAttribute('aria-hidden','true')
  return node
}
/** Draw the icons that were added since the last call. */
export function render(root=document){
  globalThis.lucide?.createIcons({root})
  // Without the attribute Lucide leaves finished icons alone in long chats.
  for(const svg of root.querySelectorAll('svg[data-lucide]'))svg.removeAttribute('data-lucide')
}
export function button(parent,label,action,symbol){
  const node=el('button',label,parent)
  node.type='button'
  if(symbol)node.insertAdjacentHTML('afterbegin',icon(symbol))
  if(label)node.title=label
  node.onclick=action
  return node
}
/** A button that shows only its icon. */
export function iconButton(parent,label,action,symbol){
  const node=button(parent,'',action,symbol)
  node.title=label
  node.setAttribute('aria-label',label)
  node.classList.add('icon-button')
  return node
}

let timer
export function notice(message){
  const box=$('#notice')
  clearTimeout(timer)
  box.textContent=message
  box.hidden=false
  timer=setTimeout(()=>{box.hidden=true},4500)
}
export async function copyText(text){
  try{await navigator.clipboard.writeText(text);notice('Copied')}
  catch{notice('The browser did not allow copying.')}
}
export function saveFile(name,content,type='text/plain'){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([content],{type}))
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

export const dialog=$('dialog')
/** Open the dialog with a title. Voice listens for "nomi:dialog" and pauses. */
export function modal(title,className=''){
  document.dispatchEvent(new Event('nomi:dialog'))
  dialog.replaceChildren()
  dialog.className=className
  const heading=el('h2','',dialog)
  el('span',title,heading).id='dialogTitle'
  iconButton(heading,'Close',()=>dialog.close(),'x')
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  render(dialog)
}
/** One row in a dialog. It closes the dialog and then acts. */
export function option(label,action,symbol){
  const node=button(dialog,label,()=>{dialog.close();action()},symbol)
  node.classList.add('row')
  render(dialog)
  return node
}
/** Ask before something that cannot be undone. */
export function confirmStep({title,text,yes,no='Cancel',symbol='trash-2'},action){
  modal(title)
  el('p',text,dialog)
  const row=box(dialog,'actions')
  button(row,no,()=>dialog.close())
  button(row,yes,()=>{dialog.close();action()},symbol).className='primary'
  render(dialog)
}
/** An on/off switch with a label and an optional explanation. */
export function toggle(parent,label,on,change,note=''){
  const row=box(parent,'setting','label')
  const copy=box(row,'setting-copy','span')
  el('strong',label,copy)
  if(note)el('small',note,copy)
  const input=el('input','',row)
  input.type='checkbox'
  input.role='switch'
  input.checked=on
  input.onchange=()=>change(input.checked)
  return input
}
/** A menu with a label. Options are [value, label] pairs. */
export function choice(parent,label,options,value,change,note=''){
  const row=box(parent,'setting','label')
  const copy=box(row,'setting-copy','span')
  el('strong',label,copy)
  if(note)el('small',note,copy)
  const select=el('select','',row)
  for(const [id,name] of options)el('option',name,select).value=id
  select.value=value
  select.onchange=()=>change(select.value)
  return select
}
export function slider(parent,label,{min,max,step=1,value,show=String},change){
  const row=box(parent,'setting','label')
  const copy=box(row,'setting-copy','span')
  el('strong',label,copy)
  const amount=el('small','',copy),input=el('input','',row)
  Object.assign(input,{type:'range',min,max,step,value})
  const tell=()=>{amount.textContent=show(Number(input.value))}
  input.oninput=()=>{tell();change(Number(input.value))}
  tell()
  return input
}
