// How Nomi looks. Every choice becomes a CSS variable or a data attribute on <html>,
// so no other module needs to know about colours. The default is black and white.
export const presets={
  mono:{name:'Black & white',accent:'',tone:'',amount:0,background:'plain'},
  ocean:{name:'Ocean',accent:'#3b82f6',tone:'#1e4b8f',amount:14,background:'glow'},
  forest:{name:'Forest',accent:'#22a06b',tone:'#1d5c41',amount:14,background:'glow'},
  sunset:{name:'Sunset',accent:'#f0713c',tone:'#8a3a1c',amount:12,background:'glow'},
  violet:{name:'Violet',accent:'#8b6cf6',tone:'#4a3594',amount:14,background:'glow'},
  rose:{name:'Rose',accent:'#e5508a',tone:'#8c2951',amount:12,background:'glow'},
  sand:{name:'Sand',accent:'#a9793c',tone:'#8f6a35',amount:14,background:'plain'}
}
/** The animations that can be switched one by one: key, name and what it does. */
export const effects=[
  ['dots','Moving dots','The field behind the page. It follows the pointer, your voice and Nomi’s work.'],
  ['ripples','Ripples','A wave runs through the dots when you send something or call Nomi.'],
  ['ribbons','Logo, ribbons and ring','On the start page and during a voice chat.'],
  ['letters','Headline','Arrives letter by letter.'],
  ['beam','Light around the message box','When you click into it and while Nomi works.'],
  ['tilt','Leaning cards','The ideas on the start page lean toward the pointer.'],
  ['messages','Messages and results','They fly in, and a finished desk answer is revealed.'],
  ['panels','Windows and notices','Menus, dialogs, short messages and the change of theme.'],
  ['lights','Sidebar lights','The light on the edge, the sheen on New chat and the sliding selection.'],
  ['banner','Moving logo','At the top of the sidebar.'],
  ['pulse','Live panel','Shows in the sidebar what Nomi is doing.']
]
const every=value=>Object.fromEntries(effects.map(([key])=>[key,value]))
/** Three starting points. "Calm" keeps the look and drops what jumps or follows the pointer. */
export const motions={
  full:{name:'Everything',motion:'on',speed:100,dotStrength:100,...every('on')},
  calm:{name:'Calm',motion:'on',speed:60,dotStrength:60,...every('on'),ripples:'off',letters:'off',tilt:'off',lights:'off'},
  still:{name:'Still',motion:'off'}
}
export const defaults={theme:'dark',shade:'black',preset:'mono',accent:'',tone:'',amount:0,background:'plain',opacity:100,blur:16,dim:45,
  size:16,width:768,density:'comfortable',corners:'round',font:'inter',code:'match',bubble:'neutral',
  motion:'on',speed:100,dotStrength:100,dotSize:100,dotGap:20,dotInk:'neutral',...every('on')}
const allowed={
  theme:['dark','light','system'],shade:['black','grey'],background:['plain','glow','mesh','grid','image'],density:['compact','comfortable','spacious'],corners:['square','soft','round'],
  font:['system','inter','serif','mono','readable'],code:['match','dark','light','contrast'],bubble:['neutral','accent'],motion:['on','off'],dotInk:['neutral','accent'],
  ...Object.fromEntries(effects.map(([key])=>[key,['on','off']])),preset:[...Object.keys(presets),'custom']
}
const range={amount:[0,40],opacity:[40,100],blur:[0,40],dim:[0,90],size:[13,22],width:[600,1200],speed:[40,200],dotStrength:[20,220],dotSize:[50,180],dotGap:[14,36]}
const colour=/^#[0-9a-f]{6}$/i

/** Keep only values that Nomi knows. Settings may come from a file. */
export function checkLook(input){
  const look={...defaults}
  for(const [key,value] of Object.entries(input??{})){
    if(allowed[key]?.includes(value))look[key]=value
    else if(range[key]&&Number.isFinite(value))look[key]=Math.min(range[key][1],Math.max(range[key][0],value))
    else if(['accent','tone'].includes(key)&&(value===''||colour.test(value)))look[key]=value
  }
  return look
}
/** Black or white text, whichever is easier to read on this colour (WCAG contrast). */
export function textOn(hex){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
  const light=.2126*r+.7152*g+.0722*b
  return 1.05/(light+.05)>=(light+.05)/.05?'#ffffff':'#000000'
}

const key='nomi.look',pictureKey='nomi.wallpaper'
const system=globalThis.matchMedia?.('(prefers-color-scheme:light)')
const calm=globalThis.matchMedia?.('(prefers-reduced-motion:reduce)')
let look={...defaults}
const listeners=new Set()
/** Canvases redraw in the new colours after every change. */
export const onLook=listener=>{listeners.add(listener)}
export const currentLook=()=>({...look})
export const isLight=()=>document.documentElement.dataset.theme==='light'
export const still=()=>calm.matches||look.motion==='off'
export const effectOn=name=>!still()&&look[name]!=='off'
/** 1 is normal, 2 is twice as fast. */
export const pace=()=>look.speed/100
export const inkColour=()=>getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()||'#ececec'
export const wallpaper=()=>{try{return localStorage.getItem(pictureKey)||''}catch{return ''}}

export function applyLook(){
  const root=document.documentElement,{style,dataset}=root
  dataset.theme=look.theme==='system'?(system.matches?'light':'dark'):look.theme
  for(const name of ['shade','density','corners','font','code','bubble','motion',...effects.map(([key])=>key)])dataset[name]=look[name]
  const picture=look.background==='image'?wallpaper():''
  dataset.background=look.background==='image'&&!picture?'plain':look.background
  const set=(name,value)=>value===''?style.removeProperty(name):style.setProperty(name,value)
  set('--accent',look.accent)
  set('--on-accent',look.accent&&textOn(look.accent))
  set('--tone',look.tone)
  set('--tone-amount',look.tone?look.amount+'%':'')
  set('--opacity',look.opacity+'%')
  set('--blur',look.blur+'px')
  set('--dim-picture',look.dim+'%')
  set('--pace',String(100/look.speed))
  set('--text',look.size+'px')
  set('--thread',look.width+'px')
  set('--picture',picture&&'url('+picture+')')
  for(const listener of listeners)listener()
}
export function changeLook(changes){
  look=checkLook({...look,...changes})
  try{localStorage.setItem(key,JSON.stringify(look))}catch{}
  applyLook()
}
export function resetLook(){
  try{localStorage.removeItem(pictureKey)}catch{}
  changeLook({...defaults})
}
/** Keep a smaller copy of the picture in this browser. It is never uploaded. */
export async function useWallpaper(file){
  const picture=await createImageBitmap(file)
  const scale=Math.min(1,1920/Math.max(picture.width,picture.height)),canvas=document.createElement('canvas')
  canvas.width=picture.width*scale;canvas.height=picture.height*scale
  canvas.getContext('2d').drawImage(picture,0,0,canvas.width,canvas.height)
  localStorage.setItem(pictureKey,canvas.toDataURL('image/jpeg',.82))
  changeLook({background:'image',opacity:Math.min(look.opacity,82)})
}
export function startLook(){
  try{look=checkLook(JSON.parse(localStorage.getItem(key)))}catch{}
  system.addEventListener('change',applyLook)
  calm.addEventListener('change',applyLook)
  applyLook()
}
