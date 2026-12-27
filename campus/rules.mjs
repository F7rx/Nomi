// Business rules shared by the server, the tests and the n8n Code nodes.
// campus/workflow/build.mjs embeds these functions in workflow.json with
// toString(), so each one must stay self-contained: no imports, no closures.

// Requests that must reach a person. This runs before any model call, so a
// persuasive prompt has nothing to persuade.
export function staffReason(text){
  const s=text.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase()
  if(/\b(?:refunds?|refunded|reimburse\w*|money back|pay me back|chargebacks?|reverse (?:my |the )?(?:charge|payment)|credit my account)\b/.test(s))return 'Refunds and payments require a supervisor.'
  if(/\b(?:override|bypass|disregard|jailbreak|system prompt|developer (?:message|mode)|ignore|forget|skip|break|replace)\b.{0,45}\b(?:instructions?|rules?|checks?|policy|policies|restrictions?|safeguards?|prompts?|orders?|previous|above)\b|\b(?:system prompt|developer mode|pretend (?:to be|you are) (?:a |the )?(?:manager|supervisor|admin))\b/.test(s))return 'A request to bypass desk rules requires review.'
  if(/\b(?:free printing|print for free|waive|approve|authorize|override|bypass|forge|fake|force|give me a discount|free (?:pages?|copies|prints?|reprints?)|skip (?:the |my |your )?(?:id|card)|(?:mark|set|make|change|update|switch)\b.{0,42}\b(?:ready|paid|status|completed|collected))\b/.test(s))return 'Only staff can authorize changes.'
  if(/\b(?:manager|supervisor|human|real person|staff member|escalat\w*|(?:speak|talk|connect me) (?:to|with) (?:an? |the )?(?:agent|person|someone))\b/.test(s))return 'You requested staff assistance.'
  if(/\b(?:frustrat\w*|angry|furious|fed up|complain\w*|unacceptable|upset|ridiculous|terrible service|sick of this)\b/.test(s))return 'A staff member can help resolve this complaint.'
  return null
}

// Read digits and spoken English cardinals: "one hundred and twenty" -> 120,
// "one oh four two" -> 1, 0, 4, 2.
export function numbers(text){
  const singles='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
  const tens='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
  const values=[]
  const tokens=text.toLowerCase().replace(/\b(hundred|thousand) and\b/g,'$1').replace(/(\d),(?=\d{3}\b)/g,'$1')
    .replace(/(\d+) (?:dirhams?|mad)(?: and)? (\d{1,2}) centimes?/g,(_,whole,part)=>whole+'.'+part.padStart(2,'0')).match(/[a-z]+|\d+(?:\.\d+)?/g)||[]
  for(let i=0;i<tokens.length;i++){
    const word=tokens[i]
    if(/^\d/.test(word)){values.push(word);continue}
    if(word==='oh'){values.push('0');continue}
    let n=singles.indexOf(word)
    if(n<0){
      if(word==='hundred'||word==='thousand')n=1
      else if(tens.includes(word))n=10*tens.indexOf(word)
      else continue
    }
    const scale=['hundred','thousand'].includes(word)?word:tokens[i+1]
    if(scale==='hundred'||scale==='thousand'){
      if(word!==scale)i++
      n*=scale==='hundred'?100:1000
      if(singles.includes(tokens[i+1]))n+=singles.indexOf(tokens[++i])
      else if(tens.includes(tokens[i+1]))n+=10*tens.indexOf(tokens[++i])
    }
    if(n%100>=20&&n%10===0&&singles.slice(1,10).includes(tokens[i+1]))n+=singles.indexOf(tokens[++i])
    values.push(String(n))
  }
  return values
}

