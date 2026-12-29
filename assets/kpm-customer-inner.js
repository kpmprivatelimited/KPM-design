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
 const selectRecord=new WeakMap(), trackingHost=document.querySelector('#tab-tracking [data-live=tracking]');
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
  let picker=a.querySelector(':scope>.kci-track-picker');
  if(!rows.length){picker?.remove();return}
  if(!picker){picker=e('label','kci-track-picker','Select an order');const s=e('select');s.setAttribute('aria-label','Select an order to track');picker.append(s);controls.after(picker)}
  const s=picker.querySelector('select'),refs=rows.map(n=>n.querySelector('summary .kp-order-ref strong')?.textContent||n.querySelector('summary')?.textContent||'Order');
  if(rows.some((n,i)=>!n.dataset.kciTrackRef||n.dataset.kciTrackRef!==refs[i]))rows.forEach((n,i)=>n.dataset.kciTrackRef=refs[i]);
  const signature=JSON.stringify(refs);
  if(s.dataset.signature!==signature){
   s.replaceChildren(...refs.map((r,i)=>new Option(r,String(i))));s.dataset.signature=signature;
   const previous=selectRecord.get(trackingHost);s.value=String(Math.max(0,refs.indexOf(previous)));
  }
  const decorate=n=>{
   if(n.querySelector(':scope>.kci-track-grid'))return;
   const summary=n.querySelector(':scope>summary'),progress=n.querySelector(':scope>.kpm-progress');if(!summary||!progress)return;
   n.classList.add('kci-track-card');summary.classList.add('kci-track-hero');
   const nodes=[...n.children].filter(x=>x!==summary&&x!==progress);
   const grid=e('div','kci-track-grid'),flow=e('section','kci-track-flow'),details=e('section','kci-track-details');
   flow.append(progress);details.append(header('⌖','Order and delivery details'),...nodes);grid.append(flow,details);n.append(grid);
  };
  rows.forEach(decorate);
  function filterRows(forceOpen=false){
   const selected=rows[Number(s.value)]||rows[0];selectRecord.set(trackingHost,selected.dataset.kciTrackRef);
   for(const n of rows){const show=n===selected,was=n.classList.contains('kci-track-hidden');n.classList.toggle('kci-track-hidden',!show);if(show&&(forceOpen||was||!n.dataset.kciShown)){n.open=true;n.dataset.kciShown='1'}}
  }
  s.onchange=()=>filterRows(true);filterRows();
 }
 window.KPMCustomerTracking={choose(ref){if(active()&&typeof ref==='string'&&ref.length<=200)selectRecord.set(trackingHost,ref)}};
 function setAddresses(host){
  const a=area(host);if(!a||!a.querySelector(':scope>p')?.textContent.includes('of 20 addresses saved'))return;
  a.classList.add('kci-address-area');
  if(a.querySelector(':scope>.kci-address-grid'))return;
  const records=[...a.querySelectorAll(':scope>.record')],grid=e('div','kci-address-grid');
  for(const row of records){
   row.classList.add('kci-address-card');addIcon(row.querySelector(':scope>strong'),'⌂');
   const buttons=[...row.querySelectorAll(':scope>button')];if(buttons.length){const actions=e('div','kci-address-actions');actions.append(...buttons);row.append(actions)}grid.append(row);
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
  row.classList.add('kci-points-card');row.prepend(header('✳','KPM Rewards'));
  const p=[...row.querySelectorAll(':scope>p')];
  const rules=p.find(x=>x.textContent.startsWith('Earn 5 points for every 2 delivered orders'));
  const delivered=p.find(x=>x.textContent.includes('qualifying delivered orders')),debt=p.find(x=>x.textContent.startsWith('Points reversal debt:'));
  const grid=e('div','kci-rewards-grid'),how=e('section','kci-info-card');how.append(header('↗','How rewards work'));if(rules)how.append(rules);
  const activity=e('section','kci-info-card kci-rewards-activity');activity.append(header('≡','Points activity summary'));if(delivered)activity.append(delivered);if(debt)activity.append(debt);
  activity.append(e('p',null,'This summary reflects recorded qualifying orders and the available rewards balance.'));
  grid.append(row,how,activity);a.append(grid);
 }
 function placeCare(){
  const panel=document.getElementById('kpm-support-panel');if(!panel||!careSlot)return;
  const inside=active()&&supportTab&&!supportTab.classList.contains('hidden')&&wide.matches;
  if(inside){if(panel.parentElement!==careSlot)careSlot.append(panel);panel.classList.add('kci-care-embedded')}
  else if(panel.parentElement===careSlot){panel.classList.remove('kci-care-embedded');document.body.append(panel)}
 }
 let scheduled=false,stopped=false;
 const render=()=>{
  scheduled=false;if(stopped)return;
  if(active()){setTracking();for(const host of addressHosts)setAddresses(host);setRewards();}
  placeCare();
 };
 function queue(){if(!scheduled){scheduled=true;queueMicrotask(render)}}
 // Observer scopes are limited to already-rendered live results, not any
 // account object, network state, store or browser storage.
 const resultsObserver=new MutationObserver(queue);
 for(const host of [trackingHost,...addressHosts,rewardsHost].filter(Boolean))resultsObserver.observe(host,{childList:true,subtree:true});
 const tabObserver=new MutationObserver(queue);if(supportTab)tabObserver.observe(supportTab,{attributes:true,attributeFilter:['class']});
 wide.addEventListener?.('change',queue);
 window.addEventListener('kpm-signed-in',queue);
 window.addEventListener('kpm-signed-out',()=>{selectRecord.delete(trackingHost);queue()});
 render();
})();
