// "Remember that I …" and "What do you remember?" in a few languages.
export function memoryRequest(text){
  const phrase=text.trim().replace(/[.!?؟]+$/u,'').trim()
  if(/^(?:\/memory|what do you remember(?: about me)?|show (?:my )?(?:memories|saved preferences)|mes préférences|que sais-tu de moi|ماذا تتذكر عني|شنو كتعرف عليا)$/iu.test(phrase))return {show:true}
  const match=text.trim().match(/^(?:remember(?: that)?|\/remember|souviens-toi que|retiens que|تذكر أن|تذكر|عقل على|عقل بلي)[: ،]+(.+)$/iu)
  return match&&match[1].trim()?{text:match[1].trim()}:null
}
