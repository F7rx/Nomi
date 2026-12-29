// The desk: switch between chat and desk, choose which desk is open, and edit one.
// A desk is a folder with guides, prices and a lookup table, so everything here is data.
import {$,box,button,confirmStep,dialog,el,icon,iconButton,modal,notice,option,render,saveFile} from '../shared/dom.js'
import {api} from '../shared/api.js'
import {app,deskMode,present} from '../shared/state.js'
import {attachSample,hasDraft,input,setDraft,update} from '../chat/composer.js'
import {navigate} from '../chat/chats.js'
import {listen,stop} from '../voice/call.js'
import {openTrace} from './trace.js'
import {closeOnPhone} from '../shared/sidebar.js'

// ---- Mode --------------------------------------------------------------------------
// Drawn for Nomi, on a grid of 36 × 32.
const drawings={
  code:'M10 8L2 16L10 24M14 9L7 16L14 23M26 8L34 16L26 24M22 9L29 16L22 23M21 4L15 28',
  book:'M18 28C15 24 8 23 3 22V7C10 7 15 10 18 13C21 10 26 7 33 7V22Q23 23 18 28ZM18 13V28M6 4Q13 4 18 10Q23 4 30 4M7 11Q12 12 15 15M7 15Q12 16 15 19M21 15Q24 12 29 11M21 19Q24 16 29 15',
  text:'M5 5H31M5 9H26M5 13H31M5 17H21M5 21H17M5 25H13M22 20L29 27M29 20V27H22',
  layers:'M3 10L18 3L33 10L18 17ZM3 14L18 21L33 14M3 18L18 25L33 18M3 22L18 29L33 22',
  steps:'M4 27H12V20H20V13H28V6H34M4 31H15V23H23V16H31V9M4 22L9 14M7 13L9 14L9 17'
}
const chatIdeas=[
  ['Write code','code','Write a Python function that ','that '],
  ['Explain something','book','Explain in simple words: ',''],
  ['Improve a text','text','Improve this text and keep my style:\n',''],
  ['Compare options','layers','Compare these options in a table: ',''],
  ['Plan something','steps','Make a step-by-step plan for ','']
]
const questionIcon=text=>/how much|cost|price|pages?\b/i.test(text)?'calculator':/\d{3}|\border\b|ready/i.test(text)?'package-check':/open|close|when/i.test(text)?'clock':'message-circle'
export function showMode(){
  const desk=deskMode(),about=app.config.desk
  document.body.classList.toggle('desk',desk)
  for(const node of document.querySelectorAll('#modes button'))node.setAttribute('aria-pressed',String((node.dataset.mode==='desk')===desk))
  $('#modes').hidden=!about
  $('#deskName').textContent=about?.name??''
  $('#trace').hidden=!about
  $('#greeting').textContent=desk?about.name:app.current?.temporary?'Temporary chat':present?'Ask Nomi anything':'What can I help with?'
  $('#subtitle').textContent=desk?'Prices, orders and questions for '+about.role+', by voice or text.':app.current?.temporary?'It is not saved, and Nomi uses no memories here.':''
  const ideas=$('#ideas')
  ideas.replaceChildren()
  if(desk){
    for(const question of about.questions)button(ideas,question,()=>{if(free())setDraft(question)},questionIcon(question))
    if(about.samples.length&&app.config.speechModels?.length)button(ideas,'Play a recording',samples,'circle-play')
    if(about.photo?.sample&&app.config.vision)button(ideas,'Try a photo',()=>{if(free())attachSample('/samples/'+about.id+'/'+about.photo.sample,about.photo.sample,'What can you do about this?')},'image')
  }else for(const [label,drawing,text] of chatIdeas)button(ideas,label,()=>{if(free())setDraft(text)}).insertAdjacentHTML('afterbegin','<svg viewBox="0 0 36 32" aria-hidden="true"><path d="'+drawings[drawing]+'"/></svg>')
  for(const node of ideas.children)node.className='idea'
  render(ideas)
}
function free(){
  if(app.busy||app.listening){notice('Finish this turn first.');return false}
  if(hasDraft()){notice('Send or remove your draft first.');return false}
  return true
}
/** A chat belongs to one mode, so changing it opens a new chat. */
export function setMode(mode){
  if(mode===app.mode)return
  if(app.busy||app.listening)return notice('Finish this turn first.')
  const go=()=>{
    app.mode=mode
    showMode()
    update()
    input.focus()
    if(mode==='desk')api('prepare-desk',{}).catch(()=>notice('The desk could not start. Open “How it was answered” to try again.'))
  }
  if(app.current.messages.length)navigate(null,go)
  else{closeOnPhone();go()}
}

