// Decorative motion, kept apart from the assistant. The page works the same without this file.
// Everything here reads state from the DOM. It stops for reduced motion and the "calm" setting.
const $=s=>document.querySelector(s)
const body=document.body,main=$('main'),log=$('#log'),dialog=$('dialog')
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const still=()=>reduced.matches||body.classList.contains('calm')
const spring='cubic-bezier(.2,.9,.25,1.12)',ease='cubic-bezier(.2,.75,.2,1)'
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))

// 1. A halftone field, like a print under a loupe. Dot size carries the tone.
const field=document.createElement('canvas')
field.id='halftone'
field.setAttribute('aria-hidden','true')
main.prepend(field)
const ink=field.getContext('2d')
const step=20,row=step*.866
const pointer={x:0,y:0,near:0,target:0}
const ripples=[]
let raf=0,last=0,level=0,work=0,idle=0,box=main.getBoundingClientRect()
const talking=()=>!!body.dataset.voice||body.classList.contains('reading')
const working=()=>body.classList.contains('generating')&&!body.classList.contains('reading')
const welcome=()=>!main.classList.contains('chat')

function paint(now){
  const w=main.clientWidth,h=main.clientHeight,d=Math.min(1.5,devicePixelRatio||1)
  if(!w||!h)return
  if(field.width!==Math.round(w*d)||field.height!==Math.round(h*d)){
    field.width=Math.round(w*d);field.height=Math.round(h*d)
  }
  ink.setTransform(d,0,0,d,0,0)
  ink.clearRect(0,0,w,h)
  const t=now/1000,home=welcome(),cx=w/2,voiceY=home?h*.34:h-170
  const column=home?Math.min(430,w*.42):Math.min(body.classList.contains('present')?480:400,w*.46)
  const quiet=home?.1:.07
  const sweep=((t*.42)%1.35-.17)*w
  // Three weights: paper grain, midtones and full ink.
  const inks=[new Path2D(),new Path2D(),new Path2D()]
  for(let j=0,y=row/2;y<h;j++,y+=row){
    const head=clamp((y-44)/70) // The header buttons stay clear.
    for(let x=(j%2)*step/2+4;x<w;x+=step){
      // Keep the reading column calm so text never competes with the pattern.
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
        const age=(now-p.start)/1000,r=Math.hypot(x-p.x,y-p.y)-age*p.speed
        if(r<110&&r>-150)tone+=p.power*Math.exp(-r*r/2600)*Math.exp(-age*1.25)*(.3+.7*room)
      }
      tone=clamp(tone)*head
      if(tone<.02)continue
      const size=.7+tone*5.6,path=inks[tone<.14?0:tone<.42?1:2]
      path.moveTo(x+size,y)
      path.arc(x,y,size,0,6.3)
    }
  }
  const light=body.classList.contains('light')
  ink.fillStyle=light?'#20242c':'#e9eef8'
  for(const [i,alpha] of (light?[.12,.17,.24]:[.15,.23,.34]).entries()){
    ink.globalAlpha=alpha
    ink.fill(inks[i])
  }
}
function frame(now){
  raf=0
  if(still()||document.hidden||dialog.open)return
  const fast=ripples.length||talking()
  if(now-last<(fast?22:32)){raf=requestAnimationFrame(frame);return}
  const dt=Math.min(.1,(now-last)/1000)
  last=now
  while(ripples[0]&&now-ripples[0].start>2400)ripples.shift()
  pointer.near+=(pointer.target-pointer.near)*Math.min(1,dt*7)
  const meter=Number(body.style.getPropertyValue(body.classList.contains('reading')?'--level':'--mic-level'))||.28
  level+=((talking()?.25+meter*.75:0)-level)*Math.min(1,dt*9)
  work+=((working()&&!talking()?1:0)-work)*Math.min(1,dt*4)
  paint(now)
  // A quiet conversation costs nothing: once settled, the last frame stays on screen.
  const busy=welcome()||ripples.length||talking()||working()||level>.01||work>.01||Math.abs(pointer.target-pointer.near)>.01
  idle=busy?0:idle+1
  if(idle<3)raf=requestAnimationFrame(frame)
}
function wake(){
  field.hidden=body.classList.contains('calm')
  if(field.hidden)return
  if(reduced.matches)return paint(0)
  idle=0
  if(!raf)raf=requestAnimationFrame(frame)
}
function ripple(x,y,power=.9,speed=620){
  if(still())return
  if(ripples.length>4)ripples.shift()
  ripples.push({x:x-box.left,y:y-box.top,power,speed,start:performance.now()})
  wake()
}
const centre=node=>{const r=node.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}
new ResizeObserver(()=>{box=main.getBoundingClientRect();if(!raf&&!still())paint(performance.now());wake()}).observe(main)
main.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch')return
  box=main.getBoundingClientRect()
  pointer.x=e.clientX-box.left;pointer.y=e.clientY-box.top;pointer.target=1
  if(welcome())wake()
  else if(!raf&&!still()){last=0;wake()}
},{passive:true})
main.addEventListener('pointerleave',()=>{pointer.target=0;wake()})
document.addEventListener('visibilitychange',wake)
dialog.addEventListener('close',wake)
reduced.addEventListener('change',wake)

