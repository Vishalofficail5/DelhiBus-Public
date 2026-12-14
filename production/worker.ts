import {runtime,report} from './runtime.ts'
import {collector} from './storage.ts'
import {download} from '../live.ts'
import {setTimeout as wait} from 'node:timers/promises'

if (!process.env.REDIS_URL || !process.env.DTC_REALTIME_API_KEY) throw Error('Configure Redis and the live feed before starting the worker')
const {schedule,redis}=await runtime().catch(()=>{throw Error('Cannot start worker storage. Check database and Redis settings.')})
const collect=collector(schedule,redis,download)
while (true) {
  const start=Date.now()
  try {await collect()} catch {report('GPS collection failed or data is stale')}
  await wait(Math.max(1000,30100-(Date.now()-start)))
}
