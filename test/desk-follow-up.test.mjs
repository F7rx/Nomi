import test from 'node:test'
import assert from 'node:assert/strict'
import {followUp,writtenReferences} from '../src/desk/follow-up.mjs'
import {loadDesk} from '../src/desk/desk.mjs'
import {context} from '../web/js/chat/context.js'

const cafe=loadDesk('cafe'),ask=content=>({role:'user',content})
const answer=(kind,tool,desk='cafe')=>({role:'assistant',content:'Done',service:{desk,kind,tool}})
const quoted=answer('quote',{name:'quote',input:{order:'2 large lattes'}}),asked=[ask('Two large lattes please'),quoted]
const read=messages=>followUp(messages,cafe)

test('a short change keeps the last price request',()=>{
  for(const text of ['Make that three.','And a croissant?','Small, please','Can you make it four?'])assert.equal(read([...asked,ask(text)]).quote,'2 large lattes',text)
  for(const text of ['And order 2042?','What about 2042?','Do you deliver?','Where can I sit with my laptop?'])assert.equal(read([...asked,ask(text)]).quote,undefined,text)
  assert.equal(read([ask('Make that three.')]).quote,undefined)
})
test('a short reply completes the question that Nomi asked',()=>{
  const open=[ask('How much is a latte?'),answer('clarify')]
  assert.equal(read([...open,ask('Large please.')]).completes,'How much is a latte?')
  assert.equal(read([...open,ask('What do I need to collect my order?')]).completes,undefined)
})
test('memory holds four turns and leaves out failed, unrelated and handed-over ones',()=>{
  assert.equal(read([...Array(6).fill(asked).flat(),ask('Next')]).history.length,4)
  for(const end of [{...quoted,incomplete:true},{role:'assistant',content:'Hello'},answer('quote',quoted.service.tool,'print')])
    assert.deepEqual(read([...asked,ask('Other'),end,ask('Next')]).history,[])
  const after=read([...asked,ask('Approve my refund'),answer('handoff'),ask('Make that three.')])
  assert.deepEqual(after.history.map(h=>h.question),['Two large lattes please'])
  assert.equal(read([...asked,ask('I am allergic to nuts'),answer('policy'),ask('Next')]).history.length,1)
})
test('very long input becomes a question',()=>{
  assert.equal(read([ask('x'.repeat(401))]).clarify,true)
})
test('the page sends only what the desk needs to follow a chat',()=>{
  const [,turn]=context([...asked,ask('Make that three.')])
  assert.deepEqual(turn.service,{desk:'cafe',kind:'quote',tool:{name:'quote',input:{order:'2 large lattes'}}})
})
test('a spoken order number is written in digits when that order exists',()=>{
  const lookup=[{reference:'1042'},{reference:'1043'}]
  assert.equal(writtenReferences('Is ten forty two ready yet?',lookup),'Is 1042 ready yet?')
  assert.equal(writtenReferences('And ten forty-three?',lookup),'And 1043?')
  assert.equal(writtenReferences('one oh four two please',lookup),'1042 please')
  for(const same of ['Twenty five pages','Is ten ninety nine ready?','ten pages'])assert.equal(writtenReferences(same,lookup),same)
})
test('“What about 10 pages?” after a price replaces the amount',()=>{
  const print=loadDesk('print')
  const quoted={role:'assistant',content:'Sixty pages cost 27 dirhams.',service:{desk:'print',kind:'quote',tool:{name:'quote',input:{order:'60 black and white A4 pages'}}}}
  const next=text=>followUp([{role:'user',content:'60 black and white pages'},quoted,{role:'user',content:text}],print)
  assert.equal(next('What about 10 pages?').text,'Change it to 10 pages?')
  assert.equal(next('What about 10 pages?').quote,'60 black and white A4 pages')
  assert.equal(next('What about parking?').quote,undefined)
  assert.equal(next('What about parking?').text,'What about parking?')
})
test('a yes to a ticket is passed on as a clear request',()=>{
  const problem=reply=>[ask('My coffee was spilled.'),{...answer('policy'),content:reply}]
  const offered=problem('Bring it to the counter. Should I open a ticket?'),plain=problem('Bring it to the counter.')
  for(const text of ['Yes please.','Go ahead.','Yes, tell the staff.'])assert.equal(read([...offered,ask(text)]).agreed,true,text)
  assert.equal(read([...plain,ask('Please report it for me.')]).agreed,true)
  for(const messages of [[...plain,ask('Yes please.')],[...offered,ask('No, don’t open a ticket.')],[...offered,ask('When do you close?')],[ask('Tell the staff.')]])
    assert.equal(read(messages).agreed,undefined,messages.at(-1).content)
})
