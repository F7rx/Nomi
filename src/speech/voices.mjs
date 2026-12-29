// Speaks one sentence at a time for the page.
import {existsSync} from 'node:fs'
import {speak} from './ai.mjs'
import {installedVoices,renderVoice} from './piper.mjs'

const kokoro=['af_heart','am_michael','af_bella']
// Older installs have the quantized Kokoro file. Both work.
export const installed=['model.onnx','model_quantized.onnx'].some(f=>existsSync(new URL('../../weights/kokoro/onnx/'+f,import.meta.url)))
// Read again after a download, so a new voice works without a restart.
export const voices=[]
export function refreshVoices(){voices.splice(0,voices.length,...installedVoices());return voices}
refreshVoices()

let tail=Promise.resolve(),pending=0
export async function voiceResponse(input,res,json){
  const {text,voice,rate}=input
  if(![...kokoro,...voices].includes(voice)||typeof text!=='string'||!text.trim()||text.length>260||!Number.isFinite(rate)||rate<0.5||rate>2)return json({},400)
  if(pending>=6)return json({},429)
  pending++
  // Sentences are made in order, and one that nobody waits for is skipped.
  const job=tail.then(()=>res.destroyed?null:(voices.includes(voice)?renderVoice:speak)(text,voice,rate))
  tail=job.catch(()=>{})
  try{
    const audio=await job
    if(!audio||res.destroyed)return
    res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':audio.length})
    res.end(audio)
  }catch{
    if(!res.destroyed)json({error:'Local voice unavailable'},503)
  }finally{pending--}
}
