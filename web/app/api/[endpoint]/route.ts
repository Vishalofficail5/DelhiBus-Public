import {createTrackerHandler} from '../../../../server.ts'
import {runtime as services} from '../../../../production/runtime.ts'
import {sharedFeed,sharedLimit} from '../../../../production/storage.ts'
import type {NextRequest} from 'next/server'
export const runtime='nodejs'
export const dynamic='force-dynamic'

async function initialize(){
  const {schedule,redis,report}=await services()
  return createTrackerHandler(schedule,redis?sharedFeed(schedule,redis):undefined,true,{
    report,allow:redis?sharedLimit(redis):undefined
  })
}
let backend:ReturnType<typeof initialize>|undefined
export async function GET(request:NextRequest){
  const {pathname,search}=request.nextUrl
  if(!/^\/api\/(catalog|index|route|live)$/.test(pathname))return new Response(null,{status:404})
  const local=!process.env.VERCEL && ['127.0.0.1','localhost'].includes(request.nextUrl.hostname)
  const incoming=Object.fromEntries(request.headers)
  if(local){
    incoming['x-vercel-forwarded-for']='127.0.0.1'
    if(incoming.origin && incoming.origin!==request.nextUrl.origin || incoming['sec-fetch-site']==='cross-site')return new Response(null,{status:403})
    delete incoming.origin
    incoming.host=request.nextUrl.hostname
  }
  if(local && process.env.TRACKER_PREVIEW==='1' && pathname==='/api/live'){
    // fixed: Next.js can encode the commas between traffic coordinates.
    const query=search.replace(/%2C/gi,',')
    if(!/^\?id=\d+(&box=-?\d+(,-?\d+){3})?(&depots=1)?$/.test(query))return new Response(null,{status:400})
    const r=await fetch('https://delhi-bus.vercel.app'+pathname+query,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)})
    return new Response(r.body,{status:r.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})
  }
  const headers=new Headers()
  let status=200,body:string|null=null
  delete incoming['accept-encoding']
  const output={
    setHeader:(k:string,v:string)=>headers.set(k,v),
    writeHead(code:number){status=code;return this},
    end(value?:string){body=value??null}
  }
  try{
    backend??=initialize()
    const handle=await backend
    await handle({method:request.method,url:pathname+search,headers:incoming},output)
    return new Response(body,{headers,status})
  }catch{
    backend=undefined
    return Response.json({error:'Tracker unavailable'},{status:503})
  }
}
