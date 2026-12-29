// Settings. Everything here applies at once, so there is no Save button.
import {box,button,choice,confirmStep,dialog,el,iconButton,modal,notice,render,saveFile,slider,toggle} from '../shared/dom.js'
import {api} from '../shared/api.js'
import {app,present,saved} from '../shared/state.js'
import {changeLook,checkLook,currentLook,effects,motions,presets,resetLook,useWallpaper,wallpaper} from '../shared/appearance.js'
import {rippleFrom,setLetters} from '../shared/motion.js'
import {format} from '../chat/markdown.js'
import {availableVoices,playbackLanguage,readAloudChoice,setReadAloud,speak,voiceFor} from '../voice/call.js'
import {languages} from '../voice/language.js'
import {chosenGreeting,greet,greetings,prepareGreeting} from '../voice/greeting.js'
import {chosenWord,ownPhrase,useWord,wakeWords,wordReady} from '../voice/wake.js'
import {openModels} from './models.js'
import {memorySection} from './memory.js'

const sample='Here is a short function:\n\n```python\ndef total(prices, discount=0):\n    # Add everything up first\n    return sum(prices) * (1 - discount / 100)\n```\n\nIt returns **the sum** after the discount.'
function appearance(page){
  const draw=()=>{page.replaceChildren();appearance(page)}
  const set=(changes,again=false)=>{changeLook(changes);if(again)draw()}
  const look=currentLook()
  const demo=box(page,'look-preview')
  demo.setAttribute('aria-label','Preview')
  box(demo,'bubble','div','Can you write a function for that?')
  format(el('div','',demo),sample)

  el('h3','Theme',page)
  const themes=box(page,'segments')
  for(const [id,name,symbol] of [['light','Light','sun'],['dark','Dark','moon'],['system','Like my computer','monitor']])button(themes,name,()=>set({theme:id},true),symbol).setAttribute('aria-pressed',String(look.theme===id))
  if(look.theme!=='light')choice(page,'Dark shade',[['black','Black'],['grey','Dark grey']],look.shade,v=>set({shade:v}))
  const swatches=box(page,'presets')
  for(const [id,preset] of Object.entries(presets)){
    const node=button(swatches,'',()=>set({preset:id,accent:preset.accent,tone:preset.tone,amount:preset.amount,...(look.background==='image'?{}:{background:preset.background})},true))
    node.title=preset.name
    node.style.setProperty('--one',preset.tone||'#8a8a8a')
    node.style.setProperty('--two',preset.accent||'#ffffff')
    box(node,'swatch','span')
    el('span',preset.name,node)
    node.setAttribute('aria-pressed',String(look.preset===id))
  }

  el('h3','Colours',page)
  const colour=(label,key,fallback,note)=>{
    const row=box(page,'setting','label'),copy=box(row,'setting-copy','span')
    el('strong',label,copy)
    el('small',note,copy)
    const input=el('input','',row)
    input.type='color'
    input.value=look[key]||fallback
    input.oninput=()=>set({[key]:input.value,preset:'custom',...(key==='tone'&&!currentLook().amount?{amount:14}:{})})
    input.onchange=()=>draw()
  }
  colour('Accent','accent','#ffffff','Buttons, links and switches')
  colour('Background tint','tone','#444444','Mixed into every surface')
  slider(page,'Tint strength',{min:0,max:40,value:look.amount,show:v=>v+'%'},v=>set({amount:v,preset:'custom'}))
  choice(page,'My messages',[['neutral','Grey bubble'],['accent','Accent colour']],look.bubble,v=>set({bubble:v}))
  choice(page,'Code colours',[['match','Follow the theme'],['dark','Always dark'],['light','Always light'],['contrast','High contrast']],look.code,v=>set({code:v}))

  el('h3','Background',page)
  choice(page,'Style',[['plain','Plain'],['glow','Soft glow'],['mesh','Colour mesh'],['grid','Fine grid'],['image',wallpaper()?'My picture':'My picture…']],look.background,v=>{
    if(v==='image'&&!wallpaper())return pick()
    set({background:v},true)
  })
  function pick(){
    const chooser=document.createElement('input')
    chooser.type='file'
    chooser.accept='image/*'
    chooser.onchange=async()=>{
      if(!chooser.files[0])return
      try{await useWallpaper(chooser.files[0])}catch{notice('That picture could not be used. Try a smaller JPG or PNG.')}
      draw()
    }
    chooser.click()
    draw()
  }
  if(look.background==='image'){
    slider(page,'Darken or lighten the picture',{min:0,max:90,step:5,value:look.dim,show:v=>v+'%'},v=>set({dim:v}))
    button(box(page,'actions left'),'Choose another picture',pick,'image')
  }
  slider(page,'Panel opacity',{min:40,max:100,step:2,value:look.opacity,show:v=>v+'%'},v=>set({opacity:v}))
  slider(page,'Blur behind panels',{min:0,max:40,step:2,value:look.blur,show:v=>v+' px'},v=>set({blur:v}))

  el('h3','Text and layout',page)
  choice(page,'Font',[['system','System'],['inter','Inter'],['serif','Serif'],['mono','Monospace'],['readable','Easy to read']],look.font,v=>set({font:v}))
  slider(page,'Text size',{min:13,max:22,value:look.size,show:v=>v+' px'},v=>set({size:v}))
  slider(page,'Chat width',{min:600,max:1200,step:24,value:look.width,show:v=>v+' px'},v=>set({width:v}))
  choice(page,'Spacing',[['compact','Compact'],['comfortable','Comfortable'],['spacious','Spacious']],look.density,v=>set({density:v}))
  choice(page,'Corners',[['square','Square'],['soft','Slightly round'],['round','Round']],look.corners,v=>set({corners:v}))

  const foot=box(page,'actions left')
  button(foot,'Share this look',()=>saveFile('nomi-look.json',JSON.stringify(currentLook(),null,2),'application/json'),'download')
  button(foot,'Load a look',()=>{
    const chooser=document.createElement('input')
    chooser.type='file'
    chooser.accept='.json,application/json'
    chooser.onchange=async()=>{
      try{changeLook(checkLook(JSON.parse(await chooser.files[0].text())));draw()}catch{notice('This is not a look from Nomi.')}
    }
    chooser.click()
  },'file-up')
  button(foot,'Reset',()=>{resetLook();draw()},'rotate-ccw')
  render(page)
}

