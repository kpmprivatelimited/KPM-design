/* Super Admin V3 dashboard only. Existing authenticated, owner-gated GETs.
   No new backend, impersonation, raw session details, or customer-record reads. */
(()=>{
'use strict';
const $=id=>document.getElementById(id),panel=$('tab-dashboard');
if(!panel)return;
const user=()=>window.KPMAuth?.getUser?.();
const owner=()=>user()?.role==='admin'&&user()?.superAdmin===true;
const enabled=()=>owner()&&document.body.classList.contains('kpm-v3-staff')&&document.body.dataset.kpmVisualRole==='superadmin';
const visible=()=>enabled()&&panel.classList.contains('active')&&!document.hidden;
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const icon=id=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS(svg.namespaceURI,'use');svg.classList.add('ka-icon');svg.setAttribute('aria-hidden','true');use.setAttribute('href','../assets/admin-icons.svg?v=49#'+id);svg.append(use);return svg;};
const date=value=>{
 const ts=typeof value==='number'?new Date(value<1e12?value*1000:value):new Date(String(value||'').replace(' ','T')+(/(?:Z|[+-]\d\d:\d\d)$/.test(String(value||''))?'':'Z'));
 return Number.isFinite(ts.getTime())?new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}).format(ts)+' IST':'Time unavailable';
};
const text=(id,value)=>{$(id).textContent=String(value)};
const unavailable=(host,message)=>host.replaceChildren(node('p',message,'kaxo-empty'));
let identity=null,revision=0,timer,controller,busy=false,cache={online:null,admins:null,audit:null},updated={online:0,admins:0,audit:0};
const key=()=>user()?.id+'|'+user()?.username;
function stop(){revision++;clearTimeout(timer);controller?.abort();controller=null;busy=false;}
function reset(){
 stop();identity=null;cache={online:null,admins:null,audit:null};updated={online:0,admins:0,audit:0};
 text('kaxo-online','—');text('kaxo-administrators','—');
 text('kaxo-online-caption','Across all roles');text('kaxo-admins-caption','Including Super Admin');
 $('kaxo-online').removeAttribute('title');$('kaxo-administrators').removeAttribute('title');
 unavailable($('kaxo-activity-list'),'Waiting for activity data.');
 unavailable($('kaxo-team-list'),'Waiting for administrator data.');
}
function render(){
 if(!visible())return;
 text('kaxo-online',cache.online??'—');text('kaxo-online-caption',cache.online==null?'Online count unavailable':'Across all roles');
 text('kaxo-administrators',cache.admins?.length??'—');text('kaxo-admins-caption',cache.admins==null?'Administrator count unavailable':'Including Super Admin');
 if(updated.online)$('kaxo-online').title='Checked '+date(updated.online);else $('kaxo-online').removeAttribute('title');
 if(updated.admins)$('kaxo-administrators').title='Checked '+date(updated.admins);else $('kaxo-administrators').removeAttribute('title');
 const team=$('kaxo-team-list');team.replaceChildren();
 if(cache.admins===null)unavailable(team,'Administrator list unavailable. Open Users & roles to retry.');
 else{
  const rows=cache.admins.filter(x=>!x.superAdmin&&!x.self).slice(0,3);
  if(!rows.length)unavailable(team,'No other administrator accounts returned.');
  for(const row of rows){
   const b=node('button',null,'kaxo-team-row'),avatar=node('span',(row.name||row.username||'?').trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase(),'kaxo-avatar'),copy=node('span',null,'kaxo-row-text');
   copy.append(node('b',row.name||row.username||'Unnamed administrator'),node('small',row.access?'Custom access':'Standard access'));
   b.type='button';b.append(avatar,copy,icon('ChevronRight'));b.onclick=()=>{if(visible())window.dispatchEvent(new CustomEvent('kaxo-open-admin-access',{detail:{id:row.id}}));};
   team.append(b);
  }
 }
 const activity=$('kaxo-activity-list');activity.replaceChildren();
 if(cache.audit===null)unavailable(activity,'Recent activity unavailable. Open Audit log to retry.');
 else if(!cache.audit.length)unavailable(activity,'No activity recorded.');
 else{
  const byId=new Map((cache.admins||[]).map(r=>[r.id,r.name||r.username||null]));
  for(const event of cache.audit){
   const row=node('div',null,'kaxo-activity-row'),avatar=node('span',null,'kaxo-avatar'),copy=node('span',null,'kaxo-row-text'),actor=byId.get(event.actor_user_id);
   avatar.textContent=actor?actor.trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join('').toUpperCase():'—';
   copy.append(node('b',String(event.action||'Action not recorded')),node('small',[actor||'Actor not available',event.entity_type||'Entity not recorded'].join(' · ')));
   row.append(avatar,copy,node('time',date(event.created_at),'kaxo-event-time'));activity.append(row);
  }
 }
}
const source={
 online:{path:'/api/auth/account/login-monitor?section=live&role=admin&page=0',ttl:60000,parse(d){if(d.owner!==true||!d.permissions?.includes('live')||!Number.isSafeInteger(d.counts?.online)||d.counts.online<0)throw Error('Online count unavailable');return d.counts.online;}},
 admins:{path:'/api/auth/account/admins',ttl:300000,parse(d){if(!Array.isArray(d.data)||d.data.some(r=>typeof r.id!=='string'))throw Error('Administrator list unavailable');return d.data.map(({id,name,username,superAdmin,self,access})=>({id,name,username,superAdmin:superAdmin===true,self:self===true,access:!!access}));}},
 audit:{path:'/api/commerce/portal/audit?limit=3&offset=0',ttl:300000,parse(d){if(!Array.isArray(d.data))throw Error('Audit unavailable');return d.data.slice(0,3).map(({action,actor_user_id,entity_type,created_at})=>({action,actor_user_id,entity_type,created_at}));}}
};
async function refresh(){
 if(!visible()){stop();return}
 const current=key();if(identity!==current){reset();identity=current;}
 if(busy)return;
 clearTimeout(timer);
 busy=true;const rev=++revision,request=controller=new AbortController();const timeout=setTimeout(()=>request.abort(),18000),now=Date.now();
 const stillCurrent=()=>rev===revision&&identity===current&&visible()&&key()===current;
 try{
  await Promise.all(Object.entries(source).filter(([name,info])=>!updated[name]||now-updated[name]>=info.ttl).map(async([name,info])=>{
   try{
    const response=await window.KPMAuth.request(info.path,{method:'GET',cache:'no-store',signal:request.signal});
    if(!response.ok)throw Error('Data unavailable');
    const result=info.parse(await response.json());
    if(stillCurrent()){cache[name]=result;updated[name]=Date.now();render();}
   }catch{if(stillCurrent()){cache[name]=null;updated[name]=0;render();}}
  }));
  if(stillCurrent())render();
 }finally{clearTimeout(timeout);if(rev===revision){busy=false;controller=null;if(visible())timer=setTimeout(refresh,60000);}}
}
let last=visible();
// Tab/visibility transitions abort only outstanding requests. Successful
// 5-minute roster/activity and 60-second online caches remain valid within
// this verified owner session; role, identity, theme and logout boundaries
// still clear all cached owner records immediately.
function sync(){
 const next=visible();
 if(identity!==null&&(!enabled()||identity!==key()))reset();
 if(next!==last){last=next;if(next)refresh();else stop();}
 else if(next&&identity===null)refresh();
}
function invalidate(names){if(!enabled())return;for(const name of names)updated[name]=0;if(visible()){stop();refresh();}}
window.addEventListener('kpm-admin-roster-changed',()=>invalidate(['admins','audit','online']));
$('monitor-refresh')?.addEventListener('click',()=>invalidate(['admins','audit','online']));
new MutationObserver(sync).observe(panel,{attributes:true,attributeFilter:['class']});
new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class','data-kpm-visual-role']});
window.addEventListener('kpm-signed-in',()=>{reset();last=visible();if(last)refresh();});
window.addEventListener('kpm-signed-out',()=>{last=false;reset();});
document.addEventListener('visibilitychange',sync);window.addEventListener('pagehide',stop);window.addEventListener('pageshow',e=>{if(e.persisted&&visible())refresh();});
$('kaxo-more').onclick=()=>{const b=$('kaxo-more'),show=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(show));b.textContent=show?'Hide additional order & catalogue details':'More order & catalogue details';};
if(last)refresh();
})();
