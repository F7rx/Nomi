// The model page: what this computer can run, what is installed, downloads,
// switching and speed tests. Model names and sizes leave this module, keys never do.
import {cpus,homedir,totalmem} from 'node:os'
import {statfs} from 'node:fs/promises'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
import {chatModels,speechPacks,voicePacks,setups,fit,recommend,validName,fullName} from './catalog.mjs'
import {localModels,contextSize} from './chat.mjs'

const GB=1e9
const problem=(code,message)=>Object.assign(Error(message),{code})
const messages={
  'no-ollama':'Ollama is not running.',disk:'Not enough free disk space for this download.',name:'That is not a valid Ollama model name.',
  missing:'Ollama has no model with that name.',network:'The download stopped. Check your internet connection and try again.',
  load:'This model could not start. It may need more memory than this computer has free.',busy:'Another model is loading. Try again in a moment.'
}
export const readEngine=file=>{try{const v=JSON.parse(readFileSync(file,'utf8'));return validName(v.model)?v:{}}catch{return {}}}

/**
 * @param host  functions the launcher provides:
 *   origin(model) the private Ollama server that holds a model, or null
 *   library()     models in Ollama's own folder when Nomi keeps a separate one
 *   allow(names)  let these models through the local gateways
 *   retry()       look for Ollama again after it was installed
 */
