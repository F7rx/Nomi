import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { providers,keyVariables } from './keys.mjs'

// Talks to the chat model: Ollama on this computer, or a cloud provider with the user's key.
/** Tokens the model can look back on. One value everywhere, because Ollama reloads the model when it changes. */
export const contextSize=Math.min(32768,Math.max(2048,Number(process.env.NOMI_CONTEXT)||4096))

export function settings(env=process.env, path=new URL('../../.env',import.meta.url)){
  const local=existsSync(path)?parseEnv(readFileSync(path,'utf8')):{}
  const value=k=>(env[k]??local[k]??'').trim()
  const gemini=value('GEMINI_MODEL')||'gemini-3.6-flash'
  const key=value('GEMINI_API_KEY')
  return {
    preferred:value('OLLAMA_MODEL'),store:value('OLLAMA_MODELS'),
    vision:value('VISION_MODEL'),history:value('NOMI_N8N_HISTORY')!=='0',
    gemini:/^gemini-[a-z0-9.-]{1,64}$/.test(gemini)?gemini:null,
    key:/^[!-~]{10,256}$/.test(key)?key:'',
    keys:Object.fromEntries(Object.entries(providers).map(([id,p])=>[id,value(p.env)]).filter(([,k])=>k))
  }
}
export function childEnvironment(env){
  return Object.fromEntries(Object.entries(env).filter(([name])=>!keyVariables.includes(name.toUpperCase())))
}
export function localModels(models){
  return [...new Set(models.filter(m=>m?.name&&!m.remote_host&&!m.remote_model&&
    !/(?:-cloud|:cloud)$|embed|\bbert\b|rerank/i.test(m.name)).map(m=>m.name))]
}
export function chooseLocal(models,preferred){
  const names=localModels(models)
  const name=preferred||['qwen3.5:9b','nomi-qwen3.5:9b','qwen3.5:4b'].find(n=>names.includes(n))||names[0]
  if(!names.includes(name))throw Error('Local chat model unavailable. Pull an Ollama text model and check OLLAMA_MODEL in .env.')
  return {name,names:[name,...names.filter(n=>n!==name)]}
}

