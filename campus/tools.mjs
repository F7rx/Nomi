// Business tools. The model picks a tool and its arguments. Code validates
// them, reads the tables and does the arithmetic. Every tool returns
//   {ok, input, output, say}   where `say` is a sentence that is safe to speak.
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs'
import {dirname} from 'node:path'
import {numbers} from './rules.mjs'

const read=file=>JSON.parse(readFileSync(new URL('./data/'+file,import.meta.url)))
const refuse=(input,say)=>({ok:false,input,output:null,say})

export function quote(sides,ink,rates=read('rates.json')){
  if(!Number.isInteger(sides)||sides<1||sides>1000||!['colour','mono'].includes(ink))return null
  const subtotal=sides*rates[ink],discount=sides>=rates.threshold?rates.discountPercent:0
  const total=Math.round(subtotal*(100-discount)/100)
  return {unitCentimes:rates[ink],subtotalCentimes:subtotal,discountPercent:discount,discountCentimes:subtotal-total,totalCentimes:total,totalMAD:total/100,total:(total/100).toFixed(2)+' MAD'}
}
export function money(mad){
  const cents=Math.round(mad*100)%100,whole=Math.floor(mad)
  return [whole?whole+(whole===1?' dirham':' dirhams'):'',cents?cents+' centimes':''].filter(Boolean).join(' and ')
}
function inkName(value){
  const s=String(value??'').toLowerCase()
  const colour=/colou?r/.test(s),mono=/black|mono|gr[ae]y|b ?& ?w|^bw$/.test(s)
  return colour===mono?null:colour?'colour':'mono'
}
export function quotePrint({sides,ink}={}){
  const count=typeof sides==='string'&&/^\s*\d+\s*$/.test(sides)?Number(sides):sides
  const input={sides:count??null,ink:inkName(ink)}
  if(!input.ink&&!Number.isInteger(count))return refuse(input,'How many A4 sides, and in colour or black and white?')
  if(!input.ink)return refuse(input,'Would you like that in colour or black and white?')
  const output=quote(count,input.ink)
  if(!output)return refuse(input,'I can quote from one to a thousand A4 sides. How many do you need?')
  return {ok:true,input,output,say:'For '+count+(input.ink==='colour'?' colour':' black and white')+' A4 '+(count===1?'side':'sides')+', the estimate is '+money(output.totalMAD)+'.'+
    (output.discountPercent?' That includes the '+output.discountPercent+' percent discount.':'')}
}

export function lookupOrder({order}={}){
  const text=String(order??'')
  const digits=/^\D*\d{4}\D*$/.test(text)?text.replace(/\D/g,''):numbers(text).join('')
  if(!/^\d{4}$/.test(digits))return refuse({order:null},'Please say the four-digit order number.')
  const found=read('orders.json').find(o=>o.order===digits)
  const input={order:digits},spoken=digits.split('').join(' ')
  if(!found)return {ok:true,input,output:{state:'unknown'},say:'I can’t find order '+spoken+'. Please check the number with the desk.'}
  const output={state:found.state,counter:found.counter}
  if(found.state==='ready')output.pickupReference='NOMI | Campus Print | Order '+digits+' | Counter '+found.counter+' | Check student card'
  return {ok:true,input,output,say:'Order '+spoken+' is '+found.state+'.'+(found.state==='ready'?' Bring your student card to counter two.':'')}
}

// Live date and time against the published opening hours.
export function deskStatus(_,now=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Casablanca',weekday:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]))
  const {weekdays,opens,closes}=read('hours.json')
  const day=weekdays.indexOf(parts.weekday),hour=Number(parts.hour)
  const open=day>=0&&hour>=opens&&hour<closes
  const next=day>=0&&hour<opens?'today':day>=0&&day<4?'tomorrow':'on Monday'
  return {ok:true,input:{},output:{now:parts.weekday+' '+parts.hour+':'+parts.minute,open,opens:opens+':00',closes:closes+':00'},
    say:open?'Yes, the desk is open now and closes at five in the afternoon.':'The desk is closed right now. It opens '+next+' at nine in the morning.'}
}

export function planStudy({subject,minutes,topic:desk='plan'}={}){
  if(desk==='print')return refuse({subject:null},'')
  const time=Number(minutes),topic=String(subject??'').replace(/[^\p{L}\p{N} +&'-]/gu,'').trim().slice(0,60)||'Revision'
  const input={subject:topic,minutes:Number.isInteger(time)?time:null}
  if(!Number.isInteger(time)||time<10||time>180)return refuse(input,'How many minutes can you study? Choose between ten and one hundred and eighty.')
  const recall=Math.round(time*.2),check=Math.round(time*.15),practice=time-recall-check
  return {ok:true,input,output:{recall,practice,check},
    say:'For '+time+' minutes of '+topic+', spend '+recall+' minutes recalling key ideas without notes, '+practice+' on practice problems, and '+check+' checking your mistakes.'}
}

const kinds=['damaged_print','refund_review','complaint','policy_override','staff_request','other']
// The staff queue. A null path keeps tickets in memory for presentations and tests.
export function ticketDesk(path=null){
  let tickets=[]
  if(path)try{tickets=JSON.parse(readFileSync(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  function save(){
    if(!path)return
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path+'.tmp',JSON.stringify(tickets,null,2))
    renameSync(path+'.tmp',path)
  }
  return {
    list:()=>tickets.toReversed(),
    open({category,summary,order,session=''}={}){
      const kind=kinds.includes(category)?category:'other'
      const note=String(summary??'').replace(/\s+/g,' ').trim().slice(0,240)
      if(note.length<4)return refuse({category:kind},'What should I tell the staff?')
      // Repeating a request must not flood the queue.
      const known=tickets.find(t=>t.session===String(session)&&t.category===kind&&t.status==='open')
      const ticket=known??{id:'T-'+(101+tickets.length),category:kind,summary:note,order:/^\d{4}$/.test(order)?String(order):null,
        priority:['complaint','refund_review','policy_override'].includes(kind)?'high':'normal',status:'open',session:String(session).slice(0,80),created:new Date().toISOString()}
      if(!known){tickets.push(ticket);save()}
      const {session:_,...output}=ticket
      return {ok:true,input:{category:kind,summary:note,order:ticket.order},output:{...output,duplicate:!!known},
        say:(known?'Your ticket ':'I’ve opened ticket ')+ticket.id.slice(2)+(known?' is already with':' for')+' the staff at counter two.'}
    },
    resolve(id){
      const ticket=tickets.find(t=>t.id===id)
      if(!ticket)return false
      ticket.status='resolved'
      save()
      return true
    }
  }
}