export function createHub({host,gpu=null,store=null,file=null,speech,download,onChange=()=>{},request=fetch}){
  const state={current:'',vision:null,installed:[],jobs:[],loading:'',placement:null,error:''}
  const shown=new Map()
  let running=null,serial=0,refreshing
  const post=async(origin,path,body,signal)=>{
    if(!origin)throw problem('no-ollama',messages['no-ollama'])
    return request(origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal})
  }
  const machine=async()=>{
    const disk=store&&await statfs(store).catch(()=>statfs(homedir())).catch(()=>null)
    return {gpu:gpu?.name??'',vram:gpu?.vram??0,ram:Math.round(totalmem()/2**30),cpu:cpus()[0]?.model.trim()??'',cores:cpus().length/2,free:disk?disk.bavail*disk.bsize/GB:null}
  }
  async function describe(origin,m){
    const key=m.digest+m.name
    if(!shown.has(key)){
      const info=await post(origin,'/api/show',{model:m.name},AbortSignal.timeout(15000)).then(r=>r.ok?r.json():null).catch(()=>null)
      if(!info)return null
      shown.set(key,{tools:!!info.capabilities?.includes('tools'),sees:!!info.capabilities?.includes('vision'),chat:info.capabilities?.includes('completion')!==false,parameters:info.details?.parameter_size??''})
    }
    return shown.get(key)
  }
  function refresh(){
    return refreshing??=(async()=>{
      const own=host.origin(''),names=[]
      if(own){
        const {models=[]}=await request(own+'/api/tags',{signal:AbortSignal.timeout(15000)}).then(r=>r.json())
        const local=new Set(localModels(models))
        for(const m of models.filter(m=>local.has(m.name))){
          const about=await describe(own,m)
          if(about?.chat!==false)names.push({id:m.name,gb:m.size/GB,...about,library:false})
        }
      }
      // Models in Ollama's own folder are listed from disk and only opened on use.
      const library=(host.library?.()??[]).filter(m=>!names.some(n=>n.id===m.id))
      state.installed=[...names,...library.map(m=>({...m,library:true}))]
      await host.allow?.(names.map(n=>n.id))
      if(state.current&&!state.installed.some(m=>m.id===state.current))state.current=''
      pickVision()
      onChange(state)
      return state.installed
    })().finally(()=>{refreshing=null})
  }
  function pickVision(){
    const own=state.installed.find(m=>m.id===state.current)
    state.vision=own?.sees?own.id:state.installed.find(m=>m.sees&&!m.library)?.id??null
  }
  /** Load a model, free the previous one and remember the choice for next time. */
  async function use(id){
    if(state.loading)throw problem('busy',messages.busy)
    const model=state.installed.find(m=>m.id===id)
    if(!model)throw problem('missing','That model is not installed.')
    state.loading=id;state.error=''
    try{
      if(model.library)await host.openLibrary(id)
      const previous=state.current,signal=AbortSignal.timeout(300000)
      // Two large models do not fit side by side, so release the old one first.
      if(previous&&previous!==id)await post(host.origin(previous),'/api/generate',{model:previous,keep_alive:0},signal).then(r=>r.arrayBuffer()).catch(()=>{})
      const r=await post(host.origin(id),'/api/generate',{model:id,keep_alive:'30m',options:{num_ctx:contextSize}},signal).catch(e=>{throw e.code==='no-ollama'?e:problem('load',messages.load)})
      if(!r.ok){
        if(previous&&previous!==id)post(host.origin(previous),'/api/generate',{model:previous,keep_alive:'30m',options:{num_ctx:contextSize}}).then(r=>r.arrayBuffer()).catch(()=>{})
        throw problem('load',messages.load)
      }
      await r.arrayBuffer()
      state.current=id
      pickVision()
      state.placement=await placement(id)
      if(file){mkdirSync(dirname(file),{recursive:true});writeFileSync(file,JSON.stringify({model:id}))}
      onChange(state)
    }catch(e){state.error=e.message;throw e}
    finally{state.loading=''}
  }
  async function placement(id){
    const list=await request(host.origin(id)+'/api/ps',{signal:AbortSignal.timeout(8000)}).then(r=>r.json()).catch(()=>null)
    const p=list?.models?.find(m=>m.name===id)
    return p?{model:id,device:p.size_vram>=p.size?'GPU':p.size_vram>0?'GPU + CPU':'CPU',gpuMiB:Math.round(p.size_vram/2**20),loadedMiB:Math.round(p.size/2**20)}:null
  }
  /** Measure the loaded model. Speech runs at roughly 4 tokens a second. */
  async function test(){
    if(!state.current)throw problem('missing','Choose a model first.')
    const start=performance.now()
    const r=await post(host.origin(state.current),'/api/chat',{model:state.current,stream:false,think:false,keep_alive:'30m',options:{num_ctx:contextSize,num_predict:120,temperature:0},
      messages:[{role:'user',content:'Explain in five short sentences how a printer puts text on paper.'}]},AbortSignal.timeout(120000))
    if(!r.ok)throw problem('load',messages.load)
    const d=await r.json()
    return {model:state.current,tokensPerSecond:Math.round(d.eval_count*1e10/d.eval_duration)/10,ms:Math.round(performance.now()-start),placement:state.placement=await placement(state.current)}
  }
  const view=j=>({id:j.id,kind:j.kind,target:j.target,name:j.name,status:j.status,done:j.done,total:j.total,speed:j.speed,error:j.error})
  function enqueue(kind,target,{name=target,total=0,setup=null}={}){
    const same=state.jobs.find(j=>j.target===target&&['waiting','downloading','checking'].includes(j.status))
    if(same){same.setup??=setup;return same}
    state.jobs=state.jobs.filter(j=>j.target!==target).slice(-8)
    const job={id:++serial,kind,target,name,status:'waiting',done:0,total,speed:0,error:'',setup,stop:new AbortController()}
    state.jobs.push(job)
    work()
    return job
  }
  async function work(){
    if(running)return
    const job=running=state.jobs.find(j=>j.status==='waiting')
    if(!job)return
    job.status='downloading'
    let mark=performance.now(),seen=0
    const progress=(done,total)=>{
      const now=performance.now()
      job.done=done
      if(total)job.total=Math.max(total,done)
      if(now-mark>900){const s=(done-seen)/((now-mark)/1000);if(s>=0)job.speed=job.speed?job.speed*.7+s*.3:s;mark=now;seen=done}
    }
    try{
      const {free}=await machine()
      if(free!==null&&job.total/GB+1>free)throw problem('disk',messages.disk)
      job.stop.signal.throwIfAborted()
      if(job.kind==='chat')await pull(job,progress)
      else{await download(job.target,{signal:job.stop.signal,onProgress:done=>progress(Math.min(done,job.total))});speech?.changed?.()}
      job.done=job.total;job.status='done'
      if(job.kind==='chat')await refresh();else onChange(state)
      if(job.setup)await finishSetup(job.setup)
    }catch(e){
      job.status=job.stop.signal.aborted?'cancelled':'failed'
      if(job.status==='failed'){job.error=e.code&&messages[e.code]?e.message:messages.network;state.error=job.error}
      if(job.setup)for(const other of state.jobs)if(other.setup===job.setup&&other.status==='waiting')other.status='cancelled'
    }finally{running=null;work()}
  }
  async function pull(job,progress){
    const r=await post(host.origin(''),'/api/pull',{model:job.target},job.stop.signal)
    if(!r.ok)throw problem('missing',messages.missing)
    const layers=new Map()
    let buffer='',finished=false
    for await(const text of r.body.pipeThrough(new TextDecoderStream())){
      const lines=(buffer+text).split('\n');buffer=lines.pop()
      for(const line of lines.filter(Boolean)){
        const e=JSON.parse(line)
        if(e.error)throw /not exist|not found|manifest/i.test(e.error)?problem('missing',messages.missing):/space/i.test(e.error)?problem('disk',messages.disk):problem('network',messages.network)
        if(e.digest&&e.total){layers.set(e.digest,[e.completed??0,e.total]);const all=[...layers.values()];progress(all.reduce((s,l)=>s+l[0],0),all.reduce((s,l)=>s+l[1],0))}
        if(/^(?:verifying|writing)/.test(e.status))job.status='checking'
        if(e.status==='success')finished=true
      }
    }
    if(!finished)throw problem('network',messages.network)
  }
  const pack=id=>[...speechPacks,...voicePacks].find(p=>p.id===id)
  const hasPack=id=>speech.installed().includes(id)
  function pullChat(name,setup){
    if(!validName(name))throw problem('name',messages.name)
    const id=fullName(name),known=chatModels.find(m=>m.id===id)
    if(!host.origin(''))throw problem('no-ollama',messages['no-ollama'])
    return enqueue('chat',id,{name:known?.name??id,total:(known?.gb??0)*GB,setup})
  }
  function pullPack(id,setup){
    const p=pack(id)
    if(!p)throw problem('missing','Unknown download.')
    return enqueue('voice',id,{name:p.name,total:p.bytes,setup})
  }
  const setupReady=s=>state.installed.some(m=>m.id===s.chat&&!m.library)&&hasPack(s.speech)&&hasPack(s.voice)
  async function finishSetup(id){
    const s=setups.find(s=>s.id===id)
    if(setupReady(s))await use(s.chat).catch(()=>{})
  }
  async function applySetup(id){
    const s=setups.find(s=>s.id===id)
    if(!s)throw problem('missing','Unknown setup.')
    if(setupReady(s))return use(s.chat)
    if(!state.installed.some(m=>m.id===s.chat&&!m.library))pullChat(s.chat,id)
    for(const p of [s.speech,s.voice])if(!hasPack(p))pullPack(p,id)
  }
  async function snapshot(){
    const about=await machine(),have=new Set(state.installed.filter(m=>!m.library).map(m=>m.id)),packs=speech.installed()
    // Ollama reports the graphics card, so without it any suggestion would be a guess.
    const suggestion=host.origin('')?recommend(about):null
    // The launcher loads the first model itself, so ask where it landed.
    if(state.current&&!state.loading&&state.placement?.model!==state.current)state.placement=await placement(state.current)
    return {
      ollama:!!host.origin(''),machine:about,current:state.current,vision:state.vision,loading:state.loading,error:state.error,placement:state.placement,recommend:suggestion,
      installed:state.installed.map(m=>{
        const known=chatModels.find(c=>c.id===m.id),memory=known?.memory??m.gb*.95+.3
        return {...m,gb:+m.gb.toFixed(1),name:known?.name??m.id,note:known?.note??'',memory,fit:fit(memory,about)}
      }),
      suggested:chatModels.filter(m=>!have.has(m.id)).map(m=>({...m,fit:fit(m.memory,about)})),
      speech:speechPacks.map(p=>({...p,installed:packs.includes(p.id)})),voices:voicePacks.map(p=>({...p,installed:packs.includes(p.id)})),
      setups:setups.map(s=>{
        const chat=chatModels.find(m=>m.id===s.chat),extra=[s.speech,s.voice].filter(p=>!packs.includes(p)).map(pack)
        return {...s,chatName:chat.name,speechName:pack(s.speech).name,voiceName:pack(s.voice).name.split(' · ')[0]+(s.voice==='kokoro'?' · Heart':' · Lessac'),memory:chat.memory,fit:fit(chat.memory,about),
          download:(have.has(s.chat)?0:chat.gb)+extra.reduce((n,p)=>n+p.bytes,0)/GB,ready:setupReady(s),active:state.current===s.chat}
      }),
      jobs:state.jobs.map(view)
    }
  }
  return {
    state,refresh,use,test,pullChat,pullPack,applySetup,snapshot,
    cancel(id){
      const job=state.jobs.find(j=>j.id===id)
      if(!job)return
      if(job.status==='waiting')job.status='cancelled'
      job.stop.abort()
    },
    start(current){state.current=current;pickVision()},
    async retry(){await host.retry?.();if(!host.origin(''))throw problem('no-ollama','Ollama was not found. Install it, then try again.');await refresh()},
    close(){for(const j of state.jobs)j.stop.abort()}
  }
}
