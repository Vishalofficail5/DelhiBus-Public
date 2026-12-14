export function project(lat:number,lon:number) {
  return [(lon+180)/360,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2]
}

// Round out to roughly kilometre-wide cells. Never send a precise map centre.
export const trafficGrid=32768
export function trafficBox([x,y]:number[],width:number,height:number,zoom:number) {
  const unit=2*256*2**zoom
  return [Math.floor((x-width/unit)*trafficGrid),Math.floor((y-height/unit)*trafficGrid),
    Math.ceil((x+width/unit)*trafficGrid),Math.ceil((y+height/unit)*trafficGrid)]
}

export function covers(box:any,view:any) {
  return box && view && roadStep(box)<=roadStep(view) &&
    box[0]<=view[0] && box[1]<=view[1] && box[2]>=view[2] && box[3]>=view[3]
}

export function roadStep([left,top,right,bottom]:any) {
  const cells=Math.min(right-left,bottom-top)
  return cells>=16?5:cells>=6?2:1
}

export function unpackRoads(data:any) {
  if (!data.roads) return data.segments || []
  return data.roads.map((row:any)=>{
    let lat=2850000,lon=7700000
    const coords=[]
    for (let i=2;i<row.length;i+=2) {
      lat+=row[i]*data.step
      lon+=row[i+1]*data.step
      coords.push(lat,lon)
    }
    return [row[0],row[1],coords]
  })
}

export function fitView(places:any,width:any,height:any,depot=false) {
  const points=places.map((p:any)=>project(p.lat,p.lon))
  const xs=points.map((p:any)=>p[0]),ys=points.map((p:any)=>p[1])
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys)
  const padding=depot?150:Math.min(222,height-126)
  const k=Math.min((width-134)/(maxX-minX),(height-padding)/(maxY-minY))
  const zoom=Math.max(8,Math.min(18,Math.log2(Math.max(1,k)/256)))
  return {center:[(minX+maxX)/2,(minY+maxY)/2],zoom}
}

export function trafficLine(coords:any) {
  const points=new Float64Array(coords.length)
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(let i=0;i<coords.length;i+=2) {
    const [x,y]=project(coords[i]/1e5,coords[i+1]/1e5)
    points[i]=x
    points[i+1]=y
    left=Math.min(left,x)
    right=Math.max(right,x)
    top=Math.min(top,y)
    bottom=Math.max(bottom,y)
  }
  return {points,left,right,top,bottom}
}

export function distance(a:{lat:number;lon:number},b:{lat:number;lon:number}) {
  return Math.hypot(111200*(a.lat-b.lat), 97600*(a.lon-b.lon))
}

export function dayTime(epoch:number) {
  return (Math.floor(epoch)+19800)%86400
}

export function timeLabel(seconds:number) {
  const minutes = Math.floor(seconds/60)
  return [Math.floor(minutes/60)%24,minutes%60].map(x=>String(x).padStart(2,'0')).join(':')
}

function departure(trip:any) {
  const match = trip.match(/^\d+_(?:FULL_|SHORT_)?(\d{1,2})_(\d{2})(?:_|$)/)
  return match ? +match[1]*3600 + +match[2]*60 : -1
}

export function nearestSegment(bus:any, points:any) {
  let best = {distance:Infinity} as {distance:number;index:number;fraction:number}
  for (let i=1;i<points.length;i++) {
    const a = points[i-1], b = points[i]
    const x = (b.lon-a.lon)*97600, y = (b.lat-a.lat)*111200
    const dx = (bus.lon-a.lon)*97600, dy = (bus.lat-a.lat)*111200
    const fraction = Math.min(1,Math.max(0,(dx*x+dy*y)/(x*x+y*y || 1)))
    const gap = Math.hypot(dx-x*fraction,dy-y*fraction)
    if (gap < best.distance) best = {distance:gap, index:i, fraction}
  }
  return best
}

export function track(bus:any, dir:any, depots:any) {
  const planned = departure(bus.trip)
  const exact = dir.patterns.filter((p:any)=>p.runs.some((run:any)=>run[0]===planned))
  const pattern = exact.length===1 ? exact[0] : dir.patterns[0]
  const depot = bus.area && depots.find((d:any)=>d.id===bus.area)
  const tracked = {...bus,dir,pattern,depot,arrivals:new Map()}
  if (!pattern || depot) return tracked
  const run = pattern.runs.find((t:any)=>t[0]===planned) || pattern.runs[0]
  const points = pattern.points
  const {distance:gap,index:i,fraction:f} = nearestSegment(bus,points)
  tracked.near = points.reduce((a:any,b:any)=>distance(a,bus)<distance(b,bus)?a:b)
  if (gap>450 || (i===points.length-1 && f>=0.98)) return tracked
  tracked.next = points[i]
  // Estimate remaining time by interpolating the timetable between the two closest stops.
  const progress = run[i-1]+(run[i]-run[i-1])*f
  for (let j=i;j<run.length;j++) {
    if (run[j]>=progress && !tracked.arrivals.has(points[j].id)) {
      tracked.arrivals.set(points[j].id, bus.time + run[j]-progress)
    }
  }
  return tracked
}

export function departures(dir:any, stop?:string) {
  const rows:any = []
  for (const p of dir.patterns) {
    p.ids.forEach((id:any,i:any)=>{
      if (stop ? id!==stop : i!==0) return
      for (const run of p.runs) rows.push({time:run[i], end:p.points.at(-1).name, terminal:i===p.ids.length-1})
    })
  }
  return rows.sort((a:any,b:any)=>a.time-b.time)
}
