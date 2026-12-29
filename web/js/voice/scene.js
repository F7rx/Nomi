// The moving picture that stands for Nomi while a conversation is spoken.
import {$,dialog} from '../shared/dom.js'
import {effectOn,isLight,onLook,pace,still} from '../shared/appearance.js'
import {app} from '../shared/state.js'
import {drawPlayback,followLevel} from './waveform.js'

/** Ribbons behind the logo on the start page. They react to typing and to the pointer. */
export function welcomeWave(canvas){
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  let visible=false,animation,last=0,time=0,pulse=0,pointer=0,drift=0
  const quiet=()=>!effectOn('ribbons')
  function draw(now){
    if(!quiet()){
      animation=requestAnimationFrame(draw)
      if(now-last<40)return
    }
    time+=Math.min(100,now-last)*pace()/1850
    last=now
    const width=canvas.clientWidth,height=canvas.clientHeight
    if(!width||!height)return
    const d=Math.min(2,devicePixelRatio||1)
    if(canvas.width!==Math.round(width*d)||canvas.height!==Math.round(height*d)){
      canvas.width=Math.round(width*d)
      canvas.height=Math.round(height*d)
    }
    ctx.setTransform(d,0,0,d,0,0)
    ctx.clearRect(0,0,width,height)
    const t=time
    pulse*=.89
    drift+=(pointer-drift)*.07
    const amplitude=height*(.37+(quiet()?0:pulse*.09))
    const light=isLight()
    const bands=38
    // A soft fold passes along a mesh of strands. The centre stays clear for the mark.
    const ink=ctx.createLinearGradient(0,0,width,0)
    for(const [offset,color] of [[0,'98 108 130'],[.25,'199 213 232'],[.45,'245 248 255'],[.55,'252 252 255'],[.75,'196 209 232'],[1,'113 121 136']]){
      ink.addColorStop(offset,light?'rgb(44 54 73)':'rgb('+color+')')
    }
    ctx.strokeStyle=ink
    const angle=t*.86+drift*.28
    for(let band=0;band<bands;band++){
      const f=band/(bands-1)
      const edge=Math.pow(Math.abs(2*f-1),5)
      ctx.globalAlpha=(light ? .09 : .13)+edge*.36
      ctx.lineWidth=.62+edge*.44
      ctx.beginPath()
      for(let i=0;i<=240;i++){
        const x=i/120-1
        const envelope=Math.sin(Math.PI*x)**2
        const fold=Math.sin(x*9.2+angle+f*3.5)
        const twist=Math.sin(x*16.8-t*.55+f*2.75)
        const wave=fold*(.66+.25*Math.cos(x*7+angle))+.28*twist
        const y=amplitude*(envelope*wave+.12*Math.sin(x*9-t*.52+f*2.6))
        ctx.lineTo(width*i/240,height/2+y)
      }
      ctx.stroke()
    }
  }
  function sync(){
    cancelAnimationFrame(animation)
    if(visible&&!document.hidden&&(!dialog.open||dialog.classList.contains('see-through')))draw(performance.now())
  }
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(canvas)
  new ResizeObserver(sync).observe(canvas)
  new MutationObserver(sync).observe(dialog,{attributes:true,attributeFilter:['open','class']})
  document.addEventListener('visibilitychange',sync)
  onLook(sync)
  $('#message').addEventListener('input',()=>{pulse=1})
  canvas.onpointermove=e=>{pointer=e.offsetX/canvas.clientWidth*2-1}
  canvas.onpointerleave=()=>{pointer=0}
}

const scene=$('#voiceScene'),surface=scene.querySelector('canvas'),pen=surface.getContext('2d'),label=scene.querySelector('[role=status]')
const log=$('#log')
let phase='',frame,phaseStart=0,energy=0,lastDraw=0

