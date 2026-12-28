import {voiceActivity,mono16k,decodeRecording,transcribe} from './audio-desk.js'
import {voiceModel,speechDetector} from './vad.js'

// On a laptop the editor is shared beside the page. See remote/laptop-share.mjs.
export const editorUrl=()=>(location.protocol==='https:'?'https://'+location.hostname+':8443':'http://127.0.0.1:5689')+'/workflow/NomiCampusDesk01'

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
 }else if(tool?.name==='deskStatus'){
  add(box,'strong',tool.output.open?'Open now':'Closed now')
  add(box,'p',tool.output.now+' · Weekdays '+tool.output.opens+' to '+tool.output.closes)
 }
 if(s.ticket){
  const card=add(box,'div','','ticket')
  add(card,'strong','Ticket '+s.ticket.id)
  add(card,'span',s.ticket.priority==='high'?'High priority':'In the staff queue')
  add(box,'p',s.ticket.category.replaceAll('_',' ')+(s.ticket.order?' · order '+s.ticket.order:'')+' · '+s.ticket.summary)
 }
 if(s.photo){
  add(box,'strong',s.photo.available?'Photo check · '+s.photo.defect:'Photo check unavailable')
  add(box,'p',s.photo.description)
 }
 if(source){
  const src=add(box,'details','','guide')
  add(src,'summary',source.title+' · '+source.heading)
  add(src,'p',source.text)
  add(src,'small',source.file+' · '+source.id+' · score '+source.score.toFixed(2))
 }
 const info=add(box,'details','','service-info')
 add(info,'summary','n8n · '+(tool?.name||s.kind)+' · '+s.memory+'/4 turns · '+(s.metrics.workflow/1000).toFixed(2)+' s')
 const engine=[s.provider,s.model].filter(Boolean).join(' · ')||'Local model'
 add(info,'p',engine+' · '+s.decision)
 if(s.fallback)add(info,'small','Backup model used for this response.')
 if(s.guardrail)add(info,'p',s.guardrail.reason+' · Decided in code before any model call. No transaction performed.')
 if(s.grounding){
   const {status,sourceId,score,reason}=s.grounding
   add(info,'small',['Grounding check',status,sourceId,Number.isFinite(score)?Math.round(score*100)+'% of the wording found in the passage':'',reason].filter(Boolean).join(' · '))
 }
 const steps=s.steps?.length?s.steps:tool?[tool]:[]
 for(const [i,step] of steps.entries()){
   add(info,'strong',(i+1)+'. '+step.name)
   add(info,'pre',JSON.stringify({input:step.input,output:step.output},null,2))
 }
 const timing=add(info,'div','','stage-times')
 const stages=[['Whisper',s.metrics.stt],['Photo',s.metrics.vision],['Retrieval',s.metrics.rag],['LLM',s.metrics.llm],['Tools',s.metrics.tools],['n8n total',s.metrics.workflow],['TTS',s.metrics.tts],['First audio',s.metrics.audio]]
 for(const [name,ms] of stages)if(Number.isFinite(ms))add(timing,'span',name+' '+ms+' ms')
 if(s.ranking?.length)add(info,'small','Top passages · '+s.ranking.map(c=>c.id+' ('+c.score.toFixed(2)+')').join(' · '))
 return (ms,tts)=>{
   if(Number.isFinite(tts)&&s.metrics.tts==null)add(timing,'span','TTS '+tts+' ms')
   if(s.metrics.audio==null)add(timing,'span','First audio '+ms+' ms')
 }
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
  a.href=editorUrl()
  a.target='_blank';a.rel='noopener'
 }).catch(()=>{status.textContent='Student services unavailable. Check the launcher. Regular chat still works.'})
}

// Reuse the served module as the worklet entry. Audio stays in memory for one turn.
if(typeof AudioWorkletProcessor!=='undefined'){
  registerProcessor('nomi-microphone',class extends AudioWorkletProcessor{
    constructor(){
      super()
      this.packet=new Float32Array(1024)
      this.offset=0
    }
    process(inputs){
      const samples=inputs[0]?.[0]
      if(samples)for(const sample of samples){
        this.packet[this.offset++]=sample
        if(this.offset===this.packet.length){
          this.port.postMessage(this.packet,[this.packet.buffer])
          this.packet=new Float32Array(1024)
          this.offset=0
        }
      }
      return true
    }
  })
}

export async function microphoneNode(ctx,receive){
  if(ctx.audioWorklet&&globalThis.AudioWorkletNode){
    await ctx.audioWorklet.addModule(import.meta.url)
    const node=new AudioWorkletNode(ctx,'nomi-microphone',{channelCount:1,channelCountMode:'explicit'})
    node.port.onmessage=e=>receive(e.data)
    return node
  }
  // Compatibility path for browsers without AudioWorklet.
  const node=ctx.createScriptProcessor(1024,1,1)
  node.onaudioprocess=e=>receive(e.inputBuffer.getChannelData(0).slice())
  return node
}

// A voice chat keeps one microphone stream open, so no first word is lost between turns.
let held=null
export function freeMicrophone(){held?.getTracks().forEach(track=>track.stop());held=null}
const live=stream=>!!stream&&stream.getTracks().every(track=>track.readyState==='live')

