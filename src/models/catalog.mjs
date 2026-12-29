// What Nomi suggests, and for which computer. Sizes are download sizes from the
// Ollama registry. `memory` is what the loaded model takes with Nomi's 4096-token
// context, so the fit check compares like with like. The scores come from
// tools/evaluate.mjs on the development set.
export const chatModels=[
  {id:'qwen3.5:2b',name:'Qwen 3.5 · 2B',gb:2.7,memory:2.3,sees:true,note:'Quick, even without a graphics card. Passed 79 of 101 desk questions'},
  {id:'qwen3.5:4b',name:'Qwen 3.5 · 4B',gb:3.3,memory:3,sees:true,note:'Fast, and nearly as accurate as 9B. Passed 94 of 101 desk questions'},
  {id:'qwen3.5:9b',name:'Qwen 3.5 · 9B',gb:6.6,memory:5.3,sees:true,note:'What Nomi was built with. Passed 100 of 101 desk questions'},
  {id:'qwen3.6:27b',name:'Qwen 3.6 · 27B',gb:17.8,memory:18,sees:true,note:'For large graphics cards. Not tested with Nomi yet'}
]
export const speechPacks=[
  {id:'tiny.en',name:'Whisper Tiny',note:'English · fastest',bytes:42985755},
  {id:'base.en',name:'Whisper Base',note:'English · quick',bytes:79041253},
  {id:'base',name:'Whisper Base Multilingual',note:'English, French, Arabic',bytes:79677901},
  {id:'small',name:'Whisper Small Multilingual',note:'Best understanding for its speed',bytes:251875316},
  {id:'turbo',name:'Whisper Large v3 Turbo',note:'Most accurate, needs a strong processor',bytes:1087527940}
]
export const voicePacks=[
  {id:'en_lessac',name:'Piper · Lessac',note:'English · fastest reply',bytes:63206530},
  {id:'kokoro',name:'Kokoro · Heart, Michael, Bella',note:'English · most natural',bytes:325535886},
  {id:'fr_siwis',name:'Piper · Siwis',note:'French',bytes:63228855},
  {id:'ar_kareem',name:'Piper · Kareem',note:'Arabic',bytes:63228494}
]
// One brain, one pair of ears and one voice for each class of computer.
export const setups=[
  {id:'light',name:'Light',for:'Older laptops, no graphics card',chat:'qwen3.5:2b',speech:'tiny.en',voice:'en_lessac'},
  {id:'balanced',name:'Balanced',for:'Most laptops, or a 4 to 6 GB graphics card',chat:'qwen3.5:4b',speech:'base.en',voice:'en_lessac'},
  {id:'studio',name:'Studio',for:'Gaming PCs with 8 GB of graphics memory or more',chat:'qwen3.5:9b',speech:'small',voice:'en_lessac'},
  {id:'max',name:'Max',for:'Workstations with 24 GB of graphics memory',chat:'qwen3.6:27b',speech:'turbo',voice:'kokoro'}
]
const spare=.8 // Graphics memory the desktop and browser already use.
/** Where a model would run: 'gpu', 'shared' (partly on the processor), 'cpu' or 'no'. */
export function fit(memory,{vram=0,ram=0}){
  if(vram&&memory+spare<=vram)return 'gpu'
  // Windows, a browser and n8n need about 5 GB of ordinary memory.
  const room=Math.max(0,ram-5)
  if(vram>=2&&memory<=vram-spare+room)return 'shared'
  return memory<=room?'cpu':'no'
}
export function recommend(machine){
  const best=[...setups].reverse().find(s=>fit(chatModels.find(m=>m.id===s.chat).memory,machine)==='gpu')
  if(best)return best.id
  // Without a graphics card a small model keeps the conversation at speaking pace.
  if(fit(chatModels[0].memory,machine)==='no')return 'cloud'
  return machine.ram>=15&&machine.cores>=8?'balanced':'light'
}
// Ollama names: optional registry host and namespace, a model and an optional tag.
export const validName=name=>typeof name==='string'&&name.length<=140&&
  /^(?:[a-z0-9][\w.-]*\/){0,3}[a-z0-9][\w.-]*(?::[\w.-]+)?$/i.test(name)&&!/(?:-cloud|:cloud)$/i.test(name)
export const fullName=name=>/:[^/]*$/.test(name)?name:name+':latest'

/** Read the graphics card from Ollama's own startup log. Covers NVIDIA, AMD and Intel. */
export function parseGpu(log){
  const cards=[...log.matchAll(/msg="inference compute"([^\n]*)/g)].map(([,line])=>{
    const field=key=>line.match(new RegExp('\\b'+key+'=(?:"([^"]*)"|(\\S+))'))?.slice(1).find(Boolean)??''
    return {name:field('description')||field('name'),library:field('library'),vram:parseFloat(field('total'))||0}
  }).filter(c=>c.vram&&!/^cpu$/i.test(c.library))
  return cards.sort((a,b)=>b.vram-a.vram)[0]??null
}
