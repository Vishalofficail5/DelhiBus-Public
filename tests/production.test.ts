import test from 'node:test'
import assert from 'node:assert/strict'
import {collector,sharedFeed,sharedLimit} from '../production/storage.ts'
import {createApp} from '../production/api.ts'
import {loadPackedSchedule} from '../schedule.ts'

function memoryStore() {
  const data=new Map()
  return {
    data,
    async set(k:any,v:any,opts:any) {
      if (opts.NX && data.has(k)) return null
      data.set(k,v)
      return 'OK'
    },
    async get(k:any){return data.get(k)},
    async eval(script:any,{keys:[k]}:any) {
      data.set(k,(data.get(k)||0)+1)
      return data.get(k)
    }
  }
}

test('one GPS poll serves separate API instances and includes traffic on the next poll',async t=>{
  const redis=memoryStore(),schedule=loadPackedSchedule()
  const now=Math.floor(Date.now()/1000)
  const route=schedule.routes.get('1919')
  schedule.shapes.set(route.patterns[0].shape,[28.6,77.25,28.61,77.25])
  let polls=0
  const worker=collector(schedule,redis,async()=>{
    polls++
    return {vehicles:[{id:'one',route:'1919',trip:'a',time:polls===1?now-30:now,
      lat:polls===1?28.601:28.604,lon:77.25}]}
  })
  assert.ok((await sharedFeed(schedule,redis)()).error)
  await Promise.all([worker(),worker()])
  assert.equal(polls,1)
  redis.data.delete('delhibus:v1:snapshot:poll')
  await worker()
  const api=createApp({schedule:loadPackedSchedule(),redis},true)
  t.after(()=>api.close())
  const result=await api.inject({url:'/api/live?id=1919&traffic=1',headers:{host:'example.org','x-vercel-forwarded-for':'192.0.2.2'}})
  assert.equal(result.statusCode,200)
  assert.equal(result.json().buses[0].id,'one')
  assert.equal(result.json().segments.length,1)
})

test('request counts are shared, and schedule requests stay available',async()=>{
  const redis=memoryStore()
  for (let i=0;i<20;i++) assert.equal(await sharedLimit(redis)('192.0.2.1',true),true)
  assert.equal(await sharedLimit(redis)('192.0.2.1',true),false)
  assert.equal(await sharedLimit(redis)('192.0.2.1',false),true)
  assert.equal(await sharedLimit(redis)('192.0.2.2',true),true)
})

test('worker retains the last good reading on a feed failure',async()=>{
  const redis=memoryStore()
  await redis.set('delhibus:v1:snapshot','last good',{})
  await assert.rejects(collector({},redis,async()=>({error:'offline'}))())
  assert.equal(await redis.get('delhibus:v1:snapshot'),'last good')
})
