import test from 'node:test'
import assert from 'node:assert/strict'
import {speechInput,speechPcm,transcribe} from '../web/js/voice/transcribe.js'

const packs=['base.en','base','small','turbo']
const arabic={model:'turbo',language:'arabic'}

test('automatic detection avoids English-only packs when multilingual models exist',()=>{
  assert.deepEqual(speechInput(packs,'base.en',''),{model:'small',language:''})
  assert.deepEqual(speechInput(packs,'recommended','en-US'),{model:'small',language:'english'})
  assert.deepEqual(speechInput(['small'],'recommended','en-US'),{model:'small',language:'english'})
  assert.deepEqual(speechInput(packs,'recommended','fr-FR'),{model:'small',language:'french'})
})

test('Arabic and Darija prefer Turbo, honor manual multilingual selections and fall back safely',()=>{
  for(const locale of ['ar','ar-MA']){
    assert.deepEqual(speechInput(packs,'recommended',locale),arabic)
    assert.deepEqual(speechInput(packs,'base.en',locale),arabic)
    assert.deepEqual(speechInput(packs,'small',locale),{...arabic,model:'small'})
    assert.equal(speechInput(['base.en','base'],'recommended',locale).model,'base')
    assert.equal(speechInput(['base.en'],'recommended',locale).model,undefined)
  }
})

test('Arabic microphone clips keep quiet edges and send both recognition preferences',async()=>{
  const pcm=new Float32Array(32000)
  pcm.fill(.3,12800,19200)
  pcm[7200]=.001
  pcm[25400]=.001
  const normal=speechPcm(pcm)
  const padded=speechPcm(pcm,true)
  assert.equal(padded.length,normal.length+5600)
  assert.ok(padded[800]>0&&padded[19000]>0)
  assert.throws(()=>speechPcm(new Float32Array(16000),true),/No clear speech/)
  let sent
  const request=async(url,options)=>{
    sent={url,...options}
    return Response.json({text:'شنو هي عاصمة المغرب؟',ms:840})
  }
  await transcribe(pcm,'turbo',new AbortController().signal,request,'arabic')
  assert.equal(sent.url,'/transcribe')
  assert.equal(sent.headers['X-Nomi-Speech'],'turbo')
  assert.equal(sent.headers['X-Nomi-Language'],'arabic')
  assert.deepEqual(sent.body,padded)
})
