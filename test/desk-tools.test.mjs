import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {quote,lookup,deskStatus,ticketDesk,money} from '../src/desk/tools.mjs'
import {loadDesk} from '../src/desk/desk.mjs'

const cafe=loadDesk('cafe'),print=loadDesk('print')
const price=(order,desk=cafe)=>quote({order},desk)

test('code reads an order and adds it up',()=>{
  for(const [order,total] of [['2 large latte; 1 croissant',62],['two large lattes and a croissant',62],['a double espresso',16],['3 croissants',30],['6 croissants',54],['one mint tea, one cheese sandwich',46]]){
    const r=price(order)
    assert.equal(r.output?.total,total,order+' → '+r.say)
  }
  assert.match(price('6 croissants').say,/54 dirhams\. That includes 10 percent off/)
})
test('the print desk discount starts at fifty sides',()=>{
  assert.equal(price('49 black and white pages',print).output.total,24.5)
  assert.equal(price('50 mono sides',print).output.total,22.5)
  assert.equal(price('60 colour copies',print).output.total,108)
  assert.equal(price('77 sides, black and white',print).output.total,34.65)
  for(const ink of ['mono','black and white','B&W','grayscale'])assert.equal(price('40 pages '+ink,print).output.lines[0].option,'black and white',ink)
})
test('a missing or unknown detail becomes a question',()=>{
  assert.match(price('a latte').say,/small or large\?/)
  assert.match(price('a sandwich').say,/cheese sandwich or chicken sandwich\?/)
  assert.match(price('a pizza').say,/don’t have “pizza”/)
  assert.match(price('').say,/price of\?/)
  assert.match(price('40 pages',print).say,/black and white or colour\?/)
  for(const n of ['0','1001','1.5'])assert.equal(price(n+' croissants').ok,false,n)
})
test('money is spoken with its small coins',()=>{
  const mad=cafe.currency
  assert.equal(money(1,mad),'1 dirham')
  assert.equal(money(27.9,mad),'27 dirhams and 90 centimes')
  assert.equal(money(.5,mad),'50 centimes')
})
test('a reference is read from digits or words, and only a ready order has a pickup code',()=>{
  const at=reference=>lookup({reference},print)
  assert.match(at('1042').output.pickup,/Order 1042/)
  assert.equal(at('one oh four three').output.status,'printing')
  assert.equal(at('1043').output.pickup,undefined)
  assert.equal(at('9999').output.status,'unknown')
  for(const wrong of ['','104','10421',undefined])assert.match(at(wrong).say,/four-digit order number/)
  assert.match(lookup({reference:'2041'},cafe).say,/pickup shelf/)
})
test('opening status follows the hours and time zone of the desk',()=>{
  const at=iso=>deskStatus({},print,new Date(iso))
  assert.equal(at('2026-12-28T12:00:00Z').output.open,true)
  assert.match(at('2026-12-26T12:00:00Z').say,/closed.*on Monday/)
  assert.match(at('2026-12-28T20:00:00Z').say,/closed.*tomorrow/)
  assert.equal(at('2026-12-28T03:00:00Z').output.open,false)
  assert.equal(deskStatus({},{...print,hours:{}}).ok,false)
  // One open day a week, asked after closing: the next opening is a week away.
  assert.match(deskStatus({},{...print,hours:{Monday:['09:00','10:00']}},new Date('2026-12-28T20:00:00Z')).say,/on Monday/)
})
test('tickets persist, stay unique per request and can be resolved',()=>{
  const dir=mkdtempSync(join(tmpdir(),'nomi-tickets-')),path=join(dir,'tickets.json')
  try{
    const queue=ticketDesk(path),open=t=>queue.open(t,cafe)
    const a=open({category:'problem',summary:'Spilled coffee',reference:'2041',session:'s1'})
    assert.equal(a.output.id,'T-101')
    assert.equal(a.output.session,undefined)
    assert.match(a.say,/the counter/)
    assert.equal(open({category:'problem',summary:'Spilled again',session:'s1'}).output.duplicate,true)
    assert.equal(open({category:'refund_review',summary:'Refund please',session:'s1'}).output.priority,'high')
    assert.equal(open({category:'made up',summary:''}).ok,false)
    assert.equal(ticketDesk(path).list().length,2)
    assert.equal(queue.resolve('T-101'),true)
    assert.equal(queue.resolve('T-999'),false)
    assert.equal(ticketDesk(path).list().at(-1).status,'resolved')
  }finally{rmSync(dir,{recursive:true})}
})
test('a desk with one item does not turn something else into that item',()=>{
  const print=loadDesk('print'),price=order=>quote({order},print)
  assert.match(price('2 large lattes; 1 chocolate cake').say,/don’t have “large lattes” on the price list/)
  assert.equal(price('ten in colour').output.total,20)
  assert.equal(price('25 colour pages; 25 colour pages').output.total,50)
  assert.match(price('fifty').say,/black and white or colour\?/)
})
test('a ticket needs a request or a yes',()=>{
  const queue=ticketDesk(),open=question=>queue.open({category:'problem',summary:'Coffee was spilled'},{},question)
  assert.equal(open('My coffee was spilled. What can I do?').ok,false)
  assert.equal(queue.list().length,0)
  for(const yes of ['Yes please.','Go ahead and tell the staff.','Can someone look into it?'])assert.equal(open(yes).ok,true,yes)
  assert.equal(queue.list().length,1)
})
