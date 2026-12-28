// Plugins add "/commands" to the message box. A plugin is either a tool, whose code
// ships with Nomi, or an instruction for the model that anyone can write or import.
// An imported plugin is text only: nothing in it is ever executed.

/** Arithmetic without eval: numbers, + - * / ^ %, brackets and sqrt. */
export function calculate(source){
  const text=source.toLowerCase().replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-').replace(/=\s*\??\s*$/,'').replace(/(\d),(?=\d{3}\b)/g,'$1')
  const tokens=text.match(/\d+(?:\.\d+)?|\.\d+|sqrt|[-+*/^%()]|\S/g)??[]
  let at=0,depth=0
  const fail=()=>{throw Error('Use numbers with + - * / ^ % and brackets, for example (40 * 0.5) * 0.9.')}
  function sum(){let x=product();while('+-'.includes(tokens[at]??' '))x=tokens[at++]==='+'?x+product():x-product();return x}
  function product(){let x=signed();while('*/'.includes(tokens[at]??' ')){if(tokens[at++]==='*')x*=signed();else{const y=signed();if(!y)throw Error('Dividing by zero has no answer.');x/=y}}return x}
  function signed(){if(tokens[at]==='-'){at++;return -signed()}if(tokens[at]==='+'){at++;return signed()}return power()}
  function power(){const x=percent();if(tokens[at]!=='^')return x;at++;return x**signed()}
  function percent(){let x=atom();while(tokens[at]==='%'){at++;x/=100}return x}
  function atom(){
    if(++depth>200)fail()
    const token=tokens[at++]
    if(/^[\d.]/.test(token??''))return Number(token)
    if(token==='sqrt'){if(tokens[at]!=='(')fail();const x=atom();if(x<0)throw Error('A negative number has no real square root.');return Math.sqrt(x)}
    if(token!=='(')fail()
    const x=sum()
    if(tokens[at++]!==')')fail()
    return x
  }
  if(!tokens.length||tokens.length>200)fail()
  const result=sum()
  if(at<tokens.length)fail()
  if(!Number.isFinite(result))throw Error('That number is too large.')
  return Number(result.toPrecision(12))
}
const shown=n=>Math.abs(n)>=1e15||n&&Math.abs(n)<1e-6?String(n):n.toLocaleString('en-US',{maximumFractionDigits:6})

const units={length:{mm:.001,cm:.01,m:1,km:1000,in:.0254,ft:.3048,yd:.9144,mi:1609.344},mass:{mg:1e-6,g:.001,kg:1,t:1000,oz:.028349523125,lb:.45359237},
  volume:{ml:.001,cl:.01,l:1,cup:.2365882365,gal:3.785411784},time:{s:1,min:60,h:3600,day:86400,week:604800},data:{kb:1e3,mb:1e6,gb:1e9,tb:1e12},speed:{'m/s':1,'km/h':1/3.6,mph:.44704}}
