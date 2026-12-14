import {createClient} from 'redis'
import {createHash} from 'node:crypto'
import {observe} from '../observations.ts'

const key='delhibus:v1:snapshot'
export async function connect(url:any,report:any) {
  const client=createClient({url,disableOfflineQueue:true,
    commandOptions:{timeout:3000,rejectInFlight:true},socket:{connectTimeout:5000}})
  client.on('error',()=>report('Redis connection error'))
  const deadline=setTimeout(()=>client.destroy(),10000)
  try {await client.connect()} finally {clearTimeout(deadline)}
  return client
}

export function collector(schedule:any,redis:any,download:any) {
  const processFeed=observe(schedule)
  return async ()=>{
    // One poll per interval, even during a rolling restart.
    if (!await redis.set(key+':poll','1',{NX:true,EX:30})) return
    const feed=await download()
    const now=Math.floor(Date.now()/1000)
    if (!feed.vehicles?.some((v:any)=>now-v.time<=180 && v.time<=now+30)) throw Error('GPS unavailable')
    const {byGroup,parked,segments,bounds}=processFeed(feed.vehicles,now)
    const groups=[...byGroup].map(([group,buses])=>[group.dirs[0].id,buses])
    await redis.set(key,JSON.stringify({now,groups,parked,segments,bounds}),{EX:90})
  }
}

export function sharedFeed(schedule:any,redis:any) {
  let next=0,pending:any
  async function read() {
    const value=await redis.get(key)
    if (!value) return {error:'Waiting for fresh GPS data'}
    const {now,groups,parked,segments,bounds}=JSON.parse(value)
    const byGroup=new Map()
    for (const [id,buses] of groups) {
      const route=schedule.routes.get(id)
      if (route) byGroup.set(route.group,buses.filter((b:any)=>schedule.routes.get(b.route)?.group===route.group))
    }
    return {snapshot:{byGroup,parked,segments,bounds},updated:now}
  }
  return ()=>{
    if (Date.now()>=next) {
      next=Date.now()+3000
      pending=read()
    }
    return pending
  }
}

const increment="local n=redis.call('INCR',KEYS[1]) if n==1 then redis.call('EXPIRE',KEYS[1],60) end return n"
export function sharedLimit(redis:any) {
  return async(ip:any,live:any)=>{
    const id='delhibus:requests:'+createHash('sha256').update(ip).digest('hex')
    const count=(k:any)=>redis.eval(increment,{keys:[k],arguments:[]})
    return await count(id)<=60 && (!live || await count(id+':live')<=20)
  }
}
