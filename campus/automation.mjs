import {spawn} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve as joinPath} from 'node:path'
import {fileURLToPath} from 'node:url'
const cwd=fileURLToPath(new URL('.',import.meta.url))
const resolve=path=>joinPath(cwd,path)
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
const cli=resolve('workflow-engine/node_modules/n8n/bin/n8n')
import {childEnvironment} from '../providers.mjs'
const env={
 ...childEnvironment(process.env),
 N8N_PYTHON_ENABLED:'false',
 NODE_OPTIONS:(process.env.NODE_OPTIONS||'')+' --require "'+resolve('Local-Only.cjs').replaceAll('\\','/')+'"',
 N8N_DYNAMIC_BANNERS_ENABLED:'false',
 N8N_HIRING_BANNER_ENABLED:'false',
 N8N_AI_GATEWAY_ENABLED:'false',
 N8N_VERSION_NOTIFICATIONS_WHATS_NEW_ENABLED:'false',
 N8N_VERIFIED_PACKAGES_ENABLED:'false',
 N8N_USER_FOLDER:resolve('.runtime'),
 N8N_LISTEN_ADDRESS:'127.0.0.1',
 N8N_HOST:'127.0.0.1',
 N8N_PORT:'5689',
 N8N_RUNNERS_BROKER_PORT:'5690',
 N8N_PROTOCOL:'http',
 N8N_DIAGNOSTICS_ENABLED:'false',
 N8N_VERSION_NOTIFICATIONS_ENABLED:'false',
 N8N_TEMPLATES_ENABLED:'false',
 N8N_PERSONALIZATION_ENABLED:'false',
 N8N_COMMUNITY_PACKAGES_ENABLED:'false',
 N8N_LICENSE_AUTO_RENEW_ENABLED:'false',
 EXECUTIONS_DATA_SAVE_ON_SUCCESS:'none',
 EXECUTIONS_DATA_SAVE_ON_ERROR:'none',
 GENERIC_TIMEZONE:'Africa/Casablanca',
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
 mkdirSync(resolve('.runtime'),{recursive:true})
 const fingerprint=createHash('sha256').update(readFileSync(resolve('workflow.json'))).digest('hex')
 if(existsSync(resolve('.runtime/installed'))&&readFileSync(resolve('.runtime/installed'),'utf8')===fingerprint&&existsSync(resolve('.runtime/.n8n/database.sqlite')))return
 console.log('Importing and publishing Nomi student services in local n8n.')
 await command('import:workflow','--input=workflow.json')
 await command('publish:workflow','--id=NomiCampusDesk01')
 await command('export:workflow','--id=NomiCampusDesk01','--output=.runtime/export.json')
 const [flow]=JSON.parse(readFileSync(resolve('.runtime/export.json')))
 if(!flow?.active||flow.nodes.length!==5)throw Error('Check workflow publication.')
 writeFileSync(resolve('.runtime/installed'),fingerprint)
}
export async function startFlow(children){
 const alive=()=>fetch('http://127.0.0.1:5689/healthz',{signal:AbortSignal.timeout(900)}).then(r=>r.ok).catch(()=>false)
 if(await alive())throw Error('n8n port 5689 is in use. Close the earlier Nomi session.')
 await install()
 const n8n=spawn(process.execPath,['--require',resolve('Stop-Flow.cjs'),cli,'start'],{cwd,env,windowsHide:true,stdio:['ignore','pipe','pipe','ipc']})
 let output=''
 for(const stream of [n8n.stdout,n8n.stderr])stream.on('data',b=>{output=(output+b).slice(-7000)})
 console.log('Starting n8n on localhost. This workflow uses HTTP nodes only.')
 children.push(n8n)
 for(let i=0;i<180&&n8n.exitCode===null;i++){
   if(output.includes('Editor is now accessible')&&await alive()){await sleep(800);return}
   await sleep(500)
 }
 console.error(output.slice(-1200));throw Error('Dedicated n8n failed to start.')
}
if(import.meta.main)await install()



