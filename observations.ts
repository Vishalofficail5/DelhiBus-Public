import {readFileSync} from 'node:fs'
import {project as world,trafficGrid} from './public/tracker.ts'

const {depots} = JSON.parse(readFileSync(new URL('./depots.json',import.meta.url),'utf8'))
export const areas = depots.map((d:any)=>{
  const xs=d.ring.map((p:any)=>p[0]), ys=d.ring.map((p:any)=>p[1])
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.max(...ys),bottom=Math.min(...ys)
  return {...d,left,right,top,bottom,lon:(left+right)/2,lat:(top+bottom)/2}
})

export function depotAt({lat,lon}:any) {
  return areas.find(({ring,left,right,top,bottom}:any)=>{
    if (lon<left || lon>right || lat<bottom || lat>top) return false
    let inside=false
    for (let i=1;i<ring.length;i++) {
      const [x,y]=ring[i-1], [x2,y2]=ring[i]
      if ((y>lat)!==(y2>lat) && lon<x+(lat-y)*(x2-x)/(y2-y)) inside=!inside
    }
    return inside
  })
}

// Project a GPS reading onto the nearest piece of the bus's scheduled road.
function project(line:any,p:any) {
  let best=55**2, hit
  for (let i=2;i<line.length;i+=2) {
    const lat=line[i-2],lon=line[i-1]
    const x=(line[i+1]-lon)*97600,y=(line[i]-lat)*111200
    const a=(p.lon-lon)*97600,b=(p.lat-lat)*111200
    const fraction=Math.max(0,Math.min(1,(a*x+b*y)/(x*x+y*y || 1)))
    const sq=(a-fraction*x)**2+(b-fraction*y)**2
    if (sq<best) {
      best=sq
      hit={i, fraction,lat:lat+y*fraction/111200,lon:lon+x*fraction/97600}
    }
  }
  return hit
}

export function movement(line:any,previous:any,current:any) {
  const dt=current.time-previous.time
  if (!line || dt<15 || dt>120 || current.route!==previous.route || current.trip!==previous.trip) return
  const from=project(line,previous),to=project(line,current)
  if (!from || !to || from.i>to.i || (from.i===to.i && from.fraction>=to.fraction)) return
  const path=[from.lat,from.lon,...line.slice(from.i,to.i),to.lat,to.lon]
  let metres=0
  for(let j=2;j<path.length;j+=2) metres+=Math.hypot((path[j]-path[j-2])*111200,(path[j+1]-path[j-1])*97600)
  const speed=metres*3.6/dt
  // Ignore GPS drift at stops and jumps to a different branch of a loop.
  if (metres<45 || speed>75 || metres>1800) return
  return [current.time,Math.round(speed),path.map(n=>Math.round(n*1e5))]
}

export function segmentBounds([,,coords]:any) {
  let south=Infinity,west=Infinity,north=-Infinity,east=-Infinity
  for (let i=0;i<coords.length;i+=2) {
    south=Math.min(south,coords[i])
    north=Math.max(north,coords[i])
    west=Math.min(west,coords[i+1])
    east=Math.max(east,coords[i+1])
  }
  const [left,top]=world(north/1e5,west/1e5)
  const [right,bottom]=world(south/1e5,east/1e5)
  return [left*trafficGrid,top*trafficGrid,right*trafficGrid,bottom*trafficGrid]
}

// At city scale, omit intermediate points only on nearly straight sections.
export function packRoad([time,speed,coords]:any[],step:number) {
  const output=[time,speed]
  const end=coords.length-2
  const dx=coords[end]-coords[0],dy=coords[end+1]-coords[1]
  const length=dx*dx+dy*dy
  let straight=step>1 && length>0
  for (let i=2;straight && i<end;i+=2) {
    const x=coords[i]-coords[0],y=coords[i+1]-coords[1]
    const t=Math.min(1,Math.max(0,(x*dx+y*dy)/length))
    straight=(x-t*dx)**2+(y-t*dy)**2<=step*step
  }
  let lat=2850000/step,lon=7700000/step
  for (let i=0;i<=end;i+=straight?end:2) {
    const a=Math.round(coords[i]/step),b=Math.round(coords[i+1]/step)
    output.push(a-lat,b-lon)
    lat=a
    lon=b
  }
  return output
}

export function observe(schedule:any) {
  const previous=new Map()
  let last:any, snapshot:any
  return (vehicles:any,now:any)=>{
    if (vehicles===last) return snapshot
    last=vehicles
    const parked=[], segments=[], byDepot=new Map(),byGroup=new Map()
    for (const v of vehicles) {
      if (now-v.time>180) continue
      const depot=depotAt(v)
      const route=schedule.routes.get(v.route)
      if (route) {
        if (!byGroup.has(route.group)) byGroup.set(route.group,[])
        byGroup.get(route.group).push(depot?{...v,area:depot.id}:v)
      }
      if (depot) {
        byDepot.set(v.id,depot)
        parked.push({id:v.id,label:v.label,number:route?.number,area:depot.id,lat:v.lat,lon:v.lon,time:v.time})
        previous.delete(v.id)
        continue
      }
      const prior=previous.get(v.id)
      if (!prior || v.time-prior.time>=15) {
        const segment=prior && movement(schedule.shapes.get(route?.patterns[0]?.shape),prior,v)
        previous.set(v.id,{...v,segment})
      }
      const sample=previous.get(v.id).segment
      if (sample && now-sample[0]<=180) segments.push(sample)
    }
    for (const [id,p] of previous) if (now-p.time>180) previous.delete(id)
    snapshot={parked,byDepot,byGroup,segments,bounds:segments.map(segmentBounds)}
    return snapshot
  }
}
