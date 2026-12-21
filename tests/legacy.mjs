import {legacyEntry} from '../src/legacy.ts'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core')
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true})
const old='https://old.test/', pages='https://pages.test'
try{
 const p=await browser.newPage()
 p.setDefaultTimeout(6000)
 let uid=null
 await p.route('**/*',async route=>{
   const url=route.request().url()
   if(url===old+'seed')return route.fulfill({contentType:'text/html',body:'seed'})
   if(url.startsWith(pages))return route.fulfill({body:'GitHub'})
   if(url.endsWith('/api/legacy-owner'))return route.fulfill({status:uid?200:403,json:{uid}})
   const response=legacyEntry(new Request(url),pages)
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()})
 })
 await p.goto(old)
 await p.waitForURL(pages+'/Hesabdari-v0.3.0/')
 await p.goto(old+'seed')
 await p.evaluate(async()=>{
   for(const name of ['one','two'])await new Promise((resolve,reject)=>{
     const open=indexedDB.open('daftar-hesab-db-'+name,1)
     open.onupgradeneeded=()=>open.result.createObjectStore('app').put({value:{workspaces:[{name}]}},'main')
     open.onsuccess=()=>{open.result.close();resolve()}
     open.onerror=reject
   })
 })
 await p.goto(old)
 await p.waitForSelector('#status:not(:empty)')
 assert.equal(await p.isVisible('#save'),false)
 uid='one'
 await p.reload()
 await p.waitForSelector('#save')
 uid='two'
 await p.click('#save')
 await p.waitForSelector('#status:not(:empty)')
 await p.reload()
 const [download]=await Promise.all([p.waitForEvent('download'),p.click('#save')])
 const backup=JSON.parse(readFileSync(await download.path(),'utf8'))
 assert.equal(backup.ownerUid,'two')
 assert.deepEqual(backup.data.workspaces,[{name:'two'}])
 assert.equal((await p.evaluate(()=>indexedDB.databases())).length,2)
 console.log('PASS redirect, no-session, session change, separate backups, retained databases')
}finally{await browser.close()}
