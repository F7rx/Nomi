// Speech and embeddings, all on this computer: Whisper listens, Kokoro speaks, MiniLM
// compares meanings. Piper voices are in piper.mjs.
import {pipeline, env} from '@huggingface/transformers'
import {KokoroTTS} from 'kokoro-js'
import {fileURLToPath} from 'node:url'
import {statSync} from 'node:fs'
import {spokenTens} from './numbers.mjs'
env.allowRemoteModels=false
env.useFSCache=false
env.localModelPath=fileURLToPath(new URL('../../weights/',import.meta.url))
const options={dtype:'q8',device:'cpu',session_options:{intraOpNumThreads:4}}
let speaker
let encoder
export async function embed(text){
  encoder??=pipeline('feature-extraction','encoder',options)
  const model=await encoder
  return (await model(text,{pooling:'mean',normalize:true})).tolist()
}
// Only public model IDs cross the HTTP boundary. Directory names stay server-side.
const speechPaths=new Map([['base.en','speech'],['tiny.en','speech-tiny'],['base','speech-multi'],['small','speech-small'],['turbo','speech-turbo']])
const recognizers=new Map()
export function speechModels(){
  const files=['config.json','tokenizer.json','tokenizer_config.json','generation_config.json',
    'preprocessor_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx']
  return [...speechPaths.keys()].filter(key=>files.every(file=>{
    const path=new URL('../../weights/'+speechPaths.get(key)+'/'+file,import.meta.url)
    return statSync(path,{throwIfNoEntry:false})?.size>=(file.endsWith('.onnx')?1000000:2)
  }))
}
export async function transcribe(pcm,model='base.en',language=''){
  if(!speechPaths.has(model))throw Error('Unknown speech model')
  if(!pcm?.byteLength||pcm.byteLength%2||pcm.byteLength>1000000)throw Error('Expected 16 kHz mono PCM16')
  if(!recognizers.has(model)){
    if(!speechModels().includes(model))throw Error('Speech model is not installed')
    const load=pipeline('automatic-speech-recognition',speechPaths.get(model),model==='turbo'?{...options,session_options:{intraOpNumThreads:6}}:options)
      .catch(error=>{recognizers.delete(model);throw error})
    recognizers.set(model,load)
  }
  const data=pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+pcm.byteLength)
  const samples=Float32Array.from(new Int16Array(data),v=>v/32768)
  const multilingual=['base','small','turbo'].includes(model)?{task:'transcribe',...(language?{language}:{})}:{}
  const result=await (await recognizers.get(model))(samples,{max_new_tokens:160,...multilingual})
  return spokenTens(result.text.trim())
}
export function clean(text){
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/https?:\/\/\S+|\[[^\]]*(?:\.md|chunk)[^\]]*\]|[*#_`~|>]/gi,' ').replace(/\s+/g,' ').trim()
}
// Full precision is about three times faster than the quantized file on a processor,
// so use it whenever it is installed.
const kokoroType=()=>statSync(new URL('../../weights/kokoro/onnx/model.onnx',import.meta.url),{throwIfNoEntry:false})?.size>300000000?'fp32':'q8'
// Share initialization with the first request. A failed preload remains retryable.
export function warmVoice(){
  speaker??=KokoroTTS.from_pretrained('kokoro',{device:'cpu',dtype:kokoroType()})
    .catch(error=>{speaker=undefined;throw error})
  return speaker
}
export async function speak(text,voice='af_heart',rate=1){
  return Buffer.from((await (await warmVoice()).generate(clean(text).replace(/\bNomi\b/gi,'Noh-mee'),{voice,speed:rate===1?1.04:rate})).toWav())
}
