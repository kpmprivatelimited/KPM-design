/* Original V3 staff list hierarchy, using the existing authorized live renderer.
   No requests, duplicate business handlers, invented rows or permission grants. */
(()=>{"use strict";
 const doc=document,$=id=>doc.getElementById(id);
 if(!doc.body.classList.contains('ka-admin'))return;
 const node=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
 const v3=()=>doc.body.classList.contains('kpm-v3-staff')&&!!doc.body.dataset.kpmVisualRole;
 const user=()=>window.KPMAuth?.getUser?.();
 const write=key=>user()?.role==='admin'&&(!user().access||user().access[key]==='full');
 const icon=name=>{const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg'),use=doc.createElementNS(svg.namespaceURI,'use');svg.setAttribute('class','kxo-icon');svg.setAttribute('aria-hidden','true');use.setAttribute('href','../assets/admin-icons.svg?v=49#'+name);svg.append(use);return svg;};
 const addIcon=(n,name)=>{n.prepend(icon(name));return n;};
 function toggle(label,host,content,cls='kxo-extra-toggle'){
  const b=node('button',label,'btn light kxo-only '+cls);b.type='button';b.setAttribute('aria-expanded','false');host.classList.add('kxo-disclosure');content.classList.add('kxo-extra');host.append(b,content);
  b.onclick=()=>{const open=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(open));host.classList.toggle('kxo-open',open);};return b;
 }
 function searchLabel(input,placeholder){const label=node('label',null,'kxo-search');label.append(icon('Search'),input);input.placeholder=placeholder;return label;}
 function segment(choices,label,onclick){const bar=node('div',null,'kai-segment kxo-segment kxo-only');bar.setAttribute('role','group');bar.setAttribute('aria-label',label);
  const choose=val=>{for(const b of bar.children)b.setAttribute('aria-pressed',String(b.dataset.value===val));};
  for(const [val,name] of choices){const b=node('button',name);b.type='button';b.dataset.value=val;b.onclick=()=>{choose(val);onclick(val)};bar.append(b);}choose(choices[0][0]);return {bar,choose};
 }
 const catRoot=$('tab-products'),catBoard=catRoot?.querySelector('.kai-catalogue-board');
 if(catBoard){
  const switcher=catBoard.querySelector('.kai-catalogue-switch'),search=$('cat-search'),select=$('cat-filter'),refresh=$('cat-refresh'),oldToolbar=search.closest('.toolbar');
  const bar=node('div',null,'kxo-catalogue-bar kxo-staffbar'),extra=node('div',null,'kxo-options');
  bar.append(switcher,searchLabel(search,'Search catalogue'));
  oldToolbar.remove();extra.append(select,refresh);
  const drafts=node('span','Drafts: —','kxo-only kxo-draft-count');extra.append(drafts);
  const advance=node('div',null,'kxo-catalogue-advanced');toggle('More options',advance,extra);
  catBoard.prepend(bar,advance);
  const head=catRoot.querySelector('.pagehead .toolbar'),addProduct=head.querySelector('a[href="products/add/"]'),other=node('div',null,'kxo-catalogue-other'),actions=node('div',null,'kxo-catalogue-heading-extra');
  for(const a of [...head.querySelectorAll('a')])if(a!==addProduct)other.append(a);
  const categoryAdd=node('button','Add category','btn kxo-only kxo-category-add');categoryAdd.type='button';addIcon(categoryAdd,'Tags');
  head.append(categoryAdd,actions);toggle('More',actions,other);actions.querySelector('button').setAttribute('aria-label','More catalogue tools');
  const form=$('cat-form');form.classList.add('kxo-category-form');categoryAdd.onclick=()=>{if(!write('products'))return;form.classList.toggle('kxo-expanded');categoryAdd.setAttribute('aria-expanded',String(form.classList.contains('kxo-expanded')));if(form.classList.contains('kxo-expanded'))$('cat-name').focus();};
  function syncCat(){const selected=switcher.querySelector('[aria-pressed=true]')?.dataset.kaiCatalogue||'products',enabled=v3();
   catRoot.dataset.kxoPane=enabled?selected:'classic';catRoot.classList.toggle('kxo-no-write',!write('products'));
   categoryAdd.hidden=!(enabled&&selected==='categories'&&write('products'));if(selected!=='categories')form.classList.remove('kxo-expanded');
   if(enabled&&selected==='submissions')search.placeholder='Search submissions';else search.placeholder='Search catalogue';
  }
  for(const b of switcher.children)b.addEventListener('click',syncCat);
  const listings=catBoard.querySelector('[data-live=listings]');
  const matchSubmission=()=>{const q=search.value.toLowerCase().trim();for(const record of listings?.querySelectorAll('.record')||[])record.classList.toggle('kxo-search-hidden',v3()&&!!q&&!record.textContent.toLowerCase().includes(q));};
  if(listings)new MutationObserver(matchSubmission).observe(listings,{childList:true,subtree:true});
  search.addEventListener('input',matchSubmission);new MutationObserver(syncCat).observe(doc.body,{attributes:true,attributeFilter:['class','data-kpm-visual-role']});
  window.addEventListener('kpm-signed-in',syncCat);window.addEventListener('kpm-signed-out',()=>{form.classList.remove('kxo-expanded');syncCat();});syncCat();
 }
 // Customer and Partner original directory toolbar: search and compact tabs;
 // advanced selectors and all counters remain independently accessible.
 function roster(prefix,partner){
  const body=$(prefix==='customer-admin'?'tab-customers':'tab-partners'),root=body?.querySelector('.kai-rest-roster');
  if(!root)return;
  const search=$(prefix+'-search'),select=$(prefix+(partner?'-status-filter':'-status')),toolbar=search.closest('.toolbar'),old=root.querySelector('.kai-rest-segment');
  if(old)old.classList.add('kxo-legacy-roster-segment');
  const bar=node('div',null,'kxo-staffbar kxo-directory-bar'),extra=node('div',null,'kxo-options');
  if(partner){
   const pending=new Option('Pending (all)','__pending');select.add(pending);
   const s=segment([['','All'],['__pending','Pending'],['Verified','Verified']], 'Partner verification view',value=>{select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));});
   select.addEventListener('change',()=>s.choose(select.value));bar.append(s.bar);
  }
  bar.append(searchLabel(search,partner?'Find a partner':'Find a customer'));
  extra.append(select);
  if(partner)extra.append($('partner-export'));
  const stats=$(partner?'ka-partners-stats':'ka-customers-stats'),statsDetails=node('div',null,'kxo-roster-counts kxo-only');extra.append(statsDetails);
  const tools=node('div',null,'kxo-roster-options');toggle('Filters & details',tools,extra);
  root.insertBefore(bar,toolbar);root.insertBefore(tools,toolbar);toolbar.remove();
  const sync=()=>{const cells=[...stats.querySelectorAll('.stat')];statsDetails.textContent=(partner?cells.slice(3):cells).map(c=>c.querySelector('small').textContent+': '+c.querySelector('strong').textContent).join(' · ');};
  new MutationObserver(sync).observe(stats,{childList:true,subtree:true,characterData:true});sync();
 }
 // Legacy helper provides a fallback when this script is absent; hide its
 // oversized tab groups only while the new V3 component is active.
 roster('customer-admin',false);roster('partner',true);
 const controls={
  catalogueSummary(drafts){const out=catRoot?.querySelector('.kxo-draft-count');if(out)out.textContent='Drafts: '+drafts;},
  catalogueRow(row,item,cat,category){
   row.classList.add('kxo-catalogue-row');const cells=row.cells,identity=cells[0],actions=cells[cells.length-1];identity.classList.add('kxo-item-cell');actions.classList.add('kxo-action-cell');
   if(cat){
    const name=node('b',item.name);for(const n of [...identity.childNodes])if(n.nodeType===3)n.remove();identity.append(name);
    if(!identity.querySelector('img')){const tile=node('span',null,'kxo-only kxo-softicon');tile.append(icon('Tags'));identity.prepend(tile);}
    identity.append(node('small',Number.isFinite(Number(item.used))?item.used+' listings':'Listings not recorded','kxo-only kxo-subline'));
    cells[2].classList.add('kxo-category-state');
   }else{
    identity.append(node('small',[category||'Category not recorded',item.sku?'SKU '+item.sku:null].filter(Boolean).join(' · '),'kxo-only kxo-subline'));
    cells[3].append(node('small',item.stock==null?'Stock not recorded':item.stock+' in stock','kxo-only kxo-subline'));
   }
   const extras=node('div',null,'kxo-row-more');const edit=actions.querySelector('button');
   if(!cat){const status=cells[5].firstElementChild.cloneNode(true);status.classList.add('kxo-only');actions.prepend(status);}
   for(const b of [...actions.querySelectorAll('button')])if(b!==edit)extras.append(b);
   if(extras.childElementCount)toggle('More',actions,extras,'kxo-row-toggle');
  },
  categorySaved(){catRoot?.querySelector('#cat-form')?.classList.remove('kxo-expanded');catRoot?.querySelector('.kxo-category-add')?.setAttribute('aria-expanded','false');},
  customerRow(tr,p){tr.classList.add('kxo-directory-row');const c=tr.cells;c[0].querySelector('small')?.classList.add('kxo-original-detail');c[0].append(node('small',p.city||'Location not recorded','kxo-only kxo-subline'));const count=c[3].textContent;c[3].replaceChildren(node('span',count,'kxo-classic'),node('b',count==='—'?'Orders not recorded':count+' orders','kxo-only'),node('small',c[6].textContent,'kxo-only kxo-subline'));c[3].classList.add('kxo-orders-count');const b=c[7].querySelector('.customer-admin-open');if(b){b.textContent='';b.append(node('span','View details','kxo-classic'),node('span','Profile','kxo-only'));}},
  partnerRow(tr,p){tr.classList.add('kxo-directory-row');tr.cells[0].dataset.kxoExport=tr.cells[0].textContent;tr.cells[0].append(node('small',p.city||'Location not recorded','kxo-only kxo-subline'));const b=tr.cells[6].querySelector('button');if(b){const original=b.textContent;b.textContent='';b.append(node('span',original,'kxo-classic'),node('span',original.startsWith('Review')?'Review':'Profile','kxo-only'));}},
  queueControls(host,state,attention,mode,filter,from,to){
   let group=attention.value==='review'?(mode==='delivery'?'returns':'review'):'',changing=false;
   const delivery=mode==='delivery',choices=delivery?[['','All'],['shipments','Shipments'],['returns','Returns']]:[['','All payments'],['review','Pending UPI'],['refunds','Refunds']];
   const s=segment(choices,delivery?'Delivery and returns view':'Payment view',value=>{group=value;state.value='';attention.value=value==='review'?'review':'';changing=true;attention.dispatchEvent(new Event('input',{bubbles:true}));changing=false;});
   s.choose(group);attention.addEventListener('input',()=>{if(!changing)group='';s.choose(group)});
   const bar=node('div',null,'kxo-staffbar kxo-queue-bar'),tools=node('div',null,'kxo-queue-options'),extra=node('div',null,'kxo-options');
   bar.append(s.bar,searchLabel(filter,'Search orders'));extra.append(state,from,to,attention);toggle('More filters',tools,extra);host.replaceChildren(bar,tools);
   return o=>{
    if(!v3())return true;
    if(group==='review')return o.payment==='pending'&&o.paymentMethod==='upi';
    if(group==='refunds'||group==='returns')return (delivery?['return_requested','returned','refund_pending','refunded']:['returned','refund_pending','refunded']).includes(o.status);
    if(group==='shipments')return ['accepted','packed','shipped','delivered'].includes(o.status);
    return true;
   };
  },
  paymentSummary(summary,o,number){
   const compact=node('span',null,'kxo-only kxo-payment-row'),item=node('span',null,'kxo-pay-item'),tile=node('span',null,'kxo-softicon'),info=node('span',null,'kxo-pay-info');
   tile.append(icon('Banknote'));info.append(node('b',number),node('small',[(o.delivery?.name||'Customer not recorded'),({upi:'UPI',netbanking:'NetBanking',bank:'Bank transfer (legacy)',cod:'Cash on delivery'})[o.paymentMethod]||'Method not recorded'].join(' · ')));item.append(tile,info);
   const detail=node('span',null,'kxo-pay-detail');detail.append(node('b',Number.isFinite(o.totalMinor)?'₹'+(o.totalMinor/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}):'Amount not recorded'),node('small',({pending:'Under review',verified:'Verified',rejected:'Rejected'})[o.payment]||(o.payment?String(o.payment):o.paymentMethod==='cod'?'Due on delivery':'Payment not recorded')));
   const action=node('span',o.payment==='pending'&&write('payments')?'Review':'Details','btn light kxo-pay-action');compact.append(item,detail,action);summary.classList.add('kxo-payment-summary');summary.append(compact);
  },
  ownerPanel(panel,key){
   panel.classList.add('kxo-owner-panel');const b=$(key==='payments'?'kxo-payment-methods':'kxo-pin-rates');if(!b)return;
   b.hidden=false;b.setAttribute('aria-expanded','false');
   b.onclick=()=>{if(!panel.isConnected||user()?.role!=='admin')return;const show=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(show));panel.classList.toggle('kxo-expanded',show);if(show)panel.scrollIntoView({block:'nearest'});};
  },
  finishQueue(area,refresh,key){
   const extra=area.querySelector('.kxo-queue-options .kxo-options');
   if(extra)extra.append(refresh);
   if(key!=='payments')return;
   const titles=new Set(['Partner commission','Delivered and paid items','Partner settlements']);
   for(const heading of [...area.children].filter(n=>n.tagName==='H3'&&titles.has(n.textContent))){
    const group=node('div',null,'kxo-settlement-group'),content=node('div',null,'kxo-settlement-content'),label=heading.textContent;
    area.insertBefore(group,heading);
    let current=heading;
    while(current&&(current===heading||current.tagName!=='H3')){const next=current.nextElementSibling;content.append(current);current=next;}
    toggle(label,group,content);
   }
  },
  clearPanel(key){const b=$(key==='payments'?'kxo-payment-methods':'kxo-pin-rates');if(b){b.hidden=true;b.onclick=null;b.setAttribute('aria-expanded','false');}}
 };
 window.KPMOperationalV3=Object.freeze(controls);
 window.addEventListener('kpm-signed-out',()=>{controls.clearPanel('payments');controls.clearPanel('delivery');});
})();
