// Read-only list of the models in Ollama's own folder. Nomi keeps its downloads
// in ./models, so models that were pulled for other apps are found here instead.
import {readdirSync,readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {localModels} from '../providers.mjs'

export const defaultStore=()=>join(homedir(),'.ollama','models')
export function listLibrary(store=defaultStore()){
  const found=new Map()
  for(const folder of ['manifests','manifests-v2']){
    let files=[]
    try{files=readdirSync(join(store,folder),{recursive:true,withFileTypes:true}).filter(f=>f.isFile())}catch{continue}
    for(const f of files){
      const parts=join(f.parentPath,f.name).slice(join(store,folder).length+1).split(/[\\/]/)
      if(parts.length!==4)continue
      const [registry,owner,model,tag]=parts
      const own=['registry.ollama.ai','ollama.com'].includes(registry)
      const id=(own?'':registry+'/')+(own&&owner==='library'?'':owner+'/')+model+':'+tag
      try{
        const {layers=[]}=JSON.parse(readFileSync(join(f.parentPath,f.name),'utf8'))
        const size=layers.reduce((s,l)=>s+(l.size||0),0)
        if(size>1e8)found.set(id.toLowerCase(),{id,gb:size/1e9})
      }catch{}
    }
  }
  const usable=new Set(localModels([...found.values()].map(m=>({name:m.id}))))
  return [...found.values()].filter(m=>usable.has(m.id))
}
