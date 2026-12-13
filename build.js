import {copyFileSync,mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {files} from './server.js'
import {informationPage,informationPaths} from './information.js'
import {loadPackedSchedule} from './schedule.js'

const schedule=loadPackedSchedule()
for (const group of schedule.index.groups) {
  const route=schedule.route(group.dirs[0].id)
  if (Buffer.byteLength(JSON.stringify(route))>4_500_000) {
    throw Error('Route exceeds the Vercel response limit: '+group.number)
  }
}

const assets=[...files.keys()].map(path=>path==='/'?'index.html':path.slice(1))
const pages=informationPaths.map(path=>path.slice(1)+'.html')
const output=new URL('./dist/',import.meta.url)
mkdirSync(output,{recursive:true})
for (const entry of readdirSync(output,{withFileTypes:true})) {
  if (!entry.isFile() || ![...assets,...pages].includes(entry.name)) {
    throw Error('Unexpected file in the public build folder: '+entry.name)
  }
}
for (const name of assets) {
  copyFileSync(new URL('./public/'+name,import.meta.url),new URL(name,output))
}
for (const path of informationPaths) {
  writeFileSync(new URL(path.slice(1)+'.html',output),informationPage(path))
}
console.log('Checked',schedule.routes.size,'directions. Built',assets.length+pages.length,'public files.')
