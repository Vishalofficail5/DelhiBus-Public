import {stripTypeScriptTypes} from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {get} from 'node:http'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {createTrackerServer} from '../server.ts'
import {readPositions} from '../live.ts'
import {project,trafficBox,unpackRoads,covers} from '../public/tracker.ts'
import {packRoad} from '../observations.ts'

async function localSite(t:any,feed:()=>Promise<any>=async()=>({vehicles:[]})) {
  const sample={
    index:{groups:[],stops:[]},
    routes:new Map([['1919',{group:{dirs:[{id:'1919'}]},patterns:[{shape:'line'}]}]]),
    shapes:new Map([['line',[28.6,77.25,28.61,77.25]]]),
    route:(id:any)=>({id})
  }
  const server=createTrackerServer(sample,feed)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const origin='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port
  return (path:any,options?:any)=>fetch(origin+path,options)
}

test('the tracker keeps its brand in the tab title',async t=>{
  const request=await localSite(t)
  assert.match(await (await request('/')).text(),/<title>Delhi BUS<\/title>/)
  assert.doesNotMatch(await (await request('/app.js')).text(),/document\.title\s*=/)
})

test('the tracker and information pages give credit and offer local feedback',async t=>{
  const request=await localSite(t)
  const home=await (await request('/')).text()
  const credit='Bus data provided by Delhi Transport Stack, Government of NCT of Delhi.'
  assert.ok(home.includes(credit))
  for (const path of ['/privacy','/terms','/disclaimer','/contact']) {
    assert.ok(home.includes('href="'+path+'"'))
    const response=await request(path)
    assert.equal(response.status,200)
    const html=await response.text()
    assert.ok(html.includes(credit))
    assert.doesNotMatch(html,/github\.com|mailto:|<form\b/i)
    if(path==='/contact') assert.match(html,/Copy note/)
  }
})

test('feedback copies locally and selects the note if copying is blocked',async()=>{
  const script=await readFile(new URL('../public/info.ts',import.meta.url),'utf8')
  let copied,selected
  const feedback:any={value:'Route 425',focus(){},select(){selected=this.value}}
  const elements:any={feedback,copy:{},copied:{}}
  const clipboard={writeText(text:any){copied=text}}
  runInNewContext(stripTypeScriptTypes(script),{
    document:{getElementById:(id:any)=>elements[id]},
    navigator:{clipboard}
  })
  await elements.copy.onclick()
  assert.equal(copied,feedback.value)
  assert.match(elements.copied.textContent,/Nothing was sent/)
  feedback.value=' '
  feedback.oninput()
  assert.equal(elements.copy.disabled,true)
  assert.equal(elements.copied.textContent,'')
  clipboard.writeText=async()=>{throw new Error('Copy blocked')}
  feedback.value='Stop missing'
  feedback.oninput()
  assert.equal(elements.copy.disabled,false)
  await elements.copy.onclick()
  assert.equal(selected,feedback.value)
  assert.match(elements.copied.textContent,/Use Copy/)
})

test('local pages limit browser access and only serve public assets',async t=>{
  const request=await localSite(t)
  const response=await request('/app.js')
  assert.equal(response.status,200)
  const policy=response.headers.get('content-security-policy')!
  assert.match(policy,/frame-ancestors 'none'/)
  assert.match(policy,/connect-src 'self'/)
  assert.doesNotMatch(policy,/unsafe-inline/)
  assert.equal(response.headers.get('x-content-type-options')!,'nosniff')
  assert.match(response.headers.get('permissions-policy')!,/geolocation=\(self\)/)
  for (const path of ['/server.js','/security.js','/package.json','/live.js','/depots.json']) {
    assert.equal((await request(path)).status,404)
  }
  const blocked=await request('/api/route?id=1919',{method:'POST'})
  assert.equal(blocked.status,405)
  assert.equal(blocked.headers.get('allow')!,'GET, HEAD')
  assert.equal((await request('/api/index',{method:'HEAD'})).status,200)
  const otherHost=await new Promise((resolve,reject)=>{
    get(response.url,{headers:{host:'other.invalid'}},res=>{
      res.resume()
      resolve(res.statusCode)
    }).on('error',reject)
  })
  assert.equal(otherHost,403)
})

test('route and live requests accept known parameters and reject unrelated origins',async t=>{
  const request=await localSite(t)
  const path='/api/live?id=1919&traffic=1'
  assert.deepEqual(await (await request('/api/route?id=1919')).json(),{id:'1919'})
  assert.deepEqual((await (await request(path)).json()).buses,[])
  for (const headers of [{origin:'https://other.invalid'},{'sec-fetch-site':'cross-site'}]) {
    assert.equal((await request(path,{headers})).status,403)
  }
  assert.equal((await request('/api/live?id=1919&id=1920')).status,400)
  assert.equal((await request('/api/live?id=1919&traffic=2')).status,400)
  assert.equal((await request('/api/route?id=unknown')).status,404)
  for (const query of ['box=1,1,1,2','box=0,0,3','box=1,a,2,2','box=1,1,2,2&traffic=1','depots=0','depots=1&depots=1']) {
    assert.equal((await request('/api/live?id=1919&'+query)).status,400,query)
  }
})

