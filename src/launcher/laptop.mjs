// Show Nomi on a laptop. Everything keeps running on this computer. Tailscale
// carries the page to the owner's other devices over HTTPS, which the browser needs
// for its microphone. Nothing is opened to the internet or to the local network.
import {createServer,request} from 'node:http'
import {connect} from 'node:net'
import {createGzip} from 'node:zlib'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {existsSync} from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'

/** Why a request may not pass, or null. Tailscale Serve sets the login and drops forged copies. */
export function refusal(headers,{host,login,scheme='https'}){
  if(headers.host!==host)return 'host'
  if(headers['tailscale-funnel-request']!==undefined)return 'public'
  if(!login||headers['tailscale-user-login']!==login)return 'account'
  if(headers.origin!==undefined&&headers.origin!==scheme+'://'+host)return 'origin'
  return null
}
/** The local server sees an ordinary request from this computer. */
export function localHeaders(headers,port){
  const kept=Object.fromEntries(Object.entries(headers).filter(([name])=>!/^(?:tailscale-|x-forwarded-|forwarded$)/.test(name)))
  kept.host='127.0.0.1:'+port
  if(kept.origin)kept.origin='http://'+kept.host
  return kept
}
/** A checkpoint in front of one local port: own account only, then pass everything on. */
export function checkpoint({port,home='/',closed=()=>false,...rules}){
  const server=createServer((req,res)=>{
    if(refusal(req.headers,rules)||closed(req.url)){
      res.writeHead(403,{'Content-Type':'text/plain'})
      return res.end('This page is only for the owner of this Nomi.')
    }
    if(req.url==='/'&&home!=='/'){res.writeHead(302,{Location:home});return res.end()}
    const upstream=request({host:'127.0.0.1',port,method:req.method,path:req.url,headers:localHeaders(req.headers,port)},reply=>{
      const headers={...reply.headers},type=headers['content-type']??''
      // Scripts and models travel compressed. Streams of answers and audio stay untouched.
      const pack=!headers['content-encoding']&&reply.statusCode===200&&/(?:javascript|css|html|wasm)/.test(type)&&/\bgzip\b/.test(req.headers['accept-encoding']??'')
      if(!pack){res.writeHead(reply.statusCode,headers);return void reply.pipe(res)}
      delete headers['content-length']
      res.writeHead(200,{...headers,'content-encoding':'gzip',vary:'Accept-Encoding'})
      reply.pipe(createGzip()).pipe(res)
    })
    upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end()})
    res.on('close',()=>upstream.destroy())
    req.pipe(upstream)
  })
  server.on('upgrade',(req,socket,head)=>{
    socket.on('error',()=>{})
    if(refusal(req.headers,rules)||closed(req.url))return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    const link=connect(port,'127.0.0.1',()=>{
      const headers=localHeaders(req.headers,port)
      link.write(req.method+' '+req.url+' HTTP/1.1\r\n'+Object.entries(headers).map(([k,v])=>k+': '+v).join('\r\n')+'\r\n\r\n')
      link.write(head)
      link.pipe(socket).pipe(link)
    })
    link.on('error',()=>socket.destroy())
    socket.on('close',()=>link.destroy())
  })
  return server
}

const exe=join(process.env.ProgramFiles||'C:/Program Files','Tailscale','tailscale.exe')
function read(...args){
  if(!existsSync(exe))throw Error('Tailscale is not installed. Get it from https://tailscale.com/download')
  try{return JSON.parse(execFileSync(exe,[...args,'--json'],{encoding:'utf8',timeout:12000,windowsHide:true,stdio:['ignore','pipe','pipe']}))}
  catch{throw Error('Cannot read Tailscale. Open it, sign in, and check that it is connected.')}
}
/** Name and account of this computer, and whether another device of the same account is online. */
export function identity(state){
  if(state.BackendState!=='Running'||!state.Self?.Online)throw Error('Connect Tailscale on this computer first.')
  const host=state.Self.DNSName?.replace(/\.$/,'').toLowerCase()
  if(!/^[a-z0-9.-]+\.ts\.net$/.test(host??''))throw Error('Tailscale gave this computer no name. Turn on MagicDNS.')
  const login=state.User?.[state.Self.UserID]?.LoginName
  if(!login)throw Error('Tailscale did not say which account this is.')
  return {host,login,secure:!!state.CertDomains?.length,ready:Object.values(state.Peer??{}).some(p=>p.Online&&p.UserID===state.Self.UserID)}
}
export const tailscale=()=>identity(read('status'))

/** Leave an existing Tailscale Serve setup alone. */
export function checkRoutes(config){
  if(!config||Object.values(config).some(v=>v!=null&&(typeof v!=='object'||Object.keys(v).length)))
    throw Error('Tailscale already shares something on this computer. Nomi left it unchanged. Check: tailscale serve status')
}
/** Publish the page, and the n8n editor beside it, until stop() is called. */
export async function shareWithLaptop({ui,n8n,scheme='https',ports=scheme==='https'?[443,8443]:[8080,8081]}){
  const {host,login,secure}=tailscale()
  if(scheme==='https'&&!secure)throw Error('Turn on HTTPS certificates in the Tailscale admin console, under DNS. The microphone needs them.')
  checkRoutes(read('serve','status'))
  const servers=[],children=[]
  async function stop(){
    for(const child of children)if(child.exitCode===null)child.kill()
    for(const server of servers){server.close();server.closeAllConnections()}
  }
  try{
    const address=port=>host+([80,443].includes(port)?'':':'+port)
    for(const [i,port] of [ui,n8n].entries()){
      const gate=checkpoint({port,login,scheme,host:address(ports[i]),...(i?{closed:url=>/^\/+webhook/i.test(url)}:{home:'/present',closed:url=>/^\/+quit/i.test(url)})})
      servers.push(gate)
      gate.listen(0,'127.0.0.1')
      await once(gate,'listening')
      const child=spawn(exe,['serve','--'+scheme+'='+ports[i],'http://127.0.0.1:'+gate.address().port],{windowsHide:true,stdio:['ignore','pipe','pipe']})
      children.push(child)
      let said='',failed=''
      child.on('error',error=>{failed=error.message})
      for(const stream of [child.stdout,child.stderr])stream.on('data',data=>{said=(said+data).slice(-3000)})
      for(let n=0;n<150&&!/Press Ctrl\+C|Available within/i.test(said);n++){
        if(failed||child.exitCode!==null)throw Error('Tailscale could not share the page. '+(failed||said.trim()).slice(0,400))
        if(n===20&&said.trim())console.log(said.trim()) // Usually a link to switch on Serve.
        await sleep(200)
      }
    }
    return {url:scheme+'://'+address(ports[0]),n8n:scheme+'://'+address(ports[1]),children,stop}
  }catch(error){await stop();throw error}
}
