import {fileURLToPath} from 'node:url'
import {env} from '@huggingface/transformers'
import {KokoroTTS} from 'kokoro-js'
env.allowRemoteModels=false
env.allowLocalModels=true
env.useFSCache=false
env.localModelPath=fileURLToPath(new URL('./',import.meta.url))
let model
export async function render(text,voice='af_heart',rate=1){
  if(!model)model=KokoroTTS.from_pretrained('kokoro',{device:'cpu',dtype:'q8'})
  const tts=await model
  const audio=await tts.generate(text.replace(/\bNomi\b/gi,'Noh-mee'),{voice,speed:rate})
  const wav=Buffer.from(audio.toWav())
  if(wav.toString('ascii',0,4)!=='RIFF'||wav.length<1000)throw Error('Invalid audio')
  return wav
}
if(import.meta.main){
  const {writeFileSync}=await import('node:fs')
  for(const [voice,line] of [['af_heart','Hi, I am Nomi. What would you like to study today?'],['af_heart','A database keeps information organized so you can find it quickly.'],['am_michael','Hi, I am Nomi. What would you like to study today?']]){
    const start=performance.now()
    const wav=await render(line,voice)
    console.log(voice,Math.round(performance.now()-start),'ms',wav.length,'bytes',wav.readUInt32LE(24),'Hz')
    if(process.argv[2])writeFileSync(process.argv[2]+'-'+voice+'-'+line.slice(0,1)+'.wav',wav)
  }
}
