(()=>{
'use strict';
const $=id=>document.getElementById(id),nav=$('login-monitor-nav'),panel=$('tab-login-monitor');
if(!nav||!panel)return;
const shortcut=$('login-monitor-shortcut'),openButton=$('lm-open'),shortcutState=$('lm-shortcut-state');
const BASE='/api/auth/account/login-monitor',labels={live:'Live sessions',history:'Login and logout history',activity:'Audit activity',alerts:'Security events',ip:'View IP addresses',location:'View approximate locations',device:'View reported device model',hostname:'View user-entered hostname',export:'Export displayed records',revoke:'Terminate sessions',block:'Manage blocked login IPs',suspend:'Suspend accounts'};
const sections=['live','history','activity','alerts'];
let rights=[],owner=false,page=0,rows=[],cols=[],timer=0,epoch=0,accessTimer=0,activeUser=null;
const user=()=>window.KPMAuth?.getUser();
const visible=()=>!!user()&&!document.hidden&&panel.classList.contains('active');
const allowed=k=>rights.includes(k),fmt=v=>v===null||v===undefined||v===''?'—':String(v),date=v=>v?new Date(typeof v==='number'?v*1000:String(v).replace(' ','T')+'Z').toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}):'—';
const state=t=>{$('lm-state').textContent=t};
async function api(path='',method='GET',body){
 const r=await window.KPMAuth.request(path.startsWith('/api/')?path:BASE+path,{method,cache:'no-store',signal:AbortSignal.timeout(15000),...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 if(!r.ok){const e=Error(r.status===403?'Access denied or revoked.':r.status===401?'Sign in again or check your confirmation password.':'Request failed ('+r.status+').');e.status=r.status;throw e;}
 return r.json();
}
function wipe(){rows=[];cols=[];$('lm-body').replaceChildren();$('lm-head').replaceChildren();$('lm-counts').style.display='none';}
function setShortcut(show,ready,message=''){
 shortcut.hidden=!show;openButton.disabled=!ready;shortcutState.textContent=message;
}
function hide(){epoch++;rights=[];owner=false;nav.style.display='none';setShortcut(false,false);wipe();clearTimeout(timer);if(panel.classList.contains('active'))document.querySelector('[data-tab="dashboard"]').click();}
async function access(){
 if(user()?.role!=='admin'){hide();return;}
 const who=user().id,root=user().superAdmin===true;
 if(root&&!rights.length)setShortcut(true,false,'Checking access…');
 try{
  const d=await api('/access');if(user()?.id!==who)return;
  rights=d.permissions||[];owner=d.owner===true;
  const available=sections.filter(allowed);
  if(!available.length){hide();if(root)setShortcut(true,false,'Login Monitor access could not be confirmed. Sign out and sign in again.');return;}
  nav.style.display='';setShortcut(true,true,'View account sessions, login history and permitted IP/location details.');$('lm-export').style.display=allowed('export')?'':'none';$('lm-blocks').style.display=allowed('block')?'':'none';
  const select=$('lm-section'),prev=select.value;select.replaceChildren(...available.map(k=>new Option(labels[k],k)));if(available.includes(prev))select.value=prev;
 }catch(e){if(user()?.id!==who)return;if(e.status===401||e.status===403)hide();else if(!rights.length)state('Access unavailable');if(root&&!rights.length)setShortcut(true,false,'Access could not be verified. Sign out and back in, or wait for automatic retry.');}
}
function browser(ua){
 if(!ua)return 'Not reported';
 const candidates=[['Edge',/(?:EdgA|EdgiOS|Edg|Edge)\/([\d.]+)/],['Opera',/(?:OPR|OPT|Opera)\/([\d.]+)/],['Samsung Internet',/SamsungBrowser\/([\d.]+)/],['Firefox',/(?:FxiOS|Firefox)\/([\d.]+)/],['Chrome',/(?:CriOS|Chrome)\/([\d.]+)/],['Safari',/Version\/([\d.]+).*Safari/]];
 for(const [name,pattern] of candidates){const m=ua.match(pattern);if(m)return name+' '+m[1];}
 return 'Other / not reported';
}
function deviceModel(r){
 if(r.device_model)return r.device_model;
 const ua=r.agent||'';
 // Legacy Android UAs may contain a model; reduced UAs often use "K".
 const android=ua.match(/Android [^;)]+;\s*([^;)]+?)(?:\s+Build\/[^;)]+)?[;)]/i);
 if(android&&android[1].trim()&&!/^(?:K|wv|[a-z]{2}(?:[-_][a-z]{2})?)$/i.test(android[1].trim()))return android[1].trim();
 if(/iPhone/i.test(ua))return 'iPhone (model not reported)';
 if(/iPad/i.test(ua))return 'iPad (model not reported)';
 if(/Android/i.test(ua))return 'Android (model not reported)';
 if(/Windows/i.test(ua))return 'Windows PC (model not reported)';
 if(/Mac OS/i.test(ua))return 'Mac (model not reported)';
 if(/Linux/i.test(ua))return 'Linux (model not reported)';
 return 'Not reported';
}
const loc=r=>[r.city,r.region,r.country].filter(Boolean).join(', ');
const isIPv4=ip=>typeof ip==='string'&&/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip)&&ip.split('.').every(part=>Number(part)<=255);
const ipv4=r=>isIPv4(r.ip)?r.ip:typeof r.ip==='string'&&r.ip.includes(':')?'Not available (IPv6 connection)':null;
const ipv6=r=>typeof r.ip==='string'&&r.ip.includes(':')?r.ip:null;
function columns(view){
 const who=[['Account',r=>r.name||r.username||r.user_id],['Role',r=>r.role==='superadmin'?'Super Admin':r.role]];
 const network=[...(allowed('ip')?[['IPv4 address',ipv4],['IPv6 address',ipv6]]:[]),...(allowed('location')?[['Location',loc]]:[]),...(allowed('device')?[['Device model',deviceModel]]:[]),['Browser',r=>browser(r.agent)],...(allowed('hostname')?[['Hostname (user-entered)',r=>r.hostname||'Not provided']]:[])];
 if(view==='live')return [...who,['Status',r=>r.status],['Account status',r=>r.account_status],...network,['Login / observed',r=>date(r.started_at)],['Last active',r=>date(r.seen_at)],['Ended',r=>date(r.ended_at||(r.expires_at*1000<Date.now()?r.expires_at:null))],['Session duration',r=>Math.max(0,Math.round(((r.ended_at||Math.min(r.seen_at,r.expires_at))-r.started_at)/60))+' min'],['Login method',r=>r.method],['Email TFA',r=>r.email_tfa?'On':'Off'],['Authenticator',r=>r.app_tfa?'On':'Off']];
 if(view==='activity')return [['Time',r=>date(r.created_at)],['Actor ID',r=>r.actor_user_id],['Action',r=>r.action],['Entity',r=>r.entity_type],['Entity ID',r=>r.entity_id]];
 return [...who,['Event',r=>r.event?.replaceAll('_',' ')],['Time',r=>date(r.created_at)],...network];
}
function filtered(){const q=$('lm-search').value.toLowerCase().trim();return rows.filter(r=>!q||cols.some(([,f])=>fmt(f(r)).toLowerCase().includes(q)));}
function actionButton(host,label,fn){const b=document.createElement('button');b.type='button';b.className='btn light';b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){state(e.message)}finally{b.disabled=false}};host.append(b);}
function render(){
 const view=$('lm-section').value,head=$('lm-head'),body=$('lm-body');head.replaceChildren();body.replaceChildren();
 cols=columns(view);
 // Group related fields on screen. Keep individual columns for search and CSV.
 const groups=[
  ['Account',['Account','Role','Account status']],['Session',['Status','Session duration','Event','Time']],
  ['Network',['IPv4 address','IPv6 address','Location']],['Device',['Device model','Browser','Hostname (user-entered)']],
  ['Activity',['Login / observed','Last active','Ended']],['Sign-in',['Login method','Email TFA','Authenticator']]
 ];
 const display=view==='activity'?cols.map(c=>[c[0],[c]]):groups.map(([label,keys])=>
  [label,keys.map(key=>cols.find(c=>c[0]===key)).filter(Boolean)]).filter(([,group])=>group.length);
 const tr=document.createElement('tr');
 for(const [name] of display){const th=document.createElement('th');th.scope='col';th.textContent=name;tr.append(th)}
 const actions=view==='live'&&(allowed('revoke')||allowed('suspend')||allowed('block'));if(actions){const th=document.createElement('th');th.textContent='Actions';tr.append(th)}head.append(tr);
 const data=filtered();
 for(const r of data){const row=body.insertRow();for(const [label,group] of display){
  const td=row.insertCell();td.dataset.label=label;
  const content=document.createElement('div');
  for(const [name,val] of group){
   const value=val(r);
   if(!value&&['Hostname (user-entered)','Ended','IPv6 address'].includes(name))continue;
   if(name==='IPv4 address'&&ipv6(r))continue;
   if(name==='Hostname (user-entered)'&&!r.hostname)continue;
   const item=document.createElement('div');
   if(['Login / observed','Last active','Ended','Email TFA','Authenticator','Hostname (user-entered)'].includes(name)){
    const caption=document.createElement('small');
    caption.textContent=(name==='Login / observed'?'Started':name)+' ';item.append(caption);
   }
   item.append(fmt(value));
   if(name==='Status')item.className=r.status==='online'?'lm-online':'lm-offline';
   content.append(item);
  }
  td.append(content);
 }
 if(actions){const td=row.insertCell();td.dataset.label='Actions';const protectedUser=r.role==='superadmin'||r.user_id===user()?.id||(!owner&&r.role==='admin');if(!protectedUser&&allowed('revoke')&&!r.ended_at&&r.expires_at*1000>Date.now())actionButton(td,'Force logout',async()=>{if(confirm('Terminate this session?')){await api('/revoke','POST',{id:r.id});await refresh();}});
 if(!protectedUser&&allowed('suspend')&&['active','suspended'].includes(r.account_status)){const restore=r.account_status==='suspended';actionButton(td,restore?'Restore':'Suspend',async()=>{if(confirm(restore?'Restore this account?':'Suspend this account and revoke its sessions?')){await api(restore?'/restore':'/suspend','POST',{id:r.user_id});await refresh();}});}
 if(allowed('block')&&allowed('ip')&&r.ip&&r.role!=='superadmin')actionButton(td,'Block IP',async()=>{if(confirm('Block future sign-ins from this IP address? Shared networks may affect several users.')){await api('/blocks','POST',{ip:r.ip,blocked:true});await refresh();}});
 }}
 if(!data.length){const cell=body.insertRow().insertCell();cell.colSpan=display.length+Number(actions);cell.textContent='No recorded activity matches these filters.';}
}
async function refresh(){
 clearTimeout(timer);
 if(!visible()||!allowed($('lm-section').value))return;
 const id=++epoch,view=$('lm-section').value;
 try{
  const q=new URLSearchParams({section:view,role:$('lm-role').value,page:String(page)});
  if($('lm-from').value)q.set('from',String(Math.floor(new Date($('lm-from').value+'T00:00:00+05:30').getTime()/1000)));
  if($('lm-to').value)q.set('to',String(Math.floor(new Date($('lm-to').value+'T23:59:59+05:30').getTime()/1000)));
  const d=await api('?'+q);if(epoch!==id||!visible())return;
  rights=d.permissions;owner=d.owner;rows=d.rows||[];render();
  $('lm-counts').style.display=d.counts?'':'none';if(d.counts){for(const k of ['total','online','offline'])$('lm-'+k).textContent=d.counts[k];$('lm-failure-card').style.display=d.counts.failed===undefined?'none':'';$('lm-failed').textContent=d.counts.failed??'—';}
  $('lm-prev').disabled=page===0;$('lm-next').disabled=!d.hasMore;$('lm-page').textContent='Page '+(page+1);
  state('Updated '+date(d.serverTime));
 }catch(e){if(epoch!==id)return;wipe();state(e.message);if(e.status===401||e.status===403)await access();}
 finally{if(epoch===id&&visible())timer=setTimeout(refresh,view==='live'?15000:30000);}
}
function csv(){if(!allowed('export'))return;const cell=v=>'"'+fmt(v).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';const text=[cols.map(([n])=>cell(n)).join(','),...filtered().map(r=>cols.map(([,f])=>cell(f(r))).join(','))].join('\r\n');const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='KPM-login-monitor-'+$('lm-section').value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function dialog(title){
 const d=document.createElement('dialog');d.style.cssText='width:min(520px,92vw);border:1px solid #d7e0d4;border-radius:12px;padding:24px;color:#123f2b;max-height:85vh;overflow:auto';const h=document.createElement('h2');h.textContent=title;d.append(h);const msg=document.createElement('p');msg.setAttribute('role','status');d.append(msg);document.body.append(d);d.onclose=()=>d.remove();d.showModal();return {d,msg};
}
async function permissions(target){
 if(!user()?.superAdmin)return;const {d,msg}=dialog('Login Monitor access · '+target.username),path='/api/auth/account/admins/'+encodeURIComponent(target.id)+'/login-monitor';
 try{const current=await api(path);const items={};for(const [key,label] of Object.entries(labels)){const l=document.createElement('label');l.style.cssText='display:flex;gap:8px;margin:8px 0';const input=document.createElement('input');input.type='checkbox';input.checked=current.permissions.includes(key);items[key]=input;l.append(input,document.createTextNode(label));d.append(l);}
 const p=document.createElement('input');p.type='password';p.autocomplete='current-password';p.placeholder='Confirm Super Admin password';p.style.cssText='width:100%;padding:10px;margin:12px 0';d.append(p);actionButton(d,'Save access',async()=>{try{await api(path,'PATCH',{permissions:Object.keys(items).filter(k=>items[k].checked),password:p.value});p.value='';msg.textContent='Permissions saved. Changes apply on the next request.';}catch(e){p.value='';msg.textContent=e.message}});actionButton(d,'Close',()=>d.close());
 }catch(e){msg.textContent=e.message;actionButton(d,'Close',()=>d.close());}
}
window.KPMLoginMonitor={permissions};
$('lm-blocks').onclick=async()=>{const {d,msg}=dialog('Blocked login IPs');try{const result=await api('/blocks');for(const row of result.rows){const line=document.createElement('p');line.textContent=row.ip+' · '+date(row.created_at)+' ';d.append(line);actionButton(line,'Unblock',async()=>{await api('/blocks','POST',{ip:row.ip,blocked:false});line.remove();});}if(!result.rows.length)msg.textContent='No blocked IP addresses.';}catch(e){msg.textContent=e.message;}actionButton(d,'Close',()=>d.close());};
$('lm-export').onclick=csv;$('lm-refresh').onclick=refresh;$('lm-search').oninput=()=>{if(cols.length)render()};for(const key of ['section','role','from','to'])$('lm-'+key).onchange=()=>{page=0;refresh()};
$('lm-prev').onclick=()=>{page=Math.max(0,page-1);refresh()};$('lm-next').onclick=()=>{page++;refresh()};openButton.addEventListener('click',()=>{if(allowed($('lm-section').value))nav.click();});
let active=panel.classList.contains('active');
new MutationObserver(()=>{const next=panel.classList.contains('active');if(next===active)return;active=next;if(next){page=0;refresh();}else{epoch++;clearTimeout(timer);wipe();}}).observe(panel,{attributes:true,attributeFilter:['class']});
async function start(){clearInterval(accessTimer);await access();if(visible())refresh();accessTimer=setInterval(async()=>{if(!document.hidden&&user()?.role==='admin'){const old=rights.join(',');await access();if(old!==rights.join(',')&&visible()){wipe();refresh();}}},15000);}
window.addEventListener('kpm-signed-in',start);window.addEventListener('kpm-signed-out',()=>{epoch++;clearInterval(accessTimer);hide();document.querySelectorAll('dialog').forEach(d=>{if(d.open&&d.querySelector('h2')?.textContent?.startsWith('Login Monitor'))d.close()})});
document.addEventListener('visibilitychange',()=>{if(document.hidden){epoch++;clearTimeout(timer)}else if(user())start()});
window.addEventListener('online',()=>{if(user())start()});if(user())start();
})();
