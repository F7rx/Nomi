// Supported requests only. Everything else keeps the usual streaming chat.
const study=/\b(?:study|revision|revise|review|studying|exam prep)\b/i
const duration=/\b(?:minutes?|mins?|hours?|hrs?)\b/i
const service=/\b(?:print desk|print(?:ing)? (?:quote|price|rates?|fees?|cost|policy|service|hours|order|job)|printout|print job|campus print|collection (?:policy|guide)|pickup (?:policy|requirements|guide)|reprint|printed sides?|a4 (?:copies|pages))\b/i
const policy=/\b(?:miss(?:ed)? (?:a |my |one )?flash ?card|flash ?card (?:review|interval)|study desk|focus timer|task reminders?|revision guide|active recall|practice exam strategy)\b/i
const change=/^(?:(?:please|and|okay|ok|actually)[, ]+)*(?:make (?:that|it)|change (?:that|it) to|(?:how|what) about (?=\d|colou?r|black)|in (?:colou?r|black)|(?:colou?r|mono|black and white)\b|\d+\s*(?:min(?:ute)?s?|pages?|sides?)?[.?!]*$)/i
const morePrint=/\b(?:deliver\w*|collect(?:ion)?|opening hours|weekend|saturday|sunday|open today|bring|pickup|pick up|hold (?:it|orders)|discount|order|price|colou?r|cancell?ation|file format|turnaround|streaks?|damaged|supervisor|refund|close today)\b/i
const amount=/\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b/i
export function route(messages){
 const raw=messages.at(-1)?.content?.trim()
 if(!raw||raw.length>400||raw.includes('\n'))return null
 const text=raw.replace(/^\/campus\s+/i,'')
 const last=messages.at(-2)?.service
 const adjustment=change.test(text)&&(amount.test(text)||/\b(?:colou?r|mono|black)\b/i.test(text))
 const planIntent=study.test(text)&&duration.test(text)&&/\b(study|plan|schedule|split|organize|revise|budget|session|allocate)\b/i.test(text)
 let topic
 if(planIntent||last?.kind==='plan'&&adjustment&&!/\b(?:pages?|sides?|print|colou?r)\b/i.test(text))topic='plan'
 else if(policy.test(text))topic='study'
 else if(service.test(text)||
  /\b(?:collect|pick up|check|track|status of|where is|ready for|hold|cancel)\b.{0,30}\b(?:order|printout|print job)s?\b|\border (?:number )?#?\s*\d{4}\b/i.test(text)||
  /\b(?:print|printing|quote|price|cost|how much|black and white|colou?r)\b.{0,45}\b(?:pages?|sides?|copies|prints?)\b|\b(?:sides?|pages?|copies)\b.{0,30}\b(?:cost|colou?r|black and white|to print)\b/i.test(text)||
  /\b(?:issue|approve|authorize|give me|my|request)\b.{0,20}\brefund\b/i.test(text)||
  last?.topic==='print'&&(morePrint.test(text)||adjustment||/^can i come/i.test(text)))topic='print'
 else if(raw!==text||/^campus services?\b/i.test(text))topic='print'
 else return null
 const history=[]
 // Rebuild from this branch only. A general exchange breaks the tool context.
 for(let i=messages.length-2;i>=1&&history.length<4;i-=2){
  const a=messages[i],u=messages[i-1],s=a.service
  if(!s||a.incomplete||s.topic!==topic||u.role!=='user'||a.role!=='assistant')break
  const h={question:u.content.slice(0,400),reply:a.content.slice(0,500)}
  if(s.tool?.name==='quotePrint'&&['mono','colour'].includes(s.tool.input?.ink)&&Number.isInteger(s.tool.input?.sides))h.quote={ink:s.tool.input.ink,sides:s.tool.input.sides}
  if(s.tool?.name==='planStudy'&&typeof s.tool.input?.subject==='string')h.subject=s.tool.input.subject.slice(0,60)
  history.unshift(h)
 }
 return {text,topic,history}
}
