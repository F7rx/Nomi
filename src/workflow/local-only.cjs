// Applied only to the dedicated n8n process tree. No remote services are required.
// Reject non-loopback TCP destinations before DNS lookup, including proxy endpoints.
const net=require('node:net')
const connect=net.Socket.prototype.connect
const ports=new Set((process.env.NOMI_ALLOWED_PORTS||'13221,5689,5690').split(',').map(Number))
function allowed(host,port){
 return ['127.0.0.1','::1'].includes(host)&&ports.has(Number(port))
}
net.Socket.prototype.connect=function(...args){
 const [opts]=Array.isArray(args[0])?args[0]:net._normalizeArgs(args)
 if(opts.path&&process.platform==='win32'&&opts.path.startsWith('\\\\.\\pipe\\'))return connect.apply(this,args)
 if(!allowed(opts.host,opts.port)){
  const error=Object.assign(new Error('Nomi permits only its local n8n ports.'),{code:'EACCES'})
  queueMicrotask(()=>this.destroy(error))
  return this
 }
 return connect.apply(this,args)
}
module.exports={allowed}

