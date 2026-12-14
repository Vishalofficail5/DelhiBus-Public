import {NextRequest,NextResponse} from 'next/server'
import settings from '../headers.json'
export function proxy(request:NextRequest){
  const nonce=Buffer.from(crypto.randomUUID()).toString('base64')
  const dev=process.env.NODE_ENV==='development'
  const policy=settings.headers[0].headers[0].value
    .replace("script-src 'self'", "script-src 'self' 'nonce-"+nonce+"'"+(dev?" 'unsafe-eval'":""))
    .replace("style-src 'self'", "font-src 'self'; style-src 'self' 'nonce-"+nonce+"'")
  const headers=new Headers(request.headers)
  headers.set('Content-Security-Policy',policy)
  headers.set('x-nonce',nonce)
  const response=NextResponse.next({request:{headers}})
  response.headers.set('Content-Security-Policy',policy)
  return response
}
export const config={matcher:['/','/privacy','/terms','/contact','/disclaimer']}
