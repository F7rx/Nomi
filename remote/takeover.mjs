// Only one Nomi can use this computer at a time. When a second window starts,
// it offers to close the first one instead of failing on a busy port.
import {connect} from 'node:net'
import {setTimeout as sleep} from 'node:timers/promises'

export const listening=port=>new Promise(resolve=>{
  const socket=connect(port,'127.0.0.1')
  const end=found=>{socket.destroy();resolve(found)}
  socket.setTimeout(1500,()=>end(false))
  socket.once('connect',()=>end(true)).once('error',()=>end(false))
})
const isNomi=ui=>fetch(ui+'/config',{signal:AbortSignal.timeout(5000)}).then(r=>r.ok?r.json():null).then(c=>!!c&&'speechModels' in c&&'warming' in c).catch(()=>false)

/**
 * Make room for this window. `enter` waits for the Enter key.
 * Returns when the ports are free, or throws a message for the student.
 */
export async function makeRoom({ui,ports,enter,say=console.log,patience=40000}){
  const busy=async()=>{
    const found=await Promise.all([ui,...ports].map(listening))
    return [ui,...ports].filter((_,i)=>found[i])
  }
  let taken=await busy()
  if(!taken.length)return false
  const page='http://127.0.0.1:'+ui
  if(taken.includes(ui)&&await isNomi(page)){
    say('\n  Nomi is already open in another window, and only one can run at a time.\n  Press Enter to close that one and continue here.')
    await enter()
    const asked=await fetch(page+'/quit',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(8000)}).then(r=>r.ok).catch(()=>false)
    if(asked)say('  Closing the other window…')
    else{
      say('  That window is an older Nomi and has to be closed by hand.\n  Press Enter in it, wait until it says that Nomi stopped, then press Enter here.')
      await enter()
    }
    for(const end=Date.now()+patience;(taken=await busy()).length&&Date.now()<end;)await sleep(400)
    if(taken.length)throw Error('The other Nomi did not close. Close its window, wait a few seconds and start again.')
    say('  Done.\n')
    return true
  }
  // The page can move to another port. The workflow and its gateway cannot.
  const fixed=taken.filter(port=>port!==ui)
  if(fixed.length)throw Error('Another program is using port '+fixed.join(' and ')+', which Nomi needs. Close any other Nomi or n8n window and start again. If none is open, restart this computer.')
  return false
}
