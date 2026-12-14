import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer,get} from 'node:http'
import {gunzipSync} from 'node:zlib'
import catalog from '../api/catalog.ts'
import route from '../api/route.ts'
import live from '../api/live.ts'
import {createTrackerHandler} from '../server.ts'
import {loadPackedSchedule,loadSchedule} from '../schedule.ts'

const host='delhibus.example'
const headers={host,origin:'https://'+host,'sec-fetch-site':'same-origin',
  'x-vercel-forwarded-for':'192.0.2.2','accept-encoding':'gzip'}

async function serve(t:any,handler:any) {
  const server=createServer(handler)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  return (path:any,extra={})=>new Promise<{status:number;body:string}>((resolve,reject)=>{
    get({hostname:'127.0.0.1',port:(server.address() as import('node:net').AddressInfo).port,path,headers:{...headers,...extra}},async res=>{
      const chunks=[]
      for await (const chunk of res) chunks.push(chunk)
      const bytes=Buffer.concat(chunks)
      const body=res.headers['content-encoding']==='gzip'?gunzipSync(bytes):bytes
      resolve({status:res.statusCode!,body:body.toString()})
    }).on('error',reject)
  })
}

test('hosted functions use the packaged timetable and enforce browser access rules',async t=>{
  const index=await serve(t,catalog)
  const details=await serve(t,route)
  const positions=await serve(t,live)
  const result=await index('/api/catalog')
  assert.equal(result.status,200)
  const data=JSON.parse(result.body)
  assert.ok(data.stops.length>6000)
  assert.ok(data.areas.length>0)
  assert.equal((await index('/api/index')).body,result.body)
  const group=data.groups.find((g:any)=>g.number==='425')
  const path='/api/route?id='+group.dirs[0].id
  const response=await details(path)
  assert.equal(response.status,200)
  assert.deepEqual(JSON.parse(response.body).dirs.map((d:any)=>d.id),group.dirs.map((d:any)=>d.id))
  assert.equal((await details(path,{origin:'http://'+host})).status,403)
  assert.equal((await positions('/api/live?id=1919',{origin:'https://other.example'})).status,403)
  assert.equal((await positions('/api/live?id=unknown')).status,404)
  assert.equal((await index('/timetable.json.gz')).status,404)
  assert.equal((await index('/api/catalog',{'x-vercel-forwarded-for':'bad'})).status,403)
})

test('live requests use the visitor address and keep matching vehicles',async t=>{
  const time=Math.floor(Date.now()/1000)
  const feed=async()=>({vehicles:[{id:'bus',route:'1919',time,lat:28.61,lon:77.24}]})
  const request=await serve(t,createTrackerHandler(loadPackedSchedule(),feed,true))
  const path='/api/live?id=1919&traffic=1'
  const result=await request(path)
  assert.equal(result.status,200)
  assert.equal(JSON.parse(result.body).buses[0].id,'bus')
  for (let i=1;i<20;i++) assert.equal((await request(path)).status,200)
  assert.equal((await request(path,{'x-forwarded-for':'192.0.2.3'})).status,429)
  assert.equal((await request(path,{'x-vercel-forwarded-for':'2001:db8::1'})).status,200)
})

test('all packed routes, stops and traffic shapes match the local timetable',()=>{
  const packed=loadPackedSchedule()
  const local=loadSchedule()
  assert.deepEqual(packed.index,local.index)
  assert.deepEqual(packed.shapes,local.shapes)
  for (const group of local.index.groups) {
    const id=group.dirs[0].id
    assert.deepEqual(packed.route(id),local.route(id),group.number)
  }
})
