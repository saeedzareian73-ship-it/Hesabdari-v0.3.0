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
 await p.goto(url);await p.waitForSelector('.period-card');await p.waitForTimeout(550)
 if(await p.locator('[data-action=dismiss-setup-tip]').count())await act('dismiss-setup-tip')
 await p.selectOption('#account-range','custom');assert.match(await text(),/تاریخ شروع/)
 await p.selectOption('#account-range','all')
 await click('#quick-add');await click('.quick-grid [data-action=add-customer]')
 await fill('name','جواد');await p.check('[name=hasOpening]');await fill('openingBalance','۱۲۳۴۵۶۷')
 assert.equal(await p.inputValue('#openingBalance'),'۱٬۲۳۴٬۵۶۷')
 await p.uncheck('[name=hasOpening]');await submit()
 const confirmChoice=async label=>{
   await p.getByRole('button',{name:label,exact:true}).click()
   if(label==='حذف کامل همراه تسویه‌ها')await p.getByRole('button',{name:'تأیید حذف کامل',exact:true}).waitFor()
 }
 const row=name=>p.locator('.due-row').filter({hasText:name})
 const create=async(side,reason)=>{
   await more(side);await act('add-due')
   await select('#due-form [name=customerId]',2);await fill('amount','50000');await fill('reason',reason)
   await fill('settleTime','23:59');await submit();await row(reason).waitFor()
 }
 const settle=async(reason,amount,check=false)=>{
   await row(reason).locator('[data-action=settle-due]').click()
   await fill('amount',amount)
   if(check){await p.selectOption('[name=method]','چک');await fill('dueTime','23:59')}
   await submit()
 }
 await create('receivables','طلب دستی')
 await settle('طلب دستی','20000');await settle('طلب دستی','30000')
 const remove=reason=>row(reason).locator('[data-action=delete-adjustment]').click()
 await remove('طلب دستی')
 const message=()=>p.innerText('dialog.decision[open] p')
 assert.match(await message(),/۲۰٬۰۰۰.*\n.*۳۰٬۰۰۰/)
 await confirmChoice('فقط پنهان کردن از فهرست')
 await p.waitForSelector('.hidden-dues')
 assert.equal(await row('طلب دستی').count(),0)
 await p.reload();await p.waitForSelector('.period-card')
 await more('receivables');await click('.hidden-dues summary');await act('restore-due')
 await row('طلب دستی').waitFor()
 await remove('طلب دستی');await confirmChoice('حذف کامل همراه تسویه‌ها')
 await confirmChoice('انصراف')
 assert.equal(await row('طلب دستی').count(),1)
 await nav('dashboard');await click('.counterparty-row')
 const ledger=p.locator('.ledger-table tbody tr')
 assert.equal(await ledger.count(),4)
 await ledger.filter({hasText:'طلب دستی'}).locator('[data-action=delete-adjustment]').click()
 await confirmChoice('حذف کامل همراه تسویه‌ها')
 assert.match(await message(),/۲ دریافت/)
 await confirmChoice('تأیید حذف کامل')
 await p.locator('.ledger-table tbody tr:has-text("طلب دستی")').waitFor({state:'detached'})
 assert.equal(await ledger.count(),1)
 await create('payables','بدهی اول')
 await settle('بدهی اول','15000',true)
 await create('payables','بدهی دوم')
 await remove('بدهی اول')
 assert.match(await message(),/۳۵٬۰۰۰/);assert.match(await message(),/چک بانکی/)
 await confirmChoice('حذف کامل همراه تسویه‌ها')
 assert.match(await message(),/۵۰٬۰۰۰.*۱۵٬۰۰۰/)
 await confirmChoice('تأیید حذف کامل')
 await row('بدهی اول').waitFor({state:'detached'})
 await p.reload();await p.waitForSelector('.period-card');await more('payables')
 assert.equal(await p.locator('.due-row').count(),1)
 assert.match(await text(),/بدهی دوم/)
 await nav('dashboard');await click('.counterparty-row')
 assert.equal(await ledger.count(),2)
 assert.match(await text(),/۵۰٬۰۰۰ تومان بدهی من به جواد/)
 assert.deepEqual(errors,[])
 console.log('PASS linked payments, hide and restore, cancellation, ledger removal, partial check and unrelated debt after reload')
} catch(err){console.error((await text()).slice(-620));throw err}finally{await browser.close()}