const names={millimeter:'mm',millimetre:'mm',centimeter:'cm',centimetre:'cm',meter:'m',metre:'m',kilometer:'km',kilometre:'km',inch:'in',inche:'in',foot:'ft',feet:'ft',yard:'yd',mile:'mi',milligram:'mg',gram:'g',kilogram:'kg',kilo:'kg',ton:'t',tonne:'t',ounce:'oz',pound:'lb',milliliter:'ml',millilitre:'ml',centiliter:'cl',liter:'l',litre:'l',gallon:'gal',second:'s',sec:'s',minute:'min',hour:'h',hr:'h',kmh:'km/h',kph:'km/h',celsiu:'c',celsius:'c','°c':'c',fahrenheit:'f','°f':'f',kelvin:'k'}
export function convert(source){
  const m=/^(-?[\d.,]+)\s*([a-z°/]+)\s+(?:to|in|into|as|en|->|→)\s+([a-z°/]+)$/i.exec(source.trim())
  const help='Write it like “12 km to miles” or “20 c to f”.'
  if(!m)throw Error(help)
  const unit=word=>{const w=word.toLowerCase();const known=u=>Object.hasOwn(names,u)?names[u]:Object.values(units).some(g=>Object.hasOwn(g,u))||/^[cfk]$/.test(u)?u:null;return known(w)??known(w.replace(/s$/,''))}
  const n=Number(m[1].replace(/,(?=\d{3}\b)/g,'').replace(',','.')),from=unit(m[2]),to=unit(m[3])
  if(!Number.isFinite(n)||!from||!to)throw Error(help)
  if(/^[cfk]$/.test(from)&&/^[cfk]$/.test(to)){
    const c=from==='c'?n:from==='f'?(n-32)*5/9:n-273.15,out=to==='c'?c:to==='f'?c*9/5+32:c+273.15
    const label={c:'°C',f:'°F',k:'K'}
    return shown(n)+' '+label[from]+' = '+shown(Number(out.toFixed(2)))+' '+label[to]
  }
  const group=Object.values(units).find(g=>Object.hasOwn(g,from)&&Object.hasOwn(g,to))
  if(!group)throw Error('Those two units measure different things.')
  return shown(n)+' '+from+' = '+shown(Number((n*group[from]/group[to]).toPrecision(7)))+' '+to
}
export function describeDate(source,now=new Date()){
  const m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(source.trim()),today=new Date(now.getFullYear(),now.getMonth(),now.getDate())
  const day=m?new Date(+m[1],m[2]-1,+m[3]):/^(?:today|now|)$/i.test(source.trim())?today:null
  if(!day||m&&day.getMonth()!==m[2]-1)throw Error('Write the date as year-month-day, for example 2027-01-15.')
  const left=Math.round((day-today)/864e5),n=Math.abs(left)
  return day.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).replace(',','')+' is '+(left?n+' day'+(n>1?'s':'')+(left>0?' from today.':' ago.'):'today.')
}
export function count(source){
  const words=source.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length??0
  const minutes=Math.max(1,Math.round(words/200)),said=(n,w)=>n.toLocaleString('en-US')+' '+w+(n===1?'':'s')
  return said(words,'word')+', '+said([...source].length,'character')+', about '+said(minutes,'minute')+' to read.'
}

