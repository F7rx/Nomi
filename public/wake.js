const prefix=/^(?:hey|hé|salut|هاي|هي|يا)[\s,،.-]+(?:nomi|nomie|no[ -]?me|know[ -]?me|naomi|نومي|نومى)(?=$|[\s,،.!?:;؟–—])[\s,،.!?:;؟–—]*/iu

// Only a leading wake phrase can arm a turn. Never retain ambient transcripts.
export function question(text,armed=false){
  const value=text.trim()
  if(/^(?:nomi|نومي)[.!?,؟،]*$/iu.test(value))return ''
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

const normalize=s=>s.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/gu,'').replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const stopWords=/^(?:(?:please|nomi) )?(?:stop|pause|wait|hold on|one second|quiet|enough|stop talking|stop speaking|be quiet|arrête|arrete|attends|وقف|حبس|تسنى|انتظر|باراكا|توقف)(?: please| nomi)?$/u
export function pauseRequest(text){return stopWords.test(normalize(text))}

// Whisper mishears a quiet echo: “student card” comes back as “students”. Count such
// near matches as Nomi's own words, not as something new.
function echoed(word,spoken){
  return spoken.some(s=>{
    if(s===word)return true
    let same=0
    while(same<word.length&&word[same]===s[same])same++
    return same>=4&&Math.max(s.length,word.length)-same<=3||word.length>5&&s.endsWith(word)
  })
}

const isEcho=(line,output)=>{
  const words=normalize(line).split(' ').filter(w=>w.length>2),spoken=normalize(output).split(' ')
  return words.length>0&&words.filter(w=>echoed(w,spoken)).length>=words.length/2
}

// Ignore words that the speakers may be feeding back to the microphone.
// Never put any ambient or interim results into the transcript.
export function distinctSpeech(line,output,final){
  const s=normalize(line)
  if(!s||/^(?:um+|uh+|hm+|mm+|mhm|huh)$/u.test(s))return false
  const spoken=' '+normalize(output)+' '
  // A deliberate stop command takes precedence over a word in a long reply.
  if(pauseRequest(s)&&(final||!spoken.includes(' '+s+' ')))return true
  if(spoken.includes(' '+s+' '))return false
  if(prefix.test(line)||/^nomi$/u.test(s))return true
  if(final&&/^(?:why|what|how|when|where|repeat|continue|pourquoi|comment|répète|ماذا|علاش|شنو|كيفاش|عاود|صافي|ماذا)$/u.test(s))return true
  if(pauseRequest(s)||/^(?:stop|wait|pause|hold on|thats all|stop listening)\b/.test(s))return true
  const words=s.split(' '),heard=spoken.trim().split(' ')
  const novel=words.filter(w=>!echoed(w,heard)).length
  if(/^(?:actually|no)\b/.test(s)&&(novel>=2||novel&&words.length<3))return true
  if(final&&/^(?:repeat that|repeat the answer|never ?mind|cancel|thank you|thanks)$/.test(s))return true
  // Questions and follow-ups may share most of their words with the answer.
  if(final&&novel&&words.length>2&&/^(?:and (?:in|for|what|how|if)|(?:can|could|do) (?:you|i|we)|make (?:it|that)|where|what|when|how|why|i (?:want|need)|is my)\b/.test(s))return true
  if(final&&/^(?:order )?(?:number )?\d{4}$/.test(s))return true
  if(words.length===2&&/^(?:what|how|why|when|where|which|change|explain|quel|quelle|comment|واش|شنو|كيفاش|علاش) /u.test(s))return true
  if(words.length<(final?2:3))return false
  return novel>=2&&(words.length>3||!final?novel/words.length>=.45:novel===words.length)
}

