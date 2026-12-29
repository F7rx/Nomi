// The moving picture of Nomi's voice.
// Audio rises quickly and falls more slowly. Time the envelope in milliseconds
// so a 60 Hz display and a high-refresh display respond to the same syllables.
export function followLevel(previous,level,elapsed){
  const target=Math.min(1,Math.max(0,level))
  const decay=Math.exp(-elapsed/(target>previous?42:185))
  return target+(previous-target)*decay
}

const tau=2*Math.PI
const divisions=90
const samples=Array.from({length:divisions+1},(_,i)=>{
  const u=i/divisions
  return {u,window:Math.sin(Math.PI*u)**1.18}
})

// All temporal harmonics complete whole turns in eight seconds. Neither a
// sentence change nor the end of a cycle should restart the canvas animation.
export function drawPlayback(pen,{half,h,r,t,energy,light}){
  const phase=(t%8)*tau/8
  const ink=light?'#12141a':'#fcfdff'
  const silver=light?'#565c67':'#bfccdd'
  const size=r*(.98+energy*.12)
  pen.clearRect(-half,-h/2,half*2,h)
  pen.save()
  pen.lineCap='round'
  const halo=pen.createRadialGradient(0,0,size*.55,0,0,h*.5)
  halo.addColorStop(0,ink+(light?'23':'38'))
  halo.addColorStop(.43,silver+'1c')
  halo.addColorStop(1,silver+'00')
  pen.fillStyle=halo
  pen.fillRect(-half,-h/2,half*2,h)
  const span=half-size*1.18
  const height=h*(.19+.23*energy)
  for(const side of [-1,1]){
    const fade=pen.createLinearGradient(0,0,side*half,0)
    fade.addColorStop(0,ink+'00')
    fade.addColorStop(.18,ink)
    fade.addColorStop(.52,silver)
    fade.addColorStop(1,silver+'00')
    pen.strokeStyle=fade
    // Opposing folds travel out of the mark. Each strand shares the same
    // envelope, so both ends meet without a visible seam at the center.
    for(let line=0;line<=22;line++){
      const f=line/22,edge=Math.abs(2*f-1)
      pen.lineWidth=line===0?1.35:line===22?1:.7
      pen.globalAlpha=(.135+.23*edge**3+(line===0?.38:0))*(light?1:.94)
      pen.beginPath()
      for(const {u,window} of samples){
        const carrier=u*11-3*phase+side*.38
        const a=Math.sin(carrier+f*2.8)*.68
        const b=Math.sin(u*19-phase*5-f*1.7+side*.56)*.24
        const tilt=Math.cos(u*7+phase*2)*.18
        pen.lineTo(side*(size*1.18+span*u),height*window*(a+b+tilt))
      }
      pen.stroke()
    }
    // Subtle glints follow the wave crests. Fade over both ends of the path.
    pen.fillStyle=ink
    for(let i=0;i<9;i++){
      const u=(i/9+phase*2/tau)%1
      const envelope=Math.sin(Math.PI*u)
      pen.globalAlpha=envelope*envelope*(.18+energy*.55)
      const y=height*envelope**1.18*(.68*Math.sin(u*11-3*phase+side*.38)+
        .24*Math.sin(u*19-phase*5+side*.56)+.18*Math.cos(u*7+phase*2))
      pen.beginPath()
      pen.arc(side*(size*1.18+span*u),y,.7+energy*.8,0,tau)
      pen.fill()
    }
  }
  for(let band=0;band<8;band++){
    const offset=band/7
    pen.strokeStyle=band%3?silver:ink
    pen.lineWidth=band===0?1.35:.8
    pen.globalAlpha=band===0?.85:.21+.18*(1-offset)
    pen.beginPath()
    for(let j=0;j<96;j++){
      const a=tau*j/96
      const radius=size*(1+offset*.23+(.04+.054*energy)*Math.sin(3*a-3*phase+offset*4)
        +.042*Math.cos(5*a+2*phase+offset*3))
      pen.lineTo(radius*Math.cos(a),radius*Math.sin(a))
    }
    pen.closePath()
    pen.stroke()
  }
  pen.restore()
}
