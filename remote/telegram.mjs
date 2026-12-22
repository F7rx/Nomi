import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'

export function command(update,owner,now=Date.now()){
  const m=update.message
  if(!m||m.chat?.type!=='private'||String(m.chat.id)!==owner||String(m.from?.id)!==owner||m.from?.is_bot||m.forward_origin||!Number.isInteger(m.date)||Math.abs(now-m.date*1000)>120000)return
  const input=m.text?.trim()||''
  if(input==='/status'||input==='/focus')return {op:input.slice(1)}
  if(input.startsWith('/ask ')&&input.length<=1000)return {op:'ask',text:input.slice(5)}
  return {op:'help'}
}
export async function execute(cmd,env,request=fetch){
  const post=(url,data,extra={})=>request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),headers:{'Content-Type':'application/json',...extra},body:JSON.stringify(data)})
  if(cmd.op==='help')return 'Use /status, /ask question or /focus for 25 minutes.'
  if(cmd.op==='focus'){
    if(!env.NOMI_N8N_KEY)return 'Focus workflow is disabled.'
    const r=await post('http://127.0.0.1:5678/webhook/nomi-focus',{minutes:25},{'X-Nomi-Key':env.NOMI_N8N_KEY})
    return r.ok?'Focus request accepted for 25 minutes.':'Focus request failed.'
  }
  const paired=env.NOMI_USE_DESKTOP==='1'
  const root=paired?'http://127.0.0.1:3212/api/':'http://127.0.0.1:11434/api/'
  const auth=paired?{Authorization:'Bearer '+env.NOMI_BRIDGE_KEY}:{}
  let model=env.OLLAMA_MODEL||'qwen3:4b'
  if(cmd.op==='ask'&&env.NOMI_DEMO==='1')return 'Laptop presentation in progress. Phone inference paused.'
  if(paired){
    if(!/^[a-f0-9]{64}$/i.test(env.NOMI_BRIDGE_KEY||''))return 'Desktop pairing is missing.'
    const r=await request(root+'tags',{headers:auth,redirect:'error',signal:AbortSignal.timeout(4000)})
    if(!r.ok)return 'Desktop pairing check failed.'
    const tags=(await r.json()).models
    if(tags.length!==1||!tags[0].name||/cloud/i.test(tags[0].name))return 'Check the private desktop model.'
    model=tags[0].name
    if(cmd.op==='status')return 'Desktop online. Model installed.'
  }
  if(cmd.op==='status'){
    const r=await request(root+'tags',{redirect:'error',signal:AbortSignal.timeout(4000)})
    return r.ok&&(await r.json()).models.some(m=>m.name===model)?'Desktop online. Model installed.':'Desktop online. Check the model tag.'
  }
  if(/cloud/i.test(model))return 'Choose a local model first.'
  const r=await post(root+'chat',{model,stream:false,think:false,options:{num_ctx:4096,num_predict:160},messages:[{role:'user',content:cmd.text}]},auth)
  return r.ok&&(await r.json()).message?.content?.trim().slice(0,3500)||'No response from the local model.'
}
if(import.meta.main){
  const env=process.env,owner=env.NOMI_TELEGRAM_OWNER,token=env.NOMI_TELEGRAM_TOKEN
  if(!/^[1-9]\d+$/.test(owner||'')||!/^\d+:[\w-]+$/.test(token||''))throw Error('Missing private Telegram settings')
  async function api(method,data){
    const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(40000)})
    if(!r.ok)throw Error('Telegram unavailable')
    return (await r.json()).result
  }
  mkdirSync('data',{recursive:true})
  const file='data/telegram-offset'
  let offset=0
  try{offset=Number(readFileSync(file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
  if(!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid Telegram offset')
  for(;;){
    try{
      const updates=await api('getUpdates',{offset,timeout:25,allowed_updates:['message']})
      for(const u of updates){
        if(!Number.isSafeInteger(u.update_id)||u.update_id<offset)continue
        const cmd=command(u,owner)
        // At-most-once dispatch. A crash can drop a command, never retry a timer blindly.
        writeFileSync(file+'.tmp',String(u.update_id+1))
        renameSync(file+'.tmp',file)
        offset=u.update_id+1
        if(!cmd)continue
        const text=await execute(cmd,env).catch(()=> 'Service unavailable. Check the desktop before retrying.')
        await api('sendMessage',{chat_id:owner,text,link_preview_options:{is_disabled:true}})
      }
    }catch{console.warn('Polling or delivery failed. Check network, bot configuration and webhook conflicts.');await delay(5000)}
  }
}
