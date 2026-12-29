// Piper voices. Text becomes phonemes with eSpeak, and an ONNX model turns those into sound.
import {readFileSync,statSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

export const packs={
  en_lessac:'en/en_US/lessac/medium/en_US-lessac-medium',
  fr_siwis:'fr/fr_FR/siwis/medium/fr_FR-siwis-medium',
  ar_kareem:'ar/ar_JO/kareem/medium/ar_JO-kareem-medium'
}
const base=id=>new URL('../../weights/piper/'+packs[id]+'.onnx',import.meta.url)
export function installedVoices(){
  return Object.keys(packs).filter(id=>statSync(base(id),{throwIfNoEntry:false})?.size>1000000&&
    statSync(new URL(base(id)+'.json'),{throwIfNoEntry:false})?.size>1000)
}
const sessions=new Map()
let engine
async function phonemizer(){
  const {default:init}=await import('@echogarden/espeak-ng-emscripten')
  const library=await init()
  return new library.eSpeakNGWorker()
}
async function load(id){
  const path=fileURLToPath(base(id))
  const config=JSON.parse(readFileSync(path+'.json','utf8'))
  const {InferenceSession,Tensor}=await import('onnxruntime-node')
  const session=await InferenceSession.create(path,{intraOpNumThreads:3,interOpNumThreads:1})
  return {config,session,Tensor}
}

// Only the two bundled, single-speaker Piper layouts are accepted.
// The shared voice queue serializes access to eSpeak's active language.
export function warmPiper(id){
  if(!Object.hasOwn(packs,id))throw Error('Unknown voice')
  if(!sessions.has(id))sessions.set(id,load(id).catch(e=>{sessions.delete(id);throw e}))
  engine??=phonemizer().catch(e=>{engine=null;throw e})
  return Promise.all([
    sessions.get(id),engine,import('@huggingface/transformers')
  ])
}
export async function renderVoice(text,id,rate){
  const [{config,session,Tensor},worker,{RawAudio}]=await warmPiper(id)
  if(worker.set_voice('',config.espeak.voice,0,0,'')!==0)throw Error('Language unavailable')
  const {code,ipa}=worker.synthesize_ipa(text.replace(/[<>]/g,' '))
  if(code!==0||!ipa.trim())throw Error('Empty pronunciation')
  const map=config.phoneme_id_map
  const ids=[...map['^'],...map._]
  const phones=ipa.trim().replace(/\([^)]*\)/gu,'').replaceAll('_','').replace(/\n+/g,', ').normalize('NFD')
  for(const c of phones)if(Object.hasOwn(map,c))ids.push(...map[c],...map._)
  if(ids.length<=2||ids.length>4096)throw Error('Invalid pronunciation')
  ids.push(...map['$'])
  const {noise_scale,length_scale,noise_w}=config.inference
  const result=await session.run({
    input:new Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),
    input_lengths:new Tensor('int64',BigInt64Array.of(BigInt(ids.length)),[1]),
    scales:new Tensor('float32',Float32Array.of(noise_scale,length_scale/rate,noise_w),[3])
  })
  const samples=result.output.data
  if(!samples.length)throw Error('No voice samples')
  return Buffer.from(new RawAudio(samples,config.audio.sample_rate).toWav())
}