// For push-to-talk conversations the user may opt into local Whisper during
// playback. Freeze playback when a voice starts. Continue it only when that was
// an echo or no question at all.
// With loud speakers the microphone hears Nomi too. Once that is confirmed twice,
// only a louder voice freezes playback at once. A quieter one still cuts in after its
// words are recognized, and proves that the level was too high.
let echoLevel=0,echoes=[]
export function watchReply({record,allowed,hold,interrupt,finished,fail}){
  let capture,output='',active=false,ended=false,closed=false
  function cancel(){
    if(closed)return
    closed=true
    capture?.abort()
    capture=null
    hold(false)
  }
  function next(){
    if(closed||!allowed())return cancel()
    const current=capture=record({
      onSpeech(){
        if(closed||current!==capture)return
        if(!allowed())return cancel()
        active=true
        if(!echoLevel)hold(true)
      },
      onLevel(loudness){
        if(!closed&&current===capture&&active&&echoLevel&&loudness>=echoLevel)hold(true)
      },
      onText(text,ms,details){
        if(closed||current!==capture)return
        if(!allowed())return cancel()
        if(!distinctSpeech(text,output,true)){
          if(details?.loudness&&isEcho(text,output)){
            echoes=[...echoes,details.loudness].slice(-6)
            if(echoes.length>1)echoLevel=Math.min(.2,Math.max(...echoes)*1.25)
          }
          return reset()
        }
        if(details?.loudness<echoLevel){echoLevel=0;echoes=[]}
        cancel()
        interrupt(text,ms)
      },
      onError(message){
        if(closed||current!==capture)return
        if(/^(?:No clear speech|The recording is too short)/.test(message))return reset()
        cancel()
        fail(message)
        if(ended)finished()
      }
    })
  }
  function reset(){
    active=false
    hold(false)
    if(ended){cancel();finished()}
    else next()
  }
  return {
    cancel,
    add(text){
      output=(output+' '+text).slice(-1100)
      if(!capture&&!closed)next()
    },
    finish(){
      ended=true
      if(active&&!closed)return true
      cancel()
      return false
    }
  }
}

// In Arabic mode only the wake phrase uses the browser pack. Start a fresh
// recording after the cue, never upload standby microphone audio to Whisper.
export function whisperTurn(record,source,monitoring=false){
  let capture,closed=false
  return {
    start(){
      const engine=this
      capture=record({...source,interrupting:monitoring,
        onPhase(){
          if(!closed&&capture.label==='Listening')engine.onstart()
          if(!closed&&capture.label==='Transcribing')engine.onprocessing?.()
        },
        onSpeech(){if(!closed)engine.onspeechstart?.()},
        onText(text,ms){
          if(closed)return
          engine.onresult({resultIndex:0,results:[{0:{transcript:text},isFinal:true}]},ms)
          if(!closed)engine.onend()
        },
        onError(message){
          if(closed)return
          if(message.startsWith('No clear speech'))engine.onend()
          else engine.onerror({error:'whisper',message})
        }
      })
    },
    abort(){closed=true;capture?.abort()}
  }
}

export function wakeLoop({Recognition,allowed,status,submit,fail,acknowledge,interrupt,followSeconds=()=>8,delay=setTimeout,cancel=clearTimeout,now=()=>performance.now()}){
  let enabled=false,lang,turnFactory,rec,retry,deadline,armed=false,rapid=0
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
    output=(output+' '+sentence).trim().slice(-1100)
    if(rec&&sentence)status('Speaking')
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
  function beginTurn(engine){
    if(!turnFactory||rec!==engine)return
    rec=null
    engine.abort()
    awaitingStart=true
    schedule(80)
  }
  function confirmWake(engine){
    cueDelay=undefined
    if(!enabled||!armed||follow||!allowed())return sync()
    if(rec!==engine)return
    let clip
    try{clip=acknowledge?.()}catch{}
    if(!clip)return beginTurn(engine)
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
      const localTurn=turnFactory&&(armed||watching||follow||awaitingStart||cutIn)
      const engine=rec=localTurn?turnFactory(watching):new Recognition()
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
        if(watching){status(output?'Speaking':'Thinking');return}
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
      if(localTurn){
        engine.onspeechstart=()=>{
          if(rec!==engine||!available()||watching)return
          cancel(tick)
          armTimer(35000)
          status('Hearing')
        }
        engine.onprocessing=()=>{
          if(rec!==engine||!available()||watching)return
          cancel(tick)
          armTimer(30000)
          status('Transcribing')
        }
      }
      engine.onresult=(e,ms)=>{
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
          if(turnFactory&&!localTurn){
            if(question(raw)===null)continue
            armed=true
            arm()
            confirmWake(engine)
            return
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
          submit(text,ms)
          return
        }
      }
      engine.onerror=e=>{
        if(rec!==engine||e.error==='no-speech')return
        if(e.error==='whisper')return error(e.message)
        error(e.error==='not-allowed'?'Allow microphone access for this site.':'Local speech stopped ('+e.error+').')
      }
      engine.onend=()=>{
        if(rec!==engine)return
        rec=null
        rapid=Date.now()-start<1000?rapid+1:0
        if(rapid>=3)return error('Microphone stopped repeatedly. Check your input device.')
        schedule(300)
      }
      status(watching?(output?'Speaking':'Thinking'):follow?'Get ready':armed?'Ask now':'Starting')
      engine.start()
    }catch{error('Unable to start local speech recognition.')}
  }
  return {sync,disable,followUp,standby,monitor,get monitoring(){return watching},get armed(){return armed||follow},get enabled(){return enabled},enable(locale,factory=null){
    clear()
    turnFactory=factory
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
