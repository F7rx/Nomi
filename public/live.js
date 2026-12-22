export function voiceCommand(text){
  const phrase=text.trim().toLowerCase().replaceAll('’',"'").replace(/[.!?]+$/,'').trim()
  if(['repeat that','repeat the answer','répète la réponse'].includes(phrase))return 'repeat'
  if(['stop listening','turn off the microphone',"arrête de m'écouter"].includes(phrase))return 'off'
  if(["that's all",'end conversation','back to standby',"c'est tout"].includes(phrase))return 'standby'
  if(['cancel','never mind','nevermind','annule'].includes(phrase))return 'cancel'
  if(['mute replies','silent mode'].includes(phrase))return 'mute'
  if(['unmute replies','speak replies'].includes(phrase))return 'unmute'
  return null
}

export function speechText(text){
  return text.replace(/```[\s\S]*?(?:```|$)/g,' See the code on screen. ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/https?:\/\/\S+/gi,'').replace(/\[[^\]]*(?:\.md|chunk \d+)[^\]]*\]/gi,'').replace(/^\s*#{1,6}\s+/gm,'').replace(/[*`]/g,'').replace(/\s+/g,' ').trim()
}

export function metrics(stats){
  const items=[]
  if(stats.first!=null)items.push('First text '+(stats.first/1000).toFixed(2)+' s')
  if(stats.audio!=null)items.push('First audio '+(stats.audio/1000).toFixed(2)+' s')
  if(stats.speed)items.push(stats.speed+' tokens/s')
  if(stats.total!=null)items.push('Total '+(stats.total/1000).toFixed(1)+' s')
  return items.join('   ·   ')
}

// Drop interrupted exchanges from the model context but keep them in the UI.
export function context(messages){
  const turns=[messages.at(-1)]
  for(let i=messages.length-2;i>=1&&turns.length<13;i--){
    const a=messages[i],u=messages[i-1]
    if(a.role==='assistant'&&u.role==='user'&&!a.incomplete){
      turns.unshift(u,a)
      i--
    }
  }
  return turns.map(({role,content,service})=>({role,content,...(service?{service:{topic:service.topic,kind:service.kind,tool:service.tool&&{name:service.tool.name,input:service.tool.input}}}:{})}))
}

// Only emit stable sentence boundaries. Hold unfinished code blocks and Markdown links.
export function sentenceEnd(raw){
  for(const m of raw.matchAll(/[.!?؟。！？]+["'”’»)]*(?=\s)|\n{2,}/gu)){
    const end=m.index+m[0].length
    const prefix=raw.slice(0,end)
    if((prefix.match(/```/g)||[]).length%2)continue
    if(/\[[^\]]*$|\]\([^)]*$/.test(prefix))continue
    if(/(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|e\.g|i\.e|[A-Z]|\d+)\.$/iu.test(prefix.trim()))continue
    if(prefix.trim())return end
  }
  return 0
}

export function speechStream({synth,make,onStart,onIdle,onError}){
  const queue=[]
  let buffer='',active=null,ended=false,closed=false,played=false
  function cancel(){
    if(closed)return
    closed=true
    buffer=''
    queue.length=0
    const old=active
    active=null
    if(old)synth.cancel()
  }
  function failed(){
    cancel()
    onError()
  }
  function pump(){
    if(closed)return
    if(active){
      if(queue.length&&queue[0].length<=240)synth.prepare?.(queue[0])
      return
    }
    if(!queue.length){
      if(ended){closed=true;onIdle(played)}
      return
    }
    try{
      const sentence=queue.shift()
      const item=active=make(sentence)
      item.onstart=event=>{if(active===item&&!closed)onStart(sentence,event)}
      item.onend=()=>{
        if(active!==item||closed)return
        active=null
        played=true
        pump()
      }
      item.onerror=()=>{if(active===item&&!closed)failed()}
      synth.speak(item)
      if(queue.length&&queue[0].length<=240)synth.prepare?.(queue[0])
    }catch{failed()}
  }
  function enqueue(raw){
    const text=speechText(raw)
    if(text)queue.push(text)
  }
  return {
    cancel,
    push(chunk){
      if(closed||ended||!chunk)return
      buffer+=chunk
      let end
      while((end=sentenceEnd(buffer))){
        enqueue(buffer.slice(0,end))
        buffer=buffer.slice(end)
      }
      pump()
    },
    finish(){
      if(closed||ended)return
      ended=true
      enqueue(buffer)
      buffer=''
      pump()
    },
    get playing(){return !!active}
  }
}
