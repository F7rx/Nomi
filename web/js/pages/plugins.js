// The Plugins page.
import {el,box,glyph,button,modal,dialog,render,notice} from '../shared/dom.js'

export function pluginPanel({store,use}){
  function open(){
    modal('Plugins')
    dialog.classList.add('shelf')
    const top=box(dialog,'shelf-top')
    el('p','Type / in the message box to use one. Your own plugins are instructions for the model. Nomi never runs code from them.',top)
    const actions=box(top,'shelf-actions')
    button(actions,'Make a plugin',()=>edit(),'plus').className='primary'
    button(actions,'Import',load,'file-up')
    const grid=box(dialog,'plugin-grid')
    for(const p of store.list()){
      const card=box(grid,'plugin-card','article')
      card.dataset.on=String(p.on)
      const head=box(card,'plugin-head')
      glyph(box(head,'plugin-icon','span'),p.icon)
      const copy=box(head,'plugin-copy');el('strong',p.name,copy);el('code','/'+p.command,copy)
      const power=el('button','',head)
      power.className='switch';power.role='switch';power.ariaLabel=p.name;power.setAttribute('aria-checked',String(p.on))
      power.onclick=()=>{const on=power.getAttribute('aria-checked')!=='true';store.toggle(p.id,on);power.setAttribute('aria-checked',String(on));card.dataset.on=String(on);attempt.disabled=!on}
      el('small',p.about||'Your own plugin.',card)
      const row=box(card,'plugin-row')
      const attempt=button(row,'Try it',()=>{dialog.close();use(p)},'play')
      attempt.disabled=!p.on
      if(p.own){
        button(row,'Share',()=>download(p),'download')
        const drop=button(row,'Delete',()=>{if(drop.dataset.sure){store.remove(p.id);open()}else{drop.dataset.sure='1';drop.lastChild.textContent='Really delete?'}},'trash-2')
      }
    }
    render()
  }
  function download({name,command,about,prompt}){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify({name,command,about,prompt},null,2)],{type:'application/json'}))
    a.download='nomi-plugin-'+command+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  function edit(from={}){
    modal(from.imported?'Check this plugin':'Make a plugin')
    if(from.imported)el('p','Read the instruction before you add it. It decides what the model is asked to do.',dialog)
    const field=(label,key,placeholder,tag='input')=>{const f=el(tag,'',el('label',label,dialog));f.value=typeof from[key]==='string'?from[key]:'';f.placeholder=placeholder;return f}
    const name=field('Name','name','Summary'),command=field('Command','command','summary'),about=field('What it does','about','Shortens a text to three points')
    const prompt=field('Instruction for the model. {text} is where your message goes.','prompt','Summarize the text below in three bullet points.\n\n{text}','textarea')
    const problem=el('p','',dialog);problem.role='alert';problem.hidden=true
    button(dialog,'Add plugin',()=>{
      try{const p=store.add({name:name.value,command:command.value,about:about.value,prompt:prompt.value});open();notice('Added. Type /'+p.command+' to use it.')}
      catch(error){problem.hidden=false;problem.textContent=error.message}
    },'check').className='primary'
    button(dialog,'Back',open,'arrow-left')
    render()
    name.focus()
  }
  function load(){
    const input=document.createElement('input')
    input.type='file';input.accept='.json,application/json'
    input.onchange=async()=>{
      try{
        const file=input.files[0]
        if(!file)return
        if(file.size>20000)throw Error()
        const data=JSON.parse(await file.text())
        if(!data||typeof data!=='object'||Array.isArray(data))throw Error()
        edit({name:data.name,command:data.command,about:data.about,prompt:data.prompt,imported:true})
      }catch{notice('This is not a Nomi plugin file.')}
    }
    input.click()
  }
  return {open}
}
