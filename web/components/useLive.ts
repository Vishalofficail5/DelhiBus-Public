import {useEffect,useState,useRef,useCallback} from 'react'
import {get,type Feed,type Segment} from '../lib/model'
import {covers,unpackRoads} from '../../public/tracker.ts'
import type {mountMap} from '../lib/map'

export function useLive(id:string,depots:boolean,traffic:boolean,map:ReturnType<typeof mountMap>|null){
  const [feed,setFeed]=useState<Feed>()
  const [roads,setRoads]=useState<Segment[]>([])
  const [now,setTime]=useState(0)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const refresh=useRef(()=>{})
  const moved=useRef(()=>{})
  const onViewChange=useCallback(()=>moved.current(),[])
  useEffect(()=>{setFeed(undefined);setRoads([]);setError('')},[id])
  useEffect(()=>{
    if(!id||!map)return
    let offset=0,box:number[]|undefined,request:AbortController|undefined
    let timer:ReturnType<typeof setTimeout>,lastView=0
    const tick=()=>{if(!document.hidden)setTime(Math.floor(Date.now()/1000)+offset)}
    async function poll(){
      if(document.hidden||request)return
      const controller=new AbortController()
      request=controller
      const view=traffic?map!.viewBox():undefined
      setBusy(true)
      try{
        const data=await get<Feed>('live?id='+encodeURIComponent(id)+(view?'&box='+view.join(','):'')+(depots?'&depots=1':''),controller.signal)
        if(controller.signal.aborted)return
        offset=data.now-Math.floor(Date.now()/1000)
        box=view
        setTime(data.now)
        setFeed(data)
        setError(data.error||'')
        setRoads(traffic?unpackRoads(data):[])
      }catch(e){
        if(!controller.signal.aborted){setError((e as Error).message);setFeed(undefined);setRoads([])}
      }finally{
        if(!controller.signal.aborted){request=undefined;setBusy(false);if(box)moved.current()}
      }
    }
    moved.current=()=>{
      clearTimeout(timer)
      const view=map.viewBox()
      if(traffic&&view&&!covers(box,view))timer=setTimeout(()=>{lastView=Date.now();void poll()},Math.max(450,lastView+5000-Date.now()))
    }
    refresh.current=poll
    function resume(){if(!document.hidden){tick();void poll()}}
    document.addEventListener('visibilitychange',resume)
    const clock=setInterval(tick,1000),gps=setInterval(poll,30000)
    if(!traffic)setRoads([])
    void poll()
    return ()=>{
      request?.abort()
      clearInterval(clock);clearInterval(gps);clearTimeout(timer)
      document.removeEventListener('visibilitychange',resume)
      moved.current=refresh.current=()=>{}
    }
  },[id,depots,traffic,map])
  return {feed,now,busy,error,refresh:()=>refresh.current(),onViewChange,roads}
}
