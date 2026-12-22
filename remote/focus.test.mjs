import test from 'node:test'
import assert from 'node:assert/strict'
import {focusTimer} from '../public/study.js'

// A fresh fixture with the same store represents reloading the page or opening another tab.
function fixture(store={},start=1000000){
  let t=start
  const dialog={},clock={dataset:{}},nodes=[],notices=[]
  function el(tag,textContent){
    const node={tag,textContent,isConnected:true,focus(){}}
    nodes.push(node)
    return node
  }
  const modal=()=>{dialog.open=true;nodes.length=0}
  const button=(_,text,click)=>Object.assign(el('button',text),{click})
  const timer=focusTimer({clock,dialog,el,button,modal,render(){},notice:text=>notices.push(text),store,now:()=>t})
  const find=tag=>nodes.find(x=>x.tag===tag)
  const click=text=>nodes.find(x=>x.tag==='button'&&x.textContent===text).click()
  const advance=ms=>{t+=ms;timer.tick()}
  return {...timer,dialog,clock,find,click,advance,notices}
}

test('focus can pause across a reload, resume and finish once without reopening the dialog',()=>{
  const store={}
  const first=fixture(store)
  first.focus()
  first.click('Focus · 25 minutes')
  assert.equal(first.clock.textContent,'25:00')
  first.advance(61000)
  assert.equal(first.find('strong').textContent,'23:59')
  assert.equal(first.find('progress').value,61000)
  first.click('Pause')
  const next=fixture(store,9000000)
  assert.equal(next.clock.dataset.paused,'true')
  next.clock.onclick()
  assert.equal(next.find('strong').textContent,'23:59')
  next.click('Resume')
  next.dialog.open=false
  next.advance(1438999)
  assert.equal(next.clock.textContent,'00:01')
  next.advance(1)
  next.advance(1000)
  assert.equal(next.dialog.open,false)
  assert.equal(next.clock.hidden,true)
  assert.deepEqual(next.notices,['Focus finished.'])
  assert.equal(store.nomiTimer,undefined)
})

test('a stale timer dialog cannot overwrite another tab’s session',()=>{
  const store={}
  const a=fixture(store),b=fixture(store)
  a.focus()
  b.focus()
  a.click('Short break · 5 minutes')
  b.click('Long break · 15 minutes')
  assert.equal(b.clock.textContent,'05:00')
  b.click('Stop')
  b.click('Long break · 15 minutes')
  a.tick()
  assert.equal(a.clock.textContent,'15:00')
  assert.deepEqual(a.notices,[])
})

test('legacy deadlines survive and custom durations use the input constraints',()=>{
  const timer=fixture({focusEnd:'1060000'})
  assert.equal(timer.clock.textContent,'01:00')
  timer.focus()
  timer.click('Stop')
  const input=timer.find('input')
  assert.deepEqual([input.min,input.max,input.step,input.required],[1,180,1,true])
  input.reportValidity=()=>false
  timer.click('Start')
  assert.equal(timer.clock.hidden,true)
  input.reportValidity=()=>true
  input.valueAsNumber=180
  timer.click('Start')
  assert.equal(timer.clock.textContent,'180:00')
  timer.advance(180*60000)
  assert.deepEqual(timer.notices,['Focus finished.'])
})
