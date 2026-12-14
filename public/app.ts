import {distance,dayTime,timeLabel,track,departures,covers,unpackRoads} from './tracker.ts'
import {updateMap,updateTraffic,viewBox} from './map.ts'

const $ = (id:string):any=>document.getElementById(id)
const dialog=document.querySelector('dialog')!
const icon=(name:any)=>'<svg class="icon" aria-hidden="true"><use href="#i-'+name+'"/></svg>'
const esc=(s:any)=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const short=(name:any)=>{
  if (/Hamdard Nagar.*Sangam Vihar/i.test(name)) return 'Sangam Vihar'
  if (/Kashm[ei]re?i? Gate.*Terminal/i.test(name)) return 'Kashmere Gate'
  return name.split(' / ')[0].trim()
}
const compact=(label:any)=>label.length>24?label.slice(0,23)+'…':label
const mobile=()=>matchMedia('(max-width:820px)').matches
const storage={
  get(key:any,fallback:any) {try{return JSON.parse(localStorage.getItem(key)!)??fallback}catch{return fallback}},
  set(key:any,value:any) {try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
}
const prefs=storage.get('delhibus-display',{theme:'night',palette:'transit'})
Object.assign(document.documentElement.dataset,prefs)
const saved=new Set(storage.get('delhibus-saved',[]))
const groups=new Map(), routes=new Map(), stops=new Map()
let routeSearch:any=[]
let depots:any=[],dirs:any=[],dir:any,tab='Buses',filter='',selected='',stop:any,positions:any=[],user:any
let parked:any=[],area:any,parkedBus:any,segments:any=[],traffic=storage.get('delhibus-traffic',true)
let coverage:any,viewTimer:any,viewRequest:any,nextView=0,checkingDepots=false
const inDepots=()=>tab==='Depots'
const currentParked=()=>parked.filter((b:any)=>now()-b.time<=180)
let request=0,refreshId=0,feedError='',loading=true,secondsOffset=0
const now=()=>Math.floor(Date.now()/1000)+secondsOffset
const recent=()=>positions.filter((b:any)=>now()-b.time<=180)
const visible=()=>recent().filter((b:any)=>!filter || b.route===filter)
const age=(b:any)=>Math.max(0,now()-b.time)+'s ago'
const eta=(t:any)=>t-now()<45?'Due':Math.ceil((t-now())/60)+' min'
const arrival=(bus:any,s:any)=>bus.arrivals.get(s.id)
const nextAt=(s:any)=>recent().filter((b:any)=>b.dir===dir && arrival(b,s)>=now()-30).sort((a:any,b:any)=>arrival(a,s)-arrival(b,s))
const empty=(text:any)=>'<p class="note">'+esc(text)+'</p>'
const heading=(label:any,side?:any)=>'<div class="kicker" '+(side==null?'':'data-side="'+side+'"')+'>'+esc(label)+'</div>'
const clock=(s:any)=>'<span class="clock">'+esc(s)+'</span>'
const arrow=icon('arrow')
const text=(name:any,description:any)=>'<span class="grow"><b>'+esc(name)+'</b><small>'+esc(description)+'</small></span>'
const button=(action:any,value:any,html:any,attr='')=>'<button class="row" data-action="'+action+'" data-value="'+esc(value)+'" '+attr+'>'+html+'</button>'
const outline=(id:any,title:any,shape:any,extra='')=>'<button class="outline" id="'+id+'" aria-label="'+title+'" title="'+title+'" '+extra+'>'+icon(shape)+'</button>'
const routeRow=(d:any,id?:string)=>button('route',d.id,clock(d.number)+text(d.desc,d.agency)+arrow,id?'data-stop="'+esc(id)+'"':'')

class RequestLimit extends Error {}

async function get(url:any,signal?:any) {
  const response=await fetch('/api/'+url,{signal})
  if (response.status===429) {
    const wait=Number(response.headers.get('Retry-After'))||60
    throw new RequestLimit('Too many requests. Try again in '+wait+' seconds.')
  }
  if (!response.ok) throw Error('Data unavailable')
  return response.json()
}

function show(title:any,html:any) {
  document.querySelector('h2')!.textContent=title
  $('content').innerHTML=html
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop=0
}
$('close').onclick=()=>dialog.close()
$('about').onclick=()=>show('About DelhiBus',
  '<p>Bus data provided by Delhi Transport Stack, Government of NCT of Delhi.</p>'+
  '<p>DelhiBus is an independent, ad-free educational project. It is not affiliated with or endorsed by DTC or the Delhi government.</p>'+
  '<p>We check GPS every 30 seconds while this page is visible. Buses with positions older than three minutes are hidden. A missing bus may still be running.</p>'+
  '<p>Arrival estimates combine GPS and scheduled travel times. Actual traffic and shorter trips can change them.</p>'+
  '<p>Depot locations are estimated from GPS inside mapped boundaries. This does not confirm parking or service status. Boundaries © OpenStreetMap contributors, ODbL 1.0.</p>'+
  '<p>Saved routes and display preferences stay in this browser. Nearby stops are calculated on your device. OpenStreetMap serves street tiles for the area you view.</p>'+
  '<p><a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms &amp; Conditions</a> · <a href="/disclaimer">Disclaimer</a> · <a href="/contact">Contact &amp; feedback</a></p>')
$('feed').onclick=()=>show('GPS update times',
  '<p>The top timer shows the newest GPS reading in this view. Each bus has its own timer. For example, 52s ago means the GPS position was recorded 52 seconds ago.</p>'+
  '<p>These seconds count up until a newer reading arrives. We check every 30 seconds and hide readings over three minutes old.</p>'+
  '<p>Times in minutes are estimated waits. Clock times use Indian Standard Time. Scheduled times come from the timetable.</p>')
$('trafficKey').onclick=()=>show('Traffic estimates',
  '<p>Coloured roads show estimated bus speeds between recent GPS readings. Signals and passenger stops can slow buses too. This is not a measurement of all cars.</p>'+
  '<p>Red means below 12 km/h, amber means 12–24 km/h and green means 25 km/h or faster. Uncoloured roads have no recent sample.</p>'+
  '<p>We use the last three minutes of readings. When the server starts it needs at least two different readings per bus.</p>')
$('traffic').onclick=()=>{
  traffic=!traffic
  storage.set('delhibus-traffic',traffic)
  $('traffic').setAttribute('aria-pressed',String(traffic))
  cancelViewRequest()
  showTraffic([],null)
  if (traffic) onViewChange()
}

function settings() {
  const field=(name:any,title:any,choices:any)=>'<div class="field"><span>'+title+'</span>'+choices.map((value:any)=>
    '<button data-action="'+name+'" data-value="'+value+'" aria-pressed="'+(prefs[name]===value)+'">'+value[0].toUpperCase()+value.slice(1)+'</button>').join('')+'</div>'
  show('Display',field('theme','Appearance',['night','day'])+field('palette','Colours',['transit','forest'])+'<p>Preferences apply to this browser.</p>')
}
$('display').onclick=settings
$('saved').onclick=()=>show('Saved routes',[...saved].map(n=>groups.get(n)).filter(Boolean).map(g=>routeRow(g.dirs[0])).join('')||empty('Use the bookmark beside a route number to save it here.'))

function summary() {
  const n=dir.number
  $('summary').innerHTML='<div class="heading"><h1 class="'+(n.length>4?'long':'')+'">'+esc(n)+'</h1>'+
    '<div class="meta">'+esc(dir.agency)+'<br><span>'+dir.patterns[0].points.length+' stops</span></div>'+
    outline('save',saved.has(n)?'Remove saved route':'Save route','bookmark','aria-pressed="'+saved.has(n)+'"')+'</div>'+
    '<div class="endpoints"><div class="names"><div title="'+esc(dir.start)+'">'+esc(short(dir.start))+'</div><div title="'+esc(dir.end)+'">'+esc(short(dir.end))+'</div></div>'+
    (dirs.length>1?outline('swap','Switch direction','swap'):'')+'</div>'
  $('save').onclick=()=>{
    if (saved.has(n)) saved.delete(n)
    else saved.add(n)
    const ok=storage.set('delhibus-saved',[...saved])
    summary()
    $('save').focus({preventScroll:true})
    if(!ok) show('Saved for this visit',empty('Browser storage is unavailable.'))
  }
  if ($('swap')) $('swap').onclick=()=>{
    changeDirection(dirs[(dirs.indexOf(dir)+1)%dirs.length],!!filter)
  }
}

function changeDirection(next:any,only:any) {
  if (inDepots()) tab='Buses'
  area=parkedBus=null
  dir=next
  filter=only?dir.id:''
  stop=null
  selected=''
  history.replaceState({...history.state,busRoute:dir.id},'',location.pathname+location.search)
  summary()
  render('fit',true)
}

async function openRoute(id:any,stopId?:any) {
  const current=++request
  cancelViewRequest()
  parked=[]
  checkingDepots=false
  dialog.close()
  hideResults()
  $('query').value=''
  $('query').blur()
  $('summary').innerHTML=empty('Loading route…')
  $('tabs').replaceChildren()
  $('list').replaceChildren()
  positions=[]
  dir=null
  $('feed').textContent='Checking GPS…'
  try {
    const data=await get('route?id='+encodeURIComponent(id))
    if (current!==request) return
    dirs=data.dirs.map((d:any,i:any)=>{
      for (const p of d.patterns) p.points=p.ids.map((s:any)=>stops.get(s))
      const points=d.patterns[0].points
      const geometry=[]
      for (let j=0;j<d.line.length;j+=2) geometry.push({lat:d.line[j],lon:d.line[j+1]})
      return {...routes.get(d.id),side:i%2,patterns:d.patterns,geometry,start:points[0].name,end:points.at(-1).name}
    })
    tab=stopId?'Stops':'Buses'
    loading=true
    feedError=''
    changeDirection(dirs.find((d:any)=>d.id===id),false)
    if (stopId) selectStop(stops.get(stopId))
    else window.scrollTo(0,0)
    await refresh()
  } catch(error:any) {
    if (current===request) {
      $('summary').innerHTML=empty(error instanceof RequestLimit?error.message:'Could not load this route. Search again or reload the page.')
      $('feed').textContent='Route unavailable'
    }
  }
}

function trafficKey() {
  $('trafficKey').hidden=!traffic
  $('trafficKey').innerHTML=segments.length?'<span>Bus km/h</span><i></i>&lt;12<i></i>12–24<i></i>25+'+icon('info'):
    (feedError?'Traffic unavailable':'Waiting for bus speeds')+icon('info')
}

function showTraffic(lines:any,box:any) {
  coverage=box
  segments=lines
  updateTraffic(lines)
  trafficKey()
}

function cancelViewRequest() {
  clearTimeout(viewTimer)
  viewRequest?.abort()
  viewRequest=null
}

function livePath(box:any,depots=false) {
  return 'live?id='+encodeURIComponent(dir.id)+(box?'&box='+box.join(','):'')+(depots?'&depots=1':'')
}

function onViewChange() {
  cancelViewRequest()
  if (!dir || !traffic || document.hidden || $('refresh').disabled || feedError) return
  const box=viewBox()
  if (!box || covers(coverage,box)) return
  // Leave room for GPS polls and manual refreshes within the live request limit.
  viewTimer=setTimeout(async()=>{
    if (!dir || !traffic || document.hidden || $('refresh').disabled) return
    const controller=viewRequest=new AbortController()
    nextView=Date.now()+5000
    try {
      const data=await get(livePath(box),controller.signal)
      if (!controller.signal.aborted && !data.error && covers(box,viewBox())) showTraffic(unpackRoads(data),box)
    } catch {
      // The regular GPS poll will retry. Keep the previous roads until they expire.
    }
  },Math.max(250,nextView-Date.now()))
}

async function refresh() {
  if (!dir || document.hidden) return
  cancelViewRequest()
  const routeRequest=request, ticket=++refreshId
  const box=traffic?viewBox():null
  const wantsDepots=inDepots()
  $('refresh').disabled=true
  try {
    const data=await get(livePath(box,wantsDepots))
    if (ticket!==refreshId || routeRequest!==request) return
    secondsOffset=data.now-Math.floor(Date.now()/1000)
    feedError=data.error||''
    parked=inDepots()?data.parked||[]:[]
    coverage=traffic?box:null
    segments=traffic?unpackRoads(data):[]
    positions=data.buses.map((b:any)=>track(b,dirs.find((d:any)=>d.id===b.route),depots))
  } catch(error:any) {
    if (ticket!==refreshId || routeRequest!==request) return
    positions=[]
    parked=[]
    segments=[]
    coverage=null
    feedError=error instanceof RequestLimit?error.message:'Live feed unavailable'
  } finally {
    if (ticket===refreshId) $('refresh').disabled=false
  }
  loading=false
  checkingDepots=false
  render()
}

function feed() {
  const buses=inDepots()?currentParked().filter((b:any)=>!area||area.id===b.area):visible()
  if (loading || checkingDepots || feedError || !buses.length) {
    $('feed').textContent=loading||checkingDepots?'Checking GPS…':feedError||'No recent GPS'
    return
  }
  const last=Math.max(...buses.map((b:any)=>b.time))
  $('feed').innerHTML='<b>LIVE</b> '+buses.length+(buses.length===1?' bus':' buses')+' <small>Latest GPS · <span data-age="'+last+'">'+age({time:last})+'</span></small>'+icon('info')
}

const gpsAge=(b:any)=>'<span class="age">GPS update<span data-age="'+b.time+'">'+age(b)+'</span></span>'
function busRow(b:any,at?:any) {
  const status=b.depot?'In depot · '+b.depot.name:b.next?(b.speed===0?'Stopped · Next ':'Next · ')+b.next.name:
    b.near && distance(b.near,b)<500?'Near '+b.near.name:'Position on map'
  return button('bus',b.id,'<span class="tile">'+icon('bus')+'</span><span class="grow"><strong>'+esc(b.label)+'</strong><small>'+esc(status)+'</small></span>'+
    (at?clock(eta(at)):gpsAge(b))+arrow,'data-side="'+b.dir.side+'"')
}
function subnav(name:any) {
  return '<div class="subnav">'+outline('back','Back to list','back')+esc(name)+'</div>'
}
function busDetails() {
  const bus=recent().find((b:any)=>b.id===selected)
  if (!bus) return subnav(selected)+empty('This bus no longer has a recent GPS position.')
  const rows=[...bus.arrivals].filter(([,t])=>t>=now()-30).map(([id,t])=>button('stop',id,text(stops.get(id).name,'Estimated · '+timeLabel(dayTime(t)))+clock(eta(t))+arrow))
  return subnav(bus.label)+heading('Towards '+short(bus.pattern.points.at(-1).name),bus.dir.side)+
    '<p class="note">GPS updated <span data-age="'+bus.time+'">'+age(bus)+'</span>'+
    esc((bus.depot?' · In depot (GPS) · '+bus.depot.name:bus.speed===0?' · Stopped':'')+' · '+bus.lat.toFixed(5)+', '+bus.lon.toFixed(5))+'</p>'+
    (rows.length?heading('Estimated arrivals')+rows.join(''):empty('No reliable arrival estimate at this position.'))
}
function stopDetails() {
  const times=departures(dir,stop.id)
  const next=nextAt(stop)
  return subnav(stop.name)+heading('Towards '+short(dir.end),dir.side)+
    (next.map((b:any)=>busRow(b,arrival(b,stop))).join('')||empty(loading?'Checking GPS…':'No live estimate at this stop.'))+
    heading('Scheduled times · IST')+timeRows(times)
}
function timeRows(rows:any) {
  const today=dayTime(now())
  const next=rows.filter((r:any)=>r.time>=today)
  const past=rows.filter((r:any)=>r.time<today)
  const row=(r:any)=>'<div class="row">'+clock(timeLabel(r.time))+text(r.end,r.terminal?'Scheduled arrival':'Scheduled · towards this destination')+'</div>'
  return next.map(row).join('')+(past.length?'<details><summary class="row">Earlier today ('+past.length+')</summary>'+past.map(row).join('')+'</details>':'')
}
function selectDepot(d:any,bus?:any) {
  area=d
  parkedBus=bus?.id
  render(bus?'focus':'fit',true)
  if (mobile()) $('map').scrollIntoView()
}

function depotList() {
  if (checkingDepots) return empty('Checking GPS…')
  if (feedError) return empty(feedError)
  const buses=currentParked()
  if (area) {
    const inside=buses.filter((b:any)=>b.area===area.id)
    return subnav(area.name)+heading('In depot · GPS estimate · '+inside.length)+
      (inside.map((b:any)=>button('parked',b.id,'<span class="tile">'+icon('bus')+'</span>'+
        text(b.label,b.number?'Route '+b.number:'Route unavailable')+gpsAge(b)+arrow,
        'data-side="1" aria-pressed="'+(parkedBus===b.id)+'"')).join('') || empty('No recent GPS readings inside this boundary.'))
  }
  const counts=new Map()
  for (const b of buses) counts.set(b.area,(counts.get(b.area)||0)+1)
  const active=depots.map((d:any)=>({...d,count:counts.get(d.id)||0}))
  return heading('Delhi · All routes · '+buses.length+' buses')+
    '<p class="footnote">GPS inside '+depots.length+' mapped depot areas. Counts exclude buses without recent GPS.</p>'+
    active.sort((a:any,b:any)=>Number(b.count>0)-Number(a.count>0)).map((d:any)=>button('depot',d.id,
      '<span class="tile">'+icon('depot')+'</span>'+text(d.name,d.count?'In depot · GPS estimate':'No recent GPS')+
      (d.count?clock(d.count+(d.count===1?' bus':' buses')):'')+arrow,'data-side="1"')).join('')
}

function panel() {
  if (inDepots()) return depotList()
  if (selected) return busDetails()
  if (stop) return stopDetails()
  if (tab==='Buses') {
    return dirs.filter((d:any)=>!filter||d.id===filter).map((d:any)=>{
      const buses=recent().filter((b:any)=>b.dir===d).sort((a:any,b:any)=>a.label.localeCompare(b.label))
      return heading('To '+short(d.end)+' · '+buses.length,d.side)+
        (buses.map((b:any)=>busRow(b)).join('')||empty(loading?'Checking GPS…':'No recent positions. See Schedule for planned trips.'))
    }).join('')
  }
  if (tab==='Schedule') return heading('Departures · '+short(dir.start)+' · IST',dir.side)+timeRows(departures(dir))
  return heading('To '+short(dir.end)+' · Estimated',dir.side)+dir.patterns[0].points.map((s:any,i:any)=>{
    const b=nextAt(s)[0]
    const planned=departures(dir,s.id).find((r:any)=>r.time>=dayTime(now()))
    const hint=b?'From live GPS':planned?'Scheduled':'No upcoming time'
    return button('stop',s.id,'<span class="stop">'+String(i+1).padStart(2,'0')+'</span>'+text(s.name,hint)+
      clock(b?eta(arrival(b,s)):planned?timeLabel(planned.time):'—')+arrow,'data-side="'+dir.side+'"')
  }).join('')
}

function render(mode?:any,reset=false) {
  if(!dir) return
  const active=document.activeElement as HTMLElement | null
  const focused=active?.closest('#list,#tabs,#legend')?active as HTMLElement:null
  feed()
  $('tabs').innerHTML=['Buses','Stops','Schedule','Depots'].map(t=>'<button data-action="tab" data-value="'+t+'" aria-pressed="'+(tab===t)+'">'+t+(t==='Buses'?' ('+visible().length+')':'')+'</button>').join('')
  const expanded=$('list').querySelector('details[open]')
  if(reset || tab!=='Schedule') {
    $('list').innerHTML=panel()
    const details=$('list').querySelector('details')
    if(!reset && expanded && details) details.open=true
  }
  if(reset) $('list').scrollTop=0
  $('legend').innerHTML=dirs.length<2?'':dirs.map((d:any)=>'<button data-action="filter" data-value="'+esc(d.id)+'" data-side="'+d.side+'" aria-pressed="'+(!filter||filter===d.id)+'" title="Show direction or both"><span>To '+esc(compact(short(d.end)))+'</span></button>').join('')
  $('legend').hidden=inDepots()
  $('traffic').setAttribute('aria-pressed',String(traffic))
  trafficKey()
  const focus=inDepots()?currentParked().find((b:any)=>b.id===parkedBus):stop||recent().find((b:any)=>b.id===selected)
  const lines=filter||tab!=='Buses'||selected?[dir]:[...dirs.filter((d:any)=>d!==dir),dir]
  const depotView=inDepots()?{depots,area,parked:currentParked(),parkedBus,selectDepot}:null
  updateMap({buses:visible().filter((b:any)=>lines.includes(b.dir)),lines,dir,user,selected,stop,short,selectStop,selectBus,focus,
    depotView,segments,onViewChange},mode==='focus'&&!focus?'fit':mode)
  if (focused && !reset && !focused.isConnected) {
    const match=[...document.querySelectorAll<HTMLElement>('button[data-action]')].find(b=>b.dataset.action===focused.dataset.action && b.dataset.value===focused.dataset.value)
    match?.focus({preventScroll:true})
  }
}

function viewDetail() {
  render('focus',true)
  if (mobile()) $('map').scrollIntoView()
}
function selectBus(bus:any) {
  if (!bus) return
  selected=bus.id
  stop=null
  dir=bus.dir
  history.replaceState({...history.state,busRoute:dir.id},'',location.pathname+location.search)
  tab='Buses'
  summary()
  viewDetail()
}
function selectStop(s:any) {
  selected=''
  stop=s
  tab='Stops'
  viewDetail()
}

document.addEventListener('click',e=>{
  if (!(e.target as Element).closest('.search')) hideResults()
  const el=(e.target as Element).closest('button')
  if (!el) return
  const {action,value}=el.dataset
  if (action==='route') openRoute(value,el.dataset.stop)
  if (action==='station') station(stops.get(value))
  if (action==='bus') selectBus(recent().find((b:any)=>b.id===value))
  if (action==='stop') selectStop(stops.get(value))
  if (action==='depot') selectDepot(depots.find((d:any)=>d.id===Number(value)))
  if (action==='parked') selectDepot(area,currentParked().find((b:any)=>b.id===value))
  if (el.id==='back' || action==='tab') {
    const wasDepot=inDepots()
    area=parkedBus=null
    selected=''
    stop=null
    if(action==='tab') tab=value!
    if (!inDepots()) checkingDepots=false
    else if (!wasDepot) checkingDepots=true
    if (tab==='Buses' && action==='tab') filter=''
    render('fit',true)
    if (inDepots() && !wasDepot) refresh()
  }
  if (action==='filter') changeDirection(dirs.find((d:any)=>d.id===value),filter!==value)
  if (action==='palette'||action==='theme') {
    prefs[action]=value
    document.documentElement.dataset[action]=value
    storage.set('delhibus-display',prefs)
    if (traffic) updateTraffic(segments)
    settings()
  }
})

function station(s:any) {
  hideResults()
  $('query').blur()
  show(s.name,heading('Routes at this stop')+s.routes.map((id:any)=>routeRow(routes.get(id),s.id)).join(''))
}
const norm=(value:any)=>value.toLowerCase().replace(/kashmiri|kashmeri/g,'kashmere').replace(/\s+/g,' ').trim()
const stationRow=(s:any,info?:string)=>button('station',s.id,text(s.name,info||'Stop '+s.id+' · '+s.routes.length+' directions')+arrow)
function search() {
  const q=norm($('query').value)
  let html=''
  if (!q) {
    html=button('nearby','',icon('location')+'Find nearby stops')
  } else {
    const matches=routeSearch.filter((g:any)=>g.searchText.startsWith(q))
    const places=[]
    for (const s of stops.values()) {
      const rank=s.searchText.indexOf(q)
      if(rank!==-1) places.push({stop:s,rank})
    }
    places.sort((a,b)=>a.rank-b.rank)
    if (matches.length) html+=heading('Routes')+matches.slice(0,24).map((g:any)=>routeRow(g.dirs[0])).join('')
    if (places.length) html+=heading('Stops')+places.slice(0,24).map(p=>stationRow(p.stop)).join('')
    if (matches.length>24 || places.length>24) html+=empty('Type more to narrow the results.')
    if (!html) html=empty('No route or stop found. Try a shorter name.')
  }
  $('results').innerHTML=html
  $('results').hidden=false
}
function hideResults() {$('results').hidden=true}
$('query').oninput=search
$('query').onfocus=search
document.addEventListener('keydown',e=>{
  if(e.key!=='/' || e.ctrlKey || e.altKey || e.metaKey || dialog.open ||
     (e.target as Element).closest('input,textarea,[contenteditable]') || $('query').disabled) return
  e.preventDefault()
  $('query').focus()
})
$('query').onclick=search
document.querySelector<HTMLElement>('.search')!.addEventListener('keydown',e=>{
  const items=[...$('results').querySelectorAll('button')]
  if (e.key==='Escape') {$('query').focus();hideResults()}
  if (e.key==='Enter'&&e.target===$('query')&&!$('results').hidden) items[0]?.click()
  if (e.key==='ArrowDown'||e.key==='ArrowUp') {
    e.preventDefault()
    const index=items.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)
    if (index<0) $('query').focus()
    else items[index]?.focus()
  }
})
document.addEventListener('focusin',e=>{if(!(e.target as Element).closest('.search')) hideResults()})

