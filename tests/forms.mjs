import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
const url='https://saeedzareian73-ship-it.github.io/Hesabdari-v0.3.0/'
const p=await browser.newPage({viewport:{width:360,height:800},serviceWorkers:'block'})
p.setDefaultTimeout(4500)
const errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
p.on('dialog',d=>d.accept())
const click=s=>p.click(s),act=a=>click('[data-action="'+a+'"]'),nav=n=>click('[data-page="'+n+'"]')
const fill=(k,v)=>p.fill('[name="'+k+'"]',v), submit=async()=>{await click('form button[type=submit]');await p.waitForTimeout(210)}
const text=()=>p.innerText('body'), select=(s,i)=>p.selectOption(s,{index:i})
const close=()=>click('.close-btn'),more=async key=>{await nav(key==='purchases'?'invoices':'more');await act('go-'+key)}
const due=async()=>{await p.check('[name=withDeadline]');await fill('settleTime','23:59')}
try{
 await p.clock.setFixedTime(new Date(2026,11,21,12,30))
 await p.addInitScript(()=>{
   window.sent=[]
   Object.defineProperty(window,'Notification',{value:{permission:'granted'}})
   Object.defineProperty(navigator,'serviceWorker',{value:{
     register:async()=>{},ready:Promise.resolve({showNotification:async(name,msg)=>window.sent.push([name,msg.tag])})
   }})
 })
 await p.route('**/*',r=>{
   const u=r.request().url(),path=u.slice(url.length).split('?')[0]||'index.html'
   if(!u.startsWith(url)||! /^(index.html|public\/[a-z.\d-]+)$/.test(path))return r.abort()
   return r.fulfill({path:fileURLToPath(new URL('../'+path,import.meta.url))})
 })
 await p.goto(url);await p.waitForSelector('#ws-name');await p.waitForTimeout(500)
 assert.equal(await p.locator('.modal').count(),0)
 await nav('dashboard');await p.waitForSelector('.period-card')
 const center=await p.locator('#quick-add').boundingBox()
 assert.ok(Math.abs(center.x+center.width/2-180)<1&&center.height>=48)
 await p.selectOption('#account-range','week')
 assert.match(await text(),/مجموعه موارد افزایش دهنده طلب من یا کاهش دهنده بدهی من/)
 assert.doesNotMatch(await text(),/در این مدت/)
 await p.selectOption('#account-range','all')
 await nav('invoices')
 await act('add-invoice')
 assert.equal(await p.locator('[data-action=invoice-add-customer]').count(),0)
 assert.equal(await p.locator('#invoice-customer option:not([hidden])').count(),1)
 await p.selectOption('#invoice-customer','__create__')
 await close()
 assert.equal(await p.inputValue('#invoice-customer'),'')
 await close();await nav('dashboard')
 await click('#quick-add');await click('.quick-grid [data-action=add-payment]')
 await fill('amount','1234500');await fill('note','آزمون بازگشت')
 assert.equal(await p.isVisible('#reference'),false)
 assert.equal(await p.isVisible('#payment-invoice-area'),false)
 await click('#payment-form .empty-create')
 await fill('name','احمد')
 assert.match(await p.innerText('#opening-prompt'),/احمد/)
 assert.equal(await p.isVisible('#openingBalance'),false)
 await p.check('[name=hasOpening]');await fill('openingBalance','90000')
 await p.selectOption('[name=openingType]','credit');await fill('name','فرهاد')
 assert.match(await p.textContent('[name=openingType]'),/من به فرهاد بدهکارم/)
 assert.equal(await p.inputValue('[name=openingType]'),'credit')
 await p.uncheck('[name=hasOpening]');await submit()
 assert.equal(await p.inputValue('#amount'),'1٬234٬500')
 assert.equal(await p.locator('[name=customerId] option:checked').textContent(),'فرهاد')
 assert.equal(await p.inputValue('[name=note]'),'آزمون بازگشت')
 await p.selectOption('[name=method]','چک');assert.ok(await p.isVisible('#reference'))
 await fill('reference','11001');await p.selectOption('[name=customerId]','__create__')
 await close();assert.equal(await p.inputValue('#reference'),'11001')
 await p.setViewportSize({width:360,height:420})
 const sticky=await p.evaluate(()=>{
   const m=document.querySelector('.modal'),h=m.querySelector('.modal-head')
   m.scrollTop=m.scrollHeight
   return m.scrollTop>0&&Math.abs(m.getBoundingClientRect().top-h.getBoundingClientRect().top)<2
 })
 assert.ok(sticky)
 await close();await p.setViewportSize({width:360,height:800})
 assert.match(await p.innerText('.counterparty-row'),/تسویه/)
 await nav('inventory');await act('add-product')
 await fill('name','شانه');await fill('baseUnit','بسته')
 assert.ok(await p.isChecked('[name=itemKind][value=goods]'))
 assert.equal(await p.isVisible('#pricing-panel'),false)
 assert.equal(await p.isVisible('#units-panel'),false)
 assert.match(await p.innerText('#units-toggle'),/شانه/)
 await p.check('[name=itemKind][value=service]')
 assert.equal(await p.isVisible('#units-toggle'),false)
 assert.equal(await p.isVisible('[name=initialQty]'),false)
 await p.check('[name=itemKind][value=goods]')
 assert.ok(await p.isVisible('[name=initialQty]'))
 await p.check('[name=withPrice]');await p.selectOption('[name=salePriceMode]','margin')
 for(const id of ['base-sale-preview','base-cost-preview','priceLarge','costPriceLarge']){
   const label=await p.locator('#'+id).evaluate(e=>e.closest('.field').querySelector('label').textContent)
   assert.ok(label.includes('بسته [شانه]'),label)
 }
 await close();await nav('invoices')
 await click('#invoice-start');await act('calendar-close');await click('#invoice-end');await act('calendar-close')
 await act('go-purchases');assert.ok(await p.isVisible('[data-action=add-purchase]'))
 await act('add-purchase')
 assert.doesNotMatch(await p.textContent('#invoice-customer'),/انتخاب طرف حساب/)
 await p.selectOption('#invoice-customer','__create__')
 await fill('name','مریم');await submit()
 assert.equal(await p.innerText('#invoice-customer option:checked'),'مریم')
 for(const width of [320,360,600,720]){
   await p.setViewportSize({width,height:740})
   for(const selector of ['.modal','.invoice-line']){
     assert.ok(await p.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector+' '+width)
   }
 }
 await close()
 for(const width of [320,360,600,720]){
   await p.setViewportSize({width,height:740})
   assert.equal(await p.locator('.date-range-fields .date-picker-btn').count(),0)
   assert.ok(await p.locator('.date-range-fields').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&Math.abs(el.lastElementChild.getBoundingClientRect().bottom-el.firstElementChild.getBoundingClientRect().bottom)<2),'range '+width)
 }
 await p.setViewportSize({width:360,height:800})
 await act('go-invoices');assert.ok(await p.isVisible('[data-action=add-invoice]'))
 await nav('more');assert.equal(await p.locator('[data-action=go-purchases]').count(),0)
 assert.doesNotMatch(await text(),/مجوز و همگام/)
 await act('go-settings');assert.match(await text(),/مجوز و همگام/)
 await act('enable-phrase-edit');await act('pause-phrases')
 await nav('inventory')
 assert.match(await text(),/شروع مجدد ویرایش/)
 await act('pause-phrases');await act('disable-phrase-edit')
 await nav('reports');await click('#report-end');await act('calendar-close')
 await p.press('#report-start','Enter');await act('calendar-close');await act('apply-report')
 await nav('inventory');await p.selectOption('#inventory-period','custom')
 await click('#inventory-start');await act('calendar-close');await act('apply-inventory-range')
 assert.match(await text(),/ثبت ورود یا خروج کالا در انبار/)
 await nav('dashboard');await act('home-tab-transactions')
 await p.selectOption('#transaction-period','custom');await click('#transaction-end')
 await act('calendar-close');await act('apply-transaction-range')
 assert.deepEqual(errors,[])
 console.log('PASS contextual labels, nested payment draft, opening toggle, dates, invoices, fixed title and navigation')
} catch(err){console.error((await text()).slice(-400));throw err}finally{await browser.close()}
