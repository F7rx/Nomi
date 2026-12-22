import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// Mock only the elements accessed by the UI. This does not measure CSS or browser support.
class Element {
  constructor(){
    this.value='';this.dataset={};this.style={};this.textContent=''
    this.children=[];this.classList={toggle(){},remove(){}}
  }
  append(node){if(typeof node==='string')node=document.createTextNode(node);node.parent=this;this.children.push(node)}
  focus(){}
  replaceChildren(){this.children=[]}
  remove(){this.parent.children=this.parent.children.filter(c=>c!==this)}
  querySelectorAll(){return this.children.flatMap(c=>[...(c.dataset.retry?[c]:[]),...c.querySelectorAll()])}
}
test('chat page handles a draft during warm-up, follow-up context, retry, detachment and reset',async()=>{
  const html=readFileSync(new URL('../public/text.html',import.meta.url),'utf8')
  const elements=new Map(['form','textarea','#attached span'].map(k=>[k,new Element()]))
  for(const [,id] of html.matchAll(/ id="([^"]+)"/g))elements.set('#'+id,new Element())
  const select=s=>{assert.ok(elements.has(s),s);return elements.get(s)}
  const globals=['window','document','confirm','fetch']
  const original=globals.map(k=>globalThis[k])
  globalThis.document={querySelector:select,querySelectorAll:()=>[],createElement:()=>new Element(),
    createTextNode:s=>Object.assign(new Element(),{textContent:s}),addEventListener(){},body:new Element(),documentElement:{}}
  globalThis.window={addEventListener(){},scrollTo(){}}
  globalThis.confirm=()=>true
  const captured=[]
  let warming=true
  globalThis.fetch=async(url,options)=>{
    if(url==='/config')return Response.json({model:'test'})
    if(url==='/health')return Response.json(warming?{warming:true,elapsed:2500}:{models:['test']})
    assert.equal(url,'/generate')
    captured.push(JSON.parse(options.body))
    return Response.json({message:{content:'answer'},done:captured.length!==2})
  }
  try{
    await import('../public/chat.js')
    await new Promise(resolve=>setImmediate(resolve))
    const field=select('textarea')
    function draft(s){field.value=s;field.oninput()}
    const submit=()=>select('form').onsubmit({preventDefault(){}})
    draft('Question 1')
    assert.equal(select('#ask').disabled,true)
    warming=false
    await select('#check').onclick()
    assert.equal(field.value,'Question 1')
    assert.equal(select('#ask').disabled,false)
    await submit()
    const f=new File(['Class on Thursday.'],'class.md')
    await select('#notes').onchange({target:{files:[f]}})
    draft('Question 2')
    await submit()
    assert.equal(captured[1].messages.length,3)
    assert.deepEqual(captured[1].excerpts,['Class on Thursday.'])
    select('#remove').onclick()
    draft('Draft after retry')
    const retry=select('#thread').querySelectorAll()[0]
    assert.equal(retry.textContent,'Retry')
    await retry.onclick()
    assert.deepEqual(captured[2].excerpts,[])
    assert.equal(field.value,'Draft after retry')
    assert.equal(select('#thread').children.length,2)
    select('#clear').onclick()
    assert.equal(select('#thread').children.length,0)
    assert.equal(field.value,'')
    draft('Unrelated question')
    await submit()
    assert.equal(captured[3].messages.length,1)
  }finally{globals.forEach((k,i)=>{globalThis[k]=original[i]})}
})
