const prefix=/^hey[\s,.-]+(?:nomi|nomie|no[ -]?me|know[ -]?me|naomi)(?=$|[\s,.!?:;—-])[\s,.!?:;—-]*/iu

// Only a leading wake phrase can arm a turn. Never retain ambient transcripts.
export function question(text,armed=false){
  const value=text.trim()
  if(/^nomi[.!?,]*$/iu.test(value))return ''
  const match=prefix.exec(value)
  if(!match&&!armed)return null
  return value.slice(match?.[0].length||0).trim()
}

export async function pack(Recognition,lang,install=false){
  if(!Recognition?.available||!('processLocally' in new Recognition()))return 'unsupported'
  const options={langs:[lang],processLocally:true}
  if(install&&Recognition.install)await Recognition.install(options)
  return Recognition.available(options)
}

const normalize=s=>s.toLowerCase().replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const stopWords=/^(?:(?:please|nomi) )?(?:stop|pause|wait|hold on|one second|quiet|enough|stop talking|stop speaking|be quiet|arrête|attends|توقف)(?: please| nomi)?$/u
export function pauseRequest(text){return stopWords.test(normalize(text))}

// Ignore words that the speakers may be feeding back to the microphone.
// Never put any ambient or interim results into the transcript.
export function distinctSpeech(line,output,final){
  const s=normalize(line)
  if(!s||/^(?:um+|uh+|hm+|mm+|mhm|huh)$/u.test(s))return false
  const spoken=' '+normalize(output)+' '
  if(spoken.includes(' '+s+' '))return false
  if(prefix.test(line)||/^nomi$/u.test(s))return true
  if(final&&/^(?:why|what|how|when|where|repeat|continue|pourquoi|comment|ماذا)$/u.test(s))return true
  if(pauseRequest(s)||/^(?:stop|wait|pause|hold on|actually|no|thats all|stop listening)\b/.test(s))return true
  const words=s.split(' ')
  if(words.length<(final?2:3))return false
  const novel=words.filter(w=>!spoken.includes(' '+w+' ')).length
  return novel>=2&&novel/words.length>=.45
}

