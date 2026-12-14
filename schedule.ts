import {existsSync,readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {join} from 'node:path'
import {homedir} from 'node:os'

const folder = process.env.GTFS_DIR || join(homedir(), 'Downloads', 'delhi_buses_static_gtfs_v1')

function read(name:any, consume:any) {
  const csv = readFileSync(join(folder, name + '.txt'), 'utf8')
  for (let start = csv.indexOf('\n') + 1; start < csv.length;) {
    const end = csv.indexOf('\n', start)
    const line = csv.slice(start, end < 0 ? csv.length : end).trim()
    if (line.includes('"')) {
      const cells = [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)]
      consume(cells.map(m => m[1].replace(/^"|"$/g, '').replaceAll('""','"')))
    } else if (line) consume(line.split(','))
    if (end < 0) break
    start = end + 1
  }
}

function seconds(t:any) {
  const [h,m,s] = t.split(':')
  return +h*3600 + +m*60 + +s
}

export function loadSchedule() {
  if (!process.env.GTFS_DIR && !existsSync(folder)) return loadPackedSchedule()
  return readSchedule()
}

export function readSchedule() {
  const routes = new Map(), trips = new Map(), stops = new Map(), shapes = new Map()
  const groups = new Map()
  read('stops', ([id,,name,lat,lon]:any) => {
    stops.set(id,{id,name:name.trim(),lat:+lat,lon:+lon, routes:new Set()})
  })
  read('routes', ([agency,id,,code,desc]:any) => {
    const number = code.replace(/(UP|DOWN)\d*$/,'') || code
    if (!groups.has(number)) groups.set(number,{number,dirs:[]})
    const group = groups.get(number)
    group.dirs.push({agency,id,desc,code})
    routes.set(id,{id,number,patterns:[],group,byPattern:new Map()})
  })
  read('trips', ([route,,id,,,,,shape]:any) => {
    if (routes.has(route)) trips.set(id,{id,route,shape,ids:[],times:[]})
  })
  read('stop_times', ([id,t,,stop,seq]:any) => {
    const trip = trips.get(id)
    if (!trip || !stops.has(stop)) return
    trip.ids[+seq] = stop
    trip.times[+seq] = seconds(t)
  })
  for (const trip of trips.values()) {
    const r = routes.get(trip.route)
    const ids = trip.ids.filter(Boolean)
    if (!ids.length) continue
    const key = trip.shape + ':' + ids.join(',')
    if (!r.byPattern.has(key)) {
      r.byPattern.set(key, r.patterns.length)
      r.patterns.push({ids,shape:trip.shape, runs:[], full:trip.id.includes('_FULL_')})
      for (const id of ids) stops.get(id).routes.add(r.id)
    }
    const p = r.patterns[r.byPattern.get(key)]
    p.runs.push(trip.times.filter(Number.isFinite))
  }
  trips.clear()
  for (const r of routes.values()) {
    r.patterns.sort((a:any,b:any) => Number(b.full)-Number(a.full) || b.ids.length-a.ids.length || b.runs.length-a.runs.length)
    for (const p of r.patterns) p.runs.sort((a:any,b:any)=>a[0]-b[0])
    r.byPattern.clear()
  }
  read('shapes', ([id,lat,lon]:any) => {
    if (!shapes.has(id)) shapes.set(id,[])
    shapes.get(id).push(+lat,+lon)
  })
  const index = {
    groups:[...groups.values()],
    stops:[...stops.values()].filter(s=>s.routes.size).map(s=>({...s,routes:[...s.routes]}))
  }
  return timetable(index,routes,shapes)
}

export const packedFile=new URL('./timetable.json.gz',import.meta.url)

export function loadPackedSchedule(bytes=readFileSync(packedFile),stops?:any) {
  const {index,patterns,shapes}=JSON.parse(gunzipSync(bytes).toString())
  if (stops) index.stops=stops
  const routes=new Map()
  for (const group of index.groups) {
    for (const {id} of group.dirs) {
      routes.set(id,{id,number:group.number,patterns:patterns[id],group})
    }
  }
  return timetable(index,routes,new Map(shapes))
}

function timetable(index:any,routes:any,shapes:any) {
  const stops=new Map<string,any>(index.stops.map((stop:any)=>[stop.id,stop]))
  function route(id:any) {
    const entry = routes.get(id)
    if (!entry) return
    const used = new Set<string>()
    const dirs = entry.group.dirs.map(({id}:any)=>{
      const {patterns} = routes.get(id)
      for (const p of patterns) for (const stop of p.ids) used.add(stop)
      return {id,patterns, line:shapes.get(patterns[0]?.shape) || []}
    })
    return {dirs, stops:[...used].map(id=>{const {name,lat,lon}=stops.get(id);return {id,name,lat,lon}})}
  }
  return {routes,index,route,shapes}
}
