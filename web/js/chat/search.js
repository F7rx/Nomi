// Finds texts by shared words, or by meaning with the local embedding model.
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
/** The parts of a long file for one question: matching words first, then matching meaning. */
export async function pickPassages(passages,question,embed,count=4){
  const words=rank(passages,question)
  // "Summarize this" names nothing in the file, so take parts from the whole length.
  if(!words.length||/^(?:summar|résum|give me an overview|what is this|list the key|ask me|translate)/i.test(question.trim())){
    const step=passages.length/count
    return Array.from({length:Math.min(count,passages.length)},(_,i)=>passages[Math.floor(i*step)])
  }
  const near=words.slice(0,32)
  if(!embed||near.length<=count)return near.slice(0,count)
  try{return (await semantic(near,question,embed)).slice(0,count)}catch{return near.slice(0,count)}
}
