import {test,expect} from '@playwright/test'
import {createApp} from '../production/api.js'
import {loadPackedSchedule} from '../schedule.js'

let app,origin
test.beforeAll(async()=>{
  app=createApp({schedule:loadPackedSchedule(),feed:async()=>({vehicles:[
    {id:'demo',label:'Test bus',route:'1919',trip:'1919_FULL_09_15',time:Math.floor(Date.now()/1000)-10,lat:28.61,lon:77.24}
  ]})})
  origin=await app.listen({host:'127.0.0.1',port:0})
})
test.afterAll(async()=>{await app?.close()})

test('street images recover when MapLibre cannot fetch tiles',async({page})=>{
  let failed=false
  await page.route('https://tile.openstreetmap.org/**',route=>{
    if(route.request().resourceType()!=='image') {
      failed=true
      return route.abort()
    }
    return route.fulfill({contentType:'image/png',
      body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')})
  })
  await page.goto(origin)
  await expect(page.locator('#tiles img').first()).toHaveJSProperty('naturalWidth',1)
  expect(failed).toBe(true)
  await expect(page.locator('#mapError')).toBeHidden()
  await expect(page.locator('#pins .vehicle')).toBeVisible()
})

for (const width of [390,1280]) test('tracker at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:850})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',m=>{if (m.type()==='error') errors.push(m.text().slice(0,120))})
  if(width===390) await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type.startsWith('webgl')?null:get.call(this,type,...args)
    }
  })
  await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill({contentType:'image/png',
    body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'),
    headers:{'access-control-allow-origin':'*'}}))
  await page.goto(origin)
  await expect(page).toHaveTitle('Delhi BUS')
  await expect(page.locator('#summary')).toContainText('425')
  await expect(page.locator('#pins .vehicle')).toBeVisible()
  await expect(page.locator(width===390?'#tiles img':'#tiles canvas').first()).toBeVisible()
  await page.locator('#swap').click()
  await expect(page).toHaveURL(/#1920$/)
  await expect(page).toHaveTitle('Delhi BUS')
  await page.locator('#plus').click()
  await page.locator('#fit').click()
  await page.getByRole('button',{name:/Depots/}).first().click()
  await expect(page.locator('#pins .yardPin').first()).toBeVisible()
  expect(errors).toEqual([])
})
