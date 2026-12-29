// Everything a person sent to Nomi, read from the saved chats.
export const kinds={text:['Typed','message-square'],voice:['Spoken','mic'],photo:['Photos','image'],document:['Files','file-text']}

/** One entry per sent message, newest first. A branch copies messages, so the copies count once. */
export function sentItems(chats){
  const items=[],seen=new Map()
  for(const chat of chats)chat.messages.forEach((m,index)=>{
    if(m.role!=='user')return
    const reply=chat.messages[index+1],key=m.at&&m.at+' '+m.content,place={chat:chat.id,index}
    if(key&&seen.has(key))return void seen.get(key).places.push(place)
    const item={
      chat:chat.id,title:chat.title,index,places:[place],at:m.at??chat.updated??0,dated:!!m.at,
      kind:m.photo||m.hadImage?'photo':m.file?'document':m.via==='voice'?'voice':'text',
      text:m.file?m.content.slice(0,m.file.offset).trim():m.content,
      file:m.file?{name:m.file.name,content:m.content.slice(m.file.offset).trim()}:null,
      photo:m.photo??null,to:m.to??null,reply:reply?.role==='assistant'?reply.content:''
    }
    if(key)seen.set(key,item)
    items.push(item)
  })
  return items.sort((a,b)=>b.at-a.at||b.index-a.index)
}
export function findItems(items,{kind='all',query=''}={}){
  const words=query.toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter(i=>(kind==='all'||i.kind===kind)&&words.every(w=>(i.text+' '+i.title+' '+(i.file?.name??'')+' '+(i.file?.content??'')).toLowerCase().includes(w)))
}
/** The chat without one sent message and its reply. */
export function without(chat,index){
  const messages=chat.messages.filter((_,i)=>i!==index&&!(i===index+1&&chat.messages[i].role==='assistant'))
  return {...chat,messages}
}
