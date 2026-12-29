// The only door to Ollama. It accepts chat requests from this computer, checks their shape
// and passes on known fields for known models. It never runs a tool or follows an address.
import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'

/** Tool definitions are descriptions only. Returns null when one has the wrong shape. */
export function toolList(tools){
  if(tools===undefined)return []
  if(!Array.isArray(tools)||tools.length>8||JSON.stringify(tools).length>12000)return null
  const list=tools.map(t=>t?.type==='function'&&/^[a-z][a-z0-9_]{0,40}$/i.test(t.function?.name)&&typeof t.function.description==='string'&&t.function.parameters?.type==='object'?
    {type:'function',function:{name:t.function.name,description:t.function.description,parameters:t.function.parameters}}:null)
  return list.includes(null)?null:list
}
const validMessage=m=>['system','user','assistant','tool'].includes(m?.role)&&typeof m.content==='string'&&
  (m.images===undefined||Array.isArray(m.images)&&m.images.every(i=>typeof i==='string'))&&
  (m.tool_calls===undefined||m.role==='assistant'&&Array.isArray(m.tool_calls)&&m.tool_calls.length<=8&&m.tool_calls.every(c=>typeof c?.function?.name==='string'))
const optionNames=['num_ctx','num_predict','temperature','top_p','top_k']

/** `allowed` is a live list of model names, and `route` gives the Ollama that holds one. */
export function gateway({allowed,route,request=fetch}){
  return createServer(async(req,res)=>{
    const fail=code=>{res.writeHead(code,{'Content-Type':'application/json'});res.end('{}')}
    if(req.headers.origin||req.headers.host!=='127.0.0.1:'+req.socket.localPort)return fail(403)
    if(req.method!=='POST'||req.url!=='/api/chat')return fail(404)
    const stop=new AbortController()
    res.on('close',()=>stop.abort())
    try{
      const chunks=[]
      let size=0
      for await(const c of req){
        if((size+=c.length)>6000000)return fail(413)
        chunks.push(c)
      }
      let data
      try{data=JSON.parse(Buffer.concat(chunks))}catch{return fail(400)}
      if(!allowed.includes(data?.model))return fail(403)
      const tools=toolList(data.tools)
      if(!tools||!Array.isArray(data.messages)||!data.messages.length||!data.messages.every(validMessage))return fail(400)
      const options=Object.fromEntries(optionNames.filter(n=>Number.isFinite(data.options?.[n])).map(n=>[n,data.options[n]]))
      if(process.env.NOMI_CPU==='1')options.num_gpu=0
      const body={model:data.model,stream:data.stream!==false,think:data.think===true,options,
        messages:data.messages.map(({role,content,images,tool_calls,tool_name,tool_call_id})=>({role,content,images,tool_calls,tool_name,tool_call_id})),
        ...(tools.length?{tools}:{}),...(data.format==='json'?{format:'json'}:{})}
      const r=await request(route(data.model)+'/api/chat',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.any([stop.signal,AbortSignal.timeout(175000)])})
      if(!r.ok)return fail(r.status)
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Content-Type',r.headers.get('content-type')||'application/json')
      await pipeline(Readable.fromWeb(r.body),res)
    }catch{if(!res.headersSent&&!res.destroyed)fail(502);else res.destroy()}
  })
}
