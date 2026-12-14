import {stripTypeScriptTypes} from 'node:module'
import {readFileSync} from 'node:fs'
import {copyFileSync,mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {files} from './server.ts'
import {informationPage,informationPaths} from './information.ts'
import {loadPackedSchedule} from './schedule.ts'
import {build} from 'vite'
import {fileURLToPath} from 'node:url'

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
const library=['maplibre-gl.mjs','maplibre-gl-worker.mjs','maplibre-gl-shared.mjs']
mkdirSync(output,{recursive:true})
for (const entry of readdirSync(output,{withFileTypes:true})) {
  if (!entry.isFile() || ![...assets,...pages,...library].includes(entry.name)) {
    throw Error('Unexpected file in the public build folder: '+entry.name)
  }
}
for (const name of assets) {
  if (name==='app.js') continue
  if(name.endsWith('.js')){
    const source=readFileSync(new URL('./public/'+name.slice(0,-3)+'.ts',import.meta.url),'utf8')
    writeFileSync(new URL(name,output),stripTypeScriptTypes(source).replaceAll(".ts'",".js'"))
    continue
  }
  copyFileSync(new URL('./public/'+name,import.meta.url),new URL(name,output))
}
for (const path of informationPaths) {
  writeFileSync(new URL(path.slice(1)+'.html',output),informationPage(path)!)
}
for(const name of library) {
  copyFileSync(new URL('./node_modules/maplibre-gl/dist/'+name,import.meta.url),new URL(name,output))
}
await build({configFile:false,publicDir:false,envDir:false,build:{
  outDir:fileURLToPath(output),emptyOutDir:false,
  lib:{entry:'client/main.ts',formats:['es'],fileName:()=> 'app.js'},
  rolldownOptions:{external:['maplibre-gl'],output:{paths:{'maplibre-gl':'/maplibre-gl.mjs'}}}
}})
console.log('Checked',schedule.routes.size,'directions.')
