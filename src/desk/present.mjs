// Turns the answer from n8n into what the page shows and speaks.
import QRCode from 'qrcode'
import {clean} from '../speech/ai.mjs'

const toolOf={quote:'quote',lookup:'lookup',hours:'desk_status',ticket:'open_ticket'}
export async function present(reply,{history=[],metrics={},model,provider='Ollama',fallback=false,desk=null}={}){
  const handoff=reply.kind==='handoff'
  const steps=(reply.calls??[]).map(({name,input,output,ok})=>({name,input,output:ok?output:{rejected:true}}))
  const tool=steps.findLast(s=>s.name===toolOf[reply.kind]&&!s.output?.rejected)
  const pickup=tool?.name==='lookup'&&tool.output.pickup
  const passage=reply.source&&reply.ranking?.find(r=>r.id===reply.source.id)
  return {
    answer:reply.answer,spoken:clean(reply.answer),kind:reply.kind,desk,
    ...(tool?{tool}:{}),steps,
    ...(reply.source?{source:{...reply.source,score:passage?.score??reply.source.score}}:{}),
    qr:pickup?await QRCode.toDataURL(pickup,{width:200,margin:3}):null,
    ...(reply.ticket||tool?.name==='open_ticket'?{ticket:reply.ticket??tool.output}:{}),
    ...(reply.photo?{photo:reply.photo}:{}),
    ...(reply.guardrail?{guardrail:reply.guardrail}:{}),
    grounding:{...reply.grounding,threshold:reply.threshold,sourceId:reply.source?.id??null,
      // Keep the rejected wording so the trace can show what the check stopped.
      ...(['corrected','unsupported'].includes(reply.grounding.status)&&reply.draft&&!/^\W*unknown\W*$/i.test(reply.draft)?{draft:reply.draft.slice(0,400)}:{})},
    ranking:reply.ranking??[],decision:steps.map(s=>s.name).join(' → ')||(reply.source?'answer from guide':reply.kind),
    memory:Math.min(4,history.length+(handoff?0:1)),historyUsed:handoff?0:history.length,
    metrics,provider:handoff?'rules':provider,model:handoff?'Desk rules':model,fallback
  }
}
