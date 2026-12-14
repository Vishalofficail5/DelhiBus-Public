import {memo,Fragment} from 'react'
import {short,type Route,type Stop,type Depot,type Tab,type Position,type Bus} from '../lib/model'
import {dayTime,timeLabel,departures} from '../../public/tracker.ts'
import {Action,Icon} from './Controls'

export function Age({time,now}:{time:number;now:number}){return <span className="tabular-nums">{Math.max(0,now-time)}s ago</span>}
function eta(t:number,now:number){return t-now<45?'Due':Math.ceil((t-now)/60)+' min'}
const Times=memo(function Times({dir,stop,minute}:{dir:Route;stop?:Stop;minute:number}){
  const times=departures(dir,stop?.id)
  const rows=times.map((r:any,i:any)=><div className="row" key={i}><span className="clock">{timeLabel(r.time)}</span><span className="grow">{r.end}<small>{r.terminal?'Scheduled arrival':'Scheduled departure'}</small></span></div>)
  let index=times.findIndex((r:any)=>r.time>=minute*60)
  if(index<0)index=rows.length
  return <>{rows.slice(index)}{index>0&&<details><summary className="row">Earlier today ({index})</summary>{rows.slice(0,index)}</details>}</>
})
export type Selection={tab:Tab;bus?:string;stop?:Stop;area?:Depot;parked?:string}
type Props={dir:Route;dirs:Route[];stops:Map<string,Stop>;buses:Bus[];areas:Depot[];parked:Position[];now:number;choice:Selection;pick:(choice:Selection)=>void;status:string}
export function Panel({dir,dirs,stops,buses,areas,parked,now,choice,pick,status}:Props){
  const {tab,stop,area,bus}=choice
  const back=(name:string)=><div className="subnav"><Action name="back" id="back" label="Back to list" onClick={()=>pick({tab})}/>{name}</div>
  const heading=(title:string,side?:number)=><div className="kicker" data-side={side}>{title}</div>
  const age=(b:Position)=><span className="age">GPS update<Age now={now} time={b.time}/></span>
  const stopRow=(s:Stop,t?:number,i?:number)=>{
    const planned=t?undefined:departures(dir,s.id).find((r:any)=>r.time>=dayTime(now))
    return <button key={i??s.id} className="row" data-side={dir.side} onClick={()=>pick({tab:'Stops',stop:s})}>
      {i!==undefined&&<span className="stop">{String(i+1).padStart(2,'0')}</span>}
      <span className="grow">{s.name}<small>{t?'Estimated · '+timeLabel(dayTime(t)):planned?'Scheduled':'No upcoming time'}</small></span>
      <span className="clock">{t?eta(t,now):planned?timeLabel(planned.time):'—'}</span><Icon name="arrow"/>
    </button>
  }
  const busRow=(b:Bus,t?:number)=><button className="row" key={b.id} data-side={b.dir.side} onClick={()=>pick({tab:'Buses',bus:b.id})}>
    <span className="tile"><Icon name="bus"/></span><span className="grow"><strong>{b.label}</strong>
    <small>{b.depot?'In depot · '+b.depot.name:b.next?(b.speed===0?'Stopped · Next ':'Next · ')+b.next.name:b.near?'Near '+b.near.name:'Position on map'}</small></span>
    {t?<span className="clock">{eta(t,now)}</span>:age(b)}<Icon name="arrow"/>
  </button>
  const next=(s:Stop)=>buses.filter(b=>b.dir===dir&&(b.arrivals.get(s.id)??0)>=now-30).sort((a,b)=>a.arrivals.get(s.id)!-b.arrivals.get(s.id)!)
  if(tab==='Depots'){
    if(status)return <p className="note">{status}</p>
    const inside=(a:Depot)=>parked.filter(b=>b.area===a.id)
    if(area)return <>{back(area.name)}{heading('In depot · GPS estimate · '+inside(area).length)}
      {inside(area).map(b=><button className="row" key={b.id} data-side="1" aria-pressed={choice.parked===b.id} onClick={()=>pick({tab,area,parked:b.id})}><Icon name="bus"/><span className="grow">{b.label}<small>{b.number?'Route '+b.number:'Route unavailable'}</small></span>{age(b)}</button>)}
      {!inside(area).length&&<p className="note">No recent GPS readings inside this boundary.</p>}</>
    return <>{heading('Delhi · All routes · '+parked.length+' buses')}<p className="footnote">GPS inside {areas.length} mapped depot areas. Counts exclude buses without recent GPS.</p>
      {areas.map(a=>({a,n:inside(a).length})).sort((a,b)=>b.n-a.n).map(({a,n})=><button key={a.id} className="row" data-side="1" onClick={()=>pick({tab,area:a})}><span className="tile"><Icon name="depot"/></span><span className="grow">{a.name}<small>{n?'In depot · GPS estimate':'No recent GPS'}</small></span><span className="clock">{n||'—'}</span><Icon name="arrow"/></button>)}</>
  }
  if(bus){
    const b=buses.find(b=>b.id===bus)
    if(!b)return <>{back(bus)}<p className="note">No recent GPS position for this bus.</p></>
    const upcoming=[...b.arrivals].filter(([,t])=>t>=now-30)
    return <>{back(b.label)}{heading('Towards '+short(b.pattern.points.at(-1)!.name),dir.side)}
      <p className="note">GPS updated <Age time={b.time} now={now}/>{b.depot?' · In depot · '+b.depot.name:b.speed===0?' · Stopped':''} · {b.lat.toFixed(5)}, {b.lon.toFixed(5)}</p>
      {upcoming.length?upcoming.map(([id,t])=>stopRow(stops.get(id)!,t)):<p className="note">No reliable arrival estimate at this position.</p>}</>
  }
  const minute=Math.floor(dayTime(now)/60)
  if(stop)return <>{back(stop.name)}{heading('Towards '+short(dir.end),dir.side)}
    {next(stop).map(b=>busRow(b,b.arrivals.get(stop.id)))}
    {!next(stop).length&&<p className="note">{status||'No live estimate at this stop.'}</p>}
    {heading('Scheduled times · IST')}<Times dir={dir} stop={stop} minute={minute}/></>
  if(tab==='Schedule')return <>{heading('Departures · '+short(dir.start)+' · IST',dir.side)}<Times dir={dir} minute={minute}/></>
  if(tab==='Stops')return <>{heading('To '+short(dir.end)+' · Estimated',dir.side)}{dir.patterns[0].points.map((s,i)=>stopRow(s,next(s)[0]?.arrivals.get(s.id),i))}</>
  return <>{dirs.map(d=>{
    const rows=buses.filter(b=>b.dir===d).sort((a,b)=>a.label.localeCompare(b.label))
    return <Fragment key={d.id}>{heading('To '+short(d.end)+' · '+rows.length,d.side)}
      {rows.length?rows.map(b=>busRow(b)):<p className="note">{status||'No recent positions. See Schedule for planned trips.'}</p>}</Fragment>
  })}</>
}
