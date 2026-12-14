import path from 'node:path'
import config from '../headers.json' with {type:'json'}
export default {
  poweredByHeader:false,devIndicators:false,outputFileTracingRoot:path.resolve('..'),
  outputFileTracingIncludes:{'/api/*':['../depots.json','../timetable.json.gz']},
  serverExternalPackages:['pg','redis','@sentry/node'],
  webpack(config,{isServer}){
    if(isServer) config.module.rules.unshift({test:/[\\/](observations|server|schedule)\.ts$/,parser:{url:false}})
    return config
  },
  async headers(){return [{source:'/:path*',headers:config.headers[0].headers.filter(h=>h.key!=='Content-Security-Policy')}]}
}
