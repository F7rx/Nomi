import {existsSync} from 'node:fs'

const found=f=>existsSync(new URL(f,import.meta.url))
// Older installs have the quantized voice file. Both work.
const shared=['../campus/ai.mjs','../campus/node_modules/kokoro-js/package.json'].every(found)&&['model.onnx','model_quantized.onnx'].some(f=>found('../campus/weights/kokoro/onnx/'+f))
export const installed=shared||['engine.mjs','kokoro/onnx/model_quantized.onnx','node_modules/kokoro-js/package.json'].every(f=>existsSync(new URL(f,import.meta.url)))
const piper=shared?await import('../campus/piper.mjs').catch(()=>null):null
// Read again after a download, so a new voice works without a restart.
export const voices=[]
export function refreshVoices(){voices.splice(0,voices.length,...piper?.installedVoices()??[]);return voices}
refreshVoices()
let tail=Promise.resolve(),pending=0
export async function voiceResponse(input,res,json){
  const {text,voice,rate}=input
  if(!['af_heart','am_michael','af_bella',...voices].includes(voice)||typeof text!=='string'||!text.trim()||text.length>260||!Number.isFinite(rate)||rate<0.5||rate>2)return json({},400)
  if(pending>=6)return json({},429)
  pending++
  const job=tail.then(async()=>{
    if(res.destroyed)return
    const render=voices.includes(voice)?(await import('../campus/piper.mjs')).renderVoice:shared?(await import('../campus/ai.mjs')).speak:(await import('./engine.mjs')).render
    if(res.destroyed)return
    return render(text,voice,rate)
  })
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
