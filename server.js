import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {loadSchedule} from './schedule.js'
import {getFeed} from './live.js'
import {areas,observe,packRoad} from './observations.js'
import {roadStep} from './public/tracker.js'
import {informationPage} from './information.js'
import {requestGuard} from './security.js'

export const files = new Map([
  ['/info.js','text/javascript'],
  ['/', 'text/html'], ['/style.css','text/css'], ['/app.js','text/javascript'],
  ['/map.js','text/javascript'], ['/tracker.js','text/javascript'], ['/mark.svg','image/svg+xml']
])

export function createTrackerServer(schedule, readFeed=getFeed) {
  return createServer({headersTimeout:10_000, requestTimeout:15_000, maxHeaderSize:8192},
    createTrackerHandler(schedule,readFeed))
}

function sendJson(req,res,entry) {
  res.setHeader('Vary','Accept-Encoding')
  if (entry.tag) {
    res.setHeader('Cache-Control','private, no-cache')
    res.setHeader('ETag',entry.tag)
    if (req.headers['if-none-match']===entry.tag) return res.writeHead(304).end()
  }
  if (!req.headers['accept-encoding']?.includes('gzip')) return res.end(entry.text)
  res.setHeader('Content-Encoding','gzip')
  entry.gzip??=gzipSync(entry.text,{level:entry.tag?9:3})
  res.end(entry.gzip)
}

function scheduleEntry(data) {
  const text=JSON.stringify(data)
  const hash=createHash('sha256').update(text).digest('base64url')
  return {text,tag:'W/"'+hash+'"'}
}

function remember(cache,key,value) {
  if (cache.size>=128) cache.delete(cache.keys().next().value)
  cache.set(key,value)
  return value
}

export function createTrackerHandler(schedule,readFeed=getFeed,hosted=false,options={}) {
  let index,lastSnapshot,lastSecond
  const schedules=new Map(),responses=new Map()
  const observations=observe(schedule)
  const check=requestGuard(hosted,options.production)
  return async (req,res)=>{
    try {
      const url=check(req,res)
      if (url) await serve(url,req,res)
    } catch {
      options.report?.('Tracker request failed')
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  }

  async function serve(url,req,res) {
    const fail = () => res.writeHead(404).end()
    const path = url.pathname
    if (path.startsWith('/api/') && options.allow) {
      const ip=hosted ? req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] : req.clientAddress
      if (!await options.allow(ip,path==='/api/live')) {
        res.setHeader('Retry-After','60')
        return res.writeHead(429).end()
      }
    }
    const page=informationPage(path)
    if (page) {
      res.setHeader('Content-Type','text/html; charset=utf-8')
      return res.end(page)
    }
    if (files.has(path)) {
      const name = path === '/' ? '/index.html' : path
      const file = readFileSync(new URL('./public'+name,import.meta.url))
      res.setHeader('Content-Type',files.get(path)+'; charset=utf-8')
      return res.end(file)
    }
    res.setHeader('Content-Type','application/json')
    if (path === '/api/index') {
      if (!index) {
        // Six decimal places keep stop locations within a tenth of a metre.
        const stops=schedule.index.stops.map(s=>({...s,lat:+s.lat.toFixed(6),lon:+s.lon.toFixed(6)}))
        index=scheduleEntry({...schedule.index,stops,areas})
      }
      return sendJson(req,res,index)
    }
    const id = url.searchParams.get('id')
    const route = schedule.routes.get(id)
    if (!route) return fail()
    if (path === '/api/route') {
      const entry=schedules.get(route.group) || remember(schedules,route.group,scheduleEntry(schedule.route(id)))
      return sendJson(req,res,entry)
    }
    if (path !== '/api/live') return fail()
    const feed = await readFeed()
    const now = Math.floor(Date.now()/1000)
    if (feed.error) options.report?.('GPS feed unavailable')
    else if (feed.vehicles && !feed.vehicles.some(v=>now-v.time<=180)) options.report?.('No recent GPS readings')
    const snapshot=feed.snapshot || observations(feed.vehicles || [],now)
    // fixed: expire cached replies as soon as a GPS age or the underlying feed changes.
    if (snapshot!==lastSnapshot || now!==lastSecond) {
      responses.clear()
      lastSnapshot=snapshot
      lastSecond=now
    }
    const box=url.searchParams.get('box')
    const allTraffic=url.searchParams.has('traffic')
    const depots=url.searchParams.has('depots')
    const key=JSON.stringify([route.group.dirs[0].id,box,allTraffic,depots,feed.error])
    const cached=responses.get(key)
    if (cached) return sendJson(req,res,cached)
    const {byGroup,parked,segments,bounds}=snapshot
    const fresh=b=>now-b.time<=180
    const data={now,buses:(byGroup.get(route.group)||[]).filter(fresh),error:feed.error}
    if (depots) data.parked=parked.filter(fresh)
    if (box || allTraffic) {
      const view=box?box.split(',').map(Number):[]
      const [left,top,right,bottom]=view
      const visible=segments.filter(([time],i)=>{
        if (now-time>180) return false
        const b=bounds[i]
        return !box || (b[0]<=right && b[1]<=bottom && b[2]>=left && b[3]>=top)
      })
      if (box) {
        data.step=roadStep(view)
        snapshot.roads??=new Map()
        if (!snapshot.roads.has(data.step)) snapshot.roads.set(data.step,new Map())
        const packed=snapshot.roads.get(data.step)
        data.roads=visible.map(segment=>{
          if (!packed.has(segment)) packed.set(segment,packRoad(segment,data.step))
          return packed.get(segment)
        })
      } else data.segments=visible
    }
    return sendJson(req,res,remember(responses,key,{text:JSON.stringify(data)}))
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT || 4175)
  createTrackerServer(loadSchedule()).listen(port,'127.0.0.1',()=>console.log('DelhiBus ready at http://127.0.0.1:'+port))
}
