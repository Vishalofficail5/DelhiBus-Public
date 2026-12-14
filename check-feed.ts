import {download} from './live.ts'
const result = await download()
if (result.error) {
  console.error(result.error, result.code || '')
  process.exitCode = 1
} else {
  const fresh = result.vehicles!.filter(v => Date.now()/1000 - v.time <= 180)
  console.log('Recent GPS positions:', fresh.length, 'of', result.vehicles!.length)
  for (const id of ['1919','1920']) {
    const buses = fresh.filter(v => v.route === id)
    console.log('Route 425 /', id, buses.length, 'recent buses', buses.slice(0,2))
  }
  console.log('Latest GPS time:', new Date(Math.max(0,...result.vehicles!.map(v=>v.time))*1000).toISOString(), new Date().toISOString())
}