/** One word for what the voice is doing. The sidebar and the scene both use it. */
export function voicePhase(){
  const {listening,speaking,busy,call}=app
  if(document.hidden||dialog.open)return ''
  if(app.greeting)return 'Mhm?'
  if(call&&app.followUp)return 'Listening'
  if(speaking?.waitingForTranscript||speaking?.held)return 'Listening'
  if(speaking?.started)return 'Speaking'
  if(speaking?.playing)return 'Preparing voice'
  if(listening)return ['Transcribing','Playing sample','Reading audio'].includes(listening.label)?listening.label:'Listening'
  return (speaking||call&&busy)&&!busy?.signal.aborted?'Thinking':''
}
export function showVoice(){
  const next=voicePhase()
  const hint=next==='Speaking'&&app.interruptible?'Speaking · interrupt anytime':app.call&&next==='Listening'?(app.quietTurns?'Still listening. Ask when you are ready':'Listening · just talk'):next
  if(label.textContent!==hint)label.textContent=hint
  if(phase===next)return
  const entering=!phase,pinned=log.scrollHeight-log.scrollTop-log.clientHeight<64
  phase=next
  scene.hidden=!phase
  document.body.dataset.voice=phase
  cancelAnimationFrame(frame)
  if(phase){
    const now=performance.now()
    if(entering){phaseStart=now;energy=0;lastDraw=0}
    drawVoice(now)
  }
  if(pinned)log.scrollTop=log.scrollHeight
}
function drawVoice(now){
  if(!phase||document.hidden)return
  const quiet=still()
  if(!quiet){
    frame=requestAnimationFrame(drawVoice)
    if(now!==phaseStart&&now-lastDraw<(phase==='Speaking'?14:30))return
  }
  const delta=Math.min(100,Math.max(0,now-lastDraw))
  lastDraw=now
  const w=surface.clientWidth,h=surface.clientHeight,d=Math.min(2,window.devicePixelRatio||1)
  if(!w||!h||!pen)return
  if(surface.width!==Math.round(w*d)||surface.height!==Math.round(h*d)){
    surface.width=Math.round(w*d);surface.height=Math.round(h*d)
  }
  const t=quiet?1:(now-phaseStart)/1000
  const talk=phase==='Speaking',think=phase==='Thinking'||phase==='Transcribing'||phase==='Preparing voice'
  const meter=document.body.style.getPropertyValue(talk?'--level':'--mic-level')
  const target=meter?Number(meter):talk&&app.speaking?.neural?0:.29+.18*Math.sin(t*(think?4:6))
  energy=quiet? .35 : followLevel(energy,target,delta)
  const r=Math.min(h*.3,w*.093),half=w/2,flash=quiet?0:Math.exp(-t*3.8)
  const light=isLight()
  const colors=light?['#000000','#404040','#676767']:['#ffffff','#d7d7d7','#b2b2b2']
  const accent=think?colors[1]:colors[0]
  pen.setTransform(d,0,0,d,half*d,h*d/2)
  if(talk)return drawPlayback(pen,{half,h,r,t,energy,light})
  const glow=pen.createRadialGradient(0,0,r*.24,0,0,Math.min(r*2.7,h/2))
  glow.addColorStop(0,accent+'57');glow.addColorStop(.55,colors[1]+'19');glow.addColorStop(1,colors[1]+'00')
  pen.clearRect(-half,-h/2,w,h)
  pen.fillStyle=glow
  pen.fillRect(-half,-h/2,w,h)
  pen.lineCap='round'
  for(const side of [-1,1]){
    const g=pen.createLinearGradient(side*r,0,side*half,0)
    g.addColorStop(0,accent+'00');g.addColorStop(.14,accent);g.addColorStop(.52,colors[1]);g.addColorStop(1,colors[2]+'00')
    pen.strokeStyle=g
    for(let band=0;band<17;band++){
      const f=band/16
      pen.globalAlpha=.12+.44*Math.pow(1-f,2)
      pen.lineWidth=band===0?1.5:.85
      pen.beginPath()
      for(let x=0;x<=120;x++){
        const u=x/120,angle=u*10-t*(think?3:2.4)+f*2.6+side*.6
        const height=h*(.15+.28*energy+flash*.21)*Math.pow(Math.sin(Math.PI*u),1.2)
        const y=height*(Math.sin(angle)*.76+Math.sin(1.85*angle+side*t*.6)*.24)
        pen.lineTo(side*(r+(half-r)*u),y)
      }
      pen.stroke()
    }
  }
  pen.strokeStyle=accent
  if(flash>.01){pen.globalAlpha=flash;pen.lineWidth=1.5;pen.beginPath();pen.arc(0,0,Math.min(h/2-2,r*(.88+t*1.55)),0,2*Math.PI);pen.stroke()}
  for(let i=0;i<9;i++){
    const f=i/9
    pen.globalAlpha=.27+.35*(1-f)
    pen.lineWidth=i?1:1.6
    pen.strokeStyle=i%3===0?colors[1]:accent
    pen.beginPath()
    for(let j=0;j<=96;j++){
      const a=j*Math.PI/48
      const radius=r*(1+f*.26+energy*.10+(.046+energy*.08)*Math.sin(3*a+t*3+f*4)+.04*Math.cos(5*a-t*2))
      pen.lineTo(radius*Math.cos(a),radius*Math.sin(a))
    }
    pen.stroke()
  }
  pen.globalAlpha=1
}
document.addEventListener('visibilitychange',showVoice)
dialog.addEventListener('close',showVoice)
onLook(()=>{cancelAnimationFrame(frame);drawVoice(performance.now())})
new ResizeObserver(()=>{if(phase&&still())drawVoice(performance.now())}).observe(scene)
