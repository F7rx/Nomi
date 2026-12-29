import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const dir=mkdtempSync(join(tmpdir(),'nomi-desks-'))
process.env.NOMI_DESKS=dir
delete process.env.NOMI_DESK
const {checkDesk,passages,loadDesk,listDesks,saveDesk,removeDesk,activeDesk,chooseDesk,deskFile}=await import('../src/desk/desk.mjs')
const {parseCsv,writeCsv}=await import('../src/desk/csv.mjs')
test.after(()=>rmSync(dir,{recursive:true,force:true}))

test('the desks that come with Nomi are complete',()=>{
  assert.deepEqual(listDesks().filter(d=>d.original&&!d.error).map(d=>d.id).sort(),['cafe','print'])
  for(const id of ['cafe','print']){
    const desk=loadDesk(id)
    assert.ok(desk.passages.length&&desk.prices.length&&desk.lookup.length&&desk.questions.length===3,id)
    for(const s of desk.samples)assert.ok(deskFile(id,s.file),id+'/'+s.file)
    if(desk.photo.sample)assert.ok(deskFile(id,desk.photo.sample))
  }
})
test('a desk can be edited, chosen and put back',()=>{
  assert.equal(activeDesk().id,'cafe')
  const {id,...desk}=loadDesk('cafe')
  const saved=saveDesk('cafe',{...desk,name:'My café',prices:[{item:'Tea, green',price:'9.5',also:'green tea'}]})
  assert.equal(saved.own,true)
  assert.deepEqual([saved.name,saved.prices[0].item,saved.prices[0].price],['My café','Tea, green',9.5])
  assert.ok(deskFile('cafe',desk.samples[0].file),'recordings move with an edited desk')
  chooseDesk('print')
  assert.equal(activeDesk().id,'print')
  removeDesk('cafe')
  assert.equal(loadDesk('cafe').name,'Corner Café')
  assert.ok(existsSync(join(dir,'cafe.previous')),'the edited version is kept once')
  assert.throws(()=>removeDesk('cafe'),/own desks/)
})
test('a new desk needs only a name',()=>{
  const desk=saveDesk('my-shop',{name:'My shop'})
  assert.equal(desk.currency.code,'USD')
  assert.equal(desk.passages.length,0)
  assert.ok(listDesks().some(d=>d.id==='my-shop'&&d.own&&!d.original))
  assert.equal(JSON.parse(readFileSync(join(dir,'my-shop','desk.json'),'utf8')).name,'My shop')
})
test('mistakes are explained in words',()=>{
  const bad=(input,why)=>assert.throws(()=>checkDesk({name:'Shop',...input}),e=>e.code==='DESK'&&why.test(e.message))
  bad({name:' '},/name/)
  bad({hours:{Monday:['18:00','09:00']}},/Monday.*later/)
  bad({hours:{Monday:['9','17']}},/like 09:00/)
  bad({timezone:'Mars/Base'},/time zone/)
  bad({prices:[{item:'Tea',price:'cheap'}]},/number such as/)
  bad({prices:[{item:'Tea',price:1},{item:'tea',price:2}]},/same item/)
  bad({lookup:[{reference:'1'}]},/status/)
  bad({lookup:[{reference:'1',status:'a'},{reference:'1',status:'b'}]},/same reference/)
  bad({guides:[{name:'a',text:'x'},{name:'A.md',text:'y'}]},/same name/)
})
test('a path cannot leave the desk folders',()=>{
  for(const id of ['../src','a/b','','CAFE',null])assert.throws(()=>saveDesk(id,{name:'x'}),/letters, numbers/)
  for(const file of ['../desk.json','desk.json','..\\x.wav',undefined])assert.equal(deskFile('cafe',file),null)
})
test('guides become short passages, with or without headings',()=>{
  const [a,b]=passages([{name:'house-rules',text:'# House rules\n\n## Smoking\nNot inside.\n\n## Noise\n- Quiet after ten.'}])
  assert.deepEqual([a.id,a.title,a.heading,a.text],['houserules1','House rules','Smoking','Not inside.'])
  assert.equal(b.text,'Quiet after ten.')
  const long=passages([{name:'notes',text:'A full sentence about something. '.repeat(60)}])
  assert.ok(long.length>2&&long.every(p=>p.text.length<=600&&p.title==='Notes'))
})
test('tables survive commas, quotes and line breaks',()=>{
  const rows=[{item:'Tea, "green"',price:'2'},{item:'Two\nlines',price:'3'}]
  assert.deepEqual(parseCsv(writeCsv(['item','price'],rows)).map(r=>({...r})),rows)
})
