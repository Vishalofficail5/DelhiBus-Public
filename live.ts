const endpoint = 'https://dts-backend.transportstack.in/api/dataset/otd/get-file?agency=delhi-buses&category=realtime_gtfs&filename=VehiclePositions.pb'

// Read GTFS-Realtime protobuf fields. Length-delimited values are slices of the same buffer.
function* fields(buffer:any) {
  let offset = 0
  function integer() {
    let value = 0
    for (let shift = 0; shift < 70; shift += 7) {
      const byte = buffer.readUInt8(offset++)
      value += (byte & 127) * 2 ** shift
      if (byte < 128) return value
    }
    throw Error('Invalid integer')
  }
  while (offset < buffer.length) {
    const tag = integer()
    const field = tag >>> 3
    switch (tag & 7) {
      case 0: yield [field, integer()]; break
      case 1: offset += 8; break
      case 2: {
        const size = integer()
        const start = offset
        offset += size
        if (offset > buffer.length) throw Error('Incomplete feed')
        yield [field, buffer.subarray(start, offset)]
        break
      }
      case 5: yield [field, buffer.readFloatLE(offset)]; offset += 4; break
      default: throw Error('Invalid field')
    }
  }
}

const message = (bytes:any) => bytes ? Object.fromEntries(fields(bytes)) : {}
const str = (field:any) => field?.toString().trim() || ''

export function decode(bytes:any, now = Date.now()/1000) {
  let header
  const latest = new Map()
  for (const [tag, raw] of fields(bytes)) {
    if (tag === 1) header = message(raw)
    if (tag !== 2) continue
    const entity = message(raw)
    if (!entity[4] || entity[2]) continue
    const vehicle = message(entity[4])
    const trip = message(vehicle[1])
    const pos = message(vehicle[2])
    const info = message(vehicle[8])
    const id = str(info[1]) || str(info[2]) || str(entity[1])
    const time = vehicle[5]
    if (!id || !(time > 0 && time <= now + 60) || !(pos[1] > 27 && pos[1] < 30 && pos[2] > 75 && pos[2] < 79)) continue
    if (latest.get(id)?.time >= time) continue
    latest.set(id, {
      id, label: str(info[3]) || str(info[2]) || id, route: str(trip[5]), trip: str(trip[1]),
      lat: pos[1], lon: pos[2], time, speed: pos[5] >= 0 && pos[5] <= 40 ? Math.round(pos[5]*3.6) : null
    })
  }
  if (!header?.[1]) throw Error('Missing feed header')
  return [...latest.values()]
}

export async function readPositions(body:any) {
  const chunks=[]
  let size=0
  for await (const chunk of body) {
    size+=chunk.byteLength
    if (size>8*1024*1024) throw Error('Position feed exceeds the size limit')
    chunks.push(chunk)
  }
  return decode(Buffer.concat(chunks,size))
}

export async function download() {
  if (!process.env.DTC_REALTIME_API_KEY) return {error: 'Live tracking is not configured'}
  let response
  try {
    response = await fetch(endpoint, {
      headers: {'x-api-key': process.env.DTC_REALTIME_API_KEY},
      redirect: 'error', signal: AbortSignal.timeout(12000)
    })
  } catch(err:any) {
    return {error: 'Cannot reach Delhi Transport Stack', code: err.cause?.code || err.name}
  }
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{})
    return {error: 'Live feed returned HTTP ' + response.status}
  }
  try {
    return {vehicles: await readPositions(response.body)}
  } catch {
    return {error: 'Could not read bus positions'}
  }
}

let pending:any
let expires = 0
export function getFeed() {
  if (Date.now() >= expires) {
    expires = Date.now() + 30000
    pending = download()
  }
  return pending
}
