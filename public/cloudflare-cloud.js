(() => {
  'use strict';
  const API='/api', LOGOUT='dh.explicit-logout', PENDING='dh.pending-trial-uid';
  let user=null, entitlement=null, initialized=null, pollTimer=null;
  const request=async(path,options={})=>{
    const response=await fetch(API+path,{credentials:'same-origin',headers:{'content-type':'application/json',...(options.headers||{})},...options});
    const payload=await response.json().catch(()=>({}));
    if(!response.ok){const error=new Error(payload.message||'ارتباط با سرویس ابری انجام نشد.');error.code=payload.code||'cloud/error';throw error;}
    return payload;
  };
  const userFrom=payload=>payload?{uid:payload.uid,email:payload.email||'',displayName:payload.displayName||'',isAnonymous:!!payload.isAnonymous}:null;
  async function initialize(){
    if(!initialized)initialized=(async()=>{
      if(localStorage.getItem(LOGOUT)==='1'){user=null;return {configured:true,user:null};}
      const state=await request('/session',{method:'POST',body:'{}'});user=userFrom(state.user);entitlement=state.entitlement||null;
      if(state.pendingTrialUid)try{localStorage.setItem(PENDING,state.pendingTrialUid);}catch(_){}
      return {configured:true,user,entitlement};
    })().catch(error=>{initialized=null;throw error;});
    return initialized;
  }
  async function signIn(){
    await initialize();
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
  async function signOut(){await request('/auth/logout',{method:'POST',body:'{}'});user=null;entitlement=null;initialized=null;localStorage.setItem(LOGOUT,'1');}
  async function checkAccess(){await initialize();if(!user)return false;const result=await request('/entitlement');entitlement=result;return !!result.enabled;}
  function watchAccess(onChange,onError){let stopped=false;const tick=async()=>{if(stopped)return;try{const allowed=await checkAccess();onChange(allowed);}catch(error){onError?.(error);}if(!stopped)pollTimer=setTimeout(tick,20000);};tick();return()=>{stopped=true;clearTimeout(pollTimer);};}
  async function requestManagerAccess(){await initialize();return request('/access-request',{method:'POST',body:'{}'});}
  async function listAccessRequests(){await initialize();return request('/admin/requests');}
  async function setAccessApproval(uid,enabled){await initialize();return request('/admin/requests/'+encodeURIComponent(uid),{method:'POST',body:JSON.stringify({enabled})});}
  async function loadSnapshot(){await initialize();return request('/snapshot');}
  async function saveSnapshot(data,updatedAt){await initialize();return request('/snapshot',{method:'PUT',body:JSON.stringify({data,updatedAt})});}
  function currentUser(){return user;}
  function getEntitlement(){return entitlement||{};}
  function isConfigured(){return !!window.DH_CLOUDFLARE_CONFIG?.googleClientId;}
  function hasCachedTrialAccess(){return false;}
  function getPendingTrialUid(){try{return localStorage.getItem(PENDING)||'';}catch(_){return '';}}
  function clearPendingTrialUid(){try{localStorage.removeItem(PENDING);}catch(_){}}
  window.DHCloud={isConfigured,initialize,signIn,signOut,currentUser,checkAccess,watchAccess,requestManagerAccess,listAccessRequests,setAccessApproval,loadSnapshot,saveSnapshot,getEntitlement,hasCachedTrialAccess,getPendingTrialUid,clearPendingTrialUid};
})();

