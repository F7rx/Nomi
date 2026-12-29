// Shows what a desk answer is based on: the price, the order, the ticket, the passage.
// The values come from the tools, and all text is inserted as text, never as HTML.
import {box,el,glyph} from '../shared/dom.js'
import {app} from '../shared/state.js'

const amount=(value,code)=>value.toFixed(2)+' '+code
const cards={
  quote(card,{output}){
    const list=box(card,'bill','ul')
    for(const l of output.lines){
      const row=el('li','',list)
      el('span',l.quantity+' × '+[l.item,l.option].filter(Boolean).join(', '),row)
      if(l.discountPercent)el('small','−'+l.discountPercent+'%',row)
      el('b',amount(l.total,output.currency),row)
    }
    const sum=box(card,'sum')
    el('span','Total',sum)
    el('b',amount(output.total,output.currency),sum)
    return ['receipt-text','Price']
  },
  lookup(card,{input,output},service){
    el('strong',output.status==='unknown'?'Not found':output.status.replace(/^./,c=>c.toUpperCase()),card)
    if(output.note)el('p',output.note,card)
    if(/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(service.qr??'')){
      const code=el('img','',card)
      code.className='qr'
      code.alt='Pickup code for '+input.reference
      code.src=service.qr
    }
    return ['package-check','Number '+input.reference]
  },
  desk_status(card,{output}){
    el('strong',output.open?'Open now':'Closed now',card)
    el('p',output.now+' · '+(output.open?'closes at '+output.closes:'opens '+(output.nextDay??'')+' at '+output.opens),card)
    return ['clock','Opening hours']
  },
  open_ticket(){return null}
}
function show(parent,fill){
  const card=box(parent,'desk-card'),head=box(card,'card-head')
  const title=fill(card)
  if(!title)return card.remove()
  card.dataset.kind=title[0]
  glyph(head,title[0])
  el('span',title[1],head)
}
export function deskCards(article,service){
  if(!service||article.querySelector('.desk-cards'))return
  const {tool,source,ticket,photo}=service,parent=box(article,'desk-cards')
  if(tool&&tool.output&&cards[tool.name])show(parent,card=>cards[tool.name](card,tool,service))
  if(photo)show(parent,card=>{
    el('strong',photo.available?photo.problem==='none'?'No problem found':photo.problem.replace(/^./,c=>c.toUpperCase()):'Could not check',card)
    el('p',photo.description,card)
    return ['scan-search','Photo check']
  })
  if(ticket)show(parent,card=>{
    el('strong',ticket.category.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()),card)
    el('p',ticket.summary,card)
    el('small',(ticket.priority==='high'?'High priority':'In the staff queue')+(ticket.reference?' · number '+ticket.reference:''),card)
    return ['ticket','Ticket '+ticket.id]
  })
  if(source){
    const fold=box(parent,'source','details')
    const line=el('summary','',fold)
    glyph(line,'book-open')
    el('span',source.title+' · '+source.heading,line)
    el('p',source.text,fold)
  }
  const about=box(parent,'how','button')
  about.type='button'
  about.title='See every step of this answer'
  glyph(about,'route')
  const checks={tool:'Checked against the price list and tables',cited:'Checked against the guide',corrected:'Corrected before you saw it',unsupported:'Not in the guides, so Nomi declined',handoff:'Passed to a person by rule',photo:'Checked against the photo',clarify:'Asked for a missing detail',chat:'Small talk'}
  el('span',(tool?.name==='desk_status'?'Checked against the clock':checks[service.grounding?.status])||'How this answer was made',about)
  about.onclick=()=>document.dispatchEvent(new CustomEvent('nomi:trace',{detail:service}))
  if(!parent.childElementCount)parent.remove()
  return parent
}
/** The picture beside a chat in the sidebar. */
export function chatIcon(chat){
  const kind=chat.messages.findLast(m=>m.service)?.service.kind
  if(kind)return {quote:'receipt-text',lookup:'package-check',hours:'clock',ticket:'ticket',handoff:'user-round',policy:'book-open'}[kind]??app.config.desk?.icon??'store'
  if(chat.messages.some(m=>m.hadImage))return 'image'
  if(chat.messages.some(m=>m.file))return 'file-text'
  if(chat.messages.some(m=>m.role==='assistant'&&/```/.test(m.content)))return 'code-xml'
  return 'message-square'
}
