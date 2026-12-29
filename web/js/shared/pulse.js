// The live panel in the sidebar: a word, a step on the route from the microphone to the
// speaker, and a landscape of dots that moves with the voice.
import {$,dialog} from './dom.js'
import {currentLook,effectOn,inkColour,onLook,pace,still} from './appearance.js'

const body=document.body,panel=$('#pulse'),label=panel.querySelector('strong'),canvas=panel.querySelector('canvas'),pen=canvas.getContext('2d')
const steps={Listening:1,'Mhm?':1,'Playing sample':1,'Reading audio':1,Transcribing:2,Thinking:2,'Preparing voice':3,Speaking:3}
let step=0,raf=0,last=0,level=.12,flow=0,ink='#fff'

function status(){
  const word=body.dataset.voice||(body.classList.contains('generating')?'Thinking':$('#wake').dataset.state==='asleep'?'Waiting for '+$('#wake strong').textContent:'Ready')
  step=steps[word]??0
  panel.dataset.step=step
  if(label.textContent===word)return
  label.textContent=word
  if(effectOn('pulse'))label.animate([{opacity:0,transform:'translateY(9px)',filter:'blur(4px)'},{opacity:1,transform:'none',filter:'none'}],{duration:300/pace(),easing:'cubic-bezier(.2,.8,.2,1)'})
}
function paint(){
  const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,devicePixelRatio||1)
  if(!w||!h)return
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
  pen.setTransform(d,0,0,d,0,0)
  pen.clearRect(0,0,w,h)
  pen.fillStyle=ink
  const rows=15,columns=27,horizon=h*.36
  for(let j=0;j<rows;j++){
    const near=((j+(flow*1.4)%1)/rows)**1.7,spread=.62+near*1.15
    for(let i=0;i<columns;i++){
      const u=i/(columns-1)-.5,z=j-Math.floor(flow*1.4)
      const swell=Math.sin(u*9+flow*1.3)*Math.cos(z*.55)+.6*Math.sin(u*17-flow*2.1+z*.8)
      const y=horizon+near*(h-horizon)*1.02-swell*(2+near*9)*(.5+level*2.2),x=w/2+u*w*spread
      if(x<-4||x>w+4||y<30)continue
      pen.globalAlpha=Math.min(1,.1+near*.62+(swell>0?level*.3:0))*Math.min(1,near*7)
      pen.beginPath()
      pen.arc(x,y,.5+near*1.25+Math.max(0,swell)*level*1.1,0,6.3)
      pen.fill()
    }
  }
  pen.globalAlpha=1
}
function frame(now){
  raf=0
  if(!effectOn('pulse')||document.hidden||dialog.open&&!dialog.classList.contains('see-through')||body.classList.contains('closed'))return
  raf=requestAnimationFrame(frame)
  if(now-last<32)return
  const dt=Math.min(.1,(now-last)/1000)
  last=now
  const meter=Number(body.style.getPropertyValue(step===3?'--level':'--mic-level'))||.2
  level+=((step===2?.38:step?.15+meter*.85:.12)-level)*Math.min(1,dt*8)
  flow+=dt*pace()*(step===2?1.25:step?.7:.32)
  paint()
}
function wake(){
  panel.hidden=currentLook().pulse==='off'
  if(panel.hidden)return
  if(still())return paint()
  raf||=requestAnimationFrame(frame)
}
export function startPulse(){
  new MutationObserver(()=>{status();wake()}).observe(body,{attributes:true,attributeFilter:['class','data-voice']})
  document.addEventListener('nomi:wake',status)
  new ResizeObserver(()=>{paint();wake()}).observe(canvas)
  document.addEventListener('visibilitychange',wake)
  dialog.addEventListener('close',wake)
  onLook(()=>{ink=inkColour();if(!panel.hidden)paint();wake()})
  ink=inkColour()
  status()
  wake()
}
