import {loadPackedSchedule} from '../schedule.ts'
import {readDatabase,withDatabase} from './database.ts'
import {connect} from './storage.ts'

let sentry:any
const last=new Map()
export function report(message:any) {
  if (Date.now()-(last.get(message)||0)<60000) return
  last.set(message,Date.now())
  console.error(message)
  sentry?.captureMessage(message,'error')
}

export async function runtime() {
  if (process.env.SENTRY_DSN) {
    sentry=await import('@sentry/node')
    sentry.init({dsn:process.env.SENTRY_DSN,sendDefaultPii:false,defaultIntegrations:false,
      beforeSend:(event:any)=>({message:event.message,level:event.level,event_id:event.event_id,timestamp:event.timestamp} as typeof event)})
  }
  const schedule=process.env.DATABASE_URL ? await withDatabase(process.env.DATABASE_URL,readDatabase) : loadPackedSchedule()
  const redis=process.env.REDIS_URL ? await connect(process.env.REDIS_URL,report) : null
  return {schedule,redis,report}
}
