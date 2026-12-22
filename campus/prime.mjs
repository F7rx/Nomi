// Cache only the fixed, approved guide text and escalation messages.
import {chunks,speak,clean,readClip,clipPaths} from './ai.mjs'
import {sentenceEnd,speechText} from '../public/live.js'
import {decide} from './desk.mjs'
import {mkdirSync,writeFileSync,renameSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
mkdirSync('.runtime/audio',{recursive:true})
const phrases=[]
for(const c of chunks){
 const r=await decide({topic:/^(study|revision)/.test(c.id)?'study':'print',text:'Policy question',hits:[{...c,score:1}],choice:{action:'policy',source:c.id},history:[]})
 phrases.push(r.answer)
}
for(const action of ['unknown','staff'])phrases.push((await decide({text:'Desk question',hits:[],choice:{action},history:[]})).answer)
const parts=new Set()
for(const phrase of phrases){
 if(phrase.length<=260)parts.add(phrase)
 let s=phrase
 // Cache approved speech only. A changed passage or speed bypasses these clips.
 for(let n=sentenceEnd(s);n;n=sentenceEnd(s)){
   parts.add(speechText(s.slice(0,n)))
   s=s.slice(n)
 }
 if(s.trim())parts.add(speechText(s))
}
for(const [i,phrase] of [...parts].entries()){
 const text=clean(phrase)
 if(readClip(text))continue
 const wav=await speak(text)
 const path=clipPaths(text)
 writeFileSync(path+'.tmp',wav)
 renameSync(path+'.tmp',path)
 console.log('Prepared approved phrase '+(i+1)+' of '+parts.size)
}
