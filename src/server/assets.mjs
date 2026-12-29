// The files a browser may load: everything in web/, a few packages and the small models
// that run inside the page. Nothing else on the disk has an address.
import {existsSync,readdirSync} from 'node:fs'
import {extname,join} from 'node:path'
import {fileURLToPath} from 'node:url'

export const root=fileURLToPath(new URL('../../',import.meta.url))
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.wav':'audio/wav','.woff2':'font/woff2','.wasm':'application/wasm','.onnx':'application/octet-stream'}
const vendor={
  'marked.js':'marked/lib/marked.esm.js',
  'purify.js':'dompurify/dist/purify.es.mjs',
  'highlight.js':'@highlightjs/cdn-assets/es/highlight.min.js',
  'lucide.js':'lucide/dist/umd/lucide.min.js',
  'pdf.js':'pdfjs-dist/build/pdf.min.mjs',
  'pdf.worker.js':'pdfjs-dist/build/pdf.worker.min.mjs',
  'fflate.js':'fflate/esm/browser.js',
  'inter.woff2':'@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  'ort.wasm.min.mjs':'onnxruntime-web/dist/ort.wasm.min.mjs',
  'ort-wasm-simd-threaded.mjs':'onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm':'onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'
}
const pageModels={
  'voice-activity.onnx':'vad/onnx/model.onnx',
  'wake-mel.onnx':'wake/melspectrogram.onnx',
  'wake-embed.onnx':'wake/embedding_model.onnx',
  'wake-jarvis.onnx':'wake/hey_jarvis_v0.1.onnx'
}
const has=(assets,...urls)=>urls.every(url=>assets[url])
export function collectAssets(){
  const assets={'/':'web/index.html','/present':'web/index.html'}
  for(const path of readdirSync(join(root,'web'),{recursive:true})){
    const file=path.replaceAll('\\','/')
    if(/^(?:js|css|images|sounds)\//.test(file)&&types[extname(file)])assets['/'+file]='web/'+file
  }
  for(const [name,file] of Object.entries(vendor))if(existsSync(join(root,'node_modules',file)))assets['/vendor/'+name]='node_modules/'+file
  for(const [name,file] of Object.entries(pageModels))if(existsSync(join(root,'weights',file)))assets['/page-models/'+name]='weights/'+file
  const runtime=has(assets,'/vendor/ort.wasm.min.mjs','/vendor/ort-wasm-simd-threaded.wasm')
  const voiceActivity=runtime&&has(assets,'/page-models/voice-activity.onnx')
  return {assets,voiceActivity,wakeWord:voiceActivity&&has(assets,'/page-models/wake-mel.onnx','/page-models/wake-embed.onnx','/page-models/wake-jarvis.onnx')}
}
export const typeOf=file=>types[extname(file)]??'application/octet-stream'
/** Large files that only change with an update. A laptop fetches them once a day. */
export const longLived=url=>/\.(?:wasm|onnx|woff2)$/.test(url)
