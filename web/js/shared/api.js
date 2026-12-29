// Talks to the local server. In a presentation tab, chats stay in the tab instead.
import {present} from './state.js'
import {tabHistory} from '../chat/history.js'

export const tabChats=present?tabHistory(sessionStorage):null
export async function api(path,data){
  if(tabChats&&Object.hasOwn(tabChats,path))return tabChats[path](data)
  const response=await fetch('/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  const reply=await response.json().catch(()=>({}))
  if(!response.ok)throw Object.assign(Error(reply.error||'Nomi did not answer. Check that it is still running.'),{status:response.status})
  return reply
}

// Photos go to the local database, or stay in the tab during a presentation.
const photoKey='nomiPhoto-'
const shown=new Map()
export const showPhoto=(id,source)=>shown.set(id,source)
export const photoSource=id=>shown.get(id)??(present?sessionStorage.getItem(photoKey+id):'/photo/'+id)
export async function keepPhoto(id,shot){
  if(!present)return api('photo',{id,image:shot})
  // A tab has little room, so it keeps a small copy.
  const picture=await createImageBitmap(await (await fetch('data:image/jpeg;base64,'+shot)).blob())
  const scale=Math.min(1,480/Math.max(picture.width,picture.height)),small=document.createElement('canvas')
  small.width=picture.width*scale;small.height=picture.height*scale
  small.getContext('2d').drawImage(picture,0,0,small.width,small.height)
  sessionStorage.setItem(photoKey+id,small.toDataURL('image/jpeg',.75))
}
export function dropTabPhotos(){
  if(!present)return
  const kept=JSON.stringify(tabChats.chats())
  for(const key of Object.keys(sessionStorage))if(key.startsWith(photoKey)&&!kept.includes(key.slice(photoKey.length)))sessionStorage.removeItem(key)
}
