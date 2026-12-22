import {env} from '@huggingface/transformers'
import {KokoroTTS} from 'kokoro-js'
import {writeFileSync} from 'node:fs'
env.allowRemoteModels=false
env.localModelPath=process.cwd()+'/'
const tts=await KokoroTTS.from_pretrained('kokoro',{device:'cpu',dtype:'q8'})
for(const voice of ['af_heart','af_bella','am_michael']){
  const ids=tts.tokenizer('mm hˈmm?').input_ids
  const {audio}=await tts.generate_from_ids(ids,{voice,speed:1.02})
  let start=0,end=audio.length,peak=0
  while(start<end&&Math.abs(audio[start])<.012)start++
  while(end>start&&Math.abs(audio[end-1])<.012)end--
  start=Math.max(start-600,0);end=Math.min(end+1600,audio.length)
  for(let i=start;i<end;i++)peak=Math.max(peak,Math.abs(audio[i]))
  if(peak<.03||end-start<3000||end-start>36000)throw Error('Check audio '+voice+' '+peak+' '+(end-start))
  const b=Buffer.alloc(44+2*(end-start))
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16)
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40)
  for(let i=start;i<end;i++)b.writeInt16LE(Math.round(audio[i]/peak*19000*Math.min(1,(i-start)/120,(end-i)/240)),44+2*(i-start))
  writeFileSync('../public/ack-'+voice+'.wav',b)
  console.log(voice,peak,(end-start)/24000)
}
