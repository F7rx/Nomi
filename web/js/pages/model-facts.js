// Wording and small sums for the model page. No page access, so the tests can use them.
const failures={401:'That key was not accepted.',402:'That account has no credit left.',403:'That key is not allowed to use this model.',404:'That model is no longer offered. Choose another one.',429:'That account reached its limit. Wait a little or use the local model.',private:'Nomi kept this question here because it looks personal. Use the local model for it.'}
export const cloudFailure=status=>failures[status]||'The cloud model did not answer. Check your connection, or switch to a local model.'
export const size=gb=>gb>=1?gb.toFixed(1)+' GB':Math.max(1,Math.round(gb*1000))+' MB'
export function remaining(job){
  if(!job.speed||!job.total)return ''
  const s=(job.total-job.done)/job.speed
  return s<50?'less than a minute left':s<5400?'about '+Math.max(1,Math.round(s/60))+' min left':'about '+Math.round(s/3600)+' h left'
}
// Speech runs at about 3.5 tokens a second.
export function pace(tokens){
  const times=tokens/3.5
  return times<1.2?'Slower than Nomi can speak. Try a smaller model.':times<4?'Keeps up with speech.':'About '+Math.round(times)+' times faster than speech.'
}
/** Dots carry the amount, like the halftone behind the page: full, half tone, empty. */
export function dotRow(total,full,half=0){
  return Array.from({length:total},(_,i)=>i<full?'full':i<full+half?'half':'empty')
}
export const active=job=>['waiting','downloading','checking'].includes(job.status)
