import assert from 'node:assert/strict'
import {runtime} from '../production/runtime.ts'
import {loadPackedSchedule} from '../schedule.ts'
import {collector,sharedFeed,sharedLimit} from '../production/storage.ts'

if (!process.env.DATABASE_URL || !process.env.REDIS_URL || process.env.CI!=='true') throw Error('Requires isolated CI services')
const {schedule,redis}=await runtime()
try {
  assert.deepEqual(schedule.index,loadPackedSchedule().index)
  await collector(schedule,redis,async()=>({vehicles:[{id:'test',route:'1919',lat:28.61,lon:77.24,time:Math.floor(Date.now()/1000)}]}))()
  const {snapshot}=await sharedFeed(schedule,redis)()
  assert.equal(snapshot.byGroup.get(schedule.routes.get('1919').group)[0].id,'test')
  for (let i=0;i<21;i++) assert.equal(await sharedLimit(redis)('192.0.2.1',true),i<20)
} finally {await redis!.close()}
