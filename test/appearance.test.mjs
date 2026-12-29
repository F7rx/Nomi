import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkLook,defaults,effects,motions,presets,textOn} from '../web/js/shared/appearance.js'

test('only known values reach the page, also from an imported file',()=>{
  assert.deepEqual(checkLook(null),defaults)
  const look=checkLook({theme:'light',accent:'#3b82f6',opacity:5,size:99,font:'url(evil)',code:'dark',secret:'x',tone:'red;}'})
  assert.equal(look.theme,'light')
  assert.equal(look.accent,'#3b82f6')
  assert.equal(look.opacity,40)
  assert.equal(look.size,22)
  assert.equal(look.font,defaults.font)
  assert.equal(look.tone,'')
  assert.ok(!('secret' in look))
})
test('text on every accent colour stays readable',()=>{
  const light=hex=>{const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b}
  for(const {accent,name} of Object.values(presets)){
    if(!accent)continue
    const [a,b]=[light(accent),light(textOn(accent))].sort((x,y)=>y-x)
    assert.ok((a+.05)/(b+.05)>=4.5,name)
  }
  assert.equal(textOn('#ffffff'),'#000000')
  assert.equal(textOn('#000000'),'#ffffff')
})
test('every preset passes its own check',()=>{
  for(const {name,...values} of Object.values(presets))for(const [key,value] of Object.entries(values))assert.equal(checkLook(values)[key],value,name)
})
test('every animation has a switch, a working rule and a place in the three presets',()=>{
  const css=readFileSync(new URL('../web/css/motion.css',import.meta.url),'utf8')
  const code=['motion','pulse','sidebar'].map(f=>readFileSync(new URL('../web/js/shared/'+f+'.js',import.meta.url),'utf8')).join('')
  for(const [key] of effects){
    assert.equal(defaults[key],'on',key)
    assert.equal(checkLook({[key]:'off'})[key],'off',key)
    assert.ok(css.includes('[data-'+key+'=off]')||code.includes("effectOn('"+key+"')"),key)
    assert.ok(key in motions.full&&key in motions.calm,key)
  }
  for(const {name,...values} of Object.values(motions))assert.deepEqual(Object.entries(values).filter(([key,value])=>checkLook(values)[key]!==value),[],name)
  assert.equal(checkLook({speed:999}).speed,200)
})
test('every animation that the page names exists',()=>{
  const files=['base','layout','chat','composer','voice','pages','models','motion'].map(f=>readFileSync(new URL('../web/css/'+f+'.css',import.meta.url),'utf8')).join('')
  const known=new Set([...files.matchAll(/@keyframes ([\w-]+)/g)].map(m=>m[1]))
  for(const [,list] of files.matchAll(/animation:([^;}!]+)/g))for(const part of list.replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g,'').split(','))
    if(part.trim()!=='none')assert.ok(part.trim().split(/\s+/).some(word=>known.has(word)),part)
})
