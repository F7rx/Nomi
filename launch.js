import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'

const url='http://localhost:'+Number(process.env.PORT||3211)
async function ready(){
  try{
    const config=await (await fetch(url+'/config',{signal:AbortSignal.timeout(800)})).json()
    return Boolean(config.model&&config.embed)
  }catch{return false}
}
if(!await ready()){
  await import('./server.js')
  await wait(400)
}
if(!await ready())throw Error('Nomi did not start. Check the port and installed dependencies.')
spawn('explorer.exe',[url],{windowsHide:true,stdio:'ignore'}).unref()