test('unchanged schedules return no body and live responses stay out of the browser cache',async t=>{
  const request=await localSite(t)
  for (const path of ['/api/catalog','/api/route?id=1919']) {
    const first=await request(path)
    const tag=first.headers.get('etag')!
    assert.ok(tag)
    assert.match(first.headers.get('cache-control')!,/private, no-cache/)
    const repeat=await request(path,{headers:{'if-none-match':tag}})
    assert.equal(repeat.status,304)
    assert.equal(await repeat.text(),'')
    const changed=await request(path,{headers:{'if-none-match':'"old"'}})
    assert.equal(changed.status,200)
    assert.deepEqual(await changed.json(),await first.json())
  }
  const live=await request('/api/live?id=1919')
  assert.equal(live.headers.get('cache-control')!,'no-store')
  assert.equal(live.headers.get('etag')!,null)
})

test('live replies separate viewport traffic and depot lists, and refresh as the feed changes',async t=>{
  const now=Math.floor(Date.now()/1000)
  const moving={route:'1919',trip:'one',id:'moving',lat:28.601,lon:77.25,time:now-30}
  const yard={route:'1919',id:'yard',lat:28.538202,lon:77.267342,time:now}
  let vehicles=[moving,yard]
  const request=await localSite(t,async()=>({vehicles}))
  const get=async (params:any)=>(await request('/api/live?id=1919'+params)).json()
  const plain=await get('')
  assert.ok(plain.buses.find((b:any)=>b.id==='yard').area)
  assert.equal(plain.parked,undefined)
  assert.equal(plain.segments,undefined)
  assert.equal(plain.roads,undefined)
  vehicles=[{...moving,lat:28.604,time:now},yard]
  assert.equal((await get('')).buses[0].lat,28.604)
  const area=trafficBox(project(28.602,77.25),390,405,16)
  const inside=await get('&box='+area)
  assert.equal(unpackRoads(inside).length,1)
  assert.equal(inside.parked,undefined)
  const outside=await get('&box='+trafficBox(project(28.9,77.25),390,405,16))
  assert.deepEqual(unpackRoads(outside),[])
  const depots=await get('&depots=1')
  assert.equal(depots.parked[0].id,'yard')
  assert.equal(depots.roads,undefined)
  vehicles=[{...yard,time:now-181}]
  assert.deepEqual((await get('&depots=1')).parked,[])
  assert.deepEqual((await get('')).buses,[])
})

test('traffic keeps road bends and requests full detail when zooming in',()=>{
  const bent:[number,number,number[]]=[123,26,[2860000,7725000,2860105,7725200,2860280,7725000]]
  for (const step of [1,2,5]) {
    const [time,speed,coords]=unpackRoads({step,roads:[packRoad(bent,step)]})[0]
    assert.equal(time,bent[0])
    assert.equal(speed,bent[1])
    assert.equal(coords.length,bent[2].length)
    assert.ok(coords.every((n:any,i:any)=>Math.abs(n-bent[2][i])<=step/2))
  }
  assert.ok(covers([1,1,22,22],[2,2,20,20]))
  assert.ok(!covers([1,1,22,22],[2,2,3,3]))
  assert.ok(!covers([1,1,3,3],[2,2,4,4]))
})

test('cached route and depot replies expire even when the GPS snapshot stays the same',async t=>{
  const start=Date.now()
  const time=Math.floor(start/1000)-180
  const feed={vehicles:[{route:'1919',id:'yard',lat:28.538202,lon:77.267342,time}]}
  const request=await localSite(t,async()=>feed)
  const clock=t.mock.method(Date,'now',()=>start)
  const path='/api/live?id=1919&depots=1'
  const first=await (await request(path)).json()
  assert.equal(first.buses.length,1)
  assert.equal(first.parked.length,1)
  assert.deepEqual(await (await request(path)).json(),first)
  clock.mock.mockImplementation(()=>start+1000)
  const expired=await (await request(path)).json()
  assert.equal(expired.now,first.now+1)
  assert.deepEqual(expired.buses,[])
  assert.deepEqual(expired.parked,[])
})

test('live requests are limited separately and timetable access remains available',async t=>{
  const request=await localSite(t)
  for(let i=0;i<20;i++) assert.equal((await request('/api/live?id=1919')).status,200)
  const limited=await request('/api/live?id=1919',{headers:{'x-forwarded-for':'192.0.2.1'}})
  assert.equal(limited.status,429)
  assert.ok(Number(limited.headers.get('retry-after')!)>0)
  assert.equal((await request('/api/route?id=1919')).status,200)
  assert.equal((await request('/privacy')).status,200)
})

test('an oversized position stream stops before decoding',async()=>{
  const block=Buffer.alloc(1024*1024)
  await assert.rejects(readPositions(Array(9).fill(block)),/size limit/)
})
