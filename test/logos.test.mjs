import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {logo,maker,badge} from '../web/js/shared/logos.js'
import {chatModels} from '../src/models/catalog.mjs'

test('models, providers and chips find their maker, and unknown names stay plain',()=>{
  const cases={'qwen3.5:9b':'qwen','NVIDIA GeForce RTX 4070':'nvidia','AMD Ryzen 7 7800X3D':'amd','AMD Radeon RX 7800':'amd','Intel(R) Core(TM) i7':'intel',
    'Whisper Small Multilingual':'openai','llama3.2:3b':'meta',ollama:'ollama','deepseek-r1:8b-llama-distill':'deepseek','gemma3:4b':'gemma',gemini:'gemini',
    'Gemini cloud':'gemini','Groq cloud':'groq',openrouter:'openrouter','ministral-3:8b':'mistral','phi4-mini':'microsoft','dolphin3:8b':'','Recommended':''}
  for(const [name,id] of Object.entries(cases))assert.equal(maker(name),id,name)
  for(const m of chatModels)assert.ok(logo(maker(m.id)))
  assert.equal(logo(''),'')
})

test('the interface has no sparkles icon, and the NVIDIA badge is the plain logo',()=>{
  const dir=new URL('../web/js/',import.meta.url)
  for(const file of readdirSync(dir).filter(name=>/\.(js|css|html)$/.test(name)))assert.doesNotMatch(readFileSync(new URL(file,dir),'utf8'),/sparkle/i,file)
  assert.equal(badge('nvidia').match(/<svg/g).length,2)
  assert.doesNotMatch(badge('nvidia'),/gradient|filter/i)
  assert.equal(badge('amd'),logo('amd'))
})
test('logos contain drawing markup only and never share gradient ids',()=>{
  for(const id of ['qwen','nvidia','amd','intel','gemini','openai','groq','openrouter','ollama','meta','gemma','mistral','deepseek','microsoft','ibm','huggingface']){
    const svg=logo(id)
    assert.match(svg,/^<svg class="logo"/)
    assert.doesNotMatch(svg,/<(?:script|image|foreignObject|style)|\son\w+=|https?:/i,id)
    const ids=s=>[...s.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
    for(const ref of svg.matchAll(/url\(#([^)]+)\)/g))assert.ok(ids(svg).includes(ref[1]),id)
    const again=ids(logo(id))
    assert.ok(!ids(svg).some(i=>again.includes(i)))
  }
})
