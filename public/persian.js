// Persian command compiler. Slot values never come from the language model.
(function(root){
'use strict';
const normalize=s=>String(s??'').replace(/[۰-۹٠-٩]/g,x=>String(x.charCodeAt(0)%16)).replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u0640]/g,' ').replace(/[,٬](?=\d{3}(?:\D|$))/g,'').replace(/٫/g,'.').replace(/[؟!،؛]/g,' ').replace(/\.(?!\d)/g,' ').replace(/\s+/g,' ').trim()
 .replace(/گرفتمم|گرفتمه|کرفتم|گرفتمم|گرفتنم/g,'گرفتم').replace(/پرداحت/g,'پرداخت').replace(/هزنیه|هزنه/g,'هزینه').replace(/تومن/g,'تومان').replace(/میلیونها|ملیون|میلیون/g,'میلیون').replace(/هزارتومان/g,'هزار تومان')
const nums='صفر یک دو سه چهار پنج شش هفت هشت نه ده یازده دوازده سیزده چهارده پانزده شانزده هفده هجده نوزده بیست'.split(' ')
const dictionary=new Map(nums.map((w,i)=>[w,i]))
;['سی','چهل','پنجاه','شصت','هفتاد','هشتاد','نود'].forEach((w,i)=>dictionary.set(w,(i+3)*10))
;['صد','دویست','سیصد','چهارصد','پانصد','ششصد','هفتصد','هشتصد','نهصد'].forEach((w,i)=>dictionary.set(w,(i+1)*100))
dictionary.set('یه',1)
const scales=new Map([['هزار',1000],['میلیون',1e6],['میلیارد',1e9]])
function numbers(s){
 const parts=normalize(s).split(' '),results=[]
 let subtotal=0,total=0,start=-1,previous=Infinity,scale=Infinity
 function finish(i){
   if(start>=0)results.push({value:total+subtotal,text:parts.slice(start,i).join(' '),unit:['ریال','تومان'].includes(parts[i])?parts[i]:''})
   subtotal=0;total=0;start=-1;previous=Infinity;scale=Infinity
 }
 for(let i=0;i<parts.length;i++){
   const p=parts[i],n=dictionary.get(p)??(/^\d+(?:\.\d+)?$/.test(p)?Number(p):null)
   if(p==='و'&&start>=0&&(dictionary.has(parts[i+1])||/^\d/.test(parts[i+1])))continue
   if(n!==null){
     if(previous!==Infinity&&(parts[i-1]!=='و'||previous<=n))finish(i)
     if(start<0)start=i
     subtotal+=n;previous=n
   }else if(scales.has(p)){
     const m=scales.get(p)
     if(m>=scale)throw Error('مبلغ را دقیق و با رقم بنویسید.')
     if(start<0)start=i
     total+=(subtotal||1)*m;subtotal=0;previous=Infinity;scale=m
   }else finish(i)
 }
 finish(parts.length);return results
}
function amount(s,currency,unit){
 if(/[-−]\s*\d|منفی|نیم|ممیز|حدود|تقریبا|\d\s*تا\s*\d/.test(s))throw Error('مبلغ دقیق و مثبت را با رقم بنویسید.')
 const n=numbers(s)
 if(n.length!==1)throw Error('یک مبلغ دقیق و واحد پول را مشخص کنید.')
 const x=n[0],from=x.unit||unit||currency
 if(x.value<100&&x.unit==='تومان')throw Error('منظور از این مبلغ کوتاه چیست؟ مبلغ کامل را با رقم بنویسید یا یک قاعده مبلغ بسازید.')
 const result=from===currency?x.value:from==='ریال'&&currency==='تومان'?x.value/10:from==='تومان'&&currency==='ریال'?x.value*10:NaN
 if(!Number.isSafeInteger(result)||result<=0)throw Error('مبلغ صحیح و قابل تبدیل به '+currency+' وارد کنید.')
 return result
}
function intent(s){
 if(/موجودی/.test(s)&&!/بساز|حساب|ورود|خروج|تعریف/.test(s))return 'stock'
 if(/انتقال|از حساب .* به حساب/.test(s))return 'transfer'
 if(/حساب (?:بانک|صندوق)/.test(s))return /بساز|ایجاد|تعریف/.test(s)?'account':'books'
 if(/دسته .*ثبت/.test(s)&&/هزینه/.test(s))return 'category'
 if(/حذف|پاک کن/.test(s))return 'remove'
 if(/تغییر نام|اسم .* عوض/.test(s))return 'rename'
 if(/اصلاح|ویرایش|تغییر بده/.test(s))return 'amend'
 if(/جمع|منهای|ضربدر|تقسیم/.test(s)&&numbers(s).length===2)return 'calculate'
 if(/چقدر بیشتر|مقایسه|نسبت به|چقدر کمتر/.test(s))return 'compare'
 if(/تراکنش|گردش|سوابق|آخرین/.test(s))return 'history'
 if(/چقدر.*طلب|چقدر.*بده|مانده|حساب.*(?:بگو|نشون|ببین)|طلب.*دارم/.test(s))return 'balance'
 if(/گزارش|نشون|نشان|جمع|مجموع|چقدر|چقد|لیست|خرجای/.test(s))return 'report'
 if(/پیدا|جستجو|جست و جو/.test(s))return 'lookup'
 if(/کسب و کار.*(?:ایجاد|بساز|جدید)/.test(s))return 'workspace'
 if(/(?:مشتری|شخص|طرف حساب).*(?:بساز|ایجاد|جدید|تعریف|اضافه)/.test(s))return 'customer'
 if(/خروج|از انبار/.test(s))return 'out'
 if(/ورود|وارد انبار/.test(s))return 'in'
 if(/کالا.*(?:تعریف|بساز|جدید)/.test(s))return 'product'
 if(/بدهی.*(?:براش|برای او)|براش بدهی|به من بدهکار|طلب.*ثبت/.test(s))return 'debt'
 if(/من بدهکار|بدهی ما|بدهکارم/.test(s))return 'owe'
 if(/بفروش|فروختم|فاکتور فروش/.test(s))return 'sell'
 if(/هزینه|خرج/.test(s))return 'expense'
 if(/گرفتم|دریافت|گرفتیم/.test(s))return 'receive'
 if(/دادم|پرداخت|دادیم/.test(s))return 'pay'
 return ''
}
function rule(raw){
 const s=normalize(raw).replace(/^(نه )?(از این به بعد )?(هر وقت |وقتی )?(گفتم |میگم |می گویم )?/,'')
 if(/واحد پول.*(تومان|ریال)/.test(s))return {type:'unit',key:'پول',value:s.includes('تومان')?'تومان':'ریال'}
 if(/دیگه .* ثبت نکن/.test(s))return {type:'block',key:s.replace(/^دیگه /,'').replace(/ (?:رو |را )?ثبت نکن.*$/,''),value:'ممنوع'}
 if(/قبل از حذف/.test(s))return {type:'safety',key:'حذف',value:'تأیید اجباری'}
 if(/حساب.*آخرین تراکنش/.test(s))return {type:'summary',key:'حساب',value:'همراه آخرین تراکنش'}
 let m=s.match(/^هزینه (.+?) (?:رو |را )?.*?دسته (.+?)(?: ثبت.*| بزن.*|$)/)
 if(m)return {type:'category',key:m[1],value:m[2]}
 m=s.match(/^(.+?) (?:منظورم|یعنی) (.+)$/)
 if(m){let v=m[2].replace(/ (?:هست|است)$/,'').replace(/(تومان|ریال)ه$/,'$1').replace(/یه$/,'ی')
 return {type:numbers(m[1]).length?'amount':'alias',key:m[1],value:v}}
 throw Error('قاعده را به صورت «هر وقت گفتم علی منظورم علی رضایی» بنویسید یا از فرم حافظه استفاده کنید.')
}
function applyRules(raw,rules){
 let s=' '+normalize(raw)+' '
 for(const r of rules.filter(r=>r.enabled&&['alias','amount','replace'].includes(r.type)).sort((a,b)=>b.key.length-a.key.length))
   if(!s.includes(' '+normalize(r.value)+' '))s=s.replaceAll(' '+normalize(r.key)+' ',()=> ' '+normalize(r.value)+' ')
 return s.trim()
}
const words=new Set('از به برای در بابت حساب بدهی طلب بدهکار بستانکار دریافت پرداخت گرفتم دادم واریز کرد شد زدم فروش خریدم هزینه خرج درآمد مخارج خرجای مشتری شخص طرف ایجاد بساز اضافه جدید ثبت اصلاح تغییر ویرایش حذف پاک موجودی انبار ورود خروج کالا بفروش آخرین تراکنش مانده چقدر گزارش ماه روز قبل هفته امروز دیروز قبلی مقایسه بیشتر کمتر بده بگو نشون کن همون چک انتقال بین بانک نقدی دسته نام جستجو میلیون هزار ریال تومان تومن و اگه نیست اول بعد سپس محاسبه قیمت'.split(' '))
function pattern(s){return normalize(s).split(' ').map(x=>words.has(x)?x:/^\d+$/.test(x)?'NUM':'X').join(' ')}
root.DHLanguage={normalize,numbers,amount,rule,applyRules,intent,pattern}
})(globalThis);
