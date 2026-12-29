// Every local port in one place. NOMI_PORT_OFFSET=100 moves all of them, so a
// second copy of Nomi can run beside the first.
const offset=Number(process.env.NOMI_PORT_OFFSET||0)
if(!Number.isInteger(offset)||offset<0||offset>40000)throw Error('NOMI_PORT_OFFSET must be a whole number from 0 to 40000.')
/** The port written in workflow.json. It is replaced when an offset is set. */
export const gatewayInWorkflow=13221
export const ports={ui:13219+offset,gateway:gatewayInWorkflow+offset,n8n:5689+offset,broker:5690+offset}