// 2. The headline is set letter by letter. Its plain text stays intact for assistive technology.
const title=$('#intro h1')
let said=''
const watchTitle=new MutationObserver(setTitle)
function setTitle(){
  const text=title.textContent
  if(text===said||still())return
  said=text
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
  watchTitle.takeRecords()
}
watchTitle.observe(title,{childList:true})
setTitle()

// 3. Cards lean toward the pointer and carry a small light.
const cards='#ideas button,#deskIdeas button'
document.addEventListener('pointermove',e=>{
  const card=e.pointerType!=='touch'&&!still()&&e.target.closest?.(cards)
  if(!card)return
  const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
  card.style.setProperty('--mx',x*100+'%')
  card.style.setProperty('--my',y*100+'%')
  card.style.setProperty('--ry',((x-.5)*11).toFixed(1)+'deg')
  card.style.setProperty('--rx',((.5-y)*11).toFixed(1)+'deg')
},{passive:true})
document.addEventListener('pointerout',e=>{
  const card=e.target.closest?.(cards)
  if(card&&!card.contains(e.relatedTarget))for(const key of ['--rx','--ry'])card.style.removeProperty(key)
})
const art=$('.art')
main.addEventListener('pointermove',e=>{
  if(still()||!welcome()||e.pointerType==='touch')return
  art.style.setProperty('--ry',((e.clientX-box.left)/box.width-.5)*30+'deg')
  art.style.setProperty('--rx',(.5-(e.clientY-box.top)/box.height)*24+'deg')
},{passive:true})
art.addEventListener('click',()=>{
  ripple(...centre(art),1,520)
  if(!still())art.querySelector('.mark').animate([{scale:1},{scale:.86,offset:.25},{scale:1.12,offset:.6},{scale:1}],{duration:620,easing:ease})
})

// 4. Sending, thinking and arriving.
function printText(node){
  // A diagonal mask reveals the finished reply at once, so reading and speech never wait.
  node.style.maskImage='linear-gradient(135deg,#000 38%,#0000 60%)'
  node.style.maskSize='260% 260%'
  const run=node.animate([{maskPosition:'100% 100%',translate:'0 6px'},{maskPosition:'0% 0%',translate:'0 0'}],{duration:760,easing:'cubic-bezier(.3,.5,.3,1)'})
  run.onfinish=run.oncancel=()=>{node.style.maskImage=node.style.maskSize=''}
}
new MutationObserver(records=>{
  for(const r of records){
    if(r.type==='attributes'){
      // Only desk replies arrive whole. Streamed chat is already visible word by word.
      if(!still()&&r.oldValue?.split(' ').includes('checking')&&!r.target.classList.contains('checking')&&r.target.parentElement?.matches('.assistant'))printText(r.target)
      continue
    }
    for(const node of r.addedNodes){
      if(node.nodeType!==1||still())continue
      if(node.matches('article.user.new-turn'))ripple(...centre($('#action')),1)
      if(node.matches('.service')&&node.closest('.new-turn')){
        const [x,y]=centre(node)
        ripple(x,y,.42,460)
      }
    }
  }
}).observe(log,{childList:true,subtree:true,attributes:true,attributeFilter:['class'],attributeOldValue:true})
let voice=''
new MutationObserver(()=>{
  const next=body.dataset.voice||''
  if(next!==voice){
    if(next&&['Mhm?','Listening','Ask away','Speaking'].includes(next))ripple(box.left+box.width/2,box.top+box.height*(welcome()?.34:.8),.75,540)
    voice=next
  }
  wake()
}).observe(body,{attributes:true,attributeFilter:['class','data-voice']})
new MutationObserver(wake).observe(main,{attributes:true,attributeFilter:['class']})

// 5. A pass mark throws a few paper dots.
dialog.addEventListener('click',e=>{
  const mark=e.target.closest('.pipe-rate button')
  if(!mark||still()||mark.getAttribute('aria-pressed')!=='true'||!/Pass/.test(mark.textContent))return
  const marks=[...dialog.querySelectorAll('.pipe-progress i')],all=marks.length&&marks.every(i=>i.dataset.result==='pass')
  const [x,y]=centre(mark)
  for(let i=0;i<(all?80:20);i++){
    const dot=document.createElement('span'),a=Math.random()*6.3,far=(all?110:40)+Math.random()*(all?190:46),size=(all?5:4)+Math.random()*(all?9:6)
    dot.className='paper-dot'
    dot.style.cssText=`left:${x}px;top:${y}px;width:${size}px;height:${size}px`
    dialog.append(dot)
    dot.animate([{transform:'none',opacity:1},{transform:`translate(${Math.cos(a)*far}px,${Math.sin(a)*far-20}px)`,opacity:1,offset:.55},{transform:`translate(${Math.cos(a)*far*1.1}px,${Math.sin(a)*far+(all?150:34)}px) scale(.3)`,opacity:0}],{duration:(all?1500:760)+Math.random()*300,easing:'cubic-bezier(.15,.7,.4,1)'}).onfinish=()=>dot.remove()
  }
})

wake()
if(welcome())setTimeout(()=>ripple(...centre(art),1,480),260)
