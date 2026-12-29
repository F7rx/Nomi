// Prepares one question for the desk: which earlier turns it belongs to, and whether it
// changes the last price or completes a question that Nomi asked.
import {numbers,staffReason} from './rules.mjs'

const amount=/\b(?:\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\b/i
const asksSomethingElse=/^(?:what|when|where|who|why|do|does|is|are|which)\b/i
const yes=/^(?:yes|yeah|yep|sure|ok(?:ay)?|please do|go ahead)\b/i,wantsStaff=/\b(?:tickets?|report (?:it|this|that)|(?:tell|inform) (?:the |your )?(?:staff|them)|look into (?:it|this|that))\b/i
const plain=text=>text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()

/** Words from the price list, so "make it large" and "and a croissant?" are understood as changes. */
export function priceWords(prices){
  return new Set(prices.flatMap(p=>plain([p.item,p.option,p.also].join(' ')).match(/\p{L}{3,}/gu)??[]).filter(w=>w!=='and'))
}
const spokenNumber=/\b(?:oh|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -]+(?:oh|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety))+\b/gi
/** "Is ten forty two ready?" becomes "Is 1042 ready?", but only for a reference that is in the list. */
export function writtenReferences(text,lookup=[]){
  const known=new Set(lookup.map(r=>r.reference))
  return text.replace(spokenNumber,said=>{const code=numbers(said).join('');return known.has(code)?code:said})
}
export function followUp(messages,desk){
  const text=writtenReferences(String(messages.at(-1)?.content??'').replace(/\s+/g,' ').trim(),desk.lookup)
  if(!text||text.length>400)return {text:'',history:[],clarify:true}
  const known=priceWords(desk.prices),names=plain(text).match(/\p{L}{3,}/gu)?.some(w=>known.has(w)||known.has(w.replace(/s$/,'')))
  const references=new RegExp('\\b'+desk.reference.name+'\\b|\\d{4}','i')
  const last=messages.at(-2)?.service,short=text.split(' ')
  const history=[]
  let quoted=null
  // Rebuild from this branch only. An ordinary answer in between breaks the context.
  for(let i=messages.length-2;i>=1&&history.length<4;i-=2){
    const a=messages[i],u=messages[i-1],s=a.service
    if(!s||a.incomplete||s.desk!==desk.id||u.role!=='user'||a.role!=='assistant')break
    if(s.kind==='handoff'||staffReason(u.content,desk.handover))continue
    if(!quoted&&s.kind==='quote'&&s.tool?.name==='quote')quoted=String(s.tool.input?.order??'').slice(0,300)
    history.unshift({question:u.content.slice(0,400),reply:a.content.slice(0,500)})
  }
  const changes=quoted&&last?.kind==='quote'&&short.length<=9&&!references.test(text)&&(names||amount.test(text))&&!asksSomethingElse.test(text.replace(/^(?:what|how) about\b/i,''))
  const completes=last?.kind==='clarify'&&history.length&&short.length<=6&&!asksSomethingElse.test(text)&&!text.endsWith('?')
  // After a problem was described, a yes or "tell the staff" means: open the ticket now.
  const agreed=last?.kind==='policy'&&history.length>0&&short.length<=12&&(wantsStaff.test(text)||yes.test(text)&&/\bticket\b/i.test(history.at(-1).reply))&&!/\b(?:no|not|don['’]?t)\b/i.test(text)
  // "What about 10 pages?" replaces the amount. The model used to add it to the last one.
  const wish=changes?text.replace(/^(?:what|how) about\b/i,'Change it to'):text
  return {text:wish,history,...(changes?{quote:quoted}:{}),...(completes?{completes:history.at(-1).question}:{}),...(agreed?{agreed}:{})}
}
