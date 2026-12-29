/* Customer-only interior presentation. The real portal owns requests, identities,
   order/receipt/review actions, address editors, reward data and KPM Care.
   This module only groups their already rendered DOM; it never creates
   API requests, changes a record, or copies sample preview data. */
(()=>{
 'use strict';
 const root=document.body;
 if(!root.classList.contains('kpm-v3-customer'))return;
 const e=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 const active=()=>window.KPMAuth?.getUser()?.role==='customer';
 const selectRecord=new WeakMap(),ordersByNode=new WeakMap(), trackingHost=document.querySelector('#tab-tracking [data-live=tracking]');
 const addressHosts=[...document.querySelectorAll('#tab-addresses [data-live=addresses],#tab-profile [data-live=addresses]')];
 const rewardsHost=document.querySelector('#tab-rewards [data-live=rewards]');
 const supportTab=document.getElementById('tab-support'),careSlot=document.getElementById('kci-care-preview');
 const wide=matchMedia('(min-width:701px)');
 function area(host){return [...(host?.children||[])].find(n=>n.tagName==='DIV'&&!n.classList.contains('kci-placeholder'))}
 function header(icon,label){const n=e('h3','kci-card-title'),i=e('span','kci-icon',icon);i.setAttribute('aria-hidden','true');n.append(i,e('span',null,label));return n}
 function addIcon(node,symbol){if(!node||node.querySelector(':scope>.kci-icon'))return;const i=e('span','kci-icon',symbol);i.setAttribute('aria-hidden','true');node.prepend(i)}
 function setTracking(){
  const a=area(trackingHost);if(!a)return;
  const controls=a.querySelector(':scope>.filters'),results=a.querySelector(':scope>.kci-tracking-results')||controls?.nextElementSibling;if(!controls||!results)return;
  a.classList.add('kci-tracking-area');results.classList.add('kci-tracking-results');
  const rows=[...results.children].filter(n=>n.tagName==='DETAILS');
  let picker=a.querySelector('.kci-tracking-tools .kci-track-picker');
  if(!rows.length){if(picker)picker.hidden=true;return}
  if(!picker){picker=e('label','kci-track-picker','');const icon=window.KPMAccountFidelity?.icon('Package');if(icon)picker.append(icon);const s=e('select');s.setAttribute('aria-label','Select an order to track');picker.append(s);const tools=e('div','kci-tracking-tools'),toggle=e('button','kci-date-toggle','Filter dates / search');toggle.type='button';toggle.setAttribute('aria-expanded','false');controls.hidden=true;toggle.onclick=()=>{controls.hidden=!controls.hidden;toggle.setAttribute('aria-expanded',String(!controls.hidden))};tools.append(picker,toggle);const refresh=trackingHost.querySelector(':scope>button');if(refresh)tools.append(refresh);a.prepend(tools)}
  picker.hidden=false;const s=picker.querySelector('select'),refs=rows.map(n=>n.querySelector('summary .kp-order-ref strong')?.textContent||n.querySelector('summary')?.textContent||'Order');
  if(rows.some((n,i)=>!n.dataset.kciTrackRef||n.dataset.kciTrackRef!==refs[i]))rows.forEach((n,i)=>n.dataset.kciTrackRef=refs[i]);
  const signature=JSON.stringify(refs);
  if(s.dataset.signature!==signature){
   s.replaceChildren(...refs.map((r,i)=>new Option(r,String(i))));s.dataset.signature=signature;
   const previous=selectRecord.get(trackingHost);s.value=String(Math.max(0,refs.indexOf(previous)));
  }
  const decorate=n=>{
   if(n.querySelector(':scope>.kci-track-grid'))return;
   const summary=n.querySelector(':scope>summary'),progress=n.querySelector(':scope>.kpm-progress'),o=ordersByNode.get(n);if(!summary||!progress||!o)return;
   n.classList.add('kci-track-card');const ref=summary.querySelector('.kp-order-ref'),p=o.items?.[0],status=e('span','kci-track-status',KPMOrderProgress.label(o.status)),product=e('strong','kci-track-product',p?.name||'Order details'),qty=e('span','kci-track-qty',[p?.name&&p.quantity?p.name+' × '+p.quantity:null,'#'+(o.orderNumber||o.id)].filter(Boolean).join(' · '));const ic=window.KPMAccountFidelity?.icon('Truck');if(ic)status.prepend(ic);const copy=e('div','kci-hero-copy'),detailsAction=e('button','kci-order-details-trigger','Order details');detailsAction.type='button';copy.append(status,product,qty,detailsAction);const hero=e('section','kci-track-hero');hero.append(copy);const thumb=ref?.querySelector('.kp-order-products');if(thumb)hero.append(thumb);summary.classList.add('kci-tracking-native-summary');
   const nodes=[...n.children].filter(x=>x!==summary&&x!==progress);
   const grid=e('div','kci-track-grid'),featured=e('div','kci-featured-track'),flow=e('section','kci-track-flow'),details=e('section','kci-track-details'),updates=e('section','kci-delivery-updates'),actions=e('section','kci-delivery-actions');
   const mini=e('ol','kv3-mini-timeline'),step=({requested:0,accepted:1,packed:1,shipped:2,delivered:3,return_requested:3,returned:3,refunded:3})[o.status]??0,packing=o.status==='packed'||(Array.isArray(o.statusHistory)&&o.statusHistory.some(x=>x.status==='packed'))||String(o.timeline||'').includes('packed ·'); [['Placed','ShoppingBag'],[packing?'Packed':'Confirmed','Package'],['Dispatched','Truck'],['Delivered','CircleCheck']].forEach(([label,icon],i)=>{const li=e('li',i<=step?'reached':'pending'),dot=e('span','kv3-mini-dot');const ic=window.KPMAccountFidelity?.icon(i<step?'CircleCheck':icon);if(ic)dot.append(ic);li.append(dot,e('b',null,label));mini.append(li)});flow.append(mini);if(['return_requested','returned','refunded','cancelled','rejected'].includes(o.status))flow.append(e('p','kv3-active-note','Current status: '+KPMOrderProgress.label(o.status)));
   details.append(header('⌖','Shipment details'));const pairs=e('div','kci-shipment-pairs'),day=new Date(String(o.createdAt||'').replace(' ','T')+'Z');for(const [label,value] of [['Order date',Number.isFinite(day.getTime())?day.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):'Not recorded'],['Tracking ID',o.tracking||'Not recorded'],['Destination',[o.delivery?.village,o.delivery?.city,o.delivery?.district,o.delivery?.state].filter(Boolean).join(', ')||'Not recorded'],['Status',KPMOrderProgress.label(o.status)]]){const row=e('div');row.append(e('span',null,label),e('b',null,value));pairs.append(row)}details.append(pairs);const help=e('button','kci-track-help','Get help');help.type='button';help.onclick=()=>document.querySelector('button[data-tab="support"]')?.click();details.append(help);
   actions.append(header('≡','Order information & actions'),...nodes);detailsAction.onclick=()=>actions.scrollIntoView({block:'start',behavior:'auto'});updates.append(header('≡','Delivery updates'),progress);featured.append(hero,flow);grid.append(featured,details,updates,actions);n.append(grid);
  };
  rows.forEach(decorate);
  function filterRows(forceOpen=false){
   const selected=rows[Number(s.value)]||rows[0];selectRecord.set(trackingHost,selected.dataset.kciTrackRef);
   for(const n of rows){const show=n===selected,was=n.classList.contains('kci-track-hidden');n.classList.toggle('kci-track-hidden',!show);if(show&&(forceOpen||was||!n.dataset.kciShown)){n.open=true;n.dataset.kciShown='1'}}
  }
  s.onchange=()=>filterRows(true);filterRows();
 }
 window.KPMCustomerTracking={choose(ref){if(active()&&typeof ref==='string'&&ref.length<=200)selectRecord.set(trackingHost,ref)},setOrder(node,order){if(active()&&node&&order)ordersByNode.set(node,order)}};
 function setAddresses(host){
  const a=area(host);if(!a||!a.querySelector(':scope>p')?.textContent.includes('of 20 addresses saved'))return;
  a.classList.add('kci-address-area');
  if(a.querySelector(':scope>.kci-address-grid'))return;
  const records=[...a.querySelectorAll(':scope>.record')],grid=e('div','kci-address-grid'),toolbar=e('div','kci-address-heading'),count=a.querySelector(':scope>p'),add=[...a.querySelectorAll(':scope>button')].find(x=>x.textContent==='Add address');if(count)toolbar.append(count);if(add)toolbar.append(add);a.prepend(toolbar);
  for(const row of records){
   row.classList.add('kci-address-card');const title=row.querySelector(':scope>strong'),[kind,...name]=String(title?.textContent||'Saved address').split(' · ');const heading=e('div','kci-address-title'),label=e('strong',null,kind),icon=window.KPMAccountFidelity?.icon('Package');if(icon)label.prepend(icon);heading.append(label);const buttons=[...row.querySelectorAll(':scope>button')],remove=buttons.find(x=>x.textContent==='Remove'),edit=buttons.find(x=>x.textContent==='Edit');if(remove)heading.append(remove);if(title){title.replaceWith(heading);if(name.length)heading.after(e('b','kci-address-recipient',name.join(' · ')))}if(edit)row.append(edit);grid.append(row);
  }
  if(!records.length)grid.append(e('div','kci-empty','No saved addresses. Add an address for delivery at checkout.'));
  a.append(grid);
 }
 function setRewards(){
  const a=area(rewardsHost);if(!a)return;
  a.classList.add('kci-rewards-area');
  if(a.querySelector(':scope>.kci-rewards-grid'))return;
  const row=a.querySelector(':scope>.record');if(!row)return;
  const title=row.querySelector(':scope>strong');if(!title)return;
  row.classList.add('kci-points-card');row.prepend(header('✳','KPM Rewards'));const frond=window.KPMAccountFidelity?.frond();if(frond)row.prepend(frond);
  const p=[...row.querySelectorAll(':scope>p')],rules=p.find(x=>x.textContent.startsWith('Earn 5 points for every 2 delivered orders')),delivered=p.find(x=>x.textContent.includes('qualifying delivered orders')),debt=p.find(x=>x.textContent.startsWith('Points reversal debt:'));
  const grid=e('div','kci-rewards-grid'),how=e('section','kci-info-card');how.append(header('↗','How rewards work'));
  if(rules){rules.remove();for(const [i,t,desc] of [['Package','Earn 5 points','Every two qualifying delivered orders earn 5 points.'],['Award','Use 20 points at checkout','Take ₹20 off your order when you select KPM Rewards.']]){const item=e('div','kci-reward-rule'),icon=window.KPMAccountFidelity?.icon(i),copy=e('div');copy.append(e('b',null,t),e('p',null,desc));if(icon)item.append(icon);item.append(copy);how.append(item)}}
  const activity=e('section','kci-info-card kci-rewards-activity');activity.append(header('≡','Points activity'));const summary=e('div','kci-reward-pair');summary.append(e('span',null,'Available now'),e('b',null,title.textContent));activity.append(summary);if(delivered){const pair=e('div','kci-reward-pair');pair.append(e('span',null,'Qualifying orders'),delivered);activity.append(pair)}if(debt)activity.append(debt);activity.append(e('p',null,'This summary reflects recorded qualifying orders and available balance. Individual reward-event timestamps are not provided.'));
  grid.append(row,how,activity);a.append(grid);
 }
 function placeCare(){
  const panel=document.getElementById('kpm-support-panel');if(!panel||!careSlot)return;
  const inside=active()&&supportTab&&!supportTab.classList.contains('hidden')&&wide.matches;
  if(inside){if(panel.parentElement!==careSlot)careSlot.append(panel);panel.classList.add('kci-care-embedded')}
  else if(panel.parentElement===careSlot){panel.classList.remove('kci-care-embedded');document.body.append(panel)}
 }
 const recent=document.getElementById('kci-recent-conversations'),careTools=document.getElementById('kci-care-tools');let careObserved=null,careObserver=null,signature='';
 function careHistory(){const panel=document.getElementById('kpm-support-panel'),list=panel?.querySelector('[aria-label="Support conversations"]');if(!recent)return;if(!active()||supportTab?.classList.contains('hidden')){signature='';recent.replaceChildren();return}if(list!==careObserved){careObserver?.disconnect();careObserved=list;if(list){careObserver=new MutationObserver(queue);careObserver.observe(list,{childList:true,subtree:true})}}
  const tabs=panel?.querySelectorAll('.kpm-personal-nav button');careTools?.querySelectorAll('button[data-care-mode]').forEach(b=>{const t=[...(tabs||[])].find(x=>x.dataset.page===b.dataset.careMode);b.disabled=!t;b.setAttribute('aria-pressed',String(t?.getAttribute('aria-pressed')==='true'));b.onclick=()=>{if(active()&&t){t.click();queue()}}});
  const items=[...(list?.querySelectorAll('button[data-conversation-id]')||[])],value=JSON.stringify(items.map(b=>[b.dataset.conversationId,b.textContent]));if(signature===value)return;signature=value;recent.replaceChildren();if(!items.length){recent.append(e('p',null,'Open KPM Care to load your recent conversations.'));return}for(const source of items.slice(0,8)){const row=e('button','kci-conversation-row');row.type='button';const name=e('strong',null,source.querySelector('strong')?.textContent||'Support conversation'),meta=e('small',null,source.querySelector('small')?.textContent||'');row.append(name,meta);const cid=source.dataset.conversationId;row.onclick=()=>{if(!active())return;const latest=[...(panel.querySelector('[aria-label="Support conversations"]')?.querySelectorAll('button[data-conversation-id]')||[])].find(x=>x.dataset.conversationId===cid);if(latest){panel.querySelector('[data-page="chats"]')?.click();latest.click();queue()}};recent.append(row)}}
 let scheduled=false,stopped=false;
 const render=()=>{
  scheduled=false;if(stopped)return;
  if(active()){setTracking();for(const host of addressHosts)setAddresses(host);setRewards();}
  placeCare();careHistory();
 };
 function queue(){if(!scheduled){scheduled=true;queueMicrotask(render)}}
 // Observer scopes are limited to already-rendered live results, not any
 // account object, network state, store or browser storage.
 const resultsObserver=new MutationObserver(queue);
 for(const host of [trackingHost,...addressHosts,rewardsHost].filter(Boolean))resultsObserver.observe(host,{childList:true,subtree:true});
 const panel=document.getElementById('kpm-support-panel');if(panel)new MutationObserver(queue).observe(panel,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-pressed']});const tabObserver=new MutationObserver(queue);if(supportTab)tabObserver.observe(supportTab,{attributes:true,attributeFilter:['class']});
 wide.addEventListener?.('change',queue);
 window.addEventListener('kpm-signed-in',queue);
 window.addEventListener('kpm-signed-out',()=>{selectRecord.delete(trackingHost);signature='';recent?.replaceChildren();careObserver?.disconnect();careObserved=null;queue()});
 render();
})();
