import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {quote,quotePrint,lookupOrder,deskStatus,planStudy,ticketDesk} from '../tools.mjs'

test('quotes apply the discount at fifty sides and reject invalid quantities',()=>{
  assert.equal(quote(49,'mono').totalMAD,24.5)
  assert.equal(quote(50,'mono').totalMAD,22.5)
  assert.equal(quotePrint({sides:60,ink:'colour'}).output.totalMAD,108)
  for(const sides of [0,-1,1.5,1001,Infinity,'forty',null])assert.equal(quotePrint({sides,ink:'mono'}).ok,false,String(sides))
})
test('ink names from a model are normalised, and missing values become a question',()=>{
  for(const ink of ['mono','black and white','B&W','grayscale'])assert.equal(quotePrint({sides:'40',ink}).input.ink,'mono',ink)
  for(const ink of ['color','Colour'])assert.equal(quotePrint({sides:40,ink}).input.ink,'colour',ink)
  assert.match(quotePrint({sides:40}).say,/colour or black and white\?/)
  assert.match(quotePrint({}).say,/How many/)
  assert.match(quotePrint({sides:40,ink:'mono'}).say,/20 dirhams/)
})
test('only a ready order carries a pickup reference',()=>{
  assert.match(lookupOrder({order:'1042'}).output.pickupReference,/Order 1042 \| Counter 2/)
  assert.equal(lookupOrder({order:'one oh four three'}).output.state,'printing')
  assert.equal(lookupOrder({order:1043}).output.pickupReference,undefined)
  assert.equal(lookupOrder({order:'9999'}).output.state,'unknown')
  for(const order of ['','104','10421',undefined])assert.equal(lookupOrder({order}).ok,false)
})
test('opening status follows Casablanca time and the published hours',()=>{
  const at=iso=>deskStatus({},new Date(iso))
  const noon=at('2026-12-28T12:00:00Z')
  assert.equal(noon.output.open,true)
  assert.match(at('2026-12-26T12:00:00Z').say,/closed.*on Monday/)
  assert.match(at('2026-12-28T20:00:00Z').say,/closed.*tomorrow/)
  assert.equal(at('2026-12-28T03:00:00Z').output.open,false)
})
test('study plans always add up',()=>{
  for(let minutes=10;minutes<=180;minutes++){
    const {recall,practice,check}=planStudy({subject:'SQL',minutes}).output
    assert.equal(recall+practice+check,minutes)
  }
  for(const minutes of [9,181,'soon'])assert.equal(planStudy({minutes}).ok,false)
})
test('tickets persist, stay unique per request and can be resolved',()=>{
  const dir=mkdtempSync(join(tmpdir(),'nomi-tickets-')),path=join(dir,'tickets.json')
  try{
    const desk=ticketDesk(path)
    const a=desk.open({category:'damaged_print',summary:'Streaks on page 3',order:'1042',session:'s1'})
    assert.equal(a.output.id,'T-101')
    assert.equal(a.output.session,undefined)
    assert.equal(desk.open({category:'damaged_print',summary:'Streaks again',session:'s1'}).output.duplicate,true)
    assert.equal(desk.open({category:'refund_review',summary:'Refund please',session:'s1'}).output.priority,'high')
    assert.equal(desk.open({category:'made up',summary:''}).ok,false)
    assert.equal(ticketDesk(path).list().length,2)
    assert.equal(desk.resolve('T-101'),true)
    assert.equal(desk.resolve('T-999'),false)
    assert.equal(ticketDesk(path).list().at(-1).status,'resolved')
  }finally{rmSync(dir,{recursive:true})}
})
test('the study planner stays out of print questions',()=>{
  assert.equal(planStudy({subject:'print job',minutes:80,topic:'print'}).ok,false)
  assert.equal(planStudy({subject:'SQL',minutes:80,topic:'study'}).ok,true)
})
