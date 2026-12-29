// What the page knows right now. Every module reads and changes this one object.
export const present=globalThis.location?.pathname==='/present'
export const app={
  config:null,          // from GET /config
  chats:[],             // saved chats, newest first
  current:null,         // the open chat
  mode:'chat',          // 'chat' or 'desk'
  engine:{mode:'local',model:''}, // who answers: local, cloud, or local with a cloud backup
  consent:false,        // cloud questions were allowed until this tab closes
  cloudEar:'',          // cloud provider that turns speech into text, off by default
  busy:null,            // AbortController of the running answer
  offline:false,needsModel:false,warming:false,
  attachment:null,      // {name,text} or {name,image} or {name,passages}
  reading:null,         // a file that is still being read
  longFiles:new Map(),  // chat id → passages of long files, for this tab only
  stats:{},             // timings of the last answer
  service:null          // evidence of the last desk answer
}
export const cloudOnly=()=>app.engine.mode==='cloud'
export const deskMode=()=>app.mode==='desk'&&!!app.config?.desk
export const providerName=id=>app.config.providers?.find(p=>p.id===id)?.name||'the cloud'

/** Choices that survive a restart. A blocked storage only costs the memory. */
export const saved={
  get(key,fallback=''){try{return localStorage.getItem('nomi.'+key)??fallback}catch{return fallback}},
  set(key,value){try{localStorage.setItem('nomi.'+key,String(value))}catch{}},
  on:(key,fallback=true)=>saved.get(key,fallback?'on':'off')==='on',
  turn:(key,on)=>saved.set(key,on?'on':'off')
}
