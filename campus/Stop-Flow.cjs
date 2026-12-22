// Relay graceful shutdown to the dedicated n8n child on Windows.
process.once('message',message=>{
 if(message==='stop')process.emit('SIGTERM')
})
process.once('disconnect',()=>process.emit('SIGTERM'))
