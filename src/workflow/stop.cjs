// Relay graceful shutdown to the dedicated n8n child on Windows.
process.once('message',message=>{
 if(message==='stop')process.emit('SIGTERM')
})
// Its server is gone. Leave soon even with a question in progress, so the next n8n can have the port.
process.once('disconnect',()=>{
 process.emit('SIGTERM')
 setTimeout(()=>process.exit(),4000).unref()
})
