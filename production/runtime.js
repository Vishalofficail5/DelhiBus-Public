import {loadPackedSchedule} from '../schedule.js'
import {readDatabase,withDatabase} from './database.js'
import {connect} from './storage.js'

let sentry
const last=new Map()
export function report(message) {
  if (Date.now()-(last.get(message)||0)<60000) return
  last.set(message,Date.now())
  console.error(message)
  sentry?.captureMessage(message,'error')
}

export async function runtime() {
  if (process.env.SENTRY_DSN) {
    sentry=await import('@sentry/node')
    sentry.init({dsn:process.env.SENTRY_DSN,sendDefaultPii:false,defaultIntegrations:false,
      beforeSend:event=>({message:event.message,level:event.level,event_id:event.event_id,timestamp:event.timestamp})})
  }
  const schedule=process.env.DATABASE_URL ? await withDatabase(process.env.DATABASE_URL,readDatabase) : loadPackedSchedule()
  const redis=process.env.REDIS_URL ? await connect(process.env.REDIS_URL,report) : null
  return {schedule,redis,report}
}
