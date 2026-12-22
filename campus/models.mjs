import {mkdirSync,existsSync,renameSync,statSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const common=['config.json','tokenizer.json','tokenizer_config.json']
const whisper=['preprocessor_config.json','generation_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx']
const tasks=[]
for (const [local,repo,files] of [
 ['encoder','Xenova/all-MiniLM-L6-v2',['onnx/model_quantized.onnx']],
 ['speech','Xenova/whisper-base.en',whisper],
 ['speech-tiny','Xenova/whisper-tiny.en',whisper],
 ['kokoro','onnx-community/Kokoro-82M-v1.0-ONNX',['onnx/model_quantized.onnx']]
])for(const file of common.concat(files)){
 const path='weights/'+local+'/'+file
 if(existsSync(path))continue
 mkdirSync(dirname(path),{recursive:true})
 tasks.push(async()=>{
  const opts=process.platform==='win32'?['--ssl-revoke-best-effort']:[]
  await promisify(execFile)('curl'+(process.platform==='win32'?'.exe':''),[...opts,'-fsSL','--retry','3','--max-time','240','-o',path+'.part','https://huggingface.co/'+repo+'/resolve/main/'+file],{windowsHide:true})
  const size=statSync(path+'.part').size
  if(size<(file.endsWith('onnx')?1000000:2))throw Error('Incomplete '+path)
  renameSync(path+'.part',path)
  console.log(path,size)
 })
}
await Promise.all(Array.from({length:5},async()=>{while(tasks.length)await tasks.shift()()}))
