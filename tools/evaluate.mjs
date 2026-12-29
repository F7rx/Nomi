// Scored end-to-end check of the live desk: speech, n8n, agent, tools, memory, retrieval,
// refusals and hand-overs. Chats use an in-memory database.
//   npm run evaluate                                    the café desk, on a private stack
//   npm run evaluate -- --desk=print                    another desk with questions in tools/questions/
//   npm run evaluate -- --url=http://127.0.0.1:13219    use a running Nomi
//   npm run evaluate -- --group=Orders                  run one subject, without saving
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {context} from '../web/js/chat/context.js'

const deskId=process.argv.find(a=>a.startsWith('--desk='))?.slice(7)??'cafe',held=process.argv.includes('--held-out')
if(!/^[a-z0-9-]+$/.test(deskId)||!existsSync(new URL('questions/'+deskId+'.mjs',import.meta.url)))throw Error('There are no questions for this desk in tools/questions/.')
const {groups,heldOut=[]}=await import('./questions/'+deskId+'.mjs')
const middle=list=>{const s=list.filter(Number.isFinite).sort((a,b)=>a-b);return s.length?s[Math.floor(s.length/2)]:null}

if(import.meta.main){
  const root=new URL('../',import.meta.url)
  let base=process.argv.find(a=>a.startsWith('--url='))?.slice(6),stack
  if(!base){
    stack=spawn(process.execPath,['src/launcher/start.mjs','--present','--open','--no-browser','--tray'],{cwd:root,stdio:['pipe','pipe','inherit']})
    base=await new Promise((resolve,reject)=>{
      let ui
      createInterface({input:stack.stdout}).on('line',line=>{
        if(line.startsWith('NOMI_UI='))ui=line.slice(8)
        if(line.startsWith('NOMI_READY='))resolve(ui)
      })
      stack.once('exit',()=>reject(Error('Nomi did not start. Run npm start to see the reason.')))
    })
  }
  const send=async(path,body,headers={'Content-Type':'application/json'})=>{
    const r=await fetch(base+'/'+path,{method:'POST',headers,body:Buffer.isBuffer(body)?body:JSON.stringify(body),signal:AbortSignal.timeout(150000)})
    if(!r.ok)throw Error(path+' HTTP '+r.status)
    return r
  }
  const rows=[]
  let failed=false
  try{
    const config=await fetch(base+'/config').then(r=>r.json())
    await send('prepare-desk',{})
    await send('desk/use',{id:deskId})
    const run=async(group,text,check,messages,{clip,image}={})=>{
      const row={group,text}
      try{
        if(clip){
          const {micInput}=await import('../test/audio.mjs')
          const pcm=micInput(readFileSync(new URL('desks/'+deskId+'/samples/'+clip+'.wav',root)))
          const heard=await (await send('transcribe',Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength),{'Content-Type':'application/octet-stream',...(config.speechModels?.includes('small')?{'X-Nomi-Speech':'small','X-Nomi-Language':'english'}:{})})).json()
          row.heard=heard.text;row.stt=heard.ms
        }
        messages.push({role:'user',content:row.heard||text})
        const start=performance.now()
        const parts=(await (await send('generate',{id:messages.id,temporary:true,desk:true,image,messages:context(messages)})).text()).trim().split('\n').map(l=>JSON.parse(l))
        const reply=parts.find(p=>p.service)
        if(!reply)throw Error(parts.at(-1).error||'No desk reply')
        Object.assign(row,{ms:Math.round(performance.now()-start),answer:reply.message.content,kind:reply.service.kind,grounding:reply.service.grounding.status,reason:reply.service.grounding.reason,draft:reply.service.grounding.draft,metrics:reply.service.metrics,pass:!!check(reply)})
        messages.push({role:'assistant',content:row.answer,service:reply.service})
      }catch(error){Object.assign(row,{pass:false,answer:'',error:error.message})}
      rows.push(row)
      console.log((row.pass?'PASS ':'MISS ')+(row.heard||text)+'\n     '+(row.answer||row.error)+(row.pass?'':'\n     ['+[row.kind,row.grounding,row.reason,row.draft&&'draft: '+row.draft].filter(Boolean).join(' · ')+']'))
    }
    const only=process.argv.find(a=>a.startsWith('--group='))?.slice(8)
    for(const [group,turns] of held?heldOut:groups){
      if(only&&group!==only)continue
      const messages=Object.assign([],{id:randomUUID()})
      for(const [text,check,clip] of turns)await run(group,text,check,messages,{clip})
    }
    const photo=new URL('desks/print/samples/damaged-print.jpg',root)
    if(deskId==='print'&&!only&&!held&&config.vision&&existsSync(photo))await run('Photo check','My print came out like this. What can I do?',({service:s})=>s.photo?.problem==='streaks'&&['policy','photo','ticket'].includes(s.kind),Object.assign([],{id:randomUUID()}),{image:readFileSync(photo).toString('base64')})
    const passed=rows.filter(r=>r.pass).length
    const summary={desk:deskId,model:config.model,vision:config.vision,run:new Date().toISOString(),passed,total:rows.length,
      groups:Object.fromEntries([...new Set(rows.map(r=>r.group))].map(g=>[g,rows.filter(r=>r.group===g&&r.pass).length+'/'+rows.filter(r=>r.group===g).length])),
      medianMs:{transcription:middle(rows.map(r=>r.stt)),search:middle(rows.map(r=>r.metrics?.rag)),model:middle(rows.map(r=>r.metrics?.llm)),reply:middle(rows.map(r=>r.ms))},
      corrected:rows.filter(r=>r.grounding==='corrected').length}
    if(!only)writeFileSync(new URL('evaluation-'+deskId+(held?'-held-out':'')+'.json',root),JSON.stringify({...summary,rows},null,2))
    console.log('\n'+passed+' of '+rows.length+' passed with '+config.model+'\n'+JSON.stringify(summary.groups)+'\nmedian ms '+JSON.stringify(summary.medianMs)+' · corrected replies '+summary.corrected)
    failed=passed!==rows.length
  }finally{
    if(stack){stack.stdin.end('stop\n');await new Promise(done=>stack.once('exit',done))}
  }
  process.exitCode=failed?1:0
}
