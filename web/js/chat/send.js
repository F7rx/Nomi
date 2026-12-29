// Sends a question and shows the answer while it arrives.
import {$,box,button,dialog,el,modal,notice,render} from '../shared/dom.js'
import {api,keepPhoto,showPhoto,tabChats} from '../shared/api.js'
import {app,cloudOnly,deskMode,present,providerName,saved} from '../shared/state.js'
import {context,metrics} from './context.js'
import {memoryRequest} from './memory.js'
import {shapeOf} from './content.js'
import {format} from './markdown.js'
import {pickPassages} from './search.js'
import {expand,pluginStore} from './plugins.js'
import {deskCards} from './desk-cards.js'
import {answerActions,drawMessage,interrupted,jumpToEnd,log,nearBottom,showPicture,sources,updateLatest} from './messages.js'
import {clearAttachment,input,update} from './composer.js'
import {refresh,unsaved} from './chats.js'
import {endCall,listenAgain,playback,playbackLanguage,readsAloud,silence,speechLanguage,stop} from '../voice/call.js'
import {replyLocale} from '../voice/language.js'
import {heardDetails,resetReview} from '../voice/review.js'
import {cloudFailure,openModels} from '../pages/models.js'
import {editMemory,openMemory} from '../pages/memory.js'
import {traceUpdate} from '../pages/trace.js'

export const plugins=pluginStore(localStorage)
const line=text=>{$('#metrics').textContent=text}
const footer=()=>present?'Presentation · chats stay in this tab':app.current?.temporary?'This chat is not saved':'Nomi can make mistakes. Check important information.'
export const showFooter=()=>line(footer())

/** Cloud answers need a yes, once per question or once per tab. */
function askConsent(text,go){
  const name=providerName(app.engine.provider),backup=app.engine.mode==='backup'
  modal(backup?'Allow '+name+' as a backup?':'Send this to '+name+'?')
  el('p',backup?'If the model on this computer fails, Nomi may send this text to '+name+'.':'This text leaves your computer.',dialog)
  box(dialog,'quoted','div',text)
  el('p','A desk question also includes matching guide passages, tool results and your last four desk questions. Pictures, memories and other chats never go. Use made-up data only.',dialog)
  const row=box(dialog,'actions')
  button(row,'Keep as a draft',()=>dialog.close())
  button(row,'Allow until I close this tab',()=>{app.consent=true;dialog.close();go()},'shield-check')
  button(row,'Allow once',()=>{dialog.close();go()},'cloud').className='primary'
  render(dialog)
}
/** Reasons not to send yet. Returns a sentence, or '' when all is fine. */
function obstacle(text){
  const {attachment,engine}=app
  if(app.reading)return 'Wait until the file is read.'
  if(attachment&&engine.mode!=='local')return 'Files and pictures stay on this computer. Choose a local model to ask about them.'
  if(deskMode()&&text.length>400)return 'Ask the desk in 400 characters or fewer.'
  if(deskMode()&&attachment&&!attachment.image)return 'The desk can look at a photo only. Switch to Chat for files.'
  if(attachment?.image&&!app.config.vision)return 'The current model cannot see pictures. Choose one that can under Models.'
  if(engine.mode!=='local'&&text.length>4000)return 'That is too long for a cloud question. Shorten it or use a local model.'
  if(app.offline&&!cloudOnly())return 'The model is not running. Your draft is safe.'
  if(app.warming&&!cloudOnly())return 'The model is still loading. Your draft is safe.'
  return ''
}
const newTurn=node=>node.parentElement.classList.add('new-turn')
function openTurn(chat,user){
  unsaved.delete(chat.id)
  delete chat.branch
  chat.messages.push(user)
  input.value=''
  clearAttachment()
  $('main').classList.add('chat')
  log.tabIndex=0
  return drawMessage(user)
}

/** @param auto spoken question: answer aloud and briefly
 *  @param heard milliseconds that Whisper needed */
