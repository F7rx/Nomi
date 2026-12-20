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
export function command(text){
  const match=text.trim().match(/^(remember(?: that)?|add (?:a )?task|remind me to|\/task|\/remember)[: ]+(.+)$/i)
  if(!match)return null
  return {kind:/remember/i.test(match[1])?'memory':'task',text:match[2].trim()}
}
