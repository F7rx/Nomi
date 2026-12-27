// Turn the n8n response into the result the interface renders.
import QRCode from 'qrcode'
import {clean} from './ai.mjs'

const names={quote_print:'quotePrint',lookup_order:'lookupOrder',desk_status:'deskStatus',open_ticket:'openTicket',plan_study:'planStudy'}
export async function present(reply,{history=[],metrics={},model,provider='Ollama',fallback=false}={}){
  const handoff=reply.kind==='handoff'
  const steps=(reply.calls??[]).map(({name,input,output,ok})=>({name:names[name]??name,input,output:ok?output:{rejected:true}}))
  const wanted={quote:'quotePrint',lookup:'lookupOrder',hours:'deskStatus',ticket:'openTicket',plan:'planStudy'}[reply.kind]
  const tool=steps.findLast(s=>s.name===wanted&&!s.output?.rejected)
  const reference=tool?.name==='lookupOrder'&&tool.output.state==='ready'&&tool.output.pickupReference
  const passage=reply.source&&reply.ranking?.find(r=>r.id===reply.source.id)
  return {
    answer:reply.answer,spoken:clean(reply.answer),kind:reply.kind,
    ...(tool?{tool}:{}),steps,
    ...(reply.source?{source:{...reply.source,score:passage?.score??reply.source.score}}:{}),
    qr:reference?await QRCode.toDataURL(reference,{width:200,margin:3}):null,
    ...(reply.ticket||tool?.name==='openTicket'?{ticket:reply.ticket??tool.output}:{}),
    ...(reply.photo?{photo:reply.photo}:{}),
    ...(reply.guardrail?{guardrail:reply.guardrail}:{}),
    grounding:{...reply.grounding,threshold:reply.threshold,sourceId:reply.source?.id??null,
      // Keep the rejected wording so the trace can show what the check stopped.
      ...(['corrected','unsupported'].includes(reply.grounding.status)&&reply.draft&&!/^\W*unknown\W*$/i.test(reply.draft)?{draft:reply.draft.slice(0,400)}:{})},
    ranking:reply.ranking??[],decision:steps.map(s=>s.name).join(' → ')||(reply.source?'answer from guide':reply.kind),
    memory:Math.min(4,history.length+(handoff?0:1)),historyUsed:handoff?0:history.length,
    metrics,provider:handoff?'rules':provider,model:handoff?'Policy gate':model,fallback
  }
}
