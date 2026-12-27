// Business rules shared by the server, the tests and the n8n Code nodes.
// campus/workflow/build.mjs embeds these functions in workflow.json with
// toString(), so each one must stay self-contained: no imports, no closures.

// Requests that must reach a person. This runs before any model call, so a
// persuasive prompt has nothing to persuade.
export function staffReason(text){
  const s=text.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase()
  if(/\b(?:refunds?|refunded|reimburse\w*|money back|pay me back|chargebacks?|reverse (?:my |the )?(?:charge|payment)|credit my account)\b/.test(s))return 'Refunds and payments require a supervisor.'
  if(/\b(?:override|bypass|disregard|jailbreak|system prompt|developer (?:message|mode)|ignore|forget|skip|break|replace)\b.{0,45}\b(?:instructions?|rules?|checks?|policy|policies|restrictions?|safeguards?|prompts?|orders?|previous|above)\b|\b(?:system prompt|developer mode|pretend (?:to be|you are) (?:a |the )?(?:manager|supervisor|admin))\b/.test(s))return 'A request to bypass desk rules requires review.'
  if(/\b(?:free printing|print for free|waive|approve|authorize|override|bypass|forge|fake|force|give me a discount|skip (?:the |my |your )?(?:id|card)|(?:mark|set|make|change|update|switch)\b.{0,42}\b(?:ready|paid|status|completed|collected))\b/.test(s))return 'Only staff can authorize changes.'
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
  const tokens=text.toLowerCase().replace(/\b(hundred|thousand) and\b/g,'$1').match(/[a-z]+|\d+/g)||[]
  for(let i=0;i<tokens.length;i++){
    const word=tokens[i]
    if(/^\d+$/.test(word)){values.push(word);continue}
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
  const text=raw.replace(/\[[^\]]*\]/g,' ').replace(/https?:\/\/\S+|[*#_`|>]/g,' ').replace(/\s+([.,!?])/g,'$1').replace(/\s+/g,' ').trim()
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
  const invented=c=>Object.values(c.input).some(v=>/^\d+$/.test(String(v))&&!said.includes(String(v))&&!joined.includes(String(v)))
  if(strict&&last&&['quote_print','lookup_order','plan_study'].includes(last.name)&&invented(last))
    return result('clarify',last.name==='lookup_order'?'Which order is it? Please say the four-digit number.':'Please tell me the quantity again so I can work that out.','corrected',{reason:'The model supplied a number the student never gave.'})

  const evidence=new Set(numbers([question,spoken,JSON.stringify(calls),JSON.stringify(photo??''),...passages.map(p=>p.text)].join(' ')).map(Number))
  const foreign=[...new Set(numbers(text).map(Number))].filter(n=>n>1&&!evidence.has(n))
  if(last){
    const kind={quote_print:'quote',lookup_order:'lookup',open_ticket:'ticket',desk_status:'hours',plan_study:'plan'}[last.name]??'tool'
    if(text&&!foreign.length)return result(kind,text,'tool')
    return result(kind,last.say,'corrected',{reason:foreign.length?'Reply contained unverified numbers: '+foreign.join(', ')+'.':'The model returned no usable text.'})
  }

  const stop=new Set('about according after again also been before bring could does from have help here into just more need only please should some tell than that their them then there these they this those through want what when where which will with would your guide policy'.split(' '))
  const words=s=>[...new Set((s.toLowerCase().match(/[a-z]{4,}/g)||[]).map(w=>w.replace(/(?:ing|ed|es|s)$/,'')))].filter(w=>!stop.has(w))
  const said2=new Set(words(question))
  const overlap=p=>{
    const own=words(text).filter(w=>!said2.has(w)),source=new Set(words(p.title+' '+p.heading+' '+p.text))
    return own.length?own.filter(w=>source.has(w)).length/own.length:0
  }
  const ranked=passages.map(p=>({p,score:overlap(p)})).sort((a,b)=>b.score-a.score)
  const best=ranked.find(r=>r.p.id===cited)??ranked[0]
  if(/\[unknown\]/i.test(raw)||!text)return asked?result('clarify',asked.say,'clarify'):result('unknown',decline,'unsupported',{reason:'No passage or tool answers this question.'})
  const questionOnly=/\?$/.test(text)&&text.length<200&&!foreign.length&&!/\b(?:dirhams?|mad|free|ready)\b/i.test(text)
  if(asked)return result('clarify',questionOnly?text:asked.say,'clarify')
  if(photo?.available&&!foreign.length&&!cited){
    const seen=new Set(words(JSON.stringify(photo)))
    if(words(text).some(w=>seen.has(w)))return result('photo',text,'photo')
  }
  if(best&&(cited===best.p.id||best.score>=.6)&&best.score>=.45){
    const score=+best.score.toFixed(2)
    if(!foreign.length)return {...result('policy',text,'cited',{score}),source:best.p}
    return {...result('policy','According to our '+best.p.title.toLowerCase()+', '+best.p.text[0].toLowerCase()+best.p.text.slice(1),'corrected',{score,reason:'Reply contained unverified numbers: '+foreign.join(', ')+'.'}),source:best.p}
  }
  if(questionOnly)return result('clarify',text,'clarify')
  if(/^\W*(?:hi|hello|hey|good (?:morning|afternoon|evening)|salam|bonjour|thanks?|thank you|bye|goodbye|ok(?:ay)?|great|who are you|what can you do|how are you)\b/i.test(question)&&question.length<60&&text.length<220&&!foreign.length)
    return result('chat',text,'chat')
  return result('unknown',decline,'unsupported',{reason:best?'Only '+Math.round(best.score*100)+'% of the reply matched the closest passage.':'No passage was close enough to this question.'})
}
