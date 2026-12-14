import {Agent,get} from 'node:http'
import {once} from 'node:events'
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
import {setTimeout as wait} from 'node:timers/promises'
import {gunzipSync} from 'node:zlib'
import {createApp} from '../production/api.ts'
import {loadPackedSchedule} from '../schedule.ts'
import {areas} from '../observations.ts'
import {fitView,trafficBox,unpackRoads} from '../public/tracker.ts'

// Keep the client and the tracker on separate event loops. Only use loopback.
if (isMainThread) await measure()
else await startTracker()

async function startTracker() {
  const schedule=loadPackedSchedule()
  const routes=[...schedule.routes.values()].filter(r=>schedule.shapes.get(r.patterns[0].shape)?.length>30)
  const fleet=Array.from({length:4000},(_,i)=>{
    const route=routes[i%routes.length]
    const line=schedule.shapes.get(route.patterns[0].shape)
    const bus={id:'test-'+i,label:'Bus '+i,trip:'trip-'+i,route:route.id}
    let offset=2*((i*71)%(line.length/2-10))
    return (time:any)=>{
      if (i<100) {
        const {lat,lon}=areas[i%areas.length]
        return {...bus,lat,lon,time}
      }
      const lat=line[offset],lon=line[offset+1]
      if (i%3!==0) {
        do offset+=2
        while (offset<line.length && Math.hypot((line[offset]-lat)*111200,(line[offset+1]-lon)*97600)<160)
        if (offset>=line.length) offset=0
      }
      return {...bus,lat,lon,time}
    }
  })
  let feed:any, next=0
  function readFeed() {
    const now=Date.now()
    if (!feed || now>=next) {
      // Seed the first two readings so the measured requests include traffic.
      const time=Math.floor(now/1000)-(feed?15:45)
      next=feed?now+30000:0
      feed={vehicles:fleet.map(position=>position(time))}
    }
    return feed
  }
  const app=createApp({schedule,feed:readFeed},true)
  await app.listen({port:0,host:'127.0.0.1'})
  const server=app.server
  const stops=new Map(schedule.index.stops.map((s:any)=>[s.id,s]))
  const boxes:Record<string,string>={}
  for (const group of schedule.index.groups) {
    const points=group.dirs.flatMap((d:any)=>schedule.routes.get(d.id).patterns[0].ids.map((id:any)=>stops.get(id)))
    const {center,zoom}=fitView(points,390,405)
    for (const d of group.dirs) boxes[d.id]=trafficBox(center,390,405,zoom).join(',')
  }
  parentPort!.postMessage({port:(server.address() as import('node:net').AddressInfo).port,ids:routes.map(r=>r.id),boxes})
}

async function measure() {
  const worker=new Worker(new URL(import.meta.url))
  const agent=new Agent({keepAlive:true,maxSockets:32})
  try {
    const [{port,ids,boxes}]=await once(worker,'message')
    let visitor=0
    function request(path:any,ip:any,inspect=false) {
      return new Promise<number>((resolve,reject)=>{
        const req=get({hostname:'127.0.0.1',port,path,agent,signal:AbortSignal.timeout(6000),
          headers:{host:'tracker.example',origin:'https://tracker.example','sec-fetch-site':'same-origin',
            'accept-encoding':'gzip','x-vercel-forwarded-for':ip}},async res=>{
          try {
            const chunks=[]
            let bytes=0
            for await (const chunk of res) {
              bytes+=chunk.length
              if (inspect) chunks.push(chunk)
            }
            if (res.statusCode!==200 || !bytes || res.headers['content-encoding']!=='gzip') {
              throw Error('Invalid response '+res.statusCode)
            }
            if (inspect) {
              const data=JSON.parse(gunzipSync(Buffer.concat(chunks)).toString())
              data.segments=unpackRoads(data)
              if (!data.segments?.length || !data.buses.length || !!data.parked!==path.includes('depots=1')) throw Error('Incorrect traffic, depot or route sample')
              console.log({sampleBuses:data.buses.length,parked:data.parked?.length,segments:data.segments.length,liveBytes:bytes})
            }
            resolve(bytes)
          } catch(error:any) {reject(error)}
        })
        req.on('error',(error:NodeJS.ErrnoException)=>{
          if (req.reusedSocket) error.code+=' (reused connection)'
          reject(error)
        })
      })
    }
    const live=(id:any)=>'/api/live?id='+id+'&box='+boxes[id]
    await request(live('1919'),'192.0.2.1')
    const city=await request('/api/live?id=1919&traffic=1&depots=1','192.0.2.1',true)
    const mobile=await request(live('1919'),'192.0.2.1',true)
    const noTraffic=await request('/api/live?id=1919','192.0.2.1')
    const first=await request('/api/catalog','192.0.2.1')+await request('/api/route?id=1919','192.0.2.1')
    console.log({city,mobile,noTraffic,first,estimatedFiveMinuteBytes:first+10*mobile})
    if (process.argv.includes('--sample')) return
    async function run(users:any,burst:any) {
      // Each visit group starts with fresh connections, leaving the server cache warm.
      agent.destroy()
      const times:any=[],errors:Record<string,number>={}
      let bytes=0,requests=0
      const start=performance.now()
      async function visit(i:any,due:any) {
        const ip='2001:db8::'+(++visitor).toString(16)
        const opening=burst || i%10===0
        const id=opening?'1919':ids[i%ids.length]
        const paths=opening?['/api/catalog','/api/route?id='+id,live(id)]:[live(id)]
        try {
          for (const path of paths) {
            requests++
            const size=await request(path,ip)
            // fixed: count bytes after the wait so simultaneous visits add to the latest total.
            bytes+=size
          }
          times.push(performance.now()-due)
        } catch(error:any) {
          const reason=error.code || error.message
          errors[reason]=(errors[reason]||0)+1
        }
      }
      const visits=[]
      for (let i=0;i<users;i++) {
        const due=start+(burst?0:i*30000/users)
        const delay=due-performance.now()
        if (delay>0) await wait(delay)
        visits.push(visit(i,due))
      }
      await Promise.all(visits)
      times.sort((a:any,b:any)=>a-b)
      const percentile=(p:any)=>times[Math.ceil(times.length*p)-1]??Infinity
      const pass=times.length===users && percentile(.95)<=1000
      console.log({mode:burst?'simultaneous opens':'30s mixed',users,requests,completed:times.length,errors,
        medianMs:Math.round(percentile(.5)),p95Ms:Math.round(percentile(.95)),maxMs:Math.round(percentile(1)),
        elapsedMs:Math.round(performance.now()-start),MB:+(bytes/1e6).toFixed(2),pass})
      return pass
    }
    for (const users of [25,50,100,150,200]) if (!await run(users,true)) break
    for (const users of [1000,2000,3000,4000]) if (!await run(users,false)) break
  } finally {
    agent.destroy()
    await worker.terminate()
  }
}
