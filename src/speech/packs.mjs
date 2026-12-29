// Downloads the speech, voice and embedding models that run without Ollama.
//   node src/speech/packs.mjs                 English speech and voices, embeddings
//   node src/speech/packs.mjs --multilingual  adds French and Arabic
//   node src/speech/packs.mjs --small --turbo adds the larger Whisper models
// The model page in Nomi uses the same packs through download().
import {mkdirSync,existsSync,renameSync,rmSync,statSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {packs as voices} from './piper.mjs'

const common=['config.json','tokenizer.json','tokenizer_config.json']
const whisper=[...common,'preprocessor_config.json','generation_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx']
const pack=(folder,repo,files,revision='main')=>({folder,repo,files,revision})
export const packs={
  encoder:pack('encoder','Xenova/all-MiniLM-L6-v2',[...common,'onnx/model_quantized.onnx']),
  'tiny.en':pack('speech-tiny','Xenova/whisper-tiny.en',whisper),
  'base.en':pack('speech','Xenova/whisper-base.en',whisper),
  base:pack('speech-multi','Xenova/whisper-base',whisper),
  small:pack('speech-small','Xenova/whisper-small',whisper),
  turbo:pack('speech-turbo','onnx-community/whisper-large-v3-turbo',whisper,'360ebcde2559d60bb474678be3c1de9ef347d01a'),
  vad:pack('vad','onnx-community/silero-vad',['onnx/model.onnx'],'e71cae966052b992a7eca6b17738916ce0eca4ec'),
  // openWakeWord's own release. The digests make sure nobody changed the files.
  wake:{...pack('wake','',['melspectrogram.onnx','embedding_model.onnx','hey_jarvis_v0.1.onnx']),base:'https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/',digests:{
    'melspectrogram.onnx':'ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f',
    'embedding_model.onnx':'70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f',
    'hey_jarvis_v0.1.onnx':'94a13cfe60075b132f6a472e7e462e8123ee70861bc3fb58434a73712ee0d2cb'}},
  kokoro:pack('kokoro','onnx-community/Kokoro-82M-v1.0-ONNX',[...common,'onnx/model.onnx']),
  ...Object.fromEntries(Object.entries(voices).map(([id,path])=>[id,pack('piper','rhasspy/piper-voices',[path+'.onnx',path+'.onnx.json',dirname(path)+'/MODEL_CARD'])]))
}
const weights=fileURLToPath(new URL('../../weights/',import.meta.url))

function fetchFile({repo,revision,folder,base,digests},file,signal){
  const path=weights+folder+'/'+file,part=path+'.part'
  mkdirSync(dirname(path),{recursive:true})
  const windows=process.platform==='win32'
  return new Promise((resolve,reject)=>{
    const curl=spawn(windows?'curl.exe':'curl',[...(windows?['--ssl-revoke-best-effort']:[]),'-fsSL','--retry','3','--speed-limit','1000','--speed-time','60',
      '-o',part,(base??'https://huggingface.co/'+repo+'/resolve/'+revision+'/')+file],{windowsHide:true,stdio:'ignore',signal})
    curl.on('error',reject)
    curl.on('exit',code=>{
      if(code!==0)return reject(Error('Download failed: '+file))
      const size=statSync(part).size
      if(size<(file.endsWith('onnx')?1000000:2))return reject(Error('Incomplete '+file))
      if(digests&&createHash('sha256').update(readFileSync(part)).digest('hex')!==digests[file])return reject(Error('Unexpected contents in '+file))
      renameSync(part,path)
      resolve(size)
    })
  }).catch(error=>{rmSync(part,{force:true,maxRetries:5,retryDelay:100});throw error})
}
/** Fetch the missing files of one pack. onProgress receives the bytes on disk. */
export async function download(id,{signal,onProgress,onFile}={}){
  const p=packs[id]
  if(!p)throw Error('Unknown pack')
  const size=file=>[file,file+'.part'].reduce((n,f)=>n||statSync(weights+p.folder+'/'+f,{throwIfNoEntry:false})?.size||0,0)
  const timer=onProgress&&setInterval(()=>onProgress(p.files.reduce((sum,f)=>sum+size(f),0)),400)
  try{
    await Promise.all(p.files.filter(f=>!existsSync(weights+p.folder+'/'+f)).map(async f=>{
      const bytes=await fetchFile(p,f,signal)
      onFile?.(p.folder+'/'+f,bytes)
    }))
  }finally{clearInterval(timer)}
}
if(import.meta.main){
  const flag=name=>process.argv.includes('--'+name)
  if(flag('encoder-only')&&(flag('multilingual')||flag('turbo')))throw Error('Choose either --encoder-only or --multilingual')
  const ids=flag('encoder-only')?['encoder']:
    flag('multilingual')||flag('turbo')?['base',...(flag('turbo')?['turbo']:[]),...(flag('small')?['small']:[]),...Object.keys(voices)]:
    ['encoder','vad','wake','small','base.en','tiny.en','kokoro','en_lessac']
  for(const id of ids)await download(id,{onFile:(file,bytes)=>console.log(file,bytes)})
}
