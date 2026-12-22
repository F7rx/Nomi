import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {remote} from './bridge.mjs'
const rl=createInterface({input:process.stdin,output:process.stdout})
try{
  const origin=remote((await rl.question('Paste your personal Tailscale Serve HTTPS URL: ')).trim())
  const key=randomBytes(32).toString('hex')
  const config='NOMI_HOME='+origin+'\nNOMI_BRIDGE_KEY='+key+'\n'
  writeFileSync('nomi-pair.env',config,{flag:'wx',mode:0o600})
  console.log('Created nomi-pair.env. Copy this one file privately to the laptop folder. Keep it out of Git.')
}catch(e){
  console.error(e.code==='EEXIST'?'Existing nomi-pair.env preserved.':e.code||'Check the Serve URL. No new pairing file was written.')
  process.exitCode=1
}finally{rl.close()}
