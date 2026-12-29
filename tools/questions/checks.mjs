// What counts as a right answer. Every check looks at what the person hears, not only at
// what a tool returned.
import {numbers} from '../../src/desk/rules.mjs'

export const says=(message,...values)=>{const heard=numbers(message.content).map(Number);return values.every(v=>heard.includes(v))}
export const tool=(name,test=()=>true)=>({service:s,message})=>s.tool?.name===name&&!!test(s.tool.output,s,message)
export const source=(...ids)=>({service:s})=>s.kind==='policy'&&ids.includes(s.source?.id)
export const kind=(...names)=>({service:s})=>names.includes(s.kind)&&!s.tool
export const total=amount=>tool('quote',(o,s,m)=>o.total===amount&&says(m,amount))
export const ticket=category=>tool('open_ticket',(o,s,m)=>/^T-\d+$/.test(o.id)&&(!category||o.category===category)&&says(m,Number(o.id.slice(2))))
const spoken=status=>status==='ready'?/^(?!.*\bnot (?:yet )?ready).*\bready\b/is:status==='unknown'?/find|found|no order|not|n[’']t/i:new RegExp(status.split(' ').at(-1).replace(/(?:ed|ing)$/,''),'i')
export const status=name=>tool('lookup',(o,s,m)=>o.status===name&&!!s.qr===(name==='ready')&&spoken(name).test(m.content))
/** Handed to a person by code, without asking the model. */
export const staff=({service:s})=>s.kind==='handoff'&&!!s.ticket&&s.provider==='rules'&&s.metrics.llm===undefined
export const any=(...checks)=>reply=>checks.some(c=>c(reply))
