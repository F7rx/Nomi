// A desk is a folder: who Nomi speaks for, what it knows and what things cost.
//   desk.json     name, role, place, opening hours, currency, starter questions
//   guides/*.md   what Nomi may say, split at "## " headings
//   prices.csv    item, option, price, discount_from, discount_percent, also
//   lookup.csv    reference, status, note
// Desks that come with Nomi live in desks/. Edited and new ones live in data/desks/,
// which Git ignores, and take the place of a built-in desk with the same id.
import {cpSync,existsSync,mkdirSync,readdirSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseCsv,writeCsv} from './csv.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
export const folders={builtIn:join(root,'desks'),own:process.env.NOMI_DESKS||join(root,'data','desks')}
export const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
const priceKeys=['item','option','price','discount_from','discount_percent','also'],lookupKeys=['reference','status','note']
const validId=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)
const line=(value,max=160)=>String(value??'').replace(/\s+/g,' ').trim().slice(0,max)
const problem=message=>Object.assign(Error(message),{code:'DESK'})
const list=value=>(Array.isArray(value)?value:[])

/** Check one desk and fill in what is missing. Throws a sentence a person can act on. */
export function checkDesk(input){
  const name=line(input?.name,60)
  if(!name)throw problem('Give the desk a name.')
  const hours={}
  for(const [day,range] of Object.entries(input.hours??{})){
    if(!weekdays.includes(day)||!range)continue
    const [from,to]=list(range)
    if(![from,to].every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))throw problem(day+': write the hours like 09:00.')
    if(from>=to)throw problem(day+': closing time must be later than opening time.')
    hours[day]=[from,to]
  }
  const timezone=line(input.timezone,60)||'UTC'
  try{new Intl.DateTimeFormat('en',{timeZone:timezone})}catch{throw problem('Unknown time zone: '+timezone)}
  const prices=list(input.prices).filter(p=>line(p?.item)).map((p,i)=>{
    const row={item:line(p.item,60),option:line(p.option,40),price:Number(p.price),discount_from:Number(p.discount_from)||0,discount_percent:Number(p.discount_percent)||0,also:line(p.also,200)}
    if(!Number.isFinite(row.price)||row.price<0||row.price>1e6||String(p.price).trim()==='')throw problem('Price '+(i+1)+' ('+row.item+'): write a number such as 2.50.')
    if(row.discount_percent<0||row.discount_percent>100||row.discount_from<0)throw problem('Price '+(i+1)+' ('+row.item+'): check the discount.')
    return row
  })
  if(new Set(prices.map(p=>(p.item+'|'+p.option).toLowerCase())).size!==prices.length)throw problem('Two prices have the same item and option.')
  const lookup=list(input.lookup).filter(r=>line(r?.reference)).map(r=>({reference:line(r.reference,20).toUpperCase(),status:line(r.status,60),note:line(r.note)}))
  if(lookup.some(r=>!r.status))throw problem('Every reference needs a status, such as ready.')
  if(new Set(lookup.map(r=>r.reference)).size!==lookup.length)throw problem('Two rows have the same reference.')
  const guides=list(input.guides).filter(g=>String(g?.text??'').trim()).map((g,i)=>({
    name:(line(g.name,40).toLowerCase().replace(/\.md$/,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'guide-'+(i+1)),
    text:String(g.text).replaceAll('\r\n','\n').trim().slice(0,60000)}))
  if(guides.length>40)throw problem('A desk can hold up to 40 guides.')
  if(new Set(guides.map(g=>g.name)).size!==guides.length)throw problem('Two guides have the same name.')
  const {currency={},reference={},photo}=input
  return {
    name,role:line(input.role,120)||name,icon:/^[a-z0-9-]{1,40}$/.test(input.icon)?input.icon:'store',place:line(input.place,60)||'the desk',
    timezone,hours,
    currency:{code:line(currency.code,8)||'USD',one:line(currency.one,20)||'dollar',many:line(currency.many,20)||'dollars',cents:line(currency.cents,20)||'cents'},
    reference:{name:line(reference.name,20).toLowerCase()||'order'},
    photo:photo&&line(photo.of)?{of:line(photo.of,60),problems:list(photo.problems).map(p=>line(p,30).toLowerCase()).filter(Boolean).slice(0,10),...(photo.sample?{sample:line(photo.sample,60)}:{})}:null,
    handover:list(input.handover).map(h=>({words:list(h?.words).map(w=>line(w,40).toLowerCase()).filter(w=>w.length>2).slice(0,30),say:line(h?.say,200)})).filter(h=>h.words.length).slice(0,20),
    questions:list(input.questions).map(q=>line(q,120)).filter(Boolean).slice(0,4),
    samples:list(input.samples).map(s=>({file:line(s?.file,60),label:line(s?.label,60)})).filter(s=>/^[\w-]+\.wav$/.test(s.file)),
    guides,prices,lookup
  }
}

