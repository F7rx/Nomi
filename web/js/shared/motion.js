// The moving dots behind the page and the small reactions to the pointer and to messages.
// Everything here only reads the page. The switches are in Settings → Animations.
import {$,dialog} from './dom.js'
import {currentLook,effectOn,isLight,onLook,pace,still} from './appearance.js'

const body=document.body,main=$('main'),log=$('#log')
const ease='cubic-bezier(.2,.75,.2,1)'
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const welcome=()=>!main.classList.contains('chat')
const phase=()=>body.dataset.voice||''
const talking=()=>!!phase()&&phase()!=='Thinking'
const working=()=>body.classList.contains('generating')&&!talking()
/** The settings page about animations keeps the page behind it alive. */
const covered=()=>dialog.open&&!dialog.classList.contains('see-through')
const centre=node=>{const r=node.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}

// ---- 1. A halftone field, like a print under a loupe. Dot size carries the tone. ----
const field=document.createElement('canvas')
field.id='halftone'
field.setAttribute('aria-hidden','true')
main.prepend(field)
const ink=field.getContext('2d')
const pointer={x:0,y:0,near:0,target:0},ripples=[]
let raf=0,last=0,time=0,level=0,work=0,idle=0,area=main.getBoundingClientRect()

function paint(){
  const w=main.clientWidth,h=main.clientHeight,d=Math.min(1.5,devicePixelRatio||1)
  if(!w||!h)return
  if(field.width!==Math.round(w*d)||field.height!==Math.round(h*d)){
    field.width=Math.round(w*d);field.height=Math.round(h*d)
  }
  ink.setTransform(d,0,0,d,0,0)
  ink.clearRect(0,0,w,h)
  const look=currentLook(),step=look.dotGap,row=step*.866,scale=step/20*look.dotSize/100,strength=look.dotStrength/100
  const t=time,home=welcome(),cx=w/2,voiceY=home?h*.34:h-170
  const column=Math.min(look.width/2+(home?46:16),w*(home?.42:.46))
  const quiet=home?.1:.07
  const sweep=((t*.42)%1.35-.17)*w
  // Three weights: paper grain, midtones and full ink.
  const inks=[new Path2D(),new Path2D(),new Path2D()]
  for(let j=0,y=row/2;y<h;j++,y+=row){
    const head=clamp((y-44)/70) // The top bar stays clear.
    for(let x=(j%2)*step/2+4;x<w;x+=step){
      // The reading column stays calm, so text never competes with the pattern.
      const side=clamp((Math.abs(x-cx)-column)/130+(home?clamp((y-h*.8)/(h*.2)):0))
      const room=quiet+(1-quiet)*side
      let tone=home?(.5+.5*Math.sin(x*.011+t*.55+Math.sin(y*.013-t*.4)*1.5)*Math.cos(y*.012-t*.33))*.62*room:.16*side
      if(pointer.near>.01){
        const q=((x-pointer.x)**2+(y-pointer.y)**2)/15000
        if(q<5)tone+=Math.exp(-q)*.5*pointer.near*(.3+.7*room)
      }
      if(level>.01){
        const r=Math.hypot(x-cx,(y-voiceY)*1.25)
        tone+=level*(.5+.5*Math.sin(r*.03-t*6.4))*Math.exp(-r/(w*.5))*1.7*(.14+.86*room)
      }
      if(work>.01){
        const gap=sweep-x+Math.sin(y*.02)*16
        tone+=work*(gap<0?Math.exp(-gap*gap/500):Math.exp(-gap/190))*.9*(.14+.86*room)
      }
      for(const p of ripples){
        const age=time-p.start,r=Math.hypot(x-p.x,y-p.y)-age*p.speed
        if(r<110&&r>-150)tone+=p.power*Math.exp(-r*r/2600)*Math.exp(-age*1.25)*(.3+.7*room)
      }
      tone=clamp(tone)*head
      if(tone<.02)continue
      const size=(.7+tone*5.6)*scale,path=inks[tone<.14?0:tone<.42?1:2]
      path.moveTo(x+size,y)
      path.arc(x,y,size,0,6.3)
    }
  }
  const light=isLight()
  ink.fillStyle=look.dotInk==='accent'&&look.accent||(light?'#20242c':'#e9eef8')
  for(const [i,alpha] of (light?[.12,.17,.24]:[.15,.23,.34]).entries()){
    ink.globalAlpha=Math.min(1,alpha*strength)
    ink.fill(inks[i])
  }
}
function frame(now){
  raf=0
  if(!effectOn('dots')||document.hidden||covered())return
  const fast=ripples.length||talking()
  if(now-last<(fast?22:32)){raf=requestAnimationFrame(frame);return}
  const dt=Math.min(.1,(now-last)/1000)
  last=now
  time+=dt*pace()
  while(ripples[0]&&time-ripples[0].start>2.4)ripples.shift()
  pointer.near+=(pointer.target-pointer.near)*Math.min(1,dt*7)
  const meter=Number(body.style.getPropertyValue(phase()==='Speaking'?'--level':'--mic-level'))||.28
  level+=((talking()?.25+meter*.75:0)-level)*Math.min(1,dt*9)
  work+=((working()?1:0)-work)*Math.min(1,dt*4)
  paint()
  // A quiet conversation costs nothing: once settled, the last frame stays on screen.
  const busy=welcome()||ripples.length||talking()||working()||level>.01||work>.01||Math.abs(pointer.target-pointer.near)>.01
  idle=busy?0:idle+1
  if(idle<3)raf=requestAnimationFrame(frame)
}
function wake(){
  field.hidden=currentLook().dots==='off'
  if(field.hidden)return
  if(still()){ripples.length=pointer.near=level=work=0;return paint()}
  idle=0
  if(!raf)raf=requestAnimationFrame(frame)
}
/** A wave runs through the dots from one point of the window. */
function ripple(x,y,power=.9,speed=620){
  if(!effectOn('dots')||!effectOn('ripples'))return
  if(ripples.length>4)ripples.shift()
  ripples.push({x:x-area.left,y:y-area.top,power,speed,start:time})
  wake()
}
export const rippleFrom=node=>ripple(...centre(node),1,520)