// ---- Recordings --------------------------------------------------------------------
function samples(){
  if(!free())return
  modal('Play a recording','menu')
  el('p','Nomi hears a synthetic voice, writes down what it said and answers aloud.',dialog)
  for(const {file,label} of app.config.desk.samples)option(label,()=>play(file),'circle-play')
}
async function play(name){
  stop()
  const controller=new AbortController(),player=new Audio()
  const turn=app.listening={label:'Playing sample',abort(){controller.abort();player.pause();player.removeAttribute('src')}}
  update()
  let url
  try{
    const response=await fetch('/samples/'+app.config.desk.id+'/'+name,{signal:controller.signal})
    if(!response.ok)throw Error()
    const file=new File([await response.blob()],name,{type:'audio/wav'})
    if(app.listening!==turn)return
    url=player.src=URL.createObjectURL(file)
    await new Promise((resolve,reject)=>{
      player.onended=resolve
      player.onerror=reject
      controller.signal.addEventListener('abort',resolve,{once:true})
      player.play().catch(reject)
    })
    if(app.listening!==turn||hasDraft())return
    app.listening=null
    listen(false,file)
  }catch{if(!controller.signal.aborted)notice('This recording could not be played.')}
  finally{
    if(app.listening===turn){app.listening=null;update()}
    if(url)URL.revokeObjectURL(url)
  }
}

// ---- Choosing ----------------------------------------------------------------------
async function use(id){
  try{
    const {desk}=await api('desk/use',{id})
    app.config.desk=desk
    if(app.current.messages.length&&app.mode==='desk')navigate(null)
    app.mode='desk'
    showMode()
    update()
    notice(desk.name+' is open.')
    return true
  }catch(error){notice(error.message);return false}
}
export async function deskPage(){
  modal('Desks','wide desks')
  el('p','A desk is a small business that Nomi answers for. It knows only what you give it: guides, prices and a list to look things up in.',dialog)
  const grid=box(dialog,'desk-grid')
  let state
  try{state=await api('desk')}catch{return el('p','Desks need the full setup. Close Nomi and open Start Nomi.cmd again.',grid)}
  for(const d of state.desks){
    const card=box(grid,'desk-choice','article'),open=d.id===state.active
    card.dataset.state=open?'active':''
    card.insertAdjacentHTML('beforeend','<span class="desk-icon">'+icon(d.icon)+'</span>')
    const copy=box(card,'desk-copy')
    el('strong',d.name,copy)
    el('small',d.error??(open?'Open now':d.own?d.original?'Changed by you':'Made by you':'Example'),copy)
    const row=box(card,'actions')
    button(row,open?'Ask it':'Open',async()=>{if(open||await use(d.id)){dialog.close();setMode('desk')}},open?'message-circle':'door-open').disabled=!!d.error
    button(row,'Edit',()=>edit(d.id),'pencil').disabled=!!d.error
    if(d.own)iconButton(row,d.original?'Go back to the original':'Remove',()=>confirmStep(d.original?{title:'Go back to the original '+d.name+'?',text:'Your changes to this desk are removed.',yes:'Go back',symbol:'rotate-ccw'}:{title:'Remove '+d.name+'?',text:'Its guides, prices and list are removed too.',yes:'Remove'},async()=>{
      try{const {desk}=await api('desk/remove',{id:d.id});app.config.desk=desk;showMode();update()}catch(error){notice(error.message)}
      deskPage()
    }),d.original?'rotate-ccw':'trash-2')
  }
  const foot=box(dialog,'actions')
  button(foot,'Import',load,'file-up')
  button(foot,'New desk',()=>editor(null,blank()),'plus').className='primary'
  render(dialog)
}
const blank=()=>({name:'',role:'',icon:'store',place:'the counter',timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,hours:Object.fromEntries(['Monday','Tuesday','Wednesday','Thursday','Friday'].map(d=>[d,['09:00','17:00']])),
  currency:{code:'USD',one:'dollar',many:'dollars',cents:'cents'},reference:{name:'order'},photo:null,handover:[],questions:[],samples:[],guides:[{name:'about-us',text:'# About us\n\n## Contact\nWrite here how people can reach you.\n'}],prices:[],lookup:[]})
