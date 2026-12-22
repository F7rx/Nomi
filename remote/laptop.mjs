import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {bridge,remote} from './bridge.mjs'

export async function discover({NOMI_HOME,NOMI_BRIDGE_KEY,OLLAMA_MODEL},request=fetch){
  const origin=remote(NOMI_HOME)
  if(!/^[a-f0-9]{64}$/i.test(NOMI_BRIDGE_KEY||''))throw Error('Pairing key missing or invalid.')
  const t=performance.now()
  const r=await request(origin+'/api/tags',{redirect:'error',headers:{Authorization:'Bearer '+NOMI_BRIDGE_KEY},signal:AbortSignal.timeout(12000)})
  if(r.status===401)throw Error('Pairing keys do not match.')
  if(!r.ok)throw Error('Desktop returned HTTP '+r.status)
  const available=(await r.json()).models.map(m=>m.name)
  const model=OLLAMA_MODEL||(available.length===1?available[0]:null)
  if(!model||!available.includes(model)||/cloud/i.test(model))throw Error('No matching local model. Check the desktop launcher and the exact model name.')
  return {model,origin,ms:Math.round(performance.now()-t)}
}

export async function startLaptop(request=fetch){
  let client
  try{
    const {model,origin,ms}=await discover(process.env,request)
    console.log('Private model check passed in '+ms+' ms. Model: '+model)
    client=bridge({desktop:false,origin,key:process.env.NOMI_BRIDGE_KEY,models:[model],request})
    client.listen(11435,'127.0.0.1')
    await once(client,'listening')
    process.env.OLLAMA_MODEL=model
    process.env.OLLAMA_PORT='11435'
    process.env.PORT='3211'
    if(!process.argv.includes('--text-only'))process.argv.push('--classic')
    const {server}=await import('../server.js')
    if(!server.listening)await once(server,'listening')
    if(process.platform==='win32'&&!process.argv.includes('--no-browser'))spawn('explorer.exe',['http://127.0.0.1:3211/'],{stdio:'ignore',windowsHide:true}).unref()
    console.log('Press Ctrl+C when finished.')
    return {server,client}
  }catch(e){
    client?.close()
    console.error('Laptop startup failed.',e.code||e.cause?.code||e.message)
    console.error('Check the private Serve URL, network access and desktop status. No cloud fallback was used.')
    process.exitCode=1
  }
}
if(import.meta.main)await startLaptop()
