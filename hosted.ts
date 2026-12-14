import {createApp} from './production/api.ts'
import {runtime} from './production/runtime.ts'

const services=await runtime().catch(()=>{throw Error('Cannot start tracker storage')})
const app=createApp(services,true)
await app.ready()
export default async function hosted(request:any,response:any) {
  await new Promise(resolve=>{
    response.once('close',resolve)
    response.once('finish',resolve)
    app.server.emit('request',request,response)
  })
}
