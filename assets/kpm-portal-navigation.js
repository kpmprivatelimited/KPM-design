/* Keep only the active authorized section in the address bar. Never store
   form values, passwords, identities or session data. Existing access policy
   and each portal's tab/render handlers remain authoritative. */
(()=>{
 const nav=[...document.querySelectorAll('button[data-tab]')];
 if(!nav.length)return;
 const auth=()=>window.KPMAuth?.getUser();
 const valid=key=>typeof key==='string'&&/^[a-z][a-z0-9-]*$/.test(key);
 const target=key=>valid(key)&&nav.find(b=>b.dataset.tab===key&&document.getElementById('tab-'+key));
 const allowed=b=>b&&!b.hidden&&!b.hasAttribute('data-denied')&&b.style.display!=='none'&&!document.getElementById('tab-'+b.dataset.tab)?.hasAttribute('data-denied');
 const active=()=>nav.find(b=>b.classList.contains('active'));
 const route=()=>location.hash.replace(/^#(?:tab-)?/,'');
 const defaultTab=document.querySelector('#tab-overview')?'overview':'dashboard';
 const fallback=()=>[target(defaultTab),...nav].find(allowed);
 let restoring=false,hadUser=!!auth();
 function write(key,replace=false){
  const hash=key?'#'+key:'';
  if(location.hash===hash)return;
  history[replace?'replaceState':'pushState'](null,'',location.pathname+location.search+hash);
 }
 function selected(){const b=active();return allowed(b)?b.dataset.tab:''}
 function restore(){
  if(!auth()||restoring)return;
  restoring=true;
  try{
   const desired=route(), button=target(desired);
   // The existing Login Monitor has its own asynchronous authorization check.
   // Never click a hidden monitor; let its current authorization handler
   // reveal or reject an already-selected deep link before normalization.
   if(button?.id==='login-monitor-nav'&&active()===button&&button.style.display==='none'&&!button.hasAttribute('data-denied'))return;
   const next=desired?allowed(button)?button:fallback():fallback();
   if(next&&active()!==next)next.click();
   if(!next&&typeof showTab==='function')showTab('restricted');
   const current=selected();
   // Preserve an empty default URL on the first entry. Normalize invalid or
   // denied paths to the actual allowed fallback, never retain denied hashes.
   if(desired||current!==defaultTab)write(current,true);
  }finally{restoring=false}
 }
 document.addEventListener('click',e=>{
  if(!auth()||restoring||!e.target.closest('[data-tab],[data-go]'))return;
  const key=selected();if(key)write(key);
 });
 // pushState does not emit hashchange; browser back/forward and manual
 // fragment edits do. Click existing navigation to run all loading hooks.
 window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);
 window.addEventListener('kpm-signed-in',()=>{hadUser=true;restore()});
 window.addEventListener('kpm-signed-out',()=>{
  if(!hadUser)return;
  hadUser=false;write('',true);
  if(typeof showTab==='function')showTab(defaultTab);
 });
 if(auth())restore();
})();
