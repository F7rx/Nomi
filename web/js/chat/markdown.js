// Turns an answer into safe HTML. Code gets a header with its language and actions,
// tables get a header too, and links open in a new tab.
import {marked} from '/vendor/marked.js'
import DOMPurify from '/vendor/purify.js'
import hljs from '/vendor/highlight.js'
import {box,button,copyText,dialog,el,iconButton,modal,render,saveFile} from '../shared/dom.js'
import {saved} from '../shared/state.js'
import {fileName,languageId,languageTitle,toCsv} from './content.js'

const rules={
  ALLOWED_TAGS:['p','strong','em','blockquote','li','ol','ul','pre','code','table','thead','tbody','tr','th','td','h1','h2','h3','h4','h5','h6','hr','br','del','a','input','sup','sub','kbd'],
  ALLOWED_ATTR:['class','href','start','align','type','checked','disabled'],
  ALLOWED_URI_REGEXP:/^https?:\/\//i
}
/** Only a preview without scripts and without the internet. */
function preview(code){
  modal('Preview','wide preview')
  const frame=el('iframe','',dialog)
  frame.title='Preview of the code'
  frame.setAttribute('sandbox','')
  frame.srcdoc='<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><style>body{font:16px/1.6 system-ui;margin:20px;background:#fff;color:#111}</style>'+code
  el('small','Shown without scripts and without internet access.',dialog)
}
function dressCode(code,live){
  const language=languageId([...code.classList].find(c=>c.startsWith('language-'))?.slice(9))
  const source=code.textContent.replace(/\n$/,'')
  code.className='hljs'
  let shown=language
  if(source.length<(live?6000:60000)){
    const known=language&&hljs.getLanguage(language)
    if(known){code.innerHTML=hljs.highlight(source,{language,ignoreIllegals:true}).value}
    else if(!live&&!language){
      const guess=hljs.highlightAuto(source,['javascript','python','html','css','json','bash','sql','java','csharp','cpp'])
      if(guess.relevance>6){code.innerHTML=guess.value;shown=guess.language==='xml'?'html':guess.language}
    }
  }
  const pre=code.parentElement,frame=document.createElement('div')
  frame.className='code-block'
  pre.replaceWith(frame)
  const head=box(frame,'code-head')
  el('span',languageTitle(shown),head)
  frame.append(pre)
  pre.tabIndex=0
  frame.classList.toggle('wrap',saved.on('wrapCode',false))
  if(['html','svg','xml'].includes(shown)&&/<\w/.test(source)&&!live)button(head,'Preview',()=>preview(source),'eye')
  if(!live&&source.split('\n').some(l=>l.length>70))iconButton(head,'Wrap long lines',()=>{
    const on=!frame.classList.contains('wrap')
    saved.turn('wrapCode',on)
    for(const f of document.querySelectorAll('.code-block'))f.classList.toggle('wrap',on)
  },'wrap-text')
  if(!live)iconButton(head,'Download this code',()=>saveFile(fileName(shown),source+'\n'),'download')
  button(head,'Copy',()=>copyText(source),'copy')
}
function dressTable(table,live){
  const frame=document.createElement('div')
  frame.className='table-block'
  table.replaceWith(frame)
  if(!live){
    const rows=[...table.rows].map(r=>[...r.cells].map(c=>c.textContent))
    const head=box(frame,'code-head')
    el('span',rows.length-1+(rows.length===2?' row':' rows'),head)
    iconButton(head,'Download as CSV',()=>saveFile('nomi-table.csv','\ufeff'+toCsv(rows),'text/csv'),'download')
    button(head,'Copy',()=>copyText(rows.map(r=>r.join('\t')).join('\n')),'copy')
  }
  box(frame,'table-scroll').append(table)
  // Numbers line up on the right.
  const body=[...table.querySelectorAll('tbody tr')]
  for(let i=0;i<(table.rows[0]?.cells.length??0);i++){
    const cells=body.map(r=>r.cells[i]).filter(Boolean)
    if(cells.length&&cells.every(c=>/^[^\p{L}]{0,4}[\d.,\s]+\s?(?:%|\p{L}{1,3}|[€$£])?$/u.test(c.textContent.trim())))for(const c of [...cells,table.rows[0].cells[i]])c.classList.add('number')
  }
}
/** @param live true while the answer is still growing */
export function format(out,text,live=false){
  out.className='markdown'
  out.innerHTML=DOMPurify.sanitize(marked.parse(text,{gfm:true,breaks:false}),rules)
  for(const link of out.querySelectorAll('a')){
    if(!link.getAttribute('href')){link.replaceWith(link.textContent);continue}
    link.target='_blank';link.rel='noopener noreferrer'
  }
  for(const input of out.querySelectorAll('input')){
    if(input.type!=='checkbox'){input.remove();continue}
    input.disabled=true
    input.closest('li')?.classList.add('task')
  }
  for(const node of out.querySelectorAll('[class]'))if(node.tagName!=='CODE'&&!node.classList.contains('task'))node.removeAttribute('class')
  for(const code of out.querySelectorAll('pre code'))dressCode(code,live)
  for(const table of out.querySelectorAll('table'))dressTable(table,live)
  render(out)
}
