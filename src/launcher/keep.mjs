// The speech models run inside the Nomi server. If one of them crashes, the whole server is
// gone without a message. This starts it again, so an open page reconnects by itself.
import {setTimeout as sleep} from 'node:timers/promises'

/** Windows reports a crash as a large number. Only its hexadecimal form can be looked up. */
export const exitReason=({exitCode,signalCode})=>signalCode??(exitCode>255?'0x'+exitCode.toString(16).toUpperCase():String(exitCode))

/**
 * Watch a running child process and replace it whenever it stops by itself.
 * It gives up after `limit` stops within `span` milliseconds, because another start does not help then.
 */
export function keepRunning(child,{start,stopping,lost,back,gaveUp,limit=5,span=600000,pause=400}){
  const stops=[]
  const watch=child=>{
    if(child.exitCode!==null||child.signalCode!==null)void recover(child)
    else child.once('exit',()=>recover(child))
  }
  async function recover(child){
    if(stopping())return
    const why=exitReason(child)
    lost(why)
    for(;;){
      const now=Date.now()
      stops.push(now)
      while(stops[0]<=now-span)stops.shift()
      if(stops.length>limit)return gaveUp(why)
      await sleep(pause)
      if(stopping())return
      const next=await start().catch(()=>null)
      if(stopping())return
      if(!next)continue
      watch(next)
      return back(next)
    }
  }
  watch(child)
}
