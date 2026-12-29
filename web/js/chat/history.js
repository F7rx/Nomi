// Drafts, search and the chat list of a presentation tab.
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
