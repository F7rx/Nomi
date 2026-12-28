// Motion for the sidebar. Like motion.js it only reads the page: the history works without it.
const $=s=>document.querySelector(s)
const body=document.body,bar=$('#sidebar'),history=$('#history'),pulse=$('#pulse'),dialog=$('dialog')
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const still=()=>reduced.matches||body.classList.contains('calm')

// 1. Chats arrive one after another. The light behind the open chat slides to the next one.
const known=new Set()
let place=null
function arrange(){
  let n=0
  for(const row of history.querySelectorAll('[data-chat]')){
    if(!known.has(row.dataset.chat)){
      known.add(row.dataset.chat)
      if(!still())row.animate([{opacity:0,transform:'translateX(-22px) scale(.96)'},{opacity:1,transform:'none'}],{duration:420,delay:Math.min(n++,10)*45,easing:'cubic-bezier(.2,.9,.25,1.12)',fill:'backwards'})
    }
  }
  const row=history.querySelector('.current')
  if(!row){place=null;return}
  let light=row.querySelector('.glide')
  if(light)return
  light=document.createElement('span')
  light.className='glide'
  row.append(light)
  const top=row.offsetTop
  if(place!==null&&place!==top&&!still())light.animate([{transform:`translateY(${place-top}px) scaleY(.8)`},{transform:'none'}],{duration:460,easing:'cubic-bezier(.2,.9,.25,1.15)'})
  place=top
}
new MutationObserver(arrange).observe(history,{childList:true})
arrange()

// 2. What Nomi is doing now: a word, a step on the route and a landscape of dots.
const label=pulse.querySelector('strong'),canvas=pulse.querySelector('canvas'),pen=canvas.getContext('2d')
const steps={Listening:1,'Ask away':1,'Your turn':1,'Mhm?':1,'Playing sample':1,'Reading audio':1,Transcribing:2,Thinking:2,'Preparing voice':3,Speaking:3}
let step=0
function status(){
  const voice=body.dataset.voice||''
  const word=voice||(body.classList.contains('reading')?'Speaking':body.classList.contains('generating')?'Thinking':$('#jarvis').dataset.state==='asleep'?'Waiting for “Hey Jarvis”':'Ready')
  step=steps[word]??0
  pulse.dataset.step=step
  if(label.textContent===word)return
  label.textContent=word
  if(!still())label.animate([{opacity:0,transform:'translateY(9px)',filter:'blur(4px)'},{opacity:1,transform:'none',filter:'none'}],{duration:300,easing:'cubic-bezier(.2,.8,.2,1)'})
}
new MutationObserver(()=>{status();wake()}).observe(body,{attributes:true,attributeFilter:['class','data-voice']})
new MutationObserver(status).observe($('#jarvis'),{attributes:true,attributeFilter:['data-state']})

let raf=0,last=0,level=0,flow=0
function paint(){
  const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,devicePixelRatio||1)
  if(!w||!h)return
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
  pen.setTransform(d,0,0,d,0,0)
  pen.clearRect(0,0,w,h)
  pen.fillStyle=body.classList.contains('light')?'#14171d':'#f4f7ff'
  const rows=15,columns=27,horizon=h*.36
  for(let j=0;j<rows;j++){
    const near=((j+(flow*1.4)%1)/rows)**1.7,spread=.62+near*1.15
    for(let i=0;i<columns;i++){
      const u=i/(columns-1)-.5,z=j-Math.floor(flow*1.4)
      const swell=Math.sin(u*9+flow*1.3)*Math.cos(z*.55)+.6*Math.sin(u*17-flow*2.1+z*.8)
      const y=horizon+near*(h-horizon)*1.02-swell*(2+near*9)*(.5+level*2.2)
      const x=w/2+u*w*spread
      if(x<-4||x>w+4||y<30)continue
      pen.globalAlpha=Math.min(1,.1+near*.62+(swell>0?level*.3:0))*Math.min(1,near*7)
      const r=.5+near*1.25+Math.max(0,swell)*level*1.1
      pen.beginPath();pen.arc(x,y,r,0,6.3);pen.fill()
    }
  }
  pen.globalAlpha=1
}
function frame(now){
  raf=0
  if(still()||document.hidden||dialog.open||!pulse.offsetParent)return
  raf=requestAnimationFrame(frame)
  if(now-last<32)return
  const dt=Math.min(.1,(now-last)/1000)
  last=now
  const meter=Number(body.style.getPropertyValue(step===3?'--level':'--mic-level'))||.2
  level+=((step===2?.38:step?.15+meter*.85:.12)-level)*Math.min(1,dt*8)
  flow+=dt*(step===2?1.25:step?.7:.32)
  paint()
}
function wake(){
  if(still()){cancelAnimationFrame(raf);raf=0;level=.12;return paint()}
  if(!raf)raf=requestAnimationFrame(frame)
}
new ResizeObserver(()=>{paint();wake()}).observe(canvas)
document.addEventListener('visibilitychange',wake)
dialog.addEventListener('close',wake)
reduced.addEventListener('change',wake)
status()
wake()
