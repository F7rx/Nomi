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

// 3. The banner: a ribbon of dots gathers into the logo and the name, holds while a light
// passes over it, and flows on. One round takes seven seconds.
const banner=$('#banner'),stage=banner.querySelector('canvas'),brush=stage.getContext('2d'),round=7
const mark=new Image()
let art=null,shine=null,dots=[],clock=0
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)}
const ink=()=>body.classList.contains('light')?'#14171d':'#f4f7ff'
/** Draw the finished banner once, then read from it where every dot has to land. */
function build(){
  const w=stage.clientWidth,h=stage.clientHeight,d=Math.min(2,devicePixelRatio||1)
  if(!w||!h||!mark.naturalWidth)return
  stage.width=Math.round(w*d);stage.height=Math.round(h*d)
  art=new OffscreenCanvas(stage.width,stage.height);shine=new OffscreenCanvas(stage.width,stage.height)
  const pen=art.getContext('2d',{willReadFrequently:true})
  pen.scale(d,d)
  const size=Math.min(h*.6,w*.195),type=size*.76
  pen.font='620 '+type+'px Inter,Arial,sans-serif'
  pen.letterSpacing=-type*.045+'px'
  pen.textBaseline='middle'
  const text=pen.measureText('Nomi').width,left=(w-size-size*.2-text)/2,top=(h-size)/2
  // The drawing fills only the middle of its file.
  pen.drawImage(mark,200,250,826,826,left,top,size,size)
  pen.fillStyle='#fff'
  pen.fillText('Nomi',left+size*1.2,h/2+type*.05)
  pen.globalCompositeOperation='source-in'
  pen.fillStyle=ink()
  pen.fillRect(0,0,w,h)
  const {data}=pen.getImageData(0,0,art.width,art.height),spots=[],gap=Math.max(2,Math.round(1.6*d))
  for(let y=0;y<art.height;y+=gap)for(let x=0;x<art.width;x+=gap)if(data[(y*art.width+x)*4+3]>120)spots.push([x/d,y/d])
  // The golden ratio spreads the dots evenly without looking like a grid.
  dots=spots.map(([x,y],i)=>({x,y,u:(i*.618034)%1,v:((i*.754878)%1)*2-1,late:x/w*.45+((i*.569840)%1)*.2,turn:((i*.324718)%1-.5)*34}))
  banner.dataset.live='true'
}
function show(){
  if(!art)return
  const w=stage.clientWidth,h=stage.clientHeight,d=stage.width/w
  brush.setTransform(1,0,0,1,0,0)
  brush.clearRect(0,0,stage.width,stage.height)
  if(still())return brush.drawImage(art,0,0)
  const t=clock%round,gathered=(t-.3)/1.5,gone=(t-5.5)/1.4
  const crisp=smooth((t-1.6)/.45)*(1-smooth((t-5.4)/.35))
  brush.setTransform(d,0,0,d,0,0)
  brush.fillStyle=ink()
  for(const [i,p] of dots.entries()){
    const near=smooth((gathered-p.late)/.42)*(1-smooth((gone-p.late)/.42))
    const u=(p.u+clock*.06)%1,x=u*(w+16)-8
    const fold=Math.sin(u*8.5+clock*1.15+p.v*1.5)*.6+Math.sin(u*15-clock*.8+p.v*2.4)*.25
    const y=h/2+h*.4*Math.sin(Math.PI*u)*(fold+p.v*.16),bend=Math.sin(Math.PI*near)*p.turn
    brush.globalAlpha=(.2+.3*Math.abs(p.v))*(1-near)+near*.95*(1-crisp)
    const r=.9+near*.6
    // Some of the ribbon stays behind the logo.
    if(i%3===0&&near>0){const seen=brush.globalAlpha;brush.globalAlpha=near*.2;brush.fillRect(x,y,.9,.9);brush.globalAlpha=seen}
    if(brush.globalAlpha>.02)brush.fillRect(x+(p.x-x)*near,y+(p.y-y)*near+bend,r,r)
  }
  brush.setTransform(1,0,0,1,0,0)
  if(crisp>0){
    brush.globalAlpha=crisp*.86
    brush.drawImage(art,0,0)
    const at=(t-2.6)/1.5*1.6-.3
    if(at>-.3&&at<1.3){
      const pen=shine.getContext('2d'),x=at*stage.width,reach=stage.width*.16
      const light=pen.createLinearGradient(x-reach,0,x+reach,stage.height*.5)
      light.addColorStop(0,'#fff0');light.addColorStop(.5,'#fff');light.addColorStop(1,'#fff0')
      pen.globalCompositeOperation='copy';pen.fillStyle=light;pen.fillRect(0,0,stage.width,stage.height)
      pen.globalCompositeOperation='destination-in';pen.drawImage(art,0,0)
      brush.globalAlpha=crisp
      brush.shadowColor=ink();brush.shadowBlur=9*d
      brush.drawImage(shine,0,0)
      brush.shadowBlur=0
    }
  }
  brush.globalAlpha=1
}
const rebuild=()=>{build();show()}
mark.onload=()=>Promise.all([document.fonts.load('620 40px Inter','Nomi'),document.fonts.ready]).catch(()=>{}).then(()=>{rebuild();wake()})
mark.src='/white.png'
new ResizeObserver(rebuild).observe(stage)
let wasLight=body.classList.contains('light')
new MutationObserver(()=>{const light=body.classList.contains('light');if(light!==wasLight){wasLight=light;rebuild()}}).observe(body,{attributes:true,attributeFilter:['class']})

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
  if(still()||document.hidden||dialog.open||body.classList.contains('closed'))return
  raf=requestAnimationFrame(frame)
  if(now-last<32)return
  const dt=Math.min(.1,(now-last)/1000)
  last=now
  const meter=Number(body.style.getPropertyValue(step===3?'--level':'--mic-level'))||.2
  level+=((step===2?.38:step?.15+meter*.85:.12)-level)*Math.min(1,dt*8)
  flow+=dt*(step===2?1.25:step?.7:.32)
  clock+=dt
  show()
  paint()
}
function wake(){
  if(still()){cancelAnimationFrame(raf);raf=0;level=.12;show();return paint()}
  if(!raf)raf=requestAnimationFrame(frame)
}
new ResizeObserver(()=>{paint();wake()}).observe(canvas)
document.addEventListener('visibilitychange',wake)
dialog.addEventListener('close',wake)
reduced.addEventListener('change',wake)
status()
wake()
