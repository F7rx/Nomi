// Recognizes what a text is, so the page can offer the right next steps and layout.
// Plain rules, no model: it has to be instant and predictable.
const codeSigns=[
  ['python',/^\s*(?:def \w+\(.*\).*:|class \w+.*:|from [\w.]+ import |import \w+(?:\.\w+)*\s*$|if __name__ ==|print\(.+\)$)/m],
  ['html',/<(?:!doctype html|html|head|body|div|span|section|svg|table|button)\b[^>]*>/i],
  ['sql',/^\s*(?:select\s[\s\S]+?\sfrom\s|insert into\s|create (?:table|view|index)\s|update \w+ set\s|delete from\s|alter table\s)/im],
  ['java',/\bpublic (?:static |final |class |void )|System\.out\.print/],
  ['csharp',/^\s*using [\w.]+;|\bnamespace [\w.]+|Console\.Write/m],
  ['cpp',/^\s*#include\s*[<"]|\bstd::/m],
  ['go',/^package \w+$|^func (?:\(\w+ \*?\w+\) )?\w+\(/m],
  ['rust',/\bfn \w+\(.*\)(?: -> .+)? \{|\blet mut |println!\(/],
  ['php',/<\?php|\$\w+\s*=.*;$/m],
  ['bash',/^#!\/|^\s*(?:sudo |npm |npx |git |pip |cd |docker |curl )\S/m],
  ['css',/^[^{}\n]*[.#\w-][^{}\n]*\{\s*[\w-]+\s*:[^{}]+;/m],
  ['javascript',/\b(?:const|let|var) \w+\s*=|=>\s*[{(\w]|\bfunction\s*\w*\(|console\.log\(|\brequire\(|^\s*(?:import|export) .+(?:from|\{)/m]
]
const rowsOf=text=>text.trim().split('\n').filter(line=>line.trim())
/** The separator of a table in plain text, or null. */
function separator(lines){
  if(lines.length<3)return null
  for(const mark of ['\t',',',';','|']){
    const widths=lines.slice(0,12).map(l=>l.split(mark).length)
    // Commas also appear in sentences, so a comma table needs short cells.
    if(widths[0]>1&&widths.every(w=>w===widths[0])&&(mark!==','||lines.slice(0,12).every(l=>l.split(mark).every(c=>c.trim().length<60&&!/[.!?]\s/.test(c)))))return mark
  }
  return null
}
export function describe(text){
  const value=String(text??'').trim()
  if(!value)return {kind:'empty'}
  const fence=/^```([\w+#-]*)\s*\n[\s\S]*?(?:```\s*)?$/.exec(value)
  if(fence)return {kind:'code',language:fence[1]||undefined}
  if(/^[[{]/.test(value))try{JSON.parse(value);return {kind:'json',language:'json'}}catch{}
  const lines=rowsOf(value)
  if(/^\s*traceback \(most recent call last\)|^\s*(?:\w+(?:error|exception)):|^\s+at .+[:(]\d+/im.test(value)&&value.length<20000)return {kind:'error'}
  const mark=separator(lines)
  if(mark)return {kind:'table',separator:mark,rows:lines.length}
  if(/^https?:\/\/\S+$/i.test(value))return {kind:'link'}
  for(const [language,sign] of codeSigns)if(sign.test(value)&&(lines.length>1||/[;{}()=<>]/.test(value))&&(lines.length>1||value.length<400&&!/[.?!]$/.test(value)))return {kind:'code',language}
  if(/^(?:from|to|subject|objet|de|à)\s*:|^(?:dear|hello|hi|bonjour|cher|chère) [\p{L} .]+,\s*$/imu.test(value)&&lines.length>2)return {kind:'email'}
  if(value.length>700||lines.length>12)return {kind:'long',words:value.split(/\s+/).length}
  return {kind:'text'}
}
const steps={
  code:[['Explain it','Explain what this code does, step by step.','book-open'],['Find problems','Find bugs and risky parts in this code. Show the corrected code.','bug'],['Improve it','Rewrite this code so it is easier to read. Keep the behaviour the same.','wand'],['Add tests','Write tests for this code.','flask-conical']],
  error:[['Explain the error','Explain this error in simple words and tell me how to fix it.','circle-help'],['Fix it','What is the most likely cause, and which code change fixes it?','wrench']],
  json:[['Explain it','Describe the structure of this JSON.','braces'],['Make a table','Turn this JSON into a table.','table'],['Check it','Look for missing or inconsistent values in this JSON.','list-checks']],
  table:[['Summarize','Summarize what this table shows in three points.','list'],['Show as a table','Show this data as a table, sorted by the most important column.','table'],['Find patterns','Which values stand out, and what could explain them?','chart-line']],
  email:[['Reply','Write a short, polite reply to this message.','reply'],['Make it shorter','Rewrite this message so it is shorter and clearer.','scissors'],['Check the tone','How does this message sound to the reader? Suggest a friendlier version.','message-circle']],
  long:[['Summarize','Summarize this in five points.','list'],['Key points','List the key facts, names, dates and numbers.','list-checks'],['Simplify','Explain this in simple words.','baby'],['Translate','Translate this to English.','languages']],
  document:[['Summarize','Summarize this document in five points.','list'],['Key facts','List the key facts, names, dates and numbers in this document.','list-checks'],['Ask me about it','Ask me five questions about this document, one at a time.','circle-help']],
  image:[['Describe it','What can you see in this picture?','eye'],['Read the text','Write down the text in this picture.','scan-text'],['Explain it','Explain what this picture shows and why it matters.','book-open']]
}
/** Up to four next steps for a draft: [label, instruction, icon]. */
export function nextSteps(kind){return steps[kind]??[]}

/** The main shape of an answer. It decides the width and the actions below it. */
export function shapeOf(markdown){
  const text=String(markdown??'')
  const fenced=(text.match(/```[\s\S]*?(?:```|$)/g)??[]).join('')
  if(/^\s*\|.+\|\s*\n\s*\|[\s:|-]+\|/m.test(text.replace(/```[\s\S]*?(?:```|$)/g,'')))return 'table'
  if(fenced.length>40)return 'code'
  if(text.length>1800)return 'long'
  return 'text'
}
/** Cells of an HTML table as CSV that spreadsheets open correctly. */
export function toCsv(rows){
  return rows.map(row=>row.map(cell=>{
    let value=String(cell).trim()
    // A spreadsheet would run a cell that starts like a formula.
    if(/^[=@]|^[+-](?![\d.,\s]*%?$)/.test(value))value="'"+value
    return /[",\n;]/.test(value)?'"'+value.replaceAll('"','""')+'"':value
  }).join(',')).join('\r\n')
}
const endings={javascript:'js',typescript:'ts',python:'py',csharp:'cs',cpp:'cpp',c:'c',java:'java',html:'html',xml:'xml',css:'css',scss:'scss',json:'json',yaml:'yml',bash:'sh',shell:'sh',powershell:'ps1',sql:'sql',go:'go',rust:'rs',ruby:'rb',php:'php',markdown:'md',kotlin:'kt',swift:'swift',r:'r',lua:'lua',ini:'ini',diff:'diff'}
const aliases={js:'javascript',jsx:'javascript',ts:'typescript',tsx:'typescript',py:'python',cs:'csharp','c#':'csharp','c++':'cpp',sh:'bash',zsh:'bash',console:'bash',yml:'yaml',rb:'ruby',rs:'rust',md:'markdown',htm:'html',golang:'go',ps1:'powershell',kt:'kotlin'}
const titles={javascript:'JavaScript',typescript:'TypeScript',csharp:'C#',cpp:'C++',c:'C',html:'HTML',css:'CSS',json:'JSON',yaml:'YAML',sql:'SQL',php:'PHP',xml:'XML',scss:'SCSS',powershell:'PowerShell',ini:'INI'}
export const languageId=name=>aliases[name?.toLowerCase()]??(name?.toLowerCase()||'')
export const languageTitle=id=>titles[id]??(id?id[0].toUpperCase()+id.slice(1):'Text')
export const fileName=id=>'nomi.'+(endings[id]??'txt')
