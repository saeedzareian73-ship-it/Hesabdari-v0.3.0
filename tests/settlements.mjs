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
 await p.selectOption('#account-range','custom');assert.match(await text(),/تاریخ شروع/)
 await p.selectOption('#account-range','all')
 await click('#quick-add');await click('.quick-grid [data-action=add-customer]')
 await fill('name','جواد');await p.check('[name=hasOpening]');await fill('openingBalance','۱۲۳۴۵۶۷')
 assert.equal(await p.inputValue('#openingBalance'),'۱٬۲۳۴٬۵۶۷')
 await p.uncheck('[name=hasOpening]');await submit()
 const snapshot=async()=>{
   await more('backup')
   const download=p.waitForEvent('download')
   await act('backup')
   return JSON.parse(createRequire(import.meta.url)('node:fs').readFileSync(await (await download).path(),'utf8'))
 }
 const workspace=file=>file.data.workspaces[0]
 const restore=async file=>{
   await more('backup')
   await p.setInputFiles('#restore-file',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))})
   await p.waitForSelector('.period-card')
 }
 const before=await snapshot()
 for(const side of ['receivables','payables']){
   await more(side);assert.match(await text(),/صرفاً برای یادآوری/)
   await act('add-due');await select('#due-form [name=customerId]',2)
   await fill('amount',side==='receivables'?'90000':'70000');await fill('settleTime','23:59');await submit()
   assert.doesNotMatch(await text(),/ثبت پرداخت|ثبت دریافت|پنهان کردن/)
   await act('edit-reminder');await fill('amount','88000');await submit()
   assert.match(await text(),/۸۸٬۰۰۰/)
 }
 const after=await snapshot()
 const {reminders,...ledger}=workspace(after)
 assert.equal(reminders.length,2)
 const first=workspace(before)
 assert.deepEqual(ledger,Object.fromEntries(Object.entries(first).filter(([k])=>k!=='reminders')))
 await restore(after)
 await click('.counterparty-row')
 assert.equal(await p.locator('.ledger-table tbody tr').count(),1)
 await more('receivables')
 p.removeAllListeners('dialog')
 p.once('dialog',d=>d.dismiss())
 await act('delete-reminder');assert.equal(await p.locator('.due-row').count(),1)
 p.on('dialog',d=>d.accept())
 await act('delete-reminder');await p.waitForSelector('.due-row',{state:'detached'})
 // Simulate a pre-1.8 backup with a settled manual claim and an independent payment by check.
 const old=structuredClone(before),w=workspace(old)
 delete old.checksum;delete w.reminders
 const base={date:'2026-12-20',customerId:w.customers[0].id,amount:15000}
 w.adjustments=[{...base,id:'old-due',kind:'due',type:'debit',reason:'طلب قدیمی',settleDate:'2026-12-20',settleTime:'12:00'},
 {...base,id:'old-payable',kind:'due',type:'credit',reason:'بدهی قدیمی',settleDate:'2026-12-22',settleTime:'10:00'},
 {...base,id:'paid',kind:'payout',type:'debit',amount:5000,method:'نقدی',reason:'پرداخت',settlementId:'old-payable'}]
 w.payments=[{...base,id:'received',method:'چک',dueDate:'2026-12-21',dueTime:'23:59',settlementId:'old-due'}]
 await restore(old)
 await p.reload();await p.waitForSelector('.period-card')
 await click('.counterparty-row')
 assert.match(await text(),/۱۰٬۰۰۰ تومان بدهی من به جواد/)
 assert.equal(await p.locator('.ledger-table tbody tr').count(),3)
 const moved=workspace(await snapshot())
 assert.equal(moved.reminders.length,2)
 assert.equal(moved.reminders.find(r=>r.id==='old-due').muted,true)
 assert.deepEqual(moved.payments,w.payments)
 assert.deepEqual(moved.adjustments,[w.adjustments[2]])
 await more('receivables')
 await click('.due-row:has-text("طلب قدیمی") [data-action=delete-reminder]')
 await p.waitForSelector('.due-row:has-text("طلب قدیمی")',{state:'detached'})
 await act('delete-reminder');await p.waitForSelector('.due-row',{state:'detached'})
 await more('payables');await act('delete-reminder');await p.waitForSelector('.due-row',{state:'detached'})
 const final=workspace(await snapshot())
 assert.equal(final.reminders.length,0)
 assert.deepEqual(final.payments,[{...w.payments[0],reminderRemoved:true}])
 assert.deepEqual(final.adjustments,moved.adjustments)
 await more('settings');await act('reset-accounting');await p.check('[name=reset-scope][value=all]')
 await act('reset-confirm');await p.waitForSelector('.modal',{state:'detached'})
 await p.waitForSelector('#ws-name')
 await nav('dashboard');assert.equal(await p.locator('.counterparty-row').count(),0)
 assert.deepEqual(errors,[])
 console.log('PASS first launch, reminder isolation, backup migration, deletion and reset')
} catch(err){console.error((await text()).slice(-450));throw err}finally{await browser.close()}