export async function send({auto=false,heard,confirmed=false}={}){
  if(app.busy||app.listening)return
  const {attachment,engine}=app,desk=deskMode()
  const question=input.value.trim()||(attachment?.image?desk?'What is wrong here?':'What can you see in this picture?':attachment?'Summarize this document.':'')
  if(!question)return
  if(app.needsModel&&!cloudOnly()){openModels('setups');return notice('Choose a model first. Your draft is safe.')}
  const wanted=attachment?.image||desk?null:plugins.match(input.value),plugin=wanted?.plugin
  const about=wanted?[wanted.text,attachment?.text].filter(Boolean).join('\n\n'):''
  if(plugin){
    if(attachment?.passages)return notice('This file is too long for a plugin. Ask about it in a normal message.')
    if(!plugin.on)return notice('Turn on '+plugin.name+' under Plugins first.')
    if(!about&&plugin.id!=='date')return notice(plugin.example?'Add your text, for example: /'+plugin.command+' '+plugin.example:'Write your text after /'+plugin.command+'.')
    if(plugin.run)return runTool(plugin,wanted.text||(attachment?.text??''),question)
  }
  if(!desk&&!plugin&&!attachment&&!present){
    const memory=memoryRequest(question)
    if(memory&&(app.current.temporary||engine.mode!=='local'))return notice('Memory works in a normal chat with a local model. Nothing was saved.')
    if(memory){
      input.value='';update()
      return memory.show?openMemory():editMemory({text:memory.text})
    }
  }
  const why=obstacle(question)
  if(why)return notice(why)
  if(engine.mode!=='local'&&!confirmed&&!app.consent){
    const {call,awake}=app
    return askConsent(plugin?expand(plugin,about):question,()=>{
      app.call=call;app.awake=awake
      send({auto,heard,confirmed:true})
    })
  }
  stop({keepCall:true})
  const chat=app.current,task=app.busy=new AbortController(),started=performance.now(),since=()=>Math.round(performance.now()-started)
  const speech=heardDetails()
  heard??=speech?.ms
  resetReview()
  let finished
  task.finished=new Promise(resolve=>{finished=resolve})
  const shot=attachment?.image?.split(',')[1]
  const stats={provider:'Ollama',model:engine.model,...(speech?{speech}:{}),...(Number.isFinite(heard)?{stt:heard}:{})}
  traceUpdate({pending:true,stats})
  line('Thinking…')

  // Build the message.
  const user={role:'user',content:question,at:Date.now()}
  if(auto||speech)user.via='voice'
  if(plugin)user.to=plugin.name
  if(attachment?.text){
    user.content=question+'\n\n'+attachment.text
    user.file={name:attachment.name,offset:question.length,...(attachment.code?{code:true}:{})}
  }
  if(attachment?.passages){
    app.longFiles.set(chat.id,{name:attachment.name,passages:attachment.passages})
    user.content=question+'\n\n['+attachment.name+' is a long file. The parts that fit the question were sent with it.]'
    user.file={name:attachment.name,offset:question.length,long:true}
  }
  if(shot){
    user.hadImage=true
    if(!chat.temporary&&saved.on('keepPhotos')){user.photo=crypto.randomUUID();showPhoto(user.photo,attachment.image)}
  }
  if(!chat.title)chat.title=(question===input.value.trim()?question:attachment?.name||question).slice(0,52)
  const messages=()=>{
    const turns=context(chat.messages)
    if(plugin)turns.at(-1).content=expand(plugin,about)
    return turns
  }
  const bubble=openTurn(chat,user)
  newTurn(bubble)
  if(shot&&!user.photo)showPicture(bubble.parentElement,attachment.image)

  // Prepare the voice before the first word arrives.
  const replyLanguage=desk||plugin||present?'':replyLocale(question,speechLanguage())
  let showAudio=()=>{}
  const audio=readsAloud(auto)&&!document.hidden?playback(replyLanguage||playbackLanguage(),{auto,onFirst(event){
    if(stats.audio!=null||app.current!==chat)return
    stats.audio=since()
    if(Number.isFinite(event?.tts))stats.tts=event.tts
    showAudio()
    line(metrics(stats))
  }}):null
  update()
  const answer={role:'assistant',content:''}
  const out=drawMessage(answer,chat.messages.length),article=out.parentElement
  newTurn(out)
  article.classList.add('pending')
  out.className='waiting'
  out.setAttribute('aria-label','Waiting for the answer')
  out.innerHTML='<span class="mark"></span>'
  jumpToEnd()

  // Show the text as it grows, at most every 70 ms.
  let drawTimer=null
  function draw(){
    drawTimer=null
    const follow=app.current===chat&&nearBottom()
    article.dataset.shape=shapeOf(answer.content)
    format(out,answer.content,true)
    if(follow)jumpToEnd()
  }
  function append(text){
    if(!text)return
    if(stats.first==null){stats.first=since();if(app.current===chat)line(metrics(stats))}
    answer.content+=text
    drawTimer??=setTimeout(draw,answer.content.length>6000?220:70)
  }
  let failure='',cloudError
  function consume(raw){
    const part=JSON.parse(raw)
    if(part.stage){out.className='waiting stage';out.textContent=part.stage+'…';out.removeAttribute('aria-label');return}
    if(part.error){failure=part.error;cloudError=part.status;throw Error()}
    const from=part.service??part
    if(from.provider)Object.assign(stats,{provider:from.provider,model:from.model,fallback:!!from.fallback})
    if(part.service){
      answer.service=part.service
      if(Number.isFinite(heard))answer.service.metrics.stt=heard
    }
    if(part.done){stats.done=true;stats.limited=part.done_reason==='length'}
    if(part.eval_duration)stats.speed=(part.eval_count*1e9/part.eval_duration).toFixed(1)
    const chunk=part.message?.content||''
    append(chunk)
    if(!task.signal.aborted)audio?.push(part.spoken||chunk,!!part.service)
  }
  try{
    if(!chat.temporary){
      await api('save',chat)
      if(user.photo)await keepPhoto(user.photo,shot).catch(()=>notice('This picture could not be saved.'))
      await refresh()
    }
    const long=!desk&&!plugin&&engine.mode==='local'&&!shot&&app.longFiles.get(chat.id)
    let excerpts
    if(long){
      const picked=await pickPassages(long.passages,question,app.config.embeddings?api:null)
      excerpts=picked.map(p=>p.label+': '+p.text.slice(0,1100))
      answer.sources=picked.map(p=>p.label)
    }
    const response=await fetch('/generate',{method:'POST',headers:{'Content-Type':'application/json'},signal:task.signal,
      body:JSON.stringify({id:chat.id,temporary:present||chat.temporary,messages:messages(),image:shot,excerpts,replyLanguage,spoken:auto,readAloud:!!audio&&!plugin,desk,engine,cloudConfirmed:confirmed||app.consent})})
    if(!response.ok){
      const why=await response.json().catch(()=>({}))
      failure=why.error;cloudError=why.status
      throw Error()
    }
    let buffer=''
    for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
      const lines=(buffer+chunk).split('\n')
      buffer=lines.pop()
      for(const raw of lines)if(raw)consume(raw)
    }
    if(buffer)consume(buffer)
    if(!answer.content||!stats.done)throw Error()
  }catch{
    if(!task.signal.aborted){
      answer.incomplete=true
      append((answer.content?'\n\n':'')+(failure==='cloud'||engine.mode==='cloud'?cloudFailure(cloudError):failure==='desk'?'The desk could not check this answer. Try again in a moment.':'The connection broke. Try again when Nomi is back.'))
      document.dispatchEvent(new Event('nomi:check'))
    }
  }finally{
    clearTimeout(drawTimer)
    if(!answer.content)answer.content='Stopped.'
    if(task.signal.aborted||stats.limited)answer.incomplete=true
    if(stats.limited)answer.limit=true
    if(!['Ollama','rules'].includes(stats.provider)&&!answer.incomplete)answer.by=stats.provider+' · '+stats.model+(stats.fallback?' · backup':'')
    const open=app.current===chat,follow=open&&nearBottom()
    stats.total=since()
    chat.messages.push(answer)
    article.classList.remove('pending')
    article.dataset.shape=shapeOf(answer.content)
    format(out,answer.content)
    const index=chat.messages.length-1
    interrupted(article,answer,index)
    if(open){
      deskCards(article,answer.service)
      sources(article,answer)
      answerActions(article,answer,index)
      app.stats={...stats}
      const tell=()=>{
        if(answer.service)Object.assign(answer.service.metrics,{audio:stats.audio,tts:stats.tts})
        app.stats.audio=stats.audio
        traceUpdate({service:answer.service??null,stats,error:!!answer.incomplete})
      }
      showAudio=tell
      tell()
      line(answer.incomplete?footer():metrics(stats))
      render(article)
      if(follow)jumpToEnd();else updateLatest()
    }
    if(app.busy===task){
      app.busy=null
      if(audio&&app.speaking===audio)answer.incomplete||document.hidden?silence():audio.finish()
      // Without a spoken answer the call goes straight back to listening.
      if(app.call&&!app.speaking&&!task.signal.aborted)answer.incomplete?endCall():listenAgain()
      update()
    }
    if(!chat.temporary)try{
      await api('save',chat)
      await refresh()
      if(!answer.incomplete&&!answer.service&&engine.mode==='local'&&chat.messages.length===2)nameChat(chat)
    }catch{notice('This chat could not be saved. Export a copy from its options.')}
    finished()
  }
}
/** Let the model find a short title after the first answer. */
async function nameChat(chat){
  try{
    const {title}=await api('title',{id:chat.id,title:chat.title,messages:chat.messages,engine:app.engine})
    tabChats?.rename({id:chat.id,title})
    await refresh()
    const kept=app.chats.find(c=>c.id===chat.id)
    if(kept&&app.current.id===chat.id)app.current.title=kept.title
  }catch{}
}
/** Tools such as the calculator answer at once, without a model. */
async function runTool(plugin,about,question){
  let result
  try{result=plugin.run(about)}catch(error){return notice(error.message)}
  stop()
  const chat=app.current,user={role:'user',content:question,at:Date.now(),to:plugin.name}
  chat.title||=question.slice(0,52)
  newTurn(openTurn(chat,user))
  const answer={role:'assistant',content:result,by:plugin.name+' · worked out in code'}
  chat.messages.push(answer)
  newTurn(drawMessage(answer))
  update()
  jumpToEnd()
  if(chat.temporary)return
  try{await api('save',chat);await refresh()}catch{notice('This chat could not be saved.')}
}
