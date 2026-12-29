import test from 'node:test'
import assert from 'node:assert/strict'
import {describe,nextSteps,shapeOf,toCsv,languageId,languageTitle,fileName} from '../web/js/chat/content.js'
import {pickPassages} from '../web/js/chat/search.js'
import {fileText,filePassages} from '../web/js/chat/files.js'

test('a pasted text is recognized, so the right next steps can be offered',()=>{
  const cases=[
    ['def add(a, b):\n    return a + b','code','python'],['const a = 1;\nconsole.log(a)','code','javascript'],
    ['SELECT name FROM users\nWHERE id = 1;','code','sql'],['<div class="a">\n<p>Hi</p>\n</div>','code','html'],
    ['{"a":1,"b":[2,3]}','json','json'],['Traceback (most recent call last):\n  File "a.py", line 1\nNameError: x','error'],
    ['name,price\nlatte,20\ntea,12','table'],['Dear Sam,\n\nCan we meet on Friday?\nThanks','email'],['What is the capital of Morocco?','text'],['','empty']
  ]
  for(const [text,kind,language] of cases){
    const found=describe(text)
    assert.equal(found.kind,kind,text)
    if(language)assert.equal(found.language,language,text)
    if(!['text','empty'].includes(kind))assert.ok(nextSteps(kind).length>1,kind)
  }
  assert.equal(describe('Please let me know, and import the file from the class folder.').kind,'text')
})
test('the shape of an answer follows its main content',()=>{
  assert.equal(shapeOf('Short answer.'),'text')
  assert.equal(shapeOf('Here:\n```python\n'+'x = 1\n'.repeat(12)+'```'),'code')
  assert.equal(shapeOf('| a | b |\n|---|---|\n| 1 | 2 |'),'table')
  assert.equal(shapeOf('word '.repeat(500)),'long')
})
test('a table becomes a safe CSV file',()=>{
  assert.equal(toCsv([['a','b'],['1,5','say "hi"']]),'a,b\r\n"1,5","say ""hi"""')
  assert.equal(toCsv([['=SUM(A1)','-5','+3%','-x']]),"'=SUM(A1),-5,+3%,'-x")
})
test('code blocks get a readable title and a matching file ending',()=>{
  assert.equal(languageTitle(languageId('js')),'JavaScript')
  assert.equal(languageTitle(languageId('py')),'Python')
  assert.equal(fileName(languageId('c#')),'nomi.cs')
  assert.equal(fileName(''),'nomi.txt')
  const text=fileText({name:'a.js',pages:['let a=`x`\n```'],unit:'code',language:'javascript'})
  assert.equal(text.match(/```/g).length,2,'a fence inside the file cannot close the block')
})
test('only the parts of a long file that fit the question are sent',async()=>{
  const pages=Array.from({length:12},(_,i)=>i===7?'The library closes at nine on Friday.':'Page about topic '+i+'.')
  const passages=filePassages({name:'guide.pdf',pages,unit:'page'})
  const [first]=await pickPassages(passages,'When does the library close on Friday?',null)
  assert.match(first.label,/page 8/)
  const spread=await pickPassages(passages,'Summarize this document',null)
  assert.equal(spread.length,4)
  assert.notEqual(spread[0].label,spread[3].label)
  const broken=await pickPassages(filePassages({name:'x',pages:['apple '.repeat(2000)],unit:'page'}),'apple',()=>{throw Error('offline')})
  assert.equal(broken.length,4,'search still works without the meaning model')
})
