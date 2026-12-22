(() => {
  'use strict';
  const pages=location.origin==='https://saeedzareian73-ship-it.github.io';
  const API=pages?'https://daftar-hesab.daftarhesab.workers.dev/api':'/api', LOGOUT='dh.explicit-logout', PENDING='dh.pending-trial-uid';
  let user=null, entitlement=null, initialized=null, pollTimer=null;
  const request=async(path,options={})=>{
    const session=pages && sessionStorage.getItem('dh.pagesSession');
    const response=await fetch(API+path,{credentials:'same-origin',headers:{...(session?{Authorization:'Bearer '+session}:{}),'content-type':'application/json',...(options.headers||{})},...options});
    const payload=await response.json().catch(()=>{throw new Error('پاسخ سرویس ابری معتبر نیست.');});
    if(!response.ok){const error=new Error(payload.message||'ارتباط با سرویس ابری انجام نشد.');error.code=payload.code||'cloud/error';throw error;}
    if(pages && response.headers.has('X-DH-Session'))sessionStorage.setItem('dh.pagesSession',response.headers.get('X-DH-Session'));
    return payload;
  };
  const userFrom=payload=>payload?{uid:payload.uid,email:payload.email||'',displayName:payload.displayName||'',isAnonymous:!!payload.isAnonymous}:null;
  async function initialize(){
    if(!initialized)initialized=(async()=>{
      if(localStorage.getItem(LOGOUT)==='1'){user=null;return {configured:true,user:null};}
      if(pages && !sessionStorage.getItem('dh.pagesSession')){
        const key='dh.pagesTrial';
        let local=JSON.parse(localStorage.getItem(key)||'null');
        if(!local){local={uid:'guest:'+crypto.randomUUID(),start:Date.now()};localStorage.setItem(key,JSON.stringify(local));}
        user=userFrom({uid:local.uid,isAnonymous:true});
        entitlement={trialStartedAt:local.start,trialEndsAt:local.start+20*86400000,invoiceLimit:10,workspaceLimit:5,productLimit:10,approved:false};
        entitlement.enabled=entitlement.trialActive=Date.now()<entitlement.trialEndsAt;
        return {configured:true,user,entitlement};
      }
      const state=await request('/session',{method:'POST',body:'{}'});user=userFrom(state.user);entitlement=state.entitlement||null;
      if(state.pendingTrialUid)try{localStorage.setItem(PENDING,state.pendingTrialUid);}catch(_){}
      return {configured:true,user,entitlement};
    })().catch(error=>{initialized=null;throw error;});
    return initialized;
  }
  async function signIn(){
    await initialize();
    if(pages){
      const popup=window.open(API+'/pages-login','_blank','popup,width=480,height=600');
      if(!popup)throw new Error('اجازه باز شدن پنجره ورود را بدهید.');
      const credential=await new Promise((resolve,reject)=>{
        function done(){clearInterval(timer);window.removeEventListener('message',receive);}
        function receive(e){
          if(e.origin!==new URL(API).origin||e.source!==popup||e.data?.kind!=='dh-google'||typeof e.data.credential!=='string')return;
          done();resolve(e.data.credential);
        }
        window.addEventListener('message',receive);
        const timer=setInterval(()=>{if(popup.closed){done();reject(new Error('پنجره ورود بسته شد.'));}},1000);
      });
      const logged=await request('/auth/google',{method:'POST',body:JSON.stringify({credential,trialStartedAt:localTrialStart()})});
      if(!sessionStorage.getItem('dh.pagesSession'))throw new Error('نشست گوگل ایجاد نشد.');
      if(user?.isAnonymous&&user.uid.startsWith('guest:'))sessionStorage.setItem(PENDING+':'+logged.user.uid,user.uid);
      user=userFrom(logged.user);entitlement=logged.entitlement;localStorage.removeItem(LOGOUT);
      initialized=Promise.resolve({configured:true,user,entitlement});
      window.dispatchEvent(new CustomEvent('dh-cloud-auth',{detail:{user}}));return;
    }
    const clientId=window.DH_CLOUDFLARE_CONFIG?.googleClientId;
    if(!clientId)throw new Error('شناسهٔ ورود گوگل تنظیم نشده است.');
    await new Promise((resolve,reject)=>{
      const begin=()=>{
        try{
          const google=window.google?.accounts?.id;if(!google)throw new Error('سرویس ورود گوگل بارگذاری نشد.');
          google.initialize({client_id:clientId,callback:async result=>{
            try{if(user?.isAnonymous)localStorage.setItem(PENDING,user.uid);const logged=await request('/auth/google',{method:'POST',body:JSON.stringify({credential:result.credential})});user=userFrom(logged.user);entitlement=logged.entitlement;localStorage.removeItem(LOGOUT);window.dispatchEvent(new CustomEvent('dh-cloud-auth',{detail:{user}}));resolve();}
            catch(error){localStorage.removeItem(PENDING);reject(error);}
          }});
          google.prompt(notification=>{if(notification.isNotDisplayed()||notification.isSkippedMoment())reject(new Error('ورود گوگل باز نشد. دکمه را دوباره بزنید یا تنظیم دامنهٔ OAuth را بررسی کنید.'));});
        }catch(error){reject(error);}
      };
      if(window.google?.accounts?.id){begin();return;}
      const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=begin;script.onerror=()=>reject(new Error('ارتباط با ورود گوگل برقرار نشد.'));document.head.append(script);
    });
  }
  const trial=()=>JSON.parse(localStorage.getItem('dh.pagesTrial')||'null')
  const localTrialStart=()=>pages?trial()?.start:undefined
  function clearSession(){
    if(pages){sessionStorage.removeItem('dh.pagesSession');clearPendingTrialUid()}
    user=null;entitlement=null;initialized=null;localStorage.setItem(LOGOUT,'1')
  }
  async function signOut(){
    if(!pages||sessionStorage.getItem('dh.pagesSession')){
      try{await request('/auth/logout',{method:'POST',body:'{}',signal:AbortSignal.timeout(6000)})}
      catch(e){if(!pages)throw e}
    }
    clearSession()
  }
  async function newGuest(start){
    localStorage.setItem('dh.pagesTrial',JSON.stringify({uid:'guest:'+crypto.randomUUID(),start,restricted:true}))
    sessionStorage.removeItem('dh.pagesSession');localStorage.removeItem(LOGOUT)
    user=null;initialized=null
    return initialize()
  }
  async function checkAccess(){await initialize();if(!user)return false;if(pages&&user.isAnonymous)return entitlement.enabled=entitlement.trialActive=Date.now()<entitlement.trialEndsAt;const before=user,result=await request('/entitlement');if(user!==before)return false;entitlement=result;return !!result.enabled;}
  function watchAccess(onChange,onError){let stopped=false;const tick=async()=>{if(stopped)return;try{const allowed=await checkAccess();if(!stopped)onChange(allowed);}catch(error){onError?.(error);}if(!stopped)pollTimer=setTimeout(tick,20000);};tick();return()=>{stopped=true;clearTimeout(pollTimer);};}
  async function requestManagerAccess(){await initialize();return request('/access-request',{method:'POST',body:'{}'});}
  async function listAccessRequests(){await initialize();return request('/admin/requests');}
  async function setAccessApproval(uid,enabled){await initialize();return request('/admin/requests/'+encodeURIComponent(uid),{method:'POST',body:JSON.stringify({enabled})});}
  async function loadSnapshot(){await initialize();return request('/snapshot');}
  async function saveSnapshot(data,updatedAt){await initialize();return request('/snapshot',{method:'PUT',body:JSON.stringify({data,updatedAt})});}
  function currentUser(){return user;}
  function getEntitlement(){return entitlement||{};}
  function isConfigured(){return !!window.DH_CLOUDFLARE_CONFIG?.googleClientId;}
  function hasCachedTrialAccess(){return false;}
  function getPendingTrialUid(){try{return pages?sessionStorage.getItem(PENDING+':'+user?.uid)||'':localStorage.getItem(PENDING)||'';}catch(_){return '';}}
  function clearPendingTrialUid(){try{if(pages)sessionStorage.removeItem(PENDING+':'+user?.uid);else localStorage.removeItem(PENDING);}catch(_){}}
  window.DHCloud={clearSession,localTrialStart,newGuest:pages?newGuest:null,restrictedGuest:()=>pages&&user?.isAnonymous&&(user.uid!==trial()?.uid||trial()?.restricted===true||user.uid.startsWith("guest:restart:")),assistant:payload=>request("/assistant",{method:"POST",body:JSON.stringify(payload),signal:AbortSignal.timeout(25000)}),localGuest:()=>pages&&user?.isAnonymous,isConfigured,initialize,signIn,signOut,currentUser,checkAccess,watchAccess,requestManagerAccess,listAccessRequests,setAccessApproval,loadSnapshot,saveSnapshot,getEntitlement,hasCachedTrialAccess,getPendingTrialUid,clearPendingTrialUid};
})();
