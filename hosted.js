import {createApp} from './production/api.js'
import {runtime} from './production/runtime.js'

const services=await runtime().catch(()=>{throw Error('Cannot start tracker storage')})
const app=createApp(services,true)
await app.ready()
export default async function hosted(request,response) {
  await new Promise(resolve=>{
    response.once('close',resolve)
    response.once('finish',resolve)
    app.server.emit('request',request,response)
  })
}