// The regular microphone and file upload share the same cancellable Whisper request.
export function record({file,model='base.en',language='',provider='',onSpeech,onLevel,interrupting=false,hold=false,onPhase,onText,onError}){
  const controller=new AbortController()
  const {signal}=controller
  const parts=[]
  let ctx,stream,source,node,timeout,draft=null,ended=false
  function release(){
    clearTimeout(timeout)
    if(node){
      if(node.port)node.port.close()
      else node.onaudioprocess=null
      node.disconnect()
      node=null
    }
    source?.disconnect()
    source=null
    if(stream!==held)stream?.getTracks().forEach(track=>track.stop())
    stream=null
    if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
    ctx=null
    document.body.style.removeProperty('--mic-level')
  }
  const api={abort(){controller.abort();draft?.stop.abort();release()},label:file?'Reading audio':'Opening microphone'}
  const phase=label=>{api.label=label;onPhase()}
  const fail=err=>{if(!signal.aborted)onError(err.message||'Could not transcribe the recording.')}
  async function run(samples,details){
    if(signal.aborted)return
    phase('Transcribing')
    const {text,ms}=await transcribe(samples,model,signal,fetch,language,provider)
    if(!signal.aborted)onText(text,ms,{model:provider||model,ms,...details})
  }
  async function start(){
    if(signal.aborted)return
    if(file){
      try{
        const t=performance.now()
        const samples=await decodeRecording(file,signal)
        const decodeMs=Math.round(performance.now()-t)
        await run(samples,{source:'file',durationMs:Math.round(samples.length/16),decodeMs})
      }catch(err){fail(err)}
      return
    }
    try{
      ctx=new AudioContext()
      await ctx.resume()
      if(signal.aborted)return
      stream=live(held)?held:await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
      if(signal.aborted)return release()
      if(hold)held=stream
      const hz=ctx.sampleRate
      const detector=await voiceModel()
      if(signal.aborted)return release()
      const vad=detector?speechDetector(detector,hz):voiceActivity(hz)
      let detected=false
      source=ctx.createMediaStreamSource(stream)
      const joined=()=>{
        const samples=new Float32Array(parts.reduce((n,part)=>n+part.length,0))
        let offset=0
        for(const part of parts){samples.set(part,offset);offset+=part.length}
        // Leave out typing and noise before and after the voice.
        return detector?samples.subarray(...vad.bounds):samples
      }
      // Transcribe during the pause that ends a question. If the student goes on
      // talking the draft is dropped, otherwise the text is ready sooner.
      function guess(){
        const stop=new AbortController()
        const details={source:'microphone',durationMs:Math.round(parts.reduce((n,part)=>n+part.length,0)*1000/hz)}
        draft={stop,details,text:mono16k(joined(),hz).then(samples=>transcribe(samples,model,AbortSignal.any([signal,stop.signal]),fetch,language)).catch(()=>null)}
      }
      async function finish(){
        if(ended||signal.aborted)return
        ended=true
        release()
        if(!vad.detected)return onError('No clear speech. Try again closer to the microphone.')
        if(draft){
          phase('Transcribing')
          const early=await draft.text
          if(signal.aborted)return
          if(early)return onText(early.text,early.ms,{model,ms:early.ms,...draft.details,vadMs:vad.silenceMs,loudness:vad.loudness})
        }
        const samples=joined()
        parts.length=0
        try{
          await run(await mono16k(samples,hz),{source:'microphone',durationMs:Math.round(samples.length*1000/hz),vadMs:vad.silenceMs,loudness:vad.loudness})
        }catch(err){fail(err)}
      }
      node=await microphoneNode(ctx,samples=>{
        if(ended||signal.aborted)return
        parts.push(samples)
        const scored=vad.push(samples)
        const energy=samples.reduce((sum,x)=>sum+x*x,0)/samples.length
        document.body.style.setProperty('--mic-level',Math.min(1,Math.pow(energy,.25)*2.7).toFixed(2))
        if(scored)scored.then(judge,()=>{});else judge()
      })
      function judge(){
        if(ended||signal.aborted)return
        if(!detected&&vad.detected){detected=true;onSpeech?.()}
        if(detected)onLevel?.(vad.loudness)
        const pause=interrupting?520:language==='arabic'?1150:900
        if(detected&&!provider){
          if(draft&&vad.silenceMs<200){draft.stop.abort();draft=null}
          else if(!draft&&vad.silenceMs>=340&&vad.silenceMs<pause)guess()
        }
        if(detected?vad.silenceMs>=pause:vad.done)finish()
      }
      if(signal.aborted)return release()
      api.finish=finish
      phase('Listening')
      source.connect(node)
      node.connect(ctx.destination)
      timeout=setTimeout(finish,24000)
    }catch(err){
      release()
      if(!signal.aborted)onError(err.name==='NotAllowedError'?'Microphone permission denied. Allow access or upload audio.':'Microphone unavailable. Check your input device or upload audio.')
    }
  }
  queueMicrotask(start)
  return api
}
