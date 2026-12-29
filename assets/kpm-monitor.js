(()=>{
"use strict";
const $=id=>document.getElementById(id),panel=$("tab-dashboard"),period=$("order-period"),status=$("dashboard-order-status");
const text=(id,value)=>$(id).textContent=String(value);
const date=d=>d.toISOString().slice(0,10);
const time=()=>new Date().toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",second:"2-digit"})+" IST";
const money=(n,c)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:c,minimumFractionDigits:0,maximumFractionDigits:2}).format(n/100);
function sum(rows){
 const values=new Map();
 for(const r of rows)values.set(r.currency,(values.get(r.currency)||0)+r.amount);
 return [...values].map(([c,n])=>money(n,c)).join(" + ")||money(0,"INR");
}
const labels={requested:"Placed",accepted:"Confirmed",packed:"Processing",shipped:"Dispatched",canceled:"Cancelled"};
function label(value){
 const key=String(value||"unknown").trim().toLowerCase().replace(/[ -]/g,"_");
 return Object.hasOwn(labels,key)?labels[key]:key.replaceAll("_"," ").replace(/^./,s=>s.toUpperCase());
}
const stages=["Placed","Confirmed","Processing","Dispatched","Delivered","Return requested","Returned","Refund pending","Refunded","Cancelled","Rejected"];
for(const stage of stages)status.add(new Option(stage,stage));
let data=[],filtered=[],last="",range="",timer,controller,version=0,applied=null,measure="orders",ownerMeasure="value",prior=null,priorRange="",priorChecked=0,accountId=null;
const ownerV3=()=>window.KPMAuth?.getUser()?.role==="admin"&&window.KPMAuth.getUser().superAdmin===true&&document.body.classList.contains("kpm-v3-staff")&&document.body.dataset.kpmVisualRole==="superadmin";
const visible=()=>!document.hidden&&panel.classList.contains("active")&&window.KPMAuth?.getUser()?.role==="admin";
function dates(){
 if(period.value==="custom")return applied;
 const now=new Date(Date.now()+330*60000),to=date(now);
 if(period.value==="seven")now.setUTCDate(now.getUTCDate()-6);
 if(period.value==="week")now.setUTCDate(now.getUTCDate()-(now.getUTCDay()+6)%7);
 if(period.value==="month")now.setUTCDate(1);
 if(period.value==="year")now.setUTCMonth(0,1);
 const from=date(now);
 $("order-from").value=from;$("order-to").value=to;
 return {from,to};
}
// Bucket long periods without drawing a bar for every day in a year.
function kpiCaptions(){
 const values=[["kpi-gmv","Order totals, including cancellations"],["kpi-orders","In selected period"]];
 for(const [id,base] of values){const el=$(id)?.parentElement.querySelector("em");if(el){el.textContent=base;el.title=base;}}
 const delivered=$("kpi-delivered")?.parentElement.querySelector("em");if(delivered)delivered.textContent=data.length?Math.round(data.filter(o=>o.stage==="Delivered").length/data.length*100)+"% of selected orders":"Completed delivery";
 if(!prior)return;
 const currencies=[...new Set([...data,...prior].map(o=>o.currency))];
 for(const [id,current,previous] of [["kpi-orders",data.length,prior.length],["kpi-gmv",data.reduce((n,o)=>n+o.amount,0),prior.reduce((n,o)=>n+o.amount,0)]]){
  if(id==="kpi-gmv"&&currencies.length!==1)continue;
  const el=$(id)?.parentElement.querySelector("em");if(!el)continue;
  if(previous>0){const delta=(current/previous-1)*100;el.textContent=(delta>=0?"+":"")+delta.toFixed(1)+"% vs prior period";}
  else el.textContent="No previous value";
 }
}
// Super Admin's original Sales line view uses exactly the already-authorized
// complete period buckets; no smoothing overshoot, missing-series interpolation,
// estimated amounts, or invented comparison. Orders and ordinary Admin remain bars.
function drawOwnerSales(host,axis,bins,priorBins,ceiling,rangeLabel,fmt){
 const plot=document.createElement("div");plot.className="kaxo-line-plot";host.classList.add("kaxo-line-chart");host.append(axis,plot);
 const svgNS="http://www.w3.org/2000/svg",svg=(tag,attrs={})=>{const n=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
 const canvas=svg("svg",{viewBox:"0 0 600 160",preserveAspectRatio:"none",role:"img",
  "aria-label":"Order value by period: "+bins.map((v,i)=>rangeLabel(i)+": "+fmt(v)+(priorBins?"; previous "+fmt(priorBins[i]):"")).join(", ")+(priorBins?"":"; previous period unavailable")});
 const defs=svg("defs"),gradient=svg("linearGradient",{id:"kaxo-sales-area",x1:0,y1:0,x2:0,y2:1});gradient.append(svg("stop",{offset:"0%","stop-color":"#0d8665","stop-opacity":".25"}),svg("stop",{offset:"100%","stop-color":"#0d8665","stop-opacity":".035"}));defs.append(gradient);canvas.append(defs);
 const coords=values=>values.map((v,i)=>({x:values.length===1?300:600*i/(values.length-1),y:160*(1-Math.max(0,Math.min(ceiling,v))/ceiling)}));
 const path=points=>points.map((p,i)=>{if(!i)return "M "+p.x+" "+p.y;const prev=points[i-1],mid=(prev.x+p.x)/2;return "C "+mid+" "+prev.y+" "+mid+" "+p.y+" "+p.x+" "+p.y;}).join(" ");
 const current=coords(bins);
 if(current.length>1)canvas.append(svg("path",{d:path(current)+" L "+current.at(-1).x+" 160 L "+current[0].x+" 160 Z",fill:"url(#kaxo-sales-area)"}));
 if(priorBins){const previous=coords(priorBins);if(previous.length>1)canvas.append(svg("path",{d:path(previous),fill:"none",stroke:"#d69a38","stroke-width":2,"stroke-dasharray":"6 6","stroke-linecap":"round","vector-effect":"non-scaling-stroke"}));else canvas.append(svg("circle",{cx:previous[0].x,cy:previous[0].y,r:3,fill:"#d69a38","vector-effect":"non-scaling-stroke"}));}
 if(current.length>1)canvas.append(svg("path",{d:path(current),fill:"none",stroke:"#0d8665","stroke-width":2.5,"stroke-linecap":"round","vector-effect":"non-scaling-stroke"}));
 current.forEach((p,i)=>{const marker=svg("circle",{cx:p.x,cy:p.y,r:3.5,fill:"white",stroke:"#0d8665","stroke-width":1.7,"vector-effect":"non-scaling-stroke"}),title=svg("title");title.textContent=rangeLabel(i)+" · "+fmt(bins[i])+(priorBins?" · previous "+fmt(priorBins[i]):"");marker.append(title);canvas.append(marker);const label=document.createElement("small");label.className="kaxo-trend-label";label.textContent=rangeLabel(i).split(" – ")[0];label.title=rangeLabel(i);label.style.left=p.x/6+"%";plot.append(label);});plot.prepend(canvas);
}
function drawTrend(){
 const host=$("ka-chart"),note=$("kai-chart-note"),buttons=[...panel.querySelectorAll("[data-kai-chart]")];
 host.replaceChildren();host.classList.remove("kaxo-line-chart");kpiCaptions();
 const lead=ownerV3();for(const b of buttons)if(b.dataset.kaiChart==="value")b.textContent=lead?"Sales":"Order value";
 if(note)note.textContent="";
 if(!last){for(const button of buttons)button.disabled=true;return;}
 const currencies=[...new Set([...data,...(prior||[])].map(o=>o.currency))],mixed=currencies.length>1;
 if(mixed){if(lead&&ownerMeasure==="value")ownerMeasure="orders";else if(!lead&&measure==="value")measure="orders";}
 const selectedMeasure=lead?ownerMeasure:measure;
 for(const button of buttons){button.disabled=button.dataset.kaiChart==="value"&&mixed;button.setAttribute("aria-pressed",String(button.dataset.kaiChart===selectedMeasure));}
 if(mixed&&note)note.textContent="Order value chart unavailable for mixed currencies.";
 const label=$("kax-prior-label");if(label)label.textContent=prior===null?"Previous period unavailable":"Previous period";
 const [from,to]=range.split(" → ");
 const start=Date.parse(from),days=1+Math.round((Date.parse(to)-start)/86400000);
 const width=Math.ceil(days/7),bins=Array.from({length:Math.ceil(days/width)},()=>0),priorBins=prior===null?null:Array.from({length:bins.length},()=>0);
 const currency=currencies[0]||"INR",valueMode=selectedMeasure==="value";
 for(const row of data){
  const index=Math.floor((Date.parse(row.day)-start)/86400000/width);
  if(index>=0&&index<bins.length)bins[index]+=valueMode?row.amount:1;
 }
 if(priorBins){const prevStart=start-days*86400000;for(const row of prior){const i=Math.floor((Date.parse(row.day)-prevStart)/86400000/width);if(i>=0&&i<priorBins.length)priorBins[i]+=valueMode?row.amount:1;}}
 const max=Math.max(1,...bins,...(priorBins||[])),step=Math.max(1,Math.ceil(max/4)),ceiling=step*4;
 const format=(day,weekday=false)=>new Date(start+day*86400000).toLocaleDateString("en-IN",
  {timeZone:"UTC",...(weekday?{weekday:"short"}:{day:"numeric",month:"short"})});
 const fmt=n=>valueMode?money(n,currency):String(n);
 const axis=document.createElement("div"),plot=document.createElement("div");axis.className="kai-axis";plot.className="kai-plot";
 axis.setAttribute("aria-hidden","true");
 for(let i=4;i>=0;i--){const tick=document.createElement("small");tick.textContent=fmt(i*step);axis.append(tick);}
 if(lead&&valueMode){const rangeLabel=i=>{const offset=i*width,end=Math.min(days-1,offset+width-1);return format(offset)+(end===offset?"":" – "+format(end));};drawOwnerSales(host,axis,bins,priorBins,ceiling,rangeLabel,fmt);return;}
 host.append(axis,plot);
 for(const [i,count] of bins.entries()){
  const offset=i*width,end=Math.min(days-1,offset+width-1);
  const column=document.createElement("div"),bar=document.createElement("span"),caption=document.createElement("small");
  column.className="kai-column";bar.className="kai-bar";caption.className="kai-tick";
  const title=format(offset)+(end===offset?"":" – "+format(end))+" · "+fmt(count)+(valueMode?"":" orders");
  column.title=title;column.setAttribute("aria-label",title);column.setAttribute("role","img");
  bar.style.height=(Math.max(0,count)/ceiling*100)+"%";
  bar.classList.toggle("kai-zero",count===0);
  const value=document.createElement("b");value.textContent=fmt(count);bar.append(value);
  if(priorBins){const previous=document.createElement("span");previous.className="kai-bar kax-prior-bar";previous.style.height=(Math.max(0,priorBins[i])/ceiling*100)+"%";previous.classList.toggle("kai-zero",priorBins[i]===0);previous.title="Previous period · "+fmt(priorBins[i]);previous.setAttribute("aria-label",previous.title);column.style.setProperty("--kax-prior","1");column.append(bar,previous);column.setAttribute("aria-label",title+"; "+previous.title);}
  caption.textContent=format(offset);
  if(!priorBins)column.append(bar);column.append(caption);plot.append(column);
 }
 const heading=$("kai-chart-title");if(heading)heading.textContent="Order performance";
}
for(const button of panel.querySelectorAll("[data-kai-chart]"))button.addEventListener("click",()=>{if(ownerV3())ownerMeasure=button.dataset.kaiChart;else measure=button.dataset.kaiChart;drawTrend()});
function fill(id,rows){
 const body=$(id);body.replaceChildren();
 for(const row of rows){
  const tr=body.insertRow();
  for(const [i,value] of row.entries()){
   const cell=tr.insertCell();
   if(id==="dashboard-order-rows"&&i===4){
    const badge=document.createElement("span");badge.className="pill";
    if(["Cancelled","Rejected"].includes(value))badge.classList.add("ka-negative");
    else if(!["Delivered","Refunded"].includes(value))badge.classList.add("pending");
    badge.textContent=value;cell.append(badge);
   }else cell.textContent=value;
  }
 }
}
function renderOrders(){
 const q=$("dashboard-order-search").value.trim().toLowerCase();
 filtered=data.filter(o=>(!status.value||o.stage===status.value)&&("#"+(o.orderNumber||o.id)+" "+o.id+" "+o.customer).toLowerCase().includes(q));
 const host=$("dashboard-order-rows");host.replaceChildren();
 for(const o of filtered){
  const tr=host.insertRow();const id=tr.insertCell(),ref=document.createElement("strong"),day=document.createElement("small");ref.textContent="#"+(o.orderNumber||o.id);day.textContent=o.day;day.className="kax-v3-cell";id.append(ref,day);const classicDay=tr.insertCell();classicDay.className="kax-classic-only";classicDay.textContent=o.day;
  const product=tr.insertCell();product.className="kax-v3-cell";product.textContent=o.productName||"—";if(!o.productName)product.title="Product details are not included in the dashboard feed. Open Orders for authorized details.";
  tr.insertCell().textContent=o.customer;tr.insertCell().textContent=money(o.amount,o.currency);
  const pay=tr.insertCell();pay.className="kax-v3-cell";pay.textContent=o.paymentMethod||"—";if(!o.paymentMethod)pay.title="Payment method is not included in the dashboard feed.";
  const badge=document.createElement("span");badge.className="pill";badge.dataset.stage=o.stage;
  if(["Cancelled","Rejected"].includes(o.stage))badge.classList.add("ka-negative");else if(!["Delivered","Refunded"].includes(o.stage))badge.classList.add("pending");badge.textContent=o.stage;
  tr.insertCell().append(badge);tr.insertCell().textContent=o.tracking;
 }

 $("dashboard-order-empty").hidden=!!filtered.length||!last;
 $("export-order-report").disabled=!filtered.length;
}
function render(items,counts){
 data=items.map(o=>{
  const shipments=o.shipments.map(s=>label(s.status));
  let stage=label(o.status);if(stage==="Requested")stage="Placed";if(stage==="Accepted")stage="Confirmed";
  if(["Placed","Confirmed","Processing","Dispatched"].includes(stage)&&shipments.length){
   if(shipments.every(s=>s==="Delivered"))stage="Delivered";
   else if(shipments.includes("Dispatched"))stage="Dispatched";
   if(shipments.every(s=>s==="Returned"))stage="Returned";
  }
  if(shipments.includes("Return requested")&&stage!=="Returned")stage="Return requested";
  const tracking=o.shipments.map(s=>[s.tracking,label(s.status)].filter(Boolean).join(" · ")).join(", ")||"—";
  return {...o,stage,tracking};
 }).sort((a,b)=>b.day.localeCompare(a.day)||b.id.localeCompare(a.id));
 for(const key of ["categories","drafts","live"])text("monitor-"+key,counts?.[key]??'—');
 const numbers=new Map(stages.map(s=>[s,0])),cases=[],paid=[];
 let pending=0;
 for(const o of data){
  numbers.set(o.stage,(numbers.get(o.stage)||0)+1);
  const ret=["Return requested","Returned"].includes(o.stage)?o.stage:"—";
  if(!o.refunds.length&&(ret!=="—"||["Refund pending","Refunded"].includes(o.stage))){
   if(o.stage==="Refund pending")pending++;
   cases.push(["—",o.orderNumber||o.id,o.day,"—",ret,ret==="—"?o.stage:"—"]);
  }
  for(const r of o.refunds){
   const state=label(r.status);
   if(["Pending","Processing","Requested","Placed","Refund pending","Initiated"].includes(state))pending++;
   if(["Paid","Processed","Completed","Refunded","Succeeded","Success"].includes(state))paid.push({...r,currency:o.currency});
   cases.push([r.id,o.orderNumber||o.id,o.day,money(r.amount,o.currency),ret,state]);
  }
 }
 const returns=numbers.get("Return requested");
 drawTrend();text("ka-returns",returns);
 text("kpi-orders",data.length);text("kpi-gmv",sum(data));
 for(const stage of ["Confirmed","Dispatched","Delivered"])text("kpi-"+stage.toLowerCase(),numbers.get(stage));
 text("kpi-returns",returns);text("kpi-refund-pending",pending);text("kpi-refunded",sum(paid));
 text("return-summary",returns);text("refund-summary",pending);
 const list=$("order-stage-list");list.replaceChildren();
 for(const [stage,count] of numbers){
  if(![...status.options].some(o=>o.value===stage))status.add(new Option(stage,stage));
  const row=document.createElement("div"),title=document.createElement("div"),bar=document.createElement("progress");
  title.style.cssText="display:flex;justify-content:space-between;font-size:12px";
  const name=document.createElement("b");name.textContent=stage;title.append(name,String(count));
  bar.style.cssText="width:100%;height:8px;accent-color:#1e563b";bar.max=data.length||1;bar.value=count;row.append(title,bar);list.append(row);
 }
 fill("dashboard-return-rows",cases);$("dashboard-return-empty").hidden=!!cases.length;
 renderOrders();
}
function clear(){
 last="";data=[];filtered=[];prior=null;priorRange="";priorChecked=0;const prevLabel=$("kax-prior-label");if(prevLabel)prevLabel.textContent="Previous period unavailable";text("ka-returns","");drawTrend();panel.querySelectorAll("#order-kpis .stat:not(.kaxo-only) strong,#ka-secondary strong,#return-summary,#refund-summary,#monitor-categories,#monitor-live,#monitor-drafts").forEach(e=>e.textContent="—");
 $("order-stage-list").replaceChildren();fill("dashboard-return-rows",[]);$("dashboard-return-empty").hidden=true;renderOrders();
}
function stop(){clearTimeout(timer);version++;controller?.abort();}
async function comparePeriod(d,n,signal){
 const from=Date.parse(d.from),to=Date.parse(d.to),days=1+Math.round((to-from)/86400000);
 if(!Number.isFinite(days)||days<1||days>31)return;
 if(priorRange===range&&priorChecked&&Date.now()-priorChecked<600000)return;
 const key=range,identity=window.KPMAuth.getUser()?.id,rows=[],seen=new Set();
 prior=null;
 try{
  const dates={from:date(new Date(from-days*86400000)),to:date(new Date(from-86400000))};let after="";
  // A response is comparable only if the entire previous period was loaded.
  for(let page=0;page<4;page++){
   const response=await window.KPMAuth.request("/api/commerce/monitor?"+new URLSearchParams({...dates,after}),{signal,cache:"no-store"});
   if(!response.ok)throw Error("Comparison unavailable");
   const result=await response.json();
   if(!Array.isArray(result.items)||n!==version||!visible()||identity!==window.KPMAuth.getUser()?.id||range!==key)return;
   for(const row of result.items){if(typeof row.id!=="string"||seen.has(row.id)||typeof row.day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(row.day)||row.day<dates.from||row.day>dates.to||!Number.isSafeInteger(row.amount)||row.amount<0||typeof row.currency!=="string"||!/^[A-Z]{3}$/.test(row.currency))throw Error("Invalid comparison data");seen.add(row.id);rows.push(row);}
   after=result.next;
   if(!after){prior=rows;priorRange=key;priorChecked=Date.now();drawTrend();return;}
  }
 }catch{}
 if(n===version&&visible()&&identity===window.KPMAuth.getUser()?.id&&range===key){prior=null;priorRange=key;priorChecked=Date.now();drawTrend();}
}
async function refresh(){
 stop();if(!visible())return;
 const id=window.KPMAuth.getUser()?.id;if(id!==accountId){accountId=id;range="";clear();}
 const n=version,d=dates();if(!d)return;
 const key=d.from+" → "+d.to;
 if(key!==range){range=key;clear();}
 text("period-label",key);text("monitor-state","Updating…");
 controller=new AbortController();const signal=controller.signal;
 const request=controller,timeout=setTimeout(()=>request.abort(),25000);
 try{
  let after="",counts;const rows=[];
  do{
   const params=new URLSearchParams({...d,after});
   const response=await window.KPMAuth.request("/api/commerce/monitor?"+params,{signal,cache:"no-store"});
   if(response.status===401||response.status===403){if(n===version)clear();throw Error("Sign in again");}
   if(!response.ok)throw Error();
   const result=await response.json();
   if(n!==version)return;
   if(!after)counts=result.catalogue;
   rows.push(...result.items);after=result.next;
  }while(after);
  if(!visible()||n!==version)return;
  last=time();render(rows,counts);text("monitor-state","Updated "+last);
  await comparePeriod(d,n,signal);
 }catch(e){
  if(n===version)text("monitor-state",e.message==="Sign in again"?e.message:last?"Update failed · Last updated "+last:"Data unavailable · Retrying");
 }finally{
  clearTimeout(timeout);
  if(n===version&&visible())timer=setTimeout(refresh,60000);
 }
}
function apply(){
 if(period.value==="custom"){
  const from=$("order-from").value,to=$("order-to").value;
  if(!from||!to||from>to){text("monitor-state","Choose a valid start and end date.");return;}
  applied={from,to};
 }
 refresh();
}
period.onchange=()=>{const custom=period.value==="custom";$("ka-range").hidden=!custom;$("order-from").disabled=$("order-to").disabled=!custom;apply();};
$("apply-order-period").onclick=apply;$("monitor-refresh").onclick=apply;
$("dashboard-order-search").oninput=renderOrders;status.onchange=renderOrders;
$("export-order-report").onclick=()=>{
 if(!visible()||!filtered.length)return;
 const rows=[["Order number","Internal order ID","Order date (IST)","Customer","Amount","Currency","Status","Tracking"],...filtered.map(o=>[o.orderNumber||o.id,o.id,o.day,o.customer,(o.amount/100).toFixed(2),o.currency,o.stage,o.tracking])];
 const escape=value=>{const s=String(value);return '"'+(/^\s*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';};
 const csv=rows.map(r=>r.map(escape).join(",")).join("\r\n");
 const link=document.createElement("a");link.download="KPM-orders-"+range.slice(0,10)+".csv";
 link.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
let active=panel.classList.contains("active");
new MutationObserver(()=>{const next=panel.classList.contains("active");if(next!==active){active=next;refresh();}}).observe(panel,{attributes:true,attributeFilter:["class"]});
let ownerMode=ownerV3();new MutationObserver(()=>{const next=ownerV3();if(next!==ownerMode){ownerMode=next;drawTrend();}}).observe(document.body,{attributes:true,attributeFilter:["class","data-kpm-visual-role"]});
window.addEventListener("kpm-signed-in",refresh);
window.addEventListener("kpm-signed-out",()=>{stop();accountId=null;ownerMeasure="value";$("dashboard-order-search").value="";status.value="";clear();text("monitor-state","Waiting for data");});
document.addEventListener("visibilitychange",refresh);
window.addEventListener("online",refresh);
window.addEventListener("pageshow",e=>{if(e.persisted)refresh();});
window.addEventListener("pagehide",stop);
clear();period.onchange();
})();