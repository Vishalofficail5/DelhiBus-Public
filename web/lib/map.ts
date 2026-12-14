import {project,trafficLine,trafficBox,fitView} from '../../public/tracker.ts'
export function mountMap(){
const $ = (id:string):any=>document.getElementById(id)
const surface = $('surface')

const world = ({lat,lon}:any)=>project(lat,lon)
const clamp = (x:any,low:any,high:any)=>Math.max(low,Math.min(high,x))
let zoom = 11, center = world({lat:28.6,lon:77.23})
let state:any, width:any, height:any, frame:any, autoFit = true
const scale = ()=>256*2**zoom
function screen(point:any) {
  const [x,y] = world(point)
  return [(x-center[0])*scale()+width/2,(y-center[1])*scale()+height/2]
}

let tiles=new Map(),underlay:any=[],tileZoom:any,baseMap:any
function setBaseMap(render:any) {
  baseMap=render
  if (!render && rendered) streets()
}
function placeTile(tile:any) {
  const size=scale()/2**tile.z
  const left=tile.x*size-center[0]*scale()+width/2
  const top=tile.y*size-center[1]*scale()+height/2
  Object.assign(tile.image.style,{left:Math.round(left)+'px',top:Math.round(top)+'px',
    width:Math.ceil(size)+'px',height:Math.ceil(size)+'px'})
}
function checkTiles() {
  let failed=false
  for(const {image} of tiles.values()) {
    if(!image.complete) return
    if(!image.naturalWidth) failed=true
  }
  $('mapError').hidden=!failed
  for(const tile of underlay) tile.image.remove()
  underlay=[]
}
function streets() {
  if (baseMap && baseMap(center,zoom)) return
  const z = Math.round(zoom)
  const size = scale()/2**z
  const x0 = center[0]*scale()-width/2, y0 = center[1]*scale()-height/2
  // Keep the previous street layer visible until the new zoom level loads.
  if(z!==tileZoom) {
    const loaded=[...tiles.values()].filter(t=>t.image.naturalWidth)
    if(loaded.length) {
      for (const t of underlay) t.image.remove()
      underlay=loaded
    }
    for (const t of tiles.values()) if (!t.image.naturalWidth) t.image.remove()
    tiles.clear()
    tileZoom=z
  }
  underlay.forEach(placeTile)
  const next=new Map()
  for (let x=Math.floor(x0/size);x*size<x0+width;x++) {
    for (let y=Math.floor(y0/size);y*size<y0+height;y++) {
      const key = [z,x,y].join('/')
      let tile = tiles.get(key)
      if (!tile) {
        const image=new Image()
        image.alt=''
        image.decoding='async'
        image.onload=checkTiles
        image.onerror=()=>{
          image.hidden=true
          checkTiles()
        }
        image.src='https://tile.openstreetmap.org/'+key+'.png'
        $('tiles').append(image)
        tile={image,x,y,z}
      }
      next.set(key,tile)
      placeTile(tile)
    }
  }
  for (const [key,tile] of tiles) if(!next.has(key)) tile.image.remove()
  tiles=next
  checkTiles()
}

const pins=new Map()
let generation=0
function marker(key:any,point:any,cls:any,text:any,action?:any) {
  const [left,top] = screen(point)
  if (left < -100 || top < -100 || left > width+100 || top > height+100) return
  let el=pins.get(key)
  if(!el) {
    el=document.createElement(action?'button':'span')
    pins.set(key,el)
    $('pins').append(el)
  }
  el.generation=generation
  if(el.className!==cls) el.className=cls
  el.style.left=left+'px'
  el.style.top=top+'px'
  if (action) {
    if(el.title!==text) {
      el.title=text
      el.setAttribute('aria-label',text)
    }
    el.onclick=(e:any)=>{if(!dragged || !e.detail) action()}
  } else if(el.textContent!==text) el.textContent=text
  return el
}

function busMarker(b:any,side:any,active:any,label:any,action:any) {
  const el=marker('bus'+b.id,b,'vehicle'+(active?' selected':''),label,action)
  if (!el) return
  el.dataset.side=side
  el.dataset.label=b.label
  const symbol=b.depot?'depot':'bus'
  if(el.dataset.symbol!==symbol) {
    el.dataset.symbol=symbol
    el.innerHTML='<svg class="icon"><use href="#i-'+symbol+'"/></svg>'
  }
}

const projectedTraffic=new WeakMap()
function paintTraffic(segments:any) {
  const canvas=$('roads')
  canvas.hidden=!segments.length
  if (!segments.length) return
  const ratio=Math.min(devicePixelRatio,1.5)
  const w=Math.round(width*ratio),h=Math.round(height*ratio)
  if(canvas.width!==w || canvas.height!==h) {
    canvas.width=w
    canvas.height=h
  }
  const ctx=canvas.getContext('2d')
  ctx.setTransform(ratio,0,0,ratio,0,0)
  ctx.clearRect(0,0,width,height)
  ctx.lineCap='round'
  ctx.lineJoin='round'
  ctx.lineWidth=clamp(zoom-8.5,3,7)
  const paths=[new Path2D(),new Path2D(),new Path2D()]
  const k=scale()
  const left=center[0]-width/(2*k),top=center[1]-height/(2*k)
  const right=left+width/k,bottom=top+height/k
  for(const [,speed,coords] of segments) {
    let line=projectedTraffic.get(coords)
    if(!line) {
      line=trafficLine(coords)
      projectedTraffic.set(coords,line)
    }
    if(line.right<left || line.left>right || line.bottom<top || line.top>bottom) continue
    const path=paths[speed<12?0:speed<25?1:2]
    const points=line.points
    path.moveTo((points[0]-left)*k,(points[1]-top)*k)
    for(let j=2;j<points.length;j+=2) {
      path.lineTo((points[j]-left)*k,(points[j+1]-top)*k)
    }
  }
  const styles=getComputedStyle(canvas)
  for(const i of [2,1,0]) {
    ctx.strokeStyle=styles.getPropertyValue(['--slow','--medium','--fast'][i]).trim()
    ctx.stroke(paths[i])
  }
}

function viewBox() {
  if (width && height) return trafficBox(center,width,height,zoom)
}

function updateTraffic(segments:any) {
  if (!state) return
  state.segments=segments
  if (!(touches.size && dragged) && !settle && !frame) {
    paintTraffic(segments)
    if (rendered) rendered.segments=segments
  }
}

function paintDepots({depots,area,parked,parkedBus,selectDepot}:any,redraw:any) {
  const shown=area?[area]:depots
  if (redraw) $('path').innerHTML=shown.map((d:any)=>{
    const points=d.ring.map(([lon,lat]:any)=>screen({lat,lon}).join(',')).join(' ')
    return '<polygon class="yard" points="'+points+'"/>'
  }).join('')
  if (!area) {
    const counts=new Map()
    for (const b of parked) counts.set(b.area,(counts.get(b.area)||0)+1)
    for (const d of depots) {
      const count=counts.get(d.id)||0
      const el=marker('yard'+d.id,d,'yardPin'+(count?' reporting':''),d.name+' · '+count+' recent buses',()=>selectDepot(d))
      if(el && el.textContent!==String(count||'–')) el.textContent=count||'–'
    }
    return
  }
  for(const b of parked.filter((b:any)=>b.area===area.id)) {
    busMarker(b,1,parkedBus===b.id,b.label+' · '+area.name,()=>selectDepot(area,b))
  }
}

let rendered:any, settle:any, routeLines:any=[]
function paint() {
  if (!state) return
  const moved=!rendered || rendered.center[0]!==center[0] || rendered.center[1]!==center[1] ||
    rendered.zoom!==zoom || rendered.width!==width || rendered.height!==height
  if(moved) streets()
  if(moved || rendered.segments!==state.segments) paintTraffic(state.segments)
  const previous=rendered?.state
  rendered={center,zoom,width,height,segments:state.segments,state}
  $('scene').style.transform=''
  generation++
  if (state.depotView) {
    routeLines=[]
    $('path').removeAttribute('viewBox')
    paintDepots(state.depotView,moved || !previous?.depotView || previous.depotView.area!==state.depotView.area)
  } else {
    const redraw=moved || previous?.depotView || previous.dir!==state.dir || previous.stop!==state.stop ||
      previous.user!==state.user || routeLines.length!==state.lines.length || state.lines.some((d:any,i:any)=>routeLines[i]!==d)
    if (redraw) paintRoute()
    else for (const [key,el] of pins) if (!key.startsWith('bus')) el.generation=generation
    for (const b of state.buses) {
      busMarker(b,b.dir.side,state.selected===b.id,b.label+' → '+state.short(b.dir.end),()=>state.selectBus(b))
    }
  }
  for (const [key,el] of pins) {
    if(el.generation!==generation) {
      el.remove()
      pins.delete(key)
    }
  }
}

function paintRoute() {
  const {dir,stop,selectStop,user,short} = state
  const points = dir.patterns[0].points
  // Keep the route in fixed map coordinates and move only its viewing window.
  const unit=2**22
  const ratio=unit/scale()
  const [ox,oy]=world(points[0])
  if(routeLines.length!==state.lines.length || state.lines.some((d:any,i:any)=>routeLines[i]!==d)) {
    routeLines=state.lines
    const lines=routeLines.map((d:any)=>{
      const line=d.geometry.length?d.geometry:d.patterns[0].points
      const shape=line.map((p:any)=>{
        const [x,y]=world(p)
        return (x-ox)*unit+','+(y-oy)*unit
      }).join(' ')
      return '<polyline stroke="#161e23" stroke-width="8" points="'+shape+'"/><polyline data-side="'+d.side+'" stroke-width="5" points="'+shape+'"/>'
    })
    $('path').innerHTML='<g fill="none" stroke-linecap="round" stroke-linejoin="round">'+lines.join('')+'</g>'
  }
  $('path').setAttribute('viewBox',[(center[0]-ox)*unit-width*ratio/2,(center[1]-oy)*unit-height*ratio/2,width*ratio,height*ratio].join(' '))
  $('pins').dataset.side=dir.side
  points.forEach((s:any,i:any)=>{
    marker('stop'+i,s,'dot'+(stop?.id===s.id?' selected':''),s.name,()=>selectStop(s,i))
    if (!i || i===points.length-1) {
      const label = marker('end'+i,s,'endpoint',short(s.name))
      if (label) {
        const [x,y] = screen(s)
        label.style.top=(y+(y<height/2?-40:40))+'px'
        label.style.left=clamp(x,Math.min(width/2,90),Math.max(width/2,width-90))+'px'
      }
    }
  })
  if (stop && !points.includes(stop)) marker('extra',stop,'dot selected',stop.name,()=>selectStop(stop))
  if (user) marker('user',user,'user','')
}

function draw() {
  clearTimeout(settle)
  settle=0
  cancelAnimationFrame(frame)
  frame=requestAnimationFrame(()=>{
    frame=0
    paint()
    state?.onViewChange()
  })
}

// Use the latest pointer position once per frame, even on high-frequency trackpads.
function preview() {
  if (!rendered) return draw()
  if (!frame) frame=requestAnimationFrame(()=>{
    frame=0
    const dx=(rendered.center[0]-center[0])*scale()
    const dy=(rendered.center[1]-center[1])*scale()
    const factor=2**(zoom-rendered.zoom)
    if (Math.abs(dx)>width*.42 || Math.abs(dy)>height*.42 || factor>2.5 || factor<.55) {
      paint()
    } else {
      $('scene').style.transform='translate3d('+dx+'px,'+dy+'px,0) scale('+factor+')'
    }
  })
  clearTimeout(settle)
  settle=setTimeout(draw,95)
}

function fit() {
  if (!state) return
  const view=state.depotView
  const places=view?(view.area?view.area.ring.map(([lon,lat]:any)=>({lat,lon})):view.depots):
    [...state.lines.flatMap((d:any)=>d.patterns[0].points),...state.buses]
  // fixed: leave space for terminal labels above the direction controls.
  const clearance=matchMedia('(max-width:820px)').matches?32:84
  const camera=fitView(places,width,view?height:Math.max(180,height-clearance),!!view)
  zoom=camera.zoom
  center=camera.center
  autoFit=true
  draw()
}

let follow=false
function updateMap(data:any, mode:any) {
  state=data
  if(!mode && (settle || (touches.size && dragged))) return
  if (mode) follow=mode==='focus' && !!data.selected
  if (mode==='fit' || (autoFit && mode!=='focus')) return fit()
  if (mode==='focus' || (follow && data.focus)) {
    autoFit=false
    center=world(data.focus)
    zoom=Math.max(zoom,data.depotView?18:14)
  }
  draw()
}

function zoomAt(amount:any,x=width/2,y=height/2) {
  follow=false
  autoFit=false
  const before=scale()
  zoom=clamp(zoom+amount,8,18)
  const change=1/before-1/scale()
  center=[center[0]+(x-width/2)*change,center[1]+(y-height/2)*change]
  preview()
}
function move(dx:any,dy:any) {
  follow=false
  autoFit=false
  center=[center[0]-dx/scale(),center[1]-dy/scale()]
  preview()
}
$('plus').onclick=()=>zoomAt(1)
$('minus').onclick=()=>zoomAt(-1)
$('fit').onclick=fit
surface.onwheel=(e:any)=>{
  if (e.ctrlKey || !e.deltaY) return
  e.preventDefault()
  const rect=surface.getBoundingClientRect()
  const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?height:1)
  zoomAt(clamp(-pixels/250,-.4,.4),e.clientX-rect.left,e.clientY-rect.top)
}
surface.onkeydown=(e:any)=>{
  const delta=({ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]} as Record<string,[number,number]>)[e.key]
  if (delta) {e.preventDefault();move(...delta)}
  if (e.key==='+' || e.key==='=') zoomAt(1)
  if (e.key==='-') zoomAt(-1)
}
let dragged=false
const touches=new Map()
const span=()=>{const [a,b]=touches.values();return Math.hypot(a.x-b.x,a.y-b.y)}
surface.onpointerdown=(e:any)=>{
  dragged=false
  touches.set(e.pointerId,{x:e.clientX,y:e.clientY})
  if (!e.target.closest('button')) surface.setPointerCapture(e.pointerId)
}
surface.onpointermove=(e:any)=>{
  const prev=touches.get(e.pointerId)
  if (!prev) return
  const dx=e.clientX-prev.x,dy=e.clientY-prev.y
  if (!dragged && Math.hypot(dx,dy)<4) return
  if (!surface.hasPointerCapture(e.pointerId)) surface.setPointerCapture(e.pointerId)
  const old=touches.size===2 ? span() : 0
  touches.set(e.pointerId,{x:e.clientX,y:e.clientY})
  dragged=true
  surface.classList.add('grab')
  if (old && span()) {
    const [a,b]=touches.values()
    const rect=surface.getBoundingClientRect()
    move(dx/2,dy/2)
    zoomAt(Math.log2(span()/old),(a.x+b.x)/2-rect.left,(a.y+b.y)/2-rect.top)
  } else move(dx,dy)
}
window.addEventListener('pointerup',end)
window.addEventListener('pointercancel',end)
function end(e:any) {
  if (!touches.has(e.pointerId)) return
  touches.delete(e.pointerId)
  surface.classList.remove('grab')
  if (!touches.size && dragged) draw()
}
const observer=new ResizeObserver(()=>{
  width=surface.clientWidth
  height=surface.clientHeight
  if(autoFit) fit()
  else draw()
})
observer.observe(surface)

return {updateMap,viewBox,updateTraffic,setBaseMap,destroy(){
  observer.disconnect()
  window.removeEventListener('pointerup',end)
  window.removeEventListener('pointercancel',end)
  cancelAnimationFrame(frame)
  clearTimeout(settle)
  for(const id of ['tiles','pins','path']) $(id).replaceChildren()
  surface.onpointerdown=surface.onpointermove=surface.onwheel=surface.onkeydown=null
}}
}
