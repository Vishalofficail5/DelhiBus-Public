import type {mountMap} from './map'
export async function streets({setBaseMap}:ReturnType<typeof mountMap>){
const {Map:StreetMap,setWorkerUrl}=await import(/* webpackIgnore: true */ '/maplibre-gl.mjs' as string) as typeof import('maplibre-gl')
const container = document.getElementById('tiles')!
let map: import("maplibre-gl").Map | undefined
let fallback = false

function render([x,y]: number[], zoom: number): boolean {
  if (fallback) return false
  // MapLibre uses a 512-pixel world at zoom zero. The tracker uses 256.
  const center: [number,number] = [360*x-180,Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI]
  const camera = {center,zoom:zoom-1}
  if (!map) {
    try {
      setWorkerUrl('/maplibre-gl-worker.mjs')
      map = new StreetMap({
        container,...camera,interactive:false,attributionControl:false,
        trackResize:false,renderWorldCopies:false,pixelRatio:Math.min(devicePixelRatio,1.5),
        style:{
          version:8,
          sources:{streets:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:18}},
          layers:[{id:'streets',type:'raster',source:'streets'}]
        }
      })
      // fixed: tile requests can fail after WebGL starts successfully.
      map.on('error',()=>{
        if (fallback) return
        fallback=true
        queueMicrotask(()=>{
          map?.remove()
          map=undefined
          container.replaceChildren()
          setBaseMap(null)
        })
      })
    } catch {
      container.replaceChildren()
      fallback=true
      return false
    }
  } else {
    map.resize()
    map.jumpTo(camera)
  }
  return true
}
setBaseMap(render)

return ()=>{fallback=true;map?.remove()}
}
