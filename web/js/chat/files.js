// Reads the files a person attaches. Everything happens inside this page.
export const codeFiles=new Map(Object.entries({js:'javascript',mjs:'javascript',cjs:'javascript',jsx:'javascript',ts:'typescript',tsx:'typescript',py:'python',java:'java',c:'c',h:'c',cpp:'cpp',hpp:'cpp',cs:'csharp',go:'go',rs:'rust',rb:'ruby',php:'php',swift:'swift',kt:'kotlin',sql:'sql',sh:'bash',ps1:'powershell',html:'html',css:'css',scss:'scss',json:'json',xml:'xml',yml:'yaml',yaml:'yaml',toml:'ini',ini:'ini',r:'r',lua:'lua'}))
const plainFiles=['txt','md','csv','tsv','log','tex']
const isText=file=>{const ext=file.name.split('.').pop().toLowerCase();return codeFiles.has(ext)||plainFiles.includes(ext)}
/** For the file chooser. */
export const accepted=['.pdf','.docx','.pptx',...[...plainFiles,...codeFiles.keys()].map(e=>'.'+e)].join(',')

export async function extract(file){
  if(file.size>12000000)throw Error('Choose a file under 12 MB.')
  const ext=file.name.split('.').pop().toLowerCase()
  let pages=[], unit='page'
  if(ext==='pdf'){
    const pdf=await import('/vendor/pdf.js')
    pdf.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.js'
    const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
    try{
      if(doc.numPages>250)throw Error('Limit the PDF to 250 pages.')
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i)
        pages.push((await page.getTextContent()).items.map(x=>x.str).join(' '))
      }
    }finally{await doc.destroy()}
  }else if(['docx','pptx'].includes(ext)){
    const {unzipSync}=await import('/vendor/fflate.js')
    const ppt=ext==='pptx'
    const pattern=ppt?/^ppt\/slides\/slide\d+\.xml$/:/^word\/document\.xml$/
    let total=0
    const xml=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>{
      if(!pattern.test(f.name))return false
      total+=f.originalSize
      if(total>16000000)throw Error('Office document too large.')
      return true
    }})
    unit=ppt?'slide':'section'
    for(const key of Object.keys(xml).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))){
      const doc=new DOMParser().parseFromString(new TextDecoder().decode(xml[key]),'application/xml')
      const value=[...doc.getElementsByTagNameNS('*','p')].map(p=>p.textContent).join('\n')
      if(ppt)pages.push(value)
      else pages.push(...value.match(/[\s\S]{1,3000}/g)||[])
    }
  }else if(isText(file)){
    unit=codeFiles.has(ext)?'code':'section'
    const text=await file.text()
    if(text.includes('\0'))throw Error('This file is not text.')
    pages=[text.replaceAll('\r\n','\n')]
  }else throw Error('Use PDF, Word, PowerPoint, text, CSV or a code file.')
  const size=pages.join('').trim().length
  if(!size)throw Error('No readable text found. Scanned pages need OCR.')
  if(size>600000)throw Error('Split the document into smaller parts.')
  return {name:file.name,pages,unit,language:codeFiles.get(ext)??''}
}

export async function capture(file){
  let stream
  try{
    let source
    if(file)source=await createImageBitmap(file)
    else{
      stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false})
      source=document.createElement('video')
      source.srcObject=stream
      await source.play()
    }
    const width=source.videoWidth||source.width,height=source.videoHeight||source.height
    const scale=Math.min(1,1400/Math.max(width,height))
    const canvas=document.createElement('canvas')
    canvas.width=width*scale
    canvas.height=height*scale
    canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height)
    source.close?.()
    return canvas.toDataURL('image/jpeg',.82)
  }finally{stream?.getTracks().forEach(t=>t.stop())}
}

/** The text of a file as the model sees it. Code goes into a fenced block, pages keep their number. */
export function fileText({name,pages,unit,language}){
  if(unit==='code')return 'File '+name+'\n```'+language+'\n'+pages.join('\n').replaceAll('```','ʼʼʼ')+'\n```'
  return pages.map((p,i)=>'['+name+(pages.length>1?' · '+unit+' '+(i+1):'')+']\n'+p).join('\n')
}
/** Split a long file into passages, so only the parts that fit the question are sent. */
export function filePassages({name,pages,unit}){
  return pages.flatMap((page,i)=>{
    const parts=[]
    for(let n=0;n<page.length;n+=900)parts.push({label:name+(pages.length>1?' · '+unit+' '+(i+1):' · part '+(n/900+1)),text:page.slice(n,n+1050)})
    return parts
  })
}
