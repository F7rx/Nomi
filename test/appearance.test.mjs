import test from 'node:test'
import assert from 'node:assert/strict'
import {checkLook,defaults,presets,textOn} from '../web/js/shared/appearance.js'

test('only known values reach the page, also from an imported file',()=>{
  assert.deepEqual(checkLook(null),defaults)
  const look=checkLook({theme:'light',accent:'#3b82f6',opacity:5,size:99,font:'url(evil)',code:'dark',secret:'x',tone:'red;}'})
  assert.equal(look.theme,'light')
  assert.equal(look.accent,'#3b82f6')
  assert.equal(look.opacity,40)
  assert.equal(look.size,22)
  assert.equal(look.font,'system')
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
