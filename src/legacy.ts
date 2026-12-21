// Old origin only. Never read a database selected by URL or by the visitor.
export function legacyEntry(request: Request, pagesOrigin: string) {
  const path = new URL(request.url).pathname;
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  if (path === '/sw.js') {
    headers.set('Content-Type','application/javascript');
    return new Response(`self.oninstall=e=>e.waitUntil(self.skipWaiting());
      self.onactivate=e=>e.waitUntil((async()=>{await self.clients.claim();await self.registration.unregister()})());`,{headers});
  }
  if (!['GET','HEAD'].includes(request.method) || (path !== '/' && path !== '/index.html' && request.headers.get('Sec-Fetch-Mode') !== 'navigate'))
    return new Response(null,{status:404,headers});
  headers.set('Content-Type','text/html;charset=utf-8');
  headers.set('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  headers.set('Referrer-Policy','no-referrer');
  return new Response(`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>انتقال دفتر حساب</title>
  <style>body{font:17px/2 Tahoma,sans-serif;color:#153647;max-width:34em;margin:8vh auto;padding:20px}
  a,button{font:inherit;display:inline-block;padding:8px 16px;border:0;border-radius:12px;background:#076558;color:white;text-decoration:none;cursor:pointer}button{background:#305478}[hidden]{display:none}</style>
  <h1>دفتر حساب به گیت‌هاب منتقل شد</h1>
  <p id="notice">اطلاعات محلی این نشانی خودکار منتقل نمی‌شود. اگر قبلاً اینجا کار کرده‌اید، داده‌های مرورگر را پاک نکنید. برای مشاهدهٔ اطلاعات همگام‌شده، در گیت‌هاب با همان حساب وارد شوید.</p>
  <button id="save" hidden>دریافت پشتیبان محلی حساب فعلی</button>
  <p id="status" role="status"></p>
  <a id="go" href="${pagesOrigin}/Hesabdari-v0.3.0/">باز کردن دفتر حساب در گیت‌هاب</a>
  <script>
  const save=document.querySelector('#save'), msg=document.querySelector('#status');
  async function owner(){
    const res=await fetch('/api/legacy-owner',{method:'POST',cache:'no-store'});
    if(!res.ok)throw Error();
    const {uid}=await res.json();
    if(!uid)throw Error();
    return uid;
  }
  async function check(){
    if(indexedDB.databases){
      const list=await indexedDB.databases();
      if(!list.some(x=>x.name?.startsWith('daftar-hesab-db'))){
        location.replace(document.querySelector('#go').href);return;
      }
    }
    const uid=await owner(), name='daftar-hesab-db-'+uid.replace(/[^a-zA-Z0-9_-]/g,'_');
    save.hidden=false;
    save.onclick=async()=>{
      save.disabled=true;
      try{
        if(await owner()!==uid)throw Error();
        const data=await new Promise((resolve,reject)=>{
          const open=indexedDB.open(name);
          open.onupgradeneeded=()=>open.transaction.abort();
          open.onerror=reject;
          open.onsuccess=()=>{
            const db=open.result;
            try{
              const req=db.transaction('app','readonly').objectStore('app').get('main');
              req.onsuccess=()=>resolve(req.result?.value);
              req.onerror=reject;
            }catch(e){reject(e)}finally{db.close()}
          };
        });
        if(!data?.workspaces?.length)throw Error();
        const file={app:'daftar-hesab',version:3,ownerUid:uid,exportedAt:new Date().toISOString(),data};
        const a=document.createElement('a');
        a.download='daftar-hesab-local.json';
        a.href=URL.createObjectURL(new Blob([JSON.stringify(file)],{type:'application/json'}));
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        msg.textContent='فایل را امن نگه دارید. بازیابی فقط برای همان شناسهٔ حساب ممکن است. حساب مهمان گیت‌هاب شناسهٔ جداگانه‌ای دارد.';
      }catch{msg.textContent='پشتیبان محلی برای نشست فعلی در دسترس نیست. داده‌های مرورگر را پاک نکنید.'}
      finally{save.disabled=false}
    };
  }
  check().catch(()=>msg.textContent='برای دریافت پشتیبان، نشست معتبر در نشانی قدیمی لازم است. داده‌های مرورگر را نگه دارید.');
  </script></html>`,{headers});
}
