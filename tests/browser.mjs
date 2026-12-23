import {fixture} from './fixture.mjs'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
const page=await browser.newPage({viewport:{width:375,height:815},serviceWorkers:'block'})
page.setDefaultTimeout(4500)
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('dialog',d=>d.accept())
const w={id:'workspace',name:'تست',currency:'تومان',customers:['علی رضایی','علی احمدی','رضا'].map((name,i)=>({id:'c'+i,name,openingDate:'2020-01-01',openingBalance:0,openingType:'debit'})),payments:[],invoices:[],adjustments:[],expenses:[],products:[],stockMovements:[],categories:[],nextInvoiceNumber:1,allowNegativeStock:false,invoiceProfile:{}}
const {call,read,sql}=fixture({workspaces:[w],activeWorkspaceId:w.id,_meta:{printSetupTipShown:true}})
let lost=false,user='u'
await page.route('**/*',async r=>{
 const req=r.request(),path=new URL(req.url()).pathname.slice(1)||'index.html'
 if(!path.startsWith('api/')){
  if(!['index.html','public/styles.css','public/app.js','public/cloudflare-config.js','public/cloudflare-cloud.js','public/assistant.js','public/persian.js'].includes(path))return r.abort()
  return r.fulfill({body:readFileSync(new URL('../'+path,import.meta.url)),contentType:path.endsWith('js')?'application/javascript':path.endsWith('css')?'text/css':'text/html'})
 }
 const entitlement={approved:true,enabled:true}
 if(path==='api/session')return r.fulfill({json:{user:{uid:user,isAnonymous:false},entitlement}})
 if(path==='api/entitlement')return r.fulfill({json:entitlement})
 if(path==='api/snapshot'&&req.method()==='GET')return r.fulfill({json:await read(sql,'u')})
 if(path==='api/assistant'){
   const b=req.postDataJSON(),x=await call(b,{uid:user})
   if(lost&&b.mode==='commit'){lost=false;return r.abort()}
   return r.fulfill({json:x,status:x.status})
 }
 return r.abort()
})
const click=s=>page.click(s),ai=k=>click('[data-ai="'+k+'"]'),send=async text=>{await page.fill('#message',text);await ai('send');await page.waitForTimeout(140)}
const open=async()=>{await page.waitForSelector('.account-status-card,#ws-name');await page.waitForTimeout(330);await click('[data-page=more]');await click('[data-action=go-settings]');await click('#main [data-action=assistant]');await page.waitForSelector('.ai-panel')}
const last=()=>page.locator('.ai-thread article').last().innerText()
try{
 await page.goto('http://localhost/');await open()
 await ai('settings');await page.check('#enabled');await ai('save')
 await send('چقدر از علی طلب دارم؟');assert.match(await last(),/کدام/)
 await send('از این به بعد هر وقت گفتم علی، منظورم علی رضاییه');await ai('remember')
 await send('پنج تومن از علی گرفتم');assert.match(await last(),/مبلغ کوتاه/)
 await send('نه، از این به بعد وقتی میگم پنج تومن منظورم پنج میلیون تومانه');await ai('remember')
 await send('پنج تومن از علی گرفتم');lost=true;await ai('confirm');await ai('check')
 await page.waitForSelector('.ai-thread article:has-text("ثبت تأیید شد")')
 assert.equal((await read(sql,'u')).data.workspaces[0].payments.length,1)
 await send('حساب علی رو نشون بده');assert.match(await last(),/۵٬۰۰۰٬۰۰۰/)
 await send('آخرین تراکنشش چقدر بوده؟');assert.match(await last(),/دریافت/)
 await send('همون رو اصلاح کن به دو میلیون');await ai('confirm');await page.waitForTimeout(200)
 assert.equal((await read(sql,'u')).data.workspaces[0].payments[0].amount,2000000)
 await send('دیروز دو میلیون به رضا دادم');await ai('confirm');await page.waitForTimeout(200)
 await send('هزینه بنزین رو همیشه توی دسته هزینه خودرو ثبت کن');await ai('remember')
 await send('هزینه بنزین ۳۰۰۰۰ تومان');await ai('confirm');await page.waitForTimeout(200)
 assert.equal((await read(sql,'u')).data.workspaces[0].expenses[0].category,'هزینه خودرو')
 await send('اگه مشتری به اسم سارا احمدی نداریم، اول ایجادش کن، بعد پنج میلیون بابت فروش کالا براش بدهی ثبت کن و در آخر مانده حسابش رو بهم بگو')
 await ai('confirm');await page.waitForTimeout(200);assert.match(await last(),/۵٬۰۰۰٬۰۰۰/)
 await send('۱۴۰۴/۰۱/۰۱ هزینه دفتر ۱۲۳۰۰ تومان');await ai('confirm');await page.waitForTimeout(210)
 assert.equal((await read(sql,'u')).data.workspaces[0].expenses.at(-1).date,'2025-03-21')
 await send('همه خرجای این ماه رو نشون بده');assert.doesNotMatch(await last(),/۱۲٬۳۰۰/)
 await send('هزینه تاکسی ۲۵۰۰۰ تومان سپس هزینه پارکینگ ۴۰۰۰۰ تومان');await ai('confirm');await page.waitForTimeout(200)
 assert.equal((await read(sql,'u')).data.workspaces[0].expenses.length,4)
 await send('حساب بانک ملت با موجودی ۴۰۰۰۰۰۰ تومان بساز');await ai('confirm');await page.waitForTimeout(220)
 await send('حساب بانک ملی بساز');await ai('confirm');await page.waitForTimeout(220)
 await send('سه میلیون از حساب بانک ملت بزن به حساب بانک ملی');await ai('confirm');await page.waitForTimeout(210)
 assert.equal((await read(sql,'u')).data.workspaces[0].transfers[0].amount,3000000)
 await send('هزینه کتاب ۲۵۰۰۰ تومان');await ai('cancel');await page.waitForTimeout(100)
 assert.equal((await read(sql,'u')).data.workspaces[0].expenses.length,4)
 await page.context().setOffline(true);await send('از رضا ۱۰۰۰ تومان گرفتم')
 assert.match(await last(),/همگام|اتصال/);await send('حساب رضا رو نشون بده');assert.match(await last(),/۲٬۰۰۰٬۰۰۰/)
 await page.context().setOffline(false)
 await page.reload();await open();await ai('memory');assert.equal(await page.locator('#rules article').count(),3)
 await page.locator('#rules [data-ai^="edit:"]').first().click();await page.fill('#value','علی احمدی');await ai('rule')
 await page.waitForTimeout(100);assert.match(await page.innerText('#rules'),/علی احمدی/)
 user='other';await page.reload();await open();await ai('memory');assert.equal(await page.locator('#rules article').count(),0)
 await click('.close-btn')
 await click('[data-page=dashboard]');await page.selectOption('#account-range','week')
 await click('.account-status-value');await page.waitForSelector('.detail-body');await click('.close-btn')
 await click('[data-page=reports]')
 for(let i=0;i<4;i++){await page.locator('.stats-grid .stat').nth(i).click();await page.waitForSelector('.detail-body');await click('.close-btn')}
 await click('[data-page=inventory]');await click('[data-action=add-product]')
 await page.fill('#product-form [name=name]','چای');await page.check('[name=withPrice]');await page.fill('#priceLarge','100');await page.check('[name=withUnits]')
 await page.fill('[data-unit-name]','جعبه');await page.fill('[data-unit-factor]','6');await page.selectOption('[name=initialUnit]','جعبه')
 await page.fill('[name=initialQty]','۳');await click('#product-form button[type=submit]')
 await page.waitForSelector('#product-form',{state:'detached'})
 await page.locator('.list-row [data-action=add-stock]').first().click()
 assert.equal(await page.locator('#stock-form [name=stockCostPrice],#stock-form [name=stockSalePrice]').count(),0)
 await page.selectOption('#stock-form [name=type]','out')
 await page.fill('#stock-form [name=qty]','19');await click('#stock-form button[type=submit]')
 assert.match(await page.innerText('.stock-error'),/۱۸/);assert.match(await page.innerText('.stock-error'),/کسری/)
 assert.deepEqual(errors,[]);console.log('PASS first-party UI → Worker assistant → SQLite → IndexedDB, replay recovery, Persian commands, correction, user isolation')
} catch(e){console.error((await page.innerText('body')).slice(-450));throw e}finally{await browser.close()}
