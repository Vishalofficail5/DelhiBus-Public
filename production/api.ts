import Fastify from 'fastify'
import {readFileSync} from 'node:fs'
import {files,createTrackerHandler} from '../server.ts'
import {informationPaths} from '../information.ts'
import {sharedFeed,sharedLimit} from './storage.ts'
import config from '../headers.json' with {type:'json'}

export function createApp({schedule,redis,report,feed}:{schedule:any;redis?:any;report?:any;feed?:any},hosted=false) {
  const app=Fastify({trustProxy:hosted?false:process.env.TRUSTED_PROXY || false,bodyLimit:8192})
  const read=redis?sharedFeed(schedule,redis):feed
  const limit=redis && sharedLimit(redis)
  const handle=createTrackerHandler(schedule,read,hosted,{
    production:!hosted,report,
    allow:limit && (async(ip:any,live:any)=>{
      try {return await limit(ip,live)} catch {
        // Keep the local limits and timetable working during a Redis outage.
        report('Shared request counter unavailable')
        return true
      }
    })
  })
  app.all('/api/*',async(request,reply)=>{
    ;(request.raw as typeof request.raw & {clientAddress:string;secureProxy:boolean}).clientAddress=request.ip
    ;(request.raw as typeof request.raw & {clientAddress:string;secureProxy:boolean}).secureProxy=request.protocol==='https'
    reply.hijack()
    await handle(request.raw,reply.raw)
  })
  if (hosted) return app
  app.get('/health',async()=>({ok:true}))
  app.get('/health/gps',async(request,reply)=>{
    const data=await read?.().catch(()=>null)
    const fresh=data?.updated>=Date.now()/1000-90
    return reply.code(fresh?200:503).header('Cache-Control','no-store').send({fresh})
  })
  const assets=new Map(files)
  for (const path of informationPaths) assets.set(path,'text/html')
  for (const suffix of ['','-worker','-shared']) assets.set('/maplibre-gl'+suffix+'.mjs','text/javascript')
  for (const [path,type] of assets) {
    const name=path==='/'?'/index.html':informationPaths.includes(path)?path+'.html':path
    const bytes=readFileSync(new URL('../dist'+name,import.meta.url))
    app.get(path,async(request,reply)=>{
      for(const {key,value} of config.headers[0].headers) reply.header(key,value)
      return reply.type(type).header('Cache-Control','no-cache').send(bytes)
    })
  }
  return app
}
