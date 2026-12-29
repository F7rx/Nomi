// The Library: a view of the saved chats, so nothing is stored twice.
import {el,box,glyph,button,modal,dialog,render,notice} from '../shared/dom.js'
import {findItems,kinds,sentItems} from '../chat/sent.js'

export function libraryPanel({chats,photo,openAt,remove,clear,keepPhotos,present}){
  let kind='all',query=''
  function open(){
    const items=sentItems(chats())
    modal('Library')
    dialog.classList.add('shelf')
    const intro=box(dialog,'shelf-top')
    el('p',present?'Everything you sent in this tab. It disappears when the tab closes.':'Everything you sent to Nomi, kept on this computer.',intro)
    const tabs=box(dialog,'shelf-tabs'),search=el('input','',dialog),list=box(dialog,'sent-list')
    search.type='search';search.placeholder='Search what you sent';search.ariaLabel=search.placeholder;search.value=query
    for(const [id,[name,symbol]] of Object.entries({all:['All','layers'],...kinds})){
      const n=findItems(items,{kind:id}).length
      const tab=button(tabs,name,()=>{kind=id;draw()},symbol)
      tab.dataset.kind=id;el('b',String(n),tab)
    }
    search.oninput=()=>{query=search.value;draw()}
    function draw(){
      for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.kind===kind))
      const found=findItems(items,{kind,query})
      list.replaceChildren()
      list.classList.toggle('gallery',kind==='photo')
      if(!found.length)el('p',items.length?'Nothing matches.':'Nothing here yet. What you type, say or attach will show up here.',list).className='sent-empty'
      let day=''
      for(const [n,item] of found.slice(0,300).entries()){
        const date=new Date(item.at),label=date.toDateString()===new Date().toDateString()?'Today':date.toLocaleDateString(undefined,{dateStyle:'medium'})
        if(label!==day&&kind!=='photo'){day=label;box(list,'sent-day','h3',label)}
        const card=box(list,'sent','article')
        card.style.setProperty('--n',Math.min(n,14))
        const source=item.photo&&photo(item.photo)
        if(source){const img=el('img','',box(card,'sent-thumb','span'));img.src=source;img.alt='Photo you sent';img.loading='lazy';img.onerror=()=>img.parentElement.remove()}
        else glyph(box(card,'sent-kind','span'),kinds[item.kind][1])
        const copy=box(card,'sent-copy')
        el('strong',item.file?.name||item.text||'Photo',copy).dir='auto'
        if(item.file&&item.text)el('span',item.text,copy).dir='auto'
        el('small',[item.dated?date.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'',item.title===item.text.slice(0,item.title.length)?'':item.title,item.to?'sent to '+item.to:'',item.kind==='photo'&&!source?'photo not kept':''].filter(Boolean).join(' · '),copy)
        if(item.file){const more=el('details','',copy);el('summary','Show the text',more);el('pre',item.file.content.slice(0,20000),more)}
        const row=box(card,'sent-actions')
        button(row,'',()=>openAt(item),'message-circle').title='Open in chat'
        button(row,'',async()=>{await navigator.clipboard.writeText(item.text+(item.file?'\n\n'+item.file.content:''));notice('Copied')},'copy').title='Copy'
        const drop=button(row,'',async()=>{
          if(!drop.dataset.sure){drop.dataset.sure='1';drop.title='Click again to delete this and its answer';drop.append('Sure?');return}
          if(await remove(item))open()
        },'trash-2')
        drop.title='Delete'
        for(const b of row.children)b.ariaLabel=b.title
      }
      render()
    }
    draw()
    const foot=box(dialog,'shelf-foot')
    const keep=el('label','',foot),check=el('input','',keep)
    check.type='checkbox';check.checked=keepPhotos.get();check.onchange=()=>keepPhotos.set(check.checked)
    keep.append('Keep the photos I send')
    button(foot,'Export',()=>save(items,photo,notice),'download').disabled=!items.length
    const all=button(foot,'Delete all',async()=>{
      if(!all.dataset.sure){all.dataset.sure='1';all.lastChild.textContent='Delete every chat?';return}
      if(await clear()){open();notice('Everything you sent was deleted.')}
    },'trash-2')
    all.disabled=!items.length
    render()
  }
  return {open}
}
/** One JSON file with every entry. Photos are included as data. */
async function save(items,photo,notice){
  try{
    const out=[]
    for(const {chat,index,places,dated,at,photo:id,...rest} of items){
      const source=id&&photo(id)
      const blob=source&&await fetch(source).then(r=>r.ok?r.blob():null).catch(()=>null)
      const image=blob&&await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>resolve(null);r.readAsDataURL(blob)})
      out.push({date:new Date(at).toISOString(),...rest,...(image?{photo:image}:{})})
    }
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}))
    a.download='nomi-library.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),2000)
  }catch{notice('The export did not work. Try again.')}
}
