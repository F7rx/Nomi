import {mkdirSync,existsSync,renameSync,statSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const common=['config.json','tokenizer.json','tokenizer_config.json']
const whisper=['preprocessor_config.json','generation_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx']
const encoderOnly=process.argv.includes('--encoder-only')
const turbo=process.argv.includes('--turbo')
const multilingual=process.argv.includes('--multilingual')||turbo
if(multilingual&&encoderOnly)throw Error('Choose either --encoder-only or --multilingual')
const tasks=[]
for (const [local,repo,files] of [
 ...(multilingual?[
   ['speech-multi','Xenova/whisper-base',whisper],
   ...(turbo?[['speech-turbo','onnx-community/whisper-large-v3-turbo',whisper]]:[]),
   ...(process.argv.includes('--small')?[['speech-small','Xenova/whisper-small',whisper]]:[]),
   ...Object.values((await import('./piper.mjs')).packs).map(id=>[
     'piper','rhasspy/piper-voices',[id+'.onnx',id+'.onnx.json',dirname(id)+'/MODEL_CARD']
   ])
 ]:[]),
 ['encoder','Xenova/all-MiniLM-L6-v2',['onnx/model_quantized.onnx']],
 ['speech','Xenova/whisper-base.en',whisper],
 ['speech-tiny','Xenova/whisper-tiny.en',whisper],
 ['kokoro','onnx-community/Kokoro-82M-v1.0-ONNX',['onnx/model_quantized.onnx']],
 // Small English voice for a fast first reply. --multilingual adds the others.
 ...(multilingual?[]:[['piper','rhasspy/piper-voices',['.onnx','.onnx.json'].map(end=>'en/en_US/lessac/medium/en_US-lessac-medium'+end)]])
])for(const file of local==='piper'?files:common.concat(files)){
 if(multilingual&&!['speech-multi','speech-small','speech-turbo','piper'].includes(local))continue
 if(encoderOnly && local!=='encoder')continue
 const path='weights/'+local+'/'+file
 if(existsSync(path))continue
 mkdirSync(dirname(path),{recursive:true})
 tasks.push(async()=>{
  const revision=local==='speech-turbo'?'360ebcde2559d60bb474678be3c1de9ef347d01a':'main'
  const opts=process.platform==='win32'?['--ssl-revoke-best-effort']:[]
  await promisify(execFile)('curl'+(process.platform==='win32'?'.exe':''),[...opts,'-fsSL','--retry','3','--max-time',local==='speech-turbo'?'900':'240','-o',path+'.part','https://huggingface.co/'+repo+'/resolve/'+revision+'/'+file],{windowsHide:true})
  const size=statSync(path+'.part').size
  if(size<(file.endsWith('onnx')?1000000:2))throw Error('Incomplete '+path)
  renameSync(path+'.part',path)
  console.log(path,size)
 })
}
await Promise.all(Array.from({length:5},async()=>{while(tasks.length)await tasks.shift()()}))
