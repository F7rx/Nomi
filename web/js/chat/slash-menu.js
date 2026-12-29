/** Suggestions while a "/command" is being typed. */
export function slashMenu({store,input,box,render,update}){
  let items=[],at=0
  const hide=()=>{box.hidden=true;input.removeAttribute('aria-activedescendant')}
  function pick(i){const p=items[i];if(!p)return;input.value='/'+p.command+' ';hide();update();input.focus()}
  function mark(){[...box.children].forEach((b,i)=>b.setAttribute('aria-selected',String(i===at)));box.children[at]?.scrollIntoView({block:'nearest'});input.setAttribute('aria-activedescendant','slash-'+at)}
  function draw(){
    const m=/^\/([a-z0-9-]*)$/i.exec(input.value)
    items=m?store.list().filter(p=>p.on&&(p.command.startsWith(m[1].toLowerCase())||p.name.toLowerCase().startsWith(m[1].toLowerCase()))):[]
    if(!items.length)return hide()
    at=0;box.hidden=false
    box.replaceChildren(...items.map((p,i)=>{
      const row=document.createElement('button')
      row.id='slash-'+i;row.type='button';row.role='option';row.tabIndex=-1
      row.innerHTML='<i data-lucide="'+p.icon+'"></i>'
      const copy=document.createElement('span'),name=document.createElement('strong'),note=document.createElement('small')
      name.textContent='/'+p.command;note.textContent=p.about||p.name;copy.append(name,note);row.append(copy)
      row.onmousedown=e=>e.preventDefault()
      row.onclick=()=>pick(i)
      return row
    }))
    render(box);mark()
  }
  input.addEventListener('input',draw)
  input.addEventListener('blur',()=>setTimeout(hide,120))
  // Runs before the page's own Enter and Escape handling.
  input.addEventListener('keydown',e=>{
    if(box.hidden||e.isComposing)return
    if(e.key==='ArrowDown'||e.key==='ArrowUp')at=(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length
    else if(e.key==='Enter'&&!e.shiftKey||e.key==='Tab')pick(at)
    else if(e.key==='Escape')hide()
    else return
    e.preventDefault();e.stopImmediatePropagation()
    if(!box.hidden)mark()
  },true)
  return {hide}
}
