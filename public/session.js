// The transcript, attachments and draft live only in this tab.
export function context(turns,question,withNotes=false){
  let remaining=(withNotes?5200:7600)-question.length
  const messages=[{role:'user',content:question}]
  for(let i=turns.length-1;i>=0&&messages.length<13;i--){
    const turn=turns[i]
    if(turn.state!=='done')continue
    remaining-=turn.question.length+turn.answer.length
    if(remaining<0)break
    messages.unshift({role:'user',content:turn.question},{role:'assistant',content:turn.answer})
  }
  return messages
}
const words=s=>new Set(s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[])
export function splitNotes(text){
  const clean=text.replace(/\r\n?/g,'\n').trim()
  if(!clean||clean.includes('\0'))throw Error('Choose a readable text file.')
  const sections=[]
  let start=0
  while(start<clean.length){
    let end=Math.min(clean.length,start+800)
    if(end<clean.length){
      const pos=Math.max(clean.lastIndexOf('\n',end),clean.lastIndexOf(' ',end))
      if(pos>start+400)end=pos
      if(/[\uD800-\uDBFF]/.test(clean[end-1]))end--
    }
    const text=clean.slice(start,end).trim()
    if(text)sections.push({id:sections.length+1,text,terms:words(text)})
    start=end
  }
  return sections
}
export function selectNotes(sections,query){
  const terms=words(query)
  return sections.map(({id,text,terms:ref})=>{
    let score=0
    for(const w of ref)if(terms.has(w))score+=Math.min(w.length,9)
    return {id,text,score}
  }).sort((a,b)=>b.score-a.score||a.id-b.id).slice(0,3)
}
export async function streamAnswer(response,append){
  if(!response.ok)throw Error(response.status===503?'The model is still loading.':'Could not reach the model.')
  let buffer='',final,visible=false
  function line(value){
    if(!value.trim())return
    const event=JSON.parse(value)
    if(event.error)throw Error('The model stopped responding.')
    if(event.message?.content){
      if(event.message.content.trim())visible=true
      append(event.message.content)
    }
    if(event.done)final=event
  }
  for await(const part of response.body.pipeThrough(new TextDecoderStream())){
    const lines=(buffer+part).split('\n')
    buffer=lines.pop()
    for(const value of lines)line(value)
  }
  line(buffer)
  if(!final||!visible)throw Error('Incomplete reply.')
  return {limited:final.done_reason==='length',speed:final.eval_duration>0&&final.eval_count>0?
    Math.round(final.eval_count*1e9/final.eval_duration):null}
}
export function transcript(turns){
  return turns.map(t=>'## You\n\n'+t.question+'\n\n## Nomi'+(t.state==='done'?'':' ('+t.state+')')+'\n\n'+t.answer+
    (t.refs.length?'\n\nSources in '+t.file+': '+t.refs.map((r,i)=>'['+(i+1)+'] section '+r.id).join(', '):'')).join('\n\n')
}
