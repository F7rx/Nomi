// Decides whether a transcript starts with the wake phrase. Whisper writes names the way
// they sound ("Hey Nomi" becomes "Hey, Naomi" or "Hey know me"), so the comparison is
// between sounds, not letters.

/** A rough sound of a text: one letter per consonant sound, "a" for any run of vowels. */
export function sound(text){
  return String(text).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z\s]/g,'')
    .replace(/\b(?:kn|gn)/g,'n').replace(/\bwr/g,'r').replace(/ph/g,'f').replace(/tch|sch|ch|sh/g,'x').replace(/dge?|g(?=[eiy])/g,'j').replace(/th/g,'t')
    .replace(/ck|qu?|c(?![eiy])/g,'k').replace(/c/g,'s').replace(/z/g,'s').replace(/v/g,'f').replace(/w\b|(?<=[aeou])w/g,'')
    .replace(/(?<=[aeiou])h/g,'').replace(/[aeiouy]+/g,'a').replace(/(.)\1+/g,'$1')
}
function distance(a,b){
  let row=Array.from({length:b.length+1},(_,i)=>i)
  for(let i=1;i<=a.length;i++){
    const next=[i]
    // A wrong vowel costs less than a wrong consonant.
    for(let j=1;j<=b.length;j++)next[j]=Math.min(row[j]+(a[i-1]==='a'?.5:1),next[j-1]+(b[j-1]==='a'?.5:1),row[j-1]+(a[i-1]===b[j-1]?0:1))
    row=next
  }
  return row[b.length]
}
export const alike=(a,b)=>{
  const x=sound(a).replaceAll(' ',''),y=sound(b).replaceAll(' ','')
  return x&&y?1-distance(x,y)/Math.max(x.length,y.length):0
}
const greeting=/^(?:hey|hay|he|hi|ay|eh|a|hate|okay|ok|hello)$/
const wordsOf=text=>[...String(text).matchAll(/[\p{L}\p{N}’']+/gu)].map(m=>({word:m[0],end:m.index+m[0].length}))
/** Returns what was said after the phrase, '' for the phrase alone, or null when it was not said. */
export function afterPhrase(text,phrase){
  const heard=wordsOf(text),wanted=wordsOf(phrase).map(w=>w.word)
  if(!heard.length||!wanted.length)return null
  const opens=greeting.test(wanted[0].toLowerCase()),name=(opens?wanted.slice(1):wanted).join(' ')
  if(!name)return null
  // Without its greeting word the name alone does not count: people talk about Nomi too.
  const from=opens?(greeting.test(heard[0].word.toLowerCase())?1:-1):0
  if(from<0)return null
  let best=null
  const size=wanted.length-(opens?1:0)
  for(let n=Math.max(1,size-1);n<=size+2&&from+n<=heard.length;n++){
    const part=heard.slice(from,from+n).map(w=>w.word).join(' ')
    // "no" sounds like the start of many names, so the length has to fit as well.
    const letters=part.replace(/\s/g,'').length/name.replace(/\s/g,'').length
    const score=letters<.6||letters>1.8?0:alike(part,name)
    if(score>(best?.score??0))best={score,end:heard[from+n-1].end}
  }
  if(!best||best.score<=.8)return null
  return text.slice(best.end).replace(/^[\s,.!?;:،؟–—-]+/,'').trim()
}
/** Explains what is wrong with a phrase, or returns ''. */
export function phraseProblem(phrase){
  const words=wordsOf(phrase).map(w=>w.word)
  if(words.length<2)return 'Use at least two words, such as “Hey Luna”. One word is heard too often by accident.'
  if(words.length>4)return 'Use four words at most.'
  if(!/^[\p{Script=Latin}\s'’-]+$/u.test(phrase))return 'Use Latin letters. The wake word is recognized in English.'
  if(greeting.test(words[0].toLowerCase())&&sound(words.slice(1).join('')).length<4)return 'That name is very short. Choose one with two syllables or more.'
  if(sound(words.join('')).length<5)return 'That phrase is very short. Choose a longer one.'
  return ''
}
