// Run manually against installed models. No student messages or files are used.
const tags=process.argv.slice(2)
if(!tags.length)tags.push(process.env.OLLAMA_MODEL||'qwen3:4b')
const prompts=['Return only the answer to 17 times 23.','Translate "primary key" into French.','Explain what a foreign key does in two sentences.']
const results=[]
for(const model of tags){
  for(const prompt of prompts){
    try{
      const start=performance.now()
      const res=await fetch('http://127.0.0.1:'+Number(process.env.OLLAMA_PORT||11434)+'/api/chat',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(120000),
        body:JSON.stringify({model,messages:[{role:'user',content:prompt}],stream:false,think:false,options:{temperature:0,num_predict:128}})
      })
      if(!res.ok)throw Error('HTTP '+res.status)
      const data=await res.json()
      results.push({model,prompt,ms:Math.round(performance.now()-start),tokens:data.eval_count,tokensPerSecond:data.eval_duration?data.eval_count*1e9/data.eval_duration:null,answer:data.message.content})
    }catch(e){results.push({model,prompt,error:e.message});process.exitCode=1;break}
  }
}
console.log(JSON.stringify(results,null,2))
