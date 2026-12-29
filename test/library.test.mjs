import test from 'node:test'
import assert from 'node:assert/strict'
import {sentItems,findItems,without} from '../web/js/chat/sent.js'

const chat=(id,messages,updated=1)=>({id,title:'Chat '+id,messages,updated})
const ask=(content,extra={})=>({role:'user',content,...extra}),reply=content=>({role:'assistant',content})

test('the library lists every message the student sent, once',()=>{
  const spoken=ask('Hello',{at:30,via:'voice'})
  const file=ask('Explain\n\nPage one',{at:20,file:{name:'notes.pdf',offset:7}})
  const items=sentItems([
    chat('a',[spoken,reply('Hi'),file,reply('It says…')]),
    chat('b',[spoken,reply('Hi')]), // a branch of a
    chat('old',[ask('Before dates were kept',{hadImage:true}),reply('Ok')],10)
  ])
  assert.deepEqual(items.map(i=>[i.kind,i.at,i.places.length]),[['voice',30,2],['document',20,1],['photo',10,1]])
  assert.equal(items[1].text,'Explain')
  assert.deepEqual(items[1].file,{name:'notes.pdf',content:'Page one'})
  assert.equal(items[2].dated,false)
  assert.deepEqual(findItems(items,{kind:'voice'}).map(i=>i.text),['Hello'])
  assert.deepEqual(findItems(items,{query:'PAGE notes'}).map(i=>i.kind),['document'])
})
test('deleting an entry removes the question with its answer',()=>{
  const c=chat('a',[ask('1'),reply('one'),ask('2'),reply('two')])
  assert.deepEqual(without(c,0).messages.map(m=>m.content),['2','two'])
  assert.equal(c.messages.length,4)
})