function motion(page){
  const draw=()=>{const at=page.scrollTop;page.replaceChildren();motion(page);page.scrollTop=at}
  const look=currentLook(),moving=look.motion==='on'
  // Look behind the window too: the page keeps moving while this one is open.
  const demo=box(page,'motion-demo'),title=el('strong','This is how it moves',demo),stage=box(demo,'motion-stage')
  const card=button(stage,'Lean on me',()=>rippleFrom(card),'mouse-pointer-2')
  card.className='idea'
  box(stage,'beam always motion-box','div','A light runs around this box')
  if(moving&&look.letters==='on')setLetters(title)

  const start=box(page,'segments'),same=({name,...values})=>Object.entries(values).every(([key,value])=>look[key]===value)
  for(const preset of Object.values(motions)){
    const {name,...values}=preset
    button(start,name,()=>{changeLook(values);draw()}).setAttribute('aria-pressed',String(same(preset)))
  }
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)el('p','Windows is set to show fewer animations, so Nomi stands still. You can change that in the Windows settings under Accessibility, Visual effects.',page)
  if(!moving)return render(page)
  slider(page,'Speed',{min:40,max:200,step:10,value:look.speed,show:v=>v===100?'Normal':(v/100).toFixed(1)+'×'},v=>changeLook({speed:v}))

  el('h3','The dots',page)
  slider(page,'Strength',{min:20,max:220,step:10,value:look.dotStrength,show:v=>v+'%'},v=>changeLook({dotStrength:v}))
  slider(page,'Size',{min:50,max:180,step:10,value:look.dotSize,show:v=>v+'%'},v=>changeLook({dotSize:v}))
  slider(page,'Distance',{min:14,max:36,value:look.dotGap,show:v=>v+' px'},v=>changeLook({dotGap:v}))
  choice(page,'Colour',[['neutral','Neutral'],['accent','Accent colour']],look.dotInk,v=>changeLook({dotInk:v}))

  el('h3','Choose what moves',page)
  for(const [key,name,note] of effects)toggle(page,name,look[key]==='on',on=>{changeLook({[key]:on?'on':'off'});draw()},note)
  render(page)
}
function voice(page){
  el('h3','Wake word',page)
  const words=box(page,'cards')
  words.setAttribute('role','radiogroup')
  words.setAttribute('aria-label','Wake word')
  const draw=()=>{page.replaceChildren();voice(page)}
  for(const [id,name,note] of wakeWords){
    const ready=wordReady(id),node=button(words,'',()=>{useWord(id);draw()})
    node.role='radio'
    node.setAttribute('aria-checked',String(chosenWord()===id))
    node.disabled=!ready
    el('strong',id==='own'?'“'+ownPhrase()+'”':'“'+name+'”',node)
    el('small',ready?note:'Needs a file that is missing. Close Nomi and open Start Nomi.cmd again.',node)
  }
  if(chosenWord()==='own'){
    const form=el('form','',page),field=el('input','',form),problem=el('small','',page)
    form.className='inline-form'
    field.value=ownPhrase()
    field.maxLength=30
    field.setAttribute('aria-label','Your wake phrase')
    button(form,'Use this phrase',()=>{},'check').type='submit'
    problem.setAttribute('role','alert')
    form.onsubmit=event=>{
      event.preventDefault()
      const why=useWord('own',field.value)
      problem.textContent=why
      if(!why){notice('Say “'+field.value.trim()+'” to call Nomi.');draw()}
    }
  }
  const answers=choice(page,'When you call, Nomi answers',greetings,chosenGreeting(),id=>{saved.set('greeting',id);prepareGreeting(id);greet(id)},'Recordings of real people, not a computer voice.')
  iconButton(answers.parentElement,'Play it',event=>{event.preventDefault();greet()},'play')

  el('h3','Conversation',page)
  toggle(page,'Keep listening after each answer',saved.on('continuous'),on=>saved.turn('continuous',on),'A voice chat then works like a phone call.')
  toggle(page,'Let me interrupt',saved.on('interrupt'),on=>saved.turn('interrupt',on),'Keeps the microphone on while Nomi speaks. Headphones work best.')
  choice(page,'Read answers aloud',[['voice','When I speak'],['on','Always'],['off','Never']],readAloudChoice(),setReadAloud)
  toggle(page,'Show the sentence being spoken',saved.on('captions',present),on=>saved.turn('captions',on))

  el('h3','Voice',page)
  choice(page,'Language you speak',languages,saved.get('language'),value=>{saved.set('language',value);draw()},'Automatic works well for full sentences.')
  const list=availableVoices(playbackLanguage())
  if(list.length)choice(page,'Voice',list.map(v=>[v.name,v.name]),voiceFor(playbackLanguage())?.name,name=>{saved.set('voice',name)})
  slider(page,'Speed',{min:.6,max:1.8,step:.1,value:saved.get('rate','1'),show:v=>v.toFixed(1)+'×'},v=>saved.set('rate',v))
  slider(page,'Volume',{min:0,max:1,step:.05,value:saved.get('volume','1'),show:v=>Math.round(v*100)+'%'},v=>saved.set('volume',v))
  const row=box(page,'actions left')
  button(row,'Hear a sample',()=>speak({'fr-FR':'Bonjour, je suis Nomi. Comment puis-je vous aider ?',ar:'مرحبًا، كيف يمكنني مساعدتك؟','ar-MA':'سلام، كيفاش نقدر نعاونك؟'}[playbackLanguage()]??'Hello, I am Nomi. How can I help you today?',{locale:playbackLanguage()}),'volume-2')
  button(row,'More voices and listeners',()=>openModels('voice'),'audio-lines')
  render(page)
}

