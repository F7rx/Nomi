import test from 'node:test'
import assert from 'node:assert/strict'
import {context,splitNotes,selectNotes,streamAnswer,transcript} from '../public/session.js'

const exchange=i=>({question:'question '+i,answer:'answer '+i,state:'done',refs:[]})
test('follow-ups retain recent pairs without interrupted or partial replies',()=>{
  const turns=Array.from({length:10},(_,i)=>exchange(i))
  turns.push(...['limited','stopped','failed','working'].map(state=>({...exchange('x'),state})))
  const payload=context(turns,'next')
  assert.equal(payload.length,13)
  assert.equal(payload[0].content,'question 4')
  assert.deepEqual(payload.at(-1),{role:'user',content:'next'})
  assert.doesNotMatch(JSON.stringify(payload),/answer x/)
  assert.ok(payload.every((m,i)=>m.role===(i%2?'assistant':'user')))
})
test('the newest question survives large notes and large context',()=>{
  const large={...exchange(1),answer:'a'.repeat(4000)}
  const q='b'.repeat(3000)
  assert.deepEqual(context([large],q,true),[{role:'user',content:q}])
  assert.equal(context([large],q,false).length,3)
})
test('relevant multilingual snippets are bounded and traceable',()=>{
  const sections=splitNotes('Other. '.repeat(480)+' examen de fiscalité jeudi. درس المحاسبة')
  const refs=selectNotes(sections,'Quand est mon examen de fiscalité ?')
  assert.equal(refs.length,3)
  assert.match(refs[0].text,/jeudi/)
  assert.ok(refs.every(r=>r.text.length<=800))
  assert.match(selectNotes(sections,'المحاسبة')[0].text,/درس/)
  assert.throws(()=>splitNotes(' \n '))
  assert.throws(()=>splitNotes('abc\0abc'))
})
test('stream tolerates split UTF-8, skips reasoning and reports the response limit',async()=>{
  const s='{"message":{"thinking":"private","content":"café"}}\n{"done":true,"done_reason":"length","eval_count":10,"eval_duration":500000000}'
  const r=new Response(new ReadableStream({start(c){
    for(const byte of new TextEncoder().encode(s))c.enqueue(Uint8Array.of(byte))
    c.close()
  }}))
  let text=''
  const result=await streamAnswer(r,s=>text+=s)
  assert.equal(text,'café')
  assert.deepEqual(result,{limited:true,speed:20})
})
test('partial and empty responses never enter follow-up context',async()=>{
  for(const line of ['{"message":{"content":"partial"}}','{"done":true}','{"error":"failure"}','bad json']){
    await assert.rejects(streamAnswer(new Response(line),()=>{}))
  }
  await assert.rejects(streamAnswer(new Response('',{status:503}),()=>{}),/loading/)
})
test('export shows excerpt references and interruption labels without raw notes',()=>{
  const content=transcript([{...exchange(3),file:'Study.txt',refs:[{id:8,text:'omitted'}],state:'stopped'}])
  assert.match(content,/stopped/)
  assert.match(content,/section 8/)
  assert.doesNotMatch(content,/omitted/)
})
