// Lets a person cut into Nomi's answer. The difficult part is telling a new question from
// the echo of Nomi's own voice in the microphone.
const prefix=/^(?:hey|hé|salut|هاي|هي|يا)[\s,،.-]+(?:nomi|nomie|no[ -]?me|know[ -]?me|naomi|jarvis|نومي|نومى)(?=$|[\s,،.!?:;؟–—])[\s,،.!?:;؟–—]*/iu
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
