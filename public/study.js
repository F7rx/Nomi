import {schedule,freeSlots,passages,rank,semantic} from './logic.js'
import {extract} from './library.js'

export function workspace({api,el,dialog,modal,button,option,notice,render,draft}){
  let records=[], events=null
  const list=kind=>records.filter(r=>r.kind===kind)
  const refresh=async()=>{records=await api('records')}
  async function put(record,remove=false){
    const id=record.id||crypto.randomUUID()
    await api('record',{id,record:remove?null:{...record,id}})
    await refresh()
  }
  const field=(label,value='',type='text')=>{
    const wrap=el('label',label,dialog)
    const f=el('input','',wrap)
    f.type=type
    f.value=value
    f.maxLength=1500
    return f
  }
  const names={task:'Tasks',memory:'Memory',card:'Flashcards',instructions:'Custom instructions',document:'Library'}
  function edit(record,back=()=>browse(record.kind)){
    const k=record.kind
    modal(record.id?'Edit entry':'Add to '+names[k])
    const text=field(k==='card'?'Question':'Text',record.text)
    const answer=k==='card'?field('Answer',record.answer):null
    const due=k==='task'?field('Due date and time (optional)',record.when,'datetime-local'):null
    if(k==='task')el('small','Reminders appear while Nomi is open.',dialog)
    if(k==='memory'||k==='instructions')el('small','Included in future local model requests except temporary chats.',dialog)
    text.focus()
    const save=button(dialog,'Save',async()=>{
      if(!text.value.trim()||answer&&!answer.value.trim()){text.focus();return}
      await put({...record,text:text.value.trim(),answer:answer?.value.trim(),when:due?.value})
      dialog.close()
      back()
    },'check')
    save.className='primary'
    text.onkeydown=e=>{if(e.key==='Enter')save.click()}
    render()
  }
  function browse(k){
    modal(names[k])
    if(k==='document'){
      option('Import course material',()=>document.querySelector('#import').click(),'file-up')
      option('Search passages',()=>search(),'search')
      el('small','PDF, DOCX, PPTX, TXT, CSV and Markdown. Extracted text stays in SQLite.',dialog)
    }else option('Add entry',()=>edit({kind:k}),'plus')
    if(k==='card'){
      const cards=list(k), due=cards.filter(c=>!c.due||c.due<=Date.now()).sort((a,b)=>(a.streak||0)-(b.streak||0))
      const sum=key=>cards.reduce((a,c)=>a+(c[key]||0),0)
      el('p',due.length+' due · '+sum('hits')+' correct in '+sum('reviews')+' reviews',dialog)
      if(due.length)option('Review weakest first',()=>review(due[0]),'layers')
    }
    for(const r of list(k)){
      const row=el('section','',dialog)
      row.className='entry'
      el('strong',(r.done?'✓ ':'')+r.text,row)
      if(r.when)el('small',new Date(r.when).toLocaleString(),row)
      if(r.due)el('small','Next review · '+new Date(r.due).toLocaleString(),row)
      const actions=el('div','',row)
      if(k==='task')button(actions,r.done?'Reopen':'Complete',async()=>{await put({...r,done:!r.done});browse(k)})
      if(k==='document')button(actions,'Open',()=>search(r))
      else button(actions,'Edit',()=>edit(r))
      button(actions,'Remove',()=>{
        modal('Remove entry?')
        el('p',r.text,dialog)
        option('Confirm removal',async()=>{await put(r,true);browse(k)},'trash-2')
      })
    }
    option('Study desk',home,'arrow-left')
  }
  function review(card){
    modal('Recall the answer')
    el('p',card.text,dialog)
    option('Reveal answer',()=>{
      modal('Check your answer')
      el('p',card.answer,dialog)
      for(const correct of [true,false])option(correct?'Got it':'Review in 10 minutes',async()=>{
        await put(schedule(card,correct))
        browse('card')
      },correct?'check':'rotate-ccw')
    },'eye')
  }
  function search(doc){
    modal(doc?.text||'Search course materials')
    const q=field('Search terms')
    const items=passages(doc?[doc]:records)
    const box=el('div','',dialog)
    let shown=items
    const results=matches=>{
      shown=matches
      box.replaceChildren()
      if(!matches.length)el('p','No matching passages.',box)
      for(const m of matches.slice(0,10)){
        const row=el('section','',box)
        row.className='entry'
        el('strong',m.label,row)
        el('p',m.text,row)
        button(row,'Attach passage',()=>{dialog.close();draft(q.value||'Explain this passage',source(m))},'paperclip')
        button(row,'Make flashcard',()=>edit({kind:'card',text:q.value,answer:m.text}))
      }
      render()
    }
    const source=m=>'['+m.label+']\n'+m.text
    const find=()=>q.value?rank(items,q.value):items
    q.oninput=()=>results(find())
    const actions=el('div','',dialog)
    box.before(actions)
    button(actions,'Semantic search',async()=>{
      if(!q.value.trim())return q.focus()
      box.textContent='Checking local embedding model…'
      const term=q.value
      try{
        const ranked=await semantic(items,term,api)
        if(q.value===term)results(ranked)
      }catch{if(q.value===term)box.textContent='Embedding model unavailable. Use keyword search or install the configured Ollama embedding model.'}
    },'sparkles')
    for(const prompt of ['Ask Nomi','Generate a quiz','Make revision notes']){
      button(actions,prompt,()=>{
        const top=shown.slice(0,4)
        if(!top.length){q.focus();return}
        dialog.close()
        draft((prompt==='Ask Nomi'?q.value||'Explain these passages':prompt)+' — cite the supplied labels.',top.map(source).join('\n\n'))
      },'book-open')
    }
    results(items)
    q.focus()
  }
  const importer=document.querySelector('#import')
  importer.onchange=async()=>{
    const file=importer.files[0]
    if(!file)return
    importer.value=''
    modal('Reading document')
    const status=el('p',file.name,dialog)
    try{
      const doc=await extract(file)
      await put(doc)
      if(status.isConnected&&dialog.open)search(doc)
    }catch(err){status.textContent=err.message||'Document import failed.'}
  }
  function briefing(){
    modal('Daily briefing')
    const open=list('task').filter(t=>!t.done).sort((a,b)=>(a.when||'z').localeCompare(b.when||'z'))
    el('p',new Date().toLocaleDateString(undefined,{dateStyle:'full'}),dialog)
    el('strong',open.length+' open tasks · '+list('card').filter(c=>!c.due||c.due<=Date.now()).length+' cards due',dialog)
    for(const t of open)el('p',t.text+(t.when?' · '+new Date(t.when).toLocaleString():''),dialog)
    if(!events)el('p','Load Calendar to include this week’s events and free time.',dialog)
    else{
      for(const e of events)el('p',new Date(e.from).toLocaleString()+' · '+e.title,dialog)
      for(const mins of [60,120])option('Find '+mins+' minutes to study',()=>{
        modal('Study slots · 9 AM to 6 PM')
        const slots=freeSlots(events,mins)
        if(!slots.length)el('p','No suitable slots this week.',dialog)
        for(const t of slots)option(new Date(t).toLocaleString(),()=>edit({kind:'task',text:'Study for '+mins+' minutes',when:new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16)}),'clock')
      },'calendar-days')
    }
    option('Tasks',()=>browse('task'),'list-checks')
  }
  const clock=document.querySelector('#clock')
  const alerted=new Set()
  function tick(){
    const remaining=Number(localStorage.focusEnd||0)-Date.now()
    clock.hidden=remaining<=0
    if(remaining>0)clock.textContent=Math.floor(remaining/60000)+'m '+Math.floor(remaining/1000)%60+'s'
    else if(localStorage.focusEnd){delete localStorage.focusEnd;notice('Timer finished. Take a moment to reset.')}
    for(const r of list('task')){
      const key=r.id+r.when
      if(!r.done&&r.when&&Date.parse(r.when)<=Date.now()&&!alerted.has(key)&&!dialog.open){
        alerted.add(key)
        notice('Task due · '+r.text)
        break
      }
    }
  }
  function focus(){
    modal('Focus timer')
    for(const m of [25,5,15])option(m===25?'Focus · 25 minutes':'Break · '+m+' minutes',()=>{localStorage.focusEnd=Date.now()+m*60000;tick()},'timer')
    if(localStorage.focusEnd)option('Stop timer',()=>{delete localStorage.focusEnd;tick()},'square')
  }
  clock.onclick=focus
  async function home(){
    await refresh()
    modal('Study desk')
    option('Daily briefing',briefing,'sunrise')
    for(const [k,symbol] of Object.entries({document:'library',task:'list-checks',card:'layers',memory:'brain',instructions:'settings-2'}))option(names[k]+' · '+list(k).length,()=>browse(k),symbol)
    option('Focus timer',focus,'timer')
  }
  refresh().then(()=>{tick();setInterval(tick,1000)})
  return {home,edit,briefing,library:()=>browse('document'),setEvents:value=>{events=value}}
}
