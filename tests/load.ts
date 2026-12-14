import http from 'k6/http'
import {check,sleep} from 'k6'

export const options={
  vus:5,iterations:15,
  thresholds:{checks:['rate==1'],http_req_duration:['p(95)<1000']}
}
export default function() {
  const r=http.get('http://127.0.0.1:4176/api/live?id=1919')
  check(r,{'tracker response':(res:any)=>res.status===200 && Array.isArray(res.json('buses'))})
  sleep(1)
}
