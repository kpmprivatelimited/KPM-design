/* Exact reference hierarchy, built over existing authorized UI. No mock
   metrics or identity-switch controls. Existing handlers remain authoritative. */
(()=>{
 "use strict";
 const d=document;if(!d.body.classList.contains("ka-admin"))return;
 const enabled=()=>d.body.classList.contains("kpm-v3-staff")&&!!d.body.dataset.kpmVisualRole;
 const identity=d.querySelector(".kax-header-role span"),workspace=d.querySelector(".kax-workspace-role");
 let lastEnabled;
 function badge(){const visual=enabled();if(visual!==lastEnabled){lastEnabled=visual;const advanced=d.querySelector(".kax-recent-advanced");if(advanced)advanced.open=!visual;for(const x of d.querySelectorAll(".kax-order-advanced"))x.open=!visual;}const role=d.body.dataset.kpmVisualRole;const user=window.KPMAuth?.getUser();const name=user?.name||user?.username||"";d.querySelector(".kax-name").textContent=name;d.querySelector(".kax-initials").textContent=name.split(/\s+/).slice(0,2).map(n=>n[0]||"").join("").toUpperCase();if(identity)identity.textContent=role==="superadmin"?"Super Admin":"Admin";if(workspace)workspace.textContent=role==="superadmin"?"Super Admin access":"Custom access";}
 new MutationObserver(badge).observe(d.body,{attributes:true,attributeFilter:["data-kpm-visual-role","class"]});window.addEventListener("kpm-signed-in",badge);window.addEventListener("kpm-signed-out",badge);badge();
 const orderHost=d.querySelector('#tab-orders [data-live="orders"]');
 function moveRefresh(){
  if(!orderHost)return;
  const details=orderHost.querySelector(".kax-order-advanced"),refresh=[...orderHost.children].find(x=>x.tagName==="BUTTON"&&x.textContent.trim()==="Refresh");
  if(details&&refresh)details.querySelector(".kax-advanced-content").append(refresh);
 }
 if(orderHost)new MutationObserver(moveRefresh).observe(orderHost,{childList:true,subtree:true});
 window.KPMAdminExact=Object.freeze({
  orderToolbar(host,state){
   const details=d.createElement("details"),summary=d.createElement("summary"),content=d.createElement("div");
   details.className="kax-order-advanced";summary.textContent="Filters";content.className="kax-advanced-content";
   details.open=!enabled();details.append(summary,content);
   for(const field of [state,...host.querySelectorAll('input[type="date"]')])content.append(field);
   host.append(details);
  }
 });
})();
