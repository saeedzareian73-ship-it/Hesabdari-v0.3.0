/* دفتر حساب - نسخه محلی و قابل نصب روی اندروید */
(() => {
  'use strict';

  const DB_NAME = 'daftar-hesab-db';
  const LEGACY_MIGRATION_KEY = 'dh.legacy-data-migrated';
  const AUTH_CACHE_KEY = 'dh.last-authorized-uid';
  const TRIAL_UID_KEY = 'dh.trial-uid';
  const LOGOUT_SIGNAL_KEY = 'dh.cross-tab-logout';
  const DB_VERSION = 1;
  const STORE_NAME = 'app';
  const DEFAULT_CATEGORIES = [
    {name:'آرایشی و بهداشتی', subs:['محصولات آرایشی','مراقبت پوست','مراقبت مو','محصولات بهداشتی','عطر و ادکلن']},
    {name:'پوشاک', subs:[]}, {name:'لوازم خانگی', subs:[]}, {name:'مواد غذایی', subs:[]},
    {name:'لوازم الکترونیکی', subs:[]}, {name:'سایر کالاها', subs:[]}
  ];
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const id = () => 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,8);
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  };
  const currentTime = () => { const d=new Date(); return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; };
  const shiftIsoDate = (iso,days) => { const d=new Date(`${iso||today()}T12:00:00`); d.setDate(d.getDate()+days); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  function dateWindow(period,start='',end=''){ const to=end||today(); if(period==='custom')return {start:start||to,end:to}; if(period==='all')return {start:'0000-01-01',end:'9999-12-31'}; const days=({day:0,week:6,month:29,twoMonths:59,sixMonths:179,year:364})[period]??29; return {start:shiftIsoDate(to,-days),end:to}; }
  function sortSelectHtml(idValue,options,value){ return `<select id="${idValue}" class="sort-select">${options.map(o=>`<option value="${o.value}" ${o.value===value?'selected':''}>${o.label}</option>`).join('')}</select>`; }
  function dateRangeFields(prefix,start='',end=''){
    const report=prefix==='report',invoice=prefix==='invoice'
    const dateField=(key,label,value)=>`<label>${label}
      <input id="${prefix}-${key}" readonly type="text" inputmode="none" autocomplete="off" data-jalali-date aria-haspopup="dialog" value="${escapeHtml(jalaliInput(value))}" placeholder="${key==='start'?'از تاریخ':'تا تاریخ'}"></label>`
    const action=report?'apply-report':'apply-'+prefix+'-range'
    const caption=report?'اعمال بازه زمانی انتخاب شده':prefix==='account'?'اعمال بازه زمانی انتخابی':prefix==='transaction'?'اعمال بازه زمانی':'اعمال بازه'
    return `<div class="date-range-fields">
      ${dateField('start',report?'از تاریخ':'تاریخ شروع',start)}
      ${dateField('end',report?'تا تاریخ':'تاریخ پایان',end)}
      <button type="button" class="btn range-apply ${report?'':'secondary'}" data-action="${action}">${caption}</button>
      ${invoice?'<button type="button" class="btn outline" data-action="clear-invoice-range">نمایش همه</button>':''}
    </div>`
  }
  function checkAmountNote(records,amountKey='amount'){ const check=sum(records.filter(x=>x.method==='چک').map(x=>x[amountKey])); return `چک: ${money(check)}`; }
  function rangeFilterOptions(includeAll=true){ return `${includeAll?'<option value="all">کل زمان</option>':''}<option value="day">یک روز اخیر</option><option value="week">یک هفته اخیر</option><option value="month">یک ماه اخیر</option><option value="twoMonths">دو ماه اخیر</option><option value="sixMonths">۶ ماه اخیر</option><option value="year">یک سال اخیر</option><option value="custom">انتخاب بازه زمانی دلخواه</option>`; }
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const fmt = value => new Intl.NumberFormat('fa-IR', {maximumFractionDigits: 6}).format(Number(value || 0));
  const money = (value, ws=activeWs()) => `${fmt(value)} ${escapeHtml(ws?.currency || 'تومان')}`;
  const persianDateParts = value => {
    const d = value instanceof Date ? value : new Date(`${value}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {year:'numeric',month:'numeric',day:'numeric',timeZone:'UTC'}).formatToParts(d);
    const get = type => Number(parts.find(x => x.type === type)?.value || 0);
    return {year:get('year'),month:get('month'),day:get('day')};
  };
  const toPersianDigits = value => String(value).replace(/[0-9]/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const toLatinDigits = value => String(value).replace(/[۰-۹٠-٩]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d) >= 0 ? '۰۱۲۳۴۵۶۷۸۹'.indexOf(d) : '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const dateFa = value => {
    if (!value) return '—';
    const d = new Date(`${value}T12:00:00`);
    if (Number.isNaN(d.getTime())) return value;
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
  };
  const jalaliInput = iso => {
    if (!iso) return '';
    const p = persianDateParts(iso);
    return p ? toPersianDigits(`${p.year}/${String(p.month).padStart(2,'0')}/${String(p.day).padStart(2,'0')}`) : iso;
  };
  function jalaliToIso(raw) {
    const normalized = toLatinDigits(String(raw || '').trim()).replace(/[.\-]/g,'/');
    const m = normalized.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (!m) throw new Error('تاریخ را به شکل سال/ماه/روز شمسی وارد کنید؛ مانند ۱۴۰۵/۰۸/۲۸.');
    const jy=Number(m[1]), jm=Number(m[2]), jd=Number(m[3]);
    if (jy<1200 || jy>1600 || jm<1 || jm>12 || jd<1 || jd>(jm<=6?31:jm<=11?30:30)) throw new Error('تاریخ شمسی معتبر نیست.');
    const gyGuess=jy+621; let start=null;
    for(let day=17;day<=23;day++){
      const candidate=new Date(Date.UTC(gyGuess,2,day,12)); const parts=persianDateParts(candidate);
      if(parts?.year===jy && parts.month===1 && parts.day===1){start=candidate;break;}
    }
    if(!start) throw new Error('تبدیل این تاریخ شمسی ممکن نشد.');
    const offset=(jm<=6?(jm-1)*31:(jm<=11?186+(jm-7)*30:336))+jd-1;
    const result=new Date(start.getTime()+offset*86400000);
    const check=persianDateParts(result);
    if(!check || check.year!==jy || check.month!==jm || check.day!==jd) throw new Error('این روز در تقویم شمسی معتبر نیست.');
    return `${result.getUTCFullYear()}-${String(result.getUTCMonth()+1).padStart(2,'0')}-${String(result.getUTCDate()).padStart(2,'0')}`;
  }
  function currentJalaliMonthStart(){const p=persianDateParts(today());return jalaliToIso(`${p.year}/${p.month}/1`);}
  const num = value => Number(toLatinDigits(value??'').replace(/[٬,]/g,'').replace(/٫/g,'.').trim())||0;
  const sum = arr => arr.reduce((a,b)=>a + Number(b || 0),0);
  const uid = value => String(value || '');

  let db, data, page='dashboard', selectedCustomerId=null, currentSearch='', reportStart='', reportEnd='', modalMode=null;
  let paymentAllocationSequence=[];
  let pendingInvoiceModal=null;
  let homeTab='counterparties', accountRange='all', accountStart='', accountEnd='', counterpartyFilters=['owed','owe','settled'], accountCounterpartySort='newest', transactionKinds=['purchase','cash','checkReceived','checkIssued'], transactionSort='newest', transactionPeriod='month', transactionStart='', transactionEnd='', invoiceStart='', invoiceEnd='', invoiceSort='newest', expenseSort='newest', inventoryPeriod='all', inventoryStart='', inventoryEnd='', productSort='name';
  let pageStack=[], calendarState=null, cloudStatus='not-configured', cloudUser=null, cloudSyncReady=false, cloudSyncBusy=false, cloudSyncTimer=null, suppressCloudSync=false;
  let accessGranted=false, accessUid=null, activeDatabaseUid=null, offlineSession=false, authReady=false, manualLoginInProgress=false, accessWatchUnsubscribe=null, authTransitionPromise=null, authTransitionUid=null, reconnectPromise=null, syncEpoch=0;
  let lastSeenLogoutSignal='', logoutChannel=null, entitlementTimer=null;
  let phrasePaused=false,phraseEditMode=false, phraseEditTarget=null, phraseCatalogRecords=new Map(), phraseCatalogReturn=false;

  function openDb(name=DB_NAME){
    return new Promise((resolve,reject)=>{
      const request = indexedDB.open(name, DB_VERSION);
      request.onupgradeneeded = () => { const database=request.result; if(!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME,{keyPath:'key'}); };
      request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
    });
  }
  function dbGet(){ return new Promise((resolve,reject)=>{const tx=db.transaction(STORE_NAME,'readonly');const req=tx.objectStore(STORE_NAME).get('main');req.onsuccess=()=>resolve(req.result?.value || null);req.onerror=()=>reject(req.error);}); }
  function dbSave(options={}){
    if(activeDatabaseUid&&!options.allowSessionSetup&&!sessionAllowedForCurrentTab())return Promise.reject(new Error('نشست کاربر فعال نیست؛ ذخیره متوقف شد.'));
    const touch=options.touch!==false, queue=options.queue!==false; if(touch&&data&&!suppressCloudSync){for(const workspace of data.workspaces)reconcileDeletedStock(workspace);data._meta={...(data._meta||{}),updatedAt:Math.max(Date.now(),Number(data._meta?.updatedAt||0)+1)};} return new Promise((resolve,reject)=>{if(!db){reject(new Error('پایگاه داده فعال نیست.'));return;}const tx=db.transaction(STORE_NAME,'readwrite');tx.objectStore(STORE_NAME).put({key:'main',value:data});tx.oncomplete=()=>{resolve();if(queue&&!suppressCloudSync&&cloudSyncReady)scheduleCloudSync();};tx.onerror=()=>reject(tx.error);});
  }
  function safeLocalGet(key){try{return localStorage.getItem(key)||'';}catch(_){return '';}}
  function safeLocalSet(key,value){try{localStorage.setItem(key,String(value));}catch(err){console.warn('Local session cache unavailable:',err);}}
  function safeLocalRemove(key){try{localStorage.removeItem(key);}catch(_){}}
  function parseLogoutSignal(raw){try{return raw?JSON.parse(raw):null;}catch(_){return null;}}
  function processLogoutSignal(raw){
    if(!raw||raw===lastSeenLogoutSignal)return false;
    lastSeenLogoutSignal=raw;
    const signal=parseLogoutSignal(raw);
    if(signal?.type==='logout'&&signal.uid&&signal.uid===accessUid){
      const oldUid=signal.uid;
      clearAuthorizedUid(oldUid);cloudUser=null;
      window.DHCloud?.clearSession?.();
      lockApplication('signed-out',{clearCache:true,clearIdentity:true,uid:oldUid}).catch(err=>console.error('Cross-tab logout:',err));
      return true;
    }
    return false;
  }
  function sessionAllowedForCurrentTab(){
    if(!accessGranted||!accessUid||!data||!db||activeDatabaseUid!==accessUid)return false;
    const raw=safeLocalGet(LOGOUT_SIGNAL_KEY);
    if(raw&&raw!==lastSeenLogoutSignal&&processLogoutSignal(raw))return false;
    if(!raw)lastSeenLogoutSignal='';
    return accessGranted&&!!data&&!!db&&activeDatabaseUid===accessUid;
  }
  function publishCrossTabLogout(uid){
    if(!uid)return;
    const raw=JSON.stringify({type:'logout',uid,at:Date.now(),nonce:id()});
    lastSeenLogoutSignal=raw;safeLocalSet(LOGOUT_SIGNAL_KEY,raw);
    try{logoutChannel?.postMessage(raw);}catch(err){console.warn('BroadcastChannel logout:',err);}
  }
  function initializeCrossTabLogout(){
    lastSeenLogoutSignal=safeLocalGet(LOGOUT_SIGNAL_KEY);
    try{if('BroadcastChannel' in window){logoutChannel=new BroadcastChannel('daftar-hesab-auth');logoutChannel.onmessage=e=>processLogoutSignal(e.data);}}catch(err){console.warn('BroadcastChannel unavailable:',err);}
    window.addEventListener('storage',e=>{if(e.key===LOGOUT_SIGNAL_KEY&&e.newValue)processLogoutSignal(e.newValue);});
  }
  function userDbName(uid){return `${DB_NAME}-${String(uid).replace(/[^a-zA-Z0-9_-]/g,'_')}`;}
  function readMainFrom(database){return new Promise((resolve,reject)=>{const tx=database.transaction(STORE_NAME,'readonly'),req=tx.objectStore(STORE_NAME).get('main');req.onsuccess=()=>resolve(req.result?.value||null);req.onerror=()=>reject(req.error);});}
  async function openUserDatabase(uid){
    const requestEpoch=syncEpoch, databaseName=userDbName(uid);
    if(db){try{db.close();}catch(_){}db=null;}
    activeDatabaseUid=null;
    const targetDb=await openDb(databaseName);
    const stillCurrent=()=>syncEpoch===requestEpoch&&accessUid===uid;
    if(!stillCurrent()){targetDb.close();return false;}
    db=targetDb;
    data=await readMainFrom(targetDb);
    if(!stillCurrent()||db!==targetDb){targetDb.close();if(db===targetDb){db=null;data=null;}return false;}
    let markLegacyMigration=false;
    if(!window.DHCloud?.restrictedGuest?.()&&!safeLocalGet(LEGACY_MIGRATION_KEY)){
      if(data&&Array.isArray(data.workspaces)&&data.workspaces.length){
        // اگر این UID از قبل پایگاه داده اختصاصی دارد، داده قدیمی را به حساب بعدی منتقل نکن.
        markLegacyMigration=true;
      }else{
        let legacy=null,oldDb=null;
        try{oldDb=await openDb(DB_NAME);legacy=await readMainFrom(oldDb);}catch(err){console.warn('Legacy database migration check:',err);}finally{try{oldDb?.close();}catch(_){}}
        if(!stillCurrent()||db!==targetDb){targetDb.close();if(db===targetDb){db=null;data=null;}return false;}
        if(legacy&&Array.isArray(legacy.workspaces)&&legacy.workspaces.length){
          if(!hasBusinessData(legacy)||confirm('اطلاعات محلی نسخه قبلی پیدا شد. آیا این اطلاعات به حساب فعلی شما منتقل شود؟ این انتقال فقط یک بار روی این دستگاه انجام می‌شود.'))data=legacy;
        }
        // حتی اگر کاربر انتقال را نپذیرد، این داده‌های قدیمی به UID دیگری منتقل نمی‌شوند.
        markLegacyMigration=true;
      }
    }
    if(!stillCurrent()||db!==targetDb){targetDb.close();if(db===targetDb){db=null;data=null;}return false;}
    if(!data||!Array.isArray(data.workspaces)||!data.workspaces.length){
      const w=newWorkspace();data={activeWorkspaceId:w.id,workspaces:[w],_meta:{updatedAt:Date.now(),lastSyncedCloudUpdatedAt:null}};
    }
    data.workspaces=data.workspaces.map(cleanWorkspace);
    if(!data.workspaces.some(w=>w.id===data.activeWorkspaceId))data.activeWorkspaceId=data.workspaces[0].id;
    data._meta={...(data._meta||{}),updatedAt:Number(data._meta?.updatedAt||Date.now()),lastSyncedCloudUpdatedAt:data._meta?.lastSyncedCloudUpdatedAt||null};
    try{await dbSave({touch:false,queue:false,allowSessionSetup:true});}catch(err){if(!stillCurrent()||db!==targetDb)return false;throw err;}
    if(!stillCurrent()||db!==targetDb)return false;
    activeDatabaseUid=uid;
    if(markLegacyMigration&&!safeLocalGet(LEGACY_MIGRATION_KEY))safeLocalSet(LEGACY_MIGRATION_KEY,uid);
    return true;
  }
  function cachedAuthorizedUid(){return safeLocalGet(AUTH_CACHE_KEY);}
  function cacheAuthorizedUid(uid){safeLocalSet(AUTH_CACHE_KEY,uid);}
  function clearAuthorizedUid(uid=''){if(!uid||cachedAuthorizedUid()===uid)safeLocalRemove(AUTH_CACHE_KEY);}
  function showAccessGate(mode='login',opts={}){
    const gate=$('#access-gate'),content=$('#access-gate-content'),uid=opts.uid||cloudUser?.uid||accessUid||'';
    let title='دفتر حساب',message='برای شروع، برنامه یک دوره آزمایشی ۲۰ روزه را روی همین مرورگر فعال می‌کند. در این مدت نیازی به ورود Google نیست.';
    if(mode==='checking'){title='در حال بررسی ورود قبلی شما';message='در حال بازیابی نشست قبلی و بررسی مجوز دسترسی هستیم. نیازی به ورود دوباره نیست.';}
    else if(mode==='not-authorized'){title='مجوز برنامه لازم است';message='دوره آزمایشی پایان یافته یا مدیر دسترسی را غیرفعال کرده است. حساب Google را متصل کنید و درخواست مجوز بفرستید.';}
    else if(mode==='revoked'){title='دسترسی برنامه غیرفعال شده';message='این حساب مجوز ورود ندارد . اطلاعات محلی حذف نشده‌اند، اما تا زمان فعال‌سازی دوباره، ورود به محیط برنامه و بازیابی فایل پشتیبان امکان‌پذیر نیست.';}
    else if(mode==='network'){title='ارتباط با سرویس ابری برقرار نشد';message=opts.message||'ارتباط با سرویس برنامه یا ورود Google قطع شد. اتصال اینترنت، VPN یا DNS دستگاه را بررسی کنید و دوباره تلاش کنید.';}
    else if(mode==='rules-error'){title='خطا در دسترسی فضای ابری';message='سرویس Cloudflare نتوانست اطلاعات این حساب را بخواند. کمی بعد دوباره تلاش کنید.';}
    else if(mode==='config'){title='تنظیمات سرویس برنامه ناقص است';message='تنظیمات ورود Google یا سرویس ابری کامل نشده است.';}
    else if(mode==='signed-out'){title='برای ادامه وارد شوید';message='از حساب قبلی خارج شده‌اید. برای استفاده از اطلاعات محلی همین حساب یا دریافت اطلاعات ابری، دوباره با همان حساب وارد شوید.';}
    if(opts.message)message=opts.message;
    const uidHtml=uid?`<div class="access-gate-uid">UID: ${escapeHtml(uid)}</div><button class="btn outline full" data-action="gate-copy-uid">کپی شناسه کاربری</button>`:'';
    const retry=mode==='not-authorized'||mode==='rules-error'?`<button class="btn full" data-action="gate-retry">بررسی دوباره مجوز</button>`:'';
    const request=['revoked','not-authorized'].includes(mode)&&cloudUser&&!cloudUser.isAnonymous?`<button class="btn secondary full" data-action="request-manager-access">ارسال درخواست مجوز دائمی استفاده از برنامه</button>`:'';
    const signout=(cloudUser&&!cloudUser.isAnonymous)?`<button class="btn outline full" data-action="gate-signout">خروج و انتخاب حساب دیگر</button>`:'';
    const googleButtonLabel=mode==='network'?'تلاش دوباره با Google':'ورود با حساب گوگل';
    const retryHint=mode==='network'?'<p class="tiny muted" style="margin:8px 0 0;line-height:1.9">اگر ابتدا بدون VPN خطا گرفتید، VPN را روشن کنید و همین دکمه را دوباره بزنید؛ نیازی به تازه‌سازی صفحه یا بستن برنامه نیست.</p>':'';
    const guestButton=window.DHCloud?.newGuest&&['signed-out','login','not-authorized','revoked'].includes(mode)?'<button class="btn secondary full" data-action="gate-guest">ورود با حساب مهمان جدید</button>':'';
    content.innerHTML=`<div class="access-gate-mark">د</div><h1 class="access-gate-title">${title}</h1><p class="access-gate-subtitle">مدیریت فروش، حساب طرف حساب‌ها و انبار</p><div class="access-gate-message">${escapeHtml(message)}</div>${uidHtml}<div class="access-gate-actions">${mode==='network'?'<button class="btn outline full" data-action="gate-back">بازگشت</button>':''}${retry}${guestButton}<button class="btn full" data-action="gate-login-google">${googleButtonLabel}</button>${request}${retryHint}${signout}</div><div class="access-gate-contact">توسعه‌دهنده: سعید · پشتیبانی: <a href="https://t.me/SS73_z" target="_blank" rel="noopener">@SS73_z</a></div>`;
    if(['signed-out','login'].includes(mode))content.innerHTML='<h1>برای ادامه وارد شوید</h1><div class="access-gate-actions">'+guestButton+'<button class="btn full" data-action="gate-login-google">ورود با حساب گوگل</button></div>';
    $('#app').hidden=true;gate.hidden=false;
  }
  function showAuthorizedApp(){if(!accessUid||activeDatabaseUid!==accessUid||!data||!db)return;accessGranted=true;$('#access-gate').hidden=true;$('#app').hidden=false;clearTimeout(entitlementTimer);const entitlement=window.DHCloud?.getEntitlement?.()||{};if(entitlement.trialActive&&Number(entitlement.trialEndsAt)>Date.now())entitlementTimer=setTimeout(()=>retryAuthorization(),Math.min(2147483000,Number(entitlement.trialEndsAt)-Date.now()+1000));render();}
  function isNetworkError(err){const code=String(err?.code||'');const msg=String(err?.message||'').toLowerCase();return !navigator.onLine||['auth/network-request-failed','unavailable','deadline-exceeded','network-request-failed','functions/unavailable','functions/deadline-exceeded'].includes(code)||msg.includes('failed to fetch')||msg.includes('networkerror')||msg.includes('load failed');}
  function authErrorMessage(err){
    const code=String(err?.code||'');
    if(code==='auth/network-request-failed'||isNetworkError(err))return 'ارتباط با Google یا سرویس برنامه برقرار نشد. اتصال اینترنت، VPN یا DNS دستگاه را بررسی کنید و دوباره تلاش کنید.';
    if(code==='auth/unauthorized-domain')return 'دامنهٔ برنامه در تنظیمات OAuth گوگل مجاز نشده است.';
    if(code==='auth/popup-blocked'||code==='auth/popup-closed-by-user')return 'پنجره ورود گوگل بسته یا مسدود شد. اجازه بازشدن پنجره‌های ورود را در مرورگر فعال کنید و دوباره تلاش کنید.';
    return err?.message||'خطای نامشخص در ورود رخ داد.';
  }
  async function stopAccessWatch(){if(accessWatchUnsubscribe){try{accessWatchUnsubscribe();}catch(_){}accessWatchUnsubscribe=null;}}
  function startAccessWatch(uid){
    if(!window.DHCloud?.watchAccess||!uid)return;
    stopAccessWatch();
    accessWatchUnsubscribe=window.DHCloud.watchAccess(allowed=>{
      if(allowed){if(!accessGranted&&cloudUser?.uid===uid)authorizeCurrentUser(cloudUser,{fromWatcher:true}).catch(console.error);}
      else if(accessGranted&&accessUid===uid)lockApplication('revoked',{clearCache:true,uid}).then(()=>startAccessWatch(uid));
    },err=>{console.warn('Access watch error:',err);if(err?.code==='permission-denied'&&accessGranted)lockApplication('rules-error',{clearCache:false,uid});});
  }
  async function lockApplication(mode='login',opts={}){
    $('#app').inert=false;pendingInvoiceModal=null;document.querySelectorAll('dialog.decision').forEach(x=>x.close(''));
    accessGranted=false;offlineSession=false;cloudSyncReady=false;cloudSyncBusy=false;syncEpoch++;clearTimeout(cloudSyncTimer);clearTimeout(entitlementTimer);await stopAccessWatch();
    if(opts.clearCache)clearAuthorizedUid(opts.uid||accessUid||cloudUser?.uid||'');
    // مودال‌ها بیرون از #app هستند؛ هنگام لغو مجوز باید آن‌ها هم فوراً بسته شوند.
    drillRows=[];$('#modal-root').innerHTML='';$('#toast-root').innerHTML='';closeJalaliCalendar();
    $('#main').replaceChildren();phrasePaused=phraseEditMode=phraseCatalogReturn=false;phraseCatalogRecords.clear();phraseEditTarget=null;document.body.classList.remove('phrase-edit-mode');
    if(db){try{db.close();}catch(_){}}db=null;activeDatabaseUid=null;data=null;page='dashboard';pageStack=[];
    if(opts.clearIdentity)accessUid=null;else if(opts.uid)accessUid=opts.uid;
    showAccessGate(mode,{uid:opts.clearIdentity?'':(opts.uid||cloudUser?.uid||accessUid||''),message:opts.message});
  }
  function describeVersion(label,value,revision){
    const spaces=value?.workspaces||[],count=k=>fmt(sum(spaces.map(w=>w[k]?.length||0)))
    const stamp=revision?new Date(revision).toLocaleString('fa-IR'):'نامشخص'
    return label+' — '+stamp+'\n'+spaces.map(w=>w.name).join('، ')+'\n'+count('customers')+' طرف حساب، '+count('products')+' کالا، '+count('invoices')+' فاکتور، '+count('payments')+' دریافت، '+count('expenses')+' هزینه'
  }
  async function pickVersion(local,remote,guest){
    const title=guest?'اطلاعات مهمان این مرورگر قبل از ورود':'اطلاعات این دستگاه'
    return choose('کدام اطلاعات برای '+(cloudUser?.email||'این حساب')+' استفاده شود؟\nنسخهٔ انتخابی روی این دستگاه و فضای ابری یکسان می‌شود. دو نسخه با هم ترکیب نمی‌شوند. از نسخهٔ کنارگذاشته‌شده پشتیبان محلی می‌گیریم.\n\n'+
      describeVersion(title,local,local._meta?.updatedAt)+'\n\n'+describeVersion('اطلاعات حساب در فضای ابری',remote.data,remote.updatedAt),
      [['device','ادامه با '+title],['cloud','ادامه با اطلاعات قبلی حساب گوگل']])
  }
  function guestUidHere(){
    try{
      const uid=JSON.parse(safeLocalGet('dh.pagesTrial')||'null')?.uid
      return /^guest:[a-f0-9-]{36}$/i.test(uid)?uid:''
    }catch{return ''}
  }
  async function guestSnapshot(uid){
    if(!uid||uid!==guestUidHere())return null
    const source=await openDb(userDbName(uid))
    try{return await readMainFrom(source)}finally{source.close()}
  }
  async function selectGuestVersion(remote,manual){
    const uid=manual?guestUidHere():window.DHCloud.getPendingTrialUid()
    if(!uid||cloudUser?.isAnonymous)return false
    const owner=accessUid,epoch=syncEpoch,source=data,rev=source._meta.updatedAt
    const current=()=>epoch===syncEpoch&&sessionAllowedForCurrentTab()&&accessUid===owner&&window.DHCloud.currentUser()?.uid===owner&&data===source&&data._meta.updatedAt===rev
    const guest=await guestSnapshot(uid)
    if(!current())return true
    const mark='dh.chosen.'+owner+'.'+uid
    if(!hasBusinessData(guest)||(!manual&&guest._meta?.updatedAt&&safeLocalGet(mark)===String(guest._meta.updatedAt))){
      window.DHCloud.clearPendingTrialUid()
      if(manual)toast('نسخهٔ مهمان دارای اطلاعات در این مرورگر پیدا نشد.')
      return manual
    }
    cloudSyncReady=false;cloudStatus='paused';clearTimeout(cloudSyncTimer)
    const hasCloud=!!remote?.data
    let choice
    if(hasCloud)choice=await pickVersion(guest,remote,true)
    else if(hasBusinessData(source))choice=await choose('هنوز نسخهٔ ابری ثبت نشده است. کدام نسخه در حساب ذخیره شود؟\n'+describeVersion('مهمان این مرورگر',guest,guest._meta?.updatedAt)+'\n'+describeVersion('نسخهٔ محلی حساب',source,rev),[['device','اطلاعات مهمان این مرورگر'],['account','اطلاعات محلی همین حساب']])
    else choice='device'
    if(!choice||!current()){if(current())toast('هنوز نسخه‌ای انتخاب نشده است. از بخش بیشتر، همگام‌سازی را ادامه دهید.');return true}
    const latest=await window.DHCloud.loadSnapshot()
    const fresh=await guestSnapshot(uid)
    if(!current()||latest?.updatedAt!==remote?.updatedAt||fresh?._meta?.updatedAt!==guest._meta?.updatedAt){
      toast('یکی از نسخه‌ها تغییر کرده است. دوباره همگام‌سازی کنید.');return true
    }
    if(hasBusinessData(source))await checkpoint('account',source)
    await checkpoint('conflict',choice==='device'?(remote?.data||source):guest)
    if(!current())return true
    if(choice==='cloud')await applyCloudData(remote)
    else if(choice==='account')await uploadCloudData()
    else {
      const version=structuredClone(guest)
      version._meta={...version._meta,lastSyncedCloudUpdatedAt:remote?.updatedAt||null}
      const saved=await writeSnapshot(version)
      if(!current())return true
      await applyCloudData({data:version,updatedAt:saved})
    }
    if(epoch!==syncEpoch||!sessionAllowedForCurrentTab()||owner!==accessUid)return true
    safeLocalSet(mark,String(guest._meta?.updatedAt||''))
    window.DHCloud.clearPendingTrialUid()
    cloudSyncReady=true;cloudStatus='synced'
    toast(choice==='device'?'اطلاعات مهمان مرورگر در حساب ذخیره شد.':'اطلاعات حساب انتخاب و همگام شد.')
    return true
  }
  async function writeSnapshot(value){
    const stamp=Math.max(Date.now(),Number(value._meta?.lastSyncedCloudUpdatedAt||0)+1)
    const saved=await window.DHCloud.saveSnapshot(value,stamp)
    if(!saved?.saved||!Number.isSafeInteger(saved.updatedAt))throw Error('ذخیرهٔ ابری تأیید نشد.')
    return saved.updatedAt
  }

  async function authorizeCurrentUser(user,opts={}){
    if(!user?.uid)return false;
    if(authTransitionPromise){
      if(authTransitionUid===user.uid)return authTransitionPromise;
      try{await authTransitionPromise;}catch(_){}
    }
    const attemptEpoch=syncEpoch, logoutMarkerAtStart=safeLocalGet(LOGOUT_SIGNAL_KEY);
    const operation=(async()=>{
      cloudUser=user;accessUid=user.uid;
      try{
        const allowed=await window.DHCloud.checkAccess();
        if(attemptEpoch!==syncEpoch||accessUid!==user.uid||window.DHCloud.currentUser()?.uid!==user.uid)return false;
        if(safeLocalGet(LOGOUT_SIGNAL_KEY)!==logoutMarkerAtStart){await lockApplication('signed-out',{clearCache:true,clearIdentity:true,uid:user.uid});return false;}
        if(!allowed){await stopAccessWatch();await lockApplication('not-authorized',{clearCache:true,uid:user.uid});cloudUser=user;accessUid=user.uid;startAccessWatch(user.uid);return false;}
        lastSeenLogoutSignal=safeLocalGet(LOGOUT_SIGNAL_KEY);
        const entitlement=window.DHCloud.getEntitlement?.()||{};
        if(entitlement.trialActive){safeLocalSet(TRIAL_UID_KEY,user.uid);clearAuthorizedUid(user.uid);}
        else{cacheAuthorizedUid(user.uid);safeLocalRemove(TRIAL_UID_KEY);}

        const opened=await openUserDatabase(user.uid);
        if(!opened||attemptEpoch!==syncEpoch||accessUid!==user.uid)return false;
        offlineSession=false;cloudStatus='checking';showAuthorizedApp();
        startAccessWatch(user.uid);
        await syncWithCloud({startup:true,firstLogin:!!opts.firstLogin});
        if(accessGranted&&accessUid===user.uid&&!window.DHCloud.restrictedGuest?.())maybeShowPrintSetupTip();
        return accessGranted&&accessUid===user.uid;
      }catch(err){
        if(attemptEpoch!==syncEpoch||accessUid!==user.uid)return false;
        console.error('Authorization check failed:',err);
        if(isNetworkError(err)&&(cachedAuthorizedUid()===user.uid||window.DHCloud.hasCachedTrialAccess?.(user.uid))){
          const opened=await openUserDatabase(user.uid);if(!opened||attemptEpoch!==syncEpoch||accessUid!==user.uid)return false;
          offlineSession=true;cloudSyncReady=false;cloudStatus='offline';showAuthorizedApp();startAccessWatch(user.uid);return true;
        }
        const mode=String(err?.code||'')==='permission-denied'?'rules-error':(isNetworkError(err)?'network':'rules-error');
        await lockApplication(mode,{clearCache:false,uid:user.uid,message:authErrorMessage(err)});cloudUser=user;accessUid=user.uid;startAccessWatch(user.uid);return false;
      }
    })();
    authTransitionPromise=operation;authTransitionUid=user.uid;
    try{return await operation;}finally{if(authTransitionPromise===operation){authTransitionPromise=null;authTransitionUid=null;}}
  }
  async function unlockOffline(uid){
    if(!uid)return false;
    accessUid=uid;cloudUser=window.DHCloud?.currentUser?.()||{uid,email:''};
    const opened=await openUserDatabase(uid);if(!opened||accessUid!==uid)return false;
    offlineSession=true;cloudSyncReady=false;cloudStatus='offline';showAuthorizedApp();return true;
  }
  async function reconnectAndRevalidate(){
    if(leaving||manualLoginInProgress||authTransitionPromise||!navigator.onLine)return;
    if(reconnectPromise)return reconnectPromise;
    const operation=(async()=>{
      try{
        if(!window.DHCloud?.isConfigured())return;
        const state=await window.DHCloud.initialize();authReady=true;
        if(!state.user){
          if(state.authError&&isNetworkError(state.authError)&&cachedAuthorizedUid()){
            await unlockOffline(cachedAuthorizedUid());
            return;
          }
          await lockApplication('signed-out',{clearCache:true,uid:accessUid});cloudUser=null;return;
        }
        cloudUser=state.user;
        if(!accessUid||state.user.uid!==accessUid){
          if(accessUid&&state.user.uid!==accessUid){clearAuthorizedUid(accessUid);await lockApplication('login',{clearIdentity:true,uid:accessUid});}
          await authorizeCurrentUser(state.user,{startup:true});
          return;
        }
        const allowed=await window.DHCloud.checkAccess();
        if(!allowed){await lockApplication('revoked',{clearCache:true,uid:state.user.uid});cloudUser=state.user;startAccessWatch(state.user.uid);return;}
        const entitlement=window.DHCloud.getEntitlement?.()||{};
        if(entitlement.trialActive){safeLocalSet(TRIAL_UID_KEY,state.user.uid);clearAuthorizedUid(state.user.uid);}
        else{cacheAuthorizedUid(state.user.uid);safeLocalRemove(TRIAL_UID_KEY);}
        if(!accessGranted){const opened=await openUserDatabase(state.user.uid);if(!opened||accessUid!==state.user.uid)return;}
        offlineSession=false;showAuthorizedApp();startAccessWatch(state.user.uid);
        await syncWithCloud({startup:true});
      }catch(err){
        console.warn('Reconnect validation failed:',err);
        if(!accessGranted&&cachedAuthorizedUid()&&isNetworkError(err))await unlockOffline(cachedAuthorizedUid());
        else if(accessGranted&&isNetworkError(err)){offlineSession=true;cloudStatus='offline';if(page==='backup')render();}
        else if(accessGranted&&String(err?.code||'')==='permission-denied')await lockApplication('rules-error',{clearCache:false,uid:accessUid});
      }
    })();
    reconnectPromise=operation;
    try{return await operation;}finally{if(reconnectPromise===operation)reconnectPromise=null;}
  }
  function newWorkspace(name='کسب‌وکار من'){
    return {id:id(),name,currency:'تومان',createdAt:today(),categories:structuredClone(DEFAULT_CATEGORIES),customers:[],products:[],invoices:[],payments:[],expenses:[],adjustments:[],stockMovements:[],allowNegativeStock:false,inventorySort:'high',nextInvoiceNumber:1,invoiceProfile:{storeName:'',address:'',sellerStamp:'',sellerSignature:'',logo:'',stamp:'',paymentInfo:''},printSetupTipDismissed:false};
  }
  function activeWs(){ return data?.workspaces?.find(w=>w.id===data.activeWorkspaceId) || data?.workspaces?.[0] || null; }
  function cleanWorkspace(ws){
    const result={...newWorkspace(ws.name || 'کسب‌وکار من'),...ws};
    for(const k of ['categories','customers','products','invoices','payments','expenses','adjustments','stockMovements']) if(!Array.isArray(result[k])) result[k]=[];
    if(typeof result.allowNegativeStock!=='boolean') result.allowNegativeStock=false;
    if(!['high','low','name'].includes(result.inventorySort))result.inventorySort='high';
    result.products=result.products.map(p=>({...p,baseUnit:p.baseUnit||p.unit||'عدد',units:Array.isArray(p.units)&&p.units.length?p.units:[{name:p.unit||'عدد',factor:1}]}));
    if(!result.currency) result.currency='تومان';
    result.invoiceProfile={storeName:'',address:'',sellerStamp:'',sellerSignature:'',logo:'',stamp:'',paymentInfo:'',...(result.invoiceProfile||{})};
    if(typeof result.printSetupTipDismissed!=='boolean')result.printSetupTipDismissed=false;
    if(!result.nextInvoiceNumber) result.nextInvoiceNumber=result.invoices.length+1;
    return result;
  }
  function saveAndRender(){ if(!sessionAllowedForCurrentTab()){toast('نشست فعال نیست؛ برای ادامه دوباره وارد شوید.');return;}const epoch=syncEpoch;dbSave().then(()=>{if(epoch===syncEpoch&&sessionAllowedForCurrentTab())render();}).catch(err=>{console.error(err);if(accessGranted)toast('ذخیره اطلاعات با خطا روبه‌رو شد. از اطلاعات پشتیبان بگیرید.');}); }
  function toast(message){
    const root=$('#toast-root')
    root.innerHTML=`<div class="toast">${escapeHtml(message)}</div>`
    const notice=root.firstElementChild
    setTimeout(()=>notice.remove(),3500)
  }
  function setPage(next,opts={}){ if(!sessionAllowedForCurrentTab())return; if(next!==page&&!opts.fromPop){pageStack.push({page,selectedCustomerId});try{history.pushState({dhPage:true},'',`#${next}`);}catch(_){}} page=next;currentSearch='';render();window.scrollTo({top:0,behavior:'smooth'}); }
  function goBack(){ if(calendarState){closeJalaliCalendar();return;} if(pendingInvoiceModal){resumeInvoiceModal();return;} if($('#modal-root').innerHTML.trim()){closeModal();return;} if(pageStack.length&&history.state?.dhPage){history.back();return;} if(pageStack.length){const prev=pageStack.pop();page=prev.page;selectedCustomerId=prev.selectedCustomerId;render();return;} if(page!=='dashboard'){page='dashboard';selectedCustomerId=null;render();return;} toast('در صفحه اصلی هستید.'); }
  window.addEventListener('popstate',()=>{if(pendingInvoiceModal){resumeInvoiceModal();return;}if($('#modal-root').innerHTML.trim()){closeModal();return;}if(pageStack.length){const prev=pageStack.pop();page=prev.page;selectedCustomerId=prev.selectedCustomerId;}else{page='dashboard';selectedCustomerId=null;}render();});
  function customerById(customerId){return activeWs().customers.find(c=>c.id===customerId);}
  function productById(productId){return activeWs().products.find(p=>p.id===productId);}
  function productUnits(product){
    if(!product) return [];
    const base=product.baseUnit||product.unit||'عدد';
    const all=[{name:base,factor:1},...(Array.isArray(product.units)?product.units:[])];
    // Older records stored a conversion relative to another unit. Rebuild the
    // base-unit factor from parentUnit/parentFactor when those fields exist.
    const rows=new Map(all.filter(u=>u?.name&&u.name!==base).map(u=>[String(u.name),u]));
    const resolved=new Map([[base,1]]), resolving=new Set();
    function resolve(name){
      if(resolved.has(name))return resolved.get(name);
      if(resolving.has(name))return Number(rows.get(name)?.factor||1);
      const row=rows.get(name);if(!row)return 1;
      resolving.add(name);
      const parent=String(row.parentUnit||base),relative=Number(row.parentFactor||row.factor||1);
      const factor=parent===name?Number(row.factor||1):resolve(parent)*relative;
      resolving.delete(name);
      const safe=Number.isFinite(factor)&&factor>0?factor:Number(row.factor||1);
      resolved.set(name,safe);return safe;
    }
    const map=new Map();
    all.forEach(u=>{const name=String(u.name||'').trim(),factor=name===base?1:resolve(name);if(name&&factor>0&&!map.has(name))map.set(name,{...u,name,factor});});
    return [...map.values()];
  }
  function productStock(ws,productId,excludeInvoiceId=''){
    let total=0;
    for(const m of ws.stockMovements||[]) if(m.productId===productId) total+=(m.type==='in'?1:-1)*Number(m.baseQty||0);
    for(const inv of ws.invoices||[]){
      if(!inv.stockApplied||inv.id===excludeInvoiceId)continue;
      for(const item of inv.items||[]) if(!item.service&&item.productId===productId) total+=(purchase(inv)?1:-1)*Number(item.baseQty??(Number(item.qty||0)*Number(item.unitFactor||1)));
    }
    return total;
  }
  function stockBreakdown(product,total){
    if(Math.abs(total)<0.000001)return '۰';
    if(total<0)return `${fmt(total)} ${escapeHtml(product.baseUnit||product.unit||'عدد')} (کسری)`;
    let remaining=total;const parts=[];
    const units=productUnits(product).sort((a,b)=>b.factor-a.factor);
    for(const unit of units){if(unit.factor<=1)continue;const count=Math.floor((remaining+1e-8)/unit.factor);if(count>0){parts.push(`${fmt(count)} ${escapeHtml(unit.name)}`);remaining-=count*unit.factor;}}
    if(remaining>0.000001)parts.push(`${fmt(remaining)} ${escapeHtml(product.baseUnit||product.unit||'عدد')}`);
    return parts.join(' و ')||`۰ ${escapeHtml(product.baseUnit||product.unit||'عدد')}`;
  }
  function purchase(i){return i?.kind==='purchase'}
  function invoiceTitle(i){return purchase(i)?'فاکتور خرید':'فاکتور فروش'}
  function invoiceEffect(i){return (purchase(i)?-1:1)*num(i.total)}
  function invoicePrice(p,factor=1){const value=modalMode?.purchase?p.costPrice:p.price;return value==null?'':num(value)*factor}
  function purchaseExpenses(ws){
    return ws.invoices.filter(purchase).map(i=>({...i,amount:i.total,title:invoiceTitle(i)+' '+i.number+' از '+(customerById(i.customerId)?.name||''),category:'خرید کالا',method:'خرید',note:i.notes}))
  }
  function safeRemoval(removed,next){
    const ws=activeWs()
    if(!next&&removed.some(i=>i&&linkedPaid(i.id)>0)){toast('ابتدا پرداخت مرتبط را بررسی و حذف کنید.');return false}
    if(ws.allowNegativeStock)return true
    const changes=new Map()
    for(const i of [...removed,next]){
      if(!i?.stockApplied)continue
      for(const x of i.items)if(!x.service){
        const delta=(i===next?1:-1)*(purchase(i)?1:-1)*num(x.baseQty??x.qty*(x.unitFactor||1))
        changes.set(x.productId,(changes.get(x.productId)||0)+delta)
      }
    }
    for(const [pid,d] of changes)if(d<0&&!productById(pid)?.deletedOn&&productStock(ws,pid)+d< -1e-8){
      toast('این تغییر باعث کسری موجودی '+productById(pid)?.name+' می‌شود.');return false
    }
    return true
  }
  function namedBalance(v,c){return v?money(Math.abs(v))+(v>0?' طلب من از ':' بدهی من به ')+c.name:'تسویه با '+c.name}
  function effectText(t,c){
    const v=money(Math.abs(t.amount))
    if(t.type==='payment')return 'از '+c.name+' '+v+' وجه دریافت شد'
    if(t.kind==='payout')return 'به '+c.name+' '+v+' پرداخت شد'
    if(t.type==='invoice')return namedBalance(t.amount,c)+' بابت '+t.title
    if(t.type==='opening')return !t.amount?'از ابتدا با '+c.name+' تسویه بودم':v+(t.amount>0?' از '+c.name+' طلبکار شدم':' به '+c.name+' بدهکار شدم')+' بابت مانده حساب از ابتدا'
    return v+(t.amount>0?' افزایش طلب یا کاهش بدهی من در حساب با ':' کاهش طلب یا افزایش بدهی من در حساب با ')+c.name
  }
  function invoiceSummary(i){
    const result=[],c=customerById(i.customerId)
    if(c&&!purchase(i)){
      const row=ledger(c).find(t=>t.type==='invoice'&&t.id===i.id)
      const describe=v=>v?money(Math.abs(v))+(v>0?' بدهکار هستید.':' طلبکار هستید.'):'حساب شما تسویه است.'
      if(row)result.push('مانده حساب شما بلافاصله قبل از این فاکتور در تاریخ '+dateFa(i.date)+' — '+describe(row.balance-row.amount),'مانده حساب شما بلافاصله پس از ثبت این فاکتور — '+describe(row.balance))
    }
    if(i.settleDate)result.push('موعد تسویه '+dateFa(i.settleDate)+' ساعت '+i.settleTime)
    return result
  }
  function groupMoney(input){
    const raw=input.value,plain=raw.replace(/[٬,]/g,'')
    if(!/^[۰-۹٠-٩0-9]*([٫.][۰-۹٠-٩0-9]*)?$/.test(plain))return
    const grouped=plain.replace(/^[۰-۹٠-٩0-9]+/,v=>v.replace(/.(?=(?:.{3})+$)/g,'$&٬'))
    if(grouped===raw)return
    const caret=raw.slice(0,input.selectionStart).replace(/[٬,]/g,'').length
    input.value=grouped
    if(document.activeElement===input){
      let n=0,pos=0
      while(n<caret&&pos<grouped.length)if(grouped[pos++]!=='٬')n++
      input.setSelectionRange(pos,pos)
    }
  }
  function linkedPaid(key,skip){
    const w=activeWs()
    return sum([...w.adjustments,...w.payments].filter(x=>x.settlementId===key&&x.id!==skip).map(x=>x.amount))
  }
  function deadlineFields(x,optional){
    return `<div class="deadline card">${optional?`<label><input type="checkbox" name="withDeadline" ${x.settleDate?'checked':''}> تعیین موعد تسویه</label>`:''}
      <div class="form-grid deadline-dates" ${optional&&!x.settleDate?'hidden':''}>
      ${field('settleDate','تاریخ موعد تسویه',x.settleDate||x.date||today(),'date')}
      ${field('settleTime','ساعت موعد تسویه',x.settleTime||'09:00','time')}
      <label class="span-2"><input type="checkbox" name="muted" ${x.muted?'checked':''}> این مورد را یادآوری نکن</label></div></div>`
  }
  function setDeadline(obj,v,old){
    if(!v.withDeadline)return true
    const day=parseDateOrNotify(v.settleDate)
    if(!day||!v.settleTime){toast('تاریخ و ساعت موعد تسویه را مشخص کنید.');return false}
    if(day<obj.date){toast('موعد تسویه نمی‌تواند پیش از تاریخ ثبت باشد.');return false}
    Object.assign(obj,{settleDate:day,settleTime:v.settleTime,muted:!!v.muted})
    return true
  }
  function dueRows(){
    const w=activeWs(),rows=[]
    function push(source,payable,kind,title,amount){
      const check=kind==='check',day=check?source.dueDate||source.date:source.settleDate
      if(!day)return
      const time=(check?source.dueTime:source.settleTime)||'09:00'
      const name=title+' · '+(customerById(source.customerId)?.name||source.title||'')
      rows.push({source,side:payable?'payables':'receivables',name,kind,amount,day,time,when:day+'T'+time,done:check?!!source.cleared:amount<=1e-8})
    }
    for(const i of w.invoices)if(i.settleDate)push(i,purchase(i),'invoice',invoiceTitle(i)+' '+i.number,invoiceRemaining(i))
    for(const a of w.adjustments)if(a.kind==='due')push(a,a.type==='credit','due',a.reason,Math.max(0,a.amount-linkedPaid(a.id)))
    for(const x of [...w.payments,...w.expenses,...w.adjustments])if(x.method==='چک'){
      const pay=!w.payments.includes(x)
      push(x,pay,'check',(pay?'چک صادرشده':'چک دریافتی')+(x.reference?' '+x.reference:''),x.amount)
    }
    return rows.sort((a,b)=>a.when.localeCompare(b.when))
  }
  function dueDescription(x){
    return `<b>${escapeHtml(x.name)}</b><div class="row-sub">${dateFa(x.day)} · ساعت <bdi>${escapeHtml(x.time)}</bdi></div><strong class="${x.side==='payables'?'red':'green'}">${x.done?'تسویه شده':money(x.amount)}</strong>`
  }
  function settlementRows(w,key){
    return [...w.payments,...w.adjustments].filter(x=>x.settlementId===key)
  }
  async function changeDue(w,source,restore=false){
    if(source?.kind!=='due'||!sessionAllowedForCurrentTab())return
    const original=data,epoch=syncEpoch,revision=data._meta?.updatedAt
    const current=()=>epoch===syncEpoch&&data===original&&sessionAllowedForCurrentTab()&&activeWs()===w&&revision===data._meta?.updatedAt
    const person=customerById(source.customerId),pay=source.type==='credit'
    const linked=settlementRows(w,source.id)
    if(!person||linked.some(x=>x.customerId!==source.customerId||x.allocations?.length||
      (pay?x.kind!=='payout'||!w.adjustments.includes(x):!w.payments.includes(x)))){
      return toast('سندهای این مورد با طرف حساب یا نوع تسویه همخوانی ندارند. برای حفظ سوابق، تغییری انجام نشد.')
    }
    const label=pay?'بدهی':'طلب',side=pay?'پرداخت':'دریافت',name=person.name
    const title=label+(pay?' به ':' از ')+name+' بابت «'+source.reason+'»'
    const total=sum(linked.map(x=>num(x.amount))),remaining=num(source.amount)-total
    const before=customerBalance(person),after=before+(pay?remaining:-remaining)
    const impact='مانده حساب با '+name+' پیش از حذف کامل، '+balanceLabel(before)+'\nمانده پس از حذف کامل، '+balanceLabel(after)
    const checks=linked.filter(x=>x.method==='چک')
    const warning=checks.length?'\n'+fmt(checks.length)+' چک مرتبط و یادآورهای آن‌ها نیز از برنامه پاک می‌شوند. حذف در برنامه چک بانکی را باطل نمی‌کند.':''
    let action='restore'
    if(!restore){
      const lines=linked.map((x,i)=>fmt(i+1)+'٫ '+side+' '+money(x.amount)+' در '+dateFa(x.date)+' · '+(x.method||'')+
        (x.reference?' · شماره '+x.reference:'')+(x.method==='چک'&&x.dueDate?' · سررسید '+dateFa(x.dueDate):''))
      const message=[title+' در '+dateFa(source.date),'مبلغ اولیه '+money(source.amount),
        ...lines,linked.length?'جمع '+side+'‌ها '+money(total):'هنوز '+side+'ی ثبت نشده است.',
        'باقی‌مانده '+money(remaining),'',impact,
        'پنهان کردن، سوابق مالی و یادآورها را تغییر نمی‌دهد. حذف کامل، این '+label+' و '+(linked.length?'همهٔ '+side+'‌های بالا را':'سابقه‌اش را')+' پاک می‌کند.'+warning].join('\n')
      action=await choose(message,[['','انصراف'],source.hiddenFromList?['restore','برگرداندن به فهرست']:['hide','فقط پنهان کردن از فهرست'],['delete',linked.length?'حذف کامل همراه تسویه‌ها':'حذف کامل']])
      if(!action||!current())return
      if(action==='delete'){
        const question='آیا از حذف کامل '+title+' به مبلغ '+money(source.amount)+(linked.length?' و '+fmt(linked.length)+' '+side+' مرتبط به مجموع '+money(total):'')+' اطمینان دارید؟\n'+impact+warning+'\nاین کار قابل بازگشت نیست.'
        if(await choose(question,[['','انصراف'],['delete','تأیید حذف کامل']])!=='delete')return
      }
    }
    if(!current())return
    const next=structuredClone(data),target=next.workspaces.find(x=>x.id===w.id)
    if(action==='delete'){
      target.adjustments=target.adjustments.filter(x=>x.id!==source.id&&x.settlementId!==source.id)
      target.payments=target.payments.filter(x=>x.settlementId!==source.id)
    }else target.adjustments.find(x=>x.id===source.id).hiddenFromList=action==='hide'
    next._meta={...data._meta,updatedAt:Math.max(Date.now(),num(revision)+1)}
    // The source and its settlements share a single version-checked IndexedDB write.
    $('#app').inert=true
    try{
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(STORE_NAME,'readwrite'),store=tx.objectStore(STORE_NAME),get=store.get('main')
        get.onsuccess=()=>{
          if(!current()||get.result?.value?._meta?.updatedAt!==revision)return tx.abort()
          store.put({key:'main',value:next})
        }
        tx.oncomplete=resolve;tx.onabort=reject
      })
    }catch{if(current())toast('تغییری ثبت نشد. صفحه را تازه کنید و فضای ذخیره‌سازی را بررسی کنید.');return}
    finally{if(epoch===syncEpoch)$('#app').inert=false}
    if(!current())return
    data=next
    if(cloudSyncReady)scheduleCloudSync()
    render()
    toast(action==='hide'?'از فهرست پنهان شد. ماندهٔ حساب تغییر نکرد.':action==='restore'?'به فهرست برگشت.':label+(linked.length?' و تسویه‌های مرتبط':'')+' حذف شد.')
  }
  function hiddenDues(rows){
    if(!rows.length)return ''
    return `<details class="card hidden-dues"><summary>موارد پنهان‌شده (${fmt(rows.length)})</summary>
      ${rows.map(x=>`<div class="list-row"><div class="row-main">${dueDescription(x)}</div>
      <button class="btn secondary" data-action="restore-due" data-id="${escapeHtml(x.source.id)}">برگرداندن به فهرست</button></div>`).join('')}</details>`
  }
  function renderDues(){
    const pay=page==='payables',all=dueRows().filter(x=>x.side===page)
    const hidden=[],rows=[]
    for(const x of all)(x.kind==='due'&&x.source.hiddenFromList?hidden:rows).push(x)
    const label=pay?'بدهی':'طلب'
    return `${pageHead(pay?'لیست بدهی‌ها':'لیست طلب‌ها','فاکتورهای موعددار، چک‌ها و موارد دستی',button('ثبت '+label+' جدید','add-due',pay?'danger':''))}
    <div class="card"><label><input type="checkbox" id="system-alerts" ${systemEnabled()?'checked':''}> اعلان سیستمی روی این دستگاه</label>
    <p class="small">با باز شدن برنامه و هنگام کار، موعدها بررسی می‌شوند. اعلان به مجوز مرورگر نیاز دارد. مبلغ چک قبلاً در حساب ثبت شده است.</p></div>
    ${rows.map(x=>{
      const key=escapeHtml(x.source.id)
      const btn=(action,title)=>`<button class="text-link" data-action="${action}" data-id="${key}">${title}</button>`
      return `<article class="card due-row">${dueDescription(x)}
        ${!x.done?muteBox(x):''}
        <div class="actions">${x.kind==='check'?btn('check-clear',x.done?'لغو تسویه':'چک تسویه شد')+btn('open-check','ویرایش چک'):
        (x.kind==='invoice'?btn('view-invoice','نمایش فاکتور'):btn('edit-adjustment','ویرایش')+btn('delete-adjustment','حذف یا پنهان کردن'))+
        (!x.done?btn('settle-due',pay?'ثبت پرداخت':'ثبت دریافت'):'')}</div></article>`
    }).join('')||emptyBox('✓','موردی برای نمایش وجود ندارد')}${hiddenDues(hidden)}`
  }
  function muteBox(x){return `<label class="mute-box"><input type="checkbox" data-mute="${escapeHtml(x.source.id)}" ${x.source.muted?'checked':''}> این مورد را یادآوری نکن</label>`}
  function openDue(x={}){
    const pay=x.id?x.type==='credit':page==='payables'
    modalMode={kind:'due',id:x.id,pay}
    modal((x.id?'ویرایش ':'ثبت ')+(pay?'بدهی':'طلب'),`<form id="due-form"><div class="form-grid">
    ${selectField('customerId','طرف حساب',[{value:'',label:'انتخاب طرف حساب'},...activeWs().customers.map(c=>({value:c.id,label:c.name}))],x.customerId||'',true)}
    ${field('date','تاریخ ثبت',x.date||today(),'date') }${field('time','ساعت ثبت',x.time||currentTime(),'time',{required:true})}
    ${field('amount','مبلغ',x.amount||'','number',{min:0.000001,required:true})}
    ${field('reason','شرح',x.reason||(pay?'بدهی':'طلب'),'text',{required:true})}</div>
    ${deadlineFields(x,false)}<p class="notice">این ثبت ماندهٔ حساب را تغییر می‌دهد. برای فاکتور یا چک ثبت‌شده، مورد تکراری نسازید.</p>
    <div class="modal-actions"><button class="btn" type="submit">ذخیره</button></div></form>`)
  }
  function saveDue(v,ws){
    const date=parseDateOrNotify(v.date),amount=num(v.amount)
    if(!date||!customerById(v.customerId)||!v.reason.trim()||amount<=0)return toast('طرف حساب، تاریخ، مبلغ و شرح را کامل کنید.')
    const old=ws.adjustments.find(a=>a.id===modalMode.id)
    if(old&&linkedPaid(old.id)&&(amount<linkedPaid(old.id)||old.customerId!==v.customerId))return toast('برای این مورد '+money(linkedPaid(old.id))+' تسویه ثبت شده است. طرف حساب را تغییر ندهید و مبلغ را کمتر از جمع تسویه‌ها وارد نکنید.')
    const obj={id:old?.id||id(),kind:'due',type:modalMode.pay?'credit':'debit',customerId:v.customerId,reason:v.reason.trim(),date,time:v.time,amount}
    if(!setDeadline(obj,{...v,withDeadline:true},old))return
    if(old)Object.assign(old,obj);else ws.adjustments.push(obj)
    closeModal();saveAndRender()
  }
  function alertKey(){return 'dh.notifications.'+accessUid+'.'+activeWs().id}
  function systemEnabled(){return globalThis.Notification?.permission==='granted'&&safeLocalGet(alertKey())!=='off'}
  const announced=new Set(),notified=new Set()
  let dueTimer
  function scheduleDues(){
    clearTimeout(dueTimer)
    dueTimer=setTimeout(checkDues,350)
  }
  function checkDues(){
    if(!accessGranted||!data||!sessionAllowedForCurrentTab())return
    if($('#app').inert||document.querySelector('dialog.decision[open]')){scheduleDues();return}
    const scope=alertKey(),now=Date.now(),rows=dueRows().filter(x=>!x.done&&!x.source.muted)
    const overdue=rows.filter(x=>Date.parse(x.when)<=now)
    const due=overdue.filter(x=>!announced.has(scope+x.source.id+x.when))
    const pending=overdue.filter(x=>!notified.has(scope+x.source.id+x.when))
    clearTimeout(dueTimer)
    const later=rows.map(x=>Date.parse(x.when)-now).filter(ms=>ms>0)
    dueTimer=setTimeout(checkDues,Math.min(60000,...later)+100)
    if(pending.length&&systemEnabled()&&navigator.serviceWorker){
      for(const x of pending)notified.add(scope+x.source.id+x.when)
      navigator.serviceWorker.ready.then(reg=>{
        if(!accessGranted||!sessionAllowedForCurrentTab()||scope!==alertKey()||!systemEnabled())return
        return reg.showNotification('دفتر حساب',{body:'موعد تسویه '+fmt(pending.length)+' مورد فرا رسیده است.',tag:'dh-due',icon:'./public/icon-192.png'})
      }).catch(()=>toast('اعلان سیستم ارسال نشد. مجوز اعلان را بررسی کنید.'))
    }
    if(!due.length)return
    if($('#modal-root').childElementCount){
      clearTimeout(dueTimer);dueTimer=setTimeout(checkDues,2500);return
    }
    for(const x of due)announced.add(scope+x.source.id+x.when)
    modal('موعد تسویه فرا رسیده است',due.map(x=>`<article class="card"><small>${x.side==='payables'?'بدهی من':'طلب من'}</small><br>${dueDescription(x)}${muteBox(x)}</article>`).join('')+'<button class="btn full" data-action="close-modal">بستن</button>')
  }
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden){announced.clear();scheduleDues()}
  })
  document.addEventListener('change',async e=>{
    const t=e.target
    if(!accessGranted||!sessionAllowedForCurrentTab())return
    if(t.id==='system-alerts'){
      const key=alertKey()
      if(t.checked&&globalThis.Notification?.permission!=='granted'){
        try{await globalThis.Notification?.requestPermission()}catch{}
        if(globalThis.Notification?.permission!=='granted'){t.checked=false;toast('مجوز اعلان مرورگر فعال نیست. یادآوری داخل برنامه برقرار است.')}
      }
      safeLocalSet(key,t.checked?'on':'off')
      scheduleDues()
    }
    if(t.dataset.mute){
      const x=dueRows().find(x=>x.source.id===t.dataset.mute)
      if(!x)return
      x.source.muted=t.checked
      if(!t.checked)announced.delete(alertKey()+x.source.id+x.when)
      saveAndRender()
    }
  })
  function checkFields(x){
    return `<div class="field check-due-field" ${x.method==='چک'?'':'hidden'}>
      ${field('dueDate','تاریخ سررسید چک',x.dueDate||x.date||today(),'date')}
      ${field('dueTime','ساعت یادآوری چک',x.dueTime||'09:00','time')}</div>`
  }
  function addCheckInfo(obj,v,old){
    if(obj.method!=='چک')return true
    const day=parseDateOrNotify(v.dueDate)
    if(!day||!v.dueTime){toast('تاریخ و ساعت چک را مشخص کنید.');return false}
    obj.dueDate=day;obj.dueTime=v.dueTime
    if(old?.method==='چک'&&old.dueDate===day&&(old.dueTime||'09:00')===v.dueTime){
      obj.muted=old.muted;obj.cleared=old.cleared
    }
    return true
  }
  function startSettlement(source,paid){
    if(!source)return
    const remaining=source.items?invoiceRemaining(source):source.amount-linkedPaid(source.id)
    if(remaining<=0)return
    if(paid)openAdjustmentForm(source.customerId,null,true)
    else openPaymentForm(null,source.customerId)
    const f=$('#modal-root form')
    f.elements.amount.value=remaining
    if(!paid&&source.items){
      const box=$$('[data-invoice-allocation]',f).find(b=>b.value===source.id)
      if(box){box.checked=true;recalcPaymentAllocationUI()}
    }else{
      modalMode.settlementId=source.id
      if(paid)f.elements.reason.value='تسویه '+(source.items?invoiceTitle(source)+' '+source.number:source.reason)
      else $('#payment-invoice-area').closest('.field').hidden=true
    }
    refreshHints()
  }
  function attachSettlement(obj,old){
    obj.createdAt=old?.createdAt||new Date().toISOString()
    const key=old?.settlementId||modalMode.settlementId
    if(!key)return true
    const target=invoiceById(key)||activeWs().adjustments.find(a=>a.id===key)
    if(!target||target.customerId!==obj.customerId||obj.amount+linkedPaid(key,obj.id)>(target.total??target.amount)+1e-8||obj.allocations?.length){
      toast('طرف حساب، مبلغ باقی‌مانده و ارتباط با سند تسویه را بررسی کنید.');return false
    }
    obj.settlementId=key
    return true
  }

  function invoiceById(invoiceId){return activeWs().invoices.find(i=>i.id===invoiceId);}
  function balanceAt(c,end=today(),exclusive=false,skip=''){
    const w=activeWs(),included=d=>exclusive?d<end:d<=end;
    const opening=included((c.openingDate||c.createdAt||'').slice(0,10))?(c.openingType==='credit'?-1:1)*num(c.openingBalance):0;
    const total=(rows,value)=>sum(rows.filter(x=>x.customerId===c.id&&included(x.date)).map(value));
    return opening+total(w.invoices,invoiceEffect)-total(w.payments,x=>num(x.amount))
      +total(w.adjustments,x=>x.id===skip?0:(x.type==='credit'?-1:1)*num(x.amount));
  }
  function customerBalance(c){return balanceAt(c)}
  function balanceLabel(v){return v===0?'تسویه':money(Math.abs(v))+(v>0?' طلب من':' بدهی من')}

  function invoiceAllocated(invoiceId){
    return linkedPaid(invoiceId)+sum(activeWs().payments.flatMap(p=>(p.allocations||[]).filter(a=>a.invoiceId===invoiceId).map(a=>a.amount)));
  }
  function invoiceRemaining(invoice){return Math.max(0,Number(invoice.total||0)-invoiceAllocated(invoice.id));}
  function invoiceStatus(invoice){const paid=invoiceAllocated(invoice.id);if(paid<=0)return 'پرداخت نشده';if(paid+0.001>=invoice.total)return 'تسویه شده';return 'بخشی پرداخت شده';}
  function badge(text,type=''){return `<span class="pill ${type}">${escapeHtml(text)}</span>`;}
  function pageHead(title,sub='',action=''){return `<div class="page-head"><div><h1>${title}</h1>${sub?`<p>${sub}</p>`:''}</div>${action}</div>`;}
  function emptyBox(icon,title,sub=''){return `<div class="empty"><div class="empty-icon">${icon}</div><b>${title}</b>${sub?`<div class="small" style="margin-top:4px">${sub}</div>`:''}</div>`;}
  function button(label,action,extra=''){return `<button class="btn ${extra}" data-action="${action}">${label}</button>`;}
  function stat(label,value,note='',cls=''){return `<div class="stat"><div class="stat-label">${label}</div><div class="stat-value ${cls}">${value}</div>${note?`<div class="stat-note">${note}</div>`:''}</div>`;}

  function accountPeriodWindow(){
    if(accountRange==='all')return {start:'0000-01-01',end:today()};return dateWindow(accountRange,accountStart,accountEnd);
  }
  let drillRows=[];
  function drill(title,rows){
    const key=drillRows.push({title,rows})-1;
    return 'role="button" tabindex="0" data-action="show-details" data-id="'+key+'" title="مشاهدهٔ جزئیات"';
  }
  function records(rows){
    return rows.map(x=>[x.date,[x.number?invoiceTitle(x)+' '+x.number:x.title||x.name||x.reason||x.method,x.subtitle||customerById(x.customerId)?.name,x.category,x.reference,x.note||x.notes,x.dueDate?'سررسید '+dateFa(x.dueDate):''].filter(Boolean).join(' · '),money(x.total??x.amount),x.items?.map(i=>i.name+' · '+fmt(i.qty)+' '+i.unit+' × '+money(i.price)).join('   ◆   ')]);
  }
  function showDetails(key){
    const entry=drillRows[key];if(!entry)return;
    const rows=[...entry.rows].sort((a,b)=>String(b[0]).localeCompare(String(a[0])));
    modal(escapeHtml(entry.title),'<div class="detail-body">'+(rows.length?rows.map(([day,name,value,info])=>`<article><b>${escapeHtml(name)}</b><strong>${escapeHtml(value)}</strong><small>${day?dateFa(day):''} ${escapeHtml(info||'')}</small></article>`).join(''):'در این بازه موردی ثبت نشده است.')+'</div>');
  }
  function detailStat(rows,...args){
    return stat(...args).replace('<div class="stat"',()=>'<div class="stat" '+drill(args[0]+' · '+args[1],rows));
  }
  document.addEventListener('keydown',e=>{if(e.target.matches('[data-action=show-details]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}});
  function accountStatusBreakdown(){
    const w=accountPeriodWindow(),all=accountRange==='all',ws=activeWs();
    const rows=ws.customers.map(c=>{
      const start=all?0:balanceAt(c,w.start,true),end=balanceAt(c,w.end);
      const dif=end-start;
      const events=[...ws.invoices.filter(x=>x.customerId===c.id).map(x=>[x.date,invoiceTitle(x),x.total]),...ws.payments.filter(x=>x.customerId===c.id).map(x=>[x.date,'دریافت',x.amount]),...ws.adjustments.filter(x=>x.customerId===c.id).map(x=>[x.date,x.kind==='due'?(x.type==='credit'?'بدهی':'طلب'):x.kind==='payout'?'پرداخت':x.type==='credit'?'اصلاح به نفع طرف حساب':'اصلاح به نفع من',x.amount]),[(c.openingDate||c.createdAt||'').slice(0,10),'مانده حساب با '+c.name+' از ابتدا '+(c.openingType==='credit'?'(بدهی من)':'(طلب من)'),c.openingBalance]].filter(([d,,v])=>num(v)&&d>=w.start&&d<=w.end);
      return {start,end,dif,events,detail:['',c.name,namedBalance(dif,c),events.sort((a,b)=>a[0].localeCompare(b[0])).map(([d,t,v])=>dateFa(d)+' · '+t+' · '+money(v)).join('    ◆    ◆    ')]}
    });
    const receivable=sum(rows.map(x=>Math.max(0,x.dif))),payable=sum(rows.map(x=>Math.max(0,-x.dif)));
    return {receivable,payable,net:receivable-payable,rows};
  }
  function accountStatusAmount(){return accountStatusBreakdown().net}
  function renderAccountStatusCard(){
    const {receivable,payable,net,rows}=accountStatusBreakdown(),w=accountPeriodWindow(),all=accountRange==='all';

    const heading=all?'مانده حساب‌ها تا امروز':'نتیجه حساب‌ها در بازه زمانی انتخابی';
    const label=all?(net>0?'خالص طلب من':net<0?'خالص بدهی من':'خالص صفر'):net>0?'خالص طلب من (در بازه زمانی انتخابی)':net<0?'خالص بدهی من (در بازه زمانی انتخابی)':'بدون تغییر خالص';



    const details=(title,filter)=>drill(title,rows.filter(filter).map(x=>x.detail));
    return `<div class="card account-status-card"><div class="account-status-head"><div><b>${heading}</b><div class="row-sub">${all?escapeHtml(activeWs().name):dateFa(w.start)+' تا '+dateFa(w.end)}</div></div><div class="account-status-value" ${details(heading,x=>x.events.length||x.dif)}><b>${money(Math.abs(net))}</b><span>${label}</span></div></div>
    <div class="account-status-breakdown"><div class="green" ${details('به نفع من',x=>x.dif>0)}><span>${all?'جمع طلب من از طرف حساب‌ها':'مجموعه موارد افزایش دهنده طلب من یا کاهش دهنده بدهی من'}</span><b>${money(receivable)}</b></div><div class="red" ${details('به نفع طرف حساب‌ها',x=>x.dif<0)}><span>${all?'جمع بدهی من به طرف حساب‌ها':'مجموعه موارد کاهش دهنده طلب من یا افزایش دهنده بدهی من'}</span><b>${money(payable)}</b></div></div>
    </div>`;
  }
  function renderCounterpartiesTab(){
    const ws=activeWs(),q=currentSearch.trim().toLowerCase();
    const selected=counterpartyFilters;
    let rows=ws.customers.filter(c=>{
      const balance=customerBalance(c),kind=balance>0?'owed':balance<0?'owe':'settled';
      return selected.includes(kind)&&`${c.name} ${c.phone||''} ${c.kind||''}`.toLowerCase().includes(q);
    });
    rows.sort((a,b)=>{
      const aa=Math.abs(customerBalance(a)),bb=Math.abs(customerBalance(b));
      if(accountCounterpartySort==='oldest')return String(a.createdAt||'').localeCompare(String(b.createdAt||''));
      if(accountCounterpartySort==='alphabet')return a.name.localeCompare(b.name,'fa');
      if(accountCounterpartySort==='low')return aa-bb;
      if(accountCounterpartySort==='high')return bb-aa;
      return String(b.createdAt||'').localeCompare(String(a.createdAt||''));
    });
    return `<div class="card"><div class="page-head compact-head"><div><h2>طرف حساب‌ها</h2><p>پرونده اشخاص و فروشگاه‌ها</p></div><button class="btn small-btn" data-action="add-customer">＋ طرف حساب جدید</button></div>
      <div class="filter-block"><b>نمایش بر اساس</b><div class="check-filter-grid"><label><input type="checkbox" data-counterparty-filter="owed" ${selected.includes('owed')?'checked':''}> از او طلب دارم</label><label><input type="checkbox" data-counterparty-filter="owe" ${selected.includes('owe')?'checked':''}> به او بدهکارم</label><label><input type="checkbox" data-counterparty-filter="settled" ${selected.includes('settled')?'checked':''}> تسویه</label></div></div>
      <div class="filter-line"><label for="counterparty-sort">مرتب‌سازی بر اساس</label>${sortSelectHtml('counterparty-sort',[{value:'newest',label:'جدیدترین'},{value:'oldest',label:'قدیمی‌ترین'},{value:'alphabet',label:'الفبا'},{value:'low',label:'کمترین مبلغ'},{value:'high',label:'بیشترین مبلغ'}],accountCounterpartySort)}</div>
      <div class="search"><input data-search placeholder="جست‌وجوی نام یا شماره تماس..." value="${escapeHtml(currentSearch)}"></div><div class="list-count">${fmt(rows.length)} طرف حساب</div>
      ${rows.length?`<div class="list">${rows.map(c=>{const bal=customerBalance(c),owed=bal>0;return `<button class="counterparty-row" data-action="view-customer" data-id="${c.id}"><span class="counterparty-main"><b>${escapeHtml(c.name)}</b><small>${c.kind==='store'?'فروشگاه':'شخص'}${c.phone?' · '+escapeHtml(c.phone):''}</small></span><span class="counterparty-balance ${bal>0?'green':bal<0?'red':'muted'}"><b>${money(Math.abs(bal),ws)}</b><small>${bal>0?'طلبکار هستم':bal<0?'بدهکار هستم':'تسویه'}</small></span><span class="counterparty-arrow">‹</span></button>`;}).join('')}</div>`:emptyBox('♙','طرف حسابی پیدا نشد','فیلتر نمایش را تغییر دهید یا طرف حساب جدیدی ثبت کنید.')}</div>`;
  }
  function getTransactionsForHome(){
    const ws=activeWs(),w=dateWindow(transactionPeriod,transactionStart,transactionEnd),q=currentSearch.trim().toLowerCase(),items=[];
    if(transactionKinds.includes('cash')||transactionKinds.includes('checkReceived')){
      ws.payments.filter(p=>p.date>=w.start&&p.date<=w.end).forEach(p=>{
        const key=p.method==='چک'?'checkReceived':'cash';if(!transactionKinds.includes(key))return;
        const name=customerById(p.customerId)?.name||'طرف حساب حذف‌شده';if(!`${name} ${p.reference||''} ${p.note||''}`.toLowerCase().includes(q))return;
        items.push({id:p.id,date:p.date,time:p.time||'',amount:Number(p.amount||0),title:'دریافت وجه',subtitle:name,method:p.method||'نامشخص',dueDate:p.dueDate||'',kind:key,recordType:'payment'});
      });
    }
    if(transactionKinds.includes('cash')||transactionKinds.includes('checkIssued')){
      ws.expenses.filter(e=>e.date>=w.start&&e.date<=w.end).forEach(e=>{
        const key=e.method==='چک'?'checkIssued':'cash';if(!transactionKinds.includes(key))return;
        if(!`${e.title} ${e.category||''} ${e.note||''}`.toLowerCase().includes(q))return;
        items.push({id:e.id,date:e.date,time:e.time||'',amount:Number(e.amount||0),title:e.title,subtitle:e.category||'هزینه کسب‌وکار',method:e.method||'نامشخص',dueDate:e.dueDate||'',kind:key,recordType:'expense'});
      });
    }
    if(transactionKinds.includes('purchase'))for(const e of purchaseExpenses(ws))if(e.date>=w.start&&e.date<=w.end&&e.title.toLowerCase().includes(q))items.push({...e,subtitle:e.category,kind:'purchase',recordType:'purchase'});
    for(const x of ws.adjustments.filter(x=>x.kind==='payout'&&transactionKinds.includes(x.method==='چک'?'checkIssued':'cash')&&x.date>=w.start&&x.date<=w.end)){
      const name=customerById(x.customerId)?.name||'';
      if((name+' '+x.note+' '+x.reason).toLowerCase().includes(q))items.push({...x,title:'پرداخت به طرف حساب',subtitle:name,kind:x.method==='چک'?'checkIssued':'cash',recordType:'payout'});
    }
    items.sort((a,b)=>transactionSort==='oldest'?(a.date.localeCompare(b.date)||a.time.localeCompare(b.time)):transactionSort==='high'?(b.amount-a.amount):transactionSort==='low'?(a.amount-b.amount):(b.date.localeCompare(a.date)||b.time.localeCompare(a.time)));
    return items;
  }
  function renderTransactionsTab(){
    const ws=activeWs(),items=getTransactionsForHome(),payments=items.filter(x=>x.recordType==='payment'),expenses=items.filter(x=>['expense','purchase'].includes(x.recordType));
    const received=sum(payments.map(x=>x.amount)),receivedCheck=sum(payments.filter(x=>x.method==='چک').map(x=>x.amount));
    const spent=sum(expenses.map(x=>x.amount)),issuedCheck=sum(expenses.filter(x=>x.method==='چک').map(x=>x.amount));
    const periodOptions=[{value:'month',label:'ماه اخیر'},{value:'twoMonths',label:'دو ماه اخیر'},{value:'sixMonths',label:'۶ ماه اخیر'},{value:'year',label:'سال اخیر'},{value:'all',label:'کل زمان'},{value:'custom',label:'انتخاب بازه زمانی'}];
    return `<div class="card"><div class="page-head compact-head"><div><h2>تراکنش‌ها</h2><p>تمام دریافتی‌ها و هزینه‌ها</p></div><div class="actions"><button class="btn small-btn" data-action="add-payment">＋ ثبت دریافت وجه</button><button class="btn secondary small-btn" data-action="add-expense">− ثبت هزینه</button><button class="btn danger small-btn" data-action="add-purchase">ثبت فاکتور خرید کالا</button></div></div>
      <div class="filter-block"><b>نمایش بر اساس</b><div class="check-filter-grid"><label><input type="checkbox" data-transaction-kind="purchase" ${transactionKinds.includes('purchase')?'checked':''}> خرید کالا</label><label><input type="checkbox" data-transaction-kind="cash" ${transactionKinds.includes('cash')?'checked':''}> غیرچکی (نقدی/بانکی)</label><label><input type="checkbox" data-transaction-kind="checkReceived" ${transactionKinds.includes('checkReceived')?'checked':''}> چک دریافتی</label><label><input type="checkbox" data-transaction-kind="checkIssued" ${transactionKinds.includes('checkIssued')?'checked':''}> چک صادرشده</label></div></div>
      <div class="filter-line"><label for="transaction-sort">مرتب‌سازی بر اساس</label>${sortSelectHtml('transaction-sort',[{value:'newest',label:'جدیدترین'},{value:'oldest',label:'قدیمی‌ترین'},{value:'high',label:'بیشترین مبلغ'},{value:'low',label:'کمترین مبلغ'}],transactionSort)}</div>
      <div class="filter-line"><label for="transaction-period">بازه زمانی</label>${sortSelectHtml('transaction-period',periodOptions,transactionPeriod)}</div>
      ${transactionPeriod==='custom'?`${dateRangeFields('transaction',transactionStart||today(),transactionEnd||today())}`:''}
      <div class="stats-grid transaction-stats">${detailStat(records(payments),'مجموع دریافتی',money(received,ws),`(${money(receivedCheck,ws)} بابت چک دریافتی)`,'green')}${detailStat(records(expenses),'مجموع هزینه',money(spent,ws),`(${money(issuedCheck,ws)} بابت چک صادرشده)`,'red')}${detailStat(records(items.filter(x=>x.recordType==='payout')),'پرداخت به طرف حساب‌ها',money(sum(items.filter(x=>x.recordType==='payout').map(x=>x.amount)),ws),'جدا از هزینه‌ها','red')}</div>
      <div class="search"><input data-search placeholder="جست‌وجوی شرح یا طرف حساب..." value="${escapeHtml(currentSearch)}"></div><div class="list-count">${fmt(items.length)} تراکنش</div>
      ${items.length?`<div class="list">${items.map(t=>`<div class="transaction-row"><div class="transaction-main"><b>${escapeHtml(t.title)}</b><small>${escapeHtml(t.subtitle)} · ${dateFa(t.date)}${t.time?' · '+escapeHtml(t.time):''}</small><small>${t.kind==='purchase'?'فاکتور خرید':t.kind==='checkReceived'?'چک دریافتی':t.kind==='checkIssued'?'چک صادرشده':'وجه غیرچکی'}${t.dueDate?' · تاریخ سررسید چک: '+dateFa(t.dueDate):''}</small></div><div class="transaction-end"><b class="amount ${t.recordType==='payment'?'green':'red'}">${t.recordType==='payment'?'+':'−'} ${money(t.amount,ws)}</b><small>${escapeHtml(t.method)}</small><div class="actions"><button class="text-link" data-action="${t.recordType==='payment'?'edit-payment':t.recordType==='payout'?'edit-adjustment':t.kind==='purchase'?'view-invoice':'edit-expense'}" data-id="${t.id}">${t.kind==='purchase'?'نمایش':'ویرایش'}</button><button class="text-link danger-link" data-action="${t.recordType==='payment'?'delete-payment':t.recordType==='payout'?'delete-adjustment':t.kind==='purchase'?'delete-invoice':'delete-expense'}" data-id="${t.id}">حذف</button></div></div></div>`).join('')}</div>`:emptyBox('⇄','تراکنشی در این فیلتر نیست','موارد نمایش یا بازه زمانی را تغییر دهید.')}</div>`;
  }
  function renderDashboard(){
    const ws=activeWs();
    return `<div class="workspace-head"><h1>${escapeHtml(ws.name)}</h1><button class="btn small-btn" data-action="switch-workspace">تغییر کسب‌وکار</button></div>
      <div class="card period-card"><div class="filter-line"><label for="account-range">بازه زمانی انتخابی</label>${sortSelectHtml('account-range',[{value:'day',label:'یک روز اخیر'},{value:'week',label:'یک هفته اخیر'},{value:'month',label:'یک ماه اخیر'},{value:'all',label:'کل زمان'},{value:'custom',label:'انتخاب بازه زمانی دلخواه'}],accountRange)}</div>${accountRange==='custom'?`${dateRangeFields('account',accountStart||today(),accountEnd||today())}`:''}</div>
      ${renderAccountStatusCard()}
      <div class="home-tabs"><button class="${homeTab==='counterparties'?'active':''}" data-action="home-tab-counterparties">طرف حساب‌ها</button><button class="${homeTab==='transactions'?'active':''}" data-action="home-tab-transactions">تراکنش‌ها</button></div>
      ${homeTab==='transactions'?renderTransactionsTab():renderCounterpartiesTab()}
      ${!ws.printSetupTipDismissed?`<div class="notice setup-reminder">برای درج مشخصات فروشگاه، لوگو، مهر و اطلاعات پرداخت در نسخه چاپی فاکتور، یک‌بار بخش تنظیمات را تکمیل کنید. <button class="text-link" data-action="go-settings">رفتن به تنظیمات</button></div>`:''}`;
  }

  function renderCustomers(){ homeTab='counterparties'; return renderDashboard(); }

  function customerTransactionActions(t,c){
    if(t.type==='invoice')return `<button class="text-link" data-action="view-invoice" data-id="${t.id}">مشاهده</button><button class="text-link" data-action="edit-invoice" data-id="${t.id}">ویرایش</button><button class="text-link danger-link" data-action="delete-invoice" data-id="${t.id}">حذف</button>`;
    if(t.type==='payment')return `<button class="text-link" data-action="edit-payment" data-id="${t.id}">ویرایش</button><button class="text-link danger-link" data-action="delete-payment" data-id="${t.id}">حذف</button>`;
    if(t.type==='adjustment')return `<button class="text-link" data-action="edit-adjustment" data-id="${t.id}">ویرایش</button><button class="text-link danger-link" data-action="delete-adjustment" data-id="${t.id}">${t.kind==='due'?'حذف یا پنهان کردن':'حذف'}</button>`;
    if(t.type==='opening')return `<button class="text-link" data-action="edit-customer" data-id="${c.id}">ویرایش مانده حساب با ${escapeHtml(c.name)} از ابتدا</button>`;
    return '';
  }
  function ledger(c){const ws=activeWs(),tx=[];
    tx.push({date:c.openingDate||c.createdAt||today(),time:c.openingTime||'',type:'opening',title:'مانده حساب با '+c.name+' از ابتدا',amount:(c.openingType==='credit'?-1:1)*Number(c.openingBalance||0)});
    ws.invoices.filter(i=>i.customerId===c.id).forEach(i=>tx.push({date:i.date,time:i.time||'',type:'invoice',createdAt:i.createdAt,title:`${invoiceTitle(i)} ${i.number}`,amount:invoiceEffect(i),id:i.id}));
    ws.payments.filter(p=>p.customerId===c.id).forEach(p=>tx.push({date:p.date,time:p.time||'',createdAt:p.createdAt,type:'payment',title:p.method==='چک'?`دریافت چک${p.dueDate?' · سررسید '+dateFa(p.dueDate):''}`:'دریافت وجه',amount:-p.amount,id:p.id}));
    ws.adjustments.filter(a=>a.customerId===c.id).forEach(a=>tx.push({date:a.date,time:a.time||'',createdAt:a.createdAt,kind:a.kind,type:'adjustment',title:(a.kind==='payout'?'پرداخت به طرف حساب · '+a.method:a.kind==='due'?(a.type==='credit'?'بدهی':'طلب'):'اصلاح مانده')+' · '+a.reason,amount:(a.type==='credit'?-1:1)*a.amount,id:a.id}));
    tx.sort((a,b)=>a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||'')||String(a.createdAt||'').localeCompare(b.createdAt||'')); let running=0; tx.forEach(t=>{running+=t.amount;t.balance=running;});
    return tx;
  }
  function renderCustomerDetail(){
    const ws=activeWs(), c=customerById(selectedCustomerId); if(!c){page='dashboard';homeTab='counterparties';return renderDashboard();}
    const bal=customerBalance(c);
    const customerSales=sum(ws.invoices.filter(i=>!purchase(i)&&i.customerId===c.id).map(i=>i.total));
    const customerPayments=ws.payments.filter(p=>p.customerId===c.id);const customerReceipts=sum(customerPayments.map(p=>p.amount));const customerCheckReceipts=sum(customerPayments.filter(p=>p.method==='چک').map(p=>p.amount));
    const name=escapeHtml(c.name),buys=ws.invoices.filter(i=>purchase(i)&&i.customerId===c.id),payouts=ws.adjustments.filter(x=>x.customerId===c.id&&x.kind==='payout');
    const tx=ledger(c);

    return `${pageHead('پرونده '+name,`گردش حساب ${escapeHtml(c.name)}`,`<button class="btn small-btn secondary" data-action="edit-customer" data-id="${c.id}">ویرایش</button>`)}
      <div class="card"><div class="row-title">${escapeHtml(c.name)} ${badge(c.kind==='store'?'فروشگاه':'شخص')}</div><div class="row-sub">${escapeHtml(c.phone||'بدون شماره تماس')}${c.address?' · '+escapeHtml(c.address):''}</div>
      <div class="stats-grid" style="margin-top:12px">${detailStat(records(ws.invoices.filter(x=>!purchase(x)&&x.customerId===c.id)),'مجموع فروش به '+name,money(customerSales,ws))}${detailStat(records(ws.payments.filter(x=>!purchase(x)&&x.customerId===c.id)),'مجموع دریافتی از '+name,money(customerReceipts,ws),`(${money(customerCheckReceipts,ws)} بابت چک دریافتی)`,'green')}${detailStat(records(buys),'مجموع خرید از '+name,money(sum(buys.map(i=>i.total))))}${detailStat(records(payouts),'مجموع پرداخت به '+name,money(sum(payouts.map(i=>i.amount))))}</div>
      <div class="balance-box"><span class="small muted">مانده فعلی حساب</span><strong class="${bal>0?'green':bal<0?'red':''}">${money(Math.abs(bal),ws)}</strong></div><div class="row-sub">${bal>0?money(bal)+' از '+name+' طلبکار هستم':bal<0?money(-bal)+' به '+name+' بدهکار هستم':'حساب با '+name+' تسویه است'}</div>
      <div class="actions" style="margin-top:12px"><button class="btn small-btn" data-action="add-payment" data-customer="${c.id}">ثبت دریافت وجه از ${name}</button><button class="btn small-btn secondary" data-action="add-invoice" data-customer="${c.id}">ثبت فاکتور فروش برای ${name}</button><button class="btn danger small-btn" data-action="add-purchase" data-customer="${c.id}">ثبت فاکتور خرید از ${name}</button><button class="btn small-btn outline" data-action="add-adjustment" data-customer="${c.id}">اصلاح مانده حساب با ${name} (بدون جابه‌جایی پول)</button><button class="btn small-btn outline" data-action="add-adjustment-payment" data-customer="${c.id}">ثبت پرداخت وجه به ${name}</button></div></div>
      <div class="card"><h3 class="card-title">گردش حساب به ترتیب تاریخ</h3>${tx.length?`<div class="table-wrap ledger-table"><table><thead><tr><th>تاریخ</th><th>شرح</th><th>تأثیر بر حساب من</th><th>مانده</th></tr></thead><tbody>${[...tx].reverse().map(t=>`<tr><td>${dateFa(t.date)}${t.time?' · '+escapeHtml(t.time):''}</td><td>${escapeHtml(t.title)}<div class="row-actions">${customerTransactionActions(t,c)}</div></td><td class="${t.amount>0?'orange':t.amount<0?'green':''}">${escapeHtml(effectText(t,c))}</td><td>${escapeHtml(namedBalance(t.balance,c))}</td></tr>`).join('')}</tbody></table></div>`:emptyBox('↔','گردش حسابی وجود ندارد')}</div>
      <div class="actions"><button class="btn outline" data-action="back-customers">بازگشت</button><button class="btn danger" data-action="delete-customer" data-id="${c.id}">حذف ${name}</button></div>`;
  }

  function renderProducts(){
    const ws=activeWs(), q=currentSearch.trim().toLowerCase();
    const rows=ws.products.filter(p=>!p.archived&&`${p.name} ${p.sku||''} ${p.category||''} ${p.subcategory||''}`.toLowerCase().includes(q));
    rows.sort((a,b)=>productSort==='alphabet'?a.name.localeCompare(b.name,'fa'):productSort==='code'?String(a.sku||'').localeCompare(String(b.sku||'')):productSort==='priceLow'?Number(a.price||0)-Number(b.price||0):productSort==='priceHigh'?Number(b.price||0)-Number(a.price||0):productSort==='stockLow'?productStock(ws,a.id)-productStock(ws,b.id):productSort==='stockHigh'?productStock(ws,b.id)-productStock(ws,a.id):a.name.localeCompare(b.name,'fa'));
    return `${pageHead('کالاها و خدمات','تعریف کالا، واحد پایه و واحدهای تبدیل',button('＋ تعریف کالا یا خدمت جدید','add-product'))}
      <div class="card"><div class="filter-line"><label for="product-sort">مرتب‌سازی بر اساس</label>${sortSelectHtml('product-sort',[{value:'alphabet',label:'ترتیب الفبا'},{value:'code',label:'کد کالا'},{value:'priceHigh',label:'قیمت بالاتر'},{value:'priceLow',label:'قیمت پایین‌تر'},{value:'stockHigh',label:'موجودی بیشتر'},{value:'stockLow',label:'موجودی کمتر'}],productSort)}</div><div class="toolbar"><div class="search"><input data-search placeholder="جست‌وجوی نام، کد یا دسته..." value="${escapeHtml(currentSearch)}"></div><span class="pill">${fmt(rows.length)} کالا</span><button class="btn secondary small-btn" data-action="go-inventory">موجودی انبار</button></div>
      <div class="card">${rows.length?`<div class="list">${rows.map(p=>{const stock=productStock(ws,p.id);return `<div class="list-row"><div class="row-main"><div class="row-title">${escapeHtml(p.name)}</div><div class="row-sub">${escapeHtml(p.category||'بدون دسته')}${p.subcategory?' / '+escapeHtml(p.subcategory):''}${p.sku?' · کد '+escapeHtml(p.sku):''}</div><div ${p.service?"hidden":""} class="row-sub stock-row">موجودی: <b class="stock-highlight">${stockBreakdown(p,stock)}</b> <span class="muted">(${fmt(stock)} ${escapeHtml(p.baseUnit||p.unit||'عدد')})</span></div></div><div class="row-end"><div class="amount">${p.price==null?'تعیین نشده':money(p.price,ws)}</div><div class="row-sub">قیمت هر ${escapeHtml(p.baseUnit||p.unit||'واحد پایه')}</div></div><div><button class="text-link" ${p.service?"hidden":""} data-action="add-stock" data-id="${p.id}">ثبت ورود یا خروج کالا در انبار</button><button class="text-link" data-action="edit-product" data-id="${p.id}">ویرایش کالا</button><button class="text-link danger-link" data-action="delete-product" data-id="${p.id}">حذف کالا</button></div></div>`}).join('')}</div>`:emptyBox('▦','هنوز کالایی ثبت نشده','برای شروع، کالا یا خدمت جدید تعریف کنید.')}</div>`;
  }

  function movementDescription(m){
    if(m.kind==='deleted-stock')return 'صفر شدن موجودی بابت حذف کالا'
    if(m.kind==='initial'||(m.type==='in'&&m.note==='موجودی اولیه'))return 'ثبت موجودی اولیه در زمان تعریف کالا'
    if(m.recordKind==='sale')return (m.type==='in'?'ورود کالا بابت ':'خروج کالا بابت ')+m.note
    return (m.type==='in'?'ورود کالا به انبار':'خروج کالا از انبار')+' ('+(m.note?.trim()||'بدون توضیح')+')'
  }
  // Reconcile stock if a historical invoice changes. Future-dated items offset on their own date.
  function reconcileDeletedStock(ws){
    const removed=new Map(ws.products.filter(p=>p.archived&&p.deletedOn&&!p.service).map(p=>[p.id,p]))
    if(!removed.size)return
    const totals=new Map(),existing=new Map()
    const accumulate=(pid,date,delta)=>{
      const p=removed.get(pid)
      if(!p)return
      const day=date>p.deletedOn?date:p.deletedOn,key=pid+'|'+day
      const row=totals.get(key)||{p,day,qty:0}
      row.qty+=delta;totals.set(key,row)
    }
    const kept=[]
    for(const m of ws.stockMovements){
      if(m.kind==='deleted-stock'&&removed.has(m.productId)){
        existing.set(m.productId+'|'+m.date,m);continue
      }
      kept.push(m)
      accumulate(m.productId,m.date,(m.type==='in'?1:-1)*Number(m.baseQty||0))
    }
    for(const invoice of ws.invoices)if(invoice.stockApplied){
      for(const line of invoice.items)if(!line.service)accumulate(line.productId,invoice.date,(purchase(invoice)?1:-1)*Number(line.baseQty??line.qty*(line.unitFactor||1)))
    }
    for(const [key,{p,day,qty}] of totals){
      if(!qty)continue
      const old=existing.get(key),unit=p.baseUnit||p.unit||'عدد'
      kept.push({id:old?.id||id(),productId:p.id,kind:'deleted-stock',date:day,time:p.deletedTime,
        type:qty>0?'out':'in',qty:Math.abs(qty),unit,unitFactor:1,baseQty:Math.abs(qty),
        note:'صفر شدن موجودی بابت حذف کالا',createdAt:old?.createdAt||new Date().toISOString()})
    }
    ws.stockMovements=kept
  }
  async function deleteProduct(ws,p){
    if(!p||p.archived)return
    const epoch=syncEpoch,revision=data._meta?.updatedAt
    if(await choose('آیا می‌خواهید '+p.name+' را حذف کنید؟',[['','انصراف'],['delete','تأیید']])!=='delete')return
    if(!sessionAllowedForCurrentTab()||syncEpoch!==epoch||activeWs()!==ws||revision!==data._meta?.updatedAt)return
    const history=ws.stockMovements.some(m=>m.productId===p.id)||ws.invoices.some(i=>i.items.some(x=>x.productId===p.id))
    const previous=data,next=structuredClone(data)
    const target=next.workspaces.find(w=>w.id===ws.id)
    if(history)Object.assign(target.products.find(x=>x.id===p.id),{archived:true,deletedOn:today(),deletedTime:currentTime()})
    else target.products=target.products.filter(x=>x.id!==p.id)
    $('#app').inert=true
    data=next
    try{await dbSave()}
    catch(e){if(epoch===syncEpoch&&data===next)data=previous;throw e}
    finally{if(epoch===syncEpoch)$('#app').inert=false}
    if(epoch===syncEpoch&&data===next){render();toast(history?'حذف شد. سوابق قبلی حفظ شدند.':'حذف شد.')}
  }
  function productStockAtDate(ws,productId,endDate){
    let total=0;
    for(const m of ws.stockMovements||[])if(m.productId===productId&&m.date<=endDate)total+=(m.type==='in'?1:-1)*Number(m.baseQty||0);
    for(const inv of ws.invoices||[]){if(!inv.stockApplied||inv.date>endDate)continue;for(const item of inv.items||[])if(!item.service&&item.productId===productId)total+=(purchase(inv)?1:-1)*Number(item.baseQty??(Number(item.qty||0)*Number(item.unitFactor||1)));}
    return total;
  }
  function renderInventory(){
    const ws=activeWs(),w=dateWindow(inventoryPeriod,inventoryStart,inventoryEnd),asOf=inventoryPeriod==='all'?today():w.end;
    const rows=ws.products.filter(p=>!p.archived&&!p.service).map(p=>{const movementDates=[...(ws.stockMovements||[]).filter(m=>m.productId===p.id&&m.date<=asOf).map(m=>m.date),...(ws.invoices||[]).filter(i=>i.date<=asOf&&i.items?.some(it=>it.productId===p.id)).map(i=>i.date)].sort((a,b)=>b.localeCompare(a));return {p,stock:productStockAtDate(ws,p.id,asOf),lastMoveDate:movementDates[0]||''};});
    const sortMode=ws.inventorySort||'high';
    rows.sort((a,b)=>sortMode==='name'?a.p.name.localeCompare(b.p.name,'fa'):sortMode==='low'?(a.stock-b.stock||a.p.name.localeCompare(b.p.name,'fa')):(b.stock-a.stock||a.p.name.localeCompare(b.p.name,'fa')));
    const totalProducts=rows.length,zero=rows.filter(x=>x.stock<=0).length;
    const moves=[...(ws.stockMovements||[]).filter(m=>m.date>=w.start&&m.date<=w.end&&m.date<=asOf).map(m=>({...m,recordKind:'movement'})),...(ws.invoices||[]).filter(i=>i.date>=w.start&&i.date<=w.end&&i.date<=asOf&&i.stockApplied).flatMap(i=>(i.items||[]).filter(x=>!x.service).map(it=>({id:`sale-${i.id}-${it.productId}`,productId:it.productId,date:i.date,time:i.time,type:purchase(i)?'in':'out',invoiceId:i.id,qty:it.qty,unit:it.unit,note:`${invoiceTitle(i)} ${i.number}`,recordKind:'sale'})))].sort((a,b)=>b.date.localeCompare(a.date)||(b.time||'').localeCompare(a.time||''));
    return `${pageHead('موجودی انبار','موجودی در پایان بازه انتخاب‌شده و تاریخ آخرین گردش',button('＋ تعریف کالا یا خدمت جدید','add-product','secondary stock-create')+button('＋ ثبت ورود یا خروج کالا در انبار','add-stock'))}
      <div class="card"><div class="filter-line"><label for="inventory-period">نمایش موجودی در بازه زمانی</label>${sortSelectHtml('inventory-period',[{value:'all',label:'کل زمان / موجودی فعلی'},{value:'day',label:'یک روز اخیر'},{value:'week',label:'یک هفته اخیر'},{value:'month',label:'یک ماه اخیر'},{value:'custom',label:'انتخاب بازه زمانی دلخواه'}],inventoryPeriod)}</div>${inventoryPeriod==='custom'?`${dateRangeFields('inventory',inventoryStart||today(),inventoryEnd||today())}`:''}
      <div class="stats-grid">${detailStat(rows.map(x=>[asOf,x.p.name,fmt(x.stock)+' '+x.p.baseUnit]),'تعداد کالاها',fmt(totalProducts))}${detailStat(rows .filter(x=>x.stock<=0).map(x=>[asOf,x.p.name,fmt(x.stock)+' '+x.p.baseUnit]),'کالاهای بدون موجودی',fmt(zero),'موجودی صفر یا منفی','orange')}</div>
      <div class="setting-row inventory-heading"><h3 class="card-title" style="margin:0"><label for="inventory-sort">موجودی کالاها تا ${dateFa(asOf)}</label></h3>${sortSelectHtml('inventory-sort',[{value:'high',label:'موجودی بیشتر'},{value:'low',label:'موجودی کمتر'},{value:'name',label:'ترتیب الفبایی'}],sortMode)}</div>
      ${rows.length?`<div class="list">${rows.map(({p,stock,lastMoveDate})=>`<div class="list-row stock-item"><div class="row-main"><div class="row-title stock-heading"><span>${escapeHtml(p.name)}</span><b class="amount stock-count ${stock<=0?'red':'green'}">${fmt(stock)} ${escapeHtml(p.baseUnit||'عدد')}</b></div><div class="row-sub">${escapeHtml(p.category||'بدون دسته')} · آخرین ثبت ورود، خروج یا فروش: ${lastMoveDate?dateFa(lastMoveDate):'ثبت نشده'}</div>${stock>0&&productUnits(p).some(u=>u.factor>1&&stock>=u.factor)?`<div class="row-sub">${stockBreakdown(p,stock)}</div>`:''}</div><div class="row-end"><button class="text-link" data-action="add-stock" data-id="${p.id}">ثبت ورود یا خروج کالا در انبار</button><button class="text-link" data-action="edit-product" data-id="${p.id}">ویرایش کالا</button><button class="text-link danger-link" data-action="delete-product" data-id="${p.id}">حذف کالا</button></div></div>`).join('')}</div>`:emptyBox('▦','ابتدا کالا تعریف کنید')}</div>
      <div class="card"><h3 class="card-title">گردش‌های انبار در بازه زمانی انتخابی توسط شما</h3>${moves.length?`<div class="list">${moves.map(m=>{const p=ws.products.find(x=>x.id===m.productId);return `<div class="list-row stock-move"><div class="row-main"><b>${escapeHtml(p?.name||'کالای حذف‌شده')}</b>${p?.archived?` <span class="stock-retired">(${p.deletedOn?'این کالا در تاریخ '+escapeHtml(dateFa(p.deletedOn))+' حذف شد':'بایگانی‌شده'})</span>`:''}<div class="row-sub">${dateFa(m.date)}${m.time?' · '+escapeHtml(m.time):''} · ${escapeHtml(movementDescription(m))}</div></div><div class="row-end"><b class="amount ${m.type==='in'?'green':'red'}">${m.type==='in'?'+':'−'} ${fmt(m.qty)} ${escapeHtml(m.unit||'')}</b></div>${m.recordKind==='sale'?`<button class="text-link" data-action="view-invoice" data-id="${m.invoiceId}">${m.type==='in'?'فاکتور خرید':'فاکتور فروش'}</button>`: p?.deletedOn?'':`<button class="text-link danger-link" data-action="delete-stock-move" data-id="${m.id}">حذف</button>`}</div>`}).join('')}</div>`:emptyBox('↔','گردشی در بازه انتخابی ثبت نشده')}</div>
    <div class="notice">خرید کالا موجودی را افزایش می‌دهد و فروش آن را کاهش می‌دهد.</div>`;
  }

  function renderInvoices(){
    const ws=activeWs(),q=currentSearch.trim().toLowerCase(),start=invoiceStart||'0000-01-01',end=invoiceEnd||'9999-12-31';
    let rows=ws.invoices.filter(i=>purchase(i)===(page==='purchases')).filter(i=>i.date>=start&&i.date<=end&&`${i.number} ${customerById(i.customerId)?.name||''}`.toLowerCase().includes(q));
    rows.sort((a,b)=>invoiceSort==='oldest'?a.date.localeCompare(b.date):invoiceSort==='high'?b.total-a.total:invoiceSort==='low'?a.total-b.total:b.date.localeCompare(a.date));
    const sales=sum(rows.map(i=>i.total));
    return `<div class="invoice-tabs">${[["invoices","فاکتورهای فروش"],["purchases","فاکتورهای خرید"]].map(([key,title])=>`<button class="btn ${page===key?"":"outline"}" aria-pressed="${page===key}" data-action="go-${key}">${title}</button>`).join("")}</div><div class="invoice-create">${page==="purchases"?button("ثبت فاکتور خرید کالا","add-purchase","danger full"):button("ثبت فاکتور فروش","add-invoice","full")}</div>
      <div class="card"><div class="filter-line"><label for="invoice-sort">مرتب‌سازی بر اساس</label>${sortSelectHtml('invoice-sort',[{value:'newest',label:'جدیدترین تاریخ'},{value:'oldest',label:'قدیمی‌ترین تاریخ'},{value:'high',label:'بیشترین مبلغ'},{value:'low',label:'کمترین مبلغ'}],invoiceSort)}</div>
      <b class="small">بازه زمانی فاکتورها</b>${dateRangeFields("invoice",invoiceStart,invoiceEnd)}
      <div class="toolbar"><div class="search"><input data-search placeholder="جست‌وجوی شماره فاکتور یا طرف حساب..." value="${escapeHtml(currentSearch)}"></div><span class="pill">${fmt(rows.length)} فاکتور</span></div>
      <div class="invoice-sales-total" ${drill(page==='purchases'?'ریز خرید':'ریز فروش',records(rows))}><span>مجموع ${page==='purchases'?'خرید':'فروش'} در این بازه</span><b>${money(sales,ws)}</b></div>
      ${rows.length?`<div class="list">${rows.map(i=>`<div class="list-row"><div class="row-main"><button class="text-link" style="padding:0;text-align:right" data-action="view-invoice" data-id="${i.id}"><span class="row-title">${invoiceTitle(i)} ${escapeHtml(i.number)}</span></button><div class="row-sub">${escapeHtml(customerById(i.customerId)?.name||'طرف حساب حذف‌شده')} · ${dateFa(i.date)}${i.time?' · '+escapeHtml(i.time):''}</div></div><div class="row-end"><div class="amount">${money(i.total,ws)}</div>${badge(invoiceStatus(i),invoiceRemaining(i)<=0?'green-pill':invoiceAllocated(i)>0?'orange-pill':'red-pill')}</div><button class="text-link" data-action="view-invoice" data-id="${i.id}">›</button></div>`).join('')}</div>`:emptyBox('▤','فاکتوری در این بازه ثبت نشده','بازه زمانی یا عبارت جست‌وجو را تغییر دهید.')}</div>`;
  }

  function renderPayments(){homeTab='transactions';return renderDashboard();}
  /* legacy payments list retained for old bookmarks */
  function renderPaymentsLegacy(){
    const ws=activeWs(), q=currentSearch.trim().toLowerCase();
    const rows=[...ws.payments].sort((a,b)=>b.date.localeCompare(a.date)).filter(p=>`${customerById(p.customerId)?.name||''} ${p.reference||''} ${p.note||''}`.toLowerCase().includes(q));
    return `${pageHead('دریافت وجه','ثبت تمام پرداخت‌های طرف حساب‌ها',button('＋ دریافت جدید','add-payment'))}
      <div class="toolbar"><div class="search"><input data-search placeholder="جست‌وجوی طرف حساب یا شرح پرداخت..." value="${escapeHtml(currentSearch)}"></div><span class="pill">${fmt(rows.length)} پرداخت</span></div>
      <div class="card">${rows.length?`<div class="list">${rows.map(p=>`<div class="list-row"><div class="row-main"><div class="row-title">${escapeHtml(customerById(p.customerId)?.name||'طرف حساب حذف‌شده')}</div><div class="row-sub">${dateFa(p.date)} · ${escapeHtml(p.method||'روش نامشخص')}${p.reference?' · '+escapeHtml(p.reference):''}</div></div><div class="row-end"><div class="amount green">${money(p.amount,ws)}</div><div class="row-sub">${p.allocations?.length?'دارای تخصیص به فاکتور':'ثبت در حساب طرف حساب'}</div></div><div><button class="text-link" data-action="edit-payment" data-id="${p.id}">ویرایش</button><button class="text-link danger-link" data-action="delete-payment" data-id="${p.id}">حذف</button></div></div>`).join('')}</div>`:emptyBox('↙','دریافتی ثبت نشده','پرداخت‌های نقدی، کارت‌به‌کارت یا بانکی را اینجا ثبت کنید.')}</div>`;
  }

  function renderExpenses(){
    const ws=activeWs(), q=currentSearch.trim().toLowerCase();
    const rows=[...ws.expenses,...purchaseExpenses(ws)].filter(e=>`${e.title} ${e.category||''} ${e.note||''}`.toLowerCase().includes(q));
    rows.sort((a,b)=>expenseSort==='oldest'?a.date.localeCompare(b.date):expenseSort==='high'?b.amount-a.amount:expenseSort==='low'?a.amount-b.amount:b.date.localeCompare(a.date));
    return `${pageHead('هزینه‌ها','ثبت هزینه‌های جاری کسب‌وکار',button('ثبت هزینه','add-expense','danger')+button('ثبت فاکتور خرید کالا','add-purchase','danger'))}
      <div class="card"><div class="filter-line"><label for="expense-sort">مرتب‌سازی بر اساس</label>${sortSelectHtml('expense-sort',[{value:'newest',label:'جدیدترین'},{value:'oldest',label:'قدیمی‌ترین'},{value:'high',label:'بیشترین مبلغ'},{value:'low',label:'کمترین مبلغ'}],expenseSort)}</div><div class="toolbar"><div class="search"><input data-search placeholder="جست‌وجوی شرح هزینه..." value="${escapeHtml(currentSearch)}"></div><span class="pill">${fmt(rows.length)} مورد</span></div><div class="invoice-sales-total" ${drill("ریز هزینه‌ها",records(rows))}><span>مجموع هزینه‌های نمایش‌داده‌شده</span><b>${money(sum(rows.map(e=>e.amount)),ws)}</b></div>
      <div class="card">${rows.length?`<div class="list">${rows.map(e=>`<div class="list-row"><div class="row-main"><div class="row-title">${escapeHtml(e.title)}</div><div class="row-sub">${dateFa(e.date)}${e.time?' · '+escapeHtml(e.time):''} · ${escapeHtml(e.category||'بدون دسته')}</div></div><div class="row-end"><div class="amount red">${money(e.amount,ws)}</div></div><div><button class="text-link" data-action="${purchase(e)?'view-invoice':'edit-expense'}" data-id="${e.id}">${purchase(e)?'نمایش':'ویرایش'}</button><button class="text-link danger-link" data-action="${purchase(e)?'delete-invoice':'delete-expense'}" data-id="${e.id}">حذف</button></div></div>`).join('')}</div>`:emptyBox('−','هزینه‌ای ثبت نشده','هزینه‌هایی مثل اجاره، حمل‌ونقل و سایر مخارج را ثبت کنید.')}</div>`;
  }

  function renderReports(){
    const ws=activeWs(), start=reportStart||currentJalaliMonthStart(), end=reportEnd||today();
    const within=x=>x>=start&&x<=end;
    const inv=ws.invoices.filter(i=>!purchase(i)&&within(i.date)), pay=ws.payments.filter(p=>within(p.date)), exp=[...ws.expenses,...purchaseExpenses(ws)].filter(e=>within(e.date));
    const sales=sum(inv.map(i=>i.total)), receipts=sum(pay.map(p=>p.amount)), costs=sum(exp.map(e=>e.amount));
    const byCat=Object.create(null),categoryDetails=Object.create(null);
    for(const i of inv){
      let left=num(i.discount);const gross=sum(i.items.map(x=>num(x.lineTotal??x.qty*x.price)));
      i.items.forEach((item,index)=>{
        const key=item.category||'بدون دسته',amount=num(item.lineTotal??item.qty*item.price);
        const share=index===i.items.length-1?left:Math.min(left,Math.floor(num(i.discount)*amount/(gross||1)*100)/100);
        (categoryDetails[key]??=[]).push([i.date,i.number+' · '+item.name,money(amount-share),'تخفیف '+money(share)]);left-=share;byCat[key]=(byCat[key]||0)+amount-share;
      });
    }
    const byCustomer=Object.create(null);for(const i of inv)byCustomer[i.customerId]=(byCustomer[i.customerId]||0)+num(i.total);
    function reportName(id){const c=customerById(id);return (c?.name||'طرف حساب حذف‌شده')+' · '+(c?.phone?.slice(-4)||'')+' #'+(ws.customers.indexOf(c)+1)}
    const debtors=ws.customers.map(c=>({c,b:customerBalance(c)})).filter(x=>x.b>0).sort((a,b)=>b.b-a.b);
    const creditors=ws.customers.map(c=>({c,b:-customerBalance(c)})).filter(x=>x.b>0).sort((a,b)=>b.b-a.b);
    const allCostsKnown=inv.length>0 && inv.every(i=>i.items.every(it=>Number(it.costPrice||0)>0));
    const estimatedGross=allCostsKnown?inv.reduce((acc,i)=>acc+i.items.reduce((s,it)=>s+(Number(it.price||0)-Number(it.costPrice||0))*Number(it.qty||0),0)-Number(i.discount||0),0):null;
    return `${pageHead('گزارش‌ها','گزارش فروش و دریافت در بازه دلخواه',`<button class="btn small-btn secondary" data-action="print-report">چاپ گزارش</button><button class="btn small-btn" data-action="share-report">اشتراک‌گذاری</button>`)}
      <div class="card"><h3 class="card-title">فیلتر زمانی</h3>${dateRangeFields("report",start,end)}</div>
      <div class="stats-grid">${detailStat(records(inv),'فروش در بازه زمانی انتخابی',money(sales,ws))}${detailStat(records(pay),'دریافت وجه در بازه زمانی انتخابی',money(receipts,ws),`(${money(sum(pay.filter(p=>p.method==='چک').map(p=>p.amount)),ws)} بابت چک دریافتی)`,'green')}${detailStat(records(exp),'هزینه در بازه زمانی انتخابی',money(costs,ws),`(${money(sum(exp.filter(e=>e.method==='چک').map(e=>e.amount)),ws)} بابت چک صادرشده)`,'red')}${detailStat([...records(inv),...records(exp).map(([d,n,v])=>[d,'هزینه · '+n,'− '+v])],'فروش منهای هزینه در بازه زمانی انتخابی',money(sales-costs,ws),'شامل فاکتورهای خرید و هزینه‌های متفرقه',sales-costs>=0?'green':'red')}</div>
      <div class="card"><h3 class="card-title">فروش به تفکیک دسته کالا</h3>${Object.keys(byCat).length?Object.entries(byCat).sort((a,b)=>b[1]-a[1]).map(([name,value])=>`<div ${drill(name,categoryDetails[name])} style="margin-bottom:12px"><div class="list-row" style="padding:3px 0 7px;border:0"><span>${escapeHtml(name)}</span><b>${money(value,ws)}</b></div><div class="progress"><i style="width:${Math.max(2,sales?Math.min(100,value/sales*100):0)}%"></i></div></div>`).join(''):emptyBox('▥','فروشی در این بازه ثبت نشده')}</div>
      <div class="card"><h3 class="card-title">امروز از چه کسانی طلب دارم؟</h3>${debtors.length?debtors.slice(0,10).map(x=>`<div class="list-row"><div class="row-main"><div class="row-title">${escapeHtml(x.c.name)}</div></div><b class="amount green">${money(x.b,ws)}</b><button class="text-link" data-action="view-customer" data-id="${x.c.id}">پرونده</button></div>`).join(''):emptyBox('✓','طرف حسابی که به من بدهکار باشد وجود ندارد')}</div>
      <div class="card"><h3 class="card-title">امروز به چه کسانی بدهکارم؟</h3>${creditors.length?creditors.slice(0,10).map(x=>`<div class="list-row"><div class="row-main"><div class="row-title">${escapeHtml(x.c.name)}</div></div><b class="amount red">${money(x.b,ws)}</b><button class="text-link" data-action="view-customer" data-id="${x.c.id}">پرونده</button></div>`).join(''):emptyBox('✓','طرف حسابی که من به او بدهکار باشم وجود ندارد')}</div>
      <div class="card"><h3 class="card-title">فروش به تفکیک طرف حساب</h3>${Object.keys(byCustomer).length?Object.entries(byCustomer).sort((a,b)=>b[1]-a[1]).map(([name,value])=>`<div class="list-row" ${drill(reportName(name),records(inv.filter(x=>x.customerId===name)))}><span>${escapeHtml(reportName(name))}</span><b class="amount">${money(value,ws)}</b></div>`).join(''):emptyBox('▤','اطلاعاتی برای گزارش وجود ندارد')}</div>
      <div class="card" ${drill("مبنای محاسبه سود",inv.map(x=>[x.date,x.number,money(x.total),"بهای خرید "+(x.items.every(i=>i.costPrice>0)?money(sum(x.items.map(i=>i.costPrice*i.qty))):"نامشخص")]))}><h3 class="card-title">برآورد سود ناخالص کالاها</h3><div class="amount ${estimatedGross===null?'muted':estimatedGross>=0?'green':'red'}" style="font-size:20px">${estimatedGross===null?'برای محاسبه، قیمت خرید همه کالاهای فروخته‌شده را ثبت کنید':money(estimatedGross,ws)}</div><div class="small muted">این برآورد از اختلاف قیمت فروش و خرید کالاها پس از تخفیف به دست می‌آید؛ هزینه‌های جاری در آن کسر نشده‌اند.</div></div>
      <div class="footer-note">بازه گزارش: ${dateFa(start)} تا ${dateFa(end)}</div>`;
  }

  function renderAccountSummary(){
    const email=cloudUser?.email||'';
    const name=cloudUser?.displayName||'';
    const uidValue=cloudUser?.uid||accessUid||'';
    const mainLabel=email||name||(uidValue?`شناسه ${uidValue}`:'حسابی شناسایی نشده است');
    const providerLabel=offlineSession?'نشست محلیِ حساب تأییدشده':(email?'حساب واردشده':'حساب فعال');
    return `<div class="card account-summary"><div class="account-summary-main"><span class="account-summary-icon" aria-hidden="true">♙</span><div class="account-summary-text"><b>حساب متصل به برنامه</b><div class="account-summary-email" dir="auto">${escapeHtml(mainLabel)}</div><small>${providerLabel}</small></div></div></div>`;
  }

  function connected(){return !!cloudUser?.uid&&!cloudUser.isAnonymous&&cloudUser.uid===accessUid}
  function googleCard(){
    const online=connected()
    return `<div class="card"><h3 class="card-title">مجوز و همگام‌سازی گوگل</h3>
      ${online?'':'<p class="small muted">پس از اتصال حساب گوگل می‌توانید درخواست مجوز دائمی بفرستید.</p>'}
      <div class="cloud-buttons">${online?
        button('همگام‌سازی حساب گوگل','cloud-sync-now','secondary')+button('ارسال درخواست مجوز دائمی استفاده از برنامه','request-manager-access')+(guestUidHere()?button('برگشتن اطلاعات به حالت مهمان','review-guest','outline'):'')
        :button('اتصال به حساب گوگل','gate-login-google','secondary full')}</div>
      ${online?`<p role="status">${escapeHtml(cloudStatusText())}</p>`:''}</div>`;

  }
  function renderMore(){return `${pageHead('بخش‌های دیگر','مدیریت ابزارها و تنظیمات')}<div class="quick-grid">
      <button class="quick-tile" data-action="go-receivables"><span class="quick-icon" aria-hidden="true">↙</span><span><b>لیست طلب‌ها</b><small>موعد دریافت</small></span></button><button class="quick-tile" data-action="go-payables"><span class="quick-icon" aria-hidden="true">↗</span><span><b>لیست بدهی‌ها</b><small>موعد پرداخت</small></span></button>
    <button class="quick-tile" data-action="go-products"><span class="quick-icon">▦</span><span><b>لیست کالاها و خدمات</b><small>تعریف کالا و دسته‌بندی</small></span></button>

    <button class="quick-tile" data-action="go-expenses"><span class="quick-icon">−</span><span><b>هزینه‌ها</b><small>ثبت مخارج</small></span></button>
    <button class="quick-tile" data-action="go-checks"><span class="quick-icon">✓</span><span><b>چک‌ها</b><small>چک‌های دریافتی و پرداختی</small></span></button>
    <button class="quick-tile" data-action="go-settings"><span class="quick-icon">⚙</span><span><b>تنظیمات</b><small>کسب‌وکار و واحد پول</small></span></button>
    <button class="quick-tile" data-action="go-backup"><span class="quick-icon">⇧</span><span><b>پشتیبان‌گیری و بازیابی اطلاعات</b></span></button>
    </div>${connected()?button("خروج از حساب","cloud-signout","danger full logout-large"):""}<div class="card" style="margin-top:13px"><h3 class="card-title">درباره برنامه</h3><p class="small">این برنامه با هدف ساده‌تر کردن حسابداری برای کسب‌وکارهای کوچک و متوسط طراحی و توسعه داده شده است. من سعید ، توسعه‌دهنده مستقل، تلاش کرده‌ام تجربه‌ای ساده، سریع و کاربردی بسازم. نظرات و پیشنهادهای شما به بهبود برنامه کمک می‌کند.</p><div class="small"><b>📩 برای ارتباط و ارسال بازخورد:</b><br>آیدی تلگرام: <a href="https://t.me/SS73_z" target="_blank" rel="noopener">SS73_z</a></div></div>`;}

  function renderChecks(){
    const ws=activeWs();
    const checks=[...(ws.payments||[]).filter(x=>x.method==='چک').map(x=>({kind:'received',date:x.date,time:x.time||'',dueTime:x.dueTime||'09:00',dueDate:x.dueDate||x.date,amount:x.amount,name:customerById(x.customerId)?.name||'طرف حساب حذف‌شده',note:x.reference||x.note||'',id:x.id})),...[...ws.expenses,...ws.adjustments.filter(x=>x.kind==='payout')].filter(x=>x.method==='چک').map(x=>({kind:'issued',date:x.date,time:x.time||'',dueTime:x.dueTime||'09:00',dueDate:x.dueDate||x.date,amount:x.amount,name:x.title||customerById(x.customerId)?.name,note:x.note||'',id:x.id}))].sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.date.localeCompare(b.date));
    const received=checks.filter(x=>x.kind==='received'),issued=checks.filter(x=>x.kind==='issued');
    const group=(title,rows,kind)=>`<div class="card"><h3 class="card-title">${title}</h3>${rows.length?`<div class="list">${rows.map(x=>`<div class="list-row"><div class="row-main"><b>${escapeHtml(x.name)}</b><div class="row-sub">ثبت ${dateFa(x.date)}${x.time?' · '+escapeHtml(x.time):''} · سررسید ${dateFa(x.dueDate)} · ${escapeHtml(x.dueTime)}${x.note?' · '+escapeHtml(x.note):''}</div></div><b class="amount ${kind==='received'?'green':'red'}">${money(x.amount,ws)}</b></div>`).join('')}</div>`:emptyBox('✓','چکی ثبت نشده')}</div>`;
    return `${pageHead('چک‌های دریافتی و پرداختی','فهرست همه چک‌های ثبت‌شده')}${detailStat(records(received),'جمع چک‌های دریافتی',money(sum(received.map(x=>x.amount)),ws),'')}${detailStat(records(issued),'جمع چک‌های صادرشده',money(sum(issued.map(x=>x.amount)),ws),'')}${group('چک‌های دریافتی',received,'received')}${group('چک‌های صادرشده',issued,'issued')}`;
  }
  function renderSettings(){
    const ws=activeWs(),p=ws.invoiceProfile||{};
    const entitlement=window.DHCloud?.getEntitlement?.()||{};

    return `${pageHead('تنظیمات','اطلاعات کسب‌وکار و مشخصات چاپ فاکتور')}
      ${renderAccountSummary()}${googleCard()}
      <div class="card"><h3 class="card-title">کسب‌وکار فعال</h3><div class="field"><label>نام کسب‌وکار</label><input id="ws-name" value="${escapeHtml(ws.name)}"></div><div class="field"><label>واحد پول</label><select id="ws-currency">${['تومان','ریال','افغانی','دلار','یورو','لیر','منات','سایر'].map(x=>`<option ${ws.currency===x?'selected':''}>${x}</option>`).join('')}</select></div><button class="btn full" data-action="save-settings">ذخیره تنظیمات کسب‌وکار</button></div>
      <div class="card"><div class="settings-pair"><button class="btn secondary" data-action="manage-categories">دسته‌بندی کالاها</button><button class="btn secondary" data-action="switch-workspace">کسب‌وکارهای من</button></div><label class="inline-choice"><input id="allow-negative-stock" type="checkbox" ${ws.allowNegativeStock?"checked":""}>اجازه صدور فاکتور فروش برای کالای فاقد موجودی در انبار</label></div>
      <div class="card" id="invoice-profile-card"><h3 class="card-title">اطلاعات درج شونده روی فاکتور</h3><p class="small muted">این اطلاعات هنگام چاپ یا ذخیره فاکتور به‌صورت PDF درج می‌شوند.</p>
        <div class="field"><label>نام فروشگاه</label><input id="invoice-store-name" value="${escapeHtml(p.storeName||'')}" placeholder="در صورت خالی بودن، نام کسب‌وکار نمایش داده می‌شود"></div>
        <div class="field"><label>آدرس فروشگاه</label><textarea id="invoice-store-address" rows="2">${escapeHtml(p.address||'')}</textarea></div>
        <div class="field"><label>مهر و امضای فروشنده (متن)</label><textarea id="invoice-seller-stamp" rows="2" placeholder="نام فروشنده یا متن امضا">${escapeHtml(p.sellerStamp||'')}</textarea></div>
        <div class="field"><label>تصویر مهر یا امضای فروشنده (اختیاری)</label><input id="invoice-seller-signature-file" type="file" accept="image/*">${p.sellerSignature?`<img class="settings-image-preview" src="${escapeHtml(p.sellerSignature)}" alt="مهر و امضای فروشنده">`:''}</div>
        <div class="field"><label>لوگوی فروشگاه</label><input id="invoice-logo-file" type="file" accept="image/*">${p.logo?`<img class="settings-image-preview" src="${escapeHtml(p.logo)}" alt="لوگوی فروشگاه">`:''}</div>
        <div class="field"><label>تصویر مهر فروشگاه</label><input id="invoice-stamp-file" type="file" accept="image/*">${p.stamp?`<img class="settings-image-preview" src="${escapeHtml(p.stamp)}" alt="مهر فروشگاه">`:''}</div>
        <div class="field"><label>اطلاعات پرداخت (شماره کارت، شبا، حساب و ...)</label><textarea id="invoice-payment-info" rows="3">${escapeHtml(p.paymentInfo||'')}</textarea></div>
        <button hidden class="btn full" data-action="save-invoice-profile">ذخیره مشخصات فاکتور</button>
      </div>
      <div class="card"><h3 class="card-title">رنگ و کنتراست برنامه</h3><div class="form-grid"><div class="field"><label for="app-theme">رنگ برنامه</label><select id="app-theme"><option value="green" ${data.appearance?.theme!=='blue'&&data.appearance?.theme!=='purple'&&data.appearance?.theme!=='teal'?'selected':''}>سبز</option><option value="blue" ${data.appearance?.theme==='blue'?'selected':''}>آبی</option><option value="purple" ${data.appearance?.theme==='purple'?'selected':''}>بنفش</option><option value="teal" ${data.appearance?.theme==='teal'?'selected':''}>فیروزه‌ای</option></select></div><div class="field"><label for="app-contrast">کنتراست پس‌زمینه و خطوط جداکننده</label><input id="app-contrast" type="range" min="0" max="100" value="${Number(data.appearance?.contrast??45)}"></div></div><button class="btn secondary full" data-action="save-appearance">ذخیره ظاهر برنامه</button></div>
      <div class="card"><h3 class="card-title">ویرایش عبارت‌ها و اندازه نوشته</h3><p class="small muted">فهرست مرکزی عبارت‌های صفحات را باز کنید یا ویرایش متن با لمس آن را روشن کنید. متن، اندازه، ضخامت و جابه‌جایی محدود هر عبارت قابل تنظیم است.</p><div class="notice">عبارت‌های ساخته‌شده از نام مشتری یا کالا، مبلغ، شناسه و ورودی‌های ثبت‌شده خودکار هستند و برای حفظ داده‌ها قفل می‌مانند.</div><button class="btn secondary full" data-action="phrase-catalog">فهرست مرکزی عبارت‌ها</button><button class="btn outline full" style="margin-top:8px" data-action="enable-phrase-edit">شروع ویرایش متن با لمس آن عبارت‌ها</button></div>
      <div class="card"><h3 class="card-title">عکس پروفایل</h3><div class="profile-picture-row">${data.profilePhoto?`<img class="profile-picture-preview" src="${escapeHtml(data.profilePhoto)}" alt="عکس پروفایل">`:'<div class="profile-picture-preview profile-placeholder">د</div>'}<div class="small muted">تصویر از دستگاه انتخاب می‌شود؛ حداکثر حجم فایل ۸ مگابایت است.</div></div><div class="field"><label for="profile-picture-file">انتخاب عکس</label><input id="profile-picture-file" type="file" accept="image/*"></div><button class="btn secondary full" data-action="save-profile-photo">ذخیره عکس پروفایل</button></div>
      ${entitlement.isAdmin===true?'<div class="card"><h3 class="card-title">مدیریت درخواست‌های مجوز</h3><p class="small muted">این بخش فقط برای مدیر برنامه فعال است. مدیر می‌تواند درخواست را بپذیرد یا رد کند و مجوز قبلی را لغو کند؛ کاربران دیگر امکان تأیید مجوز را ندارند.</p><button class="btn secondary full" data-action="admin-access-requests">مشاهدهٔ درخواست‌ها</button></div>':''}
      <div class="card"><h3 class="card-title">داده‌ها و امنیت</h3><div class="notice">پاک کردن داده‌های مرورگر، حذف برنامه یا خرابی گوشی ممکن است اطلاعات محلی را از بین ببرد. مرتباً پشتیبان کامل بگیرید و فایل آن را در جای امن دیگری نگه دارید.</div><button class="btn secondary full" data-action="go-backup">پشتیبان‌گیری و بازیابی اطلاعات</button><button class="btn danger full" style="margin-top:8px" data-action="reset-accounting">پاک کردن کل اطلاعات برنامه</button><div class="excel-actions"><button class="btn outline" data-action="excel">خروجی اکسل</button><button class="btn outline" data-action="share-excel">اشتراک‌گذاری اکسل</button></div></div>
      <button class="btn full" data-action="assistant">دستیار هوش مصنوعی</button>`;

  }

  async function openAccessRequests(){
    try{
      const rows=await window.DHCloud.listAccessRequests();
      const html=rows.length?`<div class="list">${rows.map(r=>`<div class="list-row"><div class="row-main"><b>${escapeHtml(r.display_name||r.email||r.uid)}</b><div class="row-sub">${escapeHtml(r.email||r.uid)} · ${escapeHtml(r.status||'در انتظار')}</div></div><div class="actions"><button class="btn small-btn" data-action="admin-approve-access" data-id="${escapeHtml(r.uid)}">اعطای مجوز</button><button class="btn danger small-btn" data-action="admin-deny-access" data-id="${escapeHtml(r.uid)}">رد / لغو مجوز</button></div></div>`).join('')}</div>`:emptyBox('✓','درخواستی ثبت نشده است');
      modal('درخواست‌های مجوز',`<div class="notice">اقدام‌های این پنجره فقط با حساب مدیر برنامه پذیرفته می‌شوند. کاربران نمی‌توانند درخواست خودشان را تأیید کنند.</div>${html}<div class="modal-actions"><button class="btn outline" data-action="close-modal">بستن</button></div>`);
    }catch(error){toast(error.message||'دریافت درخواست‌ها انجام نشد.');}
  }
  async function decideAccess(uid,enabled){
    try{await window.DHCloud.setAccessApproval(uid,enabled);toast(enabled?'مجوز فعال شد.':'مجوز غیرفعال شد.');await openAccessRequests();}
    catch(error){toast(error.message||'تغییر مجوز انجام نشد.');}
  }

  function openResetDialog(){
    const ws=activeWs();
    modal('پاک کردن کل اطلاعات برنامه',`<div class="notice">اطلاعات مالی و کالاهای گزینه انتخاب‌شده پاک می‌شوند. پیش از ادامه، در صورت نیاز فایل پشتیبان بگیرید.</div><div class="field"><label><input type="radio" name="reset-scope" value="active" checked> فقط کسب‌وکار فعال: ${escapeHtml(ws?.name||'')}</label></div><div class="field"><label><input type="radio" name="reset-scope" value="all"> همه کسب‌وکارها و سوابق این حساب</label></div><div class="modal-actions"><button class="btn danger" data-action="reset-confirm">ادامه و تأیید نهایی</button><button class="btn outline" data-action="close-modal">انصراف</button></div>`);
  }
  async function performAccountingReset(){
    const scope=$('input[name="reset-scope"]:checked', $('#modal-root'))?.value||'active';
    const old=activeWs(),name=old?.name||'کسب‌وکار من',currency=old?.currency||'تومان';
    const count=scope==='all'?(data.workspaces||[]).length:1;
    if(!confirm(scope==='all'?`تمام اطلاعات ${count} کسب‌وکار و سوابق مالی این حساب برای همیشه پاک شود؟`:`تمام اطلاعات کسب‌وکار «${name}» و سوابق مالی آن برای همیشه پاک شود؟`))return;
    if(scope==='all'){const fresh=newWorkspace();data.workspaces=[fresh];data.activeWorkspaceId=fresh.id;}
    else{const fresh=newWorkspace(name);fresh.currency=currency;data.workspaces=data.workspaces.map(w=>w.id===old.id?fresh:w);data.activeWorkspaceId=fresh.id;}
    closeModal();page='dashboard';homeTab='counterparties';selectedCustomerId=null;pageStack=[];await dbSave();render();toast('اطلاعات انتخاب‌شده از ابتدا تنظیم شد.');
  }
  async function imageFileToDataUrl(file){
    if(!file)return '';
    if(!file.type.startsWith('image/'))throw new Error('فایل انتخاب‌شده تصویر نیست.');
    if(file.size>5*1024*1024)throw new Error('حجم هر تصویر باید کمتر از ۵ مگابایت باشد.');
    const raw=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('خواندن تصویر انجام نشد.'));reader.readAsDataURL(file);});
    const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('تصویر انتخاب‌شده قابل بازکردن نیست.'));img.src=raw;});
    const scale=Math.min(1,1200/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',0.82);
  }
  async function profilePhotoToDataUrl(file){
    if(!file)return '';if(!file.type.startsWith('image/'))throw new Error('فایل انتخاب‌شده تصویر نیست.');
    if(file.size>8*1024*1024)throw new Error('حجم تصویر پروفایل باید کمتر از ۸ مگابایت باشد.');
    const raw=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('خواندن تصویر انجام نشد.'));reader.readAsDataURL(file);});
    const img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('تصویر انتخاب‌شده قابل بازکردن نیست.'));image.src=raw;});
    const scale=Math.min(1,512/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',0.84);
  }
  async function saveProfilePhoto(){
    const file=$('#profile-picture-file')?.files?.[0];if(!file){toast('ابتدا یک تصویر انتخاب کنید.');return;}
    data.profilePhoto=await profilePhotoToDataUrl(file);await dbSave();render();toast('عکس پروفایل ذخیره شد.');
  }
  async function saveInvoiceProfile(){
    if(!sessionAllowedForCurrentTab())return;const ws=activeWs(),old=ws.invoiceProfile||{},logoFile=$('#invoice-logo-file')?.files?.[0],stampFile=$('#invoice-stamp-file')?.files?.[0],sellerSignatureFile=$('#invoice-seller-signature-file')?.files?.[0];
    const logo=logoFile?await imageFileToDataUrl(logoFile):(old.logo||''),stamp=stampFile?await imageFileToDataUrl(stampFile):(old.stamp||''),sellerSignature=sellerSignatureFile?await imageFileToDataUrl(sellerSignatureFile):(old.sellerSignature||'');
    if(!sessionAllowedForCurrentTab()||activeWs()!==ws||!$('#invoice-profile-card'))return;ws.invoiceProfile={storeName:$('#invoice-store-name').value.trim(),address:$('#invoice-store-address').value.trim(),sellerStamp:$('#invoice-seller-stamp').value.trim(),sellerSignature,logo,stamp,paymentInfo:$('#invoice-payment-info').value.trim()};
    ws.printSetupTipDismissed=true;await dbSave();const btn=$('[data-action=save-invoice-profile]');if(btn&&sessionAllowedForCurrentTab()&&activeWs()===ws){btn.textContent='مشخصات جدید فاکتور ذخیره شد';btn.disabled=true;}
  }
  for(const name of ['input','change'])document.addEventListener(name,e=>{
    if(!e.target.matches('#invoice-profile-card input,#invoice-profile-card textarea'))return
    const btn=$('[data-action=save-invoice-profile]')
    btn.hidden=false;btn.disabled=false;btn.textContent='ذخیره مشخصات فاکتور'
  })
  function maybeShowPrintSetupTip(){
    if(!accessGranted||!data||!activeWs()||data._meta?.printSetupTipShown)return;
    data._meta={...(data._meta||{}),printSetupTipShown:true};dbSave().catch(console.error);
    modal('یادآوری راه‌اندازی اولیه',`<div class="notice">برای اینکه فاکتورهای چاپی اطلاعات کامل داشته باشند، از بخش تنظیمات نام فروشگاه، آدرس، مهر و امضا، لوگو، مهر فروشگاه و اطلاعات پرداخت را ثبت کنید. این اطلاعات روی نسخه چاپی و PDF فاکتور درج می‌شوند.</div><div class="modal-actions"><button class="btn" data-action="go-settings">تکمیل تنظیمات فاکتور</button><button class="btn outline" data-action="dismiss-setup-tip">بعداً</button></div>`);
  }

  function renderBackup(){
    const uid=accessUid||''
    return `${pageHead('پشتیبان‌گیری یا بازیابی اطلاعات')}
    <div class="card backup-buttons">
      ${button('دریافت فایل پشتیبان از همه اطلاعات','backup')}
      ${button('اشتراک‌گذاری فایل پشتیبان','share-backup','secondary')}
      ${canRestore()?button('بازنشانی فایل پشتیبان','restore','outline'):''}
    </div>
    <div class="card backup-buttons"><h3 class="card-title">همگام‌سازی و پشتیبان‌گیری با حساب گوگل</h3>
      <bdi class="backup-uid">UID: ${escapeHtml(uid)}</bdi>${button('کپی شناسه','copy-cloud-uid','outline')}
      ${connected()?button('همگام‌سازی اکنون','cloud-sync-now')+button('خروج از حساب کاربری','cloud-signout','danger'):button('اتصال به حساب گوگل','gate-login-google')}
    </div>`
  }

  function render(){
    drillRows=[];
    if(!sessionAllowedForCurrentTab()){ $('#app').hidden=true; return; }
    applyAppearanceSettings();
    scheduleDues();
    const ws=activeWs(); $('#workspace-caption').textContent=ws?.name||'مدیریت فروش و حساب طرف حساب‌ها';
    const profileMark=$('.brand-mark');if(profileMark)profileMark.innerHTML=data.profilePhoto?`<img src="${escapeHtml(data.profilePhoto)}" alt="پروفایل">`:'د';
    $$('.nav-item').forEach(b=>{const activePage=['customer-detail','payments','transactions'].includes(page)?'dashboard':page==='purchases'?'invoices':page;b.classList.toggle('active',b.dataset.page===activePage||(['products','expenses','settings','backup','checks','receivables','payables'].includes(page)&&b.dataset.page==='more'));});

    const pages={backup:renderBackup,purchases:renderInvoices,receivables:renderDues,payables:renderDues,dashboard:renderDashboard,customers:renderCustomers,'customer-detail':renderCustomerDetail,products:renderProducts,inventory:renderInventory,invoices:renderInvoices,payments:renderPayments,expenses:renderExpenses,reports:renderReports,settings:renderSettings,checks:renderChecks,more:renderMore};
    $('#main').innerHTML=(pages[page]||renderDashboard)();
    applyPhraseCustomizations();
    if(phraseEditMode)$("#main").insertAdjacentHTML("afterbegin",`<div class="phrase-edit-toolbar"><button class="btn" data-action="pause-phrases">${phrasePaused?"شروع مجدد ویرایش":"توقف موقت ویرایش"}</button><button class="btn" data-action="disable-phrase-edit">پایان ویرایش</button></div>`);
  }
  function applyAppearanceSettings(){
    const palette={green:['#145c4b','#1d8067','#e7f3ef','20,92,75'],blue:['#23577d','#347eaa','#e8f2f8','35,87,125'],purple:['#5c477c','#7b61a2','#f0ebf7','92,71,124'],teal:['#146b68','#208b86','#e5f4f2','20,107,104']};
    const selected=palette[data?.appearance?.theme]||palette.green,root=document.documentElement;
    root.style.setProperty('--green',selected[0]);root.style.setProperty('--green-2',selected[1]);root.style.setProperty('--green-soft',selected[2]);
    const contrast=Math.max(0,Math.min(100,Number(data?.appearance?.contrast??45)))/100;
    root.style.setProperty('--bg','color-mix(in srgb,var(--green) '+(8+contrast*35)+'%,white)');
    root.style.setProperty('--accent-rgb',selected[3]);root.style.setProperty('--row-alpha',String((.025+contrast*.23).toFixed(3)));root.style.setProperty('--section-alpha',String((.16+contrast*.62).toFixed(3)));root.style.setProperty('--header-alpha',String((.08+contrast*.27).toFixed(3)));root.style.setProperty('--section-width',`${(1+contrast*1.5).toFixed(1)}px`);
  }

  const phraseSelector='h1,h2,h3,h4,label,button,p,small,b,strong,th,td,span';
  function phraseKey(element,text){
    const context=element.id||element.dataset.action||String(element.className||'').trim()||element.parentElement?.id||element.parentElement?.dataset.action||element.parentElement?.className||'';
    const raw=`${page}|${element.tagName}|${context}|${text}`;
    let hash=2166136261;for(let i=0;i<raw.length;i++){hash^=raw.charCodeAt(i);hash=Math.imul(hash,16777619);}return `p${(hash>>>0).toString(36)}`;
  }
  function phraseIsAutomatic(element,text){
    return !!element.closest('.row-title,.row-sub,.amount,.stat-value,.pill,.workspace-chip,.account-summary-email,.account-summary-uid,.invoice-line,.table-wrap,[data-dynamic]')||/[0-9۰-۹]/.test(text)||text.length>90;
  }
  function applyPhraseCustomizations(){
    const root=$('#main');if(!root||!data)return;
    for(const element of root.querySelectorAll(phraseSelector)){
      if(element.children.length)continue;
      const source=(element.textContent||'').trim();if(!source)continue;
      const key=phraseKey(element,source);element.dataset.phraseKey=key;element.dataset.phraseSource=source;const custom=data.uiTextStyles?.[key];if(!custom)continue;
      element.textContent=custom.text??source;
      if(Number.isFinite(Number(custom.fontSize)))element.style.fontSize=`${Math.max(10,Math.min(40,Number(custom.fontSize)))}px`;
      element.style.fontWeight=custom.bold?'700':'';
      const x=Math.max(-20,Math.min(20,Number(custom.offsetX)||0)),y=Math.max(-20,Math.min(20,Number(custom.offsetY)||0));
      element.style.transform=x||y?`translate(${x}px,${y}px)`:'';
    }
  }
  function phraseEditorForm(element){
    const source=element.dataset.phraseSource||(element.textContent||'').trim(),key=element.dataset.phraseKey||phraseKey(element,source),saved=data.uiTextStyles?.[key]||{},automatic=element.dataset.phraseAutomatic==='true'||phraseIsAutomatic(element,source);
    phraseEditTarget={key,source,automatic};
    const controls=automatic?`<div class="notice">این عبارت از اطلاعات ثبت‌شده ساخته شده و از این بخش قابل ویرایش نیست.</div>`:`<div class="field"><label for="phrase-edit-text">عبارت</label><textarea id="phrase-edit-text" rows="2">${escapeHtml(saved.text??source)}</textarea></div><div class="form-grid"><div class="field"><label for="phrase-edit-size">اندازه (۱۰ تا ۴۰ پیکسل)</label><input id="phrase-edit-size" type="number" min="10" max="40" value="${Number(saved.fontSize)||14}"></div><div class="field"><label><input id="phrase-edit-bold" type="checkbox" ${saved.bold?'checked':''}> ضخیم نمایش داده شود</label></div><div class="field"><label for="phrase-edit-x">جابه‌جایی افقی (۲۰− تا ۲۰ پیکسل)</label><input id="phrase-edit-x" type="number" min="-20" max="20" value="${Number(saved.offsetX)||0}"></div><div class="field"><label for="phrase-edit-y">جابه‌جایی عمودی (۲۰− تا ۲۰ پیکسل)</label><input id="phrase-edit-y" type="number" min="-20" max="20" value="${Number(saved.offsetY)||0}"></div></div><div class="modal-actions"><button class="btn" data-action="save-phrase-edit">ذخیره عبارت</button><button class="btn outline" data-action="close-modal">انصراف</button></div>`;
    modal('ویرایش عبارت صفحه',`${controls}<div class="tiny muted">بخش فعلی: ${escapeHtml(page)} · تغییرها در تنظیمات همین دستگاه و حساب ذخیره می‌شوند.</div>`);
  }
  function togglePhraseEdit(enabled){
    phrasePaused=false;phraseEditMode=enabled;document.body.classList.toggle('phrase-edit-mode',enabled);render();
    if(enabled)toast('برای ویرایش، روی یکی از عبارت‌های صفحه بزنید.');
  }
  async function savePhraseCustomization(){
    const target=phraseEditTarget;if(!target||target.automatic)return;
    const text=$('#phrase-edit-text')?.value.trim();if(!text){toast('عبارت نمی‌تواند خالی باشد.');return;}
    data.uiTextStyles={...(data.uiTextStyles||{}),[target.key]:{text,fontSize:Math.max(10,Math.min(40,Number($('#phrase-edit-size')?.value)||14)),bold:!!$('#phrase-edit-bold')?.checked,offsetX:Math.max(-20,Math.min(20,Number($('#phrase-edit-x')?.value)||0)),offsetY:Math.max(-20,Math.min(20,Number($('#phrase-edit-y')?.value)||0))}};
    phraseEditTarget=null;await dbSave();closeModal();if(phraseCatalogReturn){phraseCatalogReturn=false;openPhraseCatalog();}else render();toast('ظاهر این عبارت ذخیره شد.');
  }
  function openPhraseCatalog(){
    const previousPage=page,previousSearch=currentSearch,records=new Map(),renderers={dashboard:renderDashboard,customers:renderCustomers,'customer-detail':renderCustomerDetail,products:renderProducts,inventory:renderInventory,invoices:renderInvoices,payments:renderPayments,expenses:renderExpenses,reports:renderReports,settings:renderSettings,checks:renderChecks,more:renderMore,backup:renderBackup};
    currentSearch='';for(const [pageName,renderer] of Object.entries(renderers)){try{page=pageName;const holder=document.createElement('div');holder.innerHTML=renderer();for(const element of holder.querySelectorAll(phraseSelector)){if(element.children.length)continue;const source=(element.textContent||'').trim();if(!source)continue;const key=phraseKey(element,source);if(!records.has(key))records.set(key,{key,source,automatic:phraseIsAutomatic(element,source),page:pageName});}}catch(err){console.warn('Phrase catalog page skipped:',pageName,err);}}
    page=previousPage;currentSearch=previousSearch;phraseCatalogRecords=records;
    const pageNames={dashboard:'خانه',customers:'طرف‌حساب‌ها','customer-detail':'جزئیات طرف‌حساب',products:'کالاها و خدمات',inventory:'انبار',invoices:'فاکتورها',payments:'دریافت‌ها و پرداخت‌ها',expenses:'هزینه‌ها',reports:'گزارش‌ها',settings:'تنظیمات',checks:'چک‌ها',more:'بیشتر',backup:'پشتیبان'};
    const html=[...records.values()].sort((a,b)=>Number(a.automatic)-Number(b.automatic)||a.page.localeCompare(b.page)||a.source.localeCompare(b.source,'fa')).map(r=>{const custom=data.uiTextStyles?.[r.key],label=custom?.text??r.source;return `<div class="list-row phrase-catalog-row" data-phrase-search="${escapeHtml(`${r.source} ${label} ${pageNames[r.page]||r.page}`.toLowerCase())}"><div class="row-main"><b>${escapeHtml(label)}</b><div class="row-sub">${escapeHtml(pageNames[r.page]||r.page)}${r.automatic?' · خودکار و فقط‌خواندنی':''}</div></div>${r.automatic?'<span class="pill">خودکار</span>':`<button class="btn secondary small-btn" data-action="edit-phrase-catalog" data-id="${escapeHtml(r.key)}">ویرایش</button>`}</div>`;}).join('');
    modal('فهرست مرکزی عبارت‌ها',`<div class="field"><label for="phrase-catalog-search">جست‌وجو در عبارت‌ها</label><input id="phrase-catalog-search" placeholder="عبارت یا بخش برنامه..."></div><div class="list phrase-catalog-list">${html||'<div class="empty">عبارتی پیدا نشد.</div>'}</div><div class="tiny muted" style="margin-top:8px">فهرست از متن‌های ثابت صفحه‌های برنامه ساخته می‌شود. عبارت‌های متکی به داده‌های ثبت‌شده قفل هستند. برای دیدن متن‌های وابسته به داده، صفحه‌های مربوط را با اطلاعات خود باز کنید.</div><div class="modal-actions"><button class="btn outline" data-action="close-modal">بستن</button></div>`);
  }
  function choose(message,actions){
    return new Promise(resolve=>{
      const dialog=document.createElement('dialog');dialog.className='decision';
      const title=document.createElement('p');title.textContent=message;dialog.append(title);
      for(const [key,text] of actions){
        const button=document.createElement('button');button.type='button';button.className='btn '+(key?'':'outline');
        if(key==='delete')button.classList.add('delete-confirm');button.textContent=text;button.onclick=()=>dialog.close(key);dialog.append(button);
      }
      dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue)};
      document.body.append(dialog);dialog.showModal();(actions.some(([key])=>key==='delete')?dialog.querySelector('button'):dialog.lastChild).focus();
    });
  }
  function hint(parent,value){
    let el=$(':scope > .live-hint',parent);
    if(!el){el=document.createElement('small');el.className='live-hint';el.setAttribute('aria-live','polite');parent.append(el)}
    if(el.textContent!==value)el.textContent=value;
    el.hidden=!value;
  }
  function suffix(input,label){
    if(!input)return;
    if(!input.parentElement.matches('.number-wrap')){
      const wrap=document.createElement('div');wrap.className='number-wrap';input.before(wrap);wrap.append(input,document.createElement('span'));
    }
    input.nextElementSibling.textContent=label;input.setAttribute('aria-description',label);
  }
  function setupPicker(select){
    if(select.dataset.ready)return;
    const person=select.name==='customerId',title=person?'طرف حساب جدید':'تعریف کالا یا خدمت جدید';
    const create=()=>person?openCustomerFromInvoice():openProductFromInvoice(select.closest('[data-line]'));
    if(person&&!select.querySelector('option[value=""]')){const old=select.value;select.add(new Option('انتخاب طرف حساب',''),0);select.value=old}
    const empty=!Array.from(select.options).some(o=>o.value);
    select.dataset.ready='1';select.dataset.previous=select.value;
    select.add(new Option('＋ '+title,'__create__'),1);
    if(empty&&person&&select.id!=='invoice-customer'){
      const button=document.createElement('button');button.type='button';button.textContent='＋ '+title;button.className='btn secondary empty-create';
      button.onclick=create;select.after(button);select.hidden=true;select.required=false;
    }
  }
  function refreshHints(){
    const f=$('#modal-root form');if(!f||!data||!['due-form','invoice-form','payment-form','expense-form','product-form','customer-form','stock-form','adjustment-form'].includes(f.id))return;
    const person=f.querySelector('select[name=customerId]');if(person)setupPicker(person);
    if(f.id==='payment-form'){
      const check=f.elements.method.value==='چک'
      f.elements.reference.closest('.field').hidden=!check
      const area=$('#payment-invoice-area',f)
      const linked=modalMode?.settlementId||activeWs().payments.find(x=>x.id===modalMode?.id)?.settlementId
      area.closest('.field').hidden=!!linked||!area.querySelector('[data-invoice-allocation]')
    }
    const val=n=>f.elements.namedItem(n)?.value||'',currency=activeWs().currency;
    const cash=n=>fmt(n)+' '+currency;
    for(const input of $$('input[type=number]',f)){
      if(input.closest('.calendar')||input.matches('[data-unit-factor]'))continue;
      input.type='text';input.inputMode='decimal';input.dataset.decimal='1';
    }
    for(const input of $$('[data-unit-factor]:not([data-decimal])',f)){input.type='text';input.inputMode='decimal';input.dataset.decimal='1'}
    for(const input of $$('[data-decimal]',f)){
      if(input.matches('.line-qty,[name=qty],[name=initialQty],[data-unit-factor]'))continue;
      if(input.name!=='priceLarge'||val('salePriceMode')!=='margin')groupMoney(input);
      suffix(input,(input.name==='priceLarge'&&val('salePriceMode')==='margin')?'٪':currency)
    }
    const grid=$('.form-grid',f);
    if(f.id==='customer-form'){
      const amount=num(val('openingBalance')),name=val('name').trim()||'طرف حساب';
      const enabled=f.elements.hasOpening.checked;
      const box=$('#opening-fields',f);box.hidden=!enabled;box.disabled=!enabled;
      $('#opening-prompt',f).textContent='من با '+name+' مانده حساب دارم';
      f.elements.openingType.options[0].textContent=name+' به من بدهکار است';
      f.elements.openingType.options[1].textContent='من به '+name+' بدهکارم';
      $('label[for=openingBalance]',f).textContent='مانده حساب با '+name+' از ابتدا';
      hint(f.elements.openingType.closest('.field'),amount?'در شروع حساب، '+cash(amount)+(val('openingType')==='credit'?' به '+name+' بدهکارم.':' از '+name+' طلب دارم.'):'در شروع حساب، بدهی یا طلبی ندارم.');
    }
    if(f.id==='adjustment-form'){
      const c=customerById(val('customerId'));if(!c)return;
      const before=balanceAt(c,'9999-12-31',false,modalMode.id),after=before+num(val('amount'))*(val('type')==='credit'?-1:1);
      hint(grid,'مانده با احتساب همه سوابق، بدون این ثبت: '+balanceLabel(before)+' • پس از ثبت: '+balanceLabel(after));
    }
    if(f.id==='product-form'){
      const title=val('name').trim(),itemSuffix=title?' '+title:'',goods=val('itemKind')!=='service'
      const priceOn=f.elements.withPrice.checked,unitsOn=goods&&f.elements.withUnits.checked
      $('#units-toggle').hidden=!goods
      $('#units-toggle span').textContent='تعیین واحد بزرگ‌تر برای شمارش'+itemSuffix
      $('#price-heading').textContent='تعیین قیمت'+itemSuffix
      $('label[for=baseUnit]',f).textContent='کوچک‌ترین واحد شمارش'+(title?'ِ '+title:'')
      f.elements.salePriceMode.options[0].textContent='تعیین مستقیم قیمت فروش'+itemSuffix
      for(const [sel,on] of [['#units-panel',unitsOn],['#pricing-panel',priceOn]]){
        const panel=$(sel,f);panel.hidden=!on;panel.disabled=!on
      }
      if(unitsOn&&!$('#product-alt-units').children.length&&!f.dataset.startedUnits){
        f.dataset.startedUnits='1'
        $('#product-alt-units').innerHTML=unitRowHtml({name:'',factor:1},val('baseUnit')||'عدد')
      }
      updateProductPricePreview()
      const base=val('baseUnit').trim()||'واحد پایه',result=productFactorsFromForm(f);
      const suffixName=val('name').trim()?' ['+val('name').trim()+']':'';
      $('#base-cost-preview').previousElementSibling.textContent='قیمت خرید هر ' +base+suffixName+' (محاسبه خودکار)';
      $('#base-sale-preview').previousElementSibling.textContent='قیمت فروش هر ' +base+suffixName+' (محاسبه خودکار)';
      const service=val('itemKind')==='service';
      if(f.elements.initialUnit){
        const select=f.elements.initialUnit,box=select.closest('section'),current=select.value;
        box.hidden=service;f.elements.initialQty.disabled=service;
        if(!service&&result.units){
          const names=result.units.map(x=>x.name);
          if(JSON.stringify(names)!==select.dataset.list){
            select.dataset.list=JSON.stringify(names);
            select.replaceChildren(...names.map(name=>new Option(name,name)));
            select.value=names.includes(current)?current:base;
          }
          suffix(f.elements.initialQty,select.value);
          const qty=num(val('initialQty')),unit=result.units.find(x=>x.name===select.value);
          hint(box,qty&&unit?'با ثبت کالا، '+fmt(qty)+' '+unit.name+' معادل '+fmt(qty*unit.factor)+' '+base+' وارد انبار می‌شود.':'');
        }
      }
      $('.notice.product-note',f).textContent=service?'فروش این خدمت موجودی انبار را تغییر نمی‌دهد.':'موجودی و قیمت‌ها بر اساس «'+base+'» محاسبه می‌شوند.'+(f.elements.baseUnit.readOnly?' به دلیل سابقهٔ قبلی، تغییر این واحد ممکن نیست.':'');
      for(const row of $$('[data-unit-row]',f)){
        const name=$('[data-unit-name]',row).value.trim(),parent=$('[data-unit-parent]',row).value,factor=$('[data-unit-factor]',row);
        suffix(factor,parent);
        const u=result.units?.find(x=>x.name===name);
        hint(row,!name?'نام واحد بزرگ‌تر را وارد کنید.':result.error||('هر '+name+' چند '+parent+' است؟ هر '+name+' معادل '+fmt(num(factor.value))+' '+parent+(parent!==base&&u?' یا '+fmt(u.factor)+' '+base:'')+' است.'));
      }
      const cost=num(val('costPriceLarge')),percent=num(val('priceLarge'));
      hint(grid,result.error||(priceOn&&val('salePriceMode')==='margin'?'با خرید '+cash(cost)+' و افزایش '+fmt(percent)+'٪، قیمت فروش هر '+val('priceEntryUnit')+' برابر '+cash(cost*(1+percent/100))+' است.':''));
    }
    if(f.id==='invoice-form'){
      setupPicker($('#invoice-customer'));
      for(const row of $$('[data-line]',f)){
        const picker=$('.line-product',row);setupPicker(picker);
        const unit=$('.line-unit',row).value,qty=$('.line-qty',row),price=$('.line-price',row);
        suffix(qty,unit);$('.line-price',row).closest('.field').querySelector('label').textContent=(modalMode?.purchase?'قیمت خرید هر ':'قیمت فروش هر ')+(unit||'واحد');
        hint(row,unit?fmt(num(qty.value))+' '+unit+' × '+cash(num(price.value))+' = '+cash(num(qty.value)*num(price.value)):'');
      }
    }
    if(f.id==='stock-form'){
      const error=$('.stock-error',f);error.textContent='';
      const incoming=val('type')==='in',p=productById(val('productId')),unit=productUnits(p).find(u=>u.name===val('unit'));
      $('button[type=submit]',f).textContent=incoming?'ثبت ورود کالا به انبار':'ثبت خروج کالا از انبار';
      suffix(f.elements.qty,unit?.name||'');
      if(!unit||!p){hint(f.elements.qty.closest(".field"),'');hint(grid,"");return}
      const q=num(val('qty')),base=q*unit.factor,now=productStock(activeWs(),p.id),next=now+(incoming?base:-base);
      if(!incoming&&next< -1e-8)error.textContent=(activeWs().allowNegativeStock?'هشدار، موجودی منفی می‌شود.':'خروج ممکن نیست. موجودی کافی نیست.')+' موجودی '+fmt(now)+' '+p.baseUnit+'، کسری '+fmt(-next)+' '+p.baseUnit;
      hint(f.elements.qty.closest('.field'),(incoming?'ورود ':'خروج ')+fmt(q)+' '+unit.name+' '+p.name+(incoming?' به انبار':' از انبار')+(unit.factor!==1?'، معادل '+fmt(base)+' '+p.baseUnit:'')+' • موجودی از '+fmt(now)+' به '+fmt(next)+' '+p.baseUnit+' می‌رسد.'+(next<0?' کسری: '+fmt(-next)+' '+p.baseUnit:''));

    }
  }
  function validateNumber(input){
    const value=toLatinDigits(input.value.trim()).replace(/[٬,]/g,'').replace(/٫/g,'.');
    const valid=!value&&!input.required||/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)&&Number.isFinite(+value)&&+value>=Number(input.min||0);
    input.setCustomValidity(valid?'':'عدد معتبر با حداقل '+fmt(input.min||0)+' وارد کنید.');
    return valid;
  }
  document.addEventListener('input',e=>{
    if(e.target.matches('[data-decimal]'))validateNumber(e.target);
    if(e.target.matches('select[name=customerId],.line-product')&&e.target.value==='__create__')e.stopImmediatePropagation();
  },true);
  document.addEventListener('change',e=>{
    const t=e.target;if(!t.matches('select[name=customerId],.line-product'))return;
    if(t.value==='__create__'){
      e.stopImmediatePropagation();t.value=t.dataset.previous||'';
      if(t.name==='customerId')openCustomerFromInvoice();else openProductFromInvoice(t.closest('[data-line]'));
    }else t.dataset.previous=t.value;
  },true);
  for(const name of ['change','input','click'])document.addEventListener(name,e=>{if(e.target.closest('#modal-root'))queueMicrotask(refreshHints)});


  function modal(title,body,submitLabel='ذخیره'){
    $('#modal-root').innerHTML=`<div class="modal-backdrop" data-backdrop><section class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h2>${title}</h2><button class="close-btn" data-action="close-modal" aria-label="بستن">×</button></div>${body}</section></div>`;
    refreshHints();
  }
  function closeModal(){ $('#modal-root').innerHTML='';modalMode=null;closeJalaliCalendar(); }
  function field(name,label,value='',type='text',opts={}){
    const idAttr=opts.id||name;const req=opts.required?'required':'';const placeholder=opts.placeholder?`placeholder="${escapeHtml(opts.placeholder)}"`:'';const list=opts.list?`list="${escapeHtml(opts.list)}"`:'';
    if(type==='date') return `<div class="field ${opts.span?'span-2':''}"><label for="${idAttr}">${label}${opts.required?' *':''}</label><div class="date-input-wrap"><input id="${idAttr}" name="${name}" type="text" inputmode="none" autocomplete="off" data-jalali-date readonly value="${escapeHtml(jalaliInput(value))}" placeholder="انتخاب تاریخ شمسی" ${req}><button class="date-picker-btn" type="button" data-action="open-calendar" data-date-id="${idAttr}" aria-label="انتخاب تاریخ">▦ تقویم</button></div></div>`;
    const numeric=type==='number';
    return `<div class="field ${opts.span?'span-2':''}"><label for="${idAttr}">${label}${opts.required?' *':''}</label><input id="${idAttr}" name="${name}" type="${type}" value="${escapeHtml(value)}" ${req} ${placeholder} ${list} ${numeric?'step="any" inputmode="decimal"':''} ${opts.min!==undefined?`min="${opts.min}"`:''} ${opts.readonly?'readonly':''}></div>`;
  }
  function selectField(name,label,options,value='',span=false){return `<div class="field ${span?'span-2':''}"><label>${label}</label><select name="${name}">${options.map(o=>`<option value="${escapeHtml(o.value)}" ${String(o.value)===String(value)?'selected':''}>${escapeHtml(o.label)}</option>`).join('')}</select></div>`;}

  function openCustomerForm(customer=null){
    modalMode={kind:'customer',id:customer?.id};
    const c=customer||{};
    const body=`<form id="customer-form"><div class="form-grid">${field('name','نام شخص یا فروشگاه',c.name||'','text',{required:true,span:true})}
      ${selectField('kind','نوع طرف حساب',[{value:'person',label:'شخص'},{value:'store',label:'فروشگاه'}],c.kind||'person')}
      ${field('phone','شماره تماس',c.phone||'','tel')}${field('address','آدرس',c.address||'','text',{span:true})}
      <label class="opening-toggle span-2"><input type="checkbox" name="hasOpening" ${num(c.openingBalance)?"checked":""}><span id="opening-prompt"></span></label><fieldset class="span-2 form-grid" id="opening-fields" hidden disabled>
      ${field('openingBalance','مانده حساب از ابتدا',c.openingBalance||0,'number',{min:0})}${field('openingDate','تاریخ مانده حساب از ابتدا',c.openingDate||c.createdAt||today(),'date',{required:true})}${field('openingTime','ساعت مانده حساب از ابتدا',c.openingTime||'00:00','time',{required:true})}
      ${selectField('openingType','چه کسی بدهکار است؟',[{value:'debit',label:'طرف حساب به من بدهکار است'},{value:'credit',label:'من به طرف حساب بدهکارم'}],c.openingType||'debit')}
      </fieldset>
      <div class="field span-2"><label>توضیحات</label><textarea name="notes">${escapeHtml(c.notes||'')}</textarea></div></div>
      <div class="modal-actions"><button class="btn" type="submit">${customer?'ذخیره تغییرات':'ثبت طرف حساب'}</button><button class="btn outline" type="button" data-action="close-modal">انصراف</button></div></form>`;
    modal(customer?'ویرایش طرف حساب':'طرف حساب جدید',body);
  }

  function unitRowHtml(unit={},baseUnit='عدد',allUnits=[]){
    const parent=unit.parentUnit||baseUnit, parentFactor=unit.parentFactor??unit.factor??1;
    const options=[baseUnit,...allUnits.filter(x=>x&&x!==baseUnit)].filter((x,i,a)=>a.indexOf(x)===i);
    return `<div class="unit-row" data-unit-row><input data-unit-name value="${escapeHtml(unit.name||'')}" placeholder="نام واحد؛ مثلاً کارتن"><span class="unit-relation"><input data-unit-factor type="number" min="0.000001" step="any" value="${escapeHtml(parentFactor)}" aria-label="ضریب تبدیل"><select data-unit-parent aria-label="واحد مرجع">${options.map(name=>`<option value="${escapeHtml(name)}" ${name===parent?'selected':''}>${escapeHtml(name)}</option>`).join('')}</select></span><button class="btn danger small-btn" type="button" data-action="remove-unit-row">×</button></div>`;
  }
  function productFactorsFromForm(form){
    const base=(form.elements.baseUnit?.value||'').trim();if(!base)return {error:'واحد پایه را مشخص کنید.'};
    const rows=form.elements.itemKind.value==='service'||!form.elements.withUnits.checked?[]:$$('.unit-row',form).map(row=>({name:$('[data-unit-name]',row).value.trim(),multiplier:num($('[data-unit-factor]',row).value),parent:$('[data-unit-parent]',row).value})).filter(x=>x.name);
    const names=new Set([base]);for(const row of rows){if(names.has(row.name))return {error:'نام واحدها باید یکتا و متفاوت از واحد پایه باشد.'};names.add(row.name);if(row.multiplier<=0)return {error:'ضریب تبدیل هر واحد باید بیشتر از صفر باشد.'};if(!row.parent||!names.has(row.parent)&&!rows.some(x=>x.name===row.parent))return {error:`واحد مرجع «${row.parent}» برای «${row.name}» معتبر نیست.`};}
    const map=new Map(rows.map(row=>[row.name,row])),factors=new Map([[base,1]]),visiting=new Set();
    function resolve(name){if(factors.has(name))return factors.get(name);if(visiting.has(name))throw new Error('در تبدیل واحدها چرخه یا ناسازگاری وجود دارد. هر واحد باید در نهایت به واحد پایه برسد.');const row=map.get(name);if(!row)throw new Error(`واحد مرجع «${name}» تعریف نشده است.`);visiting.add(name);const value=resolve(row.parent)*row.multiplier;visiting.delete(name);if(!Number.isFinite(value)||value<=0)throw new Error('ضریب تبدیل واحدها معتبر نیست.');factors.set(name,value);return value;}
    try{rows.forEach(row=>resolve(row.name));}catch(err){return {error:err.message};}
    return {base,units:[{name:base,factor:1},...rows.map(row=>({name:row.name,factor:factors.get(row.name),parentUnit:row.parent,parentFactor:row.multiplier}))]};
  }
  function updateUnitParentOptions(){
    const form=$('#product-form');if(!form)return;const base=(form.elements.baseUnit?.value||'').trim();const names=[base,...$$('[data-unit-name]',form).map(x=>x.value.trim()).filter(Boolean)];
    $$('.unit-row',form).forEach(row=>{const select=$('[data-unit-parent]',row),current=select.value;const own=$('[data-unit-name]',row).value.trim();select.innerHTML=names.filter(n=>n&&n!==own).map(n=>`<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');select.value=names.includes(current)&&current!==own?current:base;});
  }
  function updateProductPricePreview(){
    const form=$('#product-form');if(!form)return;const result=productFactorsFromForm(form),costPreview=$('#base-cost-preview'),salePreview=$('#base-sale-preview');
    if(result.error){costPreview.textContent='—';salePreview.textContent='—';return;}
    const select=form.elements.priceEntryUnit,previous=select?.value;
    if(select){
      const names=result.units.map(u=>u.name),key=JSON.stringify(names)
      if(select.dataset.units!==key){
        select.dataset.units=key
        select.replaceChildren(...names.map(name=>new Option(name,name)))
        select.value=names.includes(previous)?previous:result.base
      }
    }
    const entry=result.units.find(u=>u.name===select?.value)||result.units[0],saleMode=form.elements.salePriceMode?.value||'fixed';
    const costInput=num(form.elements.costPriceLarge?.value),saleInput=num(form.elements.priceLarge?.value);
    const costBase=costInput/entry.factor;
    const saleBase=saleMode==='margin'?costBase*(1+saleInput/100):saleInput/entry.factor;
    const entryUnit=entry.name+(form.elements.namedItem('name').value.trim()?' ['+form.elements.namedItem('name').value.trim()+']':'');
    select.hidden=result.units.length<2;
    const costLabel=$('label[for="costPriceLarge"]',form),saleLabel=$('label[for="priceLarge"]',form);
    if(costLabel)costLabel.textContent=`قیمت خرید هر ${entryUnit}`;
    if(saleLabel)saleLabel.textContent=saleMode==='margin'?`درصد افزایش روی قیمت خرید هر ${entryUnit}`:`قیمت فروش هر ${entryUnit}`;

    costPreview.textContent=form.elements.costPriceLarge.value?money(costBase):'—';salePreview.textContent=form.elements.priceLarge.value?money(saleBase):'—';
  }
  function openProductForm(product=null){
    if(!product&&!ensureTrialCapacity('product'))return;
    const ws=activeWs(),p=product||{};modalMode={kind:'product',id:product?.id};
    const cats=ws.categories.map(c=>({value:c.name,label:c.name}));if(p.category&&!cats.some(c=>c.value===p.category))cats.push({value:p.category,label:p.category});
    const baseUnit=p.baseUnit||p.unit||'عدد';const baseLocked=!!product&&(ws.stockMovements||[]).some(m=>m.productId===product.id)||!!product&&ws.invoices.some(i=>i.stockApplied&&i.items.some(it=>it.productId===product.id));const extras=(Array.isArray(p.units)?p.units:[]).filter(u=>u.name&&u.name!==baseUnit);
    const allNames=extras.map(u=>u.name);

    const unitRows=extras.map(u=>unitRowHtml({...u,parentUnit:u.parentUnit||baseUnit,parentFactor:u.parentFactor??u.factor},baseUnit,allNames)).join('');
    const subcategoryCounts=new Map();ws.products.map(x=>String(x.subcategory||'').trim()).filter(Boolean).forEach(name=>subcategoryCounts.set(name,(subcategoryCounts.get(name)||0)+1));const subcategoryOptions=[...subcategoryCounts].sort((a,b)=>b[1]-a[1]).map(([name])=>name);
    const body=`<form id="product-form"><div class="form-grid"><div class="kind-choice span-2"><b>نوع</b><label><input type="radio" name="itemKind" value="goods" ${!p.service?'checked':''} ${baseLocked?'disabled':''}> کالا</label>
        <label><input type="radio" name="itemKind" value="service" ${p.service?'checked':''} ${baseLocked?'disabled':''}> خدمت</label></div>${field('name','نام کالا یا خدمت',p.name||'','text',{required:true,span:true})}<div class="catalog-row span-2">${field('sku','کد کالا',p.sku||'')}
      ${selectField('category','دسته اصلی',[{value:'',label:'بدون دسته'},...cats,{value:'__new__',label:'＋ دسته جدید'}],p.category??(cats[0]?.value||''))}

      ${field('subcategory','زیردسته',p.subcategory||'','text',{list:'product-subcategory-options'})}<datalist id="product-subcategory-options">${subcategoryOptions.map(name=>`<option value="${escapeHtml(name)}"></option>`).join('')}</datalist></div>      <div id="new-category-field" class="field" hidden><label for="new-category-name">نام دسته جدید</label><input id="new-category-name" name="newCategoryName" placeholder="نام دسته را وارد کنید"></div>
      ${field('baseUnit','کوچک‌ترین واحد شمارش',baseUnit,'text',{span:true,required:true,readonly:baseLocked})}
      <label id="units-toggle" class="inline-choice span-2"><input type="checkbox" name="withUnits" ${extras.length&&!p.service?'checked':''}><span>تعیین واحد بزرگ‌تر</span></label>
      <fieldset id="units-panel" class="span-2 product-panel"><div class="small muted" style="margin-bottom:8px">برای هر واحد بزرگ‌تر بنویسید چند واحد کوچک‌تر در آن جا می‌گیرد. مثلاً هر کارتن ۶ بسته و هر بسته ۴ عدد است.</div><div id="product-alt-units">${unitRows}</div><button class="btn secondary small-btn" type="button" data-action="add-unit-row">＋ افزودن واحد تبدیل</button></fieldset>
      <label class="inline-choice span-2"><input type="checkbox" name="withPrice" ${p.price!=null||p.costPrice!=null?'checked':''}><span id="price-heading">تعیین قیمت</span></label>
      <fieldset id="pricing-panel" class="form-grid product-panel span-2">
      <div class="field"><label for="costPriceLarge">قیمت خرید</label><div class="price-entry"><input name="costPriceLarge" id="costPriceLarge" type="number" step="any" min="0" value="${p.costPrice??''}"><select aria-label="واحد قیمت" id="priceEntryUnit" name="priceEntryUnit" hidden><option value="${escapeHtml(baseUnit)}">${escapeHtml(baseUnit)}</option></select></div></div>

      ${selectField('salePriceMode','روش تعیین قیمت فروش',[{value:'fixed',label:'مبلغ فروش'},{value:'margin',label:'درصد افزایش روی قیمت خرید'}],'fixed')}
      <div class="field"><label for="priceLarge">قیمت فروش</label><div><input id="priceLarge" name="priceLarge" type="number" min="0" step="any" value="${p.price??''}"></div></div>
      <div class="field"><label>قیمت خرید هر واحد پایه (محاسبه خودکار)</label><output id="base-cost-preview">${money(p.costPrice||0,ws)}</output></div>
      <div class="field"><label>قیمت فروش هر واحد پایه (محاسبه خودکار)</label><output id="base-sale-preview">${money(p.price||0,ws)}</output></div></fieldset>
      <div class="field span-2"><label>توضیحات</label><textarea name="notes">${escapeHtml(p.notes||'')}</textarea></div></div>
      ${product?'':`<section class="initial-stock"><h3>موجودی اولیه انبار (اختیاری)</h3><div class="form-grid">${field('initialQty','تعداد','','number',{min:0})}<div class="field"><label>واحد موجودی اولیه</label><select name="initialUnit"></select></div></div></section>`}<div class="notice product-note">موجودی همیشه بر اساس واحد پایه محاسبه می‌شود. قیمت‌های ذخیره‌شده نیز به واحد پایه تبدیل می‌شوند تا فاکتورها و محاسبات با یکدیگر سازگار بمانند. ${baseLocked?'به دلیل وجود گردش یا فاکتور، تغییر نام واحد پایه قفل شده است.':''}</div>
      <div class="modal-actions"><button class="btn" type="submit">${product?'ذخیره تغییرات':'ثبت کالا'}</button><button class="btn outline" type="button" data-action="close-modal">انصراف</button></div></form>`;
    modal(product?'ویرایش کالا یا خدمت':'تعریف کالا یا خدمت جدید',body);updateUnitParentOptions();updateProductPricePreview();
  }
  function invoiceLinesHtml(items=[]){
    const ws=activeWs();const selected=items.length?items:[{productId:'',qty:1,price:''}];
    return selected.map((it,idx)=>{const product=productById(it.productId),units=productUnits(product),selectedUnit=it.unit||product?.baseUnit||product?.unit||'';const selectedFactor=units.find(u=>u.name===selectedUnit)?.factor||Number(it.unitFactor||1);if(it.unit&&!units.some(u=>u.name===it.unit))units.push({name:it.unit,factor:it.unitFactor||1});if(it.unitFactor)for(const u of units)if(u.name===it.unit)u.factor=it.unitFactor;const opts=units.map(u=>`<option value="${escapeHtml(u.name)}" data-factor="${u.factor}" ${u.name===selectedUnit?'selected':''}>${escapeHtml(u.name)}${u.factor>1?` (هر ${escapeHtml(u.name)} ${fmt(u.factor)} ${escapeHtml(product.baseUnit||'')})`:''}</option>`).join('');
      const price=it.price??(product?invoicePrice(product,selectedFactor):'');
      return `<div class="invoice-line" data-line data-original="${it.productId?idx:-1}"><div class="line-top"><div class="field" style="margin:0"><label>کالا</label><select class="line-product"><option value="">انتخاب کالا...</option>${ws.products.filter(p=>!p.archived||it.productId===p.id).map(p=>`<option value="${p.id}" ${it.productId===p.id?'selected':''}>${escapeHtml(p.name)}${p.archived?' (حذف‌شده)':''}</option>`).join('')}</select></div><div class="field" style="margin:0"><label>تعداد</label><input class="line-qty" inputmode="decimal" type="number" min="0.000001" step="any" value="${escapeHtml(it.qty??1)}"></div></div><div class="line-bottom"><div class="field"><label>واحد</label><select class="line-unit">${opts}</select></div><div class="field"><label>قیمت واحد انتخاب‌شده</label><input class="line-price" inputmode="decimal" type="number" min="0" step="any" value="${escapeHtml(price)}"></div><div class="line-total">مبلغ ردیف: <b data-line-total>${money(Number(it.qty||0)*Number(price||0),ws)}</b></div><button class="btn danger small-btn" type="button" data-action="remove-line">حذف ردیف</button></div></div>`;
    }).join('');
  }

  function suspendInvoice(target){
    const node=$('#modal-root').firstElementChild;
    pendingInvoiceModal={node,target,mode:modalMode,scroll:[node,...$$('*',node)].filter(x=>x.scrollTop).map(x=>[x,x.scrollTop])};
    node.remove();
  }
  function resumeInvoiceModal(product=null,customer=null){
    const p=pendingInvoiceModal;if(!p)return;
    pendingInvoiceModal=null;modalMode=p.mode;$('#modal-root').replaceChildren(p.node);
    if(customer){const s=$('#modal-root select[name=customerId]');s.add(new Option(customer.name,customer.id,true,true),2);s.dataset.previous=customer.id;s.hidden=false;s.required=true;s.parentNode.querySelector('.empty-create')?.remove();s.dispatchEvent(new Event("change",{bubbles:true}))}
    if(product){
      for(const select of $$('.line-product')){select.add(new Option(product.name,product.id),2);select.hidden=false;select.parentNode.querySelector('.empty-create')?.remove()}
      const html=invoiceLinesHtml([{productId:product.id,unit:product.baseUnit,price:invoicePrice(product),qty:num($('.line-qty',p.target||document)?.value)||1}]);
      if(p.target){p.target.insertAdjacentHTML('afterend',html);p.target.nextElementSibling.dataset.original=-1;p.target.remove()}
      else {$('#invoice-lines').insertAdjacentHTML('beforeend',invoiceLinesHtml([{productId:product.id,price:invoicePrice(product),qty:1}]));$('#invoice-lines').lastElementChild.dataset.original=-1}
    }
    recalcInvoiceModal();refreshHints();for(const [el,y] of p.scroll)el.scrollTop=y;
  }
  function openProductFromInvoice(target){
    suspendInvoice(target||$$('[data-line]').find(x=>!$('.line-product',x).value));openProductForm();
  }
  function openCustomerFromInvoice(){suspendInvoice();openCustomerForm()}

  function openInvoiceForm(invoice=null,presetCustomer='',buy=purchase(invoice)){
    if(!invoice&&!ensureTrialCapacity('invoice'))return;
    const ws=activeWs(),i=invoice||{};modalMode={kind:'invoice',purchase:buy,id:invoice?.id};
    const customerId=i.customerId||presetCustomer||'';
    const number=i.number||`${buy?'P':'F'}-${String(ws.nextInvoiceNumber).padStart(4,'0')}`;
    const customerOptions=ws.customers.map(c=>({value:c.id,label:c.name}));
    const body=`<form id="invoice-form"><div class="form-grid"><div class="field"><label for="invoice-customer">طرف حساب</label><select id="invoice-customer" name="customerId" required><option value="" hidden disabled ${customerId?"":"selected"}>نام شخص یا فروشگاه</option>${customerOptions.map(o=>`<option value="${escapeHtml(o.value)}" ${o.value===customerId?'selected':''}>${escapeHtml(o.label)}</option>`).join('')}</select></div>
      ${field('number','شماره فاکتور',number,'text',{required:true})}${field('date','تاریخ فاکتور',i.date||today(),'date',{required:true})}${field('time','ساعت فاکتور',i.time||currentTime(),'time',{required:true})}<div class="field"><label>تخفیف کل فاکتور</label><input name="discount" class="invoice-discount" inputmode="decimal" type="number" min="0" step="any" value="${i.discount||0}"></div></div>
      <h3 class="invoice-items-heading">اقلام فاکتور</h3>
      <div id="invoice-lines">${invoiceLinesHtml(i.items||[])}</div><button class="btn secondary full" type="button" data-action="add-line">＋ افزودن ردیف</button><div class="balance-box"><span class="small muted">مبلغ نهایی فاکتور</span><strong id="invoice-total">${money(i.total||0,ws)}</strong></div>
      ${deadlineFields(i,true)}
      <div class="field"><label>توضیحات</label><textarea name="notes">${escapeHtml(i.notes||'')}</textarea></div>
      <div class="modal-actions"><button class="btn" type="submit">${invoice?'ذخیره فاکتور':'ثبت فاکتور'}</button><button class="btn outline" type="button" data-action="close-modal">انصراف</button></div></form>`;
    modal((invoice?'ویرایش ':'ثبت ')+(buy?'فاکتور خرید کالا':'فاکتور فروش'),body);recalcInvoiceModal();
  }
  function trialUsageCount(kind){
    return (data.workspaces||[]).reduce((total,workspace)=>total+(kind==='invoice'?(workspace.invoices||[]).length:kind==='product'?(workspace.products||[]).filter(p=>!p.archived).length:kind==='workspace'?1:0),0);
  }
  function showTrialLimit(kind,limit){
    const labels={invoice:'فاکتور فروش',product:'کالا',workspace:'کسب‌وکار'},connected=!!cloudUser&&!cloudUser.isAnonymous;
    const action=connected?'<button class="btn" data-action="request-manager-access">ارسال درخواست مجوز دائمی استفاده از برنامه</button>':'<button class="btn" data-action="gate-login-google">اتصال حساب Google</button>';
    modal('سقف استفاده آزمایشی تکمیل شد',`<div class="notice">در دوره آزمایشی حداکثر ${fmt(limit)} ${labels[kind]} مجاز است. برای ادامه حساب Google را متصل کنید و از مدیر مجوز بگیرید. داده‌های فعلی شما حذف نمی‌شوند.</div><div class="modal-actions">${action}<button class="btn outline" data-action="close-modal">بستن</button></div>`);
  }
  function ensureTrialCapacity(kind){
    const entitlement=window.DHCloud?.getEntitlement?.()||{},limit=entitlement[`${kind}Limit`];
    if(!entitlement.trialActive||limit===null||limit===undefined)return true;
    if(trialUsageCount(kind)<Number(limit))return true;
    showTrialLimit(kind,limit);return false;
  }
  async function requestManagerAccessFromUi(){
    try{
      const result=await window.DHCloud.requestManagerAccess();
      if(result.status==='approved'){toast('این حساب از قبل مجوز دارد.');await retryAuthorization();return;}
      toast('درخواست مجوز ثبت شد؛ مدیر می‌تواند آن را بررسی کند.');
      if(!$('#app').hidden)render();
    }catch(err){console.error(err);toast(err.message||'ثبت درخواست مجوز انجام نشد.');}
  }
  function recalcInvoiceModal(){

    const root=$('#invoice-lines');if(!root)return;const ws=activeWs();let subtotal=0;
    $$('[data-line]',root).forEach(line=>{const qty=num($('.line-qty',line).value),price=num($('.line-price',line).value),total=qty*price;subtotal+=total;const target=$('[data-line-total]',line);if(target)target.textContent=money(total,ws);});
    const discount=num($('.invoice-discount')?.value);$('#invoice-total').textContent=money(Math.max(0,subtotal-discount),ws);
  }

  function paymentInvoiceSelectionHtml(customerId,payment=null){
    const ws=activeWs(),oldPayment=payment||{},oldMap=new Map((oldPayment.customerId===customerId?(oldPayment.allocations||[]):[]).map(a=>[a.invoiceId,Number(a.amount||0)]));
    const invoices=ws.invoices.filter(i=>!purchase(i)&&i.customerId===customerId&&invoiceRemaining(i)+Number(oldMap.get(i.id)||0)>0).sort((a,b)=>a.date.localeCompare(b.date)||String(a.number).localeCompare(String(b.number)));
    if(!invoices.length)return `<div class="notice">برای این طرف حساب فاکتور باز و تسویه‌نشده‌ای وجود ندارد.</div>`;
    return `<div id="payment-invoice-list" class="payment-invoice-list">${invoices.map(inv=>{const remaining=invoiceRemaining(inv)+Number(oldMap.get(inv.id)||0),checked=oldMap.has(inv.id);return `<label class="invoice-allocation-item" data-invoice-item><input type="checkbox" data-invoice-allocation value="${inv.id}" data-remaining="${remaining}" ${checked?'checked':''}><span class="invoice-allocation-text"><b>فاکتور ${escapeHtml(inv.number)}</b><small>${dateFa(inv.date)} · مانده ${money(remaining,ws)}</small></span><span class="invoice-allocation-state">${checked?'انتخاب‌شده':''}</span></label>`;}).join('')}</div><div id="payment-allocation-summary" class="notice">ابتدا مبلغ دریافتی را وارد کنید تا انتخاب فاکتورها فعال شود.</div>`;
  }
  function recalcPaymentAllocationUI(){
    const form=$('#payment-form');if(!form)return;
    const amount=num(form.elements.amount?.value),items=$$('[data-invoice-allocation]',form),byId=new Map(items.map(input=>[input.value,input]));
    let sequence=paymentAllocationSequence.filter(id=>byId.has(id)&&byId.get(id).checked);
    items.forEach(input=>{if(input.checked&&!sequence.includes(input.value))sequence.push(input.value);});
    if(!amount){items.forEach(input=>{input.checked=false;input.disabled=true;input.dataset.allocated='0';const row=input.closest('[data-invoice-item]');row.classList.remove('allocation-full','allocation-partial','allocation-disabled');$('.invoice-allocation-state',row).textContent='ابتدا مبلغ را وارد کنید';});paymentAllocationSequence=[];const summary=$('#payment-allocation-summary');if(summary)summary.textContent='ابتدا مبلغ دریافتی را وارد کنید تا انتخاب فاکتورها فعال شود.';return;}
    let remaining=amount,allocated=0,partialReached=false;const kept=[];
    items.forEach(input=>{const row=input.closest('[data-invoice-item]');row.classList.remove('allocation-full','allocation-partial','allocation-disabled');input.dataset.allocated='0';});
    for(const invoiceId of sequence){
      const input=byId.get(invoiceId);if(!input||!input.checked)continue;
      if(partialReached){input.checked=false;continue;}
      const row=input.closest('[data-invoice-item]'),full=num(input.dataset.remaining),value=Math.min(full,remaining);
      if(value<=0){input.checked=false;continue;}
      input.disabled=false;input.dataset.allocated=String(value);allocated+=value;remaining=Math.max(0,remaining-value);kept.push(invoiceId);
      if(value+0.000001<full){partialReached=true;row.classList.add('allocation-partial');$('.invoice-allocation-state',row).textContent=`پرداخت بخشی: ${money(value)}`;}
      else{$('.invoice-allocation-state',row).textContent='تسویه کامل فاکتور';row.classList.add('allocation-full');}
    }
    paymentAllocationSequence=kept;
    items.forEach(input=>{
      const row=input.closest('[data-invoice-item]'),state=$('.invoice-allocation-state',row);
      if(input.checked){input.disabled=false;return;}
      input.disabled=partialReached||remaining<=0;row.classList.toggle('allocation-disabled',input.disabled);state.textContent=partialReached?'پس از فاکتور نیمه‌پرداخت‌شده، انتخاب متوقف است':remaining<=0?'مبلغ دریافتی تکمیل شده':'قابل انتخاب';
    });
    const summary=$('#payment-allocation-summary');if(summary){const ordinary=Math.max(0,amount-allocated);summary.textContent=`بابت فاکتورهای انتخاب‌شده: ${money(allocated)} ${items.filter(el=>el.checked).map(el=>invoiceById(el.value)?.number+" ("+money(el.dataset.allocated)+")").join("، ")} · باقی‌مانده در حساب طرف حساب: ${money(ordinary)}.`;}
  }
  function toggleCheckDueDate(formId,methodName='method'){
    const form=$(formId);if(!form)return;const box=$('.check-due-field',form);if(!box)return;const isCheck=form.elements[methodName]?.value==='چک';box.hidden=!isCheck;
    if(isCheck&&form.elements.dueDate&&!form.elements.dueDate.value){form.elements.dueDate.value=jalaliInput(form.elements.date?.value?parseDateOrNotify(form.elements.date.value):today());}
  }
  function openPaymentForm(payment=null,presetCustomer=''){
    const ws=activeWs(),p=payment||{};modalMode={kind:'payment',id:payment?.id};paymentAllocationSequence=[...(p.allocationOrder||p.allocations?.map(a=>a.invoiceId)||[])];const customerId=p.customerId||presetCustomer||ws.customers[0]?.id||'';
    const body=`<form id="payment-form"><div class="form-grid">${selectField('customerId','دریافت از طرف حساب',[{value:'',label:'انتخاب طرف حساب...'},...ws.customers.map(c=>({value:c.id,label:c.name}))],customerId,true)}
      ${field('date','تاریخ دریافت',p.date||today(),'date',{required:true})}${field('time','ساعت',p.time||currentTime(),'time',{required:true})}${field('amount','مبلغ دریافتی',p.amount||'','number',{required:true,min:'1'})}
      ${selectField('method','روش دریافت',[{value:'نقدی',label:'نقدی'},{value:'کارت‌به‌کارت',label:'کارت‌به‌کارت'},{value:'واریز بانکی',label:'واریز بانکی'},{value:'چک',label:'چک'},{value:'سایر',label:'سایر'}],p.method||'واریز بانکی')}
      ${checkFields(p)}
      ${field('reference','شماره چک',p.reference||'')}
      <div class="field span-2"><label>این مبلغ بابت کدام فاکتورهاست؟ (اختیاری)</label><div class="small muted">مبلغ دریافتی را وارد کنید. هر فاکتور انتخاب‌شده ابتدا کامل تسویه می‌شود؛ اگر مبلغ برای آخرین فاکتور کافی نباشد، فقط همان فاکتور به‌صورت جزئی پرداخت می‌شود و انتخاب فاکتورهای بعدی متوقف خواهد شد.</div><div id="payment-invoice-area">${paymentInvoiceSelectionHtml(customerId,p)}</div></div>
      <div class="field span-2"><label>توضیحات</label><textarea name="note">${escapeHtml(p.note||'')}</textarea></div></div>
      <div class="modal-actions"><button class="btn" type="submit">${payment?'ذخیره تغییرات':'ثبت دریافت وجه'}</button><button class="btn outline" type="button" data-action="close-modal">انصراف</button></div></form>`;
    modal(payment?'ویرایش دریافت':'ثبت دریافت وجه',body);recalcPaymentAllocationUI();toggleCheckDueDate('#payment-form');
  }
  function openStockForm(productId=''){
    const ws={products:activeWs().products.filter(p=>!p.service&&!p.archived)};if(!ws.products.length){toast('ابتدا یک کالا تعریف کنید.');setPage('products');return;}
    const selected=productId||ws.products[0].id;const options=[{value:'',label:'انتخاب کالا...'},...ws.products.map(p=>({value:p.id,label:p.name}))];
    const body=`<form id="stock-form"><div class="form-grid">${selectField('productId','کالا',options,selected,true)}${selectField('type','ورود یا خروج کالا',[{value:'in',label:'ورود به انبار'},{value:'out',label:'خروج از انبار'}],'in')}${field('date','تاریخ',today(),'date',{required:true})}${field('time','ساعت',currentTime(),'time',{required:true})}${field('qty','تعداد',1,'number',{required:true,min:'0.000001'})}<div class='field'><label>واحد</label><select name='unit' id='stock-unit'></select></div><div class="stock-error span-2" role="alert" tabindex="-1"></div><div class='field span-2'><label>توضیحات</label><textarea name="note" placeholder="مثلاً خرید اولیه، برگشت از فروش یا ضایعات"></textarea></div></div><div class="notice" id="stock-current"></div><div class="modal-actions"><button class="btn" type="submit">ثبت گردش انبار</button><button class="btn outline" type="button" data-action="close-modal">انصراف</button></div></form>`;
    modal('ثبت ورود یا خروج کالا',body);modalMode={kind:'stock'};updateStockUnitOptions();refreshHints();
  }
  function updateStockUnitOptions(){
    const form=$('#stock-form');if(!form)return;const product=productById($('select[name="productId"]',form).value),unitSelect=$('#stock-unit');if(!product)return;
    unitSelect.innerHTML=productUnits(product).map(u=>`<option value="${escapeHtml(u.name)}">${escapeHtml(u.name)}${u.factor===1?"":" (معادل "+fmt(u.factor)+" "+escapeHtml(product.baseUnit||"")+")"}</option>`).join('');
    const current=productStock(activeWs(),product.id);$('#stock-current').textContent=`موجودی فعلی: ${stockBreakdown(product,current)} (${fmt(current)} ${product.baseUnit||'واحد پایه'})`;
  }
  function openExpenseForm(expense=null){const e=expense||{};modalMode={kind:'expense',id:expense?.id};const body=`<form id="expense-form"><div class="form-grid">${field('title','شرح هزینه',e.title||'','text',{required:true,span:true})}${field('date','تاریخ',e.date||today(),'date',{required:true})}${field('time','ساعت',e.time||currentTime(),'time',{required:true})}${field('amount','مبلغ',e.amount||'','number',{required:true,min:'1'})}${field('category','دسته هزینه',e.category||'عمومی')}${selectField('method','روش پرداخت',[{value:'نقدی',label:'نقدی'},{value:'کارت یا بانک',label:'کارت یا بانک'},{value:'چک',label:'چک'},{value:'سایر',label:'سایر'}],e.method||'نقدی')}${checkFields(e)}<div class="field span-2"><label>توضیحات</label><textarea name="note">${escapeHtml(e.note||'')}</textarea></div></div><div class="modal-actions"><button class="btn" type="submit">${expense?'ذخیره تغییرات':'ثبت هزینه'}</button><button class="btn outline" type="button" data-action="close-modal">انصراف</button></div></form>`;modal(expense?'ویرایش هزینه':'ثبت هزینه جدید',body);toggleCheckDueDate('#expense-form');}
  function openAdjustmentForm(customerId,adjustment=null,payout=false){
    if(adjustment?.kind==='due')return openDue(adjustment);const a=adjustment||{},paid=a.kind==='payout'||payout===true;
    modalMode={kind:paid?'payout':'adjustment',id:a.id};
    const title=paid?'پرداخت به طرف حساب':'اصلاح مانده بدون جابه‌جایی پول';
    modal(title,`<form id="adjustment-form"><div class="form-grid">
      ${selectField('customerId','طرف حساب',activeWs().customers.map(c=>({value:c.id,label:c.name})),a.customerId||customerId,true)}
      ${field('date','تاریخ',a.date||today(),'date',{required:true})}${field('time','ساعت',a.time||currentTime(),'time',{required:true})}
      ${paid?selectField('method','روش پرداخت',['نقدی','کارت‌به‌کارت','واریز بانکی','چک'].map(value=>({value,label:value})),a.method||'نقدی'):selectField('type','اثر اصلاح بر حساب من',[{value:'credit',label:'کاهش طلب من یا افزایش بدهی من'},{value:'debit',label:'افزایش طلب من یا کاهش بدهی من'}],a.type||'credit')}
      ${paid?checkFields(a):''}
      ${field('amount',paid?'مبلغ پرداخت':'مبلغ اصلاح',a.amount||'','number',{required:true,min:0.000001})}
      ${field('reason',paid?'شرح پرداخت':'دلیل اصلاح',a.reason||(paid?'پرداخت وجه':''),'text',{span:true,required:true})}
      <div class="field span-2"><label>توضیحات</label><textarea name="note">${escapeHtml(a.note||'')}</textarea></div></div>
      <div class="notice">${paid?'این پرداخت در تراکنش‌ها ثبت می‌شود و هزینهٔ کسب‌وکار نیست.':'برای بخشیدن بدهی یا تصحیح مانده استفاده کنید. برای جابه‌جایی پول، دریافت یا پرداخت وجه را انتخاب کنید.'}</div>
      <div class="modal-actions"><button class="btn" type="submit">${a.id?'ذخیره تغییرات':paid?'ثبت پرداخت وجه':'ثبت اصلاح مانده'}</button><button type="button" class="btn outline" data-action="close-modal">انصراف</button></div></form>`);
  }
  function openWorkspaceForm(){if(!ensureTrialCapacity('workspace'))return;modalMode={kind:'workspace'};modal('ساخت کسب‌وکار جدید',`<form id="workspace-form"><div class="field"><label>نام کسب‌وکار</label><input name="name" required placeholder="مثلاً فروشگاه لوازم آرایشی"></div><div class="field"><label>واحد پول</label><select name="currency">${['تومان','ریال','افغانی','دلار','یورو','لیر','منات','سایر'].map(x=>`<option>${x}</option>`).join('')}</select></div><div class="modal-actions"><button class="btn" type="submit">ایجاد کسب‌وکار</button><button class="btn outline" type="button" data-action="close-modal">انصراف</button></div></form>`);}
  function openCategories(){const ws=activeWs();modalMode={kind:'categories'};modal('مدیریت دسته‌بندی کالاها',`<div class="list">${ws.categories.map(c=>`<div class="list-row"><div class="row-main"><b>${escapeHtml(c.name)}</b><div class="row-sub">${(c.subs||[]).map(escapeHtml).join('، ')||'بدون زیردسته'}</div></div><button class="text-link" data-action="edit-category" data-id="${escapeHtml(c.name)}">ویرایش</button><button class="text-link danger-link" data-action="delete-category" data-id="${escapeHtml(c.name)}">حذف</button></div>`).join('')}</div><hr class="section-sep"><button class="btn full" data-action="add-category">＋ افزودن دسته</button>`);}
  function openCategoryEdit(name=''){const found=activeWs().categories.find(c=>c.name===name)||{name:'',subs:[]};modalMode={kind:'category',oldName:name};modal(name?'ویرایش دسته':'دسته جدید',`<form id="category-form"><div class="field"><label>نام دسته</label><input name="name" value="${escapeHtml(found.name)}" required></div><div class="field"><label>زیردسته‌ها (با ویرگول جدا کنید)</label><input name="subs" value="${escapeHtml((found.subs||[]).join('، '))}" placeholder="مثلاً مراقبت پوست، مراقبت مو"></div><div class="modal-actions"><button class="btn" type="submit">ذخیره</button><button class="btn outline" type="button" data-action="manage-categories">بازگشت</button></div></form>`);}

  function viewInvoice(invoiceId){
    const ws=activeWs(),i=invoiceById(invoiceId);if(!i)return;const c=customerById(i.customerId),paid=invoiceAllocated(i.id),p=ws.invoiceProfile||{};
    const checkPaid=purchase(i)?sum(ws.adjustments.filter(a=>a.settlementId===i.id&&a.method==='چک').map(a=>a.amount)):sum(ws.payments.filter(pay=>pay.method==='چک').map(pay=>(pay.allocations||[]).filter(a=>a.invoiceId===i.id).reduce((s,a)=>s+Number(a.amount||0),0)));
    const logo=p.logo&&String(p.logo).startsWith('data:image/')?`<img src="${p.logo}" alt="لوگو" style="max-height:76px;max-width:140px;object-fit:contain">`:'';
    const stamp=p.stamp&&String(p.stamp).startsWith('data:image/')?`<img src="${p.stamp}" alt="مهر فروشگاه" style="max-width:130px;max-height:100px;object-fit:contain">`:'';
    const sellerSignature=p.sellerSignature&&String(p.sellerSignature).startsWith('data:image/')?`<img src="${p.sellerSignature}" alt="مهر و امضای فروشنده" style="max-width:145px;max-height:90px;object-fit:contain">`:'';
    const storeName=p.storeName||ws.name;
    modal(`${invoiceTitle(i)} ${escapeHtml(i.number)}`,`<div id="print-invoice" class="print-sheet"><div class="invoice-print-head">${logo}<div><h2 style="margin:0">${escapeHtml(storeName)}</h2>${p.address?`<div class="small">${escapeHtml(p.address)}</div>`:''}<div class="small">${invoiceTitle(i)}</div></div></div><div class="row" style="justify-content:space-between"><span>شماره: ${escapeHtml(i.number)}</span><span>تاریخ: ${dateFa(i.date)}${i.time?' · ساعت '+escapeHtml(i.time):''}</span></div><hr class="section-sep"><div><b>طرف حساب:</b> ${escapeHtml(c?.name||'طرف حساب حذف‌شده')}${c?.phone?' · '+escapeHtml(c.phone):''}</div>${c?.address?`<div class="small">${escapeHtml(c.address)}</div>`:''}<div class="table-wrap" style="margin-top:12px"><table style="min-width:0"><thead><tr><th>ردیف</th><th>شرح کالا</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th></tr></thead><tbody>${i.items.map((it,n)=>`<tr><td>${fmt(n+1)}</td><td>${escapeHtml(it.name)}</td><td>${fmt(it.qty)} ${escapeHtml(it.unit||'')}</td><td>${money(it.price,ws)}</td><td>${money(it.lineTotal,ws)}</td></tr>`).join('')}</tbody></table></div><div style="margin-top:14px;max-width:300px;margin-right:auto"><div class="list-row"><span>جمع اقلام</span><b>${money(i.subtotal,ws)}</b></div><div class="list-row"><span>تخفیف</span><b>${money(i.discount,ws)}</b></div><div class="list-row"><b>مبلغ نهایی</b><b>${money(i.total,ws)}</b></div><div class="list-row"><span>مبلغ ${purchase(i)?'پرداختی':'دریافتی'} بابت این فاکتور</span><span><b>${money(paid,ws)}</b><small class="small"> (از این مبلغ ${money(checkPaid,ws)} بابت چک است)</small></span></div><div class="list-row"><b>ماندهٔ این فاکتور</b><b>${money(invoiceRemaining(i),ws)}</b></div></div>${i.notes?`<p class="small">توضیحات: ${escapeHtml(i.notes)}</p>`:''}${invoiceSummary(i).map(s=>`<p class="invoice-summary">${escapeHtml(s)}</p>`).join('')}<div class="invoice-print-footer"><div><b>اطلاعات پرداخت</b><div class="small">${purchase(i)?'':escapeHtml(p.paymentInfo||'')}</div></div><div class="invoice-sign-area">${!purchase(i)&&p.sellerStamp?`<div>${escapeHtml(p.sellerStamp)}</div>`:''}${purchase(i)?'':sellerSignature+stamp}</div></div></div><div class="modal-actions no-print"><button class="btn" data-action="print-invoice">چاپ / ذخیره PDF</button><button class="btn secondary" data-action="share-invoice" data-id="${i.id}">اشتراک‌گذاری</button>${purchase(i)&&invoiceRemaining(i)>0?`<button class="btn" data-action="pay-purchase" data-id="${i.id}">ثبت پرداخت بابت خرید</button>`:''}<button class="btn secondary" data-action="edit-invoice" data-id="${i.id}">ویرایش</button><button class="btn outline" data-action="close-modal">بستن</button></div><div class="actions no-print" style="margin-top:9px"><button class="btn danger small-btn" data-action="delete-invoice" data-id="${i.id}">حذف فاکتور</button></div>`);
  }
  function printInvoice(){const el=$('#print-invoice');if(!el)return;const w=window.open('','_blank','width=800,height=900');if(!w){toast('اجازه بازشدن پنجره چاپ داده نشد.');return;}w.document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>چاپ فاکتور</title><style>body{font-family:Tahoma,Arial;padding:25px;color:#172521;line-height:1.8}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #ddd;padding:8px;text-align:right}h2{font-size:20px}.list-row{display:flex;justify-content:space-between;border-bottom:1px solid #ddd;padding:5px 0}.small{font-size:11px}</style></head><body>${el.innerHTML}</body></html>`);w.document.close();w.focus();setTimeout(()=>w.print(),300);}
  async function shareText(title,text){
    try{if(navigator.share&&(!navigator.canShare||navigator.canShare({title,text}))){await navigator.share({title,text});return;}
      await navigator.clipboard.writeText(text);toast('متن برای اشتراک‌گذاری کپی شد.');
    }catch(error){if(error?.name==='AbortError')return;try{await navigator.clipboard.writeText(text);toast('متن برای اشتراک‌گذاری کپی شد.');}catch(_){toast('اشتراک‌گذاری در این مرورگر در دسترس نیست.');}}
  }
  function shareInvoice(invoiceId){
    const ws=activeWs(),invoice=invoiceById(invoiceId);if(!invoice)return;
    const customer=customerById(invoice.customerId)?.name||'طرف حساب حذف‌شده';
    const lines=[`${invoiceTitle(invoice)} ${invoice.number}`,`تاریخ: ${dateFa(invoice.date)}${invoice.time?` - ${invoice.time}`:''}`,`طرف حساب: ${customer}`,'',...(invoice.items||[]).map(item=>`${item.name}: ${fmt(item.qty)} ${item.unit||''} × ${money(item.price,ws)} = ${money(item.lineTotal,ws)}`),'',`جمع نهایی: ${money(invoice.total,ws)}`,`مبلغ ${purchase(invoice)?'پرداختی':'دریافتی'} بابت این فاکتور: ${money(invoiceAllocated(invoice.id),ws)}`,`ماندهٔ این فاکتور: ${money(invoiceRemaining(invoice),ws)}`,...invoiceSummary(invoice)];
    if(invoice.notes)lines.push(`توضیحات: ${invoice.notes}`);shareText(`فاکتور ${invoice.number}`,lines.join('\n'));
  }
  function shareReport(){const content=$('#main')?.innerText?.trim();if(content)shareText('گزارش دفتر حساب',content.slice(0,12000));}

  function fileDownload(filename,blob){const a=document.createElement('a');const url=URL.createObjectURL(blob);a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
  function canRestore(){return sessionAllowedForCurrentTab()&&!window.DHCloud?.restrictedGuest?.()}
  function backupFile(plain=false){
    const payload={app:'daftar-hesab',version:3,ownerUid:accessUid,exportedAt:new Date().toISOString(),data}
    payload.checksum=backupChecksum(payload)
    return new File([JSON.stringify(payload,null,2)],'daftar-hesab-backup-'+today()+(plain?'.txt':'.json'),{type:plain?'text/plain':'application/json'})
  }
  function downloadBackup(){
    if(!sessionAllowedForCurrentTab())return
    const file=backupFile();fileDownload(file.name,file);toast('دریافت فایل پشتیبان آغاز شد.')
  }
  async function shareBackup(){
    if(!sessionAllowedForCurrentTab())return
    try{
      let file=backupFile()
      if(navigator.canShare&&!navigator.canShare({files:[file]}))file=backupFile(true)
      if(!navigator.share||(navigator.canShare&&!navigator.canShare({files:[file]})))return toast('مرورگر امکان اشتراک‌گذاری فایل ندارد. فایل پشتیبان را دریافت و از پوشه دانلودها ارسال کنید.')
      await navigator.share({title:'پشتیبان دفتر حساب',files:[file]})
    }catch(error){if(error.name!=='AbortError')toast('اشتراک‌گذاری انجام نشد. مجوز اشتراک فایل را بررسی کنید.')}
  }
  // Detect accidental file corruption. This is not an authentication mechanism.
  function backupChecksum({ownerUid,data}){
    const text=JSON.stringify([ownerUid,data])
    let hash=2166136261
    for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619)
    return (hash>>>0).toString(16)
  }
  function validateBackup(file){
    const check=value=>{if(!value)throw Error('invalid backup')}
    const number=x=>Number.isFinite(x)&&x>=0
    const name=x=>typeof x==='string'&&x.trim()
    const rows=list=>{
      check(Array.isArray(list))
      const ids=new Set()
      for(const row of list){
        check(name(row?.id)&&/^[\w.:-]+$/.test(row.id)&&!(row.id in Object.prototype)&&!ids.has(row.id))
        ids.add(row.id)
      }
      return ids
    }
    check(file.app==='daftar-hesab'&&file.version===3&&name(file.ownerUid)&&Number.isFinite(Date.parse(file.exportedAt)))
    const source=file.data
    if(file.checksum!==undefined)check(file.checksum===backupChecksum(file))
    check(rows(source.workspaces).has(source.activeWorkspaceId))
    for(const ws of source.workspaces){
      check(name(ws.name)&&['تومان','ریال','افغانی','دلار','یورو','لیر','منات','سایر'].includes(ws.currency)&&Array.isArray(ws.categories))
      for(const c of ws.categories)check(name(c.name)&&Array.isArray(c.subs)&&c.subs.every(x=>typeof x==='string'))
      const people=rows(ws.customers),products=rows(ws.products)
      for(const c of ws.customers)check(name(c.name)&&(c.openingBalance===undefined||number(c.openingBalance)))
      for(const p of ws.products){
        check(name(p.name)&&[p.price,p.costPrice].every(x=>x==null||number(x)))
        check(p.units?.length&&p.units.every(u=>name(u.name)&&number(u.factor)&&u.factor>0))
      }
      for(const key of ['payments','adjustments','expenses','invoices','stockMovements']){
        rows(ws[key])
        for(const x of ws[key]){
          check(/^\d{4}-\d\d-\d\d$/.test(x.date)&&new Date(x.date).toISOString().slice(0,10)===x.date)
          if(key==='stockMovements'){check(products.has(x.productId)&&number(x.baseQty)&&x.baseQty>0&&['in','out'].includes(x.type));continue}
          if(key!=='expenses')check(people.has(x.customerId))
          if(key!=='invoices'){
            check(number(x.amount))
            if(x.allocations!==undefined)check(Array.isArray(x.allocations)&&x.allocations.every(v=>number(v.amount)))
            continue
          }
          check(number(x.total)&&x.items?.length&&number(x.discount??0))
          let gross=0
          for(const line of x.items){
            check(products.has(line.productId)&&number(line.qty)&&line.qty>0&&number(line.price))
            const total=line.qty*line.price
            for(const k of ['unitFactor','baseQty'])if(line[k]!=null)check(number(line[k])&&line[k]>0)
            check(line.lineTotal===undefined||number(line.lineTotal)&&Math.abs(total-line.lineTotal)<Math.max(.00001,total*1e-12))
            gross+=total
          }
          check(Math.abs(gross-(x.discount??0)-x.total)<Math.max(.00001,gross*1e-12))
        }
      }
    }
    return source
  }
  async function restoreBackup(file){
    if(!canRestore()||cloudSyncBusy)return toast('پس از پایان همگام‌سازی دوباره تلاش کنید.')
    const owner=accessUid,epoch=syncEpoch,prior=data,revision=data._meta?.updatedAt
    const current=()=>epoch===syncEpoch&&canRestore()&&owner===accessUid&&prior===data&&revision===data._meta?.updatedAt&&!cloudSyncBusy
    let parsed,incoming
    try{
      parsed=JSON.parse(await file.text(),(k,v)=>{if(['__proto__','prototype','constructor'].includes(k))throw Error();return v})
      incoming=validateBackup(parsed)
    }catch{return toast('فایل پشتیبان ناقص یا نامعتبر است. اطلاعات فعلی تغییر نکرد.')}
    if(!current())return
    if(parsed.ownerUid!==owner){
      if(!connected()||!await window.DHCloud.checkAccess().catch(()=>false)||!window.DHCloud.getEntitlement().approved)return toast('برای بازیابی فایل حساب دیگر، با حساب گوگل دارای مجوز دائمی وارد شوید.')
    }
    const limits=window.DHCloud.getEntitlement()
    if(limits.trialActive&&(incoming.workspaces.length>limits.workspaceLimit||sum(incoming.workspaces.map(w=>w.invoices.length))>limits.invoiceLimit||sum(incoming.workspaces.map(w=>w.products.filter(p=>!p.archived).length))>limits.productLimit))return toast('اطلاعات فایل بیشتر از ظرفیت دورهٔ رایگان است.')
    if(!current()||!confirm('با بازیابی فایل «'+file.name+'» اطلاعات فعلی برنامه برای همیشه پاک و با اطلاعات این فایل جایگزین می‌شود. آیا از بازیابی فایل انتخابی اطمینان دارید؟'))return
    const next={...incoming,workspaces:incoming.workspaces.map(cleanWorkspace),_meta:{...prior._meta,updatedAt:Math.max(Date.now(),Number(revision||0)+1)}}
    $('#app').inert=true;clearTimeout(cloudSyncTimer)
    try{
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(STORE_NAME,'readwrite'),store=tx.objectStore(STORE_NAME),get=store.get('main')
        get.onsuccess=()=>{
          if(!current()||get.result?.value?._meta?.updatedAt!==revision)return tx.abort()
          store.put({key:'safety-restore',value:{savedAt:Date.now(),data:prior}})
          store.put({key:'main',value:next})
        }
        tx.oncomplete=resolve;tx.onabort=reject
      })
    }catch{if(current()){scheduleCloudSync();toast('بازیابی انجام نشد. فضای ذخیره‌سازی و تغییرات برگه‌های دیگر را بررسی کنید.')}return}
    finally{if(epoch===syncEpoch)$('#app').inert=false}
    if(!current())return
    data=next;page='dashboard';pageStack=[];render();if(cloudSyncReady)scheduleCloudSync();toast('بازیابی اطلاعات با موفقیت انجام شد.')
  }

  function xlsxEscape(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');}
  function colName(n){let s='';while(n>0){let r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26);}return s;}
  function sheetXml(rows){let maxCols=Math.max(1,...rows.map(r=>r.length));let xmlRows=rows.map((row,ri)=>`<row r="${ri+1}">${row.map((v,ci)=>{const ref=colName(ci+1)+(ri+1);if(typeof v==='number'&&Number.isFinite(v))return `<c r="${ref}" t="n"><v>${v}</v></c>`;return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xlsxEscape(v)}</t></is></c>`;}).join('')}</row>`).join('');return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`;}
  const CRC_TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
  function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=CRC_TABLE[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
  function le16(v){return [v&255,(v>>>8)&255];}function le32(v){return [v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255];}
  function makeZip(files){const enc=new TextEncoder();let locals=[],centrals=[],offset=0;for(const f of files){const name=enc.encode(f.name),content=enc.encode(f.content),crc=crc32(content);const local=new Uint8Array([...le32(0x04034b50),...le16(20),...le16(0),...le16(0),...le16(0),...le16(0),...le32(crc),...le32(content.length),...le32(content.length),...le16(name.length),...le16(0),...name,...content]);locals.push(local);const central=new Uint8Array([...le32(0x02014b50),...le16(20),...le16(20),...le16(0),...le16(0),...le16(0),...le16(0),...le32(crc),...le32(content.length),...le32(content.length),...le16(name.length),...le16(0),...le16(0),...le16(0),...le16(0),...le32(0),...le32(offset),...name]);centrals.push(central);offset+=local.length;}const centralSize=centrals.reduce((s,x)=>s+x.length,0);const end=new Uint8Array([...le32(0x06054b50),...le16(0),...le16(0),...le16(files.length),...le16(files.length),...le32(centralSize),...le32(offset),...le16(0)]);return new Blob([...locals,...centrals,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});}
  function createExcelBlob(){
    if(!accessGranted||!data||!db){toast('برای خروجی گرفتن باید دسترسی برنامه فعال باشد.');return null;}
    const ws=activeWs();const sheets=[];
    if(ws.books?.length){
      const bookName=id=>ws.books.find(x=>x.id===id)?.name||'';
      sheets.push({name:'حساب‌های داخلی',rows:[['حساب','مبلغ اولیه','مبلغ فعلی'],...ws.books.map(x=>[x.name,x.opening,(ws.transfers||[]).reduce((n,t)=>n+(t.from===x.id?-t.amount:t.to===x.id?t.amount:0),x.opening)])]});
      sheets.push({name:'انتقال‌های داخلی',rows:[['تاریخ','مبدأ','مقصد','مبلغ'],...(ws.transfers||[]).map(t=>[dateFa(t.date),bookName(t.from),bookName(t.to),t.amount])]});
    }
    sheets.push({name:'طرف حساب‌ها',rows:[['نام','نوع','شماره تماس','آدرس','مانده حساب از ابتدا','ماهیت مانده','توضیحات'],...ws.customers.map(c=>[c.name,c.kind==='store'?'فروشگاه':'شخص',c.phone||'',c.address||'',Number(c.openingBalance||0),c.openingType==='credit'?'بستانکار':'بدهکار',c.notes||''])]});
    sheets.push({name:'کالاها',rows:[['نام کالا','کد','دسته','زیردسته','واحد پایه','واحدهای تبدیل','قیمت فروش پایه','قیمت خرید پایه','موجودی فعلی به واحد پایه','توضیحات'],...ws.products.map(p=>[p.name,p.sku||'',p.category||'',p.subcategory||'',p.baseUnit||p.unit||'',productUnits(p).map(u=>`${u.name} = ${u.factor} ${p.baseUnit||p.unit||''}`).join('؛ '),Number(p.price||0),Number(p.costPrice||0),productStock(ws,p.id),p.notes||''])]});
    sheets.push({name:'فاکتورها',rows:[['نوع','شماره فاکتور','تاریخ','طرف حساب','جمع اقلام','تخفیف','مبلغ نهایی','مبلغ دریافت یا پرداخت شده','ماندهٔ این فاکتور','توضیحات'],...ws.invoices.map(i=>[invoiceTitle(i),i.number,dateFa(i.date),customerById(i.customerId)?.name||'طرف حساب حذف‌شده',Number(i.subtotal||0),Number(i.discount||0),Number(i.total||0),invoiceAllocated(i.id),invoiceRemaining(i),i.notes||''])]});
    sheets.push({name:'ریز اقلام',rows:[['نوع','شماره فاکتور','تاریخ','طرف حساب','نام کالا','دسته','تعداد','واحد','قیمت واحد','جمع'],...ws.invoices.flatMap(i=>i.items.map(it=>[invoiceTitle(i),i.number,dateFa(i.date),customerById(i.customerId)?.name||'',it.name,it.category||'',Number(it.qty||0),it.unit||'',Number(it.price||0),Number(it.lineTotal||0)]))]});
    sheets.push({name:'دریافت‌ها',rows:[['تاریخ','طرف حساب','مبلغ','روش','سررسید چک','شماره پیگیری','فاکتور تخصیص‌یافته','مبلغ تخصیص','توضیحات'],...ws.payments.flatMap(p=>{const alloc=p.allocations||[];return alloc.length?alloc.map(a=>[dateFa(p.date),customerById(p.customerId)?.name||'',Number(p.amount||0),p.method||'',p.dueDate?dateFa(p.dueDate):'',p.reference||'',invoiceById(a.invoiceId)?.number||'',Number(a.amount||0),p.note||'']):[[dateFa(p.date),customerById(p.customerId)?.name||'',Number(p.amount||0),p.method||'',p.dueDate?dateFa(p.dueDate):'',p.reference||'','',0,p.note||'']];})]});
    sheets.push({name:'هزینه‌ها',rows:[['تاریخ','شرح','دسته','مبلغ','روش پرداخت','سررسید چک','توضیحات'],...[...ws.expenses,...purchaseExpenses(ws)].map(e=>[dateFa(e.date),e.title,e.category||'',Number(e.amount||0),e.method||'',e.dueDate?dateFa(e.dueDate):'',e.note||''])]});
    sheets.push({name:'موعد تسویه',rows:[['نوع','عنوان','مبلغ','تاریخ','ساعت','یادآوری'],...dueRows().map(x=>[x.side==='payables'?'بدهی':'طلب',x.name,x.amount,dateFa(x.day),x.time,x.source.muted?'خاموش':'روشن'])]});
    sheets.push({name:'موجودی فعلی',rows:[['نام کالا','موجودی قابل نمایش','تعداد کل به واحد پایه','واحد پایه'],...ws.products.filter(p=>!p.service).map(p=>[p.name,stockBreakdown(p,productStock(ws,p.id)),productStock(ws,p.id),p.baseUnit||p.unit||''])]});
    sheets.push({name:'گردش انبار',rows:[['تاریخ','کالا','نوع','تعداد وارد/خارج','واحد ثبت','ضریب تبدیل','مقدار معادل','واحد شمارش','توضیحات'],...(ws.stockMovements||[]).map(m=>[dateFa(m.date),productById(m.productId)?.name||'کالای حذف‌شده',m.type==='in'?'ورود':'خروج',Number(m.qty||0),m.unit||'',Number(m.unitFactor||1),Number(m.baseQty||0),productById(m.productId)?.baseUnit||'',m.note||''])]});
    sheets.push({name:'اصلاح مانده و پرداخت',rows:[['تاریخ','طرف حساب','نوع','مبلغ','شرح','توضیحات'],...ws.adjustments.map(a=>[dateFa(a.date),customerById(a.customerId)?.name||'',a.kind==='payout'?'پرداخت · '+a.method:a.type==='credit'?'افزایش بستانکاری':'افزایش بدهی',Number(a.amount||0),a.reason||'',a.note||''])]});
    for(const sheet of sheets)sheet.rows[0]=sheet.rows[0].map(h=>/مبلغ|قیمت|مانده حساب از ابتدا|جمع|تخفیف|مانده.*فاکتور|تخصیص‌یافته/.test(h)&&!h.includes('ماهیت')?h+' ('+ws.currency+')':h);
    const files=[];files.push({name:'[Content_Types].xml',content:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`});
    files.push({name:'_rels/.rels',content:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`});
    files.push({name:'xl/workbook.xml',content:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${xlsxEscape(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`});
    files.push({name:'xl/_rels/workbook.xml.rels',content:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}</Relationships>`});
    sheets.forEach((s,i)=>files.push({name:`xl/worksheets/sheet${i+1}.xml`,content:sheetXml(s.rows)}));
    return makeZip(files);
  }
  function buildExcel(){const blob=createExcelBlob();if(blob){fileDownload(`daftar-hesab-${today()}.xlsx`,blob);toast('فایل Excel ساخته شد.');}}
  async function shareExcel(){const blob=createExcelBlob();if(!blob)return;const file=new File([blob],`daftar-hesab-${today()}.xlsx`,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});try{if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({title:'گزارش Excel دفتر حساب',files:[file]});return;}fileDownload(file.name,file);toast('اشتراک‌گذاری فایل در این مرورگر در دسترس نبود؛ فایل دریافت شد.');}catch(error){if(error?.name==='AbortError')return;fileDownload(file.name,file);toast('فایل Excel دریافت شد.');}}

  async function assistantView(start){
    if(!window.DHAssistant){toast('فایل دستیار بارگذاری نشده است. هنگام اتصال به اینترنت صفحه را تازه کنید.');return}
    const database=db,owner=accessUid,workspace=activeWs().id,epoch=syncEpoch;
    const alive=()=>sessionAllowedForCurrentTab()&&database===db&&owner===accessUid&&epoch===syncEpoch&&activeWs()?.id===workspace;
    const key='assistant:'+owner+':'+workspace;
    const storeState=(state)=>new Promise((resolve,reject)=>{
      if(!alive()){reject(new Error('نشست تغییر کرده است.'));return}
      const tx=database.transaction(STORE_NAME,state?'readwrite':'readonly'),store=tx.objectStore(STORE_NAME);
      const req=state?store.put({key,value:state}):store.get(key);
      tx.oncomplete=()=>resolve(req.result?.value);tx.onabort=()=>reject(tx.error);
    });
    function revision(){
      const meta=data?._meta;
      if(!alive()||!cloudUser||cloudUser.isAnonymous||cloudUser.uid!==owner)throw Error('برای ثبت با دستیار، حساب گوگل را متصل کنید. ثبت دستی همچنان در دسترس است.');
      if(!navigator.onLine||cloudSyncBusy||!cloudSyncReady||!meta?.lastSyncedCloudUpdatedAt||meta.updatedAt!==meta.lastSyncedCloudUpdatedAt)throw Error('ابتدا از بخش پشتیبان‌گیری همگام‌سازی را کامل کنید.');
      return meta.lastSyncedCloudUpdatedAt;
    }
    await window.DHAssistant.open({owner,alive,ws:activeWs,today,shift:shiftIsoDate,fa:dateFa,money,time:currentTime,numberDate:jalaliToIso,parts:persianDateParts,monthStart:currentJalaliMonthStart,balance:balanceAt,modal,esc:escapeHtml,download:fileDownload,get:()=>storeState(),save:storeState,revision,
      changeAppearance(theme){
        if(!alive()||!['green','blue','purple','teal'].includes(theme))throw Error('این گزینه در دسترس نیست.')
        data.appearance={...(data.appearance||{}),theme}
        applyAppearanceSettings()
        return dbSave()
      },
      navigate(destination){
        if(!alive())return;
        if(['settings','reports','checks','expenses','products','inventory','invoices','backup','dashboard'].includes(destination)){closeModal();setPage(destination)}
        else if(['add-invoice','add-payment','add-expense','add-product','add-customer','add-stock','add-workspace','manage-categories'].includes(destination)){closeModal();handleAction(destination)}
      },
      lookupStock:p=>productStock(activeWs(),p.id),
      async request(payload){
        if(!alive()||!cloudUser||cloudUser.isAnonymous||cloudUser.uid!==owner)throw Error('برای استفاده از سرور، ورود با حساب گوگل لازم است.');
        if(!navigator.onLine)throw Error('اتصال اینترنت برقرار نیست. وضعیت ثبت را بعداً بررسی کنید.');
        let result;
        try{result=await window.DHCloud.assistant({...payload,workspace})}catch(e){throw Error(e.code?e.message:'ارتباط با سرور برقرار نشد. وضعیت درخواست را بررسی کنید.')}
        if(!alive())throw Error('نشست تغییر کرده است.');
        return result;
      },
      async pull(target,base){
        if(!alive())throw Error('حساب تغییر کرد.');
        if(data._meta?.lastSyncedCloudUpdatedAt>=target)return;
        if(revision()!==base)throw Error('رسید وجود دارد. برای حفظ تغییرات جاری ابتدا همگام‌سازی کنید.');
        const snapshot=await window.DHCloud.loadSnapshot();
        if(!alive()||snapshot?.updatedAt<target||!snapshot?.data||revision()!==base)throw Error('رسید ثبت دریافت شد. داده تازه نشده است.');
        await checkpoint('conflict',data);
        if(!alive()||revision()!==base)throw Error('ابتدا وضعیت همگام‌سازی را بررسی کنید.');
        await applyCloudData(snapshot);
        if(!((await dbGet())?._meta?.lastSyncedCloudUpdatedAt>=target))throw Error('ذخیره روی دستگاه تأیید نشده است.');
      }
    },start)
  }
  async function handleAction(action,el){
    const ws=activeWs(),targetId=el?.dataset.id;
    switch(action){
      case 'go-purchases':setPage('purchases');break;
      case 'add-purchase':openInvoiceForm(null,el.dataset.customer||'',true);break;
      case 'go-receivables':setPage('receivables');break;
      case 'go-payables':setPage('payables');break;
      case 'add-due':openDue();break;
      case 'settle-due':startSettlement(dueRows().find(x=>x.source.id===targetId)?.source,page==='payables');break;
      case 'pay-purchase':startSettlement(invoiceById(targetId),true);break;
      case 'open-check':{
        const x=dueRows().find(x=>x.source.id===targetId)?.source;if(!x)break;
        if(ws.payments.includes(x))openPaymentForm(x);else if(ws.expenses.includes(x))openExpenseForm(x);else openAdjustmentForm('',x);break;
      }
      case 'check-clear':{
        const check=dueRows().find(x=>x.source.id===targetId&&x.kind==='check')?.source;
        if(check){check.cleared=!check.cleared;saveAndRender()}break;
      }
      case 'assistant':await assistantView(el.dataset.view||'chat');break;
      case 'go-back':goBack();break;
      case 'open-calendar':openJalaliCalendar(el.dataset.dateId);break;
      case 'calendar-prev':{const n=shiftJalaliMonth(calendarState.year,calendarState.month,-1);calendarState={...calendarState,...n};renderJalaliCalendar();break;}
      case 'calendar-next':{const n=shiftJalaliMonth(calendarState.year,calendarState.month,1);calendarState={...calendarState,...n};renderJalaliCalendar();break;}
      case 'calendar-select':chooseCalendarDate(el.dataset.iso);break;
      case 'calendar-today':chooseCalendarDate(today());break;
      case 'calendar-close':closeJalaliCalendar();break;
      case 'show-details':showDetails(targetId);break;
      case 'gate-back':if(sessionAllowedForCurrentTab())showAuthorizedApp();else showAccessGate('login');break;
      case 'gate-login-google':case 'cloud-login-google':cloudLogin();break;
      case 'request-manager-access':requestManagerAccessFromUi();break;
      case 'admin-access-requests':openAccessRequests();break;
      case 'admin-approve-access':decideAccess(targetId,true);break;
      case 'admin-deny-access':decideAccess(targetId,false);break;
      case 'save-appearance':dbSave().then(()=>toast('ظاهر برنامه ذخیره شد.')).catch(()=>toast('ذخیره ظاهر انجام نشد.'));break;
      case 'save-profile-photo':saveProfilePhoto().catch(err=>{console.error(err);toast(err.message||'ذخیره عکس انجام نشد.');});break;
      case 'enable-phrase-edit':togglePhraseEdit(true);break;
      case 'disable-phrase-edit':togglePhraseEdit(false);break;
      case 'pause-phrases':{
        phrasePaused=!phrasePaused;document.body.classList.toggle('phrase-edit-mode',!phrasePaused)
        el.textContent=phrasePaused?'شروع مجدد ویرایش':'توقف موقت ویرایش';break
      }
      case 'phrase-catalog':openPhraseCatalog();break;
      case 'edit-phrase-catalog':{const record=phraseCatalogRecords.get(targetId);if(record){phraseCatalogReturn=true;const el=document.createElement('span');el.dataset.phraseKey=record.key;el.dataset.phraseSource=record.source;el.dataset.phraseAutomatic=String(record.automatic);el.textContent=record.source;phraseEditorForm(el);}break;}
      case 'save-phrase-edit':savePhraseCustomization().catch(err=>{console.error(err);toast('ذخیره عبارت انجام نشد.');});break;
      case 'reset-accounting':openResetDialog();break;
      case 'reset-confirm':performAccountingReset().catch(err=>{console.error(err);toast('ریست اطلاعات انجام نشد.');});break;
      case 'gate-retry':retryAuthorization();break;
      case 'gate-guest':if(!accessGranted&&window.DHCloud.newGuest){if(cloudUser&&!cloudUser.isAnonymous){await cloudLogout();if(cloudUser||accessGranted)break}await lockApplication('signed-out',{clearCache:true,clearIdentity:true});await startGuest()}break;
      case 'gate-signout':cloudLogout();break;
      case 'gate-copy-uid':{const copyUid=cloudUser?.uid||accessUid;if(copyUid)navigator.clipboard?.writeText(copyUid).then(()=>toast('شناسه کاربری کپی شد.')).catch(()=>toast('کپی شناسه انجام نشد.'));break;}
      case 'cloud-sync-now':syncWithCloud({startup:true});break;
      case 'review-guest':if(!cloudSyncBusy)await syncWithCloud({startup:true,guest:true});break;
      case 'cloud-signout':cloudLogout();break;
      case 'copy-cloud-uid':if(cloudUser?.uid)navigator.clipboard?.writeText(cloudUser.uid).then(()=>toast('شناسه کاربری کپی شد.')).catch(()=>toast('کپی شناسه انجام نشد.'));break;
      case 'close-modal':if(pendingInvoiceModal)resumeInvoiceModal();else if(phraseCatalogReturn){phraseCatalogReturn=false;closeModal();openPhraseCatalog();}else closeModal();break;
      case 'dismiss-setup-tip':closeModal();break;
      case 'home-tab-counterparties':homeTab='counterparties';currentSearch='';render();break;
      case 'home-tab-transactions':homeTab='transactions';currentSearch='';render();break;
      case 'add-customer':openCustomerForm();break;


      case 'edit-customer':openCustomerForm(customerById(targetId));break;
      case 'view-customer':selectedCustomerId=targetId;closeModal();setPage('customer-detail');break;
      case 'back-customers':setPage('dashboard');homeTab='counterparties';render();break;
      case 'delete-customer':{const c=customerById(targetId);if(!c)break;if(!safeRemoval(ws.invoices.filter(i=>i.customerId===targetId)))break;const linkedInvoices=ws.invoices.filter(i=>i.customerId===targetId).map(i=>i.id);if(confirm(`طرف حساب «${c.name}» همراه با تمام فاکتورها، دریافت‌ها، پرداخت‌ها و اصلاح‌حساب‌هایش حذف شود؟ این کار گزارش‌های مالی و موجودی حاصل از فاکتورها را تغییر می‌دهد و بازگردانی ندارد.`)){ws.invoices=ws.invoices.filter(i=>i.customerId!==targetId);ws.payments=ws.payments.filter(p=>p.customerId!==targetId);ws.payments.forEach(p=>p.allocations=(p.allocations||[]).filter(a=>!linkedInvoices.includes(a.invoiceId)));ws.adjustments=ws.adjustments.filter(a=>a.customerId!==targetId);ws.customers=ws.customers.filter(x=>x.id!==targetId);selectedCustomerId=null;saveAndRender();toast('طرف حساب و سوابق وابسته حذف شدند.');}break;}
      case 'delete-product':await deleteProduct(ws,productById(targetId));break;
      case 'add-product':openProductForm();break;
      case 'add-stock':openStockForm(targetId||'');break;
      case 'go-inventory':setPage('inventory');break;
      case 'go-checks':setPage('checks');break;
      case 'delete-stock-move':{const m=ws.stockMovements.find(x=>x.id===targetId);if(!m||productById(m.productId)?.deletedOn)break;if(m?.type==='in'&&!ws.allowNegativeStock&&productStock(ws,m.productId)<m.baseQty-1e-8){toast('با حذف این ورود، کسری موجودی '+fmt(m.baseQty-productStock(ws,m.productId))+' '+productById(m.productId).baseUnit+' خواهد بود.');break}}if(confirm('این گردش انبار حذف شود؟')){ws.stockMovements=ws.stockMovements.filter(m=>m.id!==targetId);saveAndRender();}break;
      case 'edit-product':openProductForm(productById(targetId));break;
      case 'add-invoice':openInvoiceForm(null,el?.dataset.customer||'');break;
      case 'edit-invoice':{const i=invoiceById(targetId);closeModal();openInvoiceForm(i);break;}
      case 'view-invoice':viewInvoice(targetId);break;
      case 'delete-invoice':if(!safeRemoval([invoiceById(targetId)]))break;if(confirm('این فاکتور حذف شود؟ پرداخت‌های مرتبط باقی می‌مانند اما تخصیص آن‌ها به این فاکتور حذف می‌شود.')){ws.invoices=ws.invoices.filter(i=>i.id!==targetId);ws.payments.forEach(p=>p.allocations=(p.allocations||[]).filter(a=>a.invoiceId!==targetId));saveAndRender();closeModal();toast('فاکتور حذف شد.');}break;
      case 'print-invoice':printInvoice();break;
      case 'share-invoice':shareInvoice(targetId);break;
      case 'add-payment':openPaymentForm(null,el?.dataset.customer||'');break;
      case 'edit-payment':openPaymentForm(ws.payments.find(p=>p.id===targetId));break;
      case 'delete-payment':if(confirm(ws.payments.find(p=>p.id===targetId)?.settlementId?'با حذف این دریافت، طلب مربوط به آن به همین میزان دوباره باز می‌شود. دریافت حذف شود؟':'این دریافت حذف شود؟')){ws.payments=ws.payments.filter(p=>p.id!==targetId);saveAndRender();toast('دریافت حذف شد.');}break;
      case 'edit-adjustment':openAdjustmentForm('',ws.adjustments.find(a=>a.id===targetId));break;
      case 'restore-due':case 'delete-adjustment':{
        const source=ws.adjustments.find(x=>x.id===targetId)
        if(!source)break
        if(source.kind==='due'){await changeDue(ws,source,action==='restore-due');break}
        if(action==='restore-due')break
        const prompt=source.kind!=='payout'?'این اصلاح مانده حذف شود؟':source.settlementId?
          'با حذف این پرداخت، مبلغ '+money(source.amount)+' دوباره به ماندهٔ پرداخت‌نشده اضافه می‌شود. پرداخت حذف شود؟':'این پرداخت حذف شود؟'
        if(confirm(prompt)){ws.adjustments=ws.adjustments.filter(a=>a.id!==targetId);saveAndRender();toast('رکورد حذف شد.')}
        break
      }
      case 'add-expense':openExpenseForm();break;
      case 'edit-expense':openExpenseForm(ws.expenses.find(e=>e.id===targetId));break;
      case 'delete-expense':if(confirm('این هزینه حذف شود؟')){ws.expenses=ws.expenses.filter(e=>e.id!==targetId);saveAndRender();toast('هزینه حذف شد.');}break;
      case 'add-adjustment':openAdjustmentForm(el?.dataset.customer||'');break;
      case 'add-adjustment-payment':openAdjustmentForm(el?.dataset.customer||'',null,true);break;
      case 'add-workspace':openWorkspaceForm();break;
      case 'switch-workspace':openWorkspaceSwitcher();break;
      case 'go-invoices':setPage('invoices');break;case 'go-products':setPage('products');break;case 'go-expenses':setPage('expenses');break;case 'go-reports':setPage('reports');break;case 'go-settings':closeModal();setPage('settings');break;case 'go-backup':setPage('backup');break;
      case 'save-settings':{const name=$('#ws-name').value.trim();if(!name){toast('نام کسب‌وکار را وارد کنید.');break;}const next=$('#ws-currency').value;if(!await changeCurrency(ws,next)){render();break}ws.name=name;ws.currency=next;ws.allowNegativeStock=$('#allow-negative-stock').checked;saveAndRender();toast('تنظیمات ذخیره شد.');break;}
      case 'save-invoice-profile':saveInvoiceProfile().catch(err=>{console.error(err);toast(err.message||'ذخیره مشخصات فاکتور انجام نشد.');});break;
      case 'manage-categories':openCategories();break;case 'add-category':openCategoryEdit();break;case 'edit-category':openCategoryEdit(targetId);break;
      case 'delete-category':if(confirm('این دسته حذف شود؟ نام دسته در کالاهای قبلی باقی می‌ماند.')){ws.categories=ws.categories.filter(c=>c.name!==targetId);openCategories();dbSave();}break;
      case 'apply-report':{const r=applyDateRangeFromInputs('report');if(!r)break;reportStart=r.start;reportEnd=r.end;render();break;}
      case 'apply-account-range':{const r=applyDateRangeFromInputs('account');if(!r)break;accountStart=r.start;accountEnd=r.end;accountRange='custom';render();break;}
      case 'apply-transaction-range':{const r=applyDateRangeFromInputs('transaction');if(!r)break;transactionStart=r.start;transactionEnd=r.end;transactionPeriod='custom';render();break;}
      case 'apply-inventory-range':{const r=applyDateRangeFromInputs('inventory');if(!r)break;inventoryStart=r.start;inventoryEnd=r.end;inventoryPeriod='custom';render();break;}
      case 'apply-invoice-range':{const r=applyDateRangeFromInputs('invoice');if(!r)break;invoiceStart=r.start;invoiceEnd=r.end;render();break;}
      case 'clear-invoice-range':invoiceStart='';invoiceEnd='';render();break;
      case 'print-report':window.print();break;
      case 'account-copy':
      case 'safety-copy':{
        const owner=accessUid,tx=db.transaction(STORE_NAME,'readonly');
        const copies=await Promise.all((action==='account-copy'?['account']:['currency','restore','conflict']).map(key=>new Promise((resolve,reject)=>{
          const req=tx.objectStore(STORE_NAME).get('safety-'+key);
          req.onsuccess=()=>resolve(req.result?.value);req.onerror=()=>reject(req.error);
        })));
        if(!sessionAllowedForCurrentTab()||owner!==accessUid)break;
        const copy=copies.filter(Boolean).sort((a,b)=>b.savedAt-a.savedAt)[0];
        if(!copy){toast('هنوز پشتیبان خودکاری روی این دستگاه وجود ندارد.');break}
        fileDownload('daftar-hesab-safety-'+copy.savedAt+'.json',new Blob([JSON.stringify({app:'daftar-hesab',version:3,ownerUid:owner,data:copy.data})],{type:'application/json'}));break;
      }
      case 'share-report':shareReport();break;
      case 'backup':downloadBackup();break;
      case 'share-backup':shareBackup().catch(err=>{console.error(err);toast('اشتراک‌گذاری پشتیبان انجام نشد.');});break;
      case 'restore':if(canRestore())$('#restore-file').click();break;
      case 'excel':buildExcel();break;
      case 'share-excel':shareExcel().catch(err=>{console.error(err);toast('اشتراک‌گذاری Excel انجام نشد.');});break;
      case 'add-line':{$('#invoice-lines').insertAdjacentHTML('beforeend',invoiceLinesHtml([{}]));recalcInvoiceModal();break;}
      case 'add-unit-row':{const form=$('#product-form'),base=form?.elements.baseUnit?.value||'عدد',names=$$('[data-unit-name]',form).map(x=>x.value.trim()).filter(Boolean);$('#product-alt-units').insertAdjacentHTML('beforeend',unitRowHtml({name:'',factor:1,parentUnit:base,parentFactor:1},base,names));updateUnitParentOptions();updateProductPricePreview();break;}
      case 'remove-unit-row':el.closest('.unit-row')?.remove();updateUnitParentOptions();updateProductPricePreview();break;
      case 'remove-line':{if($$('[data-line]').length<=1){toast('فاکتور باید حداقل یک قلم داشته باشد.');break;}el.closest('[data-line]').remove();recalcInvoiceModal();break;}
      default:break;
    }
  }
  function openWorkspaceSwitcher(){modal('انتخاب کسب‌وکار',`<div class="list">${data.workspaces.map(w=>`<div class="list-row"><div class="row-main"><b>${escapeHtml(w.name)}</b><div class="row-sub">${fmt(w.customers.length)} طرف حساب · ${fmt(w.invoices.length)} فاکتور</div></div>${w.id===data.activeWorkspaceId?badge('فعال','green-pill'):`<button class="btn secondary small-btn" data-action="activate-workspace" data-id="${w.id}">انتخاب</button>`}</div>`).join('')}</div><hr class="section-sep"><button class="btn full" data-action="add-workspace">＋ ساخت کسب‌وکار جدید</button>`);}

  function cloudStatusText(){
    if(cloudStatus==='paused')return 'همگام‌سازی متوقف است. برای انتخاب نسخه، همگام‌سازی دستی را بزنید.';
    if(cloudStatus==='not-configured')return 'فضای ابری هنوز تنظیم نشده است. فایل تنظیمات Cloudflare باید تکمیل شود.';
    if(cloudStatus==='signed-out')return 'برای فعال شدن برنامه، با حساب Google وارد شوید.';
    if(cloudStatus==='checking')return 'در حال بررسی اطلاعات فضای ابری…';
    if(cloudStatus==='syncing')return 'در حال همگام‌سازی اطلاعات…';
    if(cloudStatus==='synced')return 'اطلاعات برنامه با حساب گوگل همگام است.';
    if(cloudStatus==='not-authorized')return 'دسترسی این حساب فعال نیست. درخواست دسترسی را برای مدیر بفرستید یا وضعیت درخواست را دوباره بررسی کنید.';
    if(cloudStatus==='rules-error')return 'سرویس ابری نتوانست اطلاعات این حساب را بخواند. کمی بعد دوباره تلاش کنید.';
    if(cloudStatus==='limit-reached')return 'سقف استفادهٔ آزمایشی تکمیل شده است؛ برای ادامه Google را متصل و از مدیر مجوز بگیرید.';
    if(cloudStatus==='offline')return 'اتصال اینترنت در دسترس نیست؛ اطلاعات فعلاً روی همین دستگاه ذخیره می‌شود.';
    if(cloudStatus==='error')return 'همگام‌سازی انجام نشد. اطلاعات محلی دست‌نخورده باقی مانده است.';
    return 'وضعیت اتصال فضای ابری نامشخص است.';
  }
  function hasBusinessData(source){return (source?.workspaces||[]).some(w=>['customers','products','invoices','payments','expenses','adjustments','stockMovements','books','transfers'].some(k=>(w[k]||[]).length));}
  function checkpoint(key,value){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE_NAME,'readwrite');
      tx.objectStore(STORE_NAME).put({key:'safety-'+key,value:{savedAt:Date.now(),data:value}});
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    })
  }
  async function resolveConflict(remote){
    const source=data,epoch=syncEpoch,updated=data._meta?.updatedAt;
    cloudSyncReady=false;cloudStatus='paused';clearTimeout(cloudSyncTimer);
    const decision=await pickVersion(source,remote,false);
    if(source!==data||!decision||epoch!==syncEpoch||!sessionAllowedForCurrentTab()||data._meta?.updatedAt!==updated)return false;
    const latest=await window.DHCloud.loadSnapshot();
    if(latest?.updatedAt!==remote.updatedAt||epoch!==syncEpoch||data?._meta?.updatedAt!==updated){
      toast('نسخه‌ها تغییر کردند. از بخش بیشتر دوباره همگام‌سازی کنید.');return false;
    }
    await checkpoint('conflict',decision==='cloud'?data:remote.data);
    if(epoch!==syncEpoch||!sessionAllowedForCurrentTab()||data._meta?.updatedAt!==updated)return false;
    if(decision==='cloud'){await applyCloudData(remote);cloudStatus='synced'}else await uploadCloudData(remote.updatedAt);
    return true;
  }
  async function changeCurrency(ws,next){
    if(ws.currency===next||!hasBusinessData({workspaces:[ws]}))return true;
    const rate=ws.currency==='ریال'&&next==='تومان'?0.1:ws.currency==='تومان'&&next==='ریال'?10:0;
    const options=[['label','فقط اصلاح نام واحد، بدون تغییر اعداد'],['','انصراف']];
    if(rate)options.unshift(['convert','تبدیل همه مبالغ با حفظ ارزش']);
    const decision=await choose('در حالت تغییر نام، ۱٬۰۰۰ '+ws.currency+' به ۱٬۰۰۰ '+next+' تبدیل می‌شود.'+(rate?'\nبا تبدیل مبلغ، ۱٬۰۰۰ '+ws.currency+' برابر '+fmt(1000*rate)+' '+next+' می‌شود.':' تبدیل خودکار برای این ارز وجود ندارد.'),options);
    if(!decision||!sessionAllowedForCurrentTab()||activeWs()!==ws)return false;
    await checkpoint('currency',data);
    if(!sessionAllowedForCurrentTab()||activeWs()!==ws)return false;
    downloadBackup();
    if(decision==='convert'){
      function scale(rows,keys){for(const x of rows||[])for(const k of keys)if(x[k]!=null)x[k]=rate===10?num(x[k])*10:num(x[k])/10}
      scale(ws.books,['opening']);scale(ws.transfers,['amount']);scale(ws.customers,['openingBalance']);scale(ws.products,['price','costPrice']);
      scale(ws.invoices,['subtotal','discount','total']);
      for(const i of ws.invoices)scale(i.items,['price','costPrice','lineTotal']);
      for(const list of [ws.payments,ws.adjustments,ws.expenses])scale(list,['amount']);
      for(const p of ws.payments)scale(p.allocations,['amount']);
    }
    return true;
  }
  async function applyCloudData(snapshot){
    const epoch=syncEpoch,uidAtStart=accessUid;
    suppressCloudSync=true;
    const old=data;try{data=structuredClone(snapshot.data);data.workspaces=(data.workspaces||[]).map(cleanWorkspace);if(!data.workspaces.length)throw new Error('اطلاعات ابری ساختار معتبری ندارد.');if(!data.workspaces.some(w=>w.id===data.activeWorkspaceId))data.activeWorkspaceId=data.workspaces[0].id;data._meta={...(data._meta||{}),updatedAt:snapshot.updatedAt,lastSyncedCloudUpdatedAt:snapshot.updatedAt};await dbSave({touch:false,queue:false});}catch(err){if(epoch===syncEpoch)data=old;throw err}
    finally{suppressCloudSync=false;}
    if(epoch!==syncEpoch||!accessGranted||accessUid!==uidAtStart)return;
    render();
  }
  async function uploadCloudData(override=0){if(window.DHCloud?.localGuest?.())return;
    const uidAtStart=accessUid,epochAtStart=syncEpoch;cloudStatus='syncing';if(page==='backup')render();
    const sentAt=data._meta?.updatedAt;
    const timestamp=await writeSnapshot(override?{...data,_meta:{...data._meta,lastSyncedCloudUpdatedAt:override}}:data);
    if(epochAtStart!==syncEpoch||!accessGranted||accessUid!==uidAtStart)return;
    suppressCloudSync=true;try{data._meta={...(data._meta||{}),updatedAt:data._meta?.updatedAt===sentAt?timestamp:Math.max(timestamp+1,data._meta.updatedAt),lastSyncedCloudUpdatedAt:timestamp};await dbSave({touch:false,queue:false});}finally{suppressCloudSync=false;}
    if(data._meta.updatedAt>timestamp){cloudSyncReady=true;scheduleCloudSync();return}
    cloudStatus='synced';if(page==='backup')render();
  }
  async function syncWithCloud(options={}){
    if(cloudStatus==='paused'&&options.automatic)return;
    if(window.DHCloud?.localGuest?.()){cloudStatus='signed-out';return;}
    if(!window.DHCloud||!window.DHCloud.isConfigured()){cloudStatus='not-configured';return;}
    if(!navigator.onLine){cloudStatus='offline';return;}
    if(!cloudUser){cloudStatus='signed-out';return;}
    if(cloudSyncBusy)return;const pending=options.guest||window.DHCloud.getPendingTrialUid?.();if(pending){cloudSyncReady=false;$('#app').inert=true}cloudSyncBusy=true;const syncUid=cloudUser.uid, mySyncEpoch=syncEpoch;cloudStatus='checking';if(page==='backup')render();
    try{
      const allowed=await window.DHCloud.checkAccess();
      if(!allowed){cloudStatus='not-authorized';cloudSyncReady=false;await lockApplication('revoked',{clearCache:true,uid:syncUid}).then(()=>startAccessWatch(syncUid));return;}
      if(mySyncEpoch!==syncEpoch||!accessGranted||accessUid!==syncUid)return;
      const remote=await window.DHCloud.loadSnapshot();
      if(mySyncEpoch!==syncEpoch||!accessGranted||accessUid!==syncUid)return;
      if(pending&&await selectGuestVersion(remote,options.guest))return;
      if(!remote){await uploadCloudData();if(mySyncEpoch===syncEpoch&&accessGranted&&accessUid===syncUid)cloudSyncReady=true;return;}
      const localMeta=data._meta||{},localUpdated=Number(localMeta.updatedAt||0),base=Number(localMeta.lastSyncedCloudUpdatedAt||0),remoteUpdated=Number(remote.updatedAt||0);
      if(!base&&!hasBusinessData(data)&&hasBusinessData(remote.data)){await applyCloudData(remote);cloudStatus='synced';cloudSyncReady=true;return;}
      if(!base){
        if(!hasBusinessData(data)){await applyCloudData(remote);cloudStatus="synced";}
        else if(!await resolveConflict(remote))return;

      } else {
        const localChanged=localUpdated>base,cloudChanged=remoteUpdated!==base;
        if(localChanged&&cloudChanged){if(!await resolveConflict(remote))return;}
        else if(cloudChanged&&!localChanged){await checkpoint('conflict',data);if(mySyncEpoch!==syncEpoch||!sessionAllowedForCurrentTab()||data._meta?.updatedAt!==localUpdated)return;await applyCloudData(remote);cloudStatus='synced';}
        else if(localChanged&&!cloudChanged)await uploadCloudData();
        else {suppressCloudSync=true;try{data._meta={...(data._meta||{}),lastSyncedCloudUpdatedAt:remoteUpdated};await dbSave({touch:false,queue:false});}finally{suppressCloudSync=false;}cloudStatus='synced';}
      }
      if(mySyncEpoch===syncEpoch&&accessGranted&&accessUid===syncUid)cloudSyncReady=true;
    }catch(err){
      if(mySyncEpoch!==syncEpoch)return;
      console.error('Cloud sync error:',err);
      const code=String(err?.code||'');
      if(pending)toast('همگام‌سازی کامل نشد. هر دو نسخه محفوظ‌اند. از بخش بیشتر دوباره تلاش کنید.');if(code==='stale-snapshot'){cloudSyncReady=false;cloudStatus='paused';toast('نسخهٔ ابری تغییر کرد. از بخش بیشتر دوباره همگام‌سازی کنید.')}else if(code==='permission-denied')cloudStatus='rules-error';
      else if(code==='trial-limit-reached'){cloudStatus='limit-reached';cloudSyncReady=false;const kind=['invoice','workspace','product'].find(k=>trialUsageCount(k)>=Number((window.DHCloud.getEntitlement()||{})[`${k}Limit`]))||'invoice';showTrialLimit(kind,Number((window.DHCloud.getEntitlement()||{})[`${kind}Limit`]||0));}
      else if(code==='access-denied'){cloudStatus='not-authorized';cloudSyncReady=false;await lockApplication('revoked',{clearCache:false,uid:syncUid}).then(()=>startAccessWatch(syncUid));}
      else if(!navigator.onLine||['unavailable','deadline-exceeded','network-request-failed'].includes(code))cloudStatus='offline';
      else cloudStatus='error';
      if(page==='backup')render();
    }
    finally{if(mySyncEpoch===syncEpoch){cloudSyncBusy=false;$('#app').inert=false;if(accessGranted&&(page==='backup'||page==='more'||pending))render();}}
  }
  function scheduleCloudSync(){if(!cloudSyncReady||!cloudUser||suppressCloudSync)return;clearTimeout(cloudSyncTimer);cloudSyncTimer=setTimeout(()=>syncWithCloud({automatic:true}),1200);}
  async function initializeCloudSync(){
    const cachedUid=cachedAuthorizedUid();
    if(!window.DHCloud||!window.DHCloud.isConfigured()){
      if(cachedUid){await unlockOffline(cachedUid);return;}
      cloudStatus='not-configured';showAccessGate('config');return;
    }
    try{
      const state=await window.DHCloud.initialize();authReady=true;cloudUser=state.user||null;
      if(!cloudUser){
        if(state.authError&&isNetworkError(state.authError)&&cachedUid){await unlockOffline(cachedUid);return;}
        const trialUid=safeLocalGet(TRIAL_UID_KEY);if(state.authError&&isNetworkError(state.authError)&&trialUid&&window.DHCloud.hasCachedTrialAccess?.(trialUid)){await unlockOffline(trialUid);return;}
        clearAuthorizedUid();showAccessGate(state.authError?'network':'login',{message:state.authError?authErrorMessage(state.authError):undefined});return;
      }
      await authorizeCurrentUser(cloudUser,{startup:true});
    }catch(err){
      console.error('Cloudflare initialization failed:',err);
      if(cachedUid){await unlockOffline(cachedUid);return;}
      const trialUid=safeLocalGet(TRIAL_UID_KEY);if(trialUid&&window.DHCloud?.hasCachedTrialAccess?.(trialUid)){await unlockOffline(trialUid);return;}
      showAccessGate('network',{message:authErrorMessage(err)});
    }
  }
  async function cloudLogin(){
    if(manualLoginInProgress)return;
    if(!window.DHCloud||!window.DHCloud.isConfigured()){showAccessGate('config');return;}
    manualLoginInProgress=true;
    try{
      await window.DHCloud.signIn();
      authReady=true;
      const signedUser=window.DHCloud.currentUser();
      if(signedUser&&accessUid&&signedUser.uid!==accessUid){const oldUid=accessUid;clearAuthorizedUid(oldUid);await lockApplication('login',{clearIdentity:true,uid:oldUid});}
      cloudUser=signedUser;
      if(cloudUser)await authorizeCurrentUser(cloudUser,{firstLogin:true});
      if(signedUser&&!signedUser.isAnonymous&&cloudUser?.uid===signedUser.uid&&window.DHCloud.currentUser()?.uid===signedUser.uid)toast('شما با موفقیت به حساب کاربری گوگل خود متصل شدید.');
      // در حالت redirect، مرورگر به همین صفحه برمی‌گردد و ادامه کار در init انجام می‌شود.
    }catch(err){console.error(err);showAccessGate('network',{uid:cloudUser?.uid,message:authErrorMessage(err)});}
    finally{manualLoginInProgress=false;}
  }
  async function retryAuthorization(){
    try{const state=await window.DHCloud.initialize();authReady=true;cloudUser=state.user||null;if(!cloudUser){showAccessGate('login');return;}await authorizeCurrentUser(cloudUser,{startup:true});}
    catch(err){showAccessGate('network',{uid:accessUid,message:authErrorMessage(err)});}
  }
  let leaving=false
  async function startGuest(start=Date.now(),returnTo='dashboard'){
    const state=await window.DHCloud.newGuest(start)
    if(await authorizeCurrentUser(state.user)&&['more','backup','settings'].includes(returnTo)){page=returnTo;render()}
  }
  async function cloudLogout(){
    if(leaving)return
    const oldUid=accessUid||cloudUser?.uid||cachedAuthorizedUid(),returnTo=page
    const backup=sessionAllowedForCurrentTab()&&connected()
    if(!confirm('آیا از خروج از حساب اطمینان دارید؟'+(backup?' یک فایل پشتیبان از اطلاعات فعلی روی این دستگاه ذخیره می‌شود.':' در این صفحه دسترسی به اطلاعات برای تهیه پشتیبان وجود ندارد.')))return
    const api=window.DHCloud,ent=api.getEntitlement(),epoch=syncEpoch
    const start=Math.min(api.localTrialStart?.()||Date.now(),ent.trialStartedAt||ent.trialEndsAt-20*86400000||Date.now())
    leaving=true;$('#app').inert=true
    try{
      if(backup){
        const file=backupFile()
        await checkpoint('logout',file)
        if(epoch!==syncEpoch||!sessionAllowedForCurrentTab())return
        fileDownload(file.name,file)
      }
      await stopAccessWatch()
      await api.signOut()
      publishCrossTabLogout(oldUid)
      clearAuthorizedUid(oldUid);cloudUser=null
      await lockApplication('signed-out',{clearCache:true,clearIdentity:true,uid:oldUid})
      if(api.newGuest&&start+20*86400000>Date.now())await startGuest(start,returnTo)
      if(backup)toast('فایل پشتیبان محلی در مرورگر ذخیره شد. دریافت فایل را در دانلودها بررسی کنید.')
    }catch{toast(accessGranted?'خروج کامل نشد. فضای ذخیره‌سازی دستگاه و اتصال را بررسی کنید.':'برای ادامه دوباره وارد شوید.')}
    finally{leaving=false;$('#app').inert=false}
  }

  function parseDateOrNotify(value){try{return jalaliToIso(value);}catch(err){toast(err.message);return null;}}
  const JALALI_MONTHS=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
  function jalaliMonthLength(year,month){if(month<=6)return 31;if(month<=11)return 30;try{jalaliToIso(`${year}/12/30`);return 30;}catch(_){return 29;}}
  function shiftJalaliMonth(year,month,delta){let index=year*12+(month-1)+delta;return {year:Math.floor(index/12),month:(index%12+12)%12+1};}
  function renderJalaliCalendar(){
    if(!calendarState)return;
    const {targetId,year,month}=calendarState, target=document.getElementById(targetId);
    let selected='';try{selected=target?.value?jalaliToIso(target.value):'';}catch(_){}
    const firstIso=jalaliToIso(`${year}/${month}/1`), firstDay=new Date(`${firstIso}T12:00:00Z`).getUTCDay(), offset=(firstDay+1)%7;
    const count=jalaliMonthLength(year,month), cells=[];
    for(let i=0;i<offset;i++)cells.push('<span class="calendar-empty"></span>');
    for(let day=1;day<=count;day++){const iso=jalaliToIso(`${year}/${month}/${day}`);cells.push(`<button type="button" class="calendar-day ${iso===selected?'selected':''} ${iso===today()?'today':''}" data-action="calendar-select" data-iso="${iso}">${toPersianDigits(day)}</button>`);}
    while(cells.length%7)cells.push('<span class="calendar-empty"></span>');
    let overlay=$('#jalali-calendar');if(!overlay){overlay=document.createElement('div');overlay.id='jalali-calendar';overlay.className='calendar-overlay';document.body.appendChild(overlay);}
    overlay.innerHTML=`<section class="calendar-card" role="dialog" aria-modal="true" aria-label="انتخاب تاریخ شمسی"><div class="calendar-head"><button type="button" data-action="calendar-prev" aria-label="ماه قبل">‹</button><div class="calendar-selectors"><select id="calendar-month" aria-label="انتخاب ماه">${JALALI_MONTHS.map((name,index)=>'<option value="'+(index+1)+'" '+((index+1===month)?'selected':'')+'>'+name+'</option>').join('')}</select><select id="calendar-year" aria-label="انتخاب سال">${Array.from({length:401},(_,i)=>1600-i).map(y=>'<option value="'+y+'" '+(y===year?'selected':'')+'>'+toPersianDigits(y)+'</option>').join('')}</select></div><button type="button" data-action="calendar-next" aria-label="ماه بعد">›</button></div><div class="calendar-weekdays">${['ش','ی','د','س','چ','پ','ج'].map(x=>`<span>${x}</span>`).join('')}</div><div class="calendar-grid">${cells.join('')}</div><div class="calendar-footer"><button type="button" class="btn secondary" data-action="calendar-today">امروز</button><button type="button" class="btn outline" data-action="calendar-close">انصراف</button></div></section>`;
  }
  function openJalaliCalendar(targetId){const target=document.getElementById(targetId);if(!target)return;let parts=persianDateParts(today());try{if(target.value)parts=(()=>{const iso=jalaliToIso(target.value);return persianDateParts(iso);})();}catch(_){}calendarState={targetId,year:parts.year,month:parts.month};renderJalaliCalendar();}
  function closeJalaliCalendar(){calendarState=null;$('#jalali-calendar')?.remove();}
  function chooseCalendarDate(iso){const target=calendarState&&document.getElementById(calendarState.targetId);if(target){target.value=jalaliInput(iso);target.dispatchEvent(new Event('change',{bubbles:true}));}closeJalaliCalendar();}


  async function submitForm(form){
    for(const input of $$('[data-decimal]',form))if(!input.matches(":disabled")&&!validateNumber(input)){input.reportValidity();return}
    if(!sessionAllowedForCurrentTab()){toast('دسترسی برنامه فعال نیست؛ اطلاعات ذخیره نشد.');return;}
    const submitEpoch=syncEpoch,ws=activeWs(),fd=new FormData(form),v=Object.fromEntries(fd.entries());for(const x of $$('[data-decimal][name]',form))v[x.name]=x.value.replace(/[٬,]/g,'');
    if(form.id==='due-form')return saveDue(v,ws);
    if(form.id==='customer-form'){
      if(!v.hasOpening){
        if(modalMode.id&&num(customerById(modalMode.id)?.openingBalance)&&!confirm('ماندهٔ قبلی از حساب این طرف حذف شود؟'))return;
        Object.assign(v,{openingBalance:0,openingDate:jalaliInput(today()),openingTime:'00:00',openingType:'debit'});
      }
      const openingDate=parseDateOrNotify(v.openingDate);if(!openingDate)return;const obj={id:modalMode.id||id(),openingDate,openingTime:v.openingTime||'00:00',name:v.name.trim(),kind:v.kind,phone:v.phone.trim(),address:v.address.trim(),openingBalance:num(v.openingBalance),openingType:v.openingType,notes:v.notes.trim(),createdAt:modalMode.id?(customerById(modalMode.id)?.createdAt||today()):today()};
      if(!obj.name)return toast("نام طرف حساب را وارد کنید.");if(modalMode.id)ws.customers=ws.customers.map(c=>c.id===obj.id?obj:c);else ws.customers.push(obj);const returnToInvoice=!!pendingInvoiceModal;closeModal();saveAndRender();if(returnToInvoice)resumeInvoiceModal(null,obj);toast('اطلاعات طرف حساب ذخیره شد.');
    } else if(form.id==='product-form'){
      const normalized=x=>x.trim().replace(/\s+/g,' ').replace(/ي/g,'ی').replace(/ك/g,'ک').toLowerCase();
      if(!normalized(v.name))return toast('نام کالا یا خدمت را وارد کنید.');
      if(ws.products.some(p=>!p.archived&&p.id!==modalMode.id&&normalized(p.name)===normalized(v.name))&&!await choose('«'+v.name.trim()+'» قبلاً ثبت شده است. با همین نام ذخیره شود؟',[['yes','ثبت با نام تکراری'],['','بازگشت به فرم']]))return;
      if(!form.isConnected||submitEpoch!==syncEpoch||!sessionAllowedForCurrentTab())return;
      if(v.withPrice&&v.salePriceMode==='margin'&&(!v.costPriceLarge||!v.priceLarge))return toast('قیمت خرید و درصد افزایش را وارد کنید.')
      if(v.withPrice&&!v.priceLarge&&!v.costPriceLarge)return toast('قیمت را وارد کنید یا تیک تعیین قیمت را بردارید.')
      if(productFactorsFromForm(form).error)return toast(productFactorsFromForm(form).error);if(v.category==='__new__'){const name=(v.newCategoryName||'').trim();if(!name){toast('نام دسته جدید را وارد کنید.');return;}v.category=name;if(!ws.categories.some(c=>c.name===v.category))ws.categories.push({name:v.category,subs:[]});}
      const conversions=productFactorsFromForm(form);if(conversions.error){toast(conversions.error);return;}const baseUnit=conversions.base,units=conversions.units;
      const entry=units.find(u=>u.name===v.priceEntryUnit)||units[0],costPriceBase=num(v.costPriceLarge)/entry.factor,priceBase=v.salePriceMode==='margin'?costPriceBase*(1+num(v.priceLarge)/100):num(v.priceLarge)/entry.factor;const obj={...productById(modalMode.id),service:form.elements.itemKind.value==='service',id:modalMode.id||id(),name:v.name.trim(),sku:v.sku.trim(),category:v.category,subcategory:v.subcategory.trim(),unit:baseUnit,baseUnit,units,price:v.withPrice&&v.priceLarge?priceBase:null,costPrice:v.withPrice&&v.costPriceLarge?costPriceBase:null,notes:v.notes.trim()};
      if(modalMode.id)ws.products=ws.products.map(p=>p.id===obj.id?obj:p);else {
        const qty=num(v.initialQty),u=units.find(x=>x.name===v.initialUnit);
        if(!obj.service&&qty&&(!u||!Number.isFinite(qty*u.factor)))return toast('واحد و تعداد موجودی اولیه را بررسی کنید.');
        ws.products.push(obj);
        if(!obj.service&&qty>0)ws.stockMovements.push({id:id(),productId:obj.id,date:today(),time:currentTime(),type:'in',qty,unit:u.name,unitFactor:u.factor,baseQty:qty*u.factor,kind:'initial',note:'موجودی اولیه',createdAt:new Date().toISOString()});
      }const returnToInvoice=!!pendingInvoiceModal;closeModal();saveAndRender();if(returnToInvoice)resumeInvoiceModal(obj);toast('کالا ذخیره شد.');
    } else if(form.id==='invoice-form'){
      if(!modalMode.id&&!ensureTrialCapacity('invoice'))return;
      const invoiceDate=parseDateOrNotify(v.date);if(!invoiceDate)return;v.date=invoiceDate;
      if(!v.customerId){toast('طرف حساب را انتخاب کنید.');return;}
      const lines=[];
      for(const [index,line] of $$('[data-line]',$('#invoice-lines')).entries()){
        const product=productById($('.line-product',line).value),qty=num($('.line-qty',line).value),price=num($('.line-price',line).value);
        if(!product||qty<=0||!$('.line-price',line).value){line.scrollIntoView({block:'center'});return toast('ردیف '+fmt(index+1)+' را تکمیل یا حذف کنید.')}
        const unit=$('.line-unit',line).value||product.baseUnit,old=invoiceById(modalMode.id)?.items?.[Number(line.dataset.original)];
        const same=old&&old.productId===product.id&&(old.unit||product.baseUnit)===unit;
        const unitFactor=same?num(old.unitFactor)||num(old.baseQty)/num(old.qty)||1:productUnits(product).find(u=>u.name===unit)?.factor||1;
        const snapshot=same?old:{productId:product.id,name:product.name,category:product.category||'',subcategory:product.subcategory||'',costPrice:num(product.costPrice)*unitFactor,service:!!product.service};
        lines.push({...snapshot,qty,unit,unitFactor,baseQty:qty*unitFactor,price,lineTotal:qty*price});
      }
      if(!lines.length){toast('حداقل یک کالای معتبر با تعداد بیشتر از صفر اضافه کنید.');return;}
      const oldInvoice=modalMode.id?invoiceById(modalMode.id):null;const applyStock=!oldInvoice||oldInvoice.stockApplied===true;
      if(!modalMode.purchase&&applyStock&&!ws.allowNegativeStock){const totals={};lines.filter(x=>!x.service).forEach(x=>totals[x.productId]=(totals[x.productId]||0)+x.baseQty);for(const [pid,needed] of Object.entries(totals)){if(productById(pid)?.deletedOn)continue;const available=productStock(ws,pid,oldInvoice?.id||'');if(available+0.000001<needed){const product=productById(pid);toast(`موجودی «${product?.name||'کالا'}» کافی نیست. موجودی: ${fmt(available)} ${product?.baseUnit||'واحد'}؛ نیاز فاکتور: ${fmt(needed)} ${product?.baseUnit||'واحد'}.`);return;}}}
      const subtotal=sum(lines.map(x=>x.lineTotal)),discount=num(v.discount);if(discount>subtotal){toast('تخفیف نمی‌تواند از جمع اقلام بیشتر باشد.');return;}
      if(oldInvoice&&invoiceAllocated(oldInvoice.id)>0&&(oldInvoice.customerId!==v.customerId||invoiceAllocated(oldInvoice.id)>subtotal-discount))return toast('ابتدا دریافت‌ها یا پرداخت‌های مرتبط با این فاکتور را بررسی و اصلاح کنید.');
      const duplicate=ws.invoices.some(i=>i.number===v.number.trim()&&i.id!==modalMode.id);if(duplicate){toast('این شماره فاکتور قبلاً استفاده شده است.');return;}
      const obj={kind:modalMode.purchase?'purchase':'sale',id:modalMode.id||id(),number:v.number.trim(),customerId:v.customerId,date:v.date,time:v.time||currentTime(),items:lines,stockApplied:applyStock,subtotal,discount,total:subtotal-discount,notes:v.notes.trim(),createdAt:modalMode.id?(invoiceById(modalMode.id)?.createdAt||today()):new Date().toISOString()};
      if(!setDeadline(obj,v,oldInvoice))return;
      if(oldInvoice&&purchase(oldInvoice)&&!safeRemoval([oldInvoice],obj))return;
      if(modalMode.id)ws.invoices=ws.invoices.map(i=>i.id===obj.id?obj:i);else{ws.invoices.push(obj);ws.nextInvoiceNumber=Math.max(ws.nextInvoiceNumber||1,Number(String(obj.number).match(/(\d+)$/)?.[1]||0)+1);}
      closeModal();saveAndRender();toast('فاکتور ذخیره شد.');
    } else if(form.id==='payment-form'){
      const paymentDate=parseDateOrNotify(v.date);if(!paymentDate)return;v.date=paymentDate;
      if(!v.customerId){toast('طرف حساب را انتخاب کنید.');return;}const amount=num(v.amount);if(amount<=0){toast('مبلغ باید بیشتر از صفر باشد.');return;}
      recalcPaymentAllocationUI();
      const allocations=$$('[data-invoice-allocation]:checked',form).map(input=>({invoiceId:input.value,amount:num(input.dataset.allocated)})).filter(a=>a.amount>0);
      if(v.method!=='چک')v.dueDate='';
      const allocationOrder=paymentAllocationSequence.filter(invoiceId=>allocations.some(a=>a.invoiceId===invoiceId));const obj={id:modalMode.id||id(),customerId:v.customerId,date:v.date,time:v.time||currentTime(),amount,method:v.method,dueDate:v.dueDate,reference:v.method==='چک'?(v.reference||'').trim():activeWs().payments.find(p=>p.id===modalMode.id&&p.method!=='چک')?.reference||'',note:(v.note||'').trim(),allocations,allocationOrder};
      const prior=ws.payments.find(p=>p.id===obj.id);if(!addCheckInfo(obj,v,prior)||!attachSettlement(obj,prior))return;
      if(modalMode.id)ws.payments=ws.payments.map(p=>p.id===obj.id?obj:p);else ws.payments.push(obj);closeModal();saveAndRender();toast('دریافت وجه ثبت شد.');
    } else if(form.id==='stock-form'){
      const stockDate=parseDateOrNotify(v.date);if(!stockDate)return;const product=productById(v.productId);if(!product){toast('کالا را انتخاب کنید.');return;}const qty=num(v.qty);if(qty<=0){toast('تعداد باید بیشتر از صفر باشد.');return;}const unit=productUnits(product).find(u=>u.name===v.unit)||productUnits(product)[0],baseQty=qty*unit.factor;
      if(!Number.isFinite(baseQty)||baseQty<=0){$('.stock-error',form).textContent='تعداد را بررسی کنید.';return;}
      if(v.type==='out'&&!ws.allowNegativeStock&&productStock(ws,product.id)+1e-8<baseQty){refreshHints();$('.stock-error',form).focus();return;}


      ws.stockMovements.push({id:id(),productId:product.id,date:stockDate,time:v.time||currentTime(),type:v.type,qty,unit:unit.name,unitFactor:unit.factor,baseQty,note:v.note.trim(),createdAt:new Date().toISOString()});closeModal();saveAndRender();toast(v.type==='in'?'ورود کالا ثبت شد.':'خروج کالا ثبت شد.');
    } else if(form.id==='expense-form'){
      const expenseDate=parseDateOrNotify(v.date);if(!expenseDate)return;v.date=expenseDate;
      if(v.method!=='چک')v.dueDate='';
      const obj={id:modalMode.id||id(),title:v.title.trim(),date:v.date,time:v.time||currentTime(),amount:num(v.amount),category:v.category.trim(),method:v.method,dueDate:v.dueDate,note:v.note.trim()};if(!addCheckInfo(obj,v,ws.expenses.find(x=>x.id===obj.id)))return;if(modalMode.id)ws.expenses=ws.expenses.map(e=>e.id===obj.id?obj:e);else ws.expenses.push(obj);closeModal();saveAndRender();toast('هزینه ذخیره شد.');
    } else if(form.id==='adjustment-form'){
      const adjustmentDate=parseDateOrNotify(v.date);if(!adjustmentDate)return;v.date=adjustmentDate;
      if(!v.customerId){toast('طرف حساب را انتخاب کنید.');return;}const paid=modalMode.kind==='payout',editing=!!modalMode.id;if(!v.reason.trim())return toast('شرح را وارد کنید.');const obj={id:modalMode.id||id(),customerId:v.customerId,date:v.date,time:v.time||currentTime(),kind:paid?'payout':'adjustment',method:v.method||'',type:paid?'debit':v.type,amount:num(v.amount),reason:v.reason.trim(),note:v.note.trim()};const prior=ws.adjustments.find(p=>p.id===obj.id);if(!addCheckInfo(obj,v,prior)||!attachSettlement(obj,prior))return;if(modalMode.id)ws.adjustments=ws.adjustments.map(a=>a.id===obj.id?obj:a);else ws.adjustments.push(obj);closeModal();saveAndRender();toast(editing?'تغییرات ذخیره شد.':paid?'پرداخت ثبت شد.':'مانده اصلاح شد.');
    } else if(form.id==='workspace-form'){
      const nw=newWorkspace(v.name.trim());nw.currency=v.currency;data.workspaces.push(nw);data.activeWorkspaceId=nw.id;page='dashboard';closeModal();await dbSave();if(submitEpoch!==syncEpoch||!accessGranted||!data)return;render();toast('کسب‌وکار جدید ساخته شد.');
    } else if(form.id==='category-form'){
      const name=v.name.trim();if(!name){toast('نام دسته را وارد کنید.');return;}if(ws.categories.some(c=>c.name===name&&name!==modalMode.oldName)){toast('این دسته از قبل وجود دارد.');return;}const obj={name,subs:v.subs.split(/[،,]/).map(x=>x.trim()).filter(Boolean)};if(modalMode.oldName){ws.categories=ws.categories.filter(c=>c.name!==modalMode.oldName);ws.products.forEach(p=>{if(p.category===modalMode.oldName)p.category=name;});}ws.categories.push(obj);await dbSave();if(submitEpoch!==syncEpoch||!accessGranted||!data)return;openCategories();toast('دسته‌بندی ذخیره شد.');
    }
  }

  function handleClick(event){
    const actionEl=event.target.closest('[data-action]');
    const actionName=actionEl?.dataset.action||'';
    const gateActions=['gate-guest','gate-back','gate-login-google','gate-retry','gate-signout','gate-copy-uid'];
    const insideProtectedUi=!!(event.target.closest('#app')||event.target.closest('#modal-root'));
    if(insideProtectedUi&&!gateActions.includes(actionName)&&!sessionAllowedForCurrentTab()){event.preventDefault();event.stopImmediatePropagation();return;}
    if(event.target.matches('input[data-jalali-date]:not(:disabled)')){openJalaliCalendar(event.target.id);return;}

    if(actionEl){const action=actionName;if(action==='activate-workspace'){data.activeWorkspaceId=actionEl.dataset.id;page='dashboard';closeModal();saveAndRender();return;}if(action==='edit-category'||action==='delete-category'){handleAction(action,actionEl).catch(err=>{console.error(err);toast("عملیات کامل نشد. فضای ذخیره‌سازی را بررسی کنید.")});return;}handleAction(action,actionEl).catch(err=>{console.error(err);toast("عملیات کامل نشد. فضای ذخیره‌سازی را بررسی کنید.")});return;}
    // Clicks outside a dialog do not discard an in-progress form.
    // Calendar closes only through its explicit controls.
  }
  document.addEventListener('keydown',e=>{if(e.target.matches?.('.date-range-fields input[data-jalali-date]')&&['Enter',' '].includes(e.key)&&sessionAllowedForCurrentTab()){e.preventDefault();openJalaliCalendar(e.target.id)}})
  function applyDateRangeFromInputs(prefix){
    const startRaw=$(`#${prefix}-start`)?.value||'',endRaw=$(`#${prefix}-end`)?.value||'';
    let start='',end='';try{start=startRaw?jalaliToIso(startRaw):'';end=endRaw?jalaliToIso(endRaw):'';}catch(err){toast(err.message);return null;}
    if(start&&end&&start>end){toast('تاریخ شروع نباید بعد از تاریخ پایان باشد.');return null;}return {start,end};
  }
  function handleInput(event){
    const target=event.target;
    if(target.name==='withDeadline')$('.deadline-dates').hidden=!target.checked;
    if(target.name==='method'&&target.closest('#adjustment-form'))toggleCheckDueDate('#adjustment-form');

    if(target.id==='calendar-month'&&calendarState){calendarState={...calendarState,month:Number(target.value)};renderJalaliCalendar();return;}
    if(target.id==='calendar-year'&&calendarState){calendarState={...calendarState,year:Number(target.value)};renderJalaliCalendar();return;}
    if(target.id==='app-theme'){data.appearance={...(data.appearance||{}),theme:target.value};applyAppearanceSettings();return;}
    if(target.id==='allow-negative-stock'){activeWs().allowNegativeStock=target.checked;dbSave().catch(()=>toast('تنظیم ذخیره نشد.'));return}
    if(target.id==='app-contrast'){data.appearance={...(data.appearance||{}),contrast:Number(target.value)};applyAppearanceSettings();return;}
    if(target.id==='phrase-catalog-search'){const q=target.value.trim().toLowerCase();$$('[data-phrase-search]',$('#modal-root')).forEach(row=>row.hidden=!row.dataset.phraseSearch.includes(q));return;}
    if(target.id==='inventory-sort'){activeWs().inventorySort=target.value;saveAndRender();return;}
    if(target.id==='account-range'){accountRange=target.value;if(accountRange!=='custom'){accountStart='';accountEnd='';}render();return;}
    if(target.id==='counterparty-sort'){accountCounterpartySort=target.value;render();return;}
    if(target.matches('[data-counterparty-filter]')){const value=target.dataset.counterpartyFilter;if(target.checked&&!counterpartyFilters.includes(value))counterpartyFilters.push(value);if(!target.checked)counterpartyFilters=counterpartyFilters.filter(x=>x!==value);render();return;}
    if(target.matches('[data-transaction-kind]')){const value=target.dataset.transactionKind;if(target.checked&&!transactionKinds.includes(value))transactionKinds.push(value);if(!target.checked)transactionKinds=transactionKinds.filter(x=>x!==value);render();return;}
    if(target.id==='transaction-sort'){transactionSort=target.value;render();return;}
    if(target.id==='transaction-period'){transactionPeriod=target.value;if(transactionPeriod!=='custom'){transactionStart='';transactionEnd='';}render();return;}
    if(target.id==='invoice-sort'){invoiceSort=target.value;render();return;}
    if(target.id==='product-sort'){productSort=target.value;render();return;}
    if(target.id==='expense-sort'){expenseSort=target.value;render();return;}
    if(target.id==='inventory-period'){inventoryPeriod=target.value;if(inventoryPeriod!=='custom'){inventoryStart='';inventoryEnd='';}render();return;}
    if(target.matches('[data-search]')){const pos=target.selectionStart;currentSearch=target.value;const y=window.scrollY;render();const input=$('[data-search]');if(input){input.focus();try{input.setSelectionRange(pos,pos);}catch(_){}}window.scrollTo(0,y);return;}
    if(target.matches('.line-qty,.line-price,.invoice-discount'))recalcInvoiceModal();
    if(target.closest('#product-form')&&target.matches('[data-unit-factor],[data-unit-parent],[data-unit-name],input[name=name],input[name=baseUnit],input[name=priceLarge],input[name=costPriceLarge],select[name=priceEntryUnit],select[name=salePriceMode]')){if(target.matches('[data-unit-name],input[name=baseUnit]'))updateUnitParentOptions();updateProductPricePreview();}
    if(target.closest('#payment-form')&&target.name==='amount')recalcPaymentAllocationUI();
    if(target.closest('#payment-form')&&target.matches('[data-invoice-allocation]')&&event.type==='change'){if(target.checked){if(!num(target.form.elements.amount?.value))target.checked=false;else if(!paymentAllocationSequence.includes(target.value))paymentAllocationSequence.push(target.value);}else paymentAllocationSequence=paymentAllocationSequence.filter(x=>x!==target.value);recalcPaymentAllocationUI();}
    if(target.name==='category'&&target.closest('#product-form')){const box=$('#new-category-field'),input=$('#new-category-name');if(box){box.hidden=target.value!=='__new__';if(!box.hidden)input?.focus();}}
    if(target.name==='method'&&target.closest('#payment-form'))toggleCheckDueDate('#payment-form');
    if(target.name==='method'&&target.closest('#expense-form'))toggleCheckDueDate('#expense-form');
    if(target.name==='date'&&(target.closest('#payment-form')||target.closest('#expense-form')))toggleCheckDueDate(target.closest('form').id==='payment-form'?'#payment-form':'#expense-form');
    if(target.matches('.line-product')){const product=productById(target.value);const line=target.closest('[data-line]');if(line){const unit=$('.line-unit',line);unit.innerHTML=product?productUnits(product).map(u=>`<option value="${escapeHtml(u.name)}">${escapeHtml(u.name)}${u.factor>1?` (هر ${escapeHtml(u.name)} ${fmt(u.factor)} ${escapeHtml(product.baseUnit||'')})`:''}</option>`).join(''):'';$('.line-price',line).value=product?invoicePrice(product):'';}recalcInvoiceModal();}
    if(target.matches('.line-unit')){const line=target.closest('[data-line]'),product=productById($('.line-product',line).value),unit=productUnits(product).find(u=>u.name===target.value);if(product&&unit)$('.line-price',line).value=invoicePrice(product,unit.factor);recalcInvoiceModal();}
    if(target.matches('select[name="productId"]')&&target.closest('#stock-form'))updateStockUnitOptions();


    if(target.name==='customerId'&&target.closest('#payment-form')){paymentAllocationSequence=[];const area=$('#payment-invoice-area');if(area){area.innerHTML=paymentInvoiceSelectionHtml(target.value,modalMode?.id?activeWs().payments.find(p=>p.id===modalMode.id):null);recalcPaymentAllocationUI();}}
  }
  function wsAvailableInvoices(customerId){return activeWs().invoices.filter(i=>!purchase(i)&&i.customerId===customerId&&invoiceRemaining(i)>0);}

  document.addEventListener('click',event=>{
    if(!phraseEditMode||phrasePaused||event.target.closest('.phrase-edit-toolbar')||event.target.closest('#modal-root'))return;
    const element=event.target.closest("#main")&&event.target.closest(phraseSelector);if(!element)return;
    event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
    const text=(element.textContent||'').trim();if(!text)return;
    phraseEditorForm(element);
  },true);
  document.addEventListener('click',handleClick);
  document.addEventListener('submit',event=>{const f=event.target;if(f.matches('form')&&['due-form','customer-form','product-form','invoice-form','payment-form','expense-form','adjustment-form','workspace-form','category-form','stock-form'].includes(f.id)){event.preventDefault();if(!sessionAllowedForCurrentTab()){toast('نشست این حساب پایان یافته است؛ عملیات ذخیره نشد.');return;}submitForm(f).catch(err=>{console.error(err);toast('ذخیره اطلاعات با خطا روبه‌رو شد.');});}});
  document.addEventListener('input',event=>{if((event.target.closest('#app')||event.target.closest('#modal-root'))&&!sessionAllowedForCurrentTab())return;handleInput(event);});
  document.addEventListener('change',event=>{if((event.target.closest('#app')||event.target.closest('#modal-root'))&&!sessionAllowedForCurrentTab())return;handleInput(event);});
  document.addEventListener('change',e=>{if(e.target.matches('.line-unit,.line-product'))refreshHints()});
  $('#back-page').addEventListener('click',()=>{if(sessionAllowedForCurrentTab())goBack();});
  window.addEventListener('online',()=>{
    reconnectAndRevalidate();
    const gate=$('#access-gate'),msg=$('.access-gate-message',gate||document);
    if(gate&&!gate.hidden&&msg){msg.textContent='اتصال شبکه تغییر کرده است. اگر VPN را روشن کرده‌اید، اکنون روی «تلاش دوباره با Google» بزنید؛ نیازی به Refresh نیست.';}
  });
  window.addEventListener('focus',()=>{if(navigator.onLine&&accessUid)reconnectAndRevalidate();});
  window.addEventListener('pageshow',()=>{if(navigator.onLine&&accessUid)reconnectAndRevalidate();});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&navigator.onLine&&accessUid)reconnectAndRevalidate();});
  window.addEventListener('dh-cloud-auth',event=>{
    if(!authReady)return;
    const next=event.detail?.user||null;
    if(!next){if(accessGranted||accessUid){const oldUid=accessUid;cloudUser=null;lockApplication('signed-out',{clearCache:true,clearIdentity:true,uid:oldUid}).catch(console.error);}return;}
    if(!accessUid&&!accessGranted&&!manualLoginInProgress){cloudUser=next;authorizeCurrentUser(next,{startup:true}).catch(console.error);return;}
    if(accessUid&&next.uid!==accessUid&&!manualLoginInProgress){
      const oldUid=accessUid;clearAuthorizedUid(oldUid);cloudUser=next;
      lockApplication('login',{clearIdentity:true,uid:oldUid}).then(()=>{
        if(navigator.onLine)reconnectAndRevalidate();
        else showAccessGate('login');
      }).catch(console.error);
    }
  });
  $$('.nav-item[data-page]').forEach(b=>b.addEventListener('click',()=>{if(!sessionAllowedForCurrentTab())return;const target=b.dataset.page;if(target==='dashboard'){homeTab='counterparties';setPage('dashboard');return;}setPage(target);}));
  $('#quick-add').addEventListener('click',()=>{if(!sessionAllowedForCurrentTab())return;modal('ثبت سریع',`<div class="quick-grid"><button class="quick-tile" data-action="add-invoice"><span class="quick-icon">＋</span><b>فاکتور فروش</b></button><button class="quick-tile" data-action="add-payment"><span class="quick-icon">↙</span><b>دریافت وجه</b></button><button class="quick-tile" data-action="add-customer"><span class="quick-icon">♙</span><b>طرف حساب جدید</b></button><button class="quick-tile" data-action="add-expense"><span class="quick-icon">−</span><b>ثبت هزینه</b></button><button class="btn danger small-btn" data-action="add-purchase">ثبت فاکتور خرید کالا</button></div>`);});
  $('#restore-file').addEventListener('change',e=>{const f=e.target.files?.[0];if(f&&canRestore())restoreBackup(f);e.target.value='';});

  initializeCrossTabLogout();
  async function init(){
    try{showAccessGate('checking');await initializeCloudSync();}
    catch(err){console.error(err);showAccessGate('network',{message:'راه‌اندازی برنامه با خطا روبه‌رو شد. مرورگر را به‌روز کنید و دوباره تلاش کنید.'});}
  }
  init();
})();
