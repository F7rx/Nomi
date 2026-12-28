import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {timingSafeEqual} from 'node:crypto'

// Tool definitions are descriptions only. The bridge never executes a tool or
// follows a URL. It checks shape and size, then forwards to the local model.
export function toolList(tools){
  if(tools===undefined)return []
  if(!Array.isArray(tools)||tools.length>8||JSON.stringify(tools).length>12000)return null
  const list=tools.map(t=>t?.type==='function'&&/^[a-z][a-z0-9_]{0,40}$/i.test(t.function?.name)&&typeof t.function.description==='string'&&t.function.parameters?.type==='object'?
    {type:'function',function:{name:t.function.name,description:t.function.description,parameters:t.function.parameters}}:null)
  return list.includes(null)?null:list
}
function validMessage(m){
  return ['system','user','assistant','tool'].includes(m?.role)&&typeof m.content==='string'&&
    (m.images===undefined||Array.isArray(m.images)&&m.images.every(i=>typeof i==='string'))&&
    (m.tool_calls===undefined||m.role==='assistant'&&Array.isArray(m.tool_calls)&&m.tool_calls.length<=8&&m.tool_calls.every(c=>typeof c?.function?.name==='string'))
}
export function remote(url){
  const u=new URL(url)
  if(u.protocol!=='https:'||!u.hostname.endsWith('.ts.net')||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Expected a private Tailscale Serve HTTPS origin')
  return u.origin
}
// `route` lets the launcher send one model to a second private Ollama.
export function bridge({desktop,origin,route=()=>null,key,models,request=fetch}){
  if(!/^[a-f0-9]{64}$/i.test(key||''))throw Error('Set NOMI_BRIDGE_KEY to 32 random bytes encoded as hex')
  const expected=Buffer.from('Bearer '+key)
  return createServer(async(req,res)=>{
    const fail=code=>{res.writeHead(code,{'Content-Type':'application/json'});res.end('{}')}
    const path=req.url
    if(req.headers.origin)return fail(403)
    if(desktop){
      const got=Buffer.from(req.headers.authorization||'')
      if(got.length!==expected.length||!timingSafeEqual(got,expected))return fail(401)
    }else if(req.headers.host!=='127.0.0.1:'+req.socket.localPort)return fail(403)
    const tags=path==='/api/tags'&&req.method==='GET'
    if(!tags&&!(req.method==='POST'&&['/api/chat','/api/embed'].includes(path)))return fail(404)
    const stop=new AbortController()
    res.on('close',()=>stop.abort())
    try{
      let body,target=origin
      if(!tags){
        const chunks=[]
        let size=0
        for await(const c of req){
          if((size+=c.length)>6000000)return fail(413)
          chunks.push(c)
        }
        let data
        try{data=JSON.parse(Buffer.concat(chunks))}catch{return fail(400)}
        if(!models.includes(data?.model))return fail(403)
        target=route(data.model)??origin
        if(path==='/api/embed'){
          if(!Array.isArray(data.input)||data.input.length>64||data.input.some(s=>typeof s!=='string'||s.length>3000))return fail(400)
          body=JSON.stringify({model:data.model,input:data.input})
        }else{
          const tools=toolList(data.tools)
          if(!tools||!Array.isArray(data.messages)||!data.messages.length||!data.messages.every(validMessage))return fail(400)
          body=JSON.stringify({model:data.model,messages:data.messages.map(({role,content,images,tool_calls,tool_name,tool_call_id})=>({role,content,images,tool_calls,tool_name,tool_call_id})),...(tools.length?{tools}:{}),...(data.format==='json'?{format:'json'}:{}),stream:data.stream!==false,think:false,options:{...(desktop&&process.env.NOMI_CPU==='1'?{num_gpu:0}:{}),...(data.options?.temperature===0?{temperature:0}:{}),num_ctx:4096,num_predict:[24,64,160,256,512].includes(data.options?.num_predict)?data.options.num_predict:1024}})
        }
      }
      const headers={'Content-Type':'application/json'}
      if(!desktop)headers.Authorization='Bearer '+key
      const r=await request(target+path,{method:req.method,headers,body,redirect:'error',signal:AbortSignal.any([stop.signal,AbortSignal.timeout(desktop?165000:175000)])})
      if(!r.ok)return fail(r.status)
      res.setHeader('Cache-Control','no-store')
      if(tags){
        const list=(await r.json()).models.filter(m=>models.includes(m.name)).map(({name})=>({name}))
        res.setHeader('Content-Type','application/json')
        return res.end(JSON.stringify({models:list}))
      }
      res.setHeader('Content-Type',r.headers.get('content-type')||'application/json')
      await pipeline(Readable.fromWeb(r.body),res)
    }catch{if(!res.headersSent&&!res.destroyed)fail(502);else res.destroy()}
  })
}
if(import.meta.main){
  const e=process.env, mode=process.argv[2]
  if(!['desktop','laptop'].includes(mode))throw Error('Choose desktop or laptop')
  const desktop=mode==='desktop', port=desktop?3212:11435
  bridge({desktop,origin:desktop?'http://127.0.0.1:11434':remote(e.NOMI_HOME),key:e.NOMI_BRIDGE_KEY,
    models:[e.OLLAMA_MODEL||'qwen3:4b',e.EMBED_MODEL||'nomic-embed-text',e.VISION_MODEL].filter(Boolean)
  }).listen(port,'127.0.0.1',()=>console.log('Nomi '+mode+' bridge on loopback '+port))
}

