// Turns the evidence of a desk answer into the numbers and steps of the trace panel.
export const measured=value=>Number.isFinite(value)&&value>=0
export const elapsed=value=>!measured(value)?'—':value<1000?Math.round(value)+' ms':(value/1000).toFixed(2)+' s'
export function traceState({service,stats={},pending,error}={}){
  const metrics=service?.metrics??{}
  const get=key=>[metrics[key],stats[key]].find(measured)
  // A request begins with a preferred model. Announce a provider only after a reply identifies it.
  const provisional=!service&&(pending||error)
  const provider=String(service?.provider||(!provisional&&stats.provider)||'')
  const key=provider.toLowerCase()
  const policy=key==='rules'
  const route=({ollama:'Local · Ollama',local:'Local',gemini:'Cloud · Gemini',openai:'Cloud · OpenAI',groq:'Cloud · Groq',openrouter:'Cloud · OpenRouter',rules:'Local · Policy gate'})[key]||provider
  const status=error?'Interrupted':pending?'Working':service?'Answered by the desk':measured(stats.total)?'Answered in chat':measured(stats.first)?'Responding':'No reply yet'
  const speech=stats.speech
  const stt=measured(speech?.ms)?speech.ms:get('stt')
  const stages=[
    ['mic','Transcription','STT',stt],
    ['book-open','Guide search',policy?'Skipped':'RAG',policy?undefined:get('rag')],
    ...(measured(metrics.vision)?[['scan-search','Photo check','VLM',metrics.vision]]:[]),
    ['cpu','Agent',policy?'Skipped':metrics.modelCalls?'LLM · '+metrics.modelCalls+(metrics.modelCalls===1?' call':' calls'):'LLM',policy?undefined:get('llm')],
    ['wrench','Business tools','',get('tools')],
    ['audio-lines','First voice clip','TTS',get('tts')]
  ]
  return {status,route,stages,model:policy||provisional?'':service?.model||stats.model||stats.mode,
    fallback:service?.fallback??stats.fallback,workflow:get('workflow'),first:get('first'),
    audio:get('audio'),total:get('total')}
}

// The steps this reply really used, in workflow order. Null means nothing ran yet.
export function flowState({service:s,stats={},pending}={}){
  if(!s)return pending?{wait:true,nodes:['Guard','Guides','Agent','Tools','Check'].map(name=>({name,on:false}))}:null
  const m=s.metrics??{},policy=String(s.provider).toLowerCase()==='rules'
  const nodes=[
    {name:'Voice in',icon:'mic',on:measured(stats.speech?.ms??m.stt??stats.stt)},
    {name:'Guard',icon:'shield',on:s.guardrail?'stop':true},
    ...(measured(m.vision)?[{name:'Photo',icon:'scan-search',on:true}]:[]),
    {name:'Guides',icon:'book-open',on:!policy&&measured(m.rag)},
    {name:'Agent',icon:'cpu',on:!policy&&measured(m.llm)},
    {name:'Tools',icon:'wrench',on:!!(s.steps?.length||s.tool)},
    {name:'Check',icon:'shield-check',on:!!s.grounding&&s.grounding.status!=='handoff'},
    {name:'Voice out',icon:'audio-lines',on:measured(m.audio??stats.audio)}
  ]
  return {wait:false,nodes}
}
