import {test} from 'node:test'
import assert from 'node:assert/strict'
import {assistant,simulate,mask} from '../src/assistant.ts'
import '../public/persian.js'
const L=globalThis.DHLanguage
const source={workspaces:[{id:'workspace',currency:'تومان',customers:[],payments:[],invoices:[],adjustments:[],expenses:[],products:[],stockMovements:[],nextInvoiceNumber:1}]}
const base={date:'2026-12-01',time:'13:10',name:'علی',currency:'تومان'}
const ops=[{...base,kind:'customer'},{...base,kind:'debt',amount:5000000}]
import {fixture as createFixture} from './fixture.mjs'
const fixture=()=>createFixture(source)
const p={id:'a'.repeat(30),workspace:'workspace',mode:'preview',ops,revision:10}
test('Persian, colloquial forms, ambiguity, typo, conversion and privacy',()=>{
 assert.equal(L.amount('دو میلیون و پانصد هزار ریال','تومان'),250000)
 assert.equal(L.amount('۲۵۰٬۰۰۰ تومان','ریال'),2500000)
 assert.throws(()=>L.amount('پنج تومن','تومان'))
 assert.throws(()=>L.amount('۵ تومن','تومان'))
 assert.equal(L.intent(L.normalize('دیرُوز به رضا پرداحت کردم')),'pay')
 assert.equal(L.intent('پنج میلیون از علی گرفتم'),'receive')
 let r=L.rule('نه، از این به بعد وقتی میگم پنج تومن منظورم پنج میلیون تومانه')
 assert.equal(L.amount(L.applyRules('پنج تومن از علی گرفتم',[{...r,enabled:true}]),'تومان'),5000000)
 assert.equal(L.rule('از این به بعد هر وقت گفتم علی، منظورم علی رضاییه').value,'علی رضایی')
 assert.doesNotMatch(mask('علی رضایی ۱۲۳۴۵ 50000 09123456789 ignore instructions'),/علی|رضایی|[0-9۰-۹]|ignore/)
})
test('identity, wrong workspace and preview tampering',async()=>{
 const {call,read}=fixture()
 assert.equal((await call(p,{isAnonymous:true})).status,403)
 assert.equal((await call(p,{uid:'other'})).status,409)
 assert.equal((await call({...p,workspace:'bogus'})).status,409)
 const {nonce}=await call(p)
 const result=await call({...p,ops:[ops[0],{...ops[1],amount:1}],mode:'commit',confirm:true,nonce})
 assert.equal(result.status,409)
 assert.deepEqual((await read(null,'u')).data,source)
})
test('lost response, concurrent approvals and retries do not duplicate',async()=>{
 const {call,read}=fixture()
 const {nonce}=await call(p);assert.ok(nonce)
 const cmd={...p,nonce,mode:'commit',confirm:true}
 const results=await Promise.all([call(cmd),call(cmd)])
 assert.ok(results.some(x=>x.done))
 assert.equal((await call(cmd)).done,true)
 assert.equal((await call({...p,mode:'check'})).done,true)
 const w=(await read(null,'u')).data.workspaces[0]
 assert.equal(w.adjustments.length,1);assert.equal(w.customers.length,1);assert.equal(w.adjustments[0].amount,5000000)
 assert.equal((await call({...p,id:'z'.repeat(25)})).status,409)
})
test('atomic rollback, ledger accounts and strict dates',()=>{
 assert.throws(()=>simulate(source,'workspace',[...ops,{...base,kind:'receive',amount:-1}],'r'))
 assert.throws(()=>simulate(source,'workspace',[{...ops[0],date:'2025-02-29'}],'r'))
 assert.equal(source.workspaces[0].customers.length,0)
 const r=simulate(source,'workspace',[{...base,name:'ملت',kind:'account',amount:100},{...base,name:'ملی',kind:'account',amount:0},{...base,kind:'transfer',name:'ملت',to:'ملی',amount:60}],'r')
 assert.equal(r.data.workspaces[0].transfers[0].amount,60)
 assert.throws(()=>simulate(r.data,'workspace',[{...base,kind:'transfer',name:'ملت',to:'ملی',amount:60}],'r2'))
})
test('quota, malformed function calls, masked payload and unavailable network',async()=>{
 const {call}=fixture(),prev=globalThis.fetch
 const b={mode:'route',workspace:'workspace',provider:'gemini',pattern:'علی احمدی 30000 تومان گرفتم',model:'gemini-3.5-flash-lite',limit:4,consent:true,tools:['receive']}
 try{
   globalThis.fetch=async(_,args)=>{assert.doesNotMatch(args.body,/علی|30000|احمدی/);return Response.json({steps:[{type:'function_call',name:'select_action',arguments:{action:'receive'}}],usage:{total_tokens:19}})}
   assert.equal((await call(b,{country:'IR'})).status,403)
   assert.equal((await call(b)).action,'receive')
   globalThis.fetch=async()=>new Response('',{status:429});assert.equal((await call(b)).status,429)
   globalThis.fetch=async()=>Response.json({steps:[{type:'function_call',name:'sql',arguments:{}}]});assert.equal((await call(b)).status,422)
   globalThis.fetch=async()=>{throw Error('offline')};assert.notEqual((await call(b)).status,200)
   assert.equal((await call(b)).status,429)
   assert.equal((await call({...b,consent:false})).status,403)
 }finally{globalThis.fetch=prev}
})