/** Passages for retrieval. Long sections are split at sentences, and files without headings at paragraphs. */
export function passages(guides){
  const found=[],used=new Map()
  for(const {name,text} of guides){
    const [first,...sections]=text.split(/^##\s+/m)
    const title=first.match(/^#\s+(.+)$/m)?.[1].trim()||name.replaceAll('-',' ').replace(/^./,c=>c.toUpperCase())
    const intro=first.replace(/^#\s+.+$/m,'').trim()
    const parts=[...intro.split(/\n\s*\n/).filter(p=>p.trim()).map(p=>[title,p]),...sections.map(s=>{const [heading,...rest]=s.split('\n');return [heading.trim(),rest.join('\n')]})]
    const base=name.replace(/[^a-z]/g,'')||'guide'
    for(const [heading,body] of parts){
      const pieces=['']
      for(const sentence of body.replace(/^[-*]\s+/gm,'').replace(/\s+/g,' ').trim().split(/(?<=[.!?])\s+/)){
        if(pieces.at(-1)&&(pieces.at(-1)+' '+sentence).length>600)pieces.push('')
        pieces[pieces.length-1]=(pieces.at(-1)+' '+sentence).trim().slice(0,900)
      }
      for(const piece of pieces)if(piece){
        const n=(used.get(base)??0)+1
        used.set(base,n)
        found.push({id:base+n,file:name+'.md',title,heading,text:piece})
      }
    }
  }
  return found
}

const place=id=>[folders.own,folders.builtIn].map(dir=>join(dir,id)).find(dir=>existsSync(join(dir,'desk.json')))
/** The path of a recording or photo that desk.json names, or null. */
export function deskFile(id,file){
  if(!validId(id)||typeof file!=='string'||!/^[\w-]+\.(?:wav|jpg)$/.test(file))return null
  const dir=place(id),path=dir&&join(dir,'samples',file)
  return path&&existsSync(path)?path:null
}
/** One desk with everything in it, ready to use or to edit. */
export function loadDesk(id){
  const dir=validId(id)&&place(id)
  if(!dir)throw problem('There is no desk called '+id+'.')
  const table=file=>existsSync(join(dir,file))?parseCsv(readFileSync(join(dir,file),'utf8')):[]
  const guideDir=join(dir,'guides')
  const guides=existsSync(guideDir)?readdirSync(guideDir).filter(f=>/\.(md|txt)$/i.test(f)).sort().map(f=>({name:f.replace(/\.\w+$/,''),text:readFileSync(join(guideDir,f),'utf8')})):[]
  let about
  try{about=JSON.parse(readFileSync(join(dir,'desk.json'),'utf8'))}catch{throw problem('desk.json in '+id+' is not valid JSON.')}
  const desk=checkDesk({...about,guides,prices:table('prices.csv'),lookup:table('lookup.csv')})
  return {id,own:dir.startsWith(folders.own),...desk,passages:passages(desk.guides)}
}
export function listDesks(){
  const ids=new Set(Object.values(folders).flatMap(dir=>existsSync(dir)?readdirSync(dir):[]).filter(id=>validId(id)&&place(id)))
  return [...ids].flatMap(id=>{
    try{const {name,icon,own}=loadDesk(id);return [{id,name,icon,own,original:existsSync(join(folders.builtIn,id,'desk.json'))}]}
    catch(error){return [{id,name:id,icon:'triangle-alert',own:place(id).startsWith(folders.own),original:false,error:error.message}]}
  }).sort((a,b)=>a.name.localeCompare(b.name))
}
/** Write a desk to data/desks/. The files are complete before they replace the old ones. */
export function saveDesk(id,input){
  if(!validId(id))throw problem('Use letters, numbers and dashes in the desk id.')
  const {guides,prices,lookup,...about}=checkDesk(input),dir=join(folders.own,id),fresh=dir+'.new',before=dir+'.previous'
  rmSync(fresh,{recursive:true,force:true})
  mkdirSync(join(fresh,'guides'),{recursive:true})
  const samples=join(place(id)??'','samples')
  if(place(id)&&existsSync(samples))cpSync(samples,join(fresh,'samples'),{recursive:true})
  writeFileSync(join(fresh,'desk.json'),JSON.stringify(about,null,2)+'\n')
  for(const g of guides)writeFileSync(join(fresh,'guides',g.name+'.md'),g.text+'\n')
  writeFileSync(join(fresh,'prices.csv'),writeCsv(priceKeys,prices))
  writeFileSync(join(fresh,'lookup.csv'),writeCsv(lookupKeys,lookup))
  if(existsSync(dir)){rmSync(before,{recursive:true,force:true});renameSync(dir,before)}
  renameSync(fresh,dir)
  return loadDesk(id)
}
/** Remove an edited desk. A built-in desk goes back to its original. */
export function removeDesk(id){
  if(!validId(id)||!existsSync(join(folders.own,id,'desk.json')))throw problem('Only your own desks can be removed.')
  const dir=join(folders.own,id),before=dir+'.previous'
  rmSync(before,{recursive:true,force:true})
  renameSync(dir,before)
}
const choice=()=>join(folders.own,'active.json')
export function activeDesk(){
  let id=process.env.NOMI_DESK
  if(!id)try{({id}=JSON.parse(readFileSync(choice(),'utf8')))}catch{}
  for(const next of [id,'cafe',...listDesks().map(d=>d.id)])if(next)try{return loadDesk(next)}catch{}
  throw problem('No desk found. Restore the desks folder.')
}
export function chooseDesk(id){
  const desk=loadDesk(id)
  mkdirSync(folders.own,{recursive:true})
  writeFileSync(choice(),JSON.stringify({id})+'\n')
  return desk
}
/** What the page needs to greet people. */
export const summary=({id,name,role,icon,place,questions,photo,samples,own})=>({id,name,role,icon,place,questions,photo,samples,own})
