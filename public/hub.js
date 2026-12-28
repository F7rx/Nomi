// The model page. It shows what this computer can run, downloads what is missing
// and switches models. The server does the work, so a download survives a closed panel.
import {badge,logo,maker,tint} from './logos.js'
const fits={gpu:['Runs on your graphics card','zap'],shared:['Partly on the processor, slower','gauge'],cpu:['Runs on the processor','cpu'],no:['Too big for this computer','ban']}
const failures={401:'That key was not accepted.',402:'That account has no credit left.',403:'That key is not allowed to use this model.',404:'That model is no longer offered. Choose another one.',429:'That account reached its limit. Wait a little or use the local model.',private:'Nomi kept this question here because it looks personal. Use the local model for it.'}
export const cloudFailure=status=>failures[status]||'The cloud model did not answer. Check your connection, or switch to a local model.'
export const size=gb=>gb>=1?gb.toFixed(1)+' GB':Math.max(1,Math.round(gb*1000))+' MB'
export function remaining(job){
  if(!job.speed||!job.total)return ''
  const s=(job.total-job.done)/job.speed
  return s<50?'less than a minute left':s<5400?'about '+Math.max(1,Math.round(s/60))+' min left':'about '+Math.round(s/3600)+' h left'
}
// Speech runs at about 3.5 tokens a second.
export function pace(tokens){
  const times=tokens/3.5
  return times<1.2?'Slower than Nomi can speak. Try a smaller model.':times<4?'Keeps up with speech.':'About '+Math.round(times)+' times faster than speech.'
}
/** Dots carry the amount, like the halftone behind the page: full, half tone, empty. */
export function dotRow(total,full,half=0){
  return Array.from({length:total},(_,i)=>i<full?'full':i<full+half?'half':'empty')
}
const active=job=>['waiting','downloading','checking'].includes(job.status)

