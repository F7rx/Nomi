// The panel on the right: how the last answer was made, step by step, and the staff queue.
import {box,button,copyText,dialog,el,glyph,modal,render} from '../shared/dom.js'
import {api} from '../shared/api.js'
import {app} from '../shared/state.js'
import {elapsed,flowState,measured,traceState} from './trace-facts.js'

let turn={},view='trace',page=null,drawn=null
// On a laptop the editor is shared beside the page. See src/launcher/laptop.mjs.
const editorUrl=()=>(location.protocol==='https:'?'https://'+location.hostname+':8443':'http://127.0.0.1:'+(5689+Number(location.port||13219)-13219))+'/workflow/NomiDesk01'

function fold(parent,title,symbol,note,fill){
  const details=box(parent,'fold','details'),line=el('summary','',details)
  details.dataset.name=title
  glyph(line,symbol)
  el('span',title,line)
  el('small',note,line)
  fill(box(details,'fold-body'))
  return details
}
const code=(parent,value)=>el('pre',typeof value==='string'?value:JSON.stringify(value,null,2),parent)
function drawTrace(){
  const {service,stats={},pending,error}=turn,trace=traceState(turn)
  const head=box(page,'trace-head')
  el('strong',trace.status,head)
  el('span',[trace.route,trace.model,trace.fallback&&'backup'].filter(Boolean).join(' · '),head)
  if(!service&&!pending&&!measured(trace.total)){
    const empty=box(page,'empty')
    glyph(empty,'route')
    el('p',app.config.desk?'Ask '+app.config.desk.name+' something. Every step of the answer shows up here: the rules, the guides, the tools and the final check.':'Ask something to see how the answer was made.',empty)
    return
  }
  if(error)el('p','This answer is not complete. Try the question again.',page)
  const flow=flowState(turn)
  if(flow){
    const strip=box(page,'flow'+(flow.wait?' wait':drawn!==service?' play':''))
    strip.setAttribute('role','img')
    strip.setAttribute('aria-label',flow.wait?'The workflow is running':'Steps used: '+flow.nodes.filter(n=>n.on).map(n=>n.name).join(', '))
    flow.nodes.forEach(({name,on,icon:symbol},i)=>{
      const node=box(strip,'node')
      node.style.setProperty('--i',i)
      if(on)node.dataset.on=on
      const dot=el('b','',node)
      if(symbol)glyph(dot,symbol)
      el('span',name,node)
    })
  }
  const numbers=box(page,'times')
  for(const [label,value] of [service?['Workflow',trace.workflow]:['Whole answer',trace.total],['First text',trace.first],['First sound',trace.audio]]){
    const cell=el('div','',numbers)
    el('small',label,cell)
    el('strong',elapsed(value),cell)
  }
  const chart=box(page,'stages'),longest=Math.max(1,...trace.stages.map(s=>s[3]).filter(measured))
  for(const [symbol,title,label,ms] of trace.stages){
    if(!measured(ms)&&!service)continue
    const row=el('div','',chart)
    glyph(row,symbol)
    const name=el('div',title,row)
    if(label)el('small',label,name)
    const track=el('div','',name)
    if(measured(ms))el('i','',track).style.width=ms/longest*100+'%'
    el('span',elapsed(ms),row)
  }
  if(!service)return
  const list=box(page,'folds')
  if(service.guardrail)fold(list,'Rule','shield','Decided before the model',body=>{el('p',service.guardrail.reason,body);el('p','Plain code made this decision, so no wording can talk Nomi out of it.',body)}).open=true
  const steps=service.steps?.length?service.steps:service.tool?[service.tool]:[]
  if(steps.length)fold(list,'Tools','wrench',steps.map(s=>s.name).join(' → '),body=>{for(const {name,input,output} of steps){el('strong',name,body);code(body,{input,output})}})
  if(service.source||service.ranking?.length)fold(list,'Guides','book-open',service.source?.file??'None used',body=>{
    if(service.source){el('strong',service.source.heading,body);el('p',service.source.text,body)}
    for(const {id,score} of service.ranking??[]){
      const hit=box(body,'hit')
      el('span',id+(service.source?.id===id?' · used':''),hit)
      el('b',Number.isFinite(score)?score.toFixed(3):'—',hit)
    }
    if(measured(service.grounding?.threshold))el('small','Similarity of meaning plus shared words. Passages below '+service.grounding.threshold+' are ignored.',body)
  })
  if(service.grounding){
    const {status,score,reason,draft,trimmed}=service.grounding
    fold(list,'Check','shield-check',{tool:'Matches the tool',cited:'Matches the guide',corrected:'Corrected',unsupported:'Declined',handoff:'Not needed',clarify:'Asked back',photo:'Matches the photo',chat:'Small talk'}[status]??status,body=>{
      if(measured(score))el('strong',Math.round(score*100)+'% of the wording is in the guide',body)
      el('p',reason||'Every number in the answer comes from the question, a tool or a guide.',body)
      if(trimmed)el('small',trimmed+' unsupported '+(trimmed===1?'sentence was':'sentences were')+' removed.',body)
      if(draft){el('strong','Rejected draft',body);code(body,draft)}
    })
  }
  fold(list,'Memory','messages-square',(service.memory??0)+' of 4 turns',body=>{
    if(Number.isInteger(service.historyUsed))el('p',service.historyUsed+' earlier '+(service.historyUsed===1?'turn was':'turns were')+' used for this answer.',body)
    el('p','The desk remembers the last four turns of this chat. A new chat starts empty.',body)
  })
}
async function drawQueue(){
  const mine=page
  el('p','What your staff would see. A rule or the agent opened each ticket.',mine)
  let tickets
  try{tickets=await api('tickets')}catch{tickets=null}
  if(mine!==page||view!=='queue')return
  const list=box(mine,'tickets')
  if(!tickets?.length){
    const empty=box(list,'empty')
    glyph(empty,'inbox')
    el('p',tickets?'No tickets yet. Report a problem to the desk, or ask for a person.':'The queue is not available right now.',empty)
  }
  for(const t of tickets??[]){
    const card=box(list,'staff-ticket')
    card.dataset.status=t.status
    const head=el('div','',card)
    el('strong',t.id+' · '+t.category.replaceAll('_',' '),head)
    el('small',t.status==='resolved'?'Done':t.priority==='high'?'High priority':'Open',head)
    el('p',t.summary,card)
    const foot=el('div','',card)
    el('small',[t.desk,t.reference&&'number '+t.reference,new Date(t.created).toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})].filter(Boolean).join(' · '),foot)
    if(t.status==='open')button(foot,'Mark as done',async()=>{await api('tickets/resolve',{id:t.id}).catch(()=>{});show('queue')},'check')
  }
  render(mine)
}
function show(next){
  view=next
  for(const tab of dialog.querySelectorAll('.tabs button'))tab.setAttribute('aria-pressed',String(tab.dataset.view===view))
  const open=new Set([...page.querySelectorAll('details[open]')].map(d=>d.dataset.name))
  page.replaceChildren()
  if(view==='queue')drawQueue()
  else{
    drawTrace()
    drawn=turn.service
    for(const d of page.querySelectorAll('details'))if(open.has(d.dataset.name))d.open=true
  }
  render(page)
}
/** New evidence arrived. Redraw only if somebody is looking. */
export function traceUpdate(next={}){
  turn=next
  if(page?.isConnected&&dialog.open&&view==='trace')show('trace')
}
export function openTrace(next='trace',service){
  if(service&&service!==turn.service)turn={service}
  modal('How it was answered','drawer')
  drawn=null
  const tabs=box(dialog,'tabs')
  for(const [id,name,symbol] of [['trace','This answer','route'],['queue','Staff queue','inbox']])button(tabs,name,()=>show(id),symbol).dataset.view=id
  page=box(dialog,'drawer-page')
  const foot=box(dialog,'drawer-foot'),link=el('a','Open the workflow in n8n',foot)
  link.href=editorUrl()
  link.target='_blank'
  link.rel='noopener'
  glyph(link,'arrow-up-right')
  const state=el('small','Checking…',foot)
  if(app.config.desk)api('prepare-desk',{}).then(()=>{state.textContent='n8n is running'}).catch(()=>{state.textContent='n8n is not running'})
  else state.textContent='No desk installed'
  if(turn.service)button(foot,'Copy as JSON',()=>copyText(JSON.stringify(turn.service,null,2)),'braces')
  render(dialog)
  show(next)
}
document.addEventListener('nomi:trace',event=>openTrace('trace',event.detail))
