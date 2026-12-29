/* Read-only register of existing issued invoices. No issuance or recipient data
   in the list; canonical PDF renderer is reused without altering paper policy. */
(()=>{'use strict';
 const $=id=>document.getElementById(id),root=$('invoice-register');if(!root)return;
 const controls=$('invoice-register-controls'),status=$('invoice-register-status'),search=$('invoice-register-search'),tbody=$('invoice-register-rows'),refresh=$('invoice-register-refresh'),more=$('invoice-register-more'),draft=$('invoice-register-draft');
 const studio=$('invoice-studio');let opened=false,ownerId=null;
 function studioVisibility(){if(!studio)return;const show=opened||!permitted(account)||!document.body.classList.contains('kpm-standalone-v3');visible(studio,show);draft.textContent=show?'Hide invoice draft':'Create invoice draft';draft.setAttribute('aria-expanded',String(show));if(!permitted(account)||!document.body.classList.contains('kpm-standalone-v3'))draft.textContent='Open draft studio';}
 const issued=new Set(['delivered','return_requested','returned','refunded']),access=new Set(['view','full']);
 const user=()=>window.KPMAuth?.getUser?.();const permitted=u=>u?.role==='admin'&&(u.access==null||access.has(u.access.orders)&&access.has(u.access.invoices));
 const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n};
 const button=(label,action)=>{const b=el('button',label,'btn alt');b.type='button';b.onclick=action;return b};
 const visible=(n,value)=>{n.hidden=!value;n.inert=!value};
 const valid=o=>o&&typeof o.id==='string'&&typeof o.invoiceNumber==='string'&&o.invoiceNumber.trim()&&/^\d{4}-\d{2}-\d{2}$/.test(o.invoiceDate)&&issued.has(o.status)&&Array.isArray(o.items);
 const money=o=>Number.isFinite(o.totalMinor)?new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(o.totalMinor/100):'Not reported';
 const label=o=>({upi:'UPI',netbanking:'NetBanking',bank:'Bank transfer (legacy)',cod:'Cash on delivery'})[o.paymentMethod]||'UPI';
 let account=null,rows=new Map(),offset=0,hasMore=true,pending=false,generation=0,previewSequence=0,active=null,downloads=new Set();
 const current=seq=>seq===generation&&account===user()&&permitted(account);
 function clear(){generation++;previewSequence++;active?.close();active=null;for(const url of downloads)URL.revokeObjectURL(url);downloads.clear();rows.clear();tbody.replaceChildren();offset=0;hasMore=true;pending=false;search.value='';refresh.disabled=false;more.disabled=false;status.textContent='';}
 function render(){tbody.replaceChildren();const q=search.value.trim().toLowerCase();for(const o of rows.values()){
   if(q&&!`${o.invoiceNumber} ${o.invoiceDate}`.toLowerCase().includes(q))continue;
   const tr=el('tr');for(const value of [o.invoiceNumber,o.invoiceDate,o.status.replaceAll('_',' '),money(o)])tr.append(el('td',value));
   const td=el('td'),actions=el('div',null,'register-actions');actions.append(button('View invoice',()=>open(o)),button('Download PDF',()=>save(o)));td.append(actions);tr.append(td);tbody.append(tr);
  }
  if(!tbody.children.length){const tr=el('tr'),td=el('td',q?'No matching invoices among loaded orders.':'No issued invoices in loaded orders.');td.colSpan=5;tr.append(td);tbody.append(tr)}
  refresh.disabled=pending;more.disabled=pending||!hasMore;
 }
 async function fetchPage(){if(pending||!hasMore||!current(generation))return;const seq=generation;pending=true;render();status.textContent='Loading authorized orders…';try{
   const r=await KPMAuth.request('/api/commerce/orders?limit=100&offset='+offset,{method:'GET',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!current(seq))return;if(!r.ok)throw Error();const data=(await r.json()).data;if(!current(seq))return;if(!Array.isArray(data)||data.length>100)throw Error();
   for(const o of data)if(valid(o))rows.set(o.id,o);offset+=data.length;hasMore=data.length===100;status.textContent=`${rows.size} issued ${rows.size===1?'invoice':'invoices'} among ${offset} loaded orders. ${hasMore?'Load more orders to search further.':'All available orders loaded.'}`;
  }catch{if(current(seq))status.textContent='Unable to load invoices. Retry with Load more orders or Refresh list.'}finally{if(current(seq)){pending=false;render()}}
 }
 function can(o,seq){return current(seq)&&rows.get(o.id)===o&&valid(o)}
 function options(o){const d=new Date(String(o.createdAt||'').replace(' ','T')+'Z');return {date:Number.isNaN(d.getTime())?'Not reported':d.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),method:label(o)}}
 function download(blob,o,seq){if(!can(o,seq)||!(blob instanceof Blob))return;const u=URL.createObjectURL(blob);downloads.add(u);const a=el('a');a.href=u;a.download='KPM-invoice-'+o.invoiceNumber.replace(/[^A-Za-z0-9_-]/g,'_')+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>{URL.revokeObjectURL(u);downloads.delete(u)},30000)}
 async function save(o){const seq=generation;if(!can(o,seq))return;try{const blob=await KPMPaymentReceipt.create(o,options(o),'invoice');download(blob,o,seq)}catch{if(can(o,seq))status.textContent='Invoice PDF could not be prepared. Try again.'}}
 async function open(o){const seq=generation,ps=++previewSequence,opener=document.activeElement;if(!can(o,seq))return;active?.close();active=null;try{const result=await KPMPaymentReceipt.preview(o,options(o),'invoice');if(!can(o,seq)||ps!==previewSequence)return;
   const dialog=el('dialog',null,'invoice-register-dialog');dialog.setAttribute('aria-labelledby','invoice-register-preview-title');const toolbar=el('div',null,'register-dialog-toolbar'),title=el('h2','Invoice preview');title.id='invoice-register-preview-title';title.style.margin='0 auto 0 0';const back=button('Back to issued invoices',()=>close()),saveButton=button('Download PDF',()=>download(result.blob,o,seq));toolbar.append(title,saveButton,back);dialog.append(toolbar);
   const urls=result.pages.map(blob=>URL.createObjectURL(blob));urls.forEach((u,i)=>{const image=el('img');image.src=u;image.alt=`Invoice page ${i+1} of ${urls.length}`;dialog.append(image)});let closed=false;
   function close(){if(closed)return;closed=true;urls.forEach(u=>URL.revokeObjectURL(u));dialog.removeEventListener('close',close);if(dialog.open)dialog.close();dialog.remove();if(active?.dialog===dialog)active=null;if(can(o,seq)&&opener?.isConnected)opener.focus()}
   active={dialog,close};dialog.addEventListener('cancel',e=>{e.preventDefault();close()});dialog.addEventListener('close',close);document.body.append(dialog);try{dialog.showModal();back.focus()}catch(e){close();throw e}
  }catch{if(can(o,seq)&&ps===previewSequence)status.textContent='Invoice preview could not be prepared. Try again.'}
 }
 function sync(){clear();account=user();const nextId=account?.id||null;if(nextId!==ownerId){ownerId=nextId;opened=false;}studioVisibility();visible(root,account?.role==='admin');visible(controls,permitted(account));draft.hidden=account?.role!=='admin';if(!account||account.role!=='admin')return;if(account.access?.invoices==='none'){visible(root,false);return}if(!permitted(account)){status.textContent='Issued invoice register requires both Orders and Invoices access. Draft studio remains available.';return}fetchPage()}
 draft.onclick=()=>{if(!permitted(account)||!document.body.classList.contains('kpm-standalone-v3')){studio?.scrollIntoView({behavior:'auto',block:'start'});return}opened=!opened;studioVisibility();if(opened)studio?.scrollIntoView({behavior:'auto',block:'start'});};window.addEventListener('kpm-invoice-draft-open',()=>{opened=true;studioVisibility();});search.oninput=render;more.onclick=fetchPage;refresh.onclick=()=>sync();window.addEventListener('kpm-signed-in',sync);window.addEventListener('kpm-signed-out',sync);window.addEventListener('pagehide',()=>{clear();account=null});window.addEventListener('pageshow',e=>{if(e.persisted)sync()});sync();
})();