const gigabytes=bytes=>(bytes/2**30).toFixed(1)
function system(page){
  const rows=el('dl','',page)
  async function poll(){
    if(!rows.isConnected||!dialog.open)return
    let h=null
    try{h=await api('health')}catch{}
    if(!rows.isConnected)return
    rows.replaceChildren()
    const {stats,config}=app
    const facts=h?{
      'Chat model':h.model||'None yet',
      'Runs on':h.placement?h.placement.device+(h.placement.gpuMiB?' · '+(h.placement.gpuMiB/1024).toFixed(1)+' GB of graphics memory':''):'Not loaded yet',
      'Listens with':config.speechModels?.join(', ')||'No listener installed',
      'Speaks with':voiceFor(playbackLanguage())?.name||'No voice installed',
      'Desk':config.desk?.name||'Not installed',
      'Memory in use':gigabytes(h.ram-h.free)+' of '+gigabytes(h.ram)+' GB',
      'Saved chats':String(h.chats??0),
      'Last answer':stats.total?[stats.first&&'first text '+(stats.first/1000).toFixed(2)+' s',stats.audio&&'first sound '+(stats.audio/1000).toFixed(2)+' s','complete '+(stats.total/1000).toFixed(1)+' s',stats.speed&&stats.speed+' tokens a second'].filter(Boolean).join(' · '):'None since you opened this page'
    }:{'Server':'Not reachable. Start Nomi again.'}
    for(const [name,value] of Object.entries(facts)){el('dt',name,rows);el('dd',value,rows)}
    setTimeout(poll,3000)
  }
  poll()
}
function data(page,{clearChats}){
  toggle(page,'Keep pictures with their chat',saved.on('keepPhotos'),on=>saved.turn('keepPhotos',on),'Otherwise a picture is forgotten when you close the chat.')
  el('p',present?'This is a presentation tab. Its chats disappear when you close it.':'Chats, pictures, memories and desks are files in the data folder of Nomi. Nothing is uploaded unless you choose a cloud model.',page)
  const row=box(page,'actions left')
  button(row,'Export all chats',()=>saveFile('nomi-chats.json',JSON.stringify(app.chats,null,2),'application/json'),'download').disabled=!app.chats.length
  button(row,'Delete all chats',()=>confirmStep({title:'Delete all chats?',text:app.chats.length+' chats and their pictures are removed from this computer. This cannot be undone.',yes:'Delete all'},clearChats),'trash-2').disabled=!app.chats.length
  render(page)
}
function keys(page){
  for(const [action,...parts] of [['Send','Enter'],['New line','Shift','Enter'],['Stop, or end the voice chat','Esc'],['New chat','Ctrl','I'],['Search chats','Ctrl','K'],['Open or close the sidebar','Ctrl','B'],['Plugins','/']]){
    const row=box(page,'shortcut')
    el('span',action,row)
    const combination=el('span','',row)
    for(const part of parts)el('kbd',part,combination)
  }
}
const sections=[['look','Appearance','palette'],['motion','Animations','waves'],['voice','Voice','audio-lines'],['you','Personalization','user-round'],['data','Data','database'],['keys','Shortcuts','keyboard'],['system','System','activity']]
let actions={}
export const settingsActions=value=>{actions=value}
export function openSettings(id='look'){
  modal('Settings','wide settings')
  const nav=box(dialog,'settings-nav','nav'),page=box(dialog,'settings-page')
  const show=next=>{
    for(const node of nav.children)node.setAttribute('aria-pressed',String(node.dataset.id===next))
    page.replaceChildren()
    page.scrollTop=0
    dialog.classList.toggle('see-through',next==='motion')
    if(next==='look')appearance(page)
    else if(next==='motion')motion(page)
    else if(next==='voice')voice(page)
    else if(next==='you')present?el('p','Memories are not used in a presentation tab.',page):memorySection(page)
    else if(next==='data')data(page,actions)
    else if(next==='keys')keys(page)
    else system(page)
  }
  for(const [key,name,symbol] of sections)button(nav,name,()=>show(key),symbol).dataset.id=key
  button(nav,'Models and keys',()=>openModels(),'cpu')
  render(dialog)
  show(id)
}
