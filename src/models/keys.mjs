// API keys for optional cloud models. A key lives in this process only, unless the
// user asks to remember it. Then Windows encrypts it for that account (DPAPI).
// No endpoint, log line or child process ever receives a key.
import {spawn} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'

export const providers={
  gemini:{name:'Gemini',env:'GEMINI_API_KEY',base:'https://generativelanguage.googleapis.com/v1beta/openai',page:'https://aistudio.google.com/apikey',
    chat:/^gemini-(?!.*(?:embedding|image|tts|live|audio|robotics|computer|omni))/,prefer:/^gemini-[\d.]+-flash$/},
  openai:{name:'OpenAI',env:'OPENAI_API_KEY',base:'https://api.openai.com/v1',page:'https://platform.openai.com/api-keys',speech:'gpt-4o-mini-transcribe',
    chat:/^(?:gpt-|o\d)(?!.*(?:audio|realtime|image|tts|transcribe|search|instruct|codex|oss|live))/,prefer:/^gpt-[\d.]+-mini$/},
  groq:{name:'Groq',env:'GROQ_API_KEY',base:'https://api.groq.com/openai/v1',page:'https://console.groq.com/keys',speech:'whisper-large-v3-turbo',temperature:0,
    chat:/^(?!.*(?:whisper|tts|guard|orpheus|safeguard|distil))/,prefer:/gpt-oss-120b|llama-3\.3-70b/},
  openrouter:{name:'OpenRouter',env:'OPENROUTER_API_KEY',base:'https://openrouter.ai/api/v1',page:'https://openrouter.ai/settings/keys',check:'/key',temperature:0,
    chat:/^(?!.*(?:embed|image|audio))/,prefer:/mini|flash|haiku/}
}
export const keyVariables=[...Object.values(providers).map(p=>p.env),'GOOGLE_API_KEY']
const usable=key=>typeof key==='string'&&/^[!-~]{10,256}$/.test(key)

// Keep the key off the command line, where other programs could read it.
function dpapi(script,text){
  return new Promise((resolve,reject)=>{
    const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','ignore']})
    let out=''
    child.stdout.on('data',d=>{out+=d})
    child.on('error',reject)
    child.on('exit',code=>code===0&&out.trim()?resolve(out.trim()):reject(Error('Windows could not protect the key')))
    child.stdin.end(text)
  })
}
const seal=key=>dpapi('$k=[Console]::In.ReadToEnd().Trim();ConvertTo-SecureString $k -AsPlainText -Force|ConvertFrom-SecureString',key)
const open=text=>dpapi('$s=ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim());[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))',text)

export function keyring({initial={},file=null,request=fetch,protect={seal,open}}={}){
  const keys=new Map(),lists=new Map(),remembered=new Set()
  for(const [id,key] of Object.entries(initial))if(providers[id]&&usable(key))keys.set(id,key)
  const read=()=>{try{return JSON.parse(readFileSync(file,'utf8'))}catch{return {}}}
  const write=data=>{
    if(!Object.keys(data).length)return rmSync(file,{force:true})
    mkdirSync(dirname(file),{recursive:true})
    writeFileSync(file,JSON.stringify(data))
  }
  const loaded=(async()=>{
    if(!file||!existsSync(file))return
    // A copied file cannot be opened by another account. Skip it and ask again.
    await Promise.all(Object.entries(read()).map(async([id,text])=>{
      if(!providers[id]||keys.has(id))return
      const key=await protect.open(text).catch(()=>null)
      if(usable(key)){keys.set(id,key);remembered.add(id)}
    }))
  })()
  async function list(id,key=keys.get(id)){
    const p=providers[id]
    if(!key)throw Object.assign(Error('No key'),{code:'no-key'})
    const get=path=>request(p.base+path,{redirect:'error',headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(20000)})
      .catch(()=>{throw Object.assign(Error('Offline'),{code:'offline'})})
    // OpenRouter lists its models without a key, so check the key itself first.
    for(const path of [p.check,'/models'].filter(Boolean)){
      const r=await get(path)
      if([400,401,403].includes(r.status))throw Object.assign(Error('Key rejected'),{code:'rejected'})
      if(!r.ok)throw Object.assign(Error('Provider error'),{code:r.status===429?'limit':'provider'})
      if(path!=='/models')continue
      const names=((await r.json()).data??[]).filter(m=>!m.supported_parameters||m.supported_parameters.includes('tools'))
        .map(m=>String(m.id).replace(/^models\//,'')).filter(m=>/^[\w.:/~-]{1,120}$/.test(m)&&p.chat.test(m)).sort()
      const first=names.findLast(m=>p.prefer.test(m))
      const models=first?[first,...names.filter(m=>m!==first)]:names
      lists.set(id,models)
      return models
    }
  }
  return {
    loaded,
    get:id=>keys.get(id),
    has:id=>keys.has(id),
    /** Test the key before keeping it, so a typo is caught here and not in a reply. */
    async connect(id,key,remember=false){
      if(!Object.hasOwn(providers,id)||!usable(key))throw Object.assign(Error('Invalid key'),{code:'format'})
      const models=await list(id,key)
      keys.set(id,key)
      remembered.delete(id)
      if(file){
        const data=read()
        delete data[id]
        if(remember)try{data[id]=await protect.seal(key);remembered.add(id)}catch{}
        write(data)
      }
      return {models,remembered:remembered.has(id)}
    },
    forget(id){
      keys.delete(id);lists.delete(id);remembered.delete(id)
      if(file&&existsSync(file)){const data=read();delete data[id];write(data)}
    },
    list,
    view:()=>Object.entries(providers).map(([id,p])=>({id,name:p.name,page:p.page,speech:!!p.speech,connected:keys.has(id),remembered:remembered.has(id),models:lists.get(id)??null}))
  }
}
