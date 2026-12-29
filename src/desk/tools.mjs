// The four tools of a desk. The model picks a tool and its arguments. Code reads the
// tables, does the arithmetic and refuses what does not fit. Every tool returns
//   {ok, input, output, say, heard?, hint?}
// `say` is safe to speak. `heard` lists words the person must have said for the call to
// be right, so the reply check can catch a value that the model made up. `hint` tells the
// model what to do instead when a tool did not fit the question.
import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs'
import {dirname} from 'node:path'
import {numbers} from './rules.mjs'

const refuse=(input,say)=>({ok:false,input,output:null,say})
const plain=text=>String(text??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
const stem=word=>word.length>3?word.replace(/(?:es|s|e)$/,''):word
const words=text=>(plain(text).replace(/b ?& ?w/g,'bw').match(/[\p{L}\d]+/gu)??[]).map(stem)
const either=options=>options.length<2?options.join(''):options.slice(0,-1).join(', ')+' or '+options.at(-1)
const both=parts=>parts.length<2?parts.join(''):parts.slice(0,-1).join(', ')+' and '+parts.at(-1)

export function money(amount,{one,many,cents}){
  const small=Math.round(amount*100)%100,whole=Math.floor(Math.round(amount*100)/100)
  return [whole||!small?whole+' '+(whole===1?one:many):'',small?small+' '+cents:''].filter(Boolean).join(' and ')
}
const plural=name=>{
  const [head,...rest]=name.split(' of ')
  return [/(?:s|x|ch|sh)$/i.test(head)?head+(/(?:x|ch|sh)$/i.test(head)?'es':''):/[^aeiou]y$/i.test(head)?head.slice(0,-1)+'ies':head+'s',...rest].join(' of ')
}
// "Cheese sandwich" in the middle of a sentence, but still "A4 page".
const inline=name=>/^[A-Z][a-z]/.test(name)?name[0].toLowerCase()+name.slice(1):name
// "Would you like that in black and white or colour?", but "small or large?".
const choose=(options,what='that')=>'Would you like '+what+' '+(options.length>2||options.some(o=>o.includes(' '))?'in ':'')+either(options.map(o=>o||'plain'))+'?'
const describe=({quantity,item,option})=>quantity+' '+(option?option+' ':'')+inline(quantity===1?item:plural(item))

/** The price list as items with their options. Names shared by all rows belong to the item, others to an option. */
export function catalogue(prices){
  const items=new Map()
  for(const row of prices){
    const key=row.item.toLowerCase()
    if(!items.has(key))items.set(key,{item:row.item,rows:[]})
    items.get(key).rows.push({...row,also:row.also.split(';').map(a=>a.trim()).filter(Boolean)})
  }
  return [...items.values()].map(({item,rows})=>{
    const shared=rows[0].also.filter(a=>rows.every(r=>r.also.includes(a)))
    return {item,names:[item,...shared],options:rows.map(r=>({...r,names:[r.option,...r.also.filter(a=>!shared.includes(a))].filter(Boolean)}))}
  })
}
// The number of words of the longest name that is completely in the text.
const match=(names,said)=>Math.max(0,...names.map(n=>{const w=words(n);return w.length&&w.every(x=>said.includes(x))?w.length:0}))

/** Read "2 large lattes; 1 croissant" against the price list. */
export function readOrder(order,prices){
  const items=catalogue(prices),lines=[]
  if(!items.length)return {ask:'I have no price list yet. Please ask the staff.'}
  const parts=String(order??'').split(/[;\n+]|(?:,|\b(?:and|with|plus)\b)(?=\s+(?:an?|the|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b)/i).map(p=>p.trim()).filter(Boolean)
  if(!parts.length)return {ask:'What would you like the price of?'}
  for(const part of parts){
    const said=words(part)
    const ranked=items.map(i=>({i,own:match(i.names,said),option:Math.max(0,...i.options.map(o=>match(o.names,said)))})).sort((a,b)=>b.own-a.own||b.option-a.option)
    let best=ranked[0].own?ranked.filter(r=>r.own===ranked[0].own):[]
    // "Large" alone is enough, and so is a number when there is only one item. "Two lattes" is not.
    const other=(plain(part).match(/[a-z]{4,}/g)??[]).filter(w=>!numbers(w).length)
    if(!best.length)best=items.length===1&&(ranked[0].option||!other.length)?ranked:ranked.filter(r=>r.option&&r.option===ranked[0].option)
    // "A sandwich" fits several items. Offer those instead of choosing one.
    if(!best.length)best=items.filter(i=>i.names.some(n=>words(n).some(w=>w.length>3&&said.includes(w)))).map(i=>({i}))
    if(!best.length)return {ask:'I don’t have “'+part.replace(/[^\p{L}\p{N} '’-]/gu,'').replace(/^(?:\s*(?:an?|the|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b)+/i,'').trim().slice(0,40)+'” on the price list. Would you like something else?'}
    if(best.length>1)return {ask:'Which one would you like: '+either(best.slice(0,5).map(b=>inline(b.i.item)))+'?'}
    const {i}=best[0]
    // The 4 in "A4 page" is not a quantity.
    const names=i.names.flatMap(n=>plain(n).match(/[a-z]+\d+[a-z]*|\d+[a-z]+/g)??[])
    const [count]=numbers(names.reduce((text,n)=>text.replaceAll(n,' '),plain(part)))
    const quantity=count===undefined?1:Number(count)
    if(!Number.isInteger(quantity)||quantity<1||quantity>1000)return {ask:'I can work out a price for one to a thousand. How many would you like?'}
    const fits=i.options.filter(o=>match(o.names,said))
    const longest=Math.max(0,...fits.map(o=>match(o.names,said)))
    const chosen=i.options.length===1?i.options:fits.filter(o=>match(o.names,said)===longest)
    if(chosen.length!==1)return {ask:choose(i.options.map(o=>o.option),items.length>1?'the '+inline(i.item):'that'),item:i.item,quantity}
    const [row]=chosen
    const full=Math.round(quantity*row.price*100),percent=row.discount_from&&quantity>=row.discount_from?row.discount_percent:0
    // The model sometimes writes the same line twice. A person would say "two".
    if(lines.some(l=>l.item===i.item&&l.option===row.option&&l.quantity===quantity))continue
    lines.push({item:i.item,option:row.option,quantity,price:row.price,discountPercent:percent,total:Math.round(full*(100-percent)/100)/100,
      names:i.names,optionNames:i.options.length>1?row.names:[],options:i.options.map(o=>o.option)})
  }
  return {lines}
}

export function quote({order}={},{prices,currency}){
  const input={order:String(order??'').replace(/\s+/g,' ').trim().slice(0,300)}
  const {lines,ask}=readOrder(input.order,prices)
  if(ask)return refuse(input,ask)
  const total=Math.round(lines.reduce((sum,l)=>sum+l.total*100,0))/100
  // "Sandwich" belongs to two items, so it does not say which one was meant.
  const items=catalogue(prices),own=name=>words(name).filter(w=>w.length>2&&w!=='and')
  const naming=l=>{
    const mine=[...new Set(l.names.flatMap(own))],like=items.filter(i=>i.item!==l.item&&i.names.flatMap(own).some(w=>mine.includes(w)))
    const telling=mine.filter(w=>!like.some(i=>i.names.flatMap(own).includes(w)))
    return telling.length&&like.length?{words:telling,ask:'Which one would you like: '+either([l.item,...like.map(i=>i.item)].slice(0,5).map(inline))+'?'}:{words:mine,ask:'What would you like the price of?'}
  }
  const heard=lines.flatMap(l=>[
    ...(prices.length>l.options.length?[naming(l)]:[]),
    ...(l.optionNames.length?[{words:l.optionNames.flatMap(n=>words(n)).filter(w=>w!=='and'),ask:choose(l.options)}]:[])])
  const off=[...new Set(lines.map(l=>l.discountPercent).filter(Boolean))]
  return {ok:true,input:{order:lines.map(describe).join('; ')},heard,
    output:{lines:lines.map(({names,optionNames,options,...l})=>l),total,currency:currency.code},
    say:both(lines.map(describe)).replace(/^./,c=>c.toUpperCase())+(lines.length>1||lines[0].quantity>1?' come to ':' is ')+money(total,currency)+'.'+
      (off.length?' That includes '+both(off.map(p=>p+' percent'))+' off'+(lines.length>1?' for '+both(lines.filter(l=>l.discountPercent).map(l=>inline(plural(l.item)))):'')+'.':'')}
}

const digitWord=n=>['zero','one','two','three','four','five','six','seven','eight','nine','ten'][n]??String(n)
/** "Please say the four-digit order number." */
export function askReference({lookup,reference}){
  const sizes=new Set(lookup.map(r=>/^\d+$/.test(r.reference)?r.reference.length:0))
  return 'Please say the '+(sizes.size===1&&![...sizes].includes(0)?digitWord([...sizes][0])+'-digit ':'')+reference.name+' number.'
}
export function lookup({reference:given}={},desk){
  const text=String(given??''),{lookup:table,reference,place,name}=desk
  if(!table.length)return refuse({reference:null},'I can’t look that up here. Please ask the staff at '+place+'.')
  const code=text.toUpperCase().replace(/[^A-Z0-9]/g,''),bare=r=>r.reference.replace(/[^A-Z0-9]/g,'')
  const digits=table.every(r=>/^\d+$/.test(bare(r))),size=bare(table[0]).length
  const spoken=/\d/.test(text)?text.replace(/\D/g,''):numbers(text).join('')
  const wanted=digits?spoken:code
  if(!wanted||digits&&table.every(r=>bare(r).length===size)&&wanted.length!==size)return {...refuse({reference:null},askReference(desk)),
    hint:'No number was given. If this is a question about how something works, answer it from the GUIDE PASSAGES now. Ask for a number only if the person wants the status of one '+reference.name+'.'}
  const found=table.find(r=>bare(r)===wanted),input={reference:found?.reference??wanted},aloud=input.reference.split('').join(' ')
  const title=reference.name.replace(/^./,c=>c.toUpperCase())
  if(!found)return {ok:true,input,output:{status:'unknown'},say:'I can’t find '+reference.name+' '+aloud+'. Please check the number with the staff.'}
  return {ok:true,input,output:{status:found.status,...(found.note?{note:found.note}:{}),...(/^ready\b/i.test(found.status)?{pickup:['NOMI',name,title+' '+found.reference].join(' | ')}:{})},
    say:title+' '+aloud+' is '+found.status+'.'+(found.note?' '+found.note:'')}
}

const clock=time=>{
  const [h,m]=time.split(':').map(Number),hour=h%12||12
  return (m?hour+':'+String(m).padStart(2,'0'):['twelve','one','two','three','four','five','six','seven','eight','nine','ten','eleven'][hour%12])+
    (h===12&&!m?' noon':' in the '+(h<12?'morning':h<18?'afternoon':'evening'))
}
/** The date and time at the desk, compared with its opening hours. */
export function deskStatus(_,{hours,timezone,place},now=new Date()){
  const at=date=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:timezone,weekday:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]))
  const {weekday,hour,minute}=at(now),time=hour+':'+minute,today=hours[weekday]
  if(!Object.keys(hours).length)return refuse({},'I don’t know the opening hours. Please ask the staff at '+place+'.')
  const open=!!today&&time>=today[0]&&time<today[1]
  const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],index=days.indexOf(weekday)
  const ahead=open?0:[...Array(8).keys()].find(n=>hours[days[(index+n)%7]]&&(n||time<today[0]))
  const next=hours[days[(index+ahead)%7]]
  return {ok:true,input:{},output:{now:weekday+' '+time,open,opens:next[0],closes:next[1],...(open?{}:{nextDay:days[(index+ahead)%7]})},
    say:open?'Yes, we are open now, until '+clock(today[1])+'.':'We are closed right now. We open '+(ahead===0?'today':ahead===1?'tomorrow':'on '+days[(index+ahead)%7])+' at '+clock(next[0])+'.'}
}

/** A ticket is an action, so the person has to ask for it or say yes to it. */
const agrees=/\b(?:yes|yeah|yep|sure|ok(?:ay)?|please|go ahead|do (?:it|that|so)|tickets?|report|tell|inform|let .{1,20} know|look into|check on|someone|somebody|staff|person|manager)\b/i
const kinds=['problem','refund_review','complaint','policy_override','staff_request','other']
/** The staff queue. A null path keeps tickets in memory for presentations and tests. */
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
    open({category,summary,reference,session=''}={},{place='the desk',name=''}={},question='yes'){
      const kind=kinds.includes(category)?category:'other'
      const note=String(summary??'').replace(/\s+/g,' ').trim().slice(0,240)
      if(note.length<4)return refuse({category:kind},'What should I tell the staff?')
      if(!agrees.test(question))return {...refuse({category:kind},'Would you like me to open a ticket for the staff?'),
        hint:'The person has not agreed yet. Answer from the GUIDE PASSAGES about this problem with the source id, then ask if you should open a ticket.'}
      // Repeating a request must not flood the queue.
      const known=tickets.find(t=>t.session===String(session)&&t.category===kind&&t.status==='open')
      const ticket=known??{id:'T-'+(101+tickets.length),desk:name,category:kind,summary:note,reference:/^[\w-]{2,20}$/.test(reference??'')?String(reference):null,
        priority:['complaint','refund_review','policy_override'].includes(kind)?'high':'normal',status:'open',session:String(session).slice(0,80),created:new Date().toISOString()}
      if(!known){tickets.push(ticket);save()}
      const {session:_,...output}=ticket
      return {ok:true,input:{category:kind,summary:note,reference:ticket.reference},output:{...output,duplicate:!!known},
        say:(known?'Your ticket ':'I’ve opened ticket ')+ticket.id.slice(2)+(known?' is already with':' for')+' the staff at '+place+'.'}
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
