/* Uses the authored KPM dashboard, without its former demo data or demo scripts. */
window.KPMAdminUI=(()=>{
"use strict";
const el=id=>document.getElementById(id), money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(n/100);
const dateKey=value=>{const d=new Date(typeof value==="string"&&/^\d{4}-\d{2}-\d{2} /.test(value)?value.replace(" ","T")+"Z":value);if(!Number.isFinite(+d))return "";return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(d);};
const stageNames={requested:"Placed",accepted:"Confirmed",delivered:"Delivered",cancelled:"Cancelled",rejected:"Rejected"};
const serviceNames={payments:"Payments",campaigns:"Offers",support:"Support",reviews:"Reviews"};
let records=null,shown=[],selected="dashboard";
function elem(tag,text){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;}
function select(tab){
 selected=tab;
 const panel=tab==="dashboard"||tab==="reports"?"overview":tab==="products"?"inventory":tab==="orders"?"orders":serviceNames[tab]?"services":"unavailable";
 for(const id of ["overview","inventory","orders","services","unavailable"])el(id).hidden=id!==panel;
 for(const b of el("portal-menu").querySelectorAll("[data-tab]")){b.classList.toggle("active",b.dataset.tab===tab);b.setAttribute("aria-current",String(b.dataset.tab===tab));}
 if(panel==="unavailable")el("unavailable-title").textContent=el("portal-menu").querySelector('[data-tab="'+tab+'"]')?.textContent.trim()||"Module unavailable";
 if(serviceNames[tab]){
  const button=[...el("services").querySelectorAll("button")].find(b=>b.textContent===serviceNames[tab]);
  if(button&&!button.disabled)button.click();
 }
}
function range(){
 const today=dateKey(new Date()),d=new Date(today+"T00:00:00Z"),mode=el("order-period").value;
 if(mode==="custom"){el("period-label").textContent="Custom range";return;}
 let start=today;
 if(mode==="week"){d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));start=d.toISOString().slice(0,10);}
 if(mode==="month")start=today.slice(0,7)+"-01";
 if(mode==="year")start=today.slice(0,4)+"-01-01";
 el("order-from").value=start;el("order-to").value=today;el("period-label").textContent=el("order-period").selectedOptions[0].textContent;
}
function filtered(){
 const a=el("order-from").value,b=el("order-to").value;
 return (records||[]).filter(o=>{const day=dateKey(o.createdAt);return day&&(!a||day>=a)&&(!b||day<=b);});
}
function render(){
 shown=filtered();
 const counts=Object.fromEntries(Object.keys(stageNames).map(s=>[s,shown.filter(o=>o.status===s).length]));
 for(const [id,val] of Object.entries({"kpi-orders":shown.length,"kpi-gmv":money(shown.reduce((a,o)=>a+o.totalMinor,0)),"kpi-confirmed":counts.accepted,"kpi-delivered":counts.delivered,"kpi-dispatched":"—","kpi-returns":"—","kpi-refund-pending":"—","kpi-refunded":"—","return-summary":"Not connected","refund-summary":"Not connected"}))el(id).textContent=records===null?"—":val;
 const stages=el("order-stage-list");stages.replaceChildren();for(const [s,label] of Object.entries(stageNames)){const row=elem("div"),head=elem("div");head.style.cssText="display:flex;justify-content:space-between";head.append(elem("b",label),elem("span",records===null?"—":counts[s]));const meter=elem("progress");meter.max=Math.max(shown.length,1);meter.value=counts[s];meter.style.cssText="width:100%;accent-color:#123f2b";meter.setAttribute("aria-label",label);row.append(head,meter);stages.append(row);}
 const query=el("dashboard-order-search").value.toLowerCase(),status=el("dashboard-order-status").value,rows=el("dashboard-order-rows");
 rows.replaceChildren();let matches=shown.filter(o=>(!status||stageNames[o.status]===status)&&o.id.toLowerCase().includes(query));
 for(const o of matches){const tr=elem("tr");for(const value of [o.id,dateKey(o.createdAt),o.items.map(i=>(i.name||i.variantId)+" × "+i.quantity).join(", "),money(o.totalMinor),stageNames[o.status]||o.status,"Not connected"])tr.append(elem("td",value));rows.append(tr);}
 el("dashboard-order-empty").hidden=matches.length!==0;el("dashboard-order-empty").textContent=records===null?"Order data not loaded.":"No orders match this period or filter.";el("dashboard-return-empty").hidden=false;
}
function exportCsv(){
 if(records===null)return;
 const quoted=x=>'"'+String(x).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
 const rows=[["Order ID","Order date (IST)","Order request value (INR)","Status"],...shown.map(o=>[o.id,dateKey(o.createdAt),(o.totalMinor/100).toFixed(2),stageNames[o.status]||o.status])];
 const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(quoted).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));const a=elem("a");a.href=url;a.download="kpm-order-report.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function init(){
 for(const b of el("portal-menu").querySelectorAll("[data-tab]"))b.addEventListener("click",()=>select(b.dataset.tab));
 for(const b of el("overview").querySelectorAll("[data-go]"))b.addEventListener("click",()=>select(b.dataset.go));
 const status=el("dashboard-order-status");status.replaceChildren(new Option("All order statuses",""),...Object.values(stageNames).map(x=>new Option(x,x)));
 el("order-period").addEventListener("change",()=>{range();render();});
 for(const id of ["order-from","order-to"])el(id).addEventListener("change",()=>{el("order-period").value="custom";el("period-label").textContent="Custom range";});
 el("apply-order-period").addEventListener("click",()=>{if(el("order-from").value>el("order-to").value){el("message").textContent="Start date must precede end date.";return;}el("message").textContent="";render();});
 el("dashboard-order-search").addEventListener("input",render);status.addEventListener("change",render);el("export-order-report").addEventListener("click",exportCsv);
 range();select("dashboard"); render();
}
return {init,renderRecords:r=>{records=r;render();},clear:()=>{records=null;shown=[];render();select("dashboard");}};
})();