export function wakeLoop({Recognition,allowed,status,submit,fail,acknowledge,interrupt,followSeconds=()=>8,delay=setTimeout,cancel=clearTimeout,now=()=>performance.now()}){
  let enabled=false,lang,rec,retry,deadline,armed=false,rapid=0
  let cue,cueDelay,awaitingStart=false
  let follow=false,expires=0,tick
  let watching=false,cutIn=false,output='',echoUntil=0
  const available=()=>allowed(watching||cutIn)
  function armTimer(ms){
    cancel(deadline)
    expires=now()+ms
    deadline=delay(standby,ms)
  }
  function monitor(sentence){
    if(!enabled||!interrupt||!allowed(true)||cutIn)return
    if(!watching){clear();watching=true}
    output=(output+' '+sentence).slice(-1100)
    sync()
  }
  function clear(){
    cancel(cueDelay)
    cueDelay=undefined
    awaitingStart=false
    const oldCue=cue
    cue=null
    oldCue?.stop()
    cancel(tick)
    tick=undefined
    follow=watching=cutIn=false
    output=''
    echoUntil=expires=0
    cancel(retry)
    cancel(deadline)
    retry=deadline=undefined
    armed=false
    const old=rec
    rec=null
    old?.abort()
  }
  function disable(){
    enabled=false
    clear()
    status('Off')
  }
  function error(reason){
    disable()
    fail(reason)
  }
  function schedule(ms){
    cancel(retry)
    retry=delay(()=>{retry=undefined;sync()},ms)
  }
  function standby(){
    clear()
    if(enabled){
      status('Resetting')
      schedule(200)
    }
  }
  function countdown(){
    if(!enabled||!follow)return
    const seconds=Math.ceil((expires-now())/1000)
    if(seconds<=0)return standby()
    status('Follow-up',seconds)
    tick=delay(countdown,1000)
  }
  function followUp(){
    if(!enabled||!allowed())return
    if(watching&&rec){
      watching=false
      echoUntil=now()+1500
      follow=armed=true
      armTimer(1000*followSeconds())
      countdown()
      return
    }
    clear()
    follow=true
    status('Get ready')
    // Leave a brief gap for the speaker output to decay.
    schedule(450)
  }
  function arm(){
    status('Ask now')
    armTimer(8000)
  }
  function confirmWake(engine){
    cueDelay=undefined
    if(!enabled||!armed||follow||!allowed())return sync()
    if(rec!==engine)return
    let clip
    try{clip=acknowledge()}catch{return}
    if(!clip)return
    cue=clip
    cancel(deadline)
    expires=0
    rec=null
    engine.abort()
    status('Mhm?')
    function resume(){
      if(cue!==clip)return
      cancel(deadline)
      cue=null
      clip.stop()
      awaitingStart=true
      schedule(100)
    }
    deadline=delay(resume,1400)
    clip.done.then(resume,resume)
  }
  function sync(){
    if(!enabled)return
    if(!available()){
      clear()
      status('Paused')
      return
    }
    if(rec||cue||retry!==undefined)return
    try{
      const engine=rec=new Recognition()
      engine.processLocally=true
      if(engine.processLocally!==true)return error('Local recognition unavailable.')
      engine.lang=lang
      engine.continuous=true
      engine.interimResults=true
      let next=0
      const start=Date.now()
      engine.onstart=()=>{
        if(rec!==engine)return
        if(!available())return sync()
        if(watching){status('Speaking');return}
        if(follow){
          if(!expires){
            armTimer(1000*followSeconds())
          }
          armed=true
          cancel(tick)
          countdown()
        }else if(awaitingStart){
          awaitingStart=false
          arm()
        }else status(armed?'Ask now':'Listening')
      }
      engine.onresult=e=>{
        if(rec!==engine)return
        if(!available())return sync()
        if(expires&&now()>=expires)return standby()
        for(let i=Math.max(next,e.resultIndex);i<e.results.length;i++){
          const line=e.results[i]
          const raw=line[0].transcript.trim()
          if(line.isFinal)next=i+1
          if(watching||now()<echoUntil){
            if(!distinctSpeech(raw,output,line.isFinal))continue
            if(watching){
              watching=false
              cutIn=armed=true
              armTimer(12000)
              status('Ask now')
              interrupt()
              if(rec!==engine||!available())return sync()
            }
            echoUntil=0
          }
          if(!line.isFinal){
            if(armed&&raw){
              cancel(cueDelay)
              cancel(tick)
              armTimer(Math.max(8000,expires-now()))
              status('Hearing')
            }
            continue
          }
          const text=question(raw,armed)
          if(text===null)continue
          if(!text){
            if(!armed){
              armed=true
              arm()
              if(acknowledge)cueDelay=delay(()=>confirmWake(engine),120)
            }
            continue
          }
          clear()
          status('Paused')
          schedule(700)
          submit(text)
          return
        }
      }
      engine.onerror=e=>{
        if(rec!==engine||e.error==='no-speech')return
        error(e.error==='not-allowed'?'Allow microphone access for this site.':'Local speech stopped ('+e.error+').')
      }
      engine.onend=()=>{
        if(rec!==engine)return
        rec=null
        rapid=Date.now()-start<1000?rapid+1:0
        if(rapid>=3)return error('Microphone stopped repeatedly. Check your input device.')
        schedule(300)
      }
      status(watching?'Speaking':follow?'Get ready':armed?'Ask now':'Starting')
      engine.start()
    }catch{error('Unable to start local speech recognition.')}
  }
  return {sync,disable,followUp,standby,monitor,get monitoring(){return watching},get armed(){return armed||follow},get enabled(){return enabled},enable(locale){
    clear()
    lang=locale
    rapid=0
    enabled=true
    sync()
  }}
}

export function practiceWake(Recognition,lang,report){
  let rec,timer,finished=false
  function finish(message){
    if(finished)return
    finished=true
    clearTimeout(timer)
    rec?.abort()
    report(message,true)
  }
  try{
    rec=new Recognition()
    rec.processLocally=true
    if(rec.processLocally!==true)throw Error()
    rec.lang=lang
    rec.continuous=true
    rec.interimResults=false
    rec.onstart=()=>{if(!finished)report('Listening locally. Say “Hey Nomi”.',false)}
    rec.onresult=e=>{
      if(finished)return
      for(let i=e.resultIndex;i<e.results.length;i++){
        if(!e.results[i].isFinal)continue
        if(question(e.results[i][0].transcript)!==null)return finish('Wake phrase detected. Nothing was sent.')
        report('Heard speech. Try saying “Hey Nomi” again.',false)
      }
    }
    rec.onerror=e=>finish('Speech test stopped ('+e.error+'). Check microphone permissions.')
    rec.onend=()=>finish('No wake phrase detected. Try again.')
    timer=setTimeout(()=>finish('Test finished. Try a quieter room or check your input device.'),12000)
    rec.start()
  }catch{finish('Local recognition could not start.')}
  return ()=>finish('Test stopped.')
}
