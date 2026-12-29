import {spawn} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs'
import {resolve as joinPath} from 'node:path'
import {fileURLToPath} from 'node:url'
const cwd=fileURLToPath(new URL('.',import.meta.url))
const resolve=path=>joinPath(cwd,path)
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
const cli=resolve('engine/node_modules/n8n/bin/n8n')
import {childEnvironment} from '../models/chat.mjs'
import {ports,gatewayInWorkflow} from '../ports.mjs'
// Everything n8n writes stays in data/n8n, out of the source folders.
const home=fileURLToPath(new URL('../../data/n8n/',import.meta.url))
const runtime=file=>joinPath(home,file)
export const flowId='NomiDesk01'
const env={
 ...childEnvironment(process.env),
 N8N_PYTHON_ENABLED:'false',
 NODE_OPTIONS:(process.env.NODE_OPTIONS||'')+' --require "'+resolve('local-only.cjs').replaceAll('\\','/')+'"',
 N8N_DYNAMIC_BANNERS_ENABLED:'false',
 N8N_HIRING_BANNER_ENABLED:'false',
 N8N_AI_GATEWAY_ENABLED:'false',
 N8N_VERSION_NOTIFICATIONS_WHATS_NEW_ENABLED:'false',
 N8N_VERIFIED_PACKAGES_ENABLED:'false',
 N8N_USER_FOLDER:home,
 N8N_LISTEN_ADDRESS:'127.0.0.1',
 N8N_HOST:'127.0.0.1',
 N8N_PORT:String(ports.n8n),
 N8N_RUNNERS_BROKER_PORT:String(ports.broker),
 N8N_PROTOCOL:'http',
 N8N_DIAGNOSTICS_ENABLED:'false',
 N8N_VERSION_NOTIFICATIONS_ENABLED:'false',
 N8N_TEMPLATES_ENABLED:'false',
 N8N_PERSONALIZATION_ENABLED:'false',
 N8N_COMMUNITY_PACKAGES_ENABLED:'false',
 N8N_LICENSE_AUTO_RENEW_ENABLED:'false',
 // Keep a short local history so each run can be opened on the n8n canvas.
 EXECUTIONS_DATA_SAVE_ON_SUCCESS:process.env.NOMI_N8N_HISTORY==='0'?'none':'all',
 EXECUTIONS_DATA_SAVE_ON_ERROR:process.env.NOMI_N8N_HISTORY==='0'?'none':'all',
 EXECUTIONS_DATA_PRUNE:'true',
 EXECUTIONS_DATA_MAX_AGE:'24',
 EXECUTIONS_DATA_PRUNE_MAX_COUNT:'50',
 NOMI_ALLOWED_PORTS:[ports.gateway,ports.n8n,ports.broker].join(),
 N8N_LOG_LEVEL:'info',
 N8N_UNVERIFIED_PACKAGES_ENABLED:'false',
 N8N_RUNNERS_TASK_TIMEOUT:'60'}
function run(...args){
 return spawn(process.execPath,[cli,...args],{cwd,env,windowsHide:true,stdio:['ignore','inherit','inherit']})
}
async function command(...args){
 const [code]=await once(run(...args),'exit')
 if(code!==0)throw Error('n8n command failed: '+args[0])
}
export async function install(){
 mkdirSync(home,{recursive:true})
 const flowFile=readFileSync(resolve('workflow.json'),'utf8').replaceAll('127.0.0.1:'+gatewayInWorkflow,'127.0.0.1:'+ports.gateway)
 const fingerprint=createHash('sha256').update(flowFile).digest('hex')
 if(existsSync(runtime('installed'))&&readFileSync(runtime('installed'),'utf8')===fingerprint&&existsSync(runtime('.n8n/database.sqlite')))return
 console.log('Importing and publishing the desk workflow in local n8n.')
 // Points n8n's Ollama node at the loopback gateway. It holds no secret.
 writeFileSync(runtime('credentials.json'),JSON.stringify([{id:'NomiLocalModel01',name:'Nomi model gateway',type:'ollamaApi',data:{baseUrl:'http://127.0.0.1:'+ports.gateway+'/llm'}}]))
 writeFileSync(runtime('workflow.json'),flowFile)
 await command('import:credentials','--input='+runtime('credentials.json'))
 await command('import:workflow','--input='+runtime('workflow.json'))
 await command('publish:workflow','--id='+flowId)
 await command('export:workflow','--id='+flowId,'--output='+runtime('export.json'))
 const [flow]=JSON.parse(readFileSync(runtime('export.json')))
 const expected=JSON.parse(flowFile).nodes.length
 if(!flow?.active||flow.nodes.length!==expected)throw Error('Check workflow publication.')
 writeFileSync(runtime('installed'),fingerprint)
}
const alive=(ms=900)=>fetch('http://127.0.0.1:'+ports.n8n+'/healthz',{signal:AbortSignal.timeout(ms)}).then(r=>r.ok).catch(()=>false)
/** Wait for an answer from n8n. If n8n itself freezes, end it, so the desk can restart it and ask again. */
export async function watched(answer,child,{healthy=()=>alive(3000),every=4000,misses=4}={}){
 let missed=0,checking=false
 const timer=setInterval(async()=>{
  if(checking)return
  checking=true
  missed=await healthy()?0:missed+1
  checking=false
  if(missed===misses){console.error('n8n stopped answering. Restarting it.');child?.kill()}
 },every)
 try{return await answer}finally{clearInterval(timer)}
}
export async function startFlow(children){
 // After a restart, the earlier n8n needs a few seconds to leave the port.
 for(let i=0;await alive();i++){
  if(i===16)throw Error('n8n port '+ports.n8n+' is in use. Close the earlier Nomi session.')
  await sleep(500)
 }
 await install()
 // n8n waits ten seconds when its last run ended without a goodbye. This one is private and may start at once.
 rmSync(runtime('.n8n/crash.journal'),{force:true})
 const n8n=spawn(process.execPath,['--require',resolve('stop.cjs'),cli,'start'],{cwd,env,windowsHide:true,stdio:['ignore','pipe','pipe','ipc']})
 let output=''
 for(const stream of [n8n.stdout,n8n.stderr])stream.on('data',b=>{output=(output+b).slice(-7000)})
 console.log('Starting n8n on localhost. Editor: http://127.0.0.1:'+ports.n8n+'/workflow/'+flowId)
 children.push(n8n)
 n8n.once('exit',(code,signal)=>{
  if(!n8n.expected)console.error('n8n stopped unexpectedly ('+(signal??code)+').\n'+output.slice(-1500))
 })
 // The first start on a computer reads thousands of new files. A slow laptop needs minutes for that.
 for(const until=Date.now()+270000;Date.now()<until&&n8n.exitCode===null;await sleep(500)){
  if(output.includes('Editor is now accessible')&&await alive()){await sleep(800);return}
 }
 console.error(output.slice(-1200));throw Error('Dedicated n8n failed to start.')
}
if(import.meta.main)await install()
