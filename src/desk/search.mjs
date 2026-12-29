// Finds the passages of a desk that belong to a question. Hybrid ranking: meaning from
// the embedding, plus a small lift for shared words, because short passages about one
// subject sit close together in vector space.
import {embed} from '../speech/ai.mjs'

/** A passage below this score is not shown to the model. Chosen on the test questions. */
export const threshold=.28
const common=new Set('about and any are can could did does for from get has have how into its just may much need not our out should that the their them then there they this was were what when where which who why will with would you your'.split(' '))
const stems=text=>new Set((text.toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!common.has(w)).map(w=>w.replace(/(?:ing|ed|es|s)$/,'')))
export function keywordShare(query,passage){
  const asked=[...stems(query)],found=stems(passage)
  return asked.length?asked.filter(w=>found.has(w)).length/asked.length:0
}
async function embedAll(texts){
  const vectors=[]
  for(let i=0;i<texts.length;i+=16)vectors.push(...await embed(texts.slice(i,i+16)))
  return vectors
}
/** Returns search(question) for one set of passages. Vectors are made once, on first use. */
export function searcher(passages){
  let vectors
  return async(question,count=3)=>{
    if(!passages.length)return []
    vectors??=embedAll(passages.map(p=>p.heading+'. '+p.text)).catch(error=>{vectors=undefined;throw error})
    const all=await vectors,[v]=await embed([question])
    return passages.map((p,i)=>{
      const cosine=v.reduce((sum,x,j)=>sum+x*all[i][j],0)
      return {...p,cosine:+cosine.toFixed(4),score:+(cosine+.2*keywordShare(question,p.heading+' '+p.text)).toFixed(4)}
    }).sort((a,b)=>b.score-a.score).slice(0,count)
  }
}
