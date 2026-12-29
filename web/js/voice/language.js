// Languages, spoken commands, and turning an answer into text that can be read aloud.
export const languages=[
  ['','Automatic'],['en-US','English'],['fr-FR','Français'],['ar','العربية · Arabic'],['ar-MA','الدارجة المغربية · Darija (beta)']
]
export function replyLocale(text,preferred=''){
  if(preferred&&languages.some(([key])=>key===preferred))return preferred
  if(/(?:^|\s)(?:chno|chnou|wach|kifach|bghit|3lach|ch7al|darija)\b/iu.test(text)
    ||/(?:^|\s)(?:شنو|واش|كيفاش|بغيت|علاش|دابا|شحال|فين|كتعرف|بالدارجة)(?:\s|$|[؟،!])/u.test(text))return 'ar-MA'
  if(/\p{Script=Arabic}/u.test(text))return 'ar'
  if(/(?:^|\s)(?:bonjour|salut|merci|pourquoi|explique|comment|donne[- ]moi|quel(?:le)?s?|qu.est.ce|peux[- ]tu|combien|résume|écris|définis|c.est quoi|en français)(?=\s|$|[,.?!-])/iu.test(text))return 'fr-FR'
  return ''
}

export function voiceCommand(text){
  const phrase=text.trim().toLowerCase().replaceAll('’',"'").replace(/[.!?؟،]+$/,'').trim()
  if(['répète','عاود','عاود الجواب','أعد الجواب','كرر','repeat that','repeat the answer','répète la réponse'].includes(phrase))return 'repeat'
  if(['حبس الميكرو','أوقف الاستماع','توقف عن الاستماع','stop listening','turn off the microphone',"arrête de m'écouter"].includes(phrase))return 'off'
  if(['صافي','هذا كل شيء',"that's all",'end conversation','back to standby',"c'est tout"].includes(phrase))return 'standby'
  if(['إلغاء','الغي','بلاش','cancel','never mind','nevermind','annule'].includes(phrase))return 'cancel'
  if(['coupe le son','كتم الصوت','mute replies','silent mode'].includes(phrase))return 'mute'
  if(['remets le son','شغل الصوت','unmute replies','speak replies'].includes(phrase))return 'unmute'
  return null
}

export function speechText(text){
  return text.replace(/```[\s\S]*?(?:```|$)/g,' See the code on screen. ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    // A voice model spells these letters one by one.
    .replace(/(^|[.!?]\s+)(?:mhm|mm-?hmm?|hmm+|uh-?huh)\b[\s,.!?…-]*/gi,'$1').replace(/\b(?:mhm|mm-?hmm?|uh-?huh)\b/gi,'yes')
    .replace(/^\s*\|?[\s:|-]{5,}\|?\s*$/gm,'').replace(/\|/g,', ')
    .replace(/https?:\/\/\S+/gi,'').replace(/\[[^\]]*(?:\.md|chunk \d+)[^\]]*\]/gi,'').replace(/^\s*#{1,6}\s+/gm,'').replace(/[*`]/g,'').replace(/\s+/g,' ').trim()
}