// ---- 2. The headline is set letter by letter. Its plain text stays intact for assistive tools. ----
let said=''
export function setLetters(title){
  const text=title.textContent
  title.replaceChildren()
  let n=0
  for(const word of text.split(' ')){
    if(n)title.append(' ')
    const group=document.createElement('span')
    group.className='set-word'
    for(const letter of word){
      const span=document.createElement('span')
      span.textContent=letter
      span.style.setProperty('--n',n++)
      group.append(span)
    }
    title.append(group)
  }
}
function watchHeadline(title){
  const set=()=>{
    if(title.textContent===said&&title.querySelector('.set-word')||!effectOn('letters'))return
    said=title.textContent
    setLetters(title)
    watch.takeRecords()
  }
  const watch=new MutationObserver(set)
  watch.observe(title,{childList:true})
  set()
}

// ---- 3. Cards and the logo lean toward the pointer. ----
function lean(){
  document.addEventListener('pointermove',e=>{
    const card=e.pointerType!=='touch'&&effectOn('tilt')&&e.target.closest?.('.idea')
    if(!card)return
    const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
    card.style.setProperty('--mx',x*100+'%')
    card.style.setProperty('--my',y*100+'%')
    card.style.setProperty('--ry',((x-.5)*11).toFixed(1)+'deg')
    card.style.setProperty('--rx',((.5-y)*11).toFixed(1)+'deg')
  },{passive:true})
  document.addEventListener('pointerout',e=>{
    const card=e.target.closest?.('.idea')
    if(card&&!card.contains(e.relatedTarget))for(const key of ['--rx','--ry'])card.style.removeProperty(key)
  })
  const art=$('.art')
  main.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch')return
    area=main.getBoundingClientRect()
    pointer.x=e.clientX-area.left;pointer.y=e.clientY-area.top;pointer.target=1
    wake()
    if(!welcome()||!effectOn('ribbons'))return
    art.style.setProperty('--ry',(pointer.x/area.width-.5)*30+'deg')
    art.style.setProperty('--rx',(.5-pointer.y/area.height)*24+'deg')
  },{passive:true})
  main.addEventListener('pointerleave',()=>{pointer.target=0;wake()})
  art.addEventListener('click',()=>{
    rippleFrom(art)
    if(effectOn('ribbons'))art.querySelector('.mark').animate([{scale:1},{scale:.86,offset:.25},{scale:1.12,offset:.6},{scale:1}],{duration:620/pace(),easing:ease})
  })
}

