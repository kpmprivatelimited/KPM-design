/* Original V3 role-specific quick navigation, over the same existing authorized
   navigation buttons/links. No role switch, extra access, backend request or demo. */
(()=>{
'use strict';
const d=document,body=d.body,aside=d.querySelector('.shell>aside');
if(!body.classList.contains('ka-admin')||!aside)return;
const user=()=>window.KPMAuth?.getUser?.();
const media=window.matchMedia('(max-width:720px)');
const bar=d.createElement('nav');bar.id='kqm-staff-quicknav';bar.setAttribute('aria-label','Quick navigation');bar.hidden=true;body.append(bar);
const labels={dashboard:['Home','LayoutDashboard'],users:['Access','ShieldCheck'],'login-monitor':['Monitor','MonitorSmartphone'],orders:['Orders','ShoppingBag'],products:['Products','Package'],delivery:['Delivery','Truck'],payments:['Payments','Wallet'],campaigns:['Offers','Tags'],customers:['Customers','Users'],partners:['Partners','Handshake'],whatsapp:['WhatsApp','MessageCircle'],reviews:['Reviews','Star'],loyalty:['Loyalty','Award'],crm:['CRM','PanelsTopLeft'],reports:['Reports','ChartColumn'],integrations:['Apps','Blocks'],settings:['Settings','Settings'],invoices:['Invoices','ReceiptText'],support:['KPM Care','Headset']};
const order=['dashboard','orders','delivery','payments','products','campaigns','customers','partners','whatsapp','reviews','loyalty','crm','reports','login-monitor','users','integrations','settings','invoices'];
const map={support:'chat',campaigns:'offers'};
const existing=k=>aside.querySelector('button[data-tab="'+k+'"]')||(['crm','integrations','invoices'].includes(k)?aside.querySelector('a[href="'+k+'/"]'):null);
function eligible(k){
 const actor=user(),target=existing(k);
 if(actor?.role!=='admin'||!target||!labels[k]||target.disabled||target.hidden||target.style.display==='none'||target.hasAttribute('data-denied')||d.getElementById('tab-'+k)?.hasAttribute('data-denied'))return false;
 if(k==='users'&&actor.superAdmin!==true)return false;
 if(actor.access?.[map[k]||k]==='none')return false;
 // Login monitor remains absent until the existing server-backed access check
 // has made its actual canonical sidebar button available.
 if(k==='login-monitor'&&target.id!=='login-monitor-nav')return false;
 return true;
}
function icon(id){
 const svg=d.createElementNS('http://www.w3.org/2000/svg','svg'),use=d.createElementNS(svg.namespaceURI,'use');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','kqm-icon');use.setAttribute('href','../assets/admin-icons.svg?v=49#'+id);svg.append(use);return svg;
}
let rendered='';
function clear(){if(rendered||bar.childElementCount){bar.replaceChildren();rendered='';}bar.hidden=true;if(body.classList.contains('kqm-staff-mobile'))body.classList.remove('kqm-staff-mobile');}
function sync(){
 const actor=user();
 if(!media.matches||!body.classList.contains('kpm-v3-staff')||actor?.role!=='admin'||d.getElementById('kpm-login-gate')||!body.dataset.kpmVisualRole){clear();return;}
 const expected=actor.superAdmin===true?'superadmin':'admin';
 if(body.dataset.kpmVisualRole!==expected){clear();return;}
 const defaults=actor.superAdmin===true?['dashboard','users','login-monitor','orders']:['dashboard','orders','products','delivery'];
 const keys=[...new Set([...defaults,...order])].filter(eligible).slice(0,4);
 if(eligible('support'))keys.push('support');
 if(!keys.length){clear();return;}
 const active=aside.querySelector('button[data-tab].active')?.dataset.tab||'';
 const focus=d.activeElement?.closest('#kqm-staff-quicknav button')?.dataset.kqmDest;
 const signature=expected+'|'+keys.join(',')+'|'+active;
 if(signature!==rendered){
  const buttons=keys.map(k=>{
   const b=d.createElement('button'),span=d.createElement('span');b.type='button';b.dataset.kqmDest=k;span.textContent=labels[k][0];b.append(icon(labels[k][1]),span);if(k===active)b.setAttribute('aria-current','page');
   b.onclick=()=>{const target=existing(k);if(eligible(k)&&target)target.click();};
   return b;
  });
  bar.replaceChildren(...buttons);rendered=signature;
  if(focus)bar.querySelector('button[data-kqm-dest="'+focus+'"]')?.focus({preventScroll:true});
 }
 bar.hidden=false;if(!body.classList.contains('kqm-staff-mobile'))body.classList.add('kqm-staff-mobile');
}
let pending=false;
function queue(){if(pending)return;pending=true;queueMicrotask(()=>{pending=false;sync()});}
// Observe existing authorization and active route only; never manufacture grants.
new MutationObserver(queue).observe(aside,{subtree:true,attributes:true,attributeFilter:['class','hidden','style','data-denied','disabled']});
new MutationObserver(queue).observe(body,{attributes:true,attributeFilter:['class','data-kpm-visual-role']});
for(const tab of d.querySelectorAll('.tab'))new MutationObserver(queue).observe(tab,{attributes:true,attributeFilter:['data-denied','class']});
media.addEventListener('change',queue);
window.addEventListener('kpm-signed-in',queue);window.addEventListener('kpm-signed-out',clear);
window.addEventListener('hashchange',queue);window.addEventListener('pageshow',queue);
sync();
})();