function locate() {
  hideResults()
  const fail=()=>show('Nearby stops',empty('Location unavailable. Allow location access or search by stop name.'))
  if(!navigator.geolocation) return fail()
  show('Nearby stops',empty('Finding your position…'))
  navigator.geolocation.getCurrentPosition(({coords})=>{
    user={lat:coords.latitude,lon:coords.longitude}
    const nearest=[...stops.values()].map(s=>({s,gap:distance(user,s)})).filter(p=>p.gap<5000).sort((a,b)=>a.gap-b.gap).slice(0,12)
    if(dialog.open) show('Nearby stops',nearest.map(p=>stationRow(p.s,Math.round(p.gap)+' m · Stop '+p.s.id)).join('')||empty('No Delhi stops found within 5 km.'))
    render()
  },fail,{timeout:10000})
}
document.addEventListener('click',e=>{if((e.target as Element).closest('[data-action="nearby"]')) locate()})
$('locate').onclick=locate
$('refresh').onclick=refresh
let gpsTimer:any,ageTimer:any
function runTimers() {
  clearInterval(gpsTimer)
  clearInterval(ageTimer)
  if (document.hidden) return cancelViewRequest()
  gpsTimer=setInterval(refresh,30000)
  ageTimer=setInterval(updateAges,1000)
}
document.addEventListener('visibilitychange',()=>{
  runTimers()
  if (!document.hidden) refresh()
})
runTimers()
function updateAges() {
  if (!dir || document.hidden) return
  const t=now()
  if (traffic && t%5===0 && segments.some((s:any)=>t-s[0]>180)) {
    segments=segments.filter((s:any)=>t-s[0]<=180)
    updateTraffic(segments)
    if (!segments.length) $('trafficKey').innerHTML='Waiting for bus speeds'+icon('info')
  }
  if (positions.length!==recent().length || (inDepots() && parked.some((b:any)=>t-b.time>180))) {
    positions=recent()
    parked=currentParked()
    render()
  } else {
    document.querySelectorAll<HTMLElement>('[data-age]').forEach(el=>el.textContent=age({time:+el.dataset.age!}))
  }
}

async function init() {
  try {
    const data=await get('catalog')
    for (const g of data.groups) {
      g.searchText=norm(g.number)
      groups.set(g.number,g)
      for(const d of g.dirs) {
        d.number=g.number
        routes.set(d.id,d)
      }
    }
    routeSearch=data.groups.sort((a:any,b:any)=>a.number.length-b.number.length||a.number.localeCompare(b.number))
    for (const s of data.stops) {
      s.searchText=norm(s.name)
      stops.set(s.id,s)
    }
    depots=data.areas
    $('query').disabled=false
    const hash=location.hash.slice(1)||history.state?.busRoute
    openRoute(routes.has(hash)?hash:groups.get('425').dirs[0].id)
  } catch(error:any) {
    $('summary').innerHTML=empty(error instanceof RequestLimit?error.message:'Schedules unavailable. Please reload in a moment.')
    $('feed').textContent='Offline'
  }
}
init()
