import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {settings,childEnvironment,chooseLocal} from '../providers.mjs'
const prefs=settings()
export let model=prefs.preferred||'nomi-qwen3.5:9b'
export async function startModel(children){
 const useBridge=process.argv.includes('--laptop')
 const address=useBridge?'127.0.0.1:11435':'127.0.0.1:21439'
 const origin='http://'+address
 if(!useBridge){
   const env={...childEnvironment(process.env),OLLAMA_HOST:address,OLLAMA_NO_CLOUD:'1',OLLAMA_NOPRUNE:'1',OLLAMA_KEEP_ALIVE:'20m',OLLAMA_NUM_PARALLEL:'1'}
   if(process.argv.includes('--cpu')){env.CUDA_VISIBLE_DEVICES='-1';env.ROCR_VISIBLE_DEVICES='-1'}
   if(prefs.store)env.OLLAMA_MODELS=prefs.store
   if(!env.OLLAMA_MODELS&&existsSync('models/manifests'))env.OLLAMA_MODELS=resolve('models')
   const child=spawn('ollama',['serve'],{env,windowsHide:true,stdio:['ignore','pipe','pipe']})
   children.push(child)
   child.localOllama=origin
   let logs='',failed=false
   child.on('error',()=>{failed=true})
   for(const s of [child.stdout,child.stderr])s.on('data',b=>{logs=(logs+b).slice(-20000);if(process.env.DESK_DEBUG)for(const line of b.toString().split('\n'))if(!line.includes('env=')&&line.length<500)console.log(line)})
   for(let i=0;i<150&&!failed&&child.exitCode===null&&!logs.includes('Listening on '+address);i++)await sleep(200)
   if(!logs.includes('Listening on '+address)||!logs.includes('Ollama cloud disabled: true'))throw Error('Local Ollama did not start. Check your Ollama installation and port 21439.')
 }
 const list=await fetch(origin+'/api/tags').then(r=>r.json()).catch(()=>null)
 if(list?.models&&!useBridge)model=chooseLocal(list.models,prefs.preferred).name
 if(!list?.models.some(x=>x.name===model&&!x.remote_host&&!x.remote_model))throw Error(useBridge?'Start the paired Nomi laptop client first.':'Missing '+model+'. See README for model setup.')
 return origin
}