function load(){
  const chooser=document.createElement('input')
  chooser.type='file'
  chooser.accept='.json,application/json'
  chooser.onchange=async()=>{
    try{
      const data=JSON.parse(await chooser.files[0].text())
      if(!data?.name)throw Error()
      editor(null,{...blank(),...data})
    }catch{notice('This is not a desk file from Nomi.')}
  }
  chooser.click()
}
async function edit(id){
  try{editor(id,await api('desk/open',{id}))}catch(error){notice(error.message)}
}

// ---- Editing -----------------------------------------------------------------------
const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
const icons=['store','coffee','printer','book-open','bike','scissors','wrench','dumbbell','flower-2','cake','shirt','stethoscope','car','hotel','laptop','paw-print']
function editor(id,desk){
  const {passages,own,id:_,...draft}=structuredClone(desk)
  let tab='basics',changed=false
  modal(id?draft.name:'New desk','wide editor')
  const tabs=box(dialog,'tabs'),page=box(dialog,'editor-page'),problem=box(dialog,'problem','p')
  problem.setAttribute('role','alert')
  problem.hidden=true
  const touch=()=>{changed=true;problem.hidden=true}
  const field=(parent,label,value,set,{area=false,hint='',place=''}={})=>{
    const wrap=box(parent,'field','label')
    el('span',label,wrap)
    const node=el(area?'textarea':'input','',wrap)
    node.value=value??''
    node.placeholder=place
    node.oninput=()=>{set(node.value);touch()}
    if(hint)el('small',hint,wrap)
    return node
  }
  /** A table in which every cell is an input. */
  function table(parent,rows,columns,add){
    const frame=box(parent,'table-scroll'),grid=el('table','',frame),head=el('tr','',el('thead','',grid)),body=el('tbody','',grid)
    for(const [,label] of columns)el('th',label,head)
    el('th','',head)
    function line(row){
      const tr=el('tr','',body)
      for(const [key,label,type] of columns){
        const cell=el('input','',el('td','',tr))
        cell.setAttribute('aria-label',label)
        cell.value=row[key]||''
        if(type){cell.type=type;cell.min=0;cell.step='any'}
        cell.oninput=()=>{row[key]=cell.value;touch()}
      }
      iconButton(el('td','',tr),'Remove this row',()=>{rows.splice(rows.indexOf(row),1);tr.remove();touch()},'x')
      render(tr)
      return tr
    }
    rows.forEach(line)
    button(parent,add,()=>{const row=Object.fromEntries(columns.map(([key])=>[key,'']));rows.push(row);line(row).querySelector('input').focus();touch()},'plus')
  }
  const pages={
    basics(){
      const two=box(page,'pair')
      field(two,'Name',draft.name,v=>{draft.name=v},{place:'Corner Café'})
      field(two,'What it is',draft.role,v=>{draft.role=v},{place:'a small neighbourhood café'})
      field(two,'Where people go for help',draft.place,v=>{draft.place=v},{place:'the counter'})
      field(two,'Time zone',draft.timezone,v=>{draft.timezone=v})
      const symbols=box(page,'icon-choice')
      symbols.setAttribute('role','group')
      symbols.setAttribute('aria-label','Picture')
      for(const name of new Set([draft.icon,...icons])){
        const node=iconButton(symbols,name.replaceAll('-',' '),()=>{draft.icon=name;touch();for(const b of symbols.children)b.setAttribute('aria-pressed',String(b===node))},name)
        node.setAttribute('aria-pressed',String(name===draft.icon))
      }
      el('h3','Opening hours',page)
      const hours=box(page,'hours')
      for(const day of days){
        const row=el('div','',hours),name=el('label',day,row),on=el('input','')
        on.type='checkbox'
        on.checked=!!draft.hours[day]
        name.prepend(on)
        const times=[0,1].map(i=>{
          const time=el('input','',row)
          time.type='time'
          time.setAttribute('aria-label',day+(i?' closes':' opens'))
          time.value=draft.hours[day]?.[i]??['09:00','17:00'][i]
          time.disabled=!on.checked
          return time
        })
        const keep=()=>{
          for(const t of times)t.disabled=!on.checked
          if(on.checked)draft.hours[day]=times.map(t=>t.value);else delete draft.hours[day]
          touch()
        }
        on.onchange=keep
        for(const t of times)t.onchange=keep
      }
      el('h3','First questions on the start page',page)
      field(page,'One per line, up to four',draft.questions.join('\n'),v=>{draft.questions=v.split('\n')},{area:true})
    },
    guides(){
      el('p','Write what people ask about, in plain sentences. Start each topic with “## ”. Nomi answers from these texts and says so when something is not in them.',page)
      const list=box(page,'guides')
      const card=guide=>{
        const wrap=box(list,'guide-card'),head=box(wrap,'guide-head')
        const name=el('input','',head)
        name.setAttribute('aria-label','Name of the guide')
        name.value=guide.name
        name.oninput=()=>{guide.name=name.value;touch()}
        iconButton(head,'Remove this guide',()=>{draft.guides.splice(draft.guides.indexOf(guide),1);wrap.remove();touch()},'trash-2')
        const text=el('textarea','',wrap)
        text.setAttribute('aria-label','Text of the guide')
        text.value=guide.text
        text.rows=Math.min(16,guide.text.split('\n').length+2)
        text.oninput=()=>{guide.text=text.value;touch()}
      }
      draft.guides.forEach(card)
      const add=(name,text)=>{const guide={name,text};draft.guides.push(guide);card(guide);render(list);touch()}
      const row=box(page,'actions left')
      button(row,'New guide',()=>add('guide-'+(draft.guides.length+1),'# Title\n\n## Topic\n'),'plus')
      button(row,'Add a file',async()=>{
        const chooser=document.createElement('input')
        chooser.type='file'
        chooser.accept='.md,.txt,.pdf,.docx'
        chooser.onchange=async()=>{
          try{
            const {extract}=await import('../chat/files.js'),file=await extract(chooser.files[0])
            add(file.name.replace(/\.\w+$/,''),file.pages.join('\n\n'))
          }catch(error){notice(error.message)}
        }
        chooser.click()
      },'file-up')
    },
    prices(){
      const {currency}=draft
      el('p','Code works out every total from this table, so a price is never made up. “Also called” holds other names, separated by semicolons.',page)
      const four=box(page,'pair four')
      field(four,'Currency',currency.code,v=>{currency.code=v},{place:'USD'})
      field(four,'One',currency.one,v=>{currency.one=v},{place:'dollar'})
      field(four,'Many',currency.many,v=>{currency.many=v},{place:'dollars'})
      field(four,'Small change',currency.cents,v=>{currency.cents=v},{place:'cents'})
      table(page,draft.prices,[['item','Item'],['option','Option'],['price','Price','number'],['discount_from','Discount from','number'],['discount_percent','Discount %','number'],['also','Also called']],'Add an item')
    },
    lookup(){
      el('p','Things people ask about by number, such as orders, bookings or repairs. Use made-up data unless Nomi runs only for you.',page)
      field(box(page,'pair'),'What the number belongs to',draft.reference.name,v=>{draft.reference.name=v},{place:'order'})
      table(page,draft.lookup,[['reference','Number'],['status','Status'],['note','Note to say']],'Add a row')
    },
    people(){
      el('p','Refunds, complaints, rule changes and requests for a person always go to your staff. Add other subjects that Nomi must not answer.',page)
      const list=box(page,'guides')
      const card=rule=>{
        const wrap=box(list,'guide-card')
        field(wrap,'When somebody says',rule.words.join(', '),v=>{rule.words=v.split(',').map(w=>w.trim())},{place:'allergy, allergic, nuts'})
        field(wrap,'Nomi answers',rule.say,v=>{rule.say=v},{place:'I’ve let the staff know. Please talk to them first.'})
        button(wrap,'Remove',()=>{draft.handover.splice(draft.handover.indexOf(rule),1);wrap.remove();touch()},'trash-2')
      }
      draft.handover.forEach(card)
      button(page,'Add a subject',()=>{const rule={words:[],say:''};draft.handover.push(rule);card(rule);render(list);touch()},'plus')
      el('h3','Photos',page)
      const two=box(page,'pair')
      field(two,'What a photo shows',draft.photo?.of??'',v=>{draft.photo=v.trim()?{problems:[],...draft.photo,of:v}:null},{place:'a printed page',hint:'Leave this empty if the desk needs no photos.'})
      field(two,'Problems to look for',draft.photo?.problems.join(', ')??'',v=>{if(draft.photo)draft.photo.problems=v.split(',').map(p=>p.trim())},{place:'streaks, blank, torn'})
    }
  }
  const names=[['basics','Basics','store'],['guides','Guides','book-open'],['prices','Prices','receipt-text'],['lookup','Look up','package-check'],['people','For people','user-round']]
  function show(next){
    tab=next
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.tab===tab))
    page.replaceChildren()
    pages[tab]()
    render(page)
    page.scrollTop=0
  }
  for(const [key,name,symbol] of names)button(tabs,name,()=>show(key),symbol).dataset.tab=key
  async function save(open){
    const next=id??(draft.name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'desk')
    try{
      if(!id&&(await api('desk')).desks.some(d=>d.id===next))throw Error('There is already a desk with this name.')
      const {desk}=await api('desk/save',{id:next,desk:draft})
      if(desk)app.config.desk=desk
      changed=false
      showMode()
      update()
      if(open){await use(next);dialog.close();setMode('desk')}else{deskPage();notice('Saved.')}
    }catch(error){problem.hidden=false;problem.textContent=error.message}
  }
  const foot=box(dialog,'actions')
  button(foot,'Back',()=>changed?confirmStep({title:'Leave without saving?',text:'Your changes to '+(draft.name||'this desk')+' are lost.',yes:'Leave',no:'Stay',symbol:'arrow-left'},deskPage):deskPage(),'arrow-left')
  button(foot,'Export',()=>saveFile('nomi-desk-'+(id??'new')+'.json',JSON.stringify(draft,null,2),'application/json'),'download')
  button(foot,'Save',()=>save(false),'check')
  button(foot,'Save and try it',()=>save(true),'message-circle').className='primary'
  show(tab)
  render(dialog)
}
export function startDesk(){
  for(const node of document.querySelectorAll('#modes button'))node.onclick=()=>setMode(node.dataset.mode)
  $('#desks').onclick=deskPage
  $('#trace').onclick=()=>openTrace()
}
