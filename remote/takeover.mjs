// Only one Nomi can use this computer at a time. When a second window starts,
// it offers to close the first one instead of failing on a busy port.
import {connect} from 'node:net'
import {execFile} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'

export const listening=port=>new Promise(resolve=>{
  const socket=connect(port,'127.0.0.1')
  const end=found=>{socket.destroy();resolve(found)}
  socket.setTimeout(1500,()=>end(false))
  socket.once('connect',()=>end(true)).once('error',()=>end(false))
})
/** Whether the Nomi tray app runs too. It keeps its own model on the graphics card, on ports of its own. */
export const trayApp=(run=execFile)=>new Promise(resolve=>{
  if(process.platform!=='win32')return resolve(false)
  run('tasklist',['/FI','IMAGENAME eq Nomi.exe','/NH','/FO','CSV'],{timeout:6000,windowsHide:true},(error,out)=>resolve(!error&&/^"Nomi\.exe"/im.test(out)))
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
      say('  That window is an older Nomi and has to be closed by hand.\n  Press Enter in its window, or right-click its icon near the clock and choose “Turn off Nomi”. Then press Enter here.')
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
