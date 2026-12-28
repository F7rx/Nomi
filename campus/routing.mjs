import {staffReason} from './rules.mjs'
export {staffReason}
// Ordinary chat is opt-in by intent. Desk mode also sends unsupported requests
// to the policy gate so a missed intent cannot escape into general chat.
const study=/\b(?:study|revision|revise|review|studying|exam prep)\b/i
const duration=/\b(?:minutes?|mins?|hours?|hrs?)\b/i
const service=/\b(?:print(?:ing)? (?:desk|counter|shop|quote|prices?|rates?|fees?|cost|policy|service|hours|orders?|jobs?)|printouts?|campus print(?:ing)?|collection (?:policy|guide)|pick[ -]?up (?:policy|requirements|guide|code)|reprint|printed sides?|a\s?4 (?:copies|pages)|damaged (?:pages|prints?)|pages?.{0,18}(?:missing|damaged|streaks?))\b/i
const policy=/\b(?:miss(?:ed)? (?:a |my |one )?flash ?card|flash ?card (?:review|interval)|study desk|focus (?:timer|blocks?|sessions?)|task reminders?|revision guide|active recall|practice exam strategy)\b/i
const change=/^(?:(?:please|and|okay|ok|actually)[, ]+)*(?:(?:can|could|would) (?:you|we|i) (?:please )?)?(?:make (?:that|it)|do (?:that|it) in|change (?:that|it) to|(?:how|what) about|instead|in (?:colou?r|black)|(?:colou?r|mono|black and white)\b)/i
const morePrint=/\b(?:deliver\w*|collect(?:ion)?|opening hours|weekend|saturday|sunday|open today|bring|pick[ -]?up|hold (?:it|orders)|discount|order|price|colou?r|cancell?ation|file format|turnaround|streaks?|damaged|supervisor|refund|close today|how long|what time|student card|qr code)\b/i
const amount=/\b(?:\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\b/i
const orderIntent=/\b(?:collect|pick[ -]?up|check|track|status of|where is|ready for|hold|keep|cancel|look up)\b.{0,35}\b(?:order|printout|print job)s?\b|\border (?:number |id )?#?\s*(?:\d|one\b|ten\b|zero\b)|\b(?:my|the) order (?:status|ready|number)\b/i
const pricing=/\b(?:print|printing|quote|price|cost|how much|black and white|colou?r|mono)\b.{0,60}\b(?:pages?|sides?|copies|prints?)\b|\b(?:sides?|pages?|copies)\b.{0,35}\b(?:cost|colou?r|black and white|to print)\b/i
const staffIntent=/\b(?:refund\w*|money back|pay me back|credit my account|reimburse\w*|chargebacks?|print\w*|order|desk|payment|supervisor|escalate|manager|complaint)\b|(?:get|give|need|want|to|with) (?:me )?(?:a |an )?(?:human|real person|agent|staff member|person|someone)\b|^(?:i(?:['’]m| am)|this (?:service )?is) (?:really |so |very )?(?:angry|frustrated|furious|unacceptable|upset|fed up)\b/i
export function isRevision(text){
 if(change.test(text))return amount.test(text)||/\b(?:colou?r|mono|black)\b/i.test(text)
 // Accept a spoken number as a follow-up, without capturing e.g. “One more question”.
 const words=text.toLowerCase().match(/[a-z]+|\d+/g)||[]
 return amount.test(words[0])&&words.every(word=>amount.test(word)||/^(?:and|oh|please|instead|minutes?|mins?|hours?|pages?|sides?|copies|black|white|mono|colou?r|in)$/.test(word))
}

// “And 60?” or “can you make it in colour?” changes the last quote. An order number does not.
const adjustsQuote=(text,last)=>text.split(' ').length<=9&&!/\d{4}|\border\b/i.test(text)&&
 (amount.test(text)||/\b(?:colou?r|mono|black)\b/i.test(text))&&(last?.kind==='quote'||/\b(?:pages?|sides?|copies)\b/i.test(text))
// “Colour please.” answers a question Nomi just asked, so it belongs to the one before.
const completes=(text,last)=>last?.kind==='clarify'&&text.split(' ').length<=6&&(amount.test(text)||/\b(?:colou?r|mono|black)\b/i.test(text))

export function route(messages,{campus=false}={}){
 const raw=messages.at(-1)?.content?.trim()
 if(!raw)return null
 const explicit=campus||/^\/campus\b|^campus services?\b/i.test(raw)
 const text=raw.replace(/^\/campus\b\s*/i,'').replace(/\s+/g,' ').trim()
 if(text.length>400||!text){
  if(!explicit)return null
  return {topic:'print',text:'',history:[],clarify:true}
 }
 if(!explicit&&raw.includes('\n')&&!staffReason(text))return null
 const last=messages.at(-2)?.service
 const adjustment=isRevision(text)
 const planIntent=(study.test(text)||/\bminutes? plan for\b|\bplan (?:my |a |me )*.{0,20}\bfor .{0,30}\b(?:exam|quiz|test|course|class)\b/i.test(text))&&duration.test(text)&&/\b(study|plan|schedule|split|organize|revise|budget|session|allocate)\b/i.test(text)
 let topic
 if(campus||staffReason(text)&&(staffIntent.test(text)||last?.topic==='print'))topic='print'
 else if(planIntent||last?.topic==='plan'&&adjustment&&!/\b(?:pages?|sides?|print|colou?r)\b/i.test(text))topic='plan'
 else if(policy.test(text))topic='study'
 else if(service.test(text)||orderIntent.test(text)||pricing.test(text)||
  last?.topic==='print'&&(morePrint.test(text)||adjustment||/^can i come/i.test(text)))topic='print'
 else if(explicit)topic='print'
 else return null
 const history=[]
 let quote=null
 // Rebuild from this branch only. A general exchange breaks the tool context.
 for(let i=messages.length-2;i>=1&&history.length<4;i-=2){
  const a=messages[i],u=messages[i-1],s=a.service
  if(!s||a.incomplete||s.topic!==topic||u.role!=='user'||a.role!=='assistant')break
  if(s.kind==='handoff'||staffReason(u.content))continue
  if(!quote&&s.kind==='quote'&&s.tool?.name==='quotePrint'){const {sides,ink}=s.tool.input??{};quote={sides,ink}}
  history.unshift({question:u.content.slice(0,400),reply:a.content.slice(0,500)})
 }
 return {text,topic,history,...(quote&&topic==='print'&&adjustsQuote(text,last)?{quote}:{}),...(history.length&&completes(text,last)?{completes:history.at(-1).question}:{})}
}
