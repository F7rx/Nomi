import {createHash} from 'node:crypto'
import {pipeline, env} from '@huggingface/transformers'
import {KokoroTTS} from 'kokoro-js'
import {fileURLToPath} from 'node:url'
import {readFileSync,statSync} from 'node:fs'
env.allowRemoteModels=false
env.useFSCache=false
env.localModelPath=fileURLToPath(new URL('./weights/',import.meta.url))
export const chunks=['collection','printing','support','study','revision'].flatMap(name=>{
  const file=name+'.md'
  const [title,...sections]=readFileSync(new URL('./data/'+file,import.meta.url),'utf8').trim().split(/^## /m)
  return sections.map((s,i)=>{
    const [heading,...lines]=s.trim().split(/\r?\n/)
    return {id:name+(i+1),file,title:title.slice(2).trim(),heading,text:lines.join(' ')}
  })
})
const options={dtype:'q8',device:'cpu',session_options:{intraOpNumThreads:4}}
let index,speaker
let encoder
export async function embed(text){
  encoder??=pipeline('feature-extraction','encoder',options)
  const model=await encoder
  return (await model(text,{pooling:'mean',normalize:true})).tolist()
}
// Hybrid ranking: meaning from the embedding, plus a small lift for shared
// words. Short passages about one subject sit close together in vector space.
const common=new Set('about and any are can could did does for from get has have how into its just may much need not our out should that the their them then there they this was were what when where which who why will with would you your'.split(' '))
const stems=text=>new Set((text.toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!common.has(w)).map(w=>w.replace(/(?:ing|ed|es|s)$/,'')))
export function keywordShare(query,passage){
  const asked=[...stems(query)],found=stems(passage)
  return asked.length?asked.filter(w=>found.has(w)).length/asked.length:0
}
async function buildIndex(){
  const vectors=await embed(chunks.map(c=>c.heading+'. '+c.text))
  return async (query,topic)=>{
    const [v]=await embed([query])
    return chunks.map((c,i)=>{
      const cosine=v.reduce((s,x,j)=>s+x*vectors[i][j],0)
      return {...c,cosine:+cosine.toFixed(4),score:+(cosine+.2*keywordShare(query,c.heading+' '+c.text)).toFixed(4)}
    })
      .filter(c=>!topic||/^(study|revision)/.test(c.id)===(topic!=='print'))
      .sort((a,b)=>b.score-a.score).slice(0,3)
  }
}
export async function retrieve(text,topic){index??=buildIndex();return (await index)(text,topic)}
// Only public model IDs cross the HTTP boundary. Directory names stay server-side.
const speechPaths=new Map([['base.en','speech'],['tiny.en','speech-tiny'],['base','speech-multi'],['small','speech-small'],['turbo','speech-turbo']])
const recognizers=new Map()
export function speechModels(){
  const files=['config.json','tokenizer.json','tokenizer_config.json','generation_config.json',
    'preprocessor_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx']
  return [...speechPaths.keys()].filter(key=>files.every(file=>{
    const path=new URL('./weights/'+speechPaths.get(key)+'/'+file,import.meta.url)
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
  return result.text.trim()
}
export function clean(text){
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/https?:\/\/\S+|\[[^\]]*(?:\.md|chunk)[^\]]*\]|[*#_`~|>]/gi,' ').replace(/\s+/g,' ').trim()
}
export function clipPaths(text){
 const digest=createHash('sha256').update('Kokoro-82M-q8:af_heart:1.04:'+clean(text)).digest('hex')
 return fileURLToPath(new URL('./.runtime/audio/'+digest+'.wav',import.meta.url))
}
export function readClip(text){
 try{
  const wav=readFileSync(clipPaths(text))
  if(wav.length>1000&&wav.toString('ascii',0,4)==='RIFF')return wav
 }catch(e){if(e.code!=='ENOENT')throw e}
}
// Share initialization with the first request. A failed preload remains retryable.
export function warmVoice(){
  speaker??=KokoroTTS.from_pretrained('kokoro',{device:'cpu',dtype:'q8'})
    .catch(error=>{speaker=undefined;throw error})
  return speaker
}
export async function speak(text,voice='af_heart',rate=1){
 const clip=voice==='af_heart'&&rate===1&&readClip(text)
 if(clip)return clip
  return Buffer.from((await (await warmVoice()).generate(clean(text).replace(/\bNomi\b/gi,'Noh-mee'),{voice,speed:rate===1?1.04:rate})).toWav())
}
export async function prepare(){
  await retrieve('collection')
  await transcribe(Buffer.alloc(32000))
  await speak('Ready.')
}
