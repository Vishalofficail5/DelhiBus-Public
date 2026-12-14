import {writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {packedFile,readSchedule} from './schedule.ts'

const {index,routes,shapes}=readSchedule()
const patterns=Object.fromEntries([...routes].map(([id,route])=>[id,route.patterns]))
if (!routes.size || !index.stops.length || !shapes.size || (Object.values(patterns) as any[][]).some(list=>!list.length)) {
  throw Error('The downloaded timetable is incomplete. Check GTFS_DIR.')
}
const bytes=gzipSync(JSON.stringify({index,patterns,shapes:[...shapes]}))
writeFileSync(packedFile,bytes)
console.log('Packed',routes.size,'directions and',index.stops.length,'stops into',bytes.length,'bytes.')
