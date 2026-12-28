import {modelHub} from './hub.js'
// The model on this computer is the launcher's choice and survives a restart.
// Cloud use, cloud listening and the wake companion belong to this tab only and
// have to be turned on again after a reload.
export function studio(deps){
  const {config,modal,dialog,button,el,render}=deps
  const gemini=config.gemini?{provider:'gemini',cloudModel:config.gemini}:{}
  const engine={model:config.model,mode:config.hybrid?'cloud':'local',...gemini}
  const state={engine,external:false,consent:false,ear:'',open:tab=>hub.open(tab),confirm,sync:()=>hub.sync(),welcome:node=>hub.welcome(node)}
  const provider=()=>config.providers?.find(p=>p.id===engine.provider)?.name||'the cloud'
  function confirm(question,proceed){
    modal(engine.mode==='backup'?'Allow a '+provider()+' backup?':'Send this question to '+provider()+'?')
    el('p',engine.mode==='backup'?'If the model on this computer fails before it replies, Nomi can send the following text to '+provider()+'.':'Nomi will send the following text to '+provider()+'.',dialog)
    el('div',question,dialog).className='entry'
    el('p','Use fictional data only. Campus requests also include up to three guide passages, tool results and your last four desk questions. Photos, notes and other chats stay here.',dialog)
    button(dialog,'Allow for this question',()=>{dialog.close();proceed()},'cloud').className='primary'
    button(dialog,'Allow until I close this tab',()=>{state.consent=true;dialog.close();proceed()},'shield-check')
    button(dialog,'Keep draft',()=>dialog.close(),'arrow-left')
    render()
  }
  const hub=modelHub({...deps,state,engine,provider})
  return state
}
