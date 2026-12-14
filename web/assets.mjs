import {copyFileSync} from 'node:fs'
for(const name of ['maplibre-gl','maplibre-gl-worker','maplibre-gl-shared']){
  copyFileSync('node_modules/maplibre-gl/dist/'+name+'.mjs','web/public/'+name+'.mjs')
}

import {stripTypeScriptTypes} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
writeFileSync('web/public/info.js',stripTypeScriptTypes(readFileSync('web/info.ts','utf8')))