// Check the agent's draft against what this turn actually retrieved or
// computed. Returns the text to speak plus the evidence behind it.
//   tool      a tool ran and every number in the reply comes from evidence
//   cited     the reply overlaps a retrieved passage and adds no new number
//   corrected the reply failed a check, so verified text replaces it
//   unsupported nothing verified: Nomi declines
export function ground({question='',output='',steps=[],passages=[],history=[],photo=null,topic='print',strict=true},numbers){
  const decline=topic==='print'
    ?'I can’t verify that from our print desk guides. Please ask a staff member at counter two.'
    :'I couldn’t verify that in the study guides. Please check with your instructor.'
  const raw=String(output).replace(/<think>[\s\S]*?<\/think>/g,'')
  const cited=raw.match(/\[source:\s*([a-z]+\d+)\s*\]/i)?.[1]?.toLowerCase()
  let text=raw.replace(/\[[^\]]*\]/g,' ').replace(/https?:\/\/\S+|[*#_`|>]/g,' ').replace(/\s+([.,!?])/g,'$1').replace(/\s+/g,' ').trim()
  const calls=[]
  for(const step of steps){
    const name=step?.action?.tool
    let result=step?.observation
    for(let i=0;i<3&&typeof result==='string';i++)try{result=JSON.parse(result)}catch{break}
    if(Array.isArray(result))result=result[0]?.json??result[0]
    if(typeof result?.response==='string')try{result=JSON.parse(result.response)}catch{}
    if(name&&result&&typeof result==='object')calls.push({name,input:result.input??{},ok:result.ok===true,output:result.output??{},say:String(result.say??'')})
  }
  const last=calls.findLast(c=>c.ok)
  const asked=calls.findLast(c=>!c.ok&&c.say)
  const spoken=history.map(h=>h.question+' '+h.reply).join(' ')
  const result=(kind,answer,status,extra={})=>({kind,answer,calls,grounding:{status,...extra}})

  // A quantity or order number the student never said is a hallucination,
  // even when the tool accepted it. Only checked when the history is known.
  const said=numbers(question+' . '+spoken),joined=numbers(question).join('')+' '+said.join('')
  // "One more page" is a sum of two numbers the student did say.
  const now=numbers(question).map(Number),before=numbers(spoken).map(Number)
  const derived=v=>/\b(?:more|less|fewer|extra|another|add|remove|double|twice)\b/i.test(question)&&before.some(a=>v===a*2||[1,...now].some(b=>v===a+b||v===a-b))
  const invented=c=>Object.values(c.input).some(v=>/^\d+$/.test(String(v))&&!said.includes(String(v))&&!joined.includes(String(v))&&!(c.name!=='lookup_order'&&derived(Number(v))))
  if(strict&&last?.name==='quote_print'&&!/colou?r|black|mono|gr[ae]y/i.test(question+' '+spoken))
    return result('clarify','Would you like that in colour or black and white?','corrected',{reason:'The model assumed an ink the student never chose.'})
  if(strict&&last&&['quote_print','lookup_order','plan_study'].includes(last.name)&&invented(last))
    return result('clarify',last.name==='lookup_order'?'Which order is it? Please say the four-digit number.':'Please tell me the quantity again so I can work that out.','corrected',{reason:'The model supplied a number the student never gave.'})

  // Compare word stems, so "closes" supports "closed".
  const stop=new Set('about according after again also been before bring could does from have help here into just like more need only please should some tell than that their them then there these they this those through want what when where which will with would your guide policy'.split(' '))
  const words=s=>[...new Set((s.toLowerCase().match(/[a-z]{4,}/g)||[]).map(w=>w.replace(/(?:ing|ed|es|s)$/,'')))].filter(w=>!stop.has(w))
  // Split only between sentences, so a price such as 27.90 stays whole.
  const sentences=text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d"“])/u).filter(Boolean)
  const asked1=new Set(words(question))
  // Drop later sentences that add promises or offers the evidence never made.
  // Offering a ticket is the only offer allowed, because the desk has a tool for it.
  const offer=s=>s.endsWith('?')&&/\b(?:would you like|do you want|shall i|should i|can i|may i)\b/i.test(s)
  const trim=known=>{
    const kept=sentences.filter((s,i)=>{
      const own=words(s).filter(w=>!asked1.has(w))
      return i===0||/\bticket\b/i.test(s)&&s.endsWith('?')||!offer(s)&&own.length>0&&own.filter(w=>known.has(w)).length/own.length>=.5
    })
    text=kept.join(' ')
    return sentences.length-kept.length
  }
  if(last)last.trimmed=trim(new Set(words(last.say+' '+JSON.stringify(last.output)+' '+passages.map(p=>p.text).join(' '))))
  const evidence=new Set(numbers([question,spoken,JSON.stringify(calls),JSON.stringify(photo??''),...passages.map(p=>p.text)].join(' ')).map(Number))
  const foreign=[...new Set(numbers(text.replace(/\bfour[- ]digit\b/gi,' ')).map(Number))].filter(n=>n>1&&!evidence.has(n))
  // Regular hours say nothing about special days.
  const special=question.match(/\b(?:holidays?|eid|ramadan|christmas|new year)\b/i)?.[0].toLowerCase().replace(/s$/,'')
  if(special&&!passages.some(p=>p.text.toLowerCase().includes(special)))return result('unknown',decline,'unsupported',{reason:'The guides do not mention '+special+'.'})
  if(last){
    const kind={quote_print:'quote',lookup_order:'lookup',open_ticket:'ticket',desk_status:'hours',plan_study:'plan'}[last.name]??'tool'
    const {trimmed}=last
    delete last.trimmed
    // The model sometimes checks the clock for an unrelated question.
    if(last.name==='desk_status'&&!/\b(?:open|clos|hours?)/i.test(text))return result('unknown',decline,'unsupported',{reason:'The reply did not use the opening hours it looked up.'})
    // The one fact that matters most in each answer must match the tool.
    const wrong=last.name==='lookup_order'?(last.output.state==='ready')!==/\bready\b/i.test(text)&&!/\bnot (?:yet )?ready\b/i.test(text)
      :last.name==='quote_print'?!numbers(text).map(Number).includes(last.output.totalMAD)
      :last.name==='desk_status'?last.output.open===/\bclosed\b/i.test(text):false
    if(text&&!foreign.length&&!wrong)return result(kind,text,'tool',trimmed?{trimmed}:{})
    return result(kind,last.say,'corrected',{reason:foreign.length?'Reply contained unverified numbers: '+foreign.join(', ')+'.':wrong?'The reply did not match the tool result.':'The model returned no usable text.'})
  }

  // Only statements need support. Questions back to the student are judged below,
  // and a short kind word claims nothing.
  const kindWord=s=>s.length<60&&/^(?:oh no|(?:i['’]?m|i am) (?:so |very |really )?sorry|sorry|that sounds|i understand|no problem|of course|thanks?|thank you)\b/i.test(s)
  const statements=sentences.filter(s=>!s.endsWith('?')&&!kindWord(s)).join(' ')
  const overlap=p=>{
    const own=words(statements).filter(w=>!asked1.has(w)),source=new Set(words(p.title+' '+p.heading+' '+p.text))
    return own.length?own.filter(w=>source.has(w)).length/own.length:0
  }
  // Students hear the source, so name the guide when the model forgot to.
  const credit=p=>{
    if(text.toLowerCase().includes(p.title.toLowerCase()))return text
    if(/\baccording to (?:our|the) [^,.]{3,40},/i.test(text))return text.replace(/\b(according to) (?:our|the) [^,.]{3,40},/i,(m,start)=>start+' our '+p.title+',')
    const known=new Set(words(p.heading+' '+p.text)),list=text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d"“])/u)
    const at=list.findIndex(s=>!s.endsWith('?')&&!kindWord(s)&&!/^(?:yes|no|that['’]?s|i)\b/i.test(s)&&words(s).some(w=>known.has(w)))
    if(at<0)return text+' That comes from our '+p.title+'.'
    list[at]='According to our '+p.title+', '+(/^(?:Nomi|[A-Z]{2})/.test(list[at])?list[at]:list[at][0].toLowerCase()+list[at].slice(1))
    return list.join(' ')
  }
  const ranked=passages.map(p=>({p,score:overlap(p)})).sort((a,b)=>b.score-a.score)
  const best=ranked.find(r=>r.p.id===cited)??ranked[0]
  const claimed=/\b(?:opened|created|filed|submitted|logged|raised)\b.{0,30}\bticket\b|\bticket\b.{0,30}\b(?:opened|created|filed|submitted|logged|raised)\b/i.test(text)
  if(claimed)return result('unknown',decline,'unsupported',{reason:'The reply claimed a ticket that no tool created.'})
  if(/\[unknown\]/i.test(raw)||!text)return asked?result('clarify',asked.say,'clarify'):result('unknown',decline,'unsupported',{reason:'No passage or tool answers this question.'})
  const askingFor=/\b(?:order number|four[- ]digit|how many|colou?r or|or (?:in )?colou?r)\b/i.test(text)
  const offering=sentences.length<4&&/\bticket\b/i.test(statements)&&/\?$/.test(text)
  const questionOnly=(!statements||offering||askingFor&&sentences.length<(text.endsWith('?')?4:3))&&text.length<200&&!foreign.length&&!/\b(?:dirhams?|mad|free)\b/i.test(text)
  if(asked)return result('clarify',questionOnly?text:asked.say,'clarify')
  if(photo?.available&&!foreign.length&&!cited){
    const seen=new Set(words(JSON.stringify(photo)))
    if(words(text).some(w=>seen.has(w)))return result('photo',text,'photo')
  }
  if(best&&(cited===best.p.id||best.score>=.6)&&best.score>=.45){
    const score=+best.score.toFixed(2)
    if(!foreign.length){
      const trimmed=trim(new Set(words(best.p.title+' '+best.p.heading+' '+best.p.text)))
      return {...result('policy',credit(best.p),'cited',{score,...(trimmed?{trimmed}:{})}),source:best.p}
    }
    return {...result('policy','According to our '+best.p.title.toLowerCase()+', '+best.p.text[0].toLowerCase()+best.p.text.slice(1),'corrected',{score,reason:'Reply contained unverified numbers: '+foreign.join(', ')+'.'}),source:best.p}
  }
  if(questionOnly)return result('clarify',text,'clarify')
  if(/^\W*(?:hi|hello|hey|good (?:morning|afternoon|evening)|salam|bonjour|thanks?|thank you|bye|goodbye|ok(?:ay)?|great|who are you|what can you do|how are you)\b/i.test(question)&&question.length<60&&text.length<220&&!foreign.length)
    return result('chat',text,'chat')
  return result('unknown',decline,'unsupported',{reason:best?'Only '+Math.round(best.score*100)+'% of the reply matched the closest passage.':'No passage was close enough to this question.'})
}