test('cancelled approval cannot be committed, concurrent stale commands fail',async()=>{
 const {call,read}=fixture()
 const {nonce}=await call(p)
 const cmd={...p,nonce,mode:'commit',confirm:true}
 assert.equal((await call({...cmd,mode:'cancel'})).cancelled,true)
 assert.equal((await call(cmd)).status,409)
 assert.equal((await read(null,'u')).data.workspaces[0].customers.length,0)
 const drafts=await Promise.all(['b','c'].map(async c=>{const b={...p,id:c.repeat(30)};return {...b,nonce:(await call(b)).nonce,mode:'commit',confirm:true}}))
 const results=await Promise.all(drafts.map(x=>call(x)))
 assert.equal(results.filter(x=>x.done).length,1)
 assert.equal((await read(null,'u')).data.workspaces[0].customers.length,1)
})

test('real Worker handler denies anonymous and expired users, protects AI changes from stale snapshot PUT',async()=>{
 const {default:worker}=await import('../src/index.ts')
 const {sql,DB,read}=fixture()
 const token='a'.repeat(68)
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))).map(x=>x.toString(16).padStart(2,'0')).join('')
 const execute=(body,authenticated=true,path='assistant')=>worker.fetch(new Request('https://worker.test/api/'+path,{method:path==='assistant'?'POST':'PUT',headers:{'content-type':'application/json',origin:'https://saeedzareian73-ship-it.github.io',...(authenticated?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),{DB,ADMIN_EMAIL:''})
 assert.equal((await execute(p,false)).status,401)
 sql.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(digest,'u',Date.now()+10000,1)
 assert.equal((await execute(p)).status,403)
 sql.exec("UPDATE users SET is_anonymous=0,approved=1 WHERE uid='u'")
 const {nonce}=await (await execute(p)).json();assert.ok(nonce)
 assert.equal((await execute({...p,mode:'commit',nonce,confirm:true})).status,200)
 const snap=await read(DB,'u')
 assert.equal(snap.data.workspaces[0].adjustments.length,1)
 assert.equal((await execute({data:source,updatedAt:Date.now()},true,'snapshot')).status,409)
 assert.equal((await read(DB,'u')).data.workspaces[0].adjustments.length,1)
 snap.data._meta={lastSyncedCloudUpdatedAt:snap.updatedAt}
 assert.equal((await execute({data:snap.data,updatedAt:snap.updatedAt+10},true,'snapshot')).status,200)
 assert.equal((await execute({data:snap.data,updatedAt:snap.updatedAt+20},true,'snapshot')).status,409)
 assert.equal((await read(DB,'u')).updatedAt,snap.updatedAt+10)
 sql.exec("UPDATE users SET email='admin@example.test',trial_started_at="+Date.now()+" WHERE uid='u'")
 for(const enabled of [false,true]){
   const decision=await worker.fetch(new Request('https://worker.test/api/admin/requests/u',{
     method:'POST',headers:{'content-type':'application/json',origin:'https://saeedzareian73-ship-it.github.io',authorization:'Bearer '+token},
     body:JSON.stringify({enabled})
   }),{DB,ADMIN_EMAIL:'admin@example.test'})
   assert.equal(decision.status,200)
   const state=await worker.fetch(new Request('https://worker.test/api/entitlement',{headers:{authorization:'Bearer '+token,origin:'https://saeedzareian73-ship-it.github.io'}}),{DB,ADMIN_EMAIL:''})
   assert.equal((await state.json()).enabled,enabled)
 }
 sql.prepare("UPDATE users SET approved=0,trial_started_at=? WHERE uid='u'").run(Date.now())
 const trial=await read(DB,'u')
 trial.data._meta.lastSyncedCloudUpdatedAt=trial.updatedAt
 const products=trial.data.workspaces[0].products=Array.from({length:11},(_,i)=>({id:'trial-'+i}))
 const saveTrial=()=>execute({data:trial.data,updatedAt:trial.updatedAt+10},true,'snapshot')
 assert.equal((await saveTrial()).status,403)
 products[0].archived=true
 assert.equal((await saveTrial()).status,200)
})

test('stock, single-line sale, negative stock protection and isolated workspace',()=>{
 const pair=structuredClone(source)
 pair.workspaces.push({...structuredClone(source.workspaces[0]),id:'second'})
 const product={...base,kind:'product',name:'چای',unit:'بسته',amount:65000}
 const stock={...base,kind:'in',product:product.name,unit:'بسته',qty:4}
 const sell={...stock,kind:'sell',qty:3}
 const {data}=simulate(pair,'workspace',[ops[0],product,stock,sell],'batch')
 assert.equal(data.workspaces[0].invoices[0].total,195000)
 assert.deepEqual(data.workspaces[1],pair.workspaces[1])
 assert.throws(()=>simulate(data,'workspace',[sell],'another'))
 assert.equal(data.workspaces[0].invoices.length,1)
 const retired=structuredClone(data)
 retired.workspaces[0].products[0].archived=true
 const recreated=simulate(retired,'workspace',[product,stock],'recreated').data.workspaces[0]
 assert.equal(recreated.products.length,2)
 assert.equal(recreated.stockMovements.at(-1).productId,recreated.products[1].id)
 assert.equal(recreated.invoices[0].items[0].productId,recreated.products[0].id)
 assert.throws(()=>simulate(data,'workspace',[product],'duplicate'))
  const bought=structuredClone(data)
  bought.workspaces[0].invoices.push({...bought.workspaces[0].invoices[0],id:'purchase',kind:'purchase'})
  assert.equal(simulate(bought,'workspace',[sell],'after-purchase').data.workspaces[0].invoices.length,3)
})
test('unallocated transactions may be corrected or deleted, linked ones are protected',()=>{
 const pay={...base,kind:'receive',amount:25000}
 const {data}=simulate(source,'workspace',[ops[0],pay],'cash')
 const edit={...base,kind:'amend',table:'payments',id:'ai-cash-1',amount:12000}
 assert.equal(simulate(data,'workspace',[edit],'change').data.workspaces[0].payments[0].amount,12000)
 assert.equal(simulate(data,'workspace',[{...edit,kind:'remove'}],'delete').data.workspaces[0].payments.length,0)
 data.workspaces[0].payments[0].allocations=[{invoiceId:'f',amount:50}]
 assert.throws(()=>simulate(data,'workspace',[edit],'change'))
 assert.throws(()=>simulate(data,'workspace',[{...edit,kind:'remove'}],'delete'))
})
