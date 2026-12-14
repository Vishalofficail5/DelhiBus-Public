import './globals.css'
import {headers} from 'next/headers'
import type {Metadata} from 'next'
export const metadata:Metadata={title:'Delhi BUS',description:'Track Delhi buses in both directions, find nearby stops and check estimated arrival times.',icons:{icon:'/mark.svg'}}
export default async function Layout({children}:{children:React.ReactNode}){
  await headers()
  return <html lang="en" data-theme="night"><body>{children}</body></html>
}
