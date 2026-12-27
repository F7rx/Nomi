import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {randomBytes} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {remote} from './bridge.mjs'

const exe=join(process.env.ProgramFiles||'C:/Program Files','Tailscale','tailscale.exe')
function status(...args){
  try{return JSON.parse(execFileSync(exe,[...args,'--json'],{encoding:'utf8',timeout:12000,stdio:['ignore','pipe','pipe']}))}
  catch{throw Error('Cannot read Tailscale status. Open Tailscale, sign in, and check that it is connected.')}
}
export function pairingOrigin(state){
  if(state.BackendState!=='Running'||!state.Self?.Online)throw Error('Connect Tailscale on this desktop first.')
  const peers=Object.values(state.Peer||{})
  if(!peers.some(p=>p.Online&&p.OS==='windows'&&p.UserID!=null&&p.UserID===state.Self.UserID))
    throw Error('No other online Windows PC found on this account. Sign in on the laptop with the same personal account and connect both PCs.')
  const name=state.Self.DNSName?.replace(/\.$/,'')
  if(!name||!/^[a-z0-9.-]+\.ts\.net$/i.test(name))throw Error('Missing Tailscale DNS name. Check MagicDNS.')
  return remote('https://'+name)
}
export function checkRoutes(config){
  if(!config||Object.values(config).some(v=>v!=null&&(typeof v!=='object'||Object.keys(v).length)))
    throw Error('An existing Tailscale Serve configuration was found. Left it unchanged. Check tailscale serve status.')
}
export function pair(origin,file='nomi-pair.env'){
  if(!existsSync(file))writeFileSync(file,'NOMI_HOME='+origin+'\nNOMI_BRIDGE_KEY='+randomBytes(32).toString('hex')+'\n',{flag:'wx',mode:0o600})
  const env=parseEnv(readFileSync(file,'utf8'))
  if(env.NOMI_HOME!==origin||!/^[a-f0-9]{64}$/.test(env.NOMI_BRIDGE_KEY||''))throw Error('Existing pairing file does not match this desktop. File preserved.')
  return env.NOMI_BRIDGE_KEY
}
export async function share(){
  checkRoutes(status('serve','status'))
  console.log('Desktop ready. Wait for Tailscale to show your private HTTPS address.')
  console.log('If asked, follow the Tailscale Serve setup link. Keep this window open. Press Ctrl+C to stop.')
  const serve=spawn(exe,['serve','http://127.0.0.1:3212'],{stdio:'inherit'})
  const stop=()=>{if(serve.exitCode===null)serve.kill()}
  process.once('SIGINT',stop)
  try{
    const [code]=await once(serve,'exit')
    if(code)throw Error('Tailscale Serve stopped. Check the message above, then restart this launcher.')
  }finally{process.off('SIGINT',stop)}
}
if(import.meta.main){
  try{
    const origin=pairingOrigin(status('status'))
    checkRoutes(status('serve','status'))
    console.log('Another Windows PC is online on this account. Confirm that your laptop appears in Tailscale.')
    console.log('Share the key-protected Nomi model using private Tailscale Serve for this session?')
    console.log('HTTPS certificate logs may publicly list this device name: '+origin)
    const rl=createInterface({input:process.stdin,output:process.stdout})
    let answer
    try{answer=await rl.question('Type YES to continue or press Enter to cancel: ')}finally{rl.close()}
    if(answer.trim().toUpperCase()==='YES'){
      process.env.NOMI_BRIDGE_KEY=pair(origin)
      console.log('Copy nomi-pair.env privately to the extracted laptop folder of your Nomi copy, above extras. Never post this file.')
      const desktop=spawn(process.execPath,['remote/rehearse.mjs','--desktop','--share'],{stdio:'inherit'})
      const [code]=await once(desktop,'exit')
      process.exitCode=code??1
    }else console.log('Cancelled. No changes made.')
  }catch(e){console.error(e.message);process.exitCode=1}
}
