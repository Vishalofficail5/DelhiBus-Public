import {test,expect} from '@playwright/test'
import {createApp} from '../production/api.ts'
import {loadPackedSchedule} from '../schedule.ts'

let app:any,origin:any
test.beforeAll(async()=>{
  app=createApp({schedule:loadPackedSchedule(),feed:async()=>({vehicles:[
    {id:'demo',label:'Test bus',route:'1919',trip:'1919_FULL_09_15',time:Math.floor(Date.now()/1000)-10,lat:28.61,lon:77.24}
  ]})})
  origin=process.env.NEXT_TEST_URL||await app.listen({host:'127.0.0.1',port:0})
})
test.beforeEach(async({page})=>{
  if(process.env.NEXT_TEST_URL)await page.route('**/api/live?*',route=>{
    const now=Math.floor(Date.now()/1000)
    return route.fulfill({json:{now,buses:[{id:'demo',label:'Test bus',route:'1919',trip:'1919_FULL_09_15',lat:28.61,lon:77.24,time:now-10}],parked:[]}})
  })
})
test.afterAll(async()=>{await app?.close()})

test('route, schedule, saved preferences and information pages',async({page})=>{
  const errors:any=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|hydration|Minified React/.test(m.text()))errors.push(m.text().slice(0,150))})
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  await page.goto(origin+'/#1919')
  await page.locator('#save').click({timeout:8000})
  await expect(page).toHaveURL(new URL('/',origin).href)
  await page.locator('#display').click()
  await page.getByRole('button',{name:/^day$/i}).click({timeout:3000})
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme','day')
  await expect(page.locator('#save')).toHaveAttribute('aria-pressed','true')
  await page.locator('#tabs').getByText('Schedule').click()
  await expect(page.locator('#list')).toContainText('Departures')
  await page.locator('#tabs').getByText('Stops').click()
  await page.locator('#list .row').first().click()
  await expect(page.locator('#list')).toContainText('Scheduled times')
  await page.locator('#query').fill('425')
  await page.locator('#results button').first().click()
  await expect(page.locator('#summary')).toContainText('425')
  await page.goto(origin+'/contact')
  await expect(page.locator('#copy')).toBeVisible()
  expect(errors).toEqual([])
})

test('route search and map controls fit desktop, tablet and phone screens',async({page})=>{
  await page.route('https://tile.openstreetmap.org/**',route=>route.abort())
  await page.goto(origin)
  await page.locator('#swap').waitFor()
  await page.keyboard.press('/')
  await expect(page.locator('#query')).toBeFocused()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  for(const width of [1440,1024,820,768,390,320]) {
    await page.setViewportSize({width,height:900})
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
    const status=await page.locator('.status').boundingBox()
    const traffic=await page.locator('#traffic').boundingBox()
    expect(status!.x+status!.width).toBeLessThanOrEqual(traffic!.x)
    await expect(page.locator('#swap')).toBeInViewport()
    await expect(page.locator('#tabs')).toBeInViewport()
  }
})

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
  const errors:any=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',m=>{if (m.type()==='error') errors.push(m.text().slice(0,120))})
  if(width===390) await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    ;(HTMLCanvasElement.prototype as any).getContext=function(this:HTMLCanvasElement,type:string,...args:any[]){
      return type.startsWith('webgl')?null:(get as any).call(this,type,...args)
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
  await expect(page).toHaveURL(new URL('/',origin).href)
  await expect(page).toHaveURL(/#1920$/)
  await expect(page).toHaveTitle('Delhi BUS')
  await page.locator('#plus').click()
  await page.locator('#fit').click()
  await page.getByRole('button',{name:/Depots/}).first().click()
  await expect(page.locator('#pins .yardPin').first()).toBeVisible()
  expect(errors).toEqual([])
})
