import {isIP} from 'node:net'
import config from './headers.json' with {type:'json'}

const minute=60_000

export function requestGuard(hosted=false,production=false) {
  const counts=new Map()
  let cleanupAt=0

  return function check(req:any,res:any) {
    for (const {key,value} of config.headers[0].headers) res.setHeader(key,value)
    res.setHeader('Cache-Control','no-store')
    function reject(status:any) {
      res.writeHead(status).end()
      return null
    }
    const host=req.headers.host
    if (production) {
      if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return reject(403)
    } else if (hosted) {
      if (!host || !/^[a-z0-9.-]+$/i.test(host)) return reject(403)
    } else {
      const port=req.socket.localPort
      if (host!=='127.0.0.1:'+port && host!=='localhost:'+port) return reject(403)
    }
    if (req.method!=='GET' && req.method!=='HEAD') {
      res.setHeader('Allow','GET, HEAD')
      return reject(405)
    }
    if (req.headers['transfer-encoding'] || Number(req.headers['content-length'])>0) return reject(413)
    if (req.url.length>1024) return reject(414)
    if (!req.url.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) return reject(400)
    const url=new URL(req.url,(hosted || production && req.secureProxy?'https://':'http://')+host)
    if (!url.pathname.startsWith('/api/')) return hosted?reject(404):url
    if (url.pathname==='/api/catalog') url.pathname='/api/index'

    const site=req.headers['sec-fetch-site']
    if (site && site!=='same-origin' && site!=='none') return reject(403)
    if (req.headers.origin && req.headers.origin!==url.origin) return reject(403)

    // fixed: only Vercel can supply the client address for a hosted function.
    const ip=production ? req.clientAddress : hosted ? req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] : req.socket.remoteAddress
    if (!isIP(ip)) return reject(403)
    const now=Date.now()
    if (now>=cleanupAt) {
      for (const [key,counter] of counts) if (counter.until<=now) counts.delete(key)
      cleanupAt=now+minute
    }
    let count=counts.get(ip)
    if (!count || now>=count.until) {
      count={until:now+minute,requests:0,live:0}
      counts.set(ip,count)
    }
    const live=url.pathname==='/api/live'
    if (++count.requests>60 || (live && ++count.live>20)) {
      res.setHeader('Retry-After',Math.ceil((count.until-now)/1000))
      return reject(429)
    }

    const params=url.searchParams
    if (url.pathname==='/api/index') return params.size?reject(400):url
    if (!live && url.pathname!=='/api/route') return reject(404)
    if (!params.get('id')) return reject(404)
    let expected=1
    if (live) {
      if (params.has('box')) {
        const box=params.get('box')!
        if (!/^-?\d{1,6}(,-?\d{1,6}){3}$/.test(box)) return reject(400)
        const [left,top,right,bottom]=box.split(',').map(Number)
        if (left>=right || top>=bottom) return reject(400)
        expected++
      } else if (params.get('traffic')==='1') expected++
      if (params.get('depots')==='1') expected++
    }
    if (params.size!==expected) return reject(400)
    return url
  }
}
