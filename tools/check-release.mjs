// Inspect the Git index, including staged contents, before producing a source archive.
// This catches common packaging mistakes. Review history separately before publishing.
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:8*1024*1024})
const files=git('ls-files','-z').split('\0').filter(Boolean)
const banned=/(^|\/)(?:\.env(?:\..+)?|[^/]+\.env|node_modules|\.runtime|weights|models|\.venv|__pycache__|[^/]+\.(?:sqlite.*|gguf|onnx|pfx|key|log|lnk|exe|zip))(?:$|\/)|^data\/|^evaluation\.json$/i
const secret=/(?:AIza[\w-]{35}|gh[pousr]_[a-zA-Z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:GEMINI_API_KEY|NOMI_BRIDGE_KEY|NOMI_TELEGRAM_TOKEN)\s*=\s*["']?[a-zA-Z0-9_-]{22,})/
for(const file of files){
  if(file!=='.env.example')assert.ok(!banned.test(file),'Private or runtime file in index: '+file)
  if(/\.(png|jpg|ico|wav)$/i.test(file))continue
  const text=git('show',':'+file)
  assert.ok(!secret.test(text),'Potential secret in '+file)
}
for(const file of ['README.md','.env.example','requirements.txt','package.json','campus/workflow.json','samples/pickup.wav','docs/test-plan.md','docs/defense.md','docs/wake.md']){
  assert.ok(files.includes(file),'Missing '+file)
}
assert.ok(files.filter(f=>/^campus\/data\/.+\.md$/.test(f)).length>=3)
const workflow=JSON.parse(git('show',':campus/workflow.json'))
assert.equal(workflow.nodes.length,5)
assert.ok(!workflow.nodes.some(n=>n.credentials))
assert.equal(workflow.nodes[0].parameters.path,'nomi-campus')
assert.ok(workflow.nodes.slice(1).every(n=>n.parameters.url.startsWith('http://127.0.0.1:13221/stage/')))
console.log('Checked '+files.length+' staged files, knowledge guides, and credential-free campus workflow.')