// ---- 4. Sending, thinking and arriving. ----
/** A diagonal mask reveals a finished answer at once, so reading and speech never wait. */
function reveal(node){
  node.style.maskImage='linear-gradient(135deg,#000 38%,#0000 60%)'
  node.style.maskSize='260% 260%'
  const run=node.animate([{maskPosition:'100% 100%',translate:'0 6px'},{maskPosition:'0% 0%',translate:'0 0'}],{duration:760/pace(),easing:'cubic-bezier(.3,.5,.3,1)'})
  run.onfinish=run.oncancel=()=>{node.style.maskImage=node.style.maskSize=''}
}
function followMessages(){
  new MutationObserver(records=>{
    for(const r of records){
      if(r.type==='attributes'){
        const before=r.oldValue?.split(' ')??[]
        if(r.target.matches('article.user.new-turn')&&!before.includes('new-turn'))ripple(...centre($('#action')),1)
        // Only desk answers arrive whole. A streamed answer is already visible word by word.
        if(effectOn('messages')&&before.includes('stage')&&!r.target.classList.contains('stage')&&r.target.parentElement?.matches('.assistant'))reveal(r.target)
        continue
      }
      for(const node of r.addedNodes)if(node.nodeType===1&&node.matches('.desk-cards')&&node.closest('.new-turn')){
        const [x,y]=centre(node)
        ripple(x,y,.42,460)
      }
    }
  }).observe(log,{childList:true,subtree:true,attributes:true,attributeFilter:['class'],attributeOldValue:true})
  let voice=''
  new MutationObserver(()=>{
    const next=phase()
    if(next!==voice&&['Mhm?','Listening','Speaking'].includes(next)){
      area=main.getBoundingClientRect()
      ripple(area.left+area.width/2,area.top+area.height*(welcome()?.34:.8),.75,540)
    }
    voice=next
    wake()
  }).observe(body,{attributes:true,attributeFilter:['class','data-voice']})
}

/** Change the theme with a circle that spreads from the button. */
export function spread(node,change){
  if(!document.startViewTransition||!effectOn('panels'))return change()
  const [x,y]=centre(node),reach=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))
  document.startViewTransition(change).ready.then(()=>document.documentElement.animate(
    {clipPath:['circle(0 at '+x+'px '+y+'px)','circle('+reach+'px at '+x+'px '+y+'px)']},
    {duration:560/pace(),easing:'cubic-bezier(.4,.1,.2,1)',pseudoElement:'::view-transition-new(root)'})).catch(()=>{})
}

export function startMotion(){
  watchHeadline($('#greeting'))
  lean()
  followMessages()
  new ResizeObserver(()=>{area=main.getBoundingClientRect();if(!raf&&!field.hidden)paint();wake()}).observe(main)
  new MutationObserver(wake).observe(main,{attributes:true,attributeFilter:['class']})
  document.addEventListener('visibilitychange',wake)
  dialog.addEventListener('close',wake)
  onLook(wake)
  wake()
  if(welcome())setTimeout(()=>ripple(...centre($('.art')),1,480),260)
}
