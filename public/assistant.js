// Session-scoped assistant. Financial writes go only through the authenticated Worker.
(function(root){
const {normalize,numbers,amount,rule,applyRules,intent,pattern}=root.DHLanguage
const kinds={alias:'نام مستعار',amount:'معنی مبلغ',category:'دسته هزینه',unit:'واحد پیش‌فرض',summary:'نمایش آخرین تراکنش',replace:'جایگزینی عبارت',block:'عنوان ممنوع',safety:'تأیید حذف'}
const labels={customer:'طرف حساب',receive:'دریافت',pay:'پرداخت',expense:'هزینه',amend:'ویرایش',remove:'حذف',debt:'طلب',owe:'بدهی',in:'ورود',out:'خروج',sell:'فروش',account:'حساب داخلی',transfer:'انتقال داخلی',workspace:'کسب‌وکار',product:'کالا',rename:'نام',category:'دسته'}
const fail=m=>{throw new Error(m)}
const uuid=()=>crypto.randomUUID()
const fmt=n=>n.toLocaleString('fa-IR')
const modalTitle='دستیار دفتر حساب'
async function open(api,start){
 const {get,save,alive,esc,modal,ws,today,shift,fa,money,numberDate,parts,monthStart,request,download,revision}=api
 let state=await get()||{settings:{enabled:false,cloud:false,model:'gemini-3.5-flash-lite',limit:5,automatic:true,style:'full'},rules:[],chats:[],pending:null}
 if(!alive())return
 let cfg=state.settings,chat=state.chats[0],view=start,ctx={},busy=false,info='',edit='',query='',draft='',proposal=null
 function newChat(){chat={id:uuid(),created:Date.now(),messages:[]};state.chats.unshift(chat);ctx={}}
 if(!chat)newChat()
 function persist(){if(!alive())fail('حساب تغییر کرده است.');return save(state)}
 const active=()=>state.rules.filter(x=>x.enabled)
 function button(action,label,cls='secondary'){return `<button type="button" class="btn ${cls}" data-ai="${esc(action)}">${esc(label)}</button>`}
 const options=(rows,v)=>rows.map(([k,t])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(t)}</option>`).join('')
 const tabs=()=>[['chat','گفت‌وگو'],['new','جدید'],['history','تاریخچه'],['memory','حافظه'],['settings','تنظیمات'],['audit','عملیات']].map(([id,label])=>button(id,label,id===view?'':'outline')).join('')
 const stamp=n=>new Date(n).toLocaleString('fa-IR')
 function settings(){
 return `<label><input id="enabled" type="checkbox" ${cfg.enabled?'checked':''}> فعال‌سازی دستیار برای این کسب‌وکار</label>
 <label>سرویس<select id="provider">${options([['local','فقط پردازش محلی'],['gemini','Google Gemini و پردازش محلی']],cfg.cloud?'gemini':'local')}</select></label>
 <label>مدل<select id="model">${options(['gemini-3.5-flash-lite','gemini-3.1-flash-lite'].map(v=>[v,v]),cfg.model)}</select></label>
 <p class="notice">در پلن رایگان، گوگل ممکن است ورودی و خروجی را برای بهبود محصولات بررسی کند. اطلاعات شخصی یا محرمانه وارد نکنید. فقط الگوی پالایش‌شدهٔ درخواست به گوگل می‌رود. برای پیش‌نمایش و ثبت، اطلاعات لازم به سرور دفتر حساب می‌رود. تاریخچه و حافظه در این مرورگر می‌مانند.</p>
 <label><input type="checkbox" id="consent" ${cfg.cloud?'checked':''}> با ارسال الگوی بدون نام و مبلغ به Gemini رایگان موافقم</label>
 <label>سقف درخواست روزانه (۱ تا ۲۰)<input id="limit" type="number" min="1" max="20" value="${cfg.limit}"></label>
 <label>روش پاسخ<select id="style">${options([['full','با جزئیات'],['short','خلاصه']],cfg.style)}</select></label>
 <label><input type="checkbox" id="automatic" ${cfg.automatic?'checked':''}> نمایش خودکار پاسخ‌های خواندنی</label>
 <p>تغییر اطلاعات و حافظه همیشه تأیید می‌خواهد. تست اتصال یک درخواست مصرف می‌کند.</p>
 ${button('save','ذخیره تنظیمات','')}${button('status','وضعیت و مصرف')}${button('test','تست اتصال')}`
 }
 function memory(){
 const item=state.rules.find(r=>r.id===edit)||{}
 return `<h3>حافظه هوش مصنوعی</h3><div class="form-grid">
 <label>نوع قاعده<select id="type">${options(Object.entries(kinds),item.type)}</select></label>
 <label>عبارت<input id="key" maxlength="100" value="${esc(item.key||'')}"></label>
 <label>معنی یا دستور جایگزین<input id="value" maxlength="140" value="${esc(item.value||'')}"></label>
 ${button('rule',edit?'ذخیره ویرایش':'افزودن قاعده','')}</div>
 <label>آموزش با جمله<input id="training" placeholder="هر وقت گفتم علی منظورم علی رضایی" maxlength="220"></label>
 ${button('train','بررسی آموزش')} ${button('export','دریافت پشتیبان')} ${button('restore','بازیابی')} ${button('clear','پاک‌سازی حافظه','danger')}
 <input id="import" type="file" accept=".json" hidden>
 <label>جست‌وجو در حافظه<input id="search" value="${esc(query)}"></label>
 <div id="rules">${rulesList()}</div>`
 }
 function rulesList(){return state.rules.filter(x=>normalize(x.key+' '+x.value+' '+kinds[x.type]).includes(normalize(query))).map(x=>`<article><b>${esc(kinds[x.type])}</b> • ${esc(x.key)} ← ${esc(x.value)}<small>ایجاد ${stamp(x.created)} · ویرایش ${stamp(x.updated)}</small>${button('edit:'+x.id,'ویرایش')}${button('toggle:'+x.id,x.enabled?'غیرفعال‌سازی':'فعال‌سازی')}${button('delete:'+x.id,'حذف','danger')}</article>`).join('')||'قاعده‌ای یافت نشد.'}
 function speak(text,user=false){chat.messages.push({text,user,time:Date.now()})}
 function content(){
   if(view==='settings')return settings()
   if(view==='memory')return memory()
   if(view==='history')return state.chats.map(c=>button('chat:'+c.id,stamp(c.created)+' · '+(c.messages[0]?.text.slice(0,40)||'خالی'))).join('')+button('forget','پاک‌سازی گفت‌وگوها','danger')
   if(view==='audit')return button('status','دریافت سوابق سرور')+button('books','حساب‌های داخلی')+'<p>برای اصلاح یا حذف، در گفت‌وگو ابتدا آخرین تراکنش شخص را بخواهید، سپس بنویسید «همون رو اصلاح کن به ۲۰۰۰۰ تومان» یا «همون رو حذف کن». چک و دریافت متصل به فاکتور را در فرم اصلی بررسی کنید.</p>'
   const p=state.pending
   return `<div class="ai-thread" role="log">${chat.messages.map(m=>`<article class="${m.user?'mine':''}">${esc(m.text)}<small>${stamp(m.time)}</small></article>`).join('')||'مثلاً بنویسید «همه خرجای این ماه رو نشون بده» یا «دیروز دو میلیون به رضا دادم». برای آموزش، جمله را با «از این به بعد» شروع کنید.'}</div>
   ${p?`<article class="notice">درخواست ${esc(p.id.slice(0,8))} · ${esc(p.preview.join('\n'))}<br>${p.sent?button('check','بررسی وضعیت ثبت'):button('confirm','تأیید و ثبت','')+button('correct','اصلاح برداشت')}${button('cancel',p.sent?'لغو در صورت ثبت نشدن':'لغو','outline')}</article>`:''}
   ${proposal?button('remember','ذخیره به‌عنوان قاعده')+button('discard','صرف‌نظر'):''}
   ${cfg.enabled?`<label>پیام شما<textarea id="message" rows="2" maxlength="650" placeholder="دستور را بنویسید…">${esc(draft)}</textarea></label>${button('send','ارسال','')}${button('repeat','ویرایش پیام قبل')}`:'دستیار خاموش است. '+button('settings','تنظیمات دستیار')}`
 }
 function draw(){
   if(!alive())return
   modal(view==='memory'?'حافظه هوش مصنوعی':modalTitle,`<section class="ai-panel"><nav>${tabs()}</nav><b>${esc(ws().name)}</b><div role="status">${esc(busy?'در حال بررسی…':info)}</div>${content()}</section>`)
   const el=document.querySelector('.ai-panel')
   el.onclick=e=>{const b=e.target.closest('[data-ai]');if(b&&!busy)dispatch(b.dataset.ai)}
   el.oninput=e=>{if(e.target.id==='search'){query=e.target.value;el.querySelector('#rules').innerHTML=rulesList()}if(e.target.id==='message')draft=e.target.value}
   el.onchange=e=>{if(e.target.id==='import'&&e.target.files[0])dispatch('load',e.target.files[0])}
   el.onkeydown=e=>{if(e.target.id==='message'&&e.key==='Enter'&&!e.shiftKey&&!busy&&!e.isComposing){e.preventDefault();dispatch('send')}}
   const thread=el.querySelector('.ai-thread');if(thread)thread.scrollTop=thread.scrollHeight
 }
 function validRule(r){
   if(!Object.hasOwn(kinds,r.type)||typeof r.key!=='string'||!normalize(r.key)||r.key.length>100||typeof r.value!=='string'||!normalize(r.value)||r.value.length>140)fail('نوع، عبارت و معنی را تکمیل کنید.')
   if(r.type==='unit'&&!['ریال','تومان'].includes(r.value))fail('واحد باید ریال یا تومان باشد.')
   if(r.type==='amount'&&(numbers(r.value).length!==1||!/^([\d.,٬٫ ]+|[آ-ی ]+) *(تومان|ریال)?$/.test(r.value)))fail('یک مبلغ کامل بنویسید.')
   return {id:uuid(),created:Date.now(),updated:Date.now(),enabled:true,type:r.type,key:normalize(r.key),value:normalize(r.value)}
 }
 function remember(r){
   const value=validRule(r),old=state.rules.find(x=>x.id===edit||(!edit&&x.type===value.type&&x.key===value.key))
   if(!confirm((old?'جایگزین قاعدهٔ قبلی شود؟':'در حافظهٔ این کسب‌وکار ذخیره شود؟')+'\n'+value.key+' ← '+value.value))return
   if(old)Object.assign(old,{...value,id:old.id,created:old.created});else state.rules.push(value)
   proposal=null;edit='';info='قاعده در فهرست حافظه قرار گرفت.'
 }
 function dates(s){
   const end=today(),first=monthStart(),previous=shift(first,-1),p=parts(previous),prevStart=shift(previous,1-p.day)
   const date=s.match(/\d{4}[\/-]\d{1,2}[\/-]\d{1,2}/)?.[0]
   if(date){const d=numberDate(date);return {start:d,end:d,date:d,s:s.replace(date,'')}}
   const which=/پریروز/.test(s)?-2:/دیروز/.test(s)?-1:0,d=shift(end,which)
   const saturday=shift(end,-((new Date(end+'T12:00:00Z').getUTCDay()+1)%7))
   let range=/ماه (قبل|پیش|گذشته)/.test(s)?[prevStart,previous]:/این ماه|ماه جاری/.test(s)?[first,end]:/هفته (قبل|گذشته)/.test(s)?[shift(saturday,-7),shift(saturday,-1)]:/این هفته/.test(s)?[saturday,end]:/امروز|دیروز|پریروز/.test(s)?[d,d]:['0000-01-01',end]
   return {start:range[0],end:range[1],date:d,s}
 }
 function matches(rows,s){
   return rows.filter(x=>(' '+s+' ').includes(' '+normalize(x.name)+' ')).sort((a,b)=>b.name.length-a.name.length)
 }
 function person(s,optional=false){
   const rows=ws().customers,full=matches(rows,s)
   const hit=full.length?full.filter(x=>normalize(x.name)===normalize(full[0].name)||!normalize(full[0].name).includes(normalize(x.name))):rows.filter(x=>normalize(x.name).split(' ').some(n=>n.length>1&&(' '+s+' ').includes(' '+n+' ')))
   if(hit.length>1)fail('کدام طرف حساب؟ '+hit.map(x=>x.name).join('، ')+'؛ نام کامل را بنویسید.')
   const c=hit[0]||(/همون|براش|حسابش|تراکنشش|اون|او |آخرین/.test(s)&&rows.find(x=>x.id===ctx.person))
   if(!c&&!optional)fail('نام دقیق طرف حساب چیست؟')
   if(c)ctx.person=c.id
   return c
 }
 function transactions(c,range){
   const w=ws(),result=[]
   for(const [table,title] of [['payments','دریافت'],['expenses','هزینه'],['adjustments','اصلاح'],['invoices','فروش']]){
     for(const x of w[table]){
       if(c&&x.customerId!==c.id||x.date<range.start||x.date>range.end)continue
       const name=w.customers.find(p=>p.id===x.customerId)?.name||x.title
       result.push({id:x.id,table:x.kind==='purchase'?'expenses':table,name,date:x.date,time:x.time||'',value:x.total??x.amount,text:fa(x.date)+' · '+(x.kind==='purchase'?'خرید':x.kind==='due'?(x.type==='credit'?'بدهی':'طلب'):x.kind==='payout'?'پرداخت':title)+' '+name+' '+money(x.total??x.amount)})
     }
   }
   return result.sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time))
 }
 function read(kind,s,r){
   if(kind==='stock'){
     const list=matches(ws().products.filter(x=>!x.archived&&!x.service),s)
     if(!list.length)fail('نام دقیق کالا را بنویسید.')
     return list.map(x=>x.name+' · '+fmt(api.lookupStock(x))+' '+x.baseUnit).join('\n')
   }
   if(kind==='lookup')return ws().customers.filter(c=>normalize(c.name).split(' ').some(t=>s.includes(t))).map(c=>c.name).join('، ')||'شخصی پیدا نشد.'
   if(kind==='books'&&ws().books?.length){
     const w=ws(),name=id=>w.books.find(x=>x.id===id)?.name||'—'
     return w.books.map(x=>x.name+' · '+money(w.transfers.reduce((n,t)=>n+(t.from===x.id?-t.amount:t.to===x.id?t.amount:0),x.opening))).concat(w.transfers.map(x=>fa(x.date)+' · '+name(x.from)+' ← '+name(x.to)+' · '+money(x.amount))).join('\n')
   }
   if(kind==='books')return 'حساب داخلی ندارید. برای نمونه بنویسید «حساب بانک ملت با موجودی ۲۰۰۰۰۰۰ تومان بساز».'
   if(kind==='calculate'){
     const n=numbers(s).map(x=>x.value),result=/ضربدر/.test(s)?n[0]*n[1]:/تقسیم/.test(s)?n[0]/n[1]:/منهای/.test(s)?n[0]-n[1]:n[0]+n[1]
     if(!Number.isFinite(result))fail('محاسبه معتبر نیست.')
     return fmt(result)
   }
   if(kind==='compare'){
     const total=q=>[...ws().expenses,...ws().invoices.filter(i=>i.kind==='purchase').map(i=>({...i,amount:i.total}))].filter(x=>x.date>=q.start&&x.date<=q.end).reduce((a,x)=>a+x.amount,0)
     const now=total(dates('این ماه')),last=total(dates('ماه قبل'))
     return 'هزینه این ماه '+money(now)+'، ماه قبل '+money(last)+'، '+(now===last?'برابر':money(Math.abs(now-last))+(now>last?' بیشتر':' کمتر'))
   }
   const c=kind==='balance'?person(s):person(s,true)
   let rows=transactions(c,r)
   if(kind==='balance'){
     const n=api.balance(c,r.end)
     const extra=active().some(x=>x.type==='summary')&&rows.length?'\nآخرین ثبت '+rows[0].text:''
     if(extra)ctx.last=rows[0]
     return c.name+' · '+(n>0?'طلب من '+money(n):n<0?'بدهی من '+money(-n):'تسویه')+extra
   }
   if(kind==='history'&&/آخرین/.test(s))rows=rows.slice(0,1)
   if(kind==='report'){
     const table=/خرج|هزینه/.test(s)?'expenses':/فروش|درآمد/.test(s)?'invoices':/دریافت/.test(s)?'payments':''
     if(table)rows=rows.filter(x=>x.table===table)
     else if(/پرداخت/.test(s))rows=rows.filter(x=>ws().adjustments.some(a=>a.kind==='payout'&&a.id===x.id))
     if(table==='expenses'){
       const f=ws().expenses.filter(e=>[e.title,e.category].some(x=>x&&normalize(x).length>1&&s.includes(normalize(x))))
       if(f.length)rows=rows.filter(x=>f.some(e=>x.id===e.id))
     }
   }
   if(!rows.length)return 'در این بازه موردی ثبت نشده است.'
   ctx.last=rows[0]
   const summary=rows.every(x=>x.table===rows[0].table)&&rows[0].table!=='adjustments'?'جمع '+money(rows.reduce((n,x)=>n+x.value,0)):fmt(rows.length)+' ثبت'
   return summary+'\n'+rows.slice(0,cfg.style==='short'?3:rows.length).map(x=>x.text).join('\n')
 }

 function compile(kind,s,r){
   const w=ws(),ops=[],base={date:r.date,time:api.time(),currency:w.currency}
   const add=(kind,name,fields={})=>ops.push({...base,kind,name,...fields})
   if(/پارسال|فردا|پس فردا|هفته|ماه (پیش|گذشته|قبل)|این ماه|چند روز|روز پیش|روز قبل|جمعه|شنبه|\/|فروردین|اردیبهشت|خرداد|تیر |مرداد|شهریور|مهر |آبان|آذر|دی ماه|بهمن|اسفند/.test(r.s))fail('برای ثبت، تاریخ دقیق شمسی یا امروز و دیروز را مشخص کنید.')
   if(/چک|کارت به کارت|واریز بانکی/.test(s))fail('برای تعیین روش بانکی یا سررسید چک از فرم دریافت یا هزینه استفاده کنید.')
   const rules=active(),unit=rules.find(x=>x.type==='unit')?.value
   const value=x=>amount(x,w.currency,unit)
   let text=r.s.replace(/امروز|پریروز|دیروز/g,'').trim()
   const multi=text.match(/(?:مشتری|شخص|طرف حساب)(?: به (?:اسم|نام))? (.+?) (?:نداریم|نیست).*?بعد (.+)/)
   if(multi){
     const name=multi[1],existing=w.customers.filter(c=>normalize(c.name)===name)
     if(existing.length>1)fail('چند شخص با این نام وجود دارند.')
     if(!existing.length)add('customer',name)
     if(!/بدهی|طلب|دریافت|گرفتم/.test(multi[2])||/پرداخت|دادم|حذف|هزینه/.test(multi[2]))fail('مرحله دوم را صریح‌تر بنویسید.')
     add(/گرفتم|دریافت/.test(multi[2])?'receive':'debt',existing[0]?.name||name,{amount:value(multi[2])})
     return {ops,after:name}
   }
   if(/ و (?:بعد|سپس|یک|دو|سه|پنج|[0-9])/.test(text)&&numbers(text).length>1)fail('لطفاً هر ثبت مستقل را جداگانه بفرستید.')
   if(kind==='customer'||kind==='workspace'){
     const name=text.replace(/^(?:یک |یه )?(?:مشتری|طرف حساب|شخص|کسب و کار)(?: جدید)?(?: به (?:نام|اسم))? /,'').replace(/ (?:رو |را )?(?:ایجاد کن|بساز|اضافه کن|ثبت کن|تعریف کن)$/,'')
     if(name===text||!name||numbers(name).length)fail('نام را مثل «مشتری علی احمدی بساز» بنویسید.')
     add(kind,name)
   }else if(kind==='account'){
     const a=text.match(/حساب (.+?) (?:با موجودی|بساز|ایجاد|تعریف)/)
     if(!a)fail('نام حساب را بنویسید.')
     add(kind,a[1],{amount:numbers(text).length?value(text):0})
   }else if(kind==='transfer'){
     const hits=matches(w.books||[],text).sort((a,b)=>text.indexOf(normalize(a.name))-text.indexOf(normalize(b.name)))
     if(hits.length!==2||!text.includes('از حساب '+normalize(hits[0].name))||!text.includes('به حساب '+normalize(hits[1].name)))fail('نام دو حساب داخلی را دقیق بنویسید. ابتدا هر دو حساب را ایجاد کنید.')
     add(kind,hits[0].name,{to:hits[1].name,amount:value(text)})
   }else if(kind==='remove'||kind==='amend'||kind==='category'){
     const c=person(text,true)
     let rows=transactions(c,r)
     if(/هزینه/.test(text))rows=rows.filter(x=>x.table==='expenses'&&text.includes(normalize(x.name)))
     else if(/همون|همان/.test(text)&&ctx.last)rows=rows.filter(x=>x.id===ctx.last.id)
     if(/آخرین/.test(text)){
       if(rows.length>1&&rows[0].date===rows[1].date&&rows[0].time===rows[1].time)fail('چند ثبت هم‌زمان وجود دارد. از فهرست تراکنش‌ها انتخاب کنید.')
       rows=rows.slice(0,1)
     }
     if(rows.length!==1||!c&&!ctx.last&&!/هزینه/.test(text))fail('کدام تراکنش؟ نام، تاریخ و در صورت نیاز «آخرین» را بنویسید.')
     const x=rows[0];ctx.last=x
     if(kind==='amend'&&!numbers(text).length)fail('مبلغ جدید چقدر است؟')
     add(kind,x.name,{id:x.id,table:x.table,...(kind==='amend'?{amount:value(text)}:kind==='category'?{category:text.split('دسته ').pop().split(' ثبت')[0]}:{})})
   }else if(kind==='rename'){
     const [from,to]=text.split(' به ')
     if(!to)fail('نام جدید را مشخص کنید.')
     add('rename',person(from).name,{to:to.replace(/ (?:تغییر بده|تغییر کن|کن)$/,'')})
   }else if(kind==='expense'){
     const n=numbers(text)[0];if(!n)fail('مبلغ هزینه را بنویسید.')
     const name=text.replace(n.text,'').replace(/تومان|ریال|خرج کردم|خرج|هزینه|پرداخت کردم|ثبت کن|بابت| کردم| شد| دادم/g,' ').trim()
     if(!name)fail('عنوان هزینه چیست؟')
     if(rules.some(x=>x.type==='block'&&name.includes(x.key)))fail('این عنوان در حافظه ممنوع شده است.')
     add(kind,name,{amount:value(text),category:rules.find(x=>x.type==='category'&&name.includes(x.key))?.value||'عمومی'})
   }else if(kind==='product'){
     const m=text.match(/کالا (.+?) با واحد (.+?) (?:و )?قیمت/)
     if(!m)fail('مثلاً «کالا چای با واحد بسته قیمت ۵۰۰۰۰ تومان تعریف کن».')
     add(kind,m[1],{unit:m[2],amount:value(text)})
   }else if(['sell','in','out'].includes(kind)){
     const products=matches(w.products.filter(x=>!x.archived),text),n=numbers(text)
     if(products.length!==1||n.length!==1)fail('تعداد، واحد و نام یکتای کالا را مشخص کنید.')
     const p=products[0],units=matches(p.units,text)
     if(units.length!==1)fail('یک واحد انتخاب کنید. '+p.units.map(u=>u.name).join('، '))
     add(kind,kind==='sell'?person(text).name:p.name,{product:p.name,qty:n[0].value,unit:units[0].name})
   }else if(['pay','receive','owe','debt'].includes(kind)){
     const c=person(text)
     add(kind,c.name,{amount:value(text.replace(normalize(c.name),''))})
   }else fail('نوع عملیات روشن نیست. نام و موضوع را دقیق‌تر بنویسید.')
   return {ops}
 }
 async function send(raw){
   if(!cfg.enabled||!raw.trim())fail('ابتدا دستیار را فعال و پیام را وارد کنید.')
   if(state.pending)fail('ابتدا وضعیت ثبت قبلی را مشخص کنید.')
   draft='';speak(raw,true)
   let s=normalize(raw)
   if(/از این به بعد|هر وقت|همیشه|دیگه .* ثبت نکن/.test(s)){
     proposal=validRule(rule(s));speak('این قاعده را ذخیره کنم؟ '+proposal.key+' ← '+proposal.value);return
   }
   proposal=null
   if(ctx.question&&!intent(s)){
     const {source,error}=ctx.question
     if(/مبلغ/.test(error)){
       const prior=numbers(source.replace(/\d{4}[\/-]\d{1,2}[\/-]\d{1,2}/,''))[0],answer=s.replace(/^(نه )?(منظورم )?/,'').replace(/ (بود|است)$/,'')
       if(!numbers(answer).length)fail('مبلغ کامل را به عدد بنویسید.')
       const key=prior?[prior.text,prior.unit].filter(Boolean).join(' '):''
       s=key?source.replace(key,answer):source+' '+answer
       if(key){proposal=validRule({type:'amount',key,value:answer});speak('این اصلاح فقط برای همین ثبت است. اگر باید در آینده هم اعمال شود، ذخیرهٔ قاعده را انتخاب کنید.')}
     }
     else if(/کدام طرف|نام دقیق/.test(error)){
       const corrected=ws().customers.filter(c=>normalize(c.name)===s)
       if(corrected.length!==1)fail('نام یکتای طرف حساب را بنویسید.')
       const part=s.split(' ').find(n=>source.split(' ').includes(n))
       if(part&&part!==s)proposal=validRule({type:'alias',key:part,value:s})
       s=part?source.replace(part,s):source+' '+s
     }
   }
   ctx.question=null
   s=applyRules(s,active())
   if(/رنگ برنامه|رنگ نرم افزار/.test(s)){
     const found=Object.entries({'سبز':'green','بنفش':'purple','آبی':'blue','فیروزه ای':'teal'}).filter(([token])=>s.includes(token))
     if(found.length!==1)fail('سبز، آبی، بنفش یا فیروزه‌ای را انتخاب کنید.')
     if(confirm('رنگ برنامه '+found[0][0]+' شود؟')){await api.changeAppearance(found[0][1]);speak('رنگ برنامه ذخیره شد.')}
     return
   }
   if(/باز کن|برو به/.test(s)){
     const section=[['دسته بندی','manage-categories'],['تنظیمات','settings'],['چک','checks'],['گزارش','reports'],['پشتیبان','backup'],['کسب و کار جدید','add-workspace'],['طرف حساب جدید','add-customer'],['کالای جدید','add-product'],['فاکتور جدید','add-invoice'],['ثبت هزینه','add-expense'],['ثبت دریافت','add-payment'],['ورود کالا','add-stock'],['خروج کالا','add-stock'],['فاکتور','invoices'],['هزینه','expenses'],['انبار','inventory'],['کالا','products'],['خانه','dashboard']].find(([keyword])=>s.includes(keyword))
     if(!section)fail('نام صفحهٔ مورد نظر را بنویسید.')
     api.navigate(section[1]);return
   }
   const r=dates(s)
   let kind=intent(s.split(/ سپس | و بعد /)[0])
   if(/نداریم|نیست/.test(s)&&/بعد/.test(s))kind='customer'
   if(/(حذف|پاک|اصلاح|ثبت|ویرایش) نکن|نمی خواهم|نگرفتم|ندادم|پرداخت نکردم|حذف نشود|ثبت نشود/.test(s))fail('پیام منفی بود. تغییری اعمال نشد.')
   if(/دسته .*ثبت/.test(s)&&/هزینه/.test(s))kind='category'
   if(cfg.cloud&&(!kind||['receive','pay','owe','debt','sell','in','out','expense','amend','remove'].includes(kind))&&!/نداریم|نیست/.test(s)){
     const localKind=kind
     const candidates=numbers(s).length?['pay','receive','owe','debt','expense','amend','sell','in','out','transfer','calculate']:['balance','history','report','compare','lookup','customer','remove','product','workspace']
     const result=await route(s,[...new Set([...candidates,...(localKind?[localKind]:[])])]);if(localKind&&result.action!==localKind)fail('برداشت مدل با متن سازگار نیست. لطفاً نوع ثبت را روشن‌تر بنویسید.');kind=result.action
   }
   if(!kind&&/درآمد/.test(s))fail('برای درآمد حاصل از فروش، نام طرف حساب، کالا، تعداد و واحد را در دستور فروش وارد کنید. درآمد متفرقه در دفتر فعلی حساب جدا ندارد.')
   if(!kind||kind==='clarify')fail('درخواست روشن نیست. دریافت، پرداخت، گزارش یا مانده را مشخص کنید.')
   try{
     if(!Object.hasOwn(labels,kind)){
       if(!cfg.automatic&&!confirm('اطلاعات درخواست‌شده نمایش داده شود؟'))return
       speak(read(kind,s,r));return
     }
     let plan
     if(/ سپس | و بعد /.test(s)&&!/نداریم|نیست/.test(s)){
       const steps=s.split(/ سپس | و بعد /)
       if(steps.length>5)fail('در یک درخواست حداکثر پنج مرحله بنویسید.')
       plan={ops:[]}
       for(const [i,step] of steps.entries()){
         const action=intent(step)
         if(action==='balance'&&i===steps.length-1){plan.after=person(step).name;continue}
         if(!Object.hasOwn(labels,action))fail('نوع یکی از مراحل روشن نیست. همه مراحل بدون ثبت متوقف شدند.')
         const single=compile(action,step,dates(step))
         plan.ops.push(...single.ops)
       }
     }else plan=compile(kind,s,r)
     const fingerprint=JSON.stringify(plan.ops.map(({time,...rest})=>rest))
     if(state.last?.fingerprint===fingerprint&&Date.now()-state.last.time<300000&&!confirm('همین عملیات در پنج دقیقه اخیر ثبت شده است. پیش‌نمایش یک ثبت جداگانه ساخته شود؟'))return
     const p={id:uuid(),revision:revision(),ops:plan.ops,source:raw,after:plan.after,fingerprint}
     const result=await request({mode:'preview',id:p.id,ops:p.ops,revision:p.revision})
     if(!result.nonce||!result.summaries)fail('پیش‌نمایش دریافت نشد.')
     state.pending={...p,nonce:result.nonce,preview:result.summaries,chat:chat.id}
     speak('پیش‌نمایش آماده است. هنوز چیزی ثبت نشده است.')
   }catch(e){ctx.question={source:s,error:e.message};throw e}
 }
 async function route(s,tools){return request({mode:'route',provider:'gemini',pattern:pattern(s),tools,model:cfg.model,limit:cfg.limit,consent:cfg.enabled&&cfg.cloud})}
 async function finalize(action){
   const p=state.pending;if(!p)return
   if(action==='confirm'){
     if(p.sent||!cfg.enabled||p.revision!==revision())fail('پیش‌نمایش منقضی شده است. دوباره بررسی کنید.')
     if(!confirm(p.preview.join('\n')+'\nثبت قطعی در '+ws().name+'؟'))return
     p.sent=true;await persist()
   }
   const result=await request(action==='check'?{mode:'check',id:p.id}:{mode:'commit',id:p.id,revision:p.revision,ops:p.ops,nonce:p.nonce,confirm:true})
   if(!result.done){p.checked=true;fail('هنوز رسید ثبت وجود ندارد. تا تعیین وضعیت، دوباره ارسال نکنید.')}
   await api.pull(result.revision||result.receipt.revision,p.revision)
   state.last={fingerprint:p.fingerprint,time:Date.now()};state.pending=null
   speak('ثبت تأیید شد. '+p.preview.join('\n')+'\nشناسه '+p.id)
   if(p.after)speak(read('balance',normalize(p.after),dates('امروز')))
 }
 async function dispatch(action,file){
   const $=id=>document.getElementById(id),v=id=>$(id).value.trim()
   if(!alive()||busy)return
   if(action==='restore'){$('import').click();return}
   busy=true;info=''
   const status=document.querySelector('.ai-panel [role=status]')
   if(status)status.textContent='در حال بررسی…'
   try{
     const [a,id]=action.split(':')
     if(['chat','history','settings','memory','audit'].includes(a)){view=a;edit='';if(id){chat=state.chats.find(x=>x.id===id);ctx={};draft='';proposal=null}}
     if(a==='new'){newChat();view='chat';draft='';proposal=null}
     if(a==='forget'&&confirm('گفت‌وگوهای این کسب‌وکار پاک شوند؟')){state.chats=[];newChat();proposal=null;view='chat'}
     if(a==='save'){
       const cloud=v('provider')==='gemini',limit=Number(v('limit'))
       if(!Number.isInteger(limit)||limit<1||limit>20)fail('سقف مجاز ۱ تا ۲۰ است.')
       if(cloud&&!$('consent').checked)fail('شرایط گوگل را بررسی و در صورت تمایل رضایت را انتخاب کنید.')
       Object.assign(cfg,{enabled:$('enabled').checked,cloud,limit,style:v('style'),model:v('model'),automatic:$('automatic').checked})
       view=cfg.enabled?'chat':'settings';info='تنظیمات ذخیره شد.'
     }
     if(a==='send')await send(v('message'))
     if(a==='repeat')draft=chat.messages.filter(x=>x.user).at(-1)?.text||''
     if(a==='confirm'||a==='check')await finalize(a)
     if(a==='cancel'||a==='correct'){
       if(state.pending.sent){
         const result=await request({mode:'cancel',id:state.pending.id,nonce:state.pending.nonce})
         if(result.done){await finalize('check');return}
         if(!result.cancelled)fail('لغو تأیید نشد. دوباره وضعیت را بررسی کنید.')
       }
       if(a==='correct')draft=state.pending.source
       state.pending=null;ctx.question=null
     }
     if(a==='remember'){edit='';remember(proposal)}
     if(a==='discard')proposal=null
     if(a==='train'){edit='';remember(rule(v('training')))}
     if(a==='rule')remember({type:v('type'),key:v('key'),value:v('value')})
     if(a==='edit')edit=id
     if(a==='delete'&&confirm('این قاعده حذف شود؟'))state.rules=state.rules.filter(x=>x.id!==id)
     if(a==='toggle'){const x=state.rules.find(x=>x.id===id);x.enabled=!x.enabled;x.updated=Date.now()}
     if(a==='clear'&&confirm('همه قواعد حافظه این کسب‌وکار حذف شوند؟')){state.rules=[];edit=''}
     if(a==='export')download('assistant-memory.json',new Blob([JSON.stringify({owner:api.owner,workspace:ws().id,rules:state.rules})],{type:'application/json'}))
     if(a==='load'){
       if(file.size>500000)fail('حجم فایل زیاد است.')
       const b=JSON.parse(await file.text())
       if(b.owner!==api.owner||b.workspace!==ws().id||!Array.isArray(b.rules))fail('این فایل متعلق به حساب و کسب‌وکار فعلی نیست.')
       const rows=b.rules.map(r=>({...validRule(r),enabled:r.enabled===true,created:Number(r.created)||Date.now()}))
       if(confirm('حافظه با '+fmt(rows.length)+' قاعده جایگزین شود؟'))state.rules=rows
     }
     if(a==='status'){
       if(!cfg.enabled)fail('دستیار خاموش است.')
       const x=await request({mode:'status'})
       info=view==='audit'?x.history.map(r=>stamp(r.created)+' · '+JSON.parse(r.actions).map(k=>labels[k]).join('، ')+' · '+r.request_id).join('\n')||'ثبت قبلی وجود ندارد.':(x.ready?'کلید در سرور تنظیم شده است.':'Gemini در سرور آماده نیست.')+' امروز بر اساس UTC '+fmt(x.usage?.calls||0)+' درخواست و '+fmt(x.usage?.tokens||0)+' توکن گزارش‌شده.'
     }
     if(a==='books'&&!cfg.enabled)fail('دستیار خاموش است.')
     if(a==='books'&&cfg.enabled)info=read('books','',dates(''))
     if(a==='test'){
       if(!cfg.enabled||!cfg.cloud)fail('اول تنظیمات اتصال را ذخیره کنید.')
       const x=await route('مانده حساب',['balance']);info=x.action==='balance'?'اتصال و تشخیص ابزار موفق بود.':'اتصال برقرار شد اما مدل نیاز به توضیح داشت.'
     }
   }catch(e){info=e.message||'عملیات انجام نشد.';if(action==='send'){speak(info);info=''}}
   finally{
     busy=false
     if(alive()){
       try{await persist()}catch{info='ذخیرهٔ محلی انجام نشد. فضای دستگاه را بررسی کنید.'}
       if(document.querySelector('.ai-panel'))draw()
     }
   }
 }
 draw()
}
root.DHAssistant={open}
})(globalThis);
