// Kokoro returns mono IEEE float WAV. Whisper's HTTP endpoint expects PCM16.
export function micInput(wav){
 const offset=wav.indexOf('data')+8
 if(wav.readUInt16LE(20)!==3||wav.readUInt16LE(22)!==1||wav.readUInt16LE(34)!==32||wav.readUInt32LE(24)!==24000||offset<44)throw Error('Unexpected Kokoro audio format')
 const data=new Float32Array(wav.buffer.slice(wav.byteOffset+offset,wav.byteOffset+wav.length))
 return Int16Array.from({length:Math.floor(data.length*2/3)},(_,i)=>Math.round(32767*Math.max(-1,Math.min(1,data[Math.floor(i*1.5)]))))
}
