import {useRef,useEffect,useState,type ReactNode} from 'react'
import {norm,type Group,type Stop} from '../lib/model'
export function Icon({name}:{name:string}){return <svg className="icon" aria-hidden="true"><use href={'#i-'+name}/></svg>}
export function Action({id,name,label,onClick,pressed}:{id:string;name:string;label:string;onClick:()=>void;pressed?:boolean}){
  return <button id={id} className="outline" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick}><Icon name={name}/></button>
}
export function Modal({title,children,close}:{title:string;children:ReactNode;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close()},[])
  return <dialog ref={ref} aria-labelledby="modal-title" onCancel={close}><div className="dialogHead"><h2 id="modal-title">{title}</h2><Action id="close" label="Close" name="close" onClick={close}/></div>{children}</dialog>
}
export function RouteRow({group,pick}:{group:Group;pick:()=>void}){
  return <button className="row" onClick={pick}><span className="clock">{group.number}</span><span className="grow">{group.dirs[0].desc}<small>{group.dirs[0].agency}</small></span><Icon name="arrow"/></button>
}
export function Search({groups,stops,choose,station,locate}:{groups:Group[];stops:Stop[];choose:(g:Group)=>void;station:(s:Stop)=>void;locate:()=>void}){
  const [q,setQ]=useState(''),[open,setOpen]=useState(false)
  const input=useRef<HTMLInputElement>(null)
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='/'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!document.querySelector('dialog[open]')&&document.activeElement!==input.current){e.preventDefault();input.current?.focus()}
    }
    document.addEventListener('keydown',key)
    return ()=>document.removeEventListener('keydown',key)
  },[])
  const term=norm(q)
  const matches=term?groups.filter(g=>norm(g.number).startsWith(term)).slice(0,24):[]
  const places=term?stops.filter(s=>norm(s.name).includes(term)).sort((a,b)=>norm(a.name).indexOf(term)-norm(b.name).indexOf(term)).slice(0,24):[]
  return <div className="search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}} onKeyDown={e=>{
    const choices=Array.from(e.currentTarget.querySelectorAll('button'))
    if(e.key==='Escape'){input.current?.focus();setOpen(false)}
    if(e.key==='Enter'&&e.target===input.current)choices[0]?.click()
    if(['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault()
      const i=choices.indexOf(e.target as HTMLButtonElement)+(e.key==='ArrowDown'?1:-1)
      if(i<0)input.current?.focus();else choices[i]?.focus()
    }
  }}>
    <label htmlFor="query" className="sr">Find a bus route or stop</label><Icon name="search"/>
    <input id="query" type="search" autoComplete="off" placeholder="Search by route or stop" aria-keyshortcuts="/" ref={input} disabled={!groups.length} value={q} onChange={e=>{setQ(e.target.value);setOpen(true)}} onFocus={()=>setOpen(true)}/>
    <kbd aria-hidden="true">/</kbd>
    {open&&<section id="results" aria-label="Search results" onClick={()=>{setOpen(false);setQ('');input.current?.blur()}}>
      {!term?<button className="row" onClick={locate}><Icon name="location"/>Find nearby stops</button>:<>
        {matches.map(g=><RouteRow group={g} key={g.number} pick={()=>choose(g)}/>)}
        {places.map(s=><button className="row" key={s.id} onClick={()=>station(s)}>{s.name}<small>Stop {s.id}</small></button>)}
        {!places.length&&!matches.length&&<p className="note">No route or stop found. Try a shorter name.</p>}
      </>}
    </section>}
  </div>
}
