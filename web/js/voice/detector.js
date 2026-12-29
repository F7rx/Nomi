// Tells a voice from other sounds. Silero VAD, a 2 MB model, scores every 32 ms of
// microphone sound inside this page. Typing, clicks and taps score low, however loud.
// Without the model Nomi falls back to the loudness detector in transcribe.js.
let loading=null
export const voiceModel=()=>loading??Promise.resolve(null)
export function loadVoiceModel(){
  return loading??=(async()=>{
    const ort=await import('/vendor/ort.wasm.min.mjs')
    ort.env.wasm.numThreads=1
    ort.env.wasm.wasmPaths=location.origin+'/vendor/'
    const session=await ort.InferenceSession.create('/page-models/voice-activity.onnx',{executionProviders:['wasm']})
    return {session,Tensor:ort.Tensor}
  })().catch(()=>null)
}

const rate=16000,size=512,before=64 // The model wants 512 new samples and the 64 before them.
const start=.6,stay=.35,steady=3 // About a tenth of a second of clear voice opens a turn.

/** Same interface as voiceActivity, but push() resolves once the sound has been scored. */
export function speechDetector({session,Tensor},hz){
  const ratio=hz/rate,input=new Float32Array(before+size),hzTensor=new Tensor('int64',BigInt64Array.from([BigInt(rate)]),[])
  let state=new Tensor('float32',new Float32Array(256),[2,1,128])
  let filled=0,frames=0,run=0,first=0,last=0,heard=false,loudest=0,queue=Promise.resolve()
  let sum=0,count=0,seen=0,next=ratio // Average the samples that fall into each 16 kHz step.
  async function score(){
    const chunk=input.slice()
    input.copyWithin(0,size)
    filled=0
    let energy=0
    for(let i=before;i<chunk.length;i++)energy+=chunk[i]*chunk[i]
    const rms=Math.sqrt(energy/size)
    const out=await session.run({input:new Tensor('float32',chunk,[1,before+size]),state,sr:hzTensor})
    state=out.stateN
    const voice=out.output.data[0]
    frames++
    run=voice>start&&rms>=.004?run+1:0
    if(run)loudest=Math.max(loudest,rms)
    else if(!heard)loudest=0
    if(run>=steady&&!heard){heard=true;first=frames-steady}
    if(heard&&(run||voice>stay))last=frames
  }
  async function take(samples){
    for(const s of samples){
      sum+=s;count++;seen++
      if(seen<next)continue
      input[before+filled++]=sum/count
      sum=count=0
      next+=ratio
      if(filled===size)await score()
    }
  }
  return {
    push(samples){return queue=queue.then(()=>take(samples))},
    get detected(){return heard},
    get loudness(){return loudest},
    get silenceMs(){return (frames-last)*32},
    /** Time without any voice so far. */
    get idleMs(){return heard?0:frames*32},
    get done(){return heard?this.silenceMs>=900:frames>=220},
    // Keep half a second before the voice, so a soft first consonant is not cut.
    get bounds(){return [Math.max(0,Math.floor((first*.032-.5)*hz)),Math.ceil((last*.032+.4)*hz)]}
  }
}
