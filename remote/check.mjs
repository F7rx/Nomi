import {discover} from './laptop.mjs'
export async function check(env,request=fetch){
  const {origin,model,ms}=await discover(env,request)
  const started=performance.now()
  const response=await request(origin+'/api/chat',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(175000),
    headers:{Authorization:'Bearer '+env.NOMI_BRIDGE_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({model,stream:false,think:false,options:{num_predict:24},
      messages:[{role:'user',content:'Reply with only the number. What is 18 plus 24?'}]})
  })
  if(!response.ok)throw Error('Desktop generation returned HTTP '+response.status)
  const data=await response.json()
  if(data.done!==true||!/^42[.!]?$/.test(data.message?.content?.trim()||''))throw Error('The desktop responded but the answer check failed.')
  return {model,ms,replyMs:Math.round(performance.now()-started)}
}
if(import.meta.main){
  console.log('Testing the desktop connection and a short answer. This may take up to three minutes.')
  try{
    const {model,ms,replyMs}=await check(process.env)
    console.log('PASS - '+model+' answered 42. Connection '+ms+' ms. Answer '+replyMs+' ms.')
  }catch(e){
    console.error('Check failed:',e.cause?.code||e.message)
    console.error('Check Tailscale on both computers, the pairing file and the Desktop ready message.')
    process.exitCode=1
  }
}