export const builtIn=[
  {id:'calc',command:'calc',name:'Calculator',icon:'calculator',about:'Exact sums, worked out in code instead of by the model.',example:'(40 * 0.5) * 0.9',on:true,run:text=>{const sum=text.trim().replace(/=\s*\??\s*$/,'').trim();return sum.replaceAll('*','×').replaceAll('/','÷').replaceAll('-','−')+' = '+shown(calculate(text)).replace('-','−')}},
  {id:'convert',command:'convert',name:'Unit converter',icon:'ruler',about:'Length, weight, volume, time, speed, data and temperature.',example:'12 km to miles',on:true,run:convert},
  {id:'date',command:'date',name:'Dates',icon:'calendar-days',about:'The weekday of a date and how many days are left.',example:'2027-01-15',on:true,run:text=>describeDate(text)},
  {id:'count',command:'count',name:'Word count',icon:'letter-text',about:'Words, characters and reading time of a text or an attached file.',example:'The quick brown fox jumps over the lazy dog.',on:true,run:count},
  {id:'translate',command:'translate',name:'Translator',icon:'languages',about:'Translates into the language you name, or into French.',example:'to Spanish: Where is the library?',on:true,prompt:'Translate the text below. If it starts by naming a target language, use that language and leave the instruction out. Otherwise translate into French, or into English when it is already French. Reply with the translation only.\n\n{text}'},
  {id:'simplify',command:'simplify',name:'Simplify',icon:'feather',about:'Rewrites a hard text in plain words.',example:'Photosynthesis is the process by which autotrophs convert electromagnetic energy into chemical energy.',on:true,prompt:'Rewrite the text below in plain, short sentences that a first-year student understands. Keep every fact. Explain a technical term in brackets the first time.\n\n{text}'},
  {id:'quiz',command:'quiz',name:'Quiz maker',icon:'list-checks',about:'Three questions with answers from your notes.',example:'the water cycle',on:false,prompt:'Write three short quiz questions about the material below, then a line that says "Answers", then the three answers. Use only the material if there is enough of it.\n\n{text}'},
  {id:'email',command:'email',name:'Email writer',icon:'mail',about:'Turns a few words into a short, polite email.',example:'ask my professor for two more days',on:false,prompt:'Write a short, polite email for this purpose. Start with a subject line. Do not invent names, dates or reasons. Put missing details in [brackets].\n\n{text}'}
]
const reserved=new Set(['campus','briefing','task','card','remember'])
/** Accept a written or imported plugin, or explain what is wrong with it. */
export function checkPlugin(data,taken=[]){
  const text=(key,max)=>typeof data?.[key]==='string'?data[key].trim().slice(0,max+1):''
  const name=text('name',40),command=text('command',20).replace(/^\//,'').toLowerCase(),about=text('about',160),prompt=text('prompt',4000)
  if(!name||name.length>40)throw Error('Give the plugin a name of up to 40 characters.')
  if(!/^[a-z][a-z0-9-]{1,19}$/.test(command))throw Error('A command has 2 to 20 letters, numbers or dashes, for example “summary”.')
  if(reserved.has(command)||taken.includes(command))throw Error('The command /'+command+' is already used.')
  if(!prompt||prompt.length>4000)throw Error('Write what the plugin should do, in up to 4,000 characters.')
  return {name,command,about:about.slice(0,160),prompt}
}

/** Which plugins exist and which are on. Kept in this browser only. */
export function pluginStore(storage,key='nomiPlugins'){
  let state={own:[],set:{}}
  try{
    const saved=JSON.parse(storage.getItem(key))
    if(saved?.set&&typeof saved.set==='object')state.set=saved.set
    for(const p of Array.isArray(saved?.own)?saved.own:[])try{state.own.push({id:String(p.id),...checkPlugin(p,[...builtIn,...state.own].map(x=>x.command))})}catch{}
  }catch{}
  const keep=()=>{try{storage.setItem(key,JSON.stringify(state))}catch{}}
  const list=()=>[...builtIn,...state.own.map(p=>({...p,icon:'puzzle',own:true,on:true,example:''}))].map(p=>({...p,on:typeof state.set[p.id]==='boolean'?state.set[p.id]:p.on}))
  return {
    list,
    toggle(id,on){state.set[id]=on;keep()},
    add(data){const p={id:'own-'+crypto.randomUUID(),...checkPlugin(data,list().map(x=>x.command))};state.own.push(p);keep();return p},
    remove(id){state.own=state.own.filter(p=>p.id!==id);delete state.set[id];keep()},
    /** The plugin a message asks for, with the rest of the message, or null. */
    match(message){
      const m=/^\/([a-z][a-z0-9-]{1,19})(?=$|\s)\s*([\s\S]*)$/i.exec(message.trim())
      const plugin=m&&list().find(p=>p.command===m[1].toLowerCase())
      return plugin?{plugin,text:m[2].trim()}:null
    }
  }
}
export const expand=(plugin,text)=>plugin.prompt.includes('{text}')?plugin.prompt.replaceAll('{text}',()=>text):plugin.prompt+'\n\n'+text

/** The Plugins page. */
export function pluginPanel({store,modal,dialog,button,el,render,notice,use}){
  const box=(parent,className,tag='div',text='')=>{const node=el(tag,text,parent);node.className=className;return node}
  const glyph=(parent,name)=>{const i=document.createElement('i');i.dataset.lucide=name;parent.append(i)}
  function open(){
    modal('Plugins')
    dialog.classList.add('shelf')
    const top=box(dialog,'shelf-top')
    el('p','Type / in the message box to use one. Your own plugins are instructions for the model. Nomi never runs code from them.',top)
    const actions=box(top,'shelf-actions')
    button(actions,'Make a plugin',()=>edit(),'plus').className='primary'
    button(actions,'Import',load,'file-up')
    const grid=box(dialog,'plugin-grid')
    for(const p of store.list()){
      const card=box(grid,'plugin-card','article')
      card.dataset.on=String(p.on)
      const head=box(card,'plugin-head')
      glyph(box(head,'plugin-icon','span'),p.icon)
      const copy=box(head,'plugin-copy');el('strong',p.name,copy);el('code','/'+p.command,copy)
      const power=el('button','',head)
      power.className='switch';power.role='switch';power.ariaLabel=p.name;power.setAttribute('aria-checked',String(p.on))
      power.onclick=()=>{const on=power.getAttribute('aria-checked')!=='true';store.toggle(p.id,on);power.setAttribute('aria-checked',String(on));card.dataset.on=String(on);attempt.disabled=!on}
      el('small',p.about||'Your own plugin.',card)
      const row=box(card,'plugin-row')
      const attempt=button(row,'Try it',()=>{dialog.close();use(p)},'play')
      attempt.disabled=!p.on
      if(p.own){
        button(row,'Share',()=>download(p),'download')
        const drop=button(row,'Delete',()=>{if(drop.dataset.sure){store.remove(p.id);open()}else{drop.dataset.sure='1';drop.lastChild.textContent='Really delete?'}},'trash-2')
      }
    }
    render()
  }
  function download({name,command,about,prompt}){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify({name,command,about,prompt},null,2)],{type:'application/json'}))
    a.download='nomi-plugin-'+command+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }
  function edit(from={}){
    modal(from.imported?'Check this plugin':'Make a plugin')
    if(from.imported)el('p','Read the instruction before you add it. It decides what the model is asked to do.',dialog)
    const field=(label,key,placeholder,tag='input')=>{const f=el(tag,'',el('label',label,dialog));f.value=typeof from[key]==='string'?from[key]:'';f.placeholder=placeholder;return f}
    const name=field('Name','name','Summary'),command=field('Command','command','summary'),about=field('What it does','about','Shortens a text to three points')
    const prompt=field('Instruction for the model. {text} is where your message goes.','prompt','Summarize the text below in three bullet points.\n\n{text}','textarea')
    const problem=el('p','',dialog);problem.role='alert';problem.hidden=true
    button(dialog,'Add plugin',()=>{
      try{const p=store.add({name:name.value,command:command.value,about:about.value,prompt:prompt.value});open();notice('Added. Type /'+p.command+' to use it.')}
      catch(error){problem.hidden=false;problem.textContent=error.message}
    },'check').className='primary'
    button(dialog,'Back',open,'arrow-left')
    render()
    name.focus()
  }
  function load(){
    const input=document.createElement('input')
    input.type='file';input.accept='.json,application/json'
    input.onchange=async()=>{
      try{
        const file=input.files[0]
        if(!file)return
        if(file.size>20000)throw Error()
        const data=JSON.parse(await file.text())
        if(!data||typeof data!=='object'||Array.isArray(data))throw Error()
        edit({name:data.name,command:data.command,about:data.about,prompt:data.prompt,imported:true})
      }catch{notice('This is not a Nomi plugin file.')}
    }
    input.click()
  }
  return {open}
}

