// "Hey Jarvis" with openWakeWord, inside this page. Three small models run
// on the microphone of whichever device shows Nomi:
// sound → melspectrogram → speech embedding → one score for every 80 ms.
const block=1280,overlap=480,melBins=32,melWindow=76,embedding=96,history=16
export const cooldown=8000

/** Two high scores in a row wake Nomi. Then the score has to drop, and eight seconds pass. */
export function wakeGate(threshold=.5){
  let hits=0,sleepUntil=-Infinity,released=true
  return (score,now)=>{
    if(score<threshold/2)released=true
    if(now<sleepUntil||!released||!(score>=threshold&&score<=1)){hits=0;return false}
    if(++hits<2)return false
    hits=0;released=false;sleepUntil=now+cooldown
    return true
  }
}

/** Streaming scorer. push() takes 1280 new samples in the 16-bit range and resolves to a score. */
export function wakeScorer({mel,embed,wake,Tensor}){
  const run=async(session,data,dims)=>(await session.run({[session.inputNames[0]]:new Tensor('float32',data,dims)}))[session.outputNames[0]].data
  let sound=new Float32Array(0),mels=new Float32Array(melWindow*melBins).fill(1),features=[],frames=0
  async function step(samples){
    const joined=new Float32Array(Math.min(sound.length,overlap)+block)
    joined.set(sound.subarray(Math.max(0,sound.length-overlap)))
    joined.set(samples,joined.length-block)
    sound=joined
    const fresh=(await run(mel,joined,[1,joined.length])).map(x=>x/10+2)
    const all=new Float32Array(mels.length+fresh.length)
    all.set(mels);all.set(fresh,mels.length)
    mels=all.slice(-melWindow*melBins)
    features.push(Float32Array.from(await run(embed,mels,[1,melWindow,melBins,1])))
    if(features.length>history)features.shift()
  }
  return {
    /** Fill the memory with faint noise, so the first real second is scored too. */
    async prime(){
      let seed=1
      for(let i=0;i<history+10;i++)await step(Float32Array.from({length:block},()=>(seed=seed*16807%2147483647)/2147483647*2000-1000))
    },
    async push(samples){
      await step(samples)
      if(++frames<=5||features.length<history)return 0
      const input=new Float32Array(history*embedding)
      features.forEach((f,i)=>input.set(f,i*embedding))
      return (await run(wake,input,[1,history,embedding]))[0]
    }
  }
}

let loading=null
export function loadWakeWord(){
  return loading??=(async()=>{
    const ort=await import('/vendor/ort.wasm.min.mjs')
    ort.env.wasm.numThreads=1
    ort.env.wasm.wasmPaths=location.origin+'/vendor/'
    const open=name=>ort.InferenceSession.create('/page-models/'+name+'.onnx',{executionProviders:['wasm']})
    const [mel,embed,wake]=[await open('wake-mel'),await open('wake-embed'),await open('wake-jarvis')]
    return {mel,embed,wake,Tensor:ort.Tensor}
  })().catch(error=>{loading=null;throw error})
}

/** Keep a microphone open for the wake phrase only. Sound is scored here and dropped. */
export async function wakeListener({microphone,paused,onWake,onLost}){
  let ctx,stream,node,source,closed=false
  function close(){
    closed=true
    node?.port?.close()
    node?.disconnect()
    source?.disconnect()
    stream?.getTracks().forEach(track=>track.stop())
    if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
  }
  try{
    const models=await loadWakeWord()
    // A 16 kHz context makes the browser convert the sound.
    ctx=new AudioContext({sampleRate:16000})
    await ctx.resume()
    stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
    let scorer=wakeScorer(models),filled=0,busy=Promise.resolve(),waiting=0,resting=false
    await scorer.prime()
    const gate=wakeGate()
    let packet=new Float32Array(block)
    source=ctx.createMediaStreamSource(stream)
    node=await microphone(ctx,samples=>{
      if(closed)return
      // During a chat the page has its own listener. Start fresh afterwards.
      if(paused()){filled=0;resting=true;return}
      for(const s of samples){
        packet[filled++]=s*32767
        if(filled<block)continue
        const full=packet
        packet=new Float32Array(block);filled=0
        if(waiting>25)continue // A slow device drops sound instead of falling behind.
        waiting++
        busy=busy.then(async()=>{
          if(resting){resting=false;scorer=wakeScorer(models);await scorer.prime()}
          const score=await scorer.push(full)
          if(!closed&&!paused()&&gate(score,performance.now()))onWake(score)
        }).catch(()=>{}).finally(()=>{waiting--})
      }
    })
    source.connect(node)
    node.connect(ctx.destination)
    for(const track of stream.getTracks())track.onended=()=>{if(!closed){close();onLost()}}
    return {close}
  }catch(error){close();throw error}
}
