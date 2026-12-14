import pg from 'pg'
import {loadPackedSchedule} from '../schedule.ts'

export async function withDatabase(url:any,fn:any) {
  const db=new pg.Client({connectionString:url,connectionTimeoutMillis:8000})
  await db.connect()
  try {return await fn(db)} finally {await db.end()}
}

export async function readDatabase(db:any) {
  const {rows}=await db.query(`SELECT t.schedule,
    (SELECT json_agg(json_build_object('id',id,'name',name,'lat',ST_Y(point),
      'lon',ST_X(point),'routes',routes) ORDER BY ordinal) FROM delhibus_stops) AS stops
    FROM delhibus_timetable t WHERE active`)
  if (!rows[0]?.stops?.length) throw Error('No timetable')
  return loadPackedSchedule(rows[0].schedule,rows[0].stops)
}
