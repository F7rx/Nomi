import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {startFlow} from './automation.mjs'
import {context,plan,finish} from './desk.mjs'

const webhook='http://127.0.0.1:5689/webhook/nomi-campus'
const jobs=new Map(), children=[]
let callbacks,starting
export async function closeServices(){
 callbacks?.close()
 callbacks?.closeAllConnections()
 callbacks=null
 for(const child of children.splice(0)){
  if(!child.pid||child.exitCode!==null)continue
  if(child.connected){
   const ended=once(child,'exit')
   child.send('stop',()=>{})
   await Promise.race([ended,sleep(6500,null,{ref:false})])
  }
  if(child.exitCode===null)child.kill()
 }
 starting=null
}
async function launch(){
 const app=createServer(async(req,res)=>{
  const send=(code,data={})=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
  if(req.headers.host!=='127.0.0.1:13221'||req.headers.origin||req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return send(403)
  try{
   let raw=''
   req.setEncoding('utf8')
   for await(const chunk of req){raw+=chunk;if(raw.length>80000)return send(413)}
   const job=jobs.get(JSON.parse(raw).ticket)
   if(!job||job.signal.aborted||!job.stage||req.url!=='/stage/'+job.stage)return send(403)
   const stage=job.stage
   job.stage=null
   let data
   if(stage==='retrieve'){data=await context(job);job.stage='plan'}
   else if(stage==='plan'){data=await plan(job,job.origin,job.model);job.stage='act'}
   else if(stage==='act'){
    job.done=await finish(job)
    data={ticket:job.ticket,...job.done.result}
    job.stage='reply'
   }else if(stage==='reply')data={ticket:job.ticket,answer:job.done.result.answer}
   else return send(403)
   send(200,data)
  }catch{send(502)}
 })
 callbacks=app
 app.listen(13221,'127.0.0.1')
 await once(app,'listening')
 await startFlow(children)
 children.at(-1).once('exit',()=>{if(callbacks===app){app.close();starting=null}})
}
export async function ready(){
 if(!starting)starting=launch().catch(async e=>{await closeServices();throw e})
 return starting
}
export async function run(input,origin,model,signal,chat){
 signal.throwIfAborted()
 await ready()
 signal.throwIfAborted()
 if(jobs.size>=3)throw Error('Busy')
 const ticket=randomUUID(),t=performance.now()
 // The provider callback stays in this process. Neither provider credentials nor
 // configuration are serialized to n8n or accepted from a stage request.
 const deadline=AbortSignal.any([signal,AbortSignal.timeout(115000)])
 const job={...input,ticket,stage:'retrieve',signal:deadline,origin,model,chat}
 jobs.set(ticket,job)
 try{
  const res=await fetch(webhook,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket,text:input.text}),signal:deadline,redirect:'error'})
  if(!res.ok)throw Error('Webhook failed')
  const reply=await res.json()
  if(reply.ticket!==ticket||job.stage!==null||!job.done||reply.answer!==job.done.result.answer)throw Error('Unverified reply')
  const {answer,spoken,...service}=job.done.result
  service.topic=job.topic
  service.metrics.workflow=Math.round(performance.now()-t)
  return {message:{role:'assistant',content:answer},service,spoken,done:true}
 }finally{jobs.delete(ticket)}
}
