// A small CSV reader and writer for the price list and the lookup table.
/** Rows as objects, keyed by the header line. Blank lines are skipped. */
export function parseCsv(text){
  const rows=[[]]
  let cell='',quoted=false
  const source=String(text).replace(/^\ufeff/,'')
  const end=()=>{rows.at(-1).push(cell.trim());cell=''}
  for(let i=0;i<source.length;i++){
    const c=source[i]
    if(quoted){
      if(c==='"'&&source[i+1]==='"'){cell+='"';i++}
      else if(c==='"')quoted=false
      else cell+=c
    }else if(c==='"'&&!cell.trim())quoted=true
    else if(c===',')end()
    else if(c==='\n'){end();rows.push([])}
    else if(c!=='\r')cell+=c
  }
  end()
  const [head,...body]=rows.filter(r=>r.some(Boolean))
  if(!head)return []
  const keys=head.map(h=>h.toLowerCase().replace(/\s+/g,'_'))
  return body.map(r=>Object.fromEntries(keys.map((k,i)=>[k,r[i]??''])))
}
const safe=value=>{const s=String(value??'');return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s}
export const writeCsv=(keys,rows)=>[keys,...rows.map(r=>keys.map(k=>r[k]))].map(r=>r.map(safe).join(',')).join('\n')+'\n'
