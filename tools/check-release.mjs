// Inspect the Git index, including staged contents, before producing a source archive.
// This catches common packaging mistakes. Review history separately before publishing.
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:8*1024*1024})
const files=git('ls-files','-z').split('\0').filter(Boolean)
const banned=/(^|\/)(?:\.env(?:\..+)?|[^/]+\.env|node_modules|\.runtime|weights|\.venv|__pycache__|[^/]+\.(?:sqlite.*|gguf|onnx|pfx|key|log|lnk|exe|zip))(?:$|\/)|^(?:data|models)\/|^evaluation.*\.json$/i
const secret=/(?:AIza[\w-]{35}|sk-(?:proj-|or-v1-)?[\w-]{32,}|gsk_[\w]{40,}|gh[pousr]_[a-zA-Z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:(?:GEMINI|OPENAI|GROQ|OPENROUTER)_API_KEY|NOMI_BRIDGE_KEY|NOMI_TELEGRAM_TOKEN)\s*=\s*["']?[a-zA-Z0-9_-]{22,})/
for(const file of files){
  if(!/(^|\/)[^/]*\.env\.example$|^\.env\.example$/.test(file))assert.ok(!banned.test(file),'Private or runtime file in index: '+file)
  if(/\.(png|jpg|webp|ico|wav)$/i.test(file))continue
  const text=git('show',':'+file)
  assert.ok(!secret.test(text),'Potential secret in '+file)
}
for(const file of ['README.md','AGENTS.md','LICENSE','.env.example','package.json','src/workflow/workflow.json','web/index.html','docs/architecture.md','docs/evaluation.md','docs/wake.md','docs/journal/README.md','web/sounds/mhm-warm.wav']){
  assert.ok(files.includes(file),'Missing '+file)
}
// A desk without its table, prices or guides would open but answer nothing.
for(const desk of new Set(files.map(f=>/^desks\/([^/]+)\//.exec(f)?.[1]).filter(Boolean))){
  for(const file of ['desk.json','prices.csv','lookup.csv'])assert.ok(files.includes('desks/'+desk+'/'+file),'Missing '+file+' in '+desk)
  assert.ok(files.some(f=>f.startsWith('desks/'+desk+'/guides/')),'No guides in '+desk)
}
const workflow=JSON.parse(git('show',':src/workflow/workflow.json'))
assert.ok(workflow.nodes.some(n=>n.type.endsWith('.agent')))
// Credentials are referenced by name only. Every request stays on this machine.
assert.ok(workflow.nodes.every(n=>!n.credentials||Object.values(n.credentials).every(c=>Object.keys(c).sort().join()==='id,name')))
assert.equal(workflow.nodes[0].parameters.path,'nomi-desk')
assert.ok(workflow.nodes.every(n=>!n.parameters.url||n.parameters.url.startsWith('http://127.0.0.1:13221/')))
console.log('Checked '+files.length+' staged files, the desks and the n8n workflow. No secrets found.')