/** Suggestions while a "/command" is being typed. */
export function slashMenu({store,input,box,render,update}){
  let items=[],at=0
  const hide=()=>{box.hidden=true;input.removeAttribute('aria-activedescendant')}
  function pick(i){const p=items[i];if(!p)return;input.value='/'+p.command+' ';hide();update();input.focus()}
  function mark(){[...box.children].forEach((b,i)=>b.setAttribute('aria-selected',String(i===at)));box.children[at]?.scrollIntoView({block:'nearest'});input.setAttribute('aria-activedescendant','slash-'+at)}
  function draw(){
    const m=/^\/([a-z0-9-]*)$/i.exec(input.value)
    items=m?store.list().filter(p=>p.on&&(p.command.startsWith(m[1].toLowerCase())||p.name.toLowerCase().startsWith(m[1].toLowerCase()))):[]
    if(!items.length)return hide()
    at=0;box.hidden=false
    box.replaceChildren(...items.map((p,i)=>{
      const row=document.createElement('button')
      row.id='slash-'+i;row.type='button';row.role='option';row.tabIndex=-1
      row.innerHTML='<i data-lucide="'+p.icon+'"></i>'
      const copy=document.createElement('span'),name=document.createElement('strong'),note=document.createElement('small')
      name.textContent='/'+p.command;note.textContent=p.about||p.name;copy.append(name,note);row.append(copy)
      row.onmousedown=e=>e.preventDefault()
      row.onclick=()=>pick(i)
      return row
    }))
    render(box);mark()
  }
  input.addEventListener('input',draw)
  input.addEventListener('blur',()=>setTimeout(hide,120))
  // Runs before the page's own Enter and Escape handling.
  input.addEventListener('keydown',e=>{
    if(box.hidden||e.isComposing)return
    if(e.key==='ArrowDown'||e.key==='ArrowUp')at=(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length
    else if(e.key==='Enter'&&!e.shiftKey||e.key==='Tab')pick(at)
    else if(e.key==='Escape')hide()
    else return
    e.preventDefault();e.stopImmediatePropagation()
    if(!box.hidden)mark()
  },true)
  return {hide}
}
