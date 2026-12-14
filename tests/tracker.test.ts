import test from 'node:test'
import assert from 'node:assert/strict'
import {decode} from '../live.ts'
import {loadSchedule} from '../schedule.ts'
import {depotAt, movement, observe} from '../observations.ts'
import {track,departures,dayTime,timeLabel,project,trafficLine} from '../public/tracker.ts'

test('VehiclePositions decodes GPS, route and vehicle ID and ignores invalid fixes',()=>{
  const msg=(id:any,...bytes:any[])=>[id*8+2,bytes.length,...bytes]
  const field=(id:any,value:any)=>msg(id,...Buffer.from(value))
  const float=(id:any,n:any)=>{
    const b=Buffer.alloc(4)
    b.writeFloatLE(n)
    return [id*8+5,...b]
  }
  const entity=(time:any,lat:any)=>msg(2,...msg(4,...msg(1,...field(5,'1919')),
    ...msg(2,...float(1,lat),...float(2,77.25)),40,time,...msg(8,...field(1,'fixture'))))
  const data=Buffer.from([...msg(1,...field(1,'2.0')),...entity(100,28.5),...entity(99,28.6),...entity(110,0)])
  const [bus]=decode(data,120)
  assert.equal(bus.route,'1919')
  assert.equal(bus.time,100)
  assert.equal(bus.id,'fixture')
  assert.equal(bus.lat,28.5)
  assert.equal(bus.lon,77.25)
  assert.equal(bus.speed,null)
  assert.throws(()=>decode(data.subarray(0,9)))
})

const points=[0,1,2].map(i=>({lat:28.6+i*.01,lon:77.25,id:String(i),name:'stop '+i}))
const full={points,ids:['0','1','2'],runs:[[3600,3900,4200]]}
const short={points:points.slice(0,2),ids:['0','1'],runs:[[7200,7500]]}
const dir={patterns:[full,short]}
const gps={trip:'1919_01_00_123',time:10000,lat:28.605,lon:77.25}

test('estimates only upcoming stops and excludes stops beyond a known short trip',()=>{
  const result=track(gps,dir,[])
  assert.equal(result.next.id,'1')
  assert.equal(result.arrivals.has('0'),false)
  assert.equal(Math.round(result.arrivals.get('1')),10150)
  assert.equal(Math.round(result.arrivals.get('2')),10450)
  assert.equal(track({...gps,trip:'1919_02_00_456'},dir,[]).arrivals.has('2'),false)
  assert.equal(departures(dir,'1').length,2)
  assert.equal(departures(dir,'2').length,1)
})

test('depot boundaries distinguish parked buses from roadside stops',()=>{
  assert.equal(track({...gps,lat:28.1},dir,[]).arrivals.size,0)
  const inside={lat:28.538202,lon:77.267342,id:'fixture',time:1000,route:'route1'}
  const depot=depotAt(inside)
  assert.equal(depot.name,'Kalkaji Bus Depot')
  assert.equal(depotAt({lat:28.51206,lon:77.2487}),undefined)
  const observeFeed=observe({routes:new Map(),shapes:new Map()})
  assert.equal(observeFeed([inside],1000).parked[0].area,depot.id)
  assert.equal(observeFeed([inside],1181).parked.length,0)
  assert.equal(track({...gps,area:depot.id},dir,[depot]).arrivals.size,0)
  assert.ok(track({...gps,speed:0},dir,[gps]).arrivals.size>0)
  assert.equal(track({...gps,speed:0},dir,[]).depot,undefined)
  assert.equal(timeLabel(dayTime(0)),'05:30')
  assert.equal(timeLabel(25*3600),'01:00')
})

test('traffic uses measured distance on the road and rejects stale, stationary and unrelated samples',()=>{
  const line=[28.6,77.25,28.61,77.25]
  const start={...gps,lat:28.603}
  const end={...gps,time:gps.time+40}
  const [time,speed,path]=movement(line,start,end)!
  assert.equal(time,end.time)
  assert.equal(speed,20)
  assert.deepEqual(path,[2860300,7725000,2860500,7725000])
  for(const patch of [{time:gps.time+121},{lat:start.lat},{trip:'other'},{lon:77.30},{lat:28.601}]) {
    assert.equal(movement(line,start,{...end,...patch}),undefined)
  }
})

test('traffic bounds include bends and match the same coordinates as the route markers',()=>{
  const coords=[2860000,7725000,2861000,7723000,2859000,7727000,2860200,7725100]
  const line=trafficLine(coords)
  assert.deepEqual([...line.points.slice(0,2)],project(28.6,77.25))
  assert.deepEqual([line.left,line.top],project(28.61,77.23))
  assert.deepEqual([line.right,line.bottom],project(28.59,77.27))
})

test('all downloaded Delhi directions have stop sequences and searchable times',()=>{
  const data=loadSchedule()
  assert.ok(data.index.groups.length>1000)
  const stops=new Set(data.index.stops.map((s:any)=>s.id))
  for (const route of data.routes.values()) {
    assert.ok(route.patterns.length>0,route.id)
    for(const p of route.patterns) {
      assert.ok(p.ids.every((id:any)=>stops.has(id)),route.id)
      assert.ok(p.runs.every((run:any)=>run.length===p.ids.length && run.every(Number.isFinite)),route.id)
    }
  }
  const group=data.index.groups.find((g:any)=>g.number==='425')
  assert.equal(group.dirs.length,2)
  const {dirs}=data.route(group.dirs[0].id)!
  assert.deepEqual(dirs.map((d:any)=>d.patterns[0].ids.length).sort(),[38,40])
  assert.ok(dirs.every((d:any)=>d.line.length>0))
  assert.ok(dirs.some((d:any)=>d.patterns.length>1))
})
