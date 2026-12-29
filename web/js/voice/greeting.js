// What Nomi answers when somebody calls it: a short human "Mhm?", a chime, or nothing.
// The "Mhm" is a recording of a real person. A speech model reads those letters aloud
// one by one, which is why it is never generated.
import {audioContext,enableAudio} from './voices.js'
import {saved} from '../shared/state.js'

export const greetings=[
  ['warm','Mhm? · warm'],['bright','Mhm? · bright'],['quick','Mhm? · quick'],['calm','Mhm? · calm'],['mix','Mhm? · a different one each time'],['chime','Two soft notes'],['none','No sound']
]
const recordings=['warm','bright','quick','calm']
const clips=new Map()
let last=''
export const chosenGreeting=()=>{const id=saved.get('greeting','warm');return greetings.some(([g])=>g===id)?id:'warm'}
/** Never the same recording twice in a row. */
export function pickRecording(id,previous='',random=Math.random){
  if(id!=='mix')return id
  const others=recordings.filter(r=>r!==previous)
  return others[Math.floor(random()*others.length)]
}
async function load(name){
  const context=audioContext()
  if(!context)return null
  if(!clips.has(name))clips.set(name,fetch('/sounds/mhm-'+name+'.wav').then(r=>r.ok?r.arrayBuffer():Promise.reject()).then(bytes=>context.decodeAudioData(bytes)).catch(()=>{clips.delete(name);return null}))
  return clips.get(name)
}
/** Load the recordings before the first call, so the answer comes at once. */
export function prepareGreeting(id=chosenGreeting()){
  enableAudio()
  if(id!=='chime'&&id!=='none')for(const name of id==='mix'?recordings:[id])load(name)
}
function chime(context,out){
  const now=context.currentTime
  for(const [i,pitch] of [587.33,880].entries()){
    const tone=context.createOscillator(),level=context.createGain(),start=now+i*.11
    tone.type='sine';tone.frequency.value=pitch
    level.gain.setValueAtTime(0,start)
    level.gain.linearRampToValueAtTime(.32,start+.015)
    level.gain.exponentialRampToValueAtTime(.001,start+.3)
    tone.connect(level).connect(out)
    tone.start(start);tone.stop(start+.32)
  }
  return 420
}
/** Play the greeting. Resolves when it has ended, so the microphone does not record it. */
export async function greet(id=chosenGreeting(),volume=Number(saved.get('volume','1'))){
  if(id==='none'||!volume)return
  enableAudio()
  const context=audioContext()
  if(!context)return
  if(context.state!=='running')await Promise.race([context.resume().catch(()=>{}),new Promise(r=>setTimeout(r,300))])
  if(context.state!=='running')return
  const out=context.createGain()
  out.gain.value=volume
  out.connect(context.destination)
  let ms
  if(id==='chime')ms=chime(context,out)
  else{
    const name=last=pickRecording(id,last),clip=await load(name)
    if(!clip)ms=chime(context,out)
    else{
      const source=context.createBufferSource()
      source.buffer=clip
      source.connect(out)
      source.start()
      ms=clip.duration*1000
    }
  }
  await new Promise(done=>setTimeout(done,ms))
  out.disconnect()
}
