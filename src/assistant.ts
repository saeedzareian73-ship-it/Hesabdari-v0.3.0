// The model can only classify masked tokens. No model output is executable.
type Row = Record<string,any>
type Actor = {uid:string; isAnonymous:boolean; approved:boolean; isAdmin:boolean}
type Bindings = {DB:D1Database; GEMINI_API_KEY?:string; GEMINI_FREE_ONLY?:string; GEMINI_REGIONS?:string}
type Read = (db:D1Database,uid:string)=>Promise<any>
const models=['gemini-3.5-flash-lite','gemini-3.1-flash-lite']
const mutations=['customer','receive','pay','owe','debt','expense','amend','remove','product','in','out','sell','rename','category','workspace','account','transfer']
const intents=[...mutations,'balance','history','report','compare','lookup','calculate','clarify']
const vocabulary='از به برای در بابت حساب بدهی طلب بدهکار بستانکار دریافت پرداخت گرفتم دادم واریز کرد شد زدم فروش خریدم هزینه خرج درآمد مخارج خرجای مشتری شخص طرف ایجاد بساز اضافه جدید ثبت اصلاح تغییر ویرایش حذف پاک موجودی انبار ورود خروج کالا بفروش آخرین تراکنش مانده چقدر گزارش ماه روز قبل هفته امروز دیروز قبلی مقایسه بیشتر کمتر بده بگو نشون کن همون چک انتقال بین بانک نقدی دسته نام جستجو میلیون هزار ریال تومان تومن و اگه نیست اول بعد سپس محاسبه قیمت'.split(' ')
const allowedTokens=new Set(vocabulary)
function fail(message:string):never {throw new Error(message)}
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}})
function str(v:unknown,max=100):string{
 if(typeof v!=='string'||!v.trim()||v.length>max||/[<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(v))fail('متن یا شناسه نامعتبر است.')
 return v.trim()
}
const positive=(n:any)=>{if(!Number.isSafeInteger(n)||n<=0)fail('مبلغ باید عدد صحیح مثبت و معتبر باشد.');return n}
function named(rows:Row[],name:string){const found=rows.filter(x=>x.name===name);if(found.length!==1)fail('شخص یا کالا مشخص نیست. نام کامل و یکتا را وارد کنید.');return found[0]}
function validDate(v:string){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail('تاریخ معتبر نیست.');return v}
function stock(w:Row,p:Row){
 return w.stockMovements.filter((m:Row)=>m.productId===p.id).reduce((s:number,m:Row)=>s+(m.type==='in'?1:-1)*Number(m.baseQty),0)
 - w.invoices.filter((i:Row)=>i.stockApplied).flatMap((i:Row)=>i.items.map((item:Row)=>({...item,sign:i.kind==='purchase'?-1:1}))).filter((x:Row)=>x.productId===p.id&&!x.service).reduce((s:number,x:Row)=>s+x.sign*Number(x.baseQty??x.qty*(x.unitFactor||1)),0)
}
// Only a private working copy is mutated. All steps must validate before the D1 batch.
export function simulate(original:Row,workspace:string,ops:Row[],rid:string){
 const data=structuredClone(original),w=data.workspaces.find((x:Row)=>x.id===workspace)
 if(!w||!Array.isArray(ops)||!ops.length||ops.length>8)fail('فضای کاری یا تعداد مراحل معتبر نیست.')
 const summaries:string[]=[],used=new Set<string>()
 for(const [index,o] of ops.entries()){
   if(!o||!mutations.includes(o.kind)||o.currency!==w.currency)fail('نوع عملیات یا واحد پول تغییر کرده است.')
   if(typeof o.name!=='string')fail('نام لازم است.')
   const id='ai-'+rid+'-'+index,date=validDate(o.date),time=str(o.time,5)
   if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))fail('زمان معتبر نیست.')
   const base={id,date,time},kind=o.kind,name=str(o.name),price=(n:number)=>n.toLocaleString('fa-IR')+' '+w.currency
   let summary=kind+' '+name
   if(kind==='customer'){
     if(w.customers.some((c:Row)=>c.name===name))fail('نام طرف حساب تکراری است.')
     w.customers.push({id,name,kind:'person',openingBalance:0,openingDate:date,openingType:'debit',createdAt:date,phone:'',address:'',notes:''})
     summary='طرف حساب جدید '+name
   }else if(kind==='workspace'){
     if(data.workspaces.some((x:Row)=>x.name===name))fail('نام کسب‌وکار تکراری است.')
     data.workspaces.push({id,name,currency:w.currency,createdAt:date,customers:[],products:[],expenses:[],adjustments:[],payments:[],invoices:[],categories:[],stockMovements:[],nextInvoiceNumber:1,allowNegativeStock:false,invoiceProfile:{}})
     summary='ساخت کسب‌وکار مستقل '+name
   }else if(kind==='account'||kind==='transfer'){
     w.books??=[];w.transfers??=[]
     if(kind==='account'){
       if(w.books.some((x:Row)=>x.name===name))fail('حساب تکراری است.')
       const opening=o.amount===0?0:positive(o.amount)
       w.books.push({id,name,opening});summary='حساب داخلی '+name+' با موجودی اولیه '+price(opening)
     }else{
       const from=named(w.books,name),to=named(w.books,str(o.to)),amount=positive(o.amount)
       const available=w.transfers.reduce((n:number,t:Row)=>n+(t.from===from.id?-t.amount:t.to===from.id?t.amount:0),from.opening)
       if(from.id===to.id||available<amount)fail('موجودی ناکافی یا حساب تکراری است.')
       w.transfers.push({...base,from:from.id,to:to.id,amount})
       summary='ثبت انتقال داخلی '+price(amount)+' از '+name+' به '+to.name+'، بدون جابه‌جایی واقعی بانکی'
     }
   }else if(kind==='product'){
     if(w.products.some((p:Row)=>!p.archived&&p.name===name))fail('نام کالا تکراری است.')
     const unit=str(o.unit,30)
     w.products.push({id,name,unit,baseUnit:unit,units:[{name:unit,factor:1}],price:positive(o.amount),costPrice:0,category:'',subcategory:'',notes:'',sku:''})
     summary='تعریف '+name+'، فروش هر '+unit+' '+price(o.amount)
   }else if(['in','out','sell'].includes(kind)){
     const p=named(w.products.filter((x:Row)=>!x.archived),str(o.product)),unit=str(o.unit,30),u=p.units.find((x:Row)=>x.name===unit)
     if(!u||!Number.isFinite(u.factor)||p.archived||p.service&&kind!=='sell'||!(u.factor>0)||!Number.isFinite(o.qty)||o.qty<=0)fail('کالا، تعداد یا واحد معتبر نیست.')
     const qty=o.qty,baseQty=qty*u.factor
     if(!Number.isFinite(baseQty)||!Number.isSafeInteger(Math.round(baseQty*1e6))||baseQty<=0)fail('مقدار معتبر نیست.')
     if(kind!=='in'&&!p.service&&!w.allowNegativeStock&&!(stock(w,p)>=baseQty))fail('موجودی کافی نیست.')
     const item={productId:p.id,qty,unit,unitFactor:u.factor,baseQty}
     summary=(kind==='in'?'ورود ':kind==='out'?'خروج ':'فروش ')+qty+' '+unit+' '+p.name
     if(kind==='sell'){
       const c=named(w.customers,name),rate=positive(p.price*u.factor),total=positive(rate*qty)
       let number:string;do{number='F-'+String(w.nextInvoiceNumber++).padStart(4,'0')}while(w.invoices.some((i:Row)=>i.number===number)&&Number.isSafeInteger(w.nextInvoiceNumber))
       if(!Number.isSafeInteger(w.nextInvoiceNumber))fail('شماره فاکتور معتبر نیست.')
       w.invoices.push({...base,number,customerId:c.id,items:[{...item,name:p.name,price:rate,category:p.category||'',subcategory:p.subcategory||'',costPrice:(p.costPrice||0)*u.factor,service:!!p.service,lineTotal:total}],stockApplied:true,total,subtotal:total,discount:0,notes:'',createdAt:date})
       summary+=' به '+name+' جمع '+price(total)
     }else w.stockMovements.push({...base,...item,type:kind,note:'دستیار',createdAt:date})
   }else if(kind==='amend'||kind==='remove'||kind==='category'){
     const key=str(o.table),target=str(o.id)
     if(!['expenses','payments','adjustments'].includes(key)||used.has(target))fail('تراکنش قابل تغییر نیست.')
     used.add(target)
     const rows=w[key],row=rows.find((x:Row)=>x.id===target)
     if(!row||row.kind==='due'||row.settlementId||row.allocations?.length||row.method==='چک'||(row.customerId?named(w.customers,name).id!==row.customerId:row.title!==name))fail('تراکنش تغییر کرده یا به چک یا فاکتور متصل است. از صفحهٔ تراکنش اقدام کنید.')
     summary=(key==='expenses'?'هزینه ':key==='payments'?'دریافت ':row.kind==='payout'?'پرداخت ':'اصلاح مانده ')+name+' '+row.date+' '+price(row.amount)
     if(kind==='remove'){w[key]=rows.filter((x:Row)=>x.id!==target);summary='حذف '+summary}
     else if(kind==='category'){if(key!=='expenses')fail('فقط هزینه دسته دارد.');row.category=str(o.category);summary+=' در دسته '+row.category}
     else{row.amount=positive(o.amount);summary+=' ← '+price(row.amount)}
   }else if(kind==='expense'){
     const amount=positive(o.amount),category=str(o.category||'عمومی')
     w.expenses.push({...base,title:name,category,amount,method:'نقدی',note:'',dueDate:''})
     summary='هزینه نقدی '+name+'، '+category+'، '+price(amount)
   }else if(kind==='rename'){
     const c=named(w.customers,name),to=str(o.to)
     if(w.customers.some((x:Row)=>x.name===to))fail('نام تکراری است.')
     c.name=to;summary='تغییر نام '+name+' به '+to
   }else{
     const customerId=named(w.customers,name).id,amount=positive(o.amount)
     if(kind==='receive')w.payments.push({...base,customerId,amount,method:'نقدی',allocations:[],allocationOrder:[],note:'',reference:'',dueDate:''})
     else w.adjustments.push({...base,customerId,amount,type:kind==='owe'?'credit':'debit',kind:kind==='pay'?'payout':'adjustment',reason:kind==='pay'?'پرداخت':'اصلاح مانده با دستیار',method:kind==='pay'?'نقدی':'',note:''})
     summary=({receive:'دریافت نقدی از ',pay:'پرداخت نقدی به ',owe:'افزایش بدهی من به ',debt:'افزایش طلب من از '} as Row)[kind]+name+' '+price(amount)
   }
   summaries.push(date+' · '+summary)
 }
 return {data,summaries}
}

