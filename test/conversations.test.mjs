import test from 'node:test'
import assert from 'node:assert/strict'
import {chatDrafts,searchChats} from '../web/js/chat/history.js'
import {voiceCommand} from '../web/js/voice/language.js'

test('a draft stays with its chat, including the pending document, and is consumed on open',()=>{
  const bank=chatDrafts()
  const first={id:'a',messages:[{role:'user',content:'Hello'}]}
  const copy={...first}
  const draft={text:'Draft',attachment:'Notes',attachmentName:'lesson.txt'}
  bank.keep(first,draft)
  assert.equal(bank.has(first.id),true)
  assert.equal(bank.take({...copy,id:'b'}),undefined)
  assert.deepEqual(bank.take(copy),draft)
  assert.equal(bank.has(first.id),false)
  bank.keep(first,draft)
  bank.remove(first.id)
  assert.equal(bank.take(first),undefined)
})
test('temporary and presentation drafts cannot replace or restore regular drafts',()=>{
  const bank=chatDrafts()
  const normal={id:'a',messages:[]}
  const sensitive={...normal,temporary:true}
  bank.keep(normal,{text:'Public draft'})
  bank.keep(sensitive,{text:'Private draft'})
  assert.equal(bank.take(sensitive),undefined)
  assert.equal(bank.take({...normal,id:'different'}).text,'Public draft')
  bank.keep(sensitive,{text:'Private draft'})
  assert.equal(bank.take(normal),undefined)
})
test('branch and blank drafts are separate, even for a first prompt edit',()=>{
  const bank=chatDrafts()
  const blank={id:'a',messages:[]},branch={id:'b',title:'Branch',messages:[]}
  bank.keep(blank,{text:'New conversation'})
  bank.keep(branch,{image:'picture'})
  assert.equal(bank.take(blank).text,'New conversation')
  bank.keep(branch,{text:''})
  assert.equal(bank.has('b'),false)
})
test('history search shows a short excerpt from the most recent match and keeps title matches',()=>{
  const a={title:'Biology',messages:[{content:'Glucose'},{content:'Long answer '.repeat(240)+'glucose and oxygen'}]}
  const b={title:'Glucose',messages:[]}
  const chats=[a,b]
  const [match,title]=searchChats(chats,'  GLUCOSE ')
  assert.equal(match.index,1)
  assert.ok(match.snippet.length<125)
  assert.match(match.snippet,/glucose and oxygen/)
  assert.deepEqual(title,{chat:b})
  assert.deepEqual(searchChats(chats,' '),[{chat:a},{chat:b}])
  assert.deepEqual(searchChats(chats,'missing'),[])
})
test('French hands-free commands accept straight and curved apostrophes',()=>{
  for(const mark of ["'",'’']){
    assert.equal(voiceCommand('C'+mark+'est tout.'),'standby')
    assert.equal(voiceCommand('Arrête de m'+mark+'écouter'),'off')
  }
})
