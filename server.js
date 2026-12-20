import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { WebSocketServer } from 'ws'

const port = Number(process.env.PORT || 3211)
const model = process.env.OLLAMA_MODEL || 'qwen3:4b'
mkdirSync('data',{recursive:true})
const db = new DatabaseSync(process.env.NOMI_DB || 'data/nomi.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, title TEXT, messages TEXT, updated INTEGER)')
const assets = {
  '/':'public/index.html', '/app.js':'public/app.js', '/style.css':'public/style.css',
  '/black.png':'public/black.png', '/white.png':'public/white.png',
  '/icons.js':'node_modules/lucide/dist/umd/lucide.min.js',
  '/msal.js':'node_modules/@azure/msal-browser/lib/msal-browser.min.js',
  '/inter.woff2':'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'
}
function trusted(req){
  const host = req.headers.host
  return ['localhost:'+port,'127.0.0.1:'+port].includes(host) &&
    (!req.headers.origin || req.headers.origin === 'http://'+host)
}
const server = createServer(async (req,res)=>{
  const url = req.url
  res.setHeader('Cache-Control','no-store')
  const json = (data,status=200)=>{
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(data))
  }
  if (!trusted(req)) return json({},403)
  try {
    if (req.method==='GET'){
      if(Object.hasOwn(assets,url)){
        const type = {html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',woff2:'font/woff2'}[assets[url].split('.').pop()]
        res.setHeader('Content-Type',type)
        return res.end(readFileSync(assets[url]))
      }
      if(url==='/config') return json({model,email:process.env.SCHOOL_EMAIL||'',clientId:process.env.MS_CLIENT_ID||''})
      if(url==='/chats') return json(db.prepare('SELECT * FROM chats ORDER BY updated DESC').all().map(c=>({...c,messages:JSON.parse(c.messages)})))
    }
    if(req.method==='POST' && req.headers['content-type']==='application/json'){
      let raw=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        raw+=chunk
        if(raw.length>2000000) return json({},413)
      }
      const {id,title,messages}=JSON.parse(raw)
      if(typeof id!=='string'||!id) return json({},400)
      if(url==='/delete'){
        db.prepare('DELETE FROM chats WHERE id=?').run(id)
        return json({})
      }
      if(!Array.isArray(messages)||!messages.every(m=>['user','assistant'].includes(m.role)&&typeof m.content==='string')) return json({},400)
      if(url==='/save' && typeof title==='string'){
        db.prepare('INSERT OR REPLACE INTO chats VALUES (?,?,?,?)').run(id,title,JSON.stringify(messages),Date.now())
        return json({})
      }
      if(url==='/generate'){
        const controller=new AbortController()
        res.on('close',()=>controller.abort())
        const reply=await fetch('http://127.0.0.1:11434/api/chat',{
          method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
          body:JSON.stringify({model,messages,stream:true})
        })
        if(!reply.ok) return json({},502)
        res.setHeader('Content-Type','application/x-ndjson')
        for await(const chunk of reply.body) res.write(chunk)
        return res.end()
      }
    }
    json({},404)
  } catch {
    if(!res.headersSent) json({},url==='/generate'?502:400)
    else res.destroy()
  }
})
const sockets=new WebSocketServer({server,path:'/wake',maxPayload:256,verifyClient:({req})=>trusted(req)})
sockets.on('connection',socket=>socket.on('message',data=>{
  if(data.toString()==='wake') for(const client of sockets.clients){
    if(client!==socket && client.readyState===1) client.send('wake')
  }
}))
server.listen(port,'127.0.0.1',()=>console.log('Nomi at http://localhost:'+port))
