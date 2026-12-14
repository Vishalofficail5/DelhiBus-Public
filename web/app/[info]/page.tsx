import {pages} from '../../../information.ts'
import {notFound} from 'next/navigation'
import Script from 'next/script'
import {headers} from 'next/headers'
export default async function Info({params}:{params:Promise<{info:string}>}){
  const path='/'+(await params).info
  const page=pages[path as keyof typeof pages]
  if(!page)notFound()
  return <div className="info">
    <header><a className="brand" href="/"><img src="/mark.svg" width="39" alt=""/>Delhi<span>Bus</span></a><a className="return" href="/">← Tracker</a></header>
    <main><nav aria-label="Site information">{Object.entries(pages).map(([url,p])=><a key={url} href={url} aria-current={path===url?'page':undefined}>{p.title}</a>)}</nav>
    <article><h1>{page.title}</h1><p className="intro">{page.intro}</p><div dangerouslySetInnerHTML={{__html:page.body}}/></article></main>
    <footer>Bus data provided by Delhi Transport Stack, Government of NCT of Delhi.<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></footer>
    <Script nonce={(await headers()).get('x-nonce')??undefined} src="/info.js"/>
  </div>
}
