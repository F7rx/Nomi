import test from 'node:test'
import assert from 'node:assert/strict'
import {speechDetector} from '../web/js/voice/detector.js'

// A stand-in for the model: it reports a voice wherever the sample value is .5.
class Tensor{constructor(type,data){this.data=data}}
const session={async run({input,state}){return {output:{data:[input.data.at(-1)>.4?.9:.05]},stateN:state}}}
const feed=async(vad,hz,ms,value)=>{const all=new Float32Array(hz*ms/1000).fill(value);for(let i=0;i<all.length;i+=1024)await vad.push(all.subarray(i,i+1024))}

test('a turn opens only for a steady voice, at any device sample rate',async()=>{
  for(const hz of [16000,44100,48000]){
    const vad=speechDetector({session,Tensor},hz)
    for(let i=0;i<20;i++){await feed(vad,hz,35,.5);await feed(vad,hz,100,.3)}
    assert.equal(vad.detected,false,'short loud clicks at '+hz)
    await feed(vad,hz,1000,0)
    await feed(vad,hz,600,.5)
    assert.equal(vad.detected,true)
    assert.ok(Math.abs(vad.loudness-.5)<.01)
    await feed(vad,hz,960,0)
    assert.ok(vad.silenceMs>=850&&vad.silenceMs<=1000,String(vad.silenceMs))
    assert.equal(vad.done,true)
    // Speech ran from 3.7 to 4.3 s. Half a second before and .4 s after it are kept.
    const [from,to]=vad.bounds.map(n=>n/hz)
    assert.ok(Math.abs(from-3.2)<.1&&Math.abs(to-4.7)<.1,from+' '+to)
  }
})

test('silence ends after seven seconds, and loud noise that is no voice counts as silence',async()=>{
  const vad=speechDetector({session,Tensor},16000)
  await feed(vad,16000,6500,.3)
  assert.equal(vad.done,false)
  await feed(vad,16000,700,.3)
  assert.equal(vad.done,true)
  assert.equal(vad.detected,false)
})
