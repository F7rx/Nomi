// Render verified results as native chat content. Never interpolate the model into HTML.
const add=(parent,tag,text,cls)=>{
 const el=document.createElement(tag)
 if(cls)el.className=cls
 el.textContent=text
 parent.append(el)
 return el
}
export function evidence(article,s,save){
 if(!s||article.querySelector('.service'))return
 const box=add(article,'div','','service')
 box.setAttribute('aria-label','Student services result')
 const tool=s.tool,source=s.source
 if(tool?.name==='planStudy'){
  const {subject,minutes}=tool.input
  add(box,'strong',subject+' · '+minutes+' min')
  const bar=add(box,'div','','planbar')
  const labels=add(box,'div','','planlabels')
  for(const [key,name] of [['recall','Recall'],['practice','Practice'],['check','Check']]){
   const n=tool.output[key]
   const part=add(bar,'i','')
   part.style.flexGrow=String(n)
   part.title=name+' · '+n+' min'
   add(labels,'span',name+' '+n+' min')
  }
  if(save)add(box,'button','Add to Study desk','save-study').onclick=()=>save(subject+' · '+minutes+' minutes · '+Array.from(labels.children,e=>e.textContent).join(' · '))
 }else if(tool?.name==='quotePrint'){
  const o=tool.output
  add(box,'strong',o.totalMAD.toFixed(2)+' MAD · Print estimate')
  add(box,'p',tool.input.sides+' sides × '+(o.unitCentimes/100).toFixed(2)+' MAD'+(o.discountPercent?' · '+o.discountPercent+'% discount':'')+' · No payment taken')
 }else if(tool?.name==='lookupOrder'){
  add(box,'strong','Order '+tool.input.order+' · '+tool.output.state)
  if(tool.output.state==='ready'&&/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(s.qr)){
   const img=add(box,'img','')
   img.alt='Pickup reference for order '+tool.input.order
   img.src=s.qr
   add(box,'p','Show this reference and your student card at counter two.')
  }
 }else if(s.staff)add(box,'strong',s.staff)
 if(source){
  const src=add(box,'details','','guide')
  add(src,'summary',source.title+' · '+source.heading)
  add(src,'p',source.text)
  add(src,'small',source.file+' · '+source.id+' · cosine '+source.score.toFixed(3))
 }
 const info=add(box,'details','','service-info')
 add(info,'summary','n8n · '+(tool?.name||s.kind)+' · '+s.memory+'/4 turns · '+(s.metrics.workflow/1000).toFixed(2)+' s')
 add(info,'p','Qwen chose '+s.decision+' · Result '+s.kind)
 if(tool)add(info,'pre',JSON.stringify({input:tool.input,output:tool.output},null,2))
 const timing=add(info,'div','','stage-times')
 const stages=[['Whisper',s.metrics.stt],['Retrieval',s.metrics.rag],['Qwen',s.metrics.llm],['Tools',s.metrics.tools],['n8n total',s.metrics.workflow],['First audio',s.metrics.audio]]
 for(const [name,ms] of stages)if(Number.isFinite(ms))add(timing,'span',name+' '+ms+' ms')
 add(info,'small','Top passages · '+s.ranking.map(c=>c.id+' ('+c.score.toFixed(2)+')').join(' · '))
 return ms=>add(timing,'span','First audio '+ms+' ms')
}
export function menu({modal,option,el,dialog,api,draft}){
 modal('Student services')
 el('p','Ask in any chat, by voice or text. Pick a question to edit it first.',dialog)
 const prompts=[
  ['Plan a study session','Plan a 45 minute study session for SQL.','timer'],
  ['Check a study rule','What happens if I miss a flashcard?','book-open'],
  ['Estimate printing costs','How much for 40 black and white pages?','calculator'],
  ['Find the pickup policy','What do I need to collect my order?','file-text'],
  ['Look up a print order','Check order 1042.','package']
 ]
 for(const [label,prompt,icon] of prompts)option(label,()=>draft(prompt),icon)
 el('small','Printing uses sample orders and prices. No real transaction takes place. Start a new chat to clear follow-up context.',dialog)
 const status=el('p','Starting local n8n…',dialog)
 api('prepare-services',{}).then(()=>{
  status.textContent='Local workflow ready. '
  const a=el('a','View n8n workflow ↗',status)
  a.href='http://127.0.0.1:5689/workflow/NomiCampusDesk01'
  a.target='_blank';a.rel='noopener'
 }).catch(()=>{status.textContent='Student services unavailable. Check the launcher. Regular chat still works.'})
}

// A short, opt-in English microphone turn. The wake-word recognizer stays separate.
export function record({onPhase,onText,onError}){
 const controller=new AbortController()
 const {signal}=controller
 let ctx,input,processor,stream,timeout,ended=false
 const parts=[]
 function release(){
  clearTimeout(timeout)
  if(processor){processor.onaudioprocess=null;processor.disconnect()}
  input?.disconnect()
  stream?.getTracks().forEach(t=>t.stop())
  if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
  document.body.style.removeProperty('--mic-level')
 }
 function fail(message){release();if(!signal.aborted)onError(message)}
 const api={abort(){controller.abort();release()},label:'Opening microphone'}
 const phase=label=>{api.label=label;onPhase()}
 async function start(){
  try{
   ctx=new AudioContext()
   await ctx.resume()
   if(signal.aborted)return
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}})
   if(signal.aborted)return release()
   input=ctx.createMediaStreamSource(stream)
   processor=ctx.createScriptProcessor(2048,1,1)
   let count=0,last=0
   const began=performance.now(),rate=ctx.sampleRate/16000
   async function finish(){
    if(ended||signal.aborted)return
    ended=true
    release()
    if(count<3)return onError('No clear speech. Try again closer to the microphone.')
    phase('Transcribing')
    try{
     const pcm=new Int16Array(Math.floor(parts.length*2048/rate))
     for(let i=0;i<pcm.length;i++){
      const j=Math.floor(i*rate)
      pcm[i]=Math.round(32767*Math.min(1,Math.max(-1,parts[j>>11][j%2048])))
     }
     const r=await fetch('/transcribe',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:pcm,signal})
     if(!r.ok)throw Error()
     const {text,ms}=await r.json()
     if(!text?.trim())throw Error()
     if(!signal.aborted)onText(text,ms)
    }catch{if(!signal.aborted)onError('Whisper could not transcribe this recording. Try again.')}
   }
   phase('Listening')
   processor.onaudioprocess=e=>{
    if(signal.aborted||ended)return
    const data=e.inputBuffer.getChannelData(0).slice(),now=performance.now()
    parts.push(data)
    const rms=Math.sqrt(data.reduce((a,x)=>a+x*x,0)/data.length)
    document.body.style.setProperty('--mic-level',Math.min(1,Math.sqrt(rms)*2.7).toFixed(2))
    if(rms>.014){last=now;count++}
    if((count>=3&&now-last>950)||(!count&&now-began>6500))finish()
   }
   timeout=setTimeout(finish,24000)
   input.connect(processor);processor.connect(ctx.destination)
  }catch{fail('Allow microphone access or type a question.')}
 }
 queueMicrotask(start)
 return api
}