export function mask(input:string){
 return input.split(/\s+/).slice(0,80).map(x=>allowedTokens.has(x)||x==='NUM'?x:/^\d+$/.test(x)?'NUM':'X').join(' ')
}
const providers:Record<string,(key:string,model:string,input:string,choices:string[])=>Promise<Row>>={
 async gemini(key,model,input,choices){
   const tools=[{type:'function',name:'select_action',description:'Route a masked Persian accounting command. X is private text, NUM a number. Return clarify if unclear. receive means money from person, pay to person, owe means our debt, debt means customer owes us.',parameters:{type:'object',properties:{action:{type:'string',enum:choices}},required:['action']}}]
   const res=await fetch('https://generativelanguage.googleapis.com/v1beta/interactions',{
     method:'POST',headers:{'x-goog-api-key':key,'content-type':'application/json'},
     body:JSON.stringify({model,input,tools,store:false,generation_config:{tool_choice:{allowed_tools:{mode:'any',tools:['select_action']}}}}),signal:AbortSignal.timeout(15000)})
   if(res.status===429)return {error:'سهمیه یا سرعت مجاز Gemini تکمیل شده است.',status:429}
   if(!res.ok)return {error:'مدل یا کلید در دسترس نیست. تنظیمات و منطقه را بررسی کنید.',status:502}
   const result=await res.json() as Row,calls=result.steps?.filter((x:Row)=>x.type==='function_call'&&x.name==='select_action')
   const action=calls?.length===1?calls[0].arguments?.action:null
   if(!choices.includes(action))return {error:'برداشت مدل قابل اعتبارسنجی نیست.',status:422}
   return {action,tokens:Math.max(0,Math.floor(Number(result.usage?.total_tokens)||0))}
 }
}
export async function assistant(request:Request,env:Bindings,user:Actor,read:Read){
 if(user.isAnonymous||request.method!=='POST'||!request.headers.get('content-type')?.startsWith('application/json'))return respond({message:'ورود به حساب تأییدشده لازم است.'},403)
 const db=env.DB,uid=user.uid,day=new Date().toISOString().slice(0,10)
 try{
   if(Number(request.headers.get('content-length'))>16000)return respond({message:'درخواست طولانی است.'},413)
   const b=await request.json() as Row,workspace=str(b.workspace),mode=b.mode
   const snapshot=await read(db,uid)
   if(!snapshot?.data.workspaces.some((w:Row)=>w.id===workspace))return respond({message:'ابتدا این کسب‌وکار را همگام کنید.'},409)
   const country=(request as Request & {cf?:{country?:string}}).cf?.country||''
   const blocked='IR GB CH AT BE BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE'.split(' ')
   const supported=/^[A-Z]{2}$/.test(country)&&!blocked.includes(country)&&env.GEMINI_REGIONS?.split(',').map(x=>x.trim()).includes(country)
   const ready=!!supported&&!!env.GEMINI_API_KEY&&env.GEMINI_FREE_ONLY==='verified'
   if(mode==='status'){
     const usage=await db.prepare('SELECT calls,tokens FROM assistant_usage WHERE uid=? AND day=?').bind(uid,day).first()
     const history=await db.prepare('SELECT request_id,actions,created FROM assistant_receipts WHERE uid=? AND workspace=? ORDER BY created DESC LIMIT 50').bind(uid,workspace).all()
     return respond({ready,usage,history:history.results})
   }
   if(mode==='route'){
     if(!supported)return respond({message:'سرویس رایگان برای این منطقه تنظیم نشده یا در دسترس نیست. حالت محلی را انتخاب کنید.'},403)
     if(!ready||b.consent!==true||!models.includes(b.model)||b.provider!=='gemini')return respond({message:'اتصال رایگان یا رضایت ارسال فعال نیست.'},403)
     const max=Math.min(20,positive(b.limit)),words=mask(str(b.pattern,800))
     const choices=intents.filter(x=>x==='clarify'||Array.isArray(b.tools)&&b.tools.includes(x))
     if(choices.length<2||choices.length>15)fail('تعداد ابزارها نامعتبر است.')
     const claimed=await db.prepare('INSERT INTO assistant_usage(uid,day,calls) VALUES(?,?,1) ON CONFLICT(uid,day) DO UPDATE SET calls=calls+1 WHERE calls<? RETURNING calls').bind(uid,day,max).first()
     if(!claimed)return respond({message:'سقف روزانه دستیار تکمیل شده است.'},429)
     const result=await providers[b.provider](env.GEMINI_API_KEY!,b.model,words,choices).catch(()=>({error:'اتصال به مدل انجام نشد. هیچ سندی ثبت نشده است.',status:503} as Row))
     if(result.error)return respond({message:result.error},result.status)
     await db.prepare('UPDATE assistant_usage SET tokens=tokens+? WHERE uid=? AND day=?').bind(result.tokens,uid,day).run()
     return respond(result)
   }
   const rid=str(b.id,64)
   if(!/^[a-z0-9-]{20,64}$/i.test(rid))fail('شناسه عملیات معتبر نیست.')
   const done=await db.prepare('SELECT revision,actions FROM assistant_receipts WHERE uid=? AND workspace=? AND request_id=?').bind(uid,workspace,rid).first()
   if(mode==='check'||done)return respond({done:!!done,receipt:done})
   if(mode==='cancel'){
     // Invalidate the approval first. If a simultaneous commit won, report its receipt.
     await db.prepare('DELETE FROM assistant_requests WHERE uid=? AND workspace=? AND request_id=? AND nonce=?').bind(uid,workspace,rid,str(b.nonce)).run()
     const receipt=await db.prepare('SELECT revision,actions FROM assistant_receipts WHERE uid=? AND workspace=? AND request_id=?').bind(uid,workspace,rid).first()
     return respond({done:!!receipt,receipt,cancelled:!receipt})
   }
   if(!['preview','commit'].includes(mode)||b.revision!==snapshot.updatedAt)return respond({message:'نسخه حساب تغییر کرده است. همگام‌سازی و بررسی دوباره لازم است.'},409)
   const {data,summaries}=simulate(snapshot.data,workspace,b.ops,rid)
   if(!user.approved&&!user.isAdmin){
     const count=(k:string)=>data.workspaces.reduce((n:number,w:Row)=>n+w[k].length,0)
     if(data.workspaces.length>5||count('invoices')>10||count('products')>10)return respond({message:'سقف دوره آزمایشی تکمیل است.'},403)
   }
   const body=JSON.stringify(data)
   if(body.length>9000000)fail('اندازه اطلاعات از حد مجاز بیشتر است.')
   const proof=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([b.ops,summaries,body]))))).join('-')
   const now=Date.now()
   if(mode==='preview'){
     const nonce=crypto.randomUUID()
     await db.prepare('DELETE FROM assistant_requests WHERE uid=? AND created<?').bind(uid,now-300000).run()
     await db.prepare('INSERT INTO assistant_requests(uid,workspace,request_id,revision,proof,nonce,created) VALUES(?,?,?,?,?,?,?)').bind(uid,workspace,rid,b.revision,proof,nonce,now).run()
     return respond({nonce,summaries})
   }
   const nonce=str(b.nonce),revision=Math.max(now,snapshot.updatedAt+1)
   if(b.confirm!==true||!Number.isSafeInteger(revision))fail('تأیید صریح لازم است.')
   const chunks=body.match(/.{1,190000}/gsu)||[]
   // A stale revision, replay or mismatched preview fails the first statement and rolls back the entire batch.
   const statements=[
     db.prepare(`INSERT INTO assistant_receipts(uid,workspace,request_id,revision,actions,created,guard)
       VALUES(?,?,?,?,?,?,EXISTS(SELECT 1 FROM assistant_requests a JOIN snapshots s ON s.uid=a.uid AND s.updated_at=a.revision
       WHERE a.uid=? AND a.workspace=? AND a.request_id=? AND a.nonce=? AND a.proof=? AND a.created>=?))`)
       .bind(uid,workspace,rid,revision,JSON.stringify(b.ops.map((o:Row)=>o.kind)),now,uid,workspace,rid,nonce,proof,now-300000),
     db.prepare('UPDATE snapshots SET updated_at=?,part_count=? WHERE uid=?').bind(revision,chunks.length,uid),
     db.prepare('DELETE FROM snapshot_parts WHERE uid=?').bind(uid),
     ...chunks.map((part,index)=>db.prepare('INSERT INTO snapshot_parts(uid,part_index,content) VALUES(?,?,?)').bind(uid,index,part)),
     db.prepare('DELETE FROM assistant_requests WHERE uid=? AND request_id=?').bind(uid,rid)
   ]
   await db.batch(statements)
   return respond({done:true,revision})
 }catch(e){
   const known=e instanceof Error&&/^[آ-ی]/.test(e.message)
   return respond({message:known?(e as Error).message:'عملیات تأیید نشد. وضعیت درخواست را بررسی کنید.'},known?422:409)
 }
}
