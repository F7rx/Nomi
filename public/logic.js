export function schedule(card,correct,now=Date.now()){
  const streak=correct?(card.streak||0)+1:0
  const interval=correct?Math.min(30,2**(streak-1))*86400000:600000
  return {...card,streak,due:now+interval,reviews:(card.reviews||0)+1,hits:(card.hits||0)+Number(correct)}
}
export function freeSlots(events,minutes,now=new Date()){
  const slots=[]
  for(let day=0;day<7;day++){
    const start=new Date(now)
    start.setDate(start.getDate()+day)
    start.setHours(9,0,0,0)
    const end=new Date(start)
    end.setHours(18)
    const step=minutes*60000
    for(let t=+start;t+step<=+end;t+=1800000){
      if(t>=+now&&!events.some(e=>e.from<t+step&&e.to>t)){
        slots.push(t)
        break
      }
    }
  }
  return slots
}
export function passages(records){
  return records.filter(r=>r.kind==='document').flatMap(r=>r.pages.flatMap((page,i)=>{
    const parts=[]
    for(let n=0;n<page.length;n+=900)parts.push({label:r.text+' · '+(r.unit||'page')+' '+(i+1),text:page.slice(n,n+1050)})
    return parts
  }))
}
export function rank(items,query){
  const words=new Set(query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[])
  return items.map(item=>{
    const s=item.text.toLowerCase()
    return {...item,score:[...words].filter(w=>s.includes(w)).length}
  }).filter(x=>x.score).sort((a,b)=>b.score-a.score)
}
export async function semantic(items,query,api){
  const results=[]
  for(let i=0;i<items.length;i+=32){
    const group=items.slice(i,i+32)
    const {embeddings:[q,...vectors]}=await api('embed',{input:[query.slice(0,2500),...group.map(x=>x.text.slice(0,2500))]})
    vectors.forEach((v,j)=>results.push({...group[j],score:v.reduce((sum,x,k)=>sum+x*q[k],0)}))
  }
  return results.sort((a,b)=>b.score-a.score)
}
export function memoryRequest(text){
  const phrase=text.trim().replace(/[.!?؟]+$/u,'').trim()
  if(/^(?:\/memory|what do you remember(?: about me)?|show (?:my )?(?:memories|saved preferences)|mes préférences|que sais-tu de moi|ماذا تتذكر عني|شنو كتعرف عليا)$/iu.test(phrase))return {show:true}
  const match=text.trim().match(/^(?:remember(?: that)?|\/remember|souviens-toi que|retiens que|تذكر أن|تذكر|عقل على|عقل بلي)[: ،]+(.+)$/iu)
  return match&&match[1].trim()?{kind:'memory',text:match[1].trim()}:null
}

export function command(text){
  const match=text.trim().match(/^(remember(?: that)?|add (?:a )?task|remind me to|\/task|\/remember)[: ]+(.+)$/i)
  if(!match)return null
  return {kind:/remember/i.test(match[1])?'memory':'task',text:match[2].trim()}
}

// Drafts live only in this tab. An unsent branch needs its own key too.
export function chatDrafts(){
  const drafts=new Map()
  const key=chat=>chat.title||chat.messages.length?chat.id:'new'
  return {
    clear(){drafts.clear()},
    keep(chat,draft){
      if(!chat||chat.temporary)return
      if(draft.text||draft.attachment||draft.image)drafts.set(key(chat),draft)
      else drafts.delete(key(chat))
    },
    take(chat){
      if(chat.temporary)return
      const draft=drafts.get(key(chat))
      drafts.delete(key(chat))
      return draft
    },
    has(id){return drafts.has(id)},
    remove(id){drafts.delete(id)}
  }
}

export function searchChats(chats,query){
  const term=query.toLocaleLowerCase().trim()
  if(!term)return chats.map(chat=>({chat}))
  const results=[]
  for(const chat of chats){
    if(chat.title.toLocaleLowerCase().includes(term)){
      results.push({chat})
      continue
    }
    const index=chat.messages.findLastIndex(m=>m.content.toLocaleLowerCase().includes(term))
    if(index<0)continue
    const content=chat.messages[index].content
    const start=Math.max(0,content.toLocaleLowerCase().indexOf(term)-38)
    const snippet=(start?'…':'')+content.slice(start,start+120)+(content.length>start+120?'…':'')
    results.push({chat,index,snippet})
  }
  return results
}

/** The chat list of one browser tab, with the same answers as the server's. */
export function tabHistory(storage,key='nomiPresentation'){
  let chats=[]
  try{const saved=JSON.parse(storage.getItem(key));if(Array.isArray(saved))chats=saved}catch{}
  const keep=()=>{try{storage.setItem(key,JSON.stringify(chats))}catch{}} // A full store only costs the reload.
  return {
    chats:()=>structuredClone(chats).sort((a,b)=>b.updated-a.updated),
    save({id,title,messages}){
      chats=[...chats.filter(c=>c.id!==id),structuredClone({id,title,messages,updated:Date.now()})]
      keep()
      return {}
    },
    rename({id,title}){const chat=chats.find(c=>c.id===id);if(chat&&title){chat.title=title;keep()};return {}},
    delete({id}){chats=chats.filter(c=>c.id!==id);keep();return {}},
    clear(){chats=[];keep()}
  }
}
