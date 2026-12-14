import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

const host='127.0.0.1'
const origin='http://'+host+':4183'
const server=spawn(process.execPath,['../node_modules/next/dist/bin/next','start','-H',host,'-p','4183'],{
  cwd:fileURLToPath(new URL('.',import.meta.url)),stdio:'inherit',
  env:{...process.env,TRACKER_PREVIEW:'',DTC_REALTIME_API_KEY:'',DATABASE_URL:'',REDIS_URL:'',SENTRY_DSN:'',NEXT_TELEMETRY_DISABLED:'1'}
})
try {
  const deadline=Date.now()+30000
  while(true){
    if(server.exitCode!==null||Date.now()>deadline)throw Error('Next.js test server did not start')
    if((await fetch(origin).catch(()=>null))?.ok)break
    await delay(300)
  }
  const runner=spawn(process.execPath,['node_modules/@playwright/test/cli.js','test','--reporter=list'],{
    stdio:'inherit',env:{...process.env,NEXT_TEST_URL:origin}
  })
  const [code]=await once(runner,'exit')
  process.exitCode=code??1
}finally{server.kill()}
