/* V3 partner dashboard. All figures come from existing server-authorized
   partner-owned orders, inventory and eligible earnings passed by portals.js. */
(()=>{
 'use strict';
 const day=86400000,ist=19800000;
 const dateOf=value=>{const raw=String(value||'');const normalized=raw.includes('T')?raw:raw.replace(' ','T');return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(normalized)?normalized:normalized+'Z')};
 const dayOf=value=>Math.floor((dateOf(value)+ist)/day);
 const safeMinor=value=>Number.isSafeInteger(value)&&value>=0?value:0;
 const dayLabel=index=>new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(index*day));
 function renderDashboard({area,orders,inventory,earnings,refresh,refreshButton,orderList,el,button,money,pageKey="dashboard"}){
  if(window.KPMAuth?.getUser()?.role!=='partner')return false;
  area.classList.add('kpv3-dashboard');
  const controls=el('div',null,'kpv3-dashboard-tools'),period=el('select');period.setAttribute('aria-label','Reporting period');period.add(new Option('Last 7 days','7'));period.add(new Option('Last 30 days','30'));
  const nav=(name,key)=>button(name,()=>document.querySelector('button[data-tab="'+key+'"]')?.click());
  refreshButton.classList.add('kpv3-refresh');controls.append(period,nav(pageKey==='analytics'?'View inventory':'Add product',pageKey==='analytics'?'inventory':'products'),refreshButton);area.append(controls);
  const content=el('div',null,'kpv3-dashboard-content');area.append(content);
  let mode='value';
  const statusColors=['#18845e','#79c0ad','#e8b45e','#a0aebe','#a47465','#7893bb'];
  const svg=(tag,attrs={})=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
  const card=(title,value,caption,key,primary=false)=>{
   const b=nav('',key);b.className='kpv3-metric'+(primary?' kpv3-forest':'');const top=el('span',null,'kpv3-metric-top'),ic=svg('svg',{width:20,height:20,'aria-hidden':'true'}),use=svg('use',{href:'../assets/admin-icons.svg?v=49#'+({analytics:'Banknote',orders:'ShoppingBag',inventory:'Package',settlements:'Wallet'})[key]});ic.append(use);top.append(ic,el('span',title));b.append(top,el('strong',value),el('small',caption));if(primary){const frond=window.KPMAccountFidelity?.frond();if(frond)b.append(frond)}return b;
  };
  function draw(){
   const length=Number(period.value)===30?30:7,end=Math.floor((Date.now()+ist)/day),start=end-length+1;
   const current=orders.filter(o=>dayOf(o.createdAt)>=start&&dayOf(o.createdAt)<=end);
   const delivered=current.filter(o=>o.status==='delivered');
   const gross=delivered.reduce((n,o)=>n+safeMinor(o.totalMinor),0);
   const active=inventory.filter(x=>x.active&&x.productStatus==='published').length,out=inventory.filter(x=>!x.quantity).length;
   const currentIds=new Set(current.map(o=>o.id));
   const eligible=Array.isArray(earnings)?earnings.filter(x=>currentIds.has(x.order_id)):null;
   const estimate=eligible&&eligible.every(x=>Number.isSafeInteger(x.gross)&&Number.isSafeInteger(x.commission))?eligible.reduce((n,x)=>n+Math.max(0,x.gross-x.commission),0):null;
   const prior=orders.filter(o=>dayOf(o.createdAt)>=start-length&&dayOf(o.createdAt)<start),priorGross=prior.filter(o=>o.status==='delivered').reduce((n,o)=>n+safeMinor(o.totalMinor),0);const trend=(value,prev)=>prev?((value-prev)/prev*100>=0?'+':'')+((value-prev)/prev*100).toFixed(1)+'% vs prior '+length+' days':'No prior '+length+'-day comparison';
   const metrics=el('div',null,'kpv3-metrics');metrics.append(card('Delivered order value',money(gross),trend(gross,priorGross),'analytics',true),card('Total orders',current.length,trend(current.length,prior.length),'orders'),card('Active listings',active,out+' out of stock','inventory'),card('Estimated proceeds',estimate===null?'Not available':money(estimate),estimate===null?'Review commission / settlement data':'Before settlement; not a payout confirmation','settlements'));
   const split=el('div',null,'kpv3-split'),performance=el('section',null,'kpv3-box'),breakdown=el('section',null,'kpv3-box');
   const ph=el('div',null,'kpv3-cardhead'),segments=el('div',null,'kpv3-segments');
   ph.append(el('h2','Performance'),segments);performance.append(ph);
   const chart=el('div',null,'kpv3-chart-wrap');performance.append(chart);
   function plot(){
    const buckets=length===7?7:6,span=length/buckets;
    const value=rows=>mode==='orders'?rows.length:rows.filter(o=>o.status==='delivered').reduce((n,o)=>n+safeMinor(o.totalMinor),0);
    const groups=Array.from({length:buckets},(_,i)=>{const first=start+i*span,last=first+span-1;return {label:dayLabel(first)+(span>1?' – '+dayLabel(last):''),now:value(orders.filter(o=>dayOf(o.createdAt)>=first&&dayOf(o.createdAt)<=last)),prior:value(orders.filter(o=>dayOf(o.createdAt)>=first-length&&dayOf(o.createdAt)<=last-length))}});
    const max=Math.max(1,...groups.flatMap(g=>[g.now,g.prior]));const fmt=v=>mode==='orders'?String(v):money(v);
    const legend=el('div',null,'kpv3-legend');legend.append(el('span','Current period'),el('span','Previous period'));
    const graph=el('div',null,'kpv3-graph'),yLabels=el('div',null,'kpv3-ylabels'),plotArea=el('div',null,'kpv3-plot-area'),labels=el('div',null,'kpv3-xlabels');
    const ticks=mode==='orders'&&max<4?Array.from({length:max+1},(_,i)=>max-i):[1,.75,.5,.25,0].map(fraction=>Math.round(max*fraction));for(const tick of ticks)yLabels.append(el('span',fmt(tick)));
    const w=600,h=158,x=i=>10+i*(w-20)/Math.max(1,groups.length-1),y=v=>h-6-v/max*(h-12);
    const canvas=svg('svg',{viewBox:`0 0 ${w} ${h}`,preserveAspectRatio:'none',role:'list','aria-label':mode==='orders'?'Order count by period':'Delivered value by period'});
    const path=key=>groups.map((g,i)=>{const end=x(i),yy=y(g[key]);if(!i)return 'M'+end+' '+yy;const prev=x(i-1),mid=(prev+end)/2;return `C${mid} ${y(groups[i-1][key])} ${mid} ${yy} ${end} ${yy}`}).join(' ');
    canvas.append(svg('path',{d:path('now')+` L${x(groups.length-1)} ${h} L${x(0)} ${h} Z`,fill:'#18845e','fill-opacity':'.09'}),svg('path',{d:path('prior'),stroke:'#d5a34f','stroke-width':2,'stroke-dasharray':'5 6',fill:'none','vector-effect':'non-scaling-stroke'}),svg('path',{d:path('now'),stroke:'#18845e','stroke-width':3,fill:'none','vector-effect':'non-scaling-stroke'}));
    groups.forEach((g,i)=>{const point=svg('circle',{cx:x(i),cy:y(g.now),r:4,fill:'#18845e',stroke:'white','stroke-width':1.5,tabindex:0,role:'listitem','aria-label':g.label+': current '+fmt(g.now)+', previous '+fmt(g.prior),class:'kpv3-point'});const tip=svg('title');tip.textContent=g.label+': '+fmt(g.now)+' current / '+fmt(g.prior)+' previous';point.append(tip);canvas.append(point);labels.append(el('small',g.label))});
    plotArea.append(canvas,labels);graph.append(yLabels,plotArea);
    chart.replaceChildren(legend,graph,el('p',mode==='orders'?'Counts reflect existing partner-owned orders.':'Delivered order value, not bank settlement confirmation.'));
    for(const b of segments.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
   }
   for(const [key,label] of [['value','Delivered value'],['orders','Orders']]){const b=button(label,()=>{mode=key;plot()});b.dataset.mode=key;segments.append(b)}plot();
   const bh=el('div',null,'kpv3-cardhead');bh.append(el('h2','Order status'),nav('View orders','orders'));breakdown.append(bh);
   const counts=new Map();for(const o of current)counts.set(o.status,(counts.get(o.status)||0)+1);
   const entries=[...counts].sort((a,b)=>b[1]-a[1]);const parts=entries.slice(0,5);if(entries.length>5)parts.push(['other',entries.slice(5).reduce((n,x)=>n+x[1],0)]);
   const donut=el('div',null,'kpv3-donut'),inside=el('div');inside.append(el('strong',current.length),el('small','Orders'));donut.append(inside);
   if(current.length){let offset=0;donut.style.background='conic-gradient('+parts.map(([,n],i)=>{const from=offset;offset+=100*n/current.length;return statusColors[i]+' '+from+'% '+offset+'%'}).join(',')+')'}
   const keys=el('div',null,'kpv3-status-keys');parts.forEach(([status,n],i)=>{const row=el('div'),dot=el('i');dot.style.backgroundColor=statusColors[i];row.append(dot,el('span',status==='other'?'Other statuses':KPMOrderProgress.label(status)),el('b',n));keys.append(row)});
   if(!current.length)keys.append(el('p','No partner orders in this period.'));
   const distribution=el('div',null,'kpv3-distribution');distribution.append(donut,keys);breakdown.append(distribution);split.append(performance,breakdown);
   const recent=el('section',null,'kpv3-box kpv3-recent'),rh=el('div',null,'kpv3-cardhead');rh.append(el('h2',pageKey==='analytics'?'Delivered value by product':'Recent orders'),nav('View orders','orders'));recent.append(rh);
   if(pageKey==='analytics'){
    const totals=new Map();for(const o of delivered)for(const item of o.items||[]){const key=item.productId||item.variantId||item.name;if(!key)continue;const row=totals.get(key)||{name:item.name||'Product',sum:0};row.sum+=safeMinor(item.unitPriceMinor)*Math.max(0,Number.isSafeInteger(item.quantity)?item.quantity:0);totals.set(key,row)}
    const rank=[...totals.values()].sort((a,b)=>b.sum-a.sum),peak=Math.max(1,...rank.map(r=>r.sum));
    for(const r of rank){const row=el('div',null,'kpv3-rank-row'),meter=el('span',null,'kpv3-meter'),bar=el('i');bar.style.width=(r.sum/peak*100)+'%';meter.append(bar);row.append(el('b',r.name),meter,el('strong',money(r.sum)));recent.append(row)}
    if(!rank.length)recent.append(el('p','No delivered product value in this period.'));
   }else orderList(recent,[...orders].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,5),refresh,'dashboard');
   content.replaceChildren(metrics,split,recent);
  }
  period.onchange=draw;draw();return true;
 }
 function productRow(node,x,key){
  if(window.KPMAuth?.getUser()?.role!=='partner'||!node||!x)return;
  node.classList.add(key==='products'?'kpv3-product-card':'kpv3-stock-row');
  const tile=document.createElement('span');tile.className='kpv3-product-photo';const placeholder=document.createElement('span');placeholder.textContent='Product photo unavailable';placeholder.className='kpv3-product-placeholder';tile.append(placeholder);
  if(x.productStatus==='published'&&x.productId){const img=document.createElement('img');img.loading='lazy';img.decoding='async';img.alt=String(x.name||'Product');img.src='https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/commerce/photos/'+encodeURIComponent(x.productId)+'/0';img.addEventListener('load',()=>{placeholder.hidden=true;img.classList.add('kpv3-photo-ready')},{once:true});img.addEventListener('error',()=>img.remove(),{once:true});tile.append(img)}
  const title=node.querySelector(':scope>strong');if(title)title.before(tile);
  const qty=Number(x.quantity),status=document.createElement('span');status.className='kpv3-stock-badge';status.dataset.stock=qty===0?'zero':qty>0?'positive':'unknown';status.textContent=qty===0?'Out of stock':qty>0?qty+' in stock':'Stock not recorded';node.append(status);
 }
 function decorate(key,area){
  if(window.KPMAuth?.getUser()?.role!=='partner'||!area)return;
  const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
  const wrap=(title,nodes,cls='')=>{const card=make('section','kpv3-box '+cls);card.append(make('h2',null,title),...nodes);return card};
  if(['offers','banners','reviews','onboarding','settlements','support'].includes(key))area.classList.add('kpv3-'+key+'-surface');
  if(key==='offers'||key==='banners'){
   const form=area.querySelector(':scope>form'),rows=[...area.querySelectorAll(':scope>.kpv3-campaign-record')];
   const grid=make('div','kpv3-campaign-grid');rows.forEach(row=>{row.classList.add('kpv3-box');const title=row.querySelector(':scope>strong');if(title)title.classList.add('kpv3-campaign-title');grid.append(row)});
   if(form)area.prepend(wrap(key==='offers'?'New offer request':'New banner request',[form],'kpv3-campaign-editor'));
   area.append(grid);if(!rows.length)grid.append(make('p','kpv3-empty','No '+key+' recorded yet.'));
  }
  if(key==='reviews'){
   const rows=[...area.querySelectorAll(':scope>.kpv3-review-record')],grid=make('div','kpv3-review-grid');rows.forEach(row=>{row.classList.add('kpv3-box');const rating=row.querySelector(':scope>p');if(rating)rating.classList.add('kpv3-review-rating');grid.append(row)});if(rows.length)area.append(grid);
  }
  if(key==='onboarding'){
   const docs=[...area.querySelectorAll(':scope>.kpv3-document-record')],business=area.querySelector(':scope>.kpv3-business-record'),profileForm=[...area.querySelectorAll(':scope>form')].find(f=>f.querySelector('[name=type]'));
   const docNodes=[...area.children].filter(n=>n!==business&&n!==profileForm&&n.tagName!=='H3');
   const cards=make('div','kpv3-profile-grid');cards.append(wrap('Business profile',[business,profileForm].filter(Boolean),'kpv3-profile-card'),wrap('Business document review',docNodes,'kpv3-document-card'));area.replaceChildren(cards);
  }
  if(key==='settlements'){
   const rows=[...area.querySelectorAll(':scope>.kpv3-earning-record')],statements=[...area.querySelectorAll(':scope>.kpv3-settlement-record')];
   const intro=[...area.children].filter(n=>!rows.includes(n)&&!statements.includes(n)&&n.tagName!=='H3');
   const cards=make('div','kpv3-settlement-grid');cards.append(wrap('Delivered and paid items',[...intro,...rows],'kpv3-estimate'),wrap('Settlement statements',statements.length?statements:[make('p',null,'No settlement statements recorded yet.')],'kpv3-statements'));area.replaceChildren(cards);
  }
  if(key==='support')area.classList.add('kpv3-box');
 }
 const supportTab=document.getElementById('tab-support'),careSlot=document.getElementById('kpv3-care-slot'),wide=matchMedia('(min-width:850px)');
 function placeCare(){const panel=document.getElementById('kpm-support-panel');if(!panel||!careSlot)return;const embedded=window.KPMAuth?.getUser()?.role==='partner'&&supportTab?.classList.contains('active')&&wide.matches;if(embedded){if(panel.parentElement!==careSlot)careSlot.append(panel);panel.classList.add('kpv3-care-embedded')}else if(panel.parentElement===careSlot){panel.classList.remove('kpv3-care-embedded');document.body.append(panel)}}
 if(supportTab)new MutationObserver(placeCare).observe(supportTab,{attributes:true,attributeFilter:['class']});wide.addEventListener?.('change',placeCare);window.addEventListener('kpm-signed-in',placeCare);window.addEventListener('kpm-signed-out',placeCare);
 window.KPMPartnerV3=Object.freeze({renderDashboard,productRow,decorate});
})();