export function modelHub({config,state,engine,provider,prefs,voiceDesk,availableVoices,playbackLanguage,modal,dialog,button,el,render,notice,update,preview,preferences,onChange,onConfig,readAloud}){
  let data=null,tab='setups',panel=null,tray=null,timer=null,shape='',syncing=null,hero=null,busyWith='',shownError=''
  const typed={} // Text in progress survives a redraw. Keys are never stored here.
  const speeds=JSON.parse(localStorage.nomiSpeeds||'{}')
  const open_=()=>dialog.open&&!!panel?.isConnected
  async function call(path,body){
    const r=await fetch('/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    const out=await r.json().catch(()=>({}))
    if(!r.ok)throw Error(out.error||'Nomi did not answer. Check that it is still running.')
    return out
  }
  function sync(){
    return syncing??=(async()=>{
      const before=data
      data=await call('models')
      const {model,...rest}=data.config
      Object.assign(config,rest,{model,providers:data.providers.filter(p=>p.connected).map(({id,name,speech})=>({id,name,speech}))})
      if(data.hub!==false){
        const changed=engine.model!==model
        engine.model=model
        if(changed){onChange();if(model&&before&&!data.loading)notice(label(model)+' is ready.')}
      }
      if(engine.mode!=='local'&&!config.providers.some(p=>p.id===engine.provider))local()
      if(state.ear&&!config.providers.some(p=>p.id===state.ear))state.ear=''
      for(const job of data.jobs??[]){
        const was=before?.jobs?.find(j=>j.id===job.id)
        if(was&&was.status!==job.status&&job.status==='done')notice(job.name+' downloaded.')
        if(was&&was.status!==job.status&&job.status==='failed')notice(job.error)
      }
      if(data.error&&data.error!==shownError&&before)notice(data.error)
      shownError=data.error
      onConfig()
      draw()
    })().catch(()=>{}).finally(()=>{
      syncing=null
      clearTimeout(timer)
      const moving=data?.loading||data?.jobs?.some(active)
      if(moving||open_())timer=setTimeout(sync,moving?600:4000)
    })
  }
  const label=id=>data?.installed?.find(m=>m.id===id)?.name||id
  function local(){engine.mode='local';state.consent=false;onChange()}
  /** Run one action, show its problem in plain words and redraw. */
  async function act(work,name=''){
    if(busyWith)return
    busyWith=name||'work';draw(true)
    try{await work()}catch(e){notice(e.message)}
    finally{busyWith='';if(name==='test')draw(true)}
    await syncing
    await sync()
    draw(true)
  }

  // Building blocks
  const box=(parent,className,tag='div',text='')=>{const node=el(tag,text,parent);node.className=className;return node}
  const glyph=(parent,name)=>{const i=document.createElement('i');i.dataset.lucide=name;parent.prepend(i);return i}
  function dots(parent,kinds,title){
    const row=box(parent,'dots','span')
    row.role='img';row.ariaLabel=title
    kinds.forEach((k,i)=>{const d=document.createElement('i');d.className=k;d.style.setProperty('--n',i);row.append(d)})
    return row
  }
  /** A tile with the maker's logo, or a plain icon when there is no logo to show. */
  function mark(parent,name,fallback='box',className='maker'){
    const id=maker(name),tile=box(parent,className,'span')
    tile.innerHTML=logo(id)
    if(!id)glyph(tile,fallback)
    if(tint(id))parent.style.setProperty('--brand',tint(id))
    return tile
  }
  const spec=(parent,name,value,text)=>{const s=box(parent,'spec','span');el('b',value,s);s.append(' '+text);glyph(s,name)}
  function fitTag(parent,fit){
    const tag=box(parent,'fit','span',fits[fit][0])
    tag.dataset.fit=fit
    glyph(tag,fits[fit][1])
  }
  const heading=(text,note)=>{const h=box(panel,'hub-heading');el('h3',text,h);if(note)el('small',note,h);return h}
  const link=(parent,text,url)=>{const a=el('a',text,parent);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}

  function machine(){
    const m=data.machine,card=box(panel,'machine'),name=m.gpu||m.cpu
    const id=maker(name),brand=box(card,'machine-logo')
    brand.innerHTML=badge(id)
    if(!id)glyph(brand,'cpu')
    if(tint(id))card.style.setProperty('--brand',tint(id))
    const copy=box(card,'machine-copy')
    el('small','This computer',copy)
    el('strong',m.gpu?m.gpu.replace(/^(NVIDIA|AMD|Intel(?:\(R\))?)\s+/,''):m.cpu.replace(/\s+\d+-Core Processor|\(R\)|\(TM\)/g,''),copy)
    const specs=box(copy,'specs')
    if(m.vram)spec(specs,'gauge',Math.round(m.vram)+' GB','graphics memory')
    spec(specs,'memory-stick',m.ram+' GB','memory')
    if(Number.isFinite(m.free))spec(specs,'hard-drive',size(m.free),'free')
    if(m.gpu&&m.cpu){
      const s=box(specs,'spec','span'),id=maker(m.cpu)
      s.innerHTML=logo(id);if(!id)glyph(s,'cpu')
      s.append(m.cpu.replace(/\s+\d+-Core Processor|\(R\)|\(TM\)|^(?:AMD|Intel)\S*\s+|\s+CPU\b.*|\s+@.*/g,'').trim())
    }
    if(!data.ollama)el('small','The graphics card is checked once Ollama is installed.',copy)
    const pool=m.vram||m.ram,used=data.placement?.model===data.current?(m.vram?data.placement.gpuMiB:data.placement.loadedMiB)/1024:0
    const meter=box(card,'machine-meter'),count=48
    const other=m.vram?.8:5
    dots(meter,dotRow(count,Math.round(used/pool*count),Math.round(other/pool*count)),used.toFixed(1)+' of '+Math.round(pool)+' GB in use')
    el('small',used?label(data.current)+' uses '+used.toFixed(1)+' of '+Math.round(pool)+' GB':data.current?'The model is not loaded yet':'Each dot is '+(pool/count*1000).toFixed(0)+' MB of '+(m.vram?'graphics ':'')+'memory',meter)
  }
  function noOllama(){
    const card=box(panel,'hub-empty')
    glyph(card,'package-open')
    el('strong','Ollama is missing',card)
    el('p','Ollama runs models on this computer. It is free. Install it, then come back and press Check again. You can also use an API key instead.',card)
    const row=box(card,'hub-row')
    const get=link(row,'Get Ollama','https://ollama.com/download');get.className='solid'
    button(row,'Check again',()=>act(()=>call('models/retry',{}),'retry'),'refresh-cw')
    button(row,'Use an API key',()=>show('keys'),'key-round')
  }

  const views={
    setups(){
      if(data.hub===false)return el('p','Start Nomi with its launcher to manage local models. API keys still work here.',panel)
      if(!data.ollama)noOllama()
      machine()
      heading('Pick a setup','Each one combines a chat model, a listener and a voice.')
      const grid=box(panel,'setup-grid'),m=data.machine,pool=m.vram||Math.max(4,m.ram-5)
      for(const s of data.setups){
        const best=s.id===data.recommend,card=box(grid,'setup-card','article')
        card.dataset.state=s.active?'active':s.fit==='no'?'no':''
        mark(card,s.chatName,'brain','ghost')
        const top=box(card,'setup-top')
        el('strong',s.name,top)
        if(s.active)box(top,'badge','span','In use');else if(best)box(top,'badge','span','Best for this PC')
        el('small',s.for,card)
        const parts=box(card,'setup-parts','ul')
        for(const [i,text] of [['brain',s.chatName],['ear',s.speechName],['volume-2',s.voiceName]]){
          const li=el('li',text,parts),id=maker(text)
          if(id)li.insertAdjacentHTML('afterbegin',logo(id));else glyph(li,i)
        }
        dots(card,dotRow(24,Math.min(24,Math.max(1,Math.round(s.memory/pool*24)))),'Needs '+s.memory+' GB of '+Math.round(pool)+' GB')
        fitTag(card,s.fit)
        const job=data.jobs.find(j=>active(j)&&[s.chat,s.speech,s.voice].includes(j.target)),loading=data.loading===s.chat
        const go=button(card,loading?'Loading…':job?'Downloading…':s.active?'Selected':s.ready?'Use this setup':'Download '+size(s.download),()=>act(async()=>{
          await call('models/setup',{name:s.id})
          voiceDesk.choose(s.speech)
          prefs.voiceName=s.voice==='kokoro'?'Kokoro · Heart':'Piper · Lessac (fast)'
          local()
        },'setup:'+s.id),loading||job?'loader-circle':s.active?'check':s.ready?'arrow-right':'download')
        go.classList.toggle('primary',best&&!s.active)
        go.disabled=!!busyWith||loading||!!job||s.active||s.fit==='no'||!data.ollama
        if(loading||job)go.classList.add('turning')
      }
      const cloud=box(grid,'setup-card cloud','article')
      cloud.dataset.state=engine.mode==='cloud'?'active':''
      const top=box(cloud,'setup-top');el('strong','Cloud',top)
      if(engine.mode==='cloud')box(top,'badge','span','In use');else if(data.recommend==='cloud')box(top,'badge','span','Best for this PC')
      el('small','Any computer with internet and an API key',cloud)
      const parts=box(cloud,'setup-parts','ul'),row=box(cloud,'logo-row')
      cloud.insertBefore(row,parts)
      for(const id of ['gemini','openai','groq','openrouter'])mark(row,id)
      row.style.removeProperty('--brand')
      for(const [i,text] of [['cloud','Gemini, OpenAI, Groq or OpenRouter'],['ear','Whisper on this computer'],['volume-2','Piper on this computer']])glyph(el('li',text,parts),i)
      el('small','Your questions leave this computer. Use fictional data only.',cloud)
      button(cloud,config.providers.length?'Choose a cloud model':'Add an API key',()=>show('keys'),'key-round')
    },
    chat(){
      if(data.hub===false)return el('p','Start Nomi with its launcher to manage local models.',panel)
      if(!data.ollama)noOllama()
      const row=(m,parent)=>{
        const card=box(parent,'model-row','article')
        card.dataset.state=m.id===data.current&&engine.mode!=='cloud'?'active':''
        mark(card,m.id)
        const copy=box(card,'model-copy')
        el('strong',m.name,copy)
        el('small',[m.id!==m.name&&m.id,m.parameters,size(m.gb)].filter(Boolean).join(' · '),copy)
        const tags=box(copy,'tags')
        if(m.note)copy.insertBefore(el('small',m.note),tags)
        fitTag(tags,m.fit)
        if(m.tools)box(tags,'tag','span','Print desk')
        if(m.sees)box(tags,'tag','span','Photos')
        if(m.tools===false)box(tags,'tag warn','span','Chat only, no desk tools')
        return card
      }
      const own=data.installed.filter(m=>!m.library),library=data.installed.filter(m=>m.library)
      heading('On this computer',own.length?'Private and free. The choice is kept for next time.':'No chat model yet. Pick one below.')
      const list=box(panel,'model-list')
      const useButton=(card,m)=>{
        const now=m.id===data.current,loading=data.loading===m.id||busyWith==='use:'+m.id
        const b=button(card,loading?'Loading…':now&&engine.mode!=='cloud'?'In use':'Use',()=>act(async()=>{if(!now)await call('models/use',{name:m.id});local()},'use:'+m.id),loading?'loader-circle':now?'check':'arrow-right')
        b.disabled=!!busyWith||!!data.loading||now&&engine.mode!=='cloud'
        b.classList.toggle('turning',loading)
      }
      for(const m of own){
        const card=row(m,list),speed=speeds[m.id]
        if(m.id===data.current){
          const test=button(card,busyWith==='test'?'Measuring…':'Test speed',()=>act(async()=>{
            const r=await call('models/test',{})
            speeds[r.model]=r.tokensPerSecond;localStorage.nomiSpeeds=JSON.stringify(speeds)
          },'test'),busyWith==='test'?'loader-circle':'gauge')
          test.disabled=!!busyWith
          test.classList.toggle('turning',busyWith==='test')
        }
        useButton(card,m)
        if(speed){
          const meter=box(card,'speed')
          dots(meter,dotRow(40,Math.min(40,Math.max(1,Math.round(speed/2.5)))),speed+' tokens a second')
          el('small',speed+' tokens a second. '+pace(speed),meter)
        }
      }
      if(library.length){
        const fold=el('details','',panel)
        fold.open=!!typed.library||library.some(m=>m.id===data.current)
        fold.ontoggle=()=>{typed.library=fold.open}
        el('summary',library.length+(library.length===1?' more model':' more models')+' in your Ollama folder',fold)
        el('small','Downloaded for other apps. Nomi can use them where they are.',fold)
        const more=box(fold,'model-list')
        for(const m of library)useButton(row(m,more),m)
      }
      const downloadable=data.suggested.filter(m=>!m.installed)
      if(downloadable.length){
        heading('Suggested downloads','Chosen for Nomi, smallest first.')
        const more=box(panel,'model-list')
        for(const m of downloadable){
          const card=row({...m,tools:true},more),job=data.jobs.find(j=>active(j)&&j.target===m.id)
          const b=button(card,job?'Downloading…':'Download',()=>act(()=>call('models/pull',{name:m.id})),job?'loader-circle':'download')
          b.disabled=!!busyWith||!!job||!data.ollama||m.fit==='no'
          b.classList.toggle('turning',!!job)
        }
      }
      heading('Any other model','Type a name from the Ollama library, such as llama3.2:3b. The print desk needs a model with tool support.')
      const form=box(panel,'hub-row grow','form')
      const field=el('input','',form)
      Object.assign(field,{placeholder:'model:size',ariaLabel:'Ollama model name',autocomplete:'off',spellcheck:false,value:typed.model||''})
      field.oninput=()=>{typed.model=field.value}
      button(form,'Download',()=>{},'download').type='submit'
      form.onsubmit=e=>{e.preventDefault();if(field.value.trim())act(async()=>{await call('models/pull',{name:field.value.trim()});typed.model=''})}
      link(form,'Browse','https://ollama.com/search?c=tools').className='plain'
    },
    voice(){
      heading('Listening','Turns your speech into text.')
      const ears=box(panel,'model-list pair')
      const ear=(title,note,on,choose,sample)=>{
        const card=box(ears,'model-row pick','article');card.dataset.state=on?'active':''
        mark(card,title,'ear')
        const copy=box(card,'model-copy');el('strong',title,copy);el('small',note,copy)
        const b=button(card,on?'In use':sample||'Use',choose,on?'check':sample?'download':'arrow-right');b.disabled=on||!!busyWith
        return b
      }
      const packs=data.speech??[],have=packs.filter(p=>p.installed)
      const pickEar=id=>()=>{state.ear='';voiceDesk.choose(id);draw(true)}
      if(have.length)ear('Recommended','Picks the best installed listener for each language',!state.ear&&(voiceDesk.chosen==='recommended'||!voiceDesk.chosen),pickEar('recommended'))
      for(const p of have)ear(p.name,p.note+' · on this computer',!state.ear&&voiceDesk.chosen===p.id,pickEar(p.id))
      for(const p of config.providers.filter(p=>p.speech))ear(p.name+' cloud','Sends each recording you make to '+p.name+' · this tab only',state.ear===p.id,()=>{
        dialog.classList.remove('hub')
        modal('Send recordings to '+p.name+'?')
        el('p','While this is on, every question you dictate in this tab is sent to '+p.name+' as audio. Hey Nomi and interruptions keep using this computer. Use fictional data only.',dialog)
        button(dialog,'Turn on for this tab',()=>{state.ear=p.id;open('voice')},'cloud').className='primary'
        button(dialog,'Keep it on this computer',()=>open('voice'),'arrow-left')
        render()
      })
      const packRow=p=>{
        const job=data.jobs?.find(j=>active(j)&&j.target===p.id)
        const b=ear(p.name,p.note+' · '+size(p.bytes/1e9),false,()=>act(()=>call('models/pack',{name:p.id})),job?'Downloading…':'Download')
        b.disabled=!!busyWith||!!job
      }
      packs.filter(p=>!p.installed).forEach(packRow)
      const lang=playbackLanguage(),choices=availableVoices(lang)
      heading('Speaking','Every voice runs on this computer. Press play to compare.')
      const voices=box(panel,'voice-grid')
      const chosen=choices.find(v=>v.name===prefs.voiceName)||choices[0]
      choices.slice(0,8).forEach((v,n)=>{
        const card=box(voices,'voice-card'),on=v===chosen
        card.dataset.state=on?'active':''
        const pick=button(card,'',()=>{prefs.voiceName=v.name;draw(true)},on?'circle-check':'circle')
        const [family,...rest]=v.name.split(' · ')
        el('strong',rest.join(' · ')||family,pick)
        el('small',rest.length?family:'System voice',pick)
        pick.setAttribute('aria-pressed',String(on))
        const wave=box(card,'mini-wave','span');wave.ariaHidden='true'
        for(let i=0;i<18;i++){const bar=document.createElement('i');bar.style.setProperty('--h',(.25+.75*Math.abs(Math.sin(i*1.7+n*2.3)*Math.cos(i*.6+n))).toFixed(2));bar.style.setProperty('--n',i);wave.append(bar)}
        const play=button(card,'',()=>{
          prefs.voiceName=v.name
          draw(true)
          panel.querySelectorAll('.voice-card')[n]?.classList.add('playing')
          preview(lang==='fr-FR'?'Bonjour, je suis Nomi. Comment puis-je vous aider ?':lang==='ar-MA'?'سلام، كيفاش نقدر نعاونك؟':lang==='ar'?'مرحبًا، كيف يمكنني مساعدتك؟':'Hello, I am Nomi. How can I help you today?')
        },'play')
        play.ariaLabel='Play '+v.name;play.title='Play a sample'
      })
      if(!choices.length)el('small','No voice for this language yet. Download one below or change the speech language.',panel)
      const missing=(data.voices??[]).filter(p=>!p.installed)
      if(missing.length){
        const more=box(panel,'model-list')
        for(const p of missing){
          const card=box(more,'model-row','article'),copy=box(card,'model-copy'),job=data.jobs?.find(j=>active(j)&&j.target===p.id)
          el('strong',p.name,copy);el('small',p.note+' · '+size(p.bytes/1e9),copy)
          button(card,job?'Downloading…':'Download',()=>act(()=>call('models/pack',{name:p.id})),'download').disabled=!!busyWith||!!job
        }
      }
      const options=box(panel,'hub-options')
      const toggle=(text,value,change,note)=>{
        const l=el('label','',options),copy=el('span',text,l),c=el('input','',l)
        c.type='checkbox';c.checked=value;c.onchange=()=>change(c.checked)
        if(note)el('small',note,copy)
        return c
      }
      toggle('Read replies aloud',readAloud.get(),readAloud.set)
      toggle(config.wakeWord?'Use the separate wake companion':'Listen for the wake companion',state.external,v=>{state.external=v;if(v)notice('Wake companion enabled in this tab. Escape disables it.')},config.wakeWord?'The Python program from docs/wake.md. The Hey Jarvis button in the sidebar does the same without it.':'Optional. Say “Hey Jarvis” and wait for Listening.').disabled=engine.mode!=='local'
      button(options,'Voice preferences',()=>{dialog.close();preferences()},'sliders-horizontal')
    },
    keys(){
      heading('Use a cloud model with your own key','Nomi tests the key first. It stays on this computer and is only sent to its provider.')
      const grid=box(panel,'key-grid')
      for(const p of data.providers){
        const card=box(grid,'key-card','article'),on=p.connected,used=engine.mode!=='local'&&engine.provider===p.id
        card.dataset.state=used?'active':''
        const top=box(card,'setup-top')
        mark(top,p.id);el('strong',p.name,top)
        card.style.setProperty('--brand',tint(maker(p.id))||'var(--ink)')
        box(top,'badge'+(on?'':' quiet'),'span',used?'In use':on?'Connected':p.speech?'Chat and listening':'Chat')
        if(!on){
          const form=el('form','',card)
          const field=el('input','',form)
          Object.assign(field,{type:'password',placeholder:'Paste your '+p.name+' key',ariaLabel:p.name+' API key',autocomplete:'off',spellcheck:false})
          const keep=el('label','',form),check=el('input','',keep)
          check.type='checkbox'
          keep.append('Remember on this computer')
          keep.title='Windows encrypts the key for your account'
          const line=box(form,'hub-row'),b=button(line,busyWith==='key:'+p.id?'Checking…':'Connect',()=>{},'plug');b.type='submit';b.disabled=!!busyWith
          link(line,'Get a key',p.page).className='plain'
          form.onsubmit=e=>{
            e.preventDefault()
            const key=field.value,remember=check.checked
            if(!key.trim())return field.focus()
            act(async()=>{
              const r=await call('keys',{provider:p.id,key,remember}).catch(e=>{throw Error({'Key rejected':p.name+' did not accept that key.','Invalid key':'That does not look like a complete key.',Offline:'Could not reach '+p.name+'. Check your connection.'}[e.message]||e.message)})
              notice(p.name+' connected.'+(remember&&!r.remembered?' Windows could not save the key, so it lasts until Nomi closes.':''))
            },'key:'+p.id)
          }
          continue
        }
        if(!p.models){
          el('small','Loading models…',card)
          if(!p.asked&&!busyWith){p.asked=true;call('keys/models',{provider:p.id}).then(sync).catch(e=>{notice(p.name+': '+e.message)})}
        }else{
          const l=el('label','Model',card),menu=el('select','',l)
          for(const name of p.models)el('option',name,menu).value=name
          menu.value=used&&p.models.includes(engine.cloudModel)?engine.cloudModel:typed[p.id]||p.models[0]||''
          const apply=mode=>{Object.assign(engine,{mode,provider:p.id,cloudModel:menu.value});state.consent=false;if(mode==='cloud')state.external=false;onChange();draw(true);notice(mode==='cloud'?p.name+' will answer. You confirm the first question.':p.name+' steps in only if the local model fails.')}
          menu.onchange=()=>{typed[p.id]=menu.value;if(used)apply(engine.mode)}
          const row=box(card,'hub-row')
          const answer=button(row,'Always use',()=>apply('cloud'),'cloud');answer.setAttribute('aria-pressed',String(used&&engine.mode==='cloud'))
          const backup=button(row,'Only as backup',()=>apply('backup'),'life-buoy');backup.setAttribute('aria-pressed',String(used&&engine.mode==='backup'));backup.disabled=!data.current
        }
        const row=box(card,'hub-row small')
        el('small',p.remembered?'Saved, encrypted by Windows':'Kept until Nomi closes',row)
        button(row,'Remove key',()=>act(()=>call('keys/forget',{provider:p.id})),'trash-2')
      }
      if(engine.mode!=='local'&&!config.hybrid)button(panel,'Go back to the model on this computer',()=>{local();draw(true)},'laptop').className='wide-button'
      const note=box(panel,'hub-note')
      glyph(note,'shield')
      el('span','A cloud model sees your question, matching guide passages and tool results. Photos, notes and saved chats never go. Use fictional data only. Provider prices apply.',note)
    }
  }
  function progress(){
    const jobs=(data?.jobs??[]).filter(active),job=jobs.find(j=>j.status!=='waiting')??jobs[0]
    const pill=document.querySelector('#model')
    pill.classList.toggle('downloading',!!job||!!data?.loading)
    if(job)pill.style.setProperty('--done',(job.total?job.done/job.total:0).toFixed(3))
    if(!tray?.isConnected)return
    tray.hidden=!job
    if(!job)return
    const part=job.total?Math.min(1,job.done/job.total):0
    if(tray.dataset.job!==String(job.id)){
      tray.replaceChildren();tray.dataset.job=job.id
      const copy=box(tray,'tray-copy');el('strong','',copy);el('small','',copy)
      dots(tray,dotRow(50,0),'')
      const b=button(tray,'Cancel',()=>call('models/cancel',{id:job.id}).then(sync),'x');b.title='Finished parts are kept for next time'
      render(tray)
    }
    tray.querySelector('strong').textContent=(job.status==='checking'?'Checking ':'Downloading ')+job.name
    tray.querySelector('small').textContent=[Math.floor(part*100)+'%',size(job.done/1e9)+' of '+size(job.total/1e9),job.speed&&size(job.speed/1e9)+'/s',remaining(job),jobs.length>1&&(jobs.length-1)+' more waiting'].filter(Boolean).join(' · ')
    tray.querySelector('.dots').ariaLabel=Math.floor(part*100)+' percent'
    tray.querySelectorAll('.dots i').forEach((d,i)=>{const f=part*50-i;d.className=f>=1?'full':f>0?'half':'empty'})
  }
  function draw(force=false){
    progress()
    welcome()
    if(!open_()||!data)return
    // Redraw only when something visible changed, so a click never lands on a moving button.
    const {jobs=[],machine:m,...still}=data
    const next=JSON.stringify([tab,busyWith,engine,state.ear,voiceDesk.chosen,prefs.voiceName,still,jobs.map(j=>[j.id,j.status])])
    if(!force&&next===shape)return
    const entering=panel.dataset.tab!==tab,focus=panel.contains(document.activeElement)&&document.activeElement.type==='password'
    if(focus&&!entering&&!force)return // Never wipe a key while someone is pasting it.
    shape=next
    const top=panel.scrollTop
    panel.replaceChildren()
    panel.dataset.tab=tab
    panel.classList.toggle('entering',entering)
    views[tab]()
    render(panel)
    panel.scrollTop=entering?0:top
  }
  const tabs=[['setups','Setups','layout-grid'],['chat','Chat model','brain'],['voice','Voice','audio-lines'],['keys','API keys','key-round']]
  function show(id){
    tab=id
    const i=tabs.findIndex(t=>t[0]===id),bar=dialog.querySelector('.hub-tabs')
    bar.style.setProperty('--at',i)
    bar.querySelectorAll('button').forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
    draw()
  }
  function open(id){
    modal('Models')
    dialog.classList.add('hub')
    dialog.addEventListener('close',()=>dialog.classList.remove('hub'),{once:true})
    const bar=box(dialog,'hub-tabs')
    for(const [key,name,i] of tabs)button(bar,name,()=>show(key),i)
    panel=box(dialog,'hub-panel')
    tray=box(dialog,'hub-tray');tray.hidden=true
    shape=''
    if(!data)el('p','Checking this computer…',panel)
    show(id||(engine.mode==='cloud'?'keys':'setups'))
    render()
    sync()
  }
  /** First run: the welcome screen offers one good choice instead of an empty chat. */
  function welcome(node=hero){
    hero=node
    if(!hero)return
    const need=data&&data.hub!==false&&!data.current&&engine.mode!=='cloud'
    hero.hidden=!need
    document.body.classList.toggle('needs-model',!!need)
    if(!need){hero.dataset.shape='';return}
    const s=data.setups.find(s=>s.id===data.recommend),job=data.jobs.find(active)
    const next=[data.ollama,s?.id,s?.ready,!!job,data.loading].join()
    if(hero.dataset.shape!==next){
      hero.dataset.shape=next
      hero.replaceChildren()
      el('strong',data.loading?'Starting '+label(data.loading):job?'Getting Nomi ready':data.ollama?'Nomi needs a model to think with':'One more thing to install',hero)
      el('p',data.loading?'This takes a few seconds.':job?'You can keep this page open or come back later.':!data.ollama?'Ollama runs models on this computer for free. Or use your own API key.':s?'For this computer we suggest '+s.chatName+'. It runs here, privately and for free.':'This computer is small for a local model. A cloud model with your own key works well.',hero)
      if(job)dots(hero,dotRow(40,0),'')
      const row=box(hero,'hub-row')
      if(data.loading||job)button(row,'Details',()=>open('setups'),'list')
      else{
        if(!data.ollama)link(row,'Get Ollama','https://ollama.com/download').className='solid'
        else if(s)button(row,s.ready?'Use '+s.chatName:'Download '+size(s.download),()=>act(async()=>{await call('models/setup',{name:s.id});voiceDesk.choose(s.speech)}),s.ready?'arrow-right':'download').className='primary'
        if(!data.ollama)button(row,'Check again',()=>act(()=>call('models/retry',{})),'refresh-cw')
        button(row,'Use an API key',()=>open('keys'),'key-round')
        if(data.ollama)button(row,'See all options',()=>open('setups'),'layout-grid')
      }
      render(hero)
    }
    if(job){
      const part=job.total?job.done/job.total:0
      hero.querySelector('p').textContent=job.name+' · '+[Math.floor(part*100)+'%',remaining(job)].filter(Boolean).join(' · ')
      hero.querySelectorAll('.dots i').forEach((d,i)=>{const f=part*40-i;d.className=f>=1?'full':f>0?'half':'empty'})
    }
  }
  return {open,sync,welcome}
}
