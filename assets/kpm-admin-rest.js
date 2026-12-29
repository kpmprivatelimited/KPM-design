/* Admin-only remaining interiors. The existing authorized renderers own all reads,
 * writes, permission checks, order transitions, media and business data. */
(()=>{
 "use strict";
 if(!document.body.classList.contains("ka-admin"))return;
 const doc=document,node=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 function segmented(choices,label,onPick){
  const bar=node("div",null,"kai-rest-segment kai-segment");bar.setAttribute("role","group");bar.setAttribute("aria-label",label);
  for(const [value,text] of choices){const b=node("button",text);b.type="button";b.dataset.value=value;b.setAttribute("aria-pressed","false");b.addEventListener("click",()=>onPick(value));bar.append(b);}
  return {bar,select(value){for(const b of bar.children)b.setAttribute("aria-pressed",String(b.dataset.value===value));}};
 }
 function roster(select,table){
  if(!select||!table)return;
  const entries=[...select.options].map(o=>[o.value,o.value?o.text:"All"]);
  const bar=segmented(entries,"Quick account status filter",value=>{select.value=value;select.dispatchEvent(new Event("change",{bubbles:true}));bar.select(value)});
  select.closest(".toolbar").before(bar.bar);select.addEventListener("change",()=>bar.select(select.value));bar.select(select.value);
  const initials=()=>{
   for(const r of table.rows){if(r.cells.length<2)continue;const cell=r.cells[0],name=cell.querySelector("b")?.textContent||cell.textContent;cell.dataset.kaiInitial=[...name.trim().split(/\s+/).slice(0,2).map(x=>[...x][0]||"")].join("").toUpperCase();}
  };
  new MutationObserver(initials).observe(table,{childList:true});initials();
 }
 roster(doc.getElementById("customer-admin-status"),doc.getElementById("customer-admin-rows"));
 roster(doc.getElementById("partner-status-filter"),doc.getElementById("partner-list-rows"));

 function filterRecords(host,container,choices,label,placeholder){
  const controls=node("div",null,"kai-rest-filter"),search=node("input");search.type="search";search.placeholder=placeholder;search.setAttribute("aria-label",placeholder);
  const empty=node("p","No matching records.","kai-rest-no-match");empty.hidden=true;let kind="";
  const render=()=>{
   let shown=0;const q=search.value.trim().toLowerCase();
   for(const card of container.children){if(!card.hasAttribute("data-kai-record"))continue;const match=(!kind||card.dataset.kaiRecord===kind)&&(!q||card.textContent.toLowerCase().includes(q));card.hidden=!match;if(match)shown++;}
   empty.hidden=shown>0||!container.querySelector("[data-kai-record]");
  };
  if(choices.length){const bar=segmented(choices,label,value=>{kind=value;bar.select(value);render()});bar.select("");controls.append(bar.bar);}
  controls.append(search);search.addEventListener("input",render);host.insertBefore(controls,container);container.after(empty);
  return render;
 }
 const statusTone=(value,kind="review")=>{
  if(["approved","published","active","verified"].includes(value))return "positive";
  if(["rejected","archived","expired","suspended"].includes(value))return "negative";
  if(["pending","pending_review","draft","scheduled"].includes(value))return "pending";
  return "neutral";
 };
 function badge(value,label){const b=node("span",label||String(value||"Not recorded"),"kai-rest-badge");b.dataset.tone=statusTone(value);return b;}
 const ordersByGroup={
  delivery:{shipments:new Set(["accepted","packed","shipped","delivered"]),returns:new Set(["return_requested","returned","refund_pending","refunded"])},
  payments:{refunds:new Set(["returned","refund_pending","refunded"])}
 };
 window.KPMAdminRest=Object.freeze({
  queueControls(host,state,attention,mode){
   let group="",changing=false;
   const choices=mode==="delivery"?[["","All orders"],["shipments","Shipments"],["returns","Returns"]]:[["","All payments"],["review","Pending verification"],["refunds","Refunds"]];
   const initial=()=>attention.value==="review"?(mode==="delivery"?"returns":"review"):"";
   const bar=segmented(choices,mode==="delivery"?"Delivery and returns view":"Payment view",value=>{
    group=value;state.value="";attention.value=value==="review"?"review":"";bar.select(value);changing=true;attention.dispatchEvent(new Event("input",{bubbles:true}));changing=false;
   });
   attention.addEventListener("input",()=>{if(!changing)group=initial();bar.select(group);});
   group=initial();bar.select(group);host.prepend(bar.bar);
   return order=>{
    if(!doc.body.classList.contains("kpm-v3-staff"))return true;
    if(!group||group==="review")return true;
    return !!ordersByGroup[mode]?.[group]?.has(order.status);
   };
  },
  reviewCard(card,item){
   card.classList.add("kai-review-card");card.dataset.kaiRecord=item.moderation_status||"unknown";
   const header=card.firstElementChild;if(header)header.classList.add("kai-review-title");
   const status=badge(item.moderation_status);card.insertBefore(status,header?.nextSibling||null);
   const stars=node("div",null,"kai-review-stars");const rating=Number(item.rating);
   if(Number.isInteger(rating)&&rating>=1&&rating<=5){stars.textContent="★".repeat(rating)+"☆".repeat(5-rating);stars.setAttribute("aria-hidden","true");card.insertBefore(stars,status.nextSibling);}
  },
  reviewBoard(host,list){filterRecords(host,list,[["","All"],["pending","Pending"],["approved","Approved"],["rejected","Rejected"]],"Review status","Search reviews")();},
  rewardCard(card,item){
   card.classList.add("kai-reward-card");card.dataset.kaiRecord="reward";
   const points=Number(item.available_points??Math.max(0,item.points_balance));if(Number.isFinite(points)&&points>=20)card.append(badge("active","20+ available points"));
  },
  rewardBoard(host,list){filterRecords(host,list,[],"Reward accounts","Find customer ID or points")();},
  campaignCard(card,item,state){
   card.classList.add("kai-campaign-card");card.dataset.kaiRecord=item.kind||"unknown";card.dataset.theme=["grove","sunrise","ocean","rose"].includes(item.theme)?item.theme:"grove";
   if(card.firstElementChild)card.firstElementChild.classList.add("kai-campaign-title");
   card.prepend(badge(state,[item.kind,state].filter(Boolean).join(" · ")));
  },
  campaignBoard(host,list){filterRecords(host,list,[["","All"],["offer","Offers"],["banner","Banners"],["announcement","Announcements"]],"Promotion type","Search promotions")();}
 });
})();
