import {schedule,freeSlots,passages,rank,semantic} from './logic.js'
import {extract} from './library.js'

// Store one deadline across tabs. Only a paused session holds a fixed amount of time.
export function focusTimer({clock,dialog,modal,button,el,notice,render,store=localStorage,now=Date.now}){
  const legacy=Number(store.focusEnd)
  if(legacy){
    const left=legacy-now()
    if(!store.nomiTimer&&left>0)store.nomiTimer=JSON.stringify({name:'Timer',duration:left,end:legacy})
    delete store.focusEnd
  }
  let view
  function tick(){
    if(view&&(!dialog.open||!view.panel.isConnected))view=null
    const snapshot=store.nomiTimer
    let timer
    try{timer=JSON.parse(snapshot||'null')}catch{timer=null}
    const left=timer?(timer.paused??timer.end-now()):0
    let finished=''
    if(snapshot!==undefined&&(!timer||!Number.isFinite(left)||left<=0||!Number.isFinite(timer.duration)||timer.duration<=0)){
      if(timer?.end&&left<=0)finished=timer.name+' finished.'
      delete store.nomiTimer
      timer=null
      if(finished)notice(finished)
    }
    clock.hidden=!timer
    if(!timer&&!view)return
    const seconds=timer?Math.ceil(left/1000):0
    const time=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
    if(timer){
      clock.dataset.paused=String(!!timer.paused)
      clock.textContent=(timer.paused?'Ⅱ ':'')+time
      clock.title=timer.name+(timer.paused?' paused':'')+' · Open timer'
      clock.ariaLabel=clock.title+' · '+time
    }
    view?.draw(timer,left,time,finished,timer?snapshot:undefined)
  }
  function focus(){
    modal('Focus timer')
    const panel=el('div','',dialog)
    panel.className='timer-display'
    const name=el('small','',panel)
    const countdown=el('strong','',panel)
    countdown.role='timer'
    const progress=el('progress','',panel)
    progress.ariaLabel='Session progress'
    const actions=el('div','',dialog)
    actions.className='timer-actions'
    const choices=el('div','',dialog)
    choices.className='timer-choices'
    const status=el('small','',choices)
    status.role='status'
    let snapshot,session
    function change(next){
      // A different tab may have started or stopped a session since the last tick.
      if(store.nomiTimer===snapshot){
        if(next)store.nomiTimer=JSON.stringify(next)
        else delete store.nomiTimer
        status.textContent=''
      }
      tick()
    }
    const toggle=button(actions,'Pause',()=>{
      const {name,duration,paused,end}=session
      const t=now()
      if(paused)change({name,duration,end:t+paused})
      else if(end>t)change({name,duration,paused:end-t})
      else tick()
    })
    toggle.className='primary'
    button(actions,'Stop',()=>change(null),'square')
    function start(minutes,name='Focus'){
      const duration=minutes*60000
      change({name,duration,end:now()+duration})
      toggle.focus()
    }
    for(const [name,m] of [['Focus',25],['Short break',5],['Long break',15]]){
      button(choices,name+' · '+m+' minutes',()=>start(m,name),m===25?'timer':'coffee')
    }
    const custom=el('div','',choices)
    custom.className='timer-custom'
    const input=el('input','',el('label','Custom minutes',custom))
    Object.assign(input,{type:'number',min:1,max:180,step:1,required:true,placeholder:'1–180'})
    const submit=button(custom,'Start',()=>{if(input.reportValidity())start(input.valueAsNumber)},'play')
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click()}}
    view={panel,draw(timer,left,time,finished,raw){
      snapshot=raw
      session=timer
      panel.hidden=actions.hidden=!timer
      choices.hidden=!!timer
      if(finished)status.textContent=finished
      if(!timer)return
      name.textContent=timer.name+(timer.paused?' · Paused':'')
      countdown.textContent=time
      progress.max=timer.duration
      progress.value=timer.duration-left
      toggle.textContent=toggle.title=timer.paused?'Resume':'Pause'
    }}
    tick()
    render()
  }
  clock.onclick=focus
  tick()
  return {focus,tick}
}

