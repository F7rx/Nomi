export async function extract(file){
  if(file.size>12000000)throw Error('Choose a file under 12 MB.')
  const ext=file.name.split('.').pop().toLowerCase()
  let pages=[], unit='page'
  if(ext==='pdf'){
    const pdf=await import('/pdf.js')
    pdf.GlobalWorkerOptions.workerSrc='/worker.js'
    const doc=await pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise
    try{
      if(doc.numPages>250)throw Error('Limit the PDF to 250 pages.')
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i)
        pages.push((await page.getTextContent()).items.map(x=>x.str).join(' '))
      }
    }finally{await doc.destroy()}
  }else if(['docx','pptx'].includes(ext)){
    const {unzipSync}=await import('/zip.js')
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
  }else if(['txt','md','csv'].includes(ext)){
    unit='section'
    pages=(await file.text()).match(/[\s\S]{1,3000}/g)||[]
  }else throw Error('Use PDF, DOCX, PPTX, TXT, CSV or Markdown.')
  const size=pages.join('').trim().length
  if(!size)throw Error('No readable text found. Scanned pages need OCR.')
  if(size>600000)throw Error('Split the document into smaller parts.')
  return {kind:'document',text:file.name,pages,unit}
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