// Cloud mode sends one confirmed question. Desk turns add the fictional guide
// passages, tool definitions and the recent desk turns the agent needs. Audio,
// photos, documents, notes and saved chats never leave the computer.
const personal=/@|https?:|\b(?:password|passcode|secret|api[ _-]?key|medical|diagnosis|bank|iban|credit card|ssn|student id|passport)\b|(?:\d[\s().+-]*){7,}/i
export function cloudInput(body,desk){
  const asked=body.messages.filter(m=>m.role==='user')
  const checked=desk?asked:asked.slice(-1)
  if(!checked.length||checked.some(m=>typeof m.content!=='string'||!m.content.trim()||m.content.length>1200||m.images||personal.test(m.content)))
    throw Object.assign(Error('Keep this request local'),{status:'private'})
  if(desk)return body.messages
  return {system_instruction:'You are Nomi, a helpful assistant. Reply concisely in the language of this question. No tools or private records are available.',input:checked[0].content}
}
// Gemini signs its tool calls and expects the signature back on the next request.
// n8n does not carry that field, so keep it here for the length of one turn.
const signatures=new Map()
const callKey=c=>c.function.name+JSON.stringify(c.function.arguments)
export function toOpenAI(messages){
  const pending=[]
  return messages.map((m,i)=>{
    if(m.role==='assistant'&&m.tool_calls?.length)return {role:'assistant',content:m.content||null,tool_calls:m.tool_calls.map((c,j)=>{
      const id='call_'+i+'_'+j,extra=signatures.get(callKey(c))
      pending.push(id)
      return {id,type:'function',function:{name:c.function.name,arguments:JSON.stringify(c.function.arguments??{})},...(extra?{extra_content:extra}:{})}
    })}
    if(m.role==='tool')return {role:'tool',tool_call_id:pending.shift()??'call_0_0',content:m.content}
    return {role:m.role,content:m.content}
  })
}
const failure=(name,status)=>Object.assign(Error(name+' unavailable'),{status})
// Gemini, OpenAI, Groq and OpenRouter share this request format. OpenAI's
// reasoning models reject a temperature, so only send one where it is accepted.
export async function compatibleChat({id,key,model},body,signal,{desk=false,request=fetch,fallback=false}={}){
  const {name,base,temperature}=providers[id]
  const data=cloudInput(body,desk)
  const messages=desk?toOpenAI(data):[{role:'system',content:data.system_instruction},{role:'user',content:data.input}]
  const response=await request(base+'/chat/completions',{
    method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(40000)]),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    body:JSON.stringify({model,messages,...(id==='gemini'||temperature===0?{temperature:0}:{}),...(id==='openai'?{store:false}:{}),...(desk&&body.tools?{tools:body.tools}:{})})
  })
  if(!response.ok)throw failure(name,response.status)
  const message=(await response.json()).choices?.[0]?.message
  const tool_calls=message?.tool_calls?.map(c=>{
    const call={function:{name:c.function.name,arguments:JSON.parse(c.function.arguments||'{}')}}
    if(c.extra_content){
      if(signatures.size>50)signatures.clear()
      signatures.set(callKey(call),c.extra_content)
    }
    return call
  })
  if(!message?.content?.trim()&&!tool_calls?.length)throw Error('Incomplete cloud response')
  return {message:{role:'assistant',content:message.content??'',...(tool_calls?.length?{tool_calls}:{})},model,provider:name,fallback,done:true}
}
const endpoint='https://generativelanguage.googleapis.com/v1beta/interactions'
export async function geminiChat(config,body,signal,{desk=false,request=fetch,fallback=false}={}){
  if(!config.key||!config.gemini)throw Error('Gemini unavailable')
  if(desk)return compatibleChat({id:'gemini',key:config.key,model:config.gemini},body,signal,{desk,request,fallback})
  const data=cloudInput(body,false)
  const response=await request(endpoint,{
    method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(25000)]),
    headers:{'Content-Type':'application/json','x-goog-api-key':config.key,'Api-Revision':'2026-05-20'},
    body:JSON.stringify({model:config.gemini,store:false,...data})
  })
  if(!response.ok)throw failure('Gemini',response.status)
  const result=await response.json()
  const output=result.steps?.findLast(s=>s.type==='model_output')
  const content=output?.content?.filter(p=>p.type==='text').map(p=>p.text).join('').trim()
  if(!content||result.status&&result.status!=='completed')throw Error('Incomplete cloud response')
  return {message:{role:'assistant',content},model:config.gemini,provider:'Gemini',fallback,done:true}
}
/** Send audio to the chosen provider. Only runs after the user turned it on for this tab. */
export async function cloudTranscribe({id,key},pcm,language,signal,request=fetch){
  const p=providers[id]
  if(!p?.speech||!key)throw Error('Speech provider unavailable')
  const header=Buffer.alloc(44)
  header.write('RIFF');header.writeUInt32LE(36+pcm.length,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16)
  header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(16000,24);header.writeUInt32LE(32000,28)
  header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(pcm.length,40)
  const form=new FormData()
  form.set('file',new Blob([header,pcm],{type:'audio/wav'}),'question.wav')
  form.set('model',p.speech)
  form.set('response_format','json')
  const code={english:'en',french:'fr',arabic:'ar'}[language]
  if(code)form.set('language',code)
  const r=await request(p.base+'/audio/transcriptions',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+key},body:form,signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])})
  if(!r.ok)throw failure(p.name,r.status)
  return String((await r.json()).text??'').trim()
}
export async function reply({config,mode='local',cloud:target,origin,body,signal,desk=false,request=fetch}){
  const cloud=fallback=>!target||target.id==='gemini'&&!desk?geminiChat(target?{key:target.key,gemini:target.model}:config,body,signal,{desk,request,fallback}):
    compatibleChat(target,body,signal,{desk,request,fallback})
  if(mode==='gemini'||mode==='cloud')return cloud(false)
  if(!['backup','local'].includes(mode))throw Error('Invalid model mode')
  try{
    const r=await request(origin+'/api/chat',{
      method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
      signal:mode==='backup'?AbortSignal.any([signal,AbortSignal.timeout(55000)]):signal,
      body:JSON.stringify(body)
    })
    if(!r.ok)throw Error('Local model unavailable')
    if(body.stream)return r
    const data=await r.json()
    if(!data.message?.content?.trim()&&!data.message?.tool_calls?.length)throw Error('Empty reply')
    return {...data,provider:'Ollama',model:body.model,fallback:false}
  }catch(e){
    // Never replay an interrupted turn or a partially presented stream.
    if(mode!=='backup'||signal.aborted)throw e
    return cloud(true)
  }
}