export function workspace({embeddings,api,el,dialog,modal,button,option,notice,render,draft}){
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
    const multi=type==='textarea'
    const f=el(multi?'textarea':'input','',wrap)
    if(!multi)f.type=type
    f.value=value
    f.maxLength=multi?12000:1500
    return f
  }
  const names={task:'Tasks',memory:'Memory',card:'Flashcards',instructions:'Custom instructions',document:'Library'}
  function edit(record,back=()=>browse(record.kind)){
    const k=record.kind
    modal(record.id?'Edit entry':'Add to '+names[k])
    const text=field(k==='card'?'Question':k==='memory'?'What should Nomi remember?':'Text',record.text)
    if(k==='memory'){
      text.placeholder='I prefer short answers with a practical example.'
      if(!record.id&&!record.text){
        const presets=el('div','',dialog)
        presets.className='memory-presets'
        for(const [label,value] of [['Name','Call me '],['Study goal','I am studying '],['Short answers','Keep replies short unless I ask for detail.'],['Examples','Explain new ideas with a practical example.']]){
          button(presets,label,()=>{
            if(text.value.trim()&&text.value!==text.dataset.preset)return text.focus()
            text.value=text.dataset.preset=value
            text.focus()
          })
        }
      }
    }
    const answer=k==='card'?field('Answer',record.answer,'textarea'):null
    const due=k==='task'?field('Due date and time (optional)',record.when,'datetime-local'):null
    if(k==='task')el('small','Reminders appear while Nomi is open.',dialog)
    if(k==='memory'||k==='instructions')el('small','Saved on this PC for normal local chats. Excluded from temporary chats, campus requests and cloud modes.',dialog)
    text.focus()
    const save=button(dialog,'Save',async()=>{
      if(!text.value.trim())return text.focus()
      if(answer&&!answer.value.trim())return answer.focus()
      if(save.disabled)return
      save.disabled=true
      try{
        await put({...record,text:text.value.trim(),answer:answer?.value.trim(),when:due?.value})
        if(!save.isConnected||!dialog.open)return
        dialog.close()
        back()
      }finally{save.disabled=false}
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
    if(k==='memory'){
      const active=list(k).filter(r=>!r.paused).length
      el('small',active+' active · Only preferences you save here are added to future local chats. Pausing or removing a preference leaves existing chat messages unchanged.',dialog)
    }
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
      if(k==='memory'){
        if(r.paused)el('small','Paused',row)
        button(actions,r.paused?'Resume':'Pause',async()=>{await put({...r,paused:!r.paused});browse(k)})
      }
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
    if(embeddings)button(actions,'Semantic search',async()=>{
      if(!q.value.trim())return q.focus()
      box.textContent='Checking local embedding model…'
      const term=q.value
      try{
        const ranked=await semantic(items,term,api)
        if(q.value===term)results(ranked)
      }catch{if(q.value===term)box.textContent='Embedding model unavailable. Use keyword search or install the configured Ollama embedding model.'}
    },'text-search')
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
  const timer=focusTimer({clock:document.querySelector('#clock'),dialog,modal,button,el,notice,render})
  const alerted=new Set()
  function tick(){
    timer.tick()
    for(const r of list('task')){
      const key=r.id+r.when
      if(!r.done&&r.when&&Date.parse(r.when)<=Date.now()&&!alerted.has(key)&&!dialog.open){
        alerted.add(key)
        notice('Task due · '+r.text)
        break
      }
    }
  }
  async function home(){
    await refresh()
    modal('Study desk')
    option('Daily briefing',briefing,'sunrise')
    for(const [k,symbol] of Object.entries({document:'library',task:'list-checks',card:'layers',memory:'brain',instructions:'settings-2'}))option(names[k]+' · '+list(k).length,()=>browse(k),symbol)
    option('Focus timer',timer.focus,'timer')
  }
  setInterval(tick,1000)
  refresh().then(tick)
  return {home,edit,briefing,memory:async()=>{await refresh();browse('memory')},focus:timer.focus,library:()=>browse('document'),setEvents:value=>{events=value}}
}
