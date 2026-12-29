// Opens and closes the sidebar, slides the light behind the open chat and draws the moving banner.
import {$,dialog} from './dom.js'
import {effectOn,inkColour,onLook,pace} from './appearance.js'
import {saved} from './state.js'

const body=document.body,narrow=matchMedia('(max-width:800px)')
/** On a computer the choice is remembered. On a phone the sidebar is a drawer. */
const wanted=()=>!narrow.matches&&saved.on('sidebar')
function set(open){
  body.classList.toggle('closed',!open)
  $('#sidebar').inert=!open
  $('main').inert=narrow.matches&&open
  $('#expand').setAttribute('aria-expanded',String(open))
}
export const closeOnPhone=()=>{if(narrow.matches)set(false)}
export const phoneSidebarOpen=()=>narrow.matches&&!body.classList.contains('closed')
export function toggleSidebar(open=body.classList.contains('closed')){
  if(!narrow.matches)saved.turn('sidebar',open)
  set(open)
  $(open?'#collapse':'#expand').focus({preventScroll:true})
}
export function startSidebar(){
  set(wanted())
  narrow.addEventListener('change',()=>set(wanted()))
  $('#expand').onclick=()=>toggleSidebar(true)
  $('#collapse').onclick=$('#shade').onclick=()=>toggleSidebar(false)
  followChats()
  banner()
}

// Chats arrive one after another. The light behind the open chat slides to the next one.
function followChats(){
  const list=$('#history'),known=new Set()
  let place=null
  function arrange(){
    const rows=[...list.querySelectorAll('.chat-row')],moving=effectOn('lights')
    $('#chatCount').textContent=rows.length
    $('#chatCount').hidden=!rows.length
    let n=0
    for(const row of rows){
      if(known.has(row.dataset.chat))continue
      known.add(row.dataset.chat)
      if(moving)row.animate([{opacity:0,transform:'translateX(-22px) scale(.96)'},{opacity:1,transform:'none'}],{duration:420/pace(),delay:Math.min(n++,10)*45/pace(),easing:'cubic-bezier(.2,.9,.25,1.12)',fill:'backwards'})
    }
    const row=list.querySelector('.chat-row.current')
    if(!row){place=null;return}
    if(row.querySelector('.glide'))return
    const light=document.createElement('span'),top=row.offsetTop
    light.className='glide'
    row.append(light)
    if(place!==null&&place!==top&&moving)light.animate([{transform:`translateY(${place-top}px) scaleY(.8)`},{transform:'none'}],{duration:460/pace(),easing:'cubic-bezier(.2,.9,.25,1.15)'})
    place=top
  }
  new MutationObserver(arrange).observe(list,{childList:true})
  arrange()
}

// A ribbon of dots gathers into the logo and the name, holds while a light passes over it,
// and flows on. One round takes seven seconds.
function banner(){
  const holder=$('#banner'),stage=holder.querySelector('canvas'),brush=stage.getContext('2d'),round=7
  const mark=new Image()
  let art=null,shine=null,dots=[],clock=0
  const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)}
  const ink=inkColour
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
    holder.dataset.live='true'
  }
  function show(){
    if(!art)return
    const w=stage.clientWidth,h=stage.clientHeight,d=stage.width/w
    brush.setTransform(1,0,0,1,0,0)
    brush.clearRect(0,0,stage.width,stage.height)
    if(!effectOn('banner'))return brush.drawImage(art,0,0)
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
  let timer=0,last=0
  const rebuild=()=>{build();show()}
  function frame(now){
    timer=0
    if(!effectOn('banner')||document.hidden||dialog.open&&!dialog.classList.contains('see-through')||body.classList.contains('closed'))return
    timer=requestAnimationFrame(frame)
    if(now-last<32)return
    clock+=Math.min(.1,(now-last)/1000)*pace()
    last=now
    show()
  }
  const wake=()=>{if(!effectOn('banner')){cancelAnimationFrame(timer);timer=0;clock=3;return show()}timer||=requestAnimationFrame(frame)}
  mark.onload=()=>Promise.all([document.fonts.load('620 40px Inter','Nomi'),document.fonts.ready]).catch(()=>{}).then(()=>{rebuild();wake()})
  mark.src='/images/white.png'
  new ResizeObserver(rebuild).observe(stage)
  new MutationObserver(wake).observe(body,{attributes:true,attributeFilter:['class']})
  document.addEventListener('visibilitychange',wake)
  dialog.addEventListener('close',wake)
  onLook(()=>{rebuild();wake()})
}
