import {defineConfig} from '@playwright/test'

export default defineConfig({
  testDir:'./browser-tests',workers:1,
  use:{channel:process.platform==='win32'?'msedge':undefined}
})
