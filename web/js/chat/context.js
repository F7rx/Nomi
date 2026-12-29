// What the model gets to see of a chat, and how an answer performed.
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
  return turns.map(({role,content,service})=>({role,content,...(service?{service:{desk:service.desk,kind:service.kind,tool:service.tool&&{name:service.tool.name,input:service.tool.input}}}:{})}))
}
