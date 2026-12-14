'use client'
import {useEffect,useState,useMemo,useRef} from 'react'
import {Action,Icon,Modal,RouteRow,Search} from './Controls'
import {Panel,Age,type Selection} from './Panel'
import {useLive} from './useLive'
import {get,load,positions,read,save,short,tabs,type Group,type Stop,type Catalog,type Route,type Point,type Depot,type Position,type Bus} from '../lib/model'
import {distance,dayTime,timeLabel} from '../../public/tracker.ts'
import {mountMap} from '../lib/map'
import {streets} from '../lib/streets'

const empty:Catalog={groups:[],stops:[],areas:[]}
const initial:Selection={tab:'Buses'}
const defaults={theme:'night',palette:'transit'}
const messages:Record<string,string>={
  'GPS update times':'Each timer shows the age of a GPS reading. We check every 30 seconds while this page is visible and hide readings older than three minutes. Missing GPS does not mean the bus is out of service.',
  'Bus speeds':'Red means below 12 km/h, amber means 12–24 km/h and green means 25 km/h or faster. Colours show observed bus speeds, including delays at stops. We need two readings to estimate speed.',
  'About DelhiBus':'Bus data provided by Delhi Transport Stack, Government of NCT of Delhi. This independent educational project is ad-free. Arrival times combine GPS and schedules. Depot status is estimated from mapped boundaries. Nearby stops are calculated on your device.'
}
export default function Tracker(){
  const [catalog,setCatalog]=useState(empty)
  const [group,setGroup]=useState<Group>()
  const [dirs,setDirs]=useState<Route[]>([])
  const [id,setId]=useState('')
  const [filter,setFilter]=useState(false)
  const [choice,setChoice]=useState(initial)
  const [problem,setProblem]=useState('')
  const [dialog,setDialog]=useState('')
  const [station,setStation]=useState<Stop>()
  const [prefs,setPrefs]=useState(defaults)
  const [saved,setSaved]=useState<string[]>([])
  const [traffic,setTraffic]=useState(true)
  const [user,setUser]=useState<Point>()
  const [locationMessage,setLocationMessage]=useState('')
  const [map,setMap]=useState<ReturnType<typeof mountMap>|null>(null)
  const list=useRef<HTMLDivElement>(null)
  const mode=useRef<string|undefined>('fit')
  const stops=useMemo(()=>new Map(catalog.stops.map(s=>[s.id,s])),[catalog])
  const dir=dirs.find(d=>d.id===id)
  const depot=choice.tab==='Depots'
  const live=useLive(dir?dirs[0].id:'',depot,traffic,map)
  const {feed,now,busy,error,roads,onViewChange}=live
  const tracked=useMemo(()=>positions(feed,dirs,catalog.areas),[feed,dirs,catalog])
  const buses=tracked.filter(b=>now-b.time<=180&&(!filter||b.dir===dir))
  const parked=(feed?.parked??[]).filter(b=>now-b.time<=180)
  const cutoff=Math.floor(now/5)*5-180
  const segments=useMemo(()=>roads.some(r=>r[0]<cutoff)?roads.filter(r=>r[0]>=cutoff):roads,[roads,cutoff])
  const status=error||(!feed||depot&&!feed.parked?'Checking GPS…':'')
  const last=Math.max(...buses.map(b=>b.time))
  const liveCount=buses.length
  const parkedCount=parked.length
  useEffect(()=>{
    setPrefs(read('display',defaults));setSaved(read('saved',[]));setTraffic(read('traffic',true))
    const abort=new AbortController()
    get<Catalog>('catalog',abort.signal).then(data=>{
      if(abort.signal.aborted)return
      const hash=location.hash.slice(1)||history.state?.busRoute
      data.groups.sort((a,b)=>a.number.length-b.number.length||a.number.localeCompare(b.number))
      const match=data.groups.find(g=>g.dirs.some(d=>d.id===hash))
      const g=match||data.groups.find(g=>g.number==='425')||data.groups[0]
      setCatalog(data);setGroup(g);setId(match?hash:g.dirs[0].id)
    }).catch(()=>{if(!abort.signal.aborted)setProblem('Schedules unavailable. Please reload.')})
    const engine=mountMap()
    let disposed=false,remove:(()=>void)|undefined
    streets(engine).then(dispose=>{if(disposed)dispose();else remove=dispose}).catch(()=>{}).finally(()=>{if(!disposed)setMap(engine)})
    return ()=>{disposed=true;abort.abort();remove?.();engine.destroy()}
  },[])
  useEffect(()=>{
    if(!group)return
    const abort=new AbortController()
    load(group,stops,abort.signal).then(data=>{
      if(!abort.signal.aborted)setDirs(data)
    }).catch(e=>{if(!abort.signal.aborted)setProblem(e.message)})
    return ()=>abort.abort()
  },[group,stops])
  useEffect(()=>{
    if(id)history.replaceState({...history.state,busRoute:id},'',location.pathname+location.search)
  },[id])
  useEffect(()=>{Object.assign(document.documentElement.dataset,prefs)},[prefs])
  useEffect(()=>{
    if(!map||!dir)return
    const focus=depot?parked.find(b=>b.id===choice.parked):choice.stop||buses.find(b=>b.id===choice.bus)
    const lines=filter||choice.tab!=='Buses'||choice.bus?[dir]:[...dirs.filter(d=>d!==dir),dir]
    const depotView=depot?{depots:catalog.areas,parked,area:choice.area,parkedBus:choice.parked,
      selectDepot:(area:Depot,b?:Position)=>pick({tab:'Depots',area,parked:b?.id})}:null
    map.updateMap({lines,dir,user,focus,selected:choice.bus,stop:choice.stop,short,segments:traffic?segments:[],
      depotView,onViewChange,buses:buses.filter(b=>lines.includes(b.dir)),
      selectStop:(stop:Stop)=>pick({tab:'Stops',stop}),selectBus:(b:Bus)=>pick({tab:'Buses',bus:b.id})},
      mode.current==='focus'&&!focus?'fit':mode.current)
    mode.current=undefined
  },[map,dir,dirs,filter,choice,tracked,liveCount,parkedCount,user,segments,traffic,onViewChange,prefs])
  useEffect(()=>{if(map)map.updateTraffic(traffic?segments:[])},[prefs,map])
  function choose(g:Group,stop?:Stop){
    setDialog('');setProblem('')
    if(group!==g)setDirs([])
    setGroup(g);setFilter(false)
    setId((stop?g.dirs.find(d=>stop.routes.includes(d.id)):null)?.id||g.dirs[0].id)
    pick(stop?{tab:'Stops',stop}:{...initial})
    window.scrollTo(0,0)
  }
  function pick(next:Selection){
    if(next.bus){
      const bus=buses.find(b=>b.id===next.bus)
      if(bus)setId(bus.dir.id)
    }
    mode.current=next.bus||next.stop||next.parked?'focus':'fit'
    setChoice(next)
    if(list.current)list.current.scrollTop=0
    if((mode.current==='focus'||next.area)&&matchMedia('(max-width:820px)').matches)document.getElementById('map')?.scrollIntoView()
  }
  function change(d:Route,only:boolean){
    setId(d.id);setFilter(only);pick({tab:depot?'Buses':choice.tab})
  }
  function bookmark(){
    if(!dir)return
    const values=saved.includes(dir.number)?saved.filter(n=>n!==dir.number):[...saved,dir.number]
    setSaved(values)
    if(!save('saved',values))setDialog('Saved for this visit')
  }
  function locate(){
    setDialog('Nearby stops');setLocationMessage('Finding your position…')
    const fail=()=>setLocationMessage('Location unavailable. Allow location access or search by stop name.')
    if(!navigator.geolocation)return fail()
    navigator.geolocation.getCurrentPosition(({coords})=>{
      setUser({lat:coords.latitude,lon:coords.longitude});setLocationMessage('')
    },fail,{timeout:10000})
  }
  function showStation(s:Stop){setStation(s);setDialog('Routes at this stop')}
  function modalBody(){
    if(dialog==='Display')return <>{(['theme','palette'] as const).map(name=><div className="field" key={name}><span>{name==='theme'?'Appearance':'Colours'}</span>
      {(name==='theme'?['night','day']:['transit','forest']).map(v=><button key={v} className="capitalize" aria-pressed={prefs[name]===v} onClick={()=>{
        const value={...prefs,[name]:v};setPrefs(value);save('display',value)
      }}>{v}</button>)}</div>)}<p>Preferences apply to this browser.</p></>
    if(dialog==='Nearby stops'&&user&&!locationMessage){
      const near=catalog.stops.map(s=>({s,gap:distance(user,s)})).filter(p=>p.gap<5000).sort((a,b)=>a.gap-b.gap).slice(0,12)
      return near.length?near.map(({s,gap})=><button key={s.id} className="row" onClick={()=>showStation(s)}>{s.name}<small>{Math.round(gap)} m</small></button>):<p>No stops within 5 km.</p>
    }
    if(dialog==='Routes at this stop'||dialog==='Saved routes'){
      const s=dialog==='Saved routes'?undefined:station
      const groups=catalog.groups.filter(g=>s?g.dirs.some(d=>s.routes.includes(d.id)):saved.includes(g.number))
      return <>{s&&<p>{s.name}</p>}{groups.length?groups.map(g=><RouteRow key={g.number} group={g} pick={()=>choose(g,s)}/>):<p>Use the bookmark beside a route number to save it here.</p>}</>
    }
    return <p>{messages[dialog]|| (dialog==='Nearby stops'?locationMessage:'Browser storage is unavailable.')}</p>
  }
  return <>
    <header className="relative flex items-center">
      <a className="brand" href="/"><img src="/mark.svg" width="39" alt=""/>Delhi<span>Bus</span></a>
      <Search groups={catalog.groups} stops={catalog.stops} choose={choose} station={showStation} locate={locate}/>
      <time id="delhiTime" className="whitespace-nowrap tabular-nums">{now?timeLabel(dayTime(now))+' IST':''}</time>
      <nav>{['Saved','Display'].map((label,i)=><button key={label} id={label.toLowerCase()} aria-label={i?'Display settings':'Saved'} onClick={()=>setDialog(i?'Display':'Saved routes')}><Icon name={i?'display':'bookmark'}/><span>{label}</span></button>)}</nav>
    </header>
    <main id="main">
      <aside className="min-w-0">
        <section id="summary">{dir?<><div className="heading">
          <h1 className={dir.number.length>4?'long':''}>{dir.number}</h1>
          <div className="meta">{dir.agency}<br/><span>{dir.patterns[0].points.length} stops</span></div>
          <Action id="save" name="bookmark" label={saved.includes(dir.number)?'Remove saved route':'Save route'} pressed={saved.includes(dir.number)} onClick={bookmark}/>
        </div><div className="endpoints">
          <div className="names min-w-0 wrap-anywhere"><div title={dir.start}>{short(dir.start)}</div><div title={dir.end}>{short(dir.end)}</div></div>
          {dirs.length>1&&<Action id="swap" label="Switch direction" name="swap" onClick={()=>change(dirs[(dirs.indexOf(dir)+1)%dirs.length],filter)}/>}
        </div></>:<div role="status" className="note">{problem||'Loading Delhi routes…'}</div>}</section>
        <nav id="tabs" aria-label="Route details">{dir&&tabs.map(tab=><button key={tab} aria-pressed={choice.tab===tab} onClick={()=>{if(tab==='Buses')setFilter(false);pick({tab})}}>{tab}{tab==='Buses'?' ('+liveCount+')':''}</button>)}</nav>
        <div id="list" ref={list}>{dir&&<Panel dir={dir} dirs={filter?[dir]:dirs} stops={stops} buses={buses} areas={catalog.areas} parked={parked} now={now} choice={choice} pick={pick} status={status}/>}</div>
      </aside>
      <section id="map" aria-label="Bus route map">
        <div id="surface" tabIndex={0} aria-label="Use arrow keys to pan, plus or minus to zoom">
          <div id="scene"><div id="tiles"/><canvas id="roads" aria-hidden="true"/><svg id="path" aria-hidden="true"/><div id="pins"/></div>
        </div>
        <div className="status">
          <button id="feed" aria-label="Explain GPS update times" onClick={()=>setDialog('GPS update times')}>{problem?'Offline':status||(liveCount?<><b>LIVE</b>{liveCount} {liveCount===1?'bus':'buses'}<small>Latest GPS · <Age now={now} time={last}/></small></>:'No recent GPS')}</button>
          <button id="refresh" aria-label="Refresh bus positions" disabled={busy} onClick={live.refresh}><Icon name="refresh"/></button>
        </div>
        <button id="traffic" aria-pressed={traffic} onClick={()=>{save('traffic',!traffic);setTraffic(!traffic)}}><Icon name="traffic"/>Traffic</button>
        <button id="trafficKey" hidden={!traffic} aria-label="How traffic estimates work" onClick={()=>setDialog('Bus speeds')}>{segments.length?<><span>Bus km/h</span><i/>&lt;12<i/>12–24<i/>25+</>:error?'Traffic unavailable':'Waiting for bus speeds'}<Icon name="info"/></button>
        <div id="tools">{['locate','fit','plus','minus'].map((key,i)=><button key={key} id={key} aria-label={['Find nearby stops','Fit route','Zoom in','Zoom out'][i]} onClick={i===0?locate:undefined}><Icon name={i===0?'location':key}/></button>)}</div>
        <div id="legend" hidden={depot}>{dirs.length>1&&dirs.map(d=><button key={d.id} data-side={d.side} aria-pressed={!filter||dir===d} onClick={()=>change(d,!filter||d!==dir)}><span>To {short(d.end)}</span></button>)}</div>
        <div id="mapCredit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></div>
        <div id="mapError" hidden>Street map unavailable · Route only</div>
      </section>
    </main>
    <footer><div className="credit">Bus data provided by Delhi Transport Stack, Government of NCT of Delhi.<span>Independent project · Arrival times are estimates</span></div>
      <nav aria-label="Site information">{['privacy','terms','disclaimer','contact'].map(p=><a className="capitalize" href={'/'+p} key={p}>{p}</a>)}<a href="https://dtc.delhi.gov.in/dtc/terms-conditions" target="_blank" rel="noopener noreferrer">DTC Terms &amp; Conditions</a><button id="about" onClick={()=>setDialog('About DelhiBus')}><Icon name="info"/>About</button></nav>
    </footer>
    {dialog&&<Modal title={dialog} close={()=>setDialog('')}>{modalBody()}</Modal>}
  </>
}
