export const languages=[
  ['','Automatic'],['en-US','English'],['fr-FR','Français'],['ar','العربية · Arabic'],['ar-MA','الدارجة المغربية · Darija (beta)']
]
export function replyLocale(text,preferred=''){
  if(preferred&&languages.some(([key])=>key===preferred))return preferred
  if(/(?:^|\s)(?:chno|chnou|wach|kifach|bghit|3lach|ch7al|darija)\b/iu.test(text)
    ||/(?:^|\s)(?:شنو|واش|كيفاش|بغيت|علاش|دابا|شحال|فين|كتعرف|بالدارجة)(?:\s|$|[؟،!])/u.test(text))return 'ar-MA'
  if(/\p{Script=Arabic}/u.test(text))return 'ar'
  if(/(?:^|\s)(?:bonjour|salut|merci|pourquoi|explique|comment|donne[- ]moi|quel(?:le)?s?|qu.est.ce|peux[- ]tu|combien|résume|écris|définis|c.est quoi|en français)(?=\s|$|[,.?!-])/iu.test(text))return 'fr-FR'
  return ''
}

export function voiceCommand(text){
  const phrase=text.trim().toLowerCase().replaceAll('’',"'").replace(/[.!?؟،]+$/,'').trim()
  if(['répète','عاود','عاود الجواب','أعد الجواب','كرر','repeat that','repeat the answer','répète la réponse'].includes(phrase))return 'repeat'
  if(['حبس الميكرو','أوقف الاستماع','توقف عن الاستماع','stop listening','turn off the microphone',"arrête de m'écouter"].includes(phrase))return 'off'
  if(['صافي','هذا كل شيء',"that's all",'end conversation','back to standby',"c'est tout"].includes(phrase))return 'standby'
  if(['إلغاء','الغي','بلاش','cancel','never mind','nevermind','annule'].includes(phrase))return 'cancel'
  if(['coupe le son','كتم الصوت','mute replies','silent mode'].includes(phrase))return 'mute'
  if(['remets le son','شغل الصوت','unmute replies','speak replies'].includes(phrase))return 'unmute'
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
  for(const m of raw.matchAll(/[.!?؟؟。！？]+["'”’»)]*(?=\s)|\n{2,}/gu)){
    const end=m.index+m[0].length
    const prefix=raw.slice(0,end)
    if((prefix.match(/```/g)||[]).length%2)continue
    if(/\[[^\]]*$|\]\([^)]*$/.test(prefix))continue
    if(/(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|St|e\.g|i\.e|[A-Z]|\d+)\.$/iu.test(prefix.trim()))continue
    if(prefix.trim())return end
  }
  return 0
}

// Start Kokoro at a natural pause when a long opening sentence is still
// streaming. Require a word after the boundary. Never guess inside markup.
export function openingPhrase(raw){
  if(/[\x60[\]<>]|https?:\/\/|www\.|\n/.test(raw))return 0
  const sentence=sentenceEnd(raw)
  const lead=raw.slice(0,sentence||raw.length)
  for(const m of lead.matchAll(/[,؛،;:，؛،]|\s[–—]/gu)){
    const end=m.index+m[0].length
    if(end<22||end>100||!/^\s+[\p{L}\p{N}]/u.test(lead.slice(end)))continue
    if(lead.slice(0,end).trim().split(/\s+/).length<4)continue
    return end
  }
  // A completed introductory phrase can precede a long subordinate clause.
  const join=/\s+(?:because|although|while|which|but|so that|caused by|formed when|such as|used to|that|when|where)\s+\p{L}/iu.exec(lead.slice(26,116))
  if(!join)return 0
  const end=26+join.index
  return lead.slice(0,end).trim().split(/\s+/).length>=5?end:0
}

export function speechStream({synth,make,onStart,onIdle,onError,early=false}){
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
    push(chunk,verified=false){
      if(closed||ended||!chunk)return
      buffer+=chunk
      if(early&&(!verified||early==='always')&&!active&&!played&&!queue.length){
        const cut=openingPhrase(buffer)
        if(cut){enqueue(buffer.slice(0,cut));buffer=buffer.slice(cut)}
      }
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
