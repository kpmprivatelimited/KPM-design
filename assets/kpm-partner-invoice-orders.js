/* Partner-owned delivered order register, read-only. The existing editable
   invoice template is not the marketplace's issued customer invoice. */
(()=>{
 "use strict";
 const $=id=>document.getElementById(id),list=$("partner-invoice-order-rows"),status=$("partner-invoice-order-status"),more=$("partner-invoice-order-more"),editor=$("partner-invoice-editor"),open=$("partner-open-draft");if(!list||!editor)return;
 const user=()=>window.KPMAuth?.getUser(),valid=()=>user()?.role==="partner";let generation=0,offset=0,loading=false,orders=new Map();
 const text=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=value;if(cls)n.className=cls;return n};
 const clear=()=>{generation++;offset=0;loading=false;orders.clear();list.replaceChildren();more.hidden=true;more.disabled=false;editor.hidden=true;open.textContent="＋ Create invoice draft";status.textContent="Sign in to load your delivered orders."};
 function render(){list.replaceChildren();for(const o of orders.values()){
  const row=text("div","","kpx-invoice-order-row"),id=text("div",""),amount=text("b",Number.isSafeInteger(o.totalMinor)&&o.totalMinor>=0?new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(o.totalMinor/100):"Value not recorded");
  id.append(text("b",o.orderNumber||o.id),text("small",new Date(String(o.createdAt||"").replace(" ","T")+"Z").toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"})));
  const link=text("a","View orders","btn alt");link.href="../#tab-orders";
  row.append(id,amount,link);list.append(row);
 }if(!orders.size)list.append(text("p","No delivered orders in loaded results.","muted"));}
 async function fetchPage(){
  if(!valid()||loading)return;const gen=generation,account=user()?.id;loading=true;more.disabled=true;status.textContent="Loading your authorized orders…";
  try{
   const res=await KPMAuth.request("/api/commerce/orders?limit=100&offset="+offset,{cache:"no-store",signal:AbortSignal.timeout(15000)});if(gen!==generation||!valid()||user()?.id!==account)return;
   if(!res.ok)throw Error();const data=(await res.json()).data;if(gen!==generation||!valid()||user()?.id!==account)return;if(!Array.isArray(data)||data.length>100)throw Error();
   for(const o of data)if(o?.status==="delivered"&&typeof o.id==="string")orders.set(o.id,o);offset+=data.length;more.hidden=data.length<100;status.textContent=orders.size+" delivered "+(orders.size===1?"order":"orders")+" among "+offset+" loaded orders.";render();
  }catch{if(gen===generation){status.textContent="Unable to load delivered orders. Try again.";more.hidden=false;}}
  finally{if(gen===generation){loading=false;more.disabled=false;}}
 }
 function start(){clear();const name=$("partner-invoice-user");if(name)name.textContent=valid()?(user().name||user().username||"Business partner"):"Business partner";if(valid())fetchPage();}
 open.onclick=()=>{if(!valid())return;editor.hidden=!editor.hidden;open.textContent=editor.hidden?"＋ Create invoice draft":"Close invoice draft";if(!editor.hidden)editor.scrollIntoView({block:"start"});};
 more.onclick=fetchPage;window.addEventListener("kpm-signed-in",start);window.addEventListener("kpm-signed-out",start);if(valid())start();
})();
