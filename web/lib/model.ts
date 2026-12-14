import {track} from '../../public/tracker.ts'
export type Point={lat:number;lon:number}
export type Stop=Point & {id:string;name:string;routes:string[]}
export type Depot=Point & {id:number;name:string;ring:number[][]}
export type Direction={id:string;desc:string;agency:string}
export type Group={number:string;dirs:Direction[]}
export type Catalog={groups:Group[];stops:Stop[];areas:Depot[]}
type Pattern={runs:number[][];ids:string[]}
export type Route=Direction & {number:string;side:number;start:string;end:string;patterns:(Pattern & {points:Stop[]})[];geometry:Point[]}
export type Position=Point & {id:string;label:string;time:number;route:string;trip:string;speed?:number;area?:number;number?:string}
export type Bus=Position & {dir:Route;depot?:Depot;next?:Stop;near?:Stop;arrivals:Map<string,number>;pattern:Route['patterns'][number]}
export type Segment=[number,number,number[]]
export type Feed={now:number;buses:Position[];parked?:Position[];error?:string;roads?:number[][];step?:number}
export const short=(s:string)=>/Hamdard Nagar.*Sangam Vihar/i.test(s)?'Sangam Vihar':/Kashm[ei]re?i? Gate.*Terminal/i.test(s)?'Kashmere Gate':s.split(' / ')[0].trim()
export const tabs=['Buses','Stops','Schedule','Depots'] as const
export type Tab=typeof tabs[number]
export const norm=(s:string)=>s.toLowerCase().replace(/kashmiri|kashmeri/g,'kashmere').trim()
export function read<T>(name:string,value:T):T{
  try{return JSON.parse(localStorage.getItem('delhibus-'+name)??'null')??value}catch{return value}
}
export function save(name:string,value:unknown){
  try{localStorage.setItem('delhibus-'+name,JSON.stringify(value));return true}catch{return false}
}
export async function get<T>(url:string,signal:AbortSignal):Promise<T>{
  const r=await fetch('/api/'+url,{signal})
  if(r.status===429)throw Error('Try again in '+(r.headers.get('Retry-After')||60)+' seconds.')
  if(!r.ok)throw Error('Data unavailable. Try again.')
  return r.json()
}
export async function load(group:Group,stops:Map<string,Stop>,signal:AbortSignal){
  const data=await get<{dirs:{id:string;patterns:Pattern[];line:number[]}[]}>('route?id='+encodeURIComponent(group.dirs[0].id),signal)
  return data.dirs.map((d,i):Route=>{
    const patterns=d.patterns.map(p=>({...p,points:p.ids.map(id=>stops.get(id)!)}))
    const points=patterns[0].points,geometry:Point[]=[]
    for(let j=0;j<d.line.length;j+=2)geometry.push({lat:d.line[j],lon:d.line[j+1]})
    return {...group.dirs.find(dir=>dir.id===d.id)!,patterns,geometry,side:i%2,number:group.number,start:points[0].name,end:points.at(-1)!.name}
  })
}
export function positions(feed:Feed|undefined,dirs:Route[],areas:Depot[]){
  const buses:Bus[]=[]
  for(const b of feed?.buses??[]){
    const dir=dirs.find(d=>d.id===b.route)
    if(dir)buses.push(track(b,dir,areas))
  }
  return buses
}
