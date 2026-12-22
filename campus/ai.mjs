import {createHash} from 'node:crypto'
import {pipeline, env} from '@huggingface/transformers'
import {KokoroTTS} from 'kokoro-js'
import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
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
let index,recognizer,speaker
let encoder
export async function embed(text){
  encoder??=pipeline('feature-extraction','encoder',options)
  const model=await encoder
  return (await model(text,{pooling:'mean',normalize:true})).tolist()
}
async function buildIndex(){
  const vectors=await embed(chunks.map(c=>c.heading+'. '+c.text))
  return async (query,topic)=>{
    const [v]=await embed([query])
    return chunks.map((c,i)=>({...c,score:+v.reduce((s,x,j)=>s+x*vectors[i][j],0).toFixed(4)}))
      .filter(c=>!topic||/^(study|revision)/.test(c.id)===(topic!=='print'))
      .sort((a,b)=>b.score-a.score).slice(0,3)
  }
}
export async function retrieve(text,topic){index??=buildIndex();return (await index)(text,topic)}
export async function transcribe(pcm){
  recognizer??=pipeline('automatic-speech-recognition','speech',options)
  const samples=Float32Array.from(new Int16Array(pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+pcm.length)),v=>v/32768)
  const result=await (await recognizer)(samples,{max_new_tokens:96})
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
export async function speak(text,voice='af_heart',rate=1){
 const clip=voice==='af_heart'&&rate===1&&readClip(text)
 if(clip)return clip
  speaker??=KokoroTTS.from_pretrained('kokoro',{device:'cpu',dtype:'q8'})
  return Buffer.from((await (await speaker).generate(clean(text).replace(/\bNomi\b/gi,'Noh-mee'),{voice,speed:rate===1?1.04:rate})).toWav())
}
export async function prepare(){
  await retrieve('collection')
  await transcribe(Buffer.alloc(32000))
  await speak('Ready.')
}
