import {createApp} from './api.js'
import {runtime} from './runtime.js'

if (process.env.NODE_ENV==='production' && (!process.env.REDIS_URL || !process.env.DATABASE_URL)) {
  throw Error('Production requires REDIS_URL and DATABASE_URL')
}
const services=await runtime().catch(()=>{throw Error('Cannot start tracker storage. Check database and Redis settings.')})
const app=createApp(services)
const address=await app.listen({port:Number(process.env.PORT || 4176),host:process.env.BIND_ADDRESS || '127.0.0.1'})
console.log('Delhi BUS listening on',address)
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,async()=>{
  await app.close()
  await services.redis?.close()
})
