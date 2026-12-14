import {readFileSync} from 'node:fs'
import {loadPackedSchedule,packedFile} from '../schedule.ts'
import {withDatabase} from './database.ts'

if (!process.env.DATABASE_URL) throw Error('Configure DATABASE_URL first')
const bytes=readFileSync(packedFile)
const {index}=loadPackedSchedule(bytes)
await withDatabase(process.env.DATABASE_URL,async (db:any)=>{
  await db.query('BEGIN')
  try {
    await db.query(`CREATE EXTENSION IF NOT EXISTS postgis;
      CREATE TABLE IF NOT EXISTS delhibus_timetable(active boolean PRIMARY KEY CHECK(active),schedule bytea NOT NULL);
      CREATE TABLE IF NOT EXISTS delhibus_stops(id text PRIMARY KEY,ordinal integer NOT NULL,name text NOT NULL,
        point geometry(Point,4326) NOT NULL,routes jsonb NOT NULL);
      CREATE INDEX IF NOT EXISTS delhibus_location ON delhibus_stops USING gist(point)`)
    await db.query('INSERT INTO delhibus_timetable VALUES(true,$1) ON CONFLICT(active) DO UPDATE SET schedule=excluded.schedule',[bytes])
    await db.query('DELETE FROM delhibus_stops')
    await db.query(`INSERT INTO delhibus_stops SELECT s->>'id',n,s->>'name',
      ST_SetSRID(ST_MakePoint((s->>'lon')::float8,(s->>'lat')::float8),4326),s->'routes'
      FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS records(s,n)`,[JSON.stringify(index.stops)])
    await db.query('COMMIT')
    console.log('Imported stops:',index.stops.length)
  } catch {
    await db.query('ROLLBACK')
    throw Error('Timetable import failed')
  }
})
