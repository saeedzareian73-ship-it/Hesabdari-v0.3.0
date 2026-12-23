import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
const url='https://saeedzareian73-ship-it.github.io/Hesabdari-v0.3.0/'
const api='https://daftar-hesab.daftarhesab.workers.dev/api/'
const user={uid:'synthetic',email:'synthetic@example.test',isAnonymous:false}
const entitlement={enabled:true,approved:true}
const headers={'Access-Control-Allow-Origin':new URL(url).origin,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS','Access-Control-Expose-Headers':'X-DH-Session'}
const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:375,height:720}})
const p=await ctx.newPage(),errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
p.setDefaultTimeout(7500)
const act=k=>p.click('[data-action="'+k+'"]:visible'),more=()=>p.click('[data-page=more]')
const ready=()=>p.waitForSelector('#app:not([inert]) .period-card')
let remote={updatedAt:100,data:{activeWorkspaceId:'stored',workspaces:[{id:'stored',name:'نسخه ابری',customers:[{id:'a',name:'ابری',openingBalance:23000}]}],_meta:{printSetupTipShown:true}}},puts=0,fail=false
try{
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=req.url()
  if(u.startsWith(url)){
    const path=u.slice(url.length).split('?')[0]||'index.html'
    if(!/^(index.html|public\/[a-z.\d-]+)$/.test(path))return r.abort()
    return r.fulfill({path:fileURLToPath(new URL('../'+path,import.meta.url))})
  }
  if(!u.startsWith(api))return r.abort()
  const path=u.slice(api.length)
  if(req.method()==='OPTIONS')return r.fulfill({headers,status:204})
  if(path==='pages-login')return r.fulfill({contentType:'text/html',body:'<script>setTimeout(()=>{window.opener.postMessage({kind:"dh-google",credential:"fake"},"'+new URL(url).origin+'");window.close()},180)</script>'})
  if(path==='auth/google'||path==='session')return r.fulfill({headers:{...headers,'X-DH-Session':'fake-session'},json:{user,entitlement}})
  if(path==='auth/logout')return r.fulfill({headers,json:{}})
  if(path==='entitlement')return r.fulfill({headers,json:entitlement})
  if(path==='snapshot'&&req.method()==='GET')return r.fulfill({headers,json:remote})
  if(path==='snapshot'&&req.method()==='PUT'){
    if(fail)return r.fulfill({headers,status:409,json:{code:'stale-snapshot'}})
    const v=req.postDataJSON()
    assert.equal(v.data._meta.lastSyncedCloudUpdatedAt,remote.updatedAt)
    remote=v;puts++
    return r.fulfill({headers,json:{saved:true,updatedAt:remote.updatedAt}})
  }
  return r.abort()
 })
 await p.goto(url);await p.waitForSelector('#ws-name');await p.click('[data-page=dashboard]');await ready();await p.waitForTimeout(500)
 await p.click('#quick-add');await p.click('.quick-grid [data-action=add-customer]')
 await p.fill('#name','محلی')
 assert.equal(await p.isVisible('#opening-fields'),false)
 await p.check('[name=hasOpening]');await p.fill('#openingBalance','70000')
 assert.match(await p.textContent('[name=openingType]'),/من به محلی بدهکارم/)
 await p.click('#customer-form button[type=submit]');await p.waitForSelector('.counterparty-row')
 await more();await act('go-settings');await act('gate-login-google')
 const opts=p.locator('dialog.decision button')
 await opts.first().waitFor()
 assert.equal(await opts.count(),2)
 await opts.last().click();await ready()
 await p.waitForSelector('.toast:has-text("شما با موفقیت به حساب کاربری گوگل خود متصل شدید.")')
 assert.equal(puts,0)
 await p.click('[data-page=dashboard]');assert.equal(await p.innerText('.counterparty-main b'),'ابری')
 await more();await act('go-settings');await act('review-guest');await opts.first().waitFor()
 fail=true;await opts.first().click();await p.waitForSelector('#app:not([inert]) [data-action=review-guest]')
 assert.equal(puts,0);assert.equal(remote.data.workspaces[0].name,'نسخه ابری')
 fail=false;await act('review-guest');await opts.first().click()
 await p.waitForSelector('#app:not([inert]) [data-action=review-guest]')
 assert.equal(puts,1);assert.equal(remote.data.workspaces.length,1);assert.equal(remote.data.workspaces[0].customers[0].name,'محلی')
 await p.reload();await ready();await p.waitForTimeout(550)
 assert.equal(await p.innerText('.counterparty-main b'),'محلی')
 assert.equal(await opts.count(),0)
 await p.evaluate(()=>sessionStorage.clear());await p.reload();await ready()
 await p.click('.counterparty-row');await act('edit-customer');await p.fill('#name','تازه');await p.click('#customer-form button[type=submit]')
 await p.waitForSelector('h1:has-text("تازه")');await more();await act('go-settings');await act('gate-login-google')
 await opts.first().click();await ready()
 assert.equal(remote.data.workspaces.length,1);assert.equal(remote.data.workspaces[0].customers[0].name,'تازه')
 await p.reload();await ready();await p.waitForTimeout(500)
 assert.equal(await p.innerText('.counterparty-main b'),'تازه')
 // Exercise browser backup and logout using only synthetic account data.
 assert.equal(await p.isDisabled('.nav-assistant'),true)
 await more();await act('go-settings')
 const profile=p.locator('[data-action=save-invoice-profile]')
 assert.equal(await profile.isVisible(),false)
 await p.fill('#invoice-store-name','نمونه');await profile.click()
 await p.waitForSelector('[data-action=save-invoice-profile]:disabled')
 await p.fill('#invoice-store-name','جدید');assert.equal(await profile.isEnabled(),true)
 await more();await act('go-backup')
 await p.evaluate(()=>{
   Object.defineProperty(navigator,'canShare',{value:()=>true})
   Object.defineProperty(navigator,'share',{value:async({files})=>window.shared=await files[0].text()})
 })
 await act('share-backup');await p.waitForFunction(()=>window.shared)
 const file=JSON.parse(await p.evaluate(()=>window.shared))
 assert.equal(file.data.workspaces[0].customers[0].name,'تازه')
 const restore=payload=>p.setInputFiles('#restore-file',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))})
 const invalid=structuredClone(file);delete invalid.data.workspaces[0].customers
 await restore(invalid);await p.waitForSelector('text=فایل پشتیبان ناقص یا نامعتبر است.')
 // Previous version 3 exports lack the optional corruption checksum.
 delete file.checksum
 let prompts=0,approve=false
 p.on('dialog',async d=>{prompts++;if(approve)await d.accept();else await d.dismiss()})
 file.data.workspaces[0].customers[0].name='بازیابی'
 await restore(file);await p.waitForTimeout(300);assert.equal(prompts,1)
 await act('cloud-signout');assert.equal(prompts,2)
 await more();await p.click('[data-page=dashboard]');assert.equal(await p.innerText('.counterparty-main b'),'تازه')
 await more();await act('go-backup');approve=true
 await restore(file);await ready();assert.equal(await p.innerText('.counterparty-main b'),'بازیابی')
 await p.waitForFunction(()=>document.querySelector('.counterparty-main b')?.textContent==='بازیابی')
 await p.waitForTimeout(2400)
 assert.equal(remote.data.workspaces[0].customers[0].name,'بازیابی')
 const leave=async()=>{
   await more()
   const download=p.waitForEvent('download')
   await act('cloud-signout')
   assert.match((await download).suggestedFilename(),/backup.*json/)
 }
 await leave();await p.waitForFunction(()=>window.DHCloud.restrictedGuest())
 await p.reload();await ready()
 assert.equal(await p.locator('.counterparty-row').count(),0)
 await more();await act('go-backup')
 assert.equal(await p.locator('[data-action=restore]').count(),0)
 await restore(file);assert.equal(prompts,4)
 entitlement.trialStartedAt=Date.now()-22*86400000
 await act('gate-login-google');await ready();await p.waitForSelector('.counterparty-main b')
 assert.equal(await p.innerText('.counterparty-main b'),'بازیابی')
 await leave();await p.waitForSelector('[data-action=gate-guest]:visible')
 await act('gate-guest');await p.waitForSelector('#ws-name');await more();await act('go-backup')
 assert.equal(await p.locator('[data-action=restore]').count(),0)
 console.log('PASS profile, share, invalid file, cancel, restore, cloud sync, logout backup, guest isolation, reconnect and expiry')
 assert.deepEqual(errors,[])
 console.log('PASS guest, cloud, stale PUT, retry, cached account, guest replaces cloud without merging, reload')
} catch(err){console.error((await p.innerText('body')).slice(-480));throw err}finally{await browser.close()}
