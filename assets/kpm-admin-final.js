/* V3's compact reporting, directory and settings compositions, using only
   authorized DOM / already fetched records. All existing action handlers stay native. */
(()=>{
"use strict";
if(!document.body.classList.contains("ka-admin"))return;
const d=document,by=id=>d.getElementById(id),node=(tag,text,cls)=>{const x=d.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const svgNS="http://www.w3.org/2000/svg",icon=(name)=>{const x=d.createElementNS(svgNS,"svg"),u=d.createElementNS(svgNS,"use");x.setAttribute("class","kaf-icon");x.setAttribute("aria-hidden","true");u.setAttribute("href","../assets/admin-icons.svg?v=49#"+name);x.append(u);return x;};
const btn=(text,cls="btn light")=>Object.assign(node("button",text,cls),{type:"button"});
const iconLabel=(name,label)=>{const x=node("span",null,"kaf-label");const i=node("span",null,"kaf-softicon");i.append(icon(name));x.append(i,node("span",label));return x;};
function statStrip(values,cls=""){const host=node("div",null,"kaf-smalls "+cls);for(const [name,value,i] of values){const n=node("div");n.append(icon(i),node("span",name),node("strong",value));host.append(n)}return host}
const auth=()=>window.KPMAuth?.getUser(),owner=()=>auth()?.role==="admin"&&auth()?.superAdmin===true;
const create=by("create-identity-panel"),open=by("kaf-create-open"),adminRows=by("identity-admin-rows");
if(create&&open&&adminRows){
 const reveal=node("details",null,"kaf-create-editor"),summary=node("summary","Create administrator");reveal.append(summary);create.before(reveal);reveal.append(create);const dialog=by("admin-confirm");if(dialog)by("tab-users").append(dialog);
 const toolbar=by("admin-search-toolbar"),panel=by("live-admin-panel");panel.querySelector(".panel-head").after(toolbar);
 const counts=statStrip([["Administrators","—","Users"],["Super Admin","—","ShieldCheck"],["Custom access","—","Settings"]],"kaf-admin-counts");panel.before(counts);
 let seenRows=false;
 function syncOwner(){const visible=owner()&&!create.hidden&&create.style.display!=="none";open.hidden=!visible;reveal.hidden=!visible;counts.hidden=!visible;if(!visible)reveal.open=false;}
 open.onclick=()=>{if(!owner())return;reveal.open=true;create.scrollIntoView({block:"nearest",behavior:"smooth"});by("new-account-name").focus();};
 function updateRows(){
  const rows=[...adminRows.rows].filter(r=>r.cells.length===6);
  if(rows.length)seenRows=true;
  const values=[rows.length,rows.filter(r=>r.cells[3].textContent==="Super Admin").length,rows.filter(r=>r.cells[3].textContent.startsWith("Custom admin")).length];
  counts.querySelectorAll("strong").forEach((n,i)=>n.textContent=seenRows?String(values[i]):"—");
  for(const r of rows){
   if(r.classList.contains("kaf-admin-row"))continue;r.classList.add("kaf-admin-row");
   [...r.cells].forEach((c,i)=>c.classList.add("kaf-ac-"+i));
   const c=r.cells[0],name=c.textContent.trim();const avatar=node("span",name.split(/\s+/).slice(0,2).map(s=>s[0]||"").join("").toUpperCase(),"kaf-avatar");avatar.setAttribute("aria-hidden","true");c.prepend(avatar);
   const a=r.cells[5];if(!a.querySelector("button")){a.classList.add("kaf-protected");a.prepend(icon("ShieldCheck"));continue}
   const detail=node("details",null,"kaf-row-actions"),sum=node("summary","Details & security");detail.append(sum);
   for(const z of [...a.childNodes])if(!(z.nodeType===1&&z.textContent==="Custom access"&&z.tagName==="BUTTON"))detail.append(z);
   a.append(detail);
  }
 }
 new MutationObserver(updateRows).observe(adminRows,{childList:true});new MutationObserver(syncOwner).observe(create,{attributes:true,attributeFilter:["hidden","style"]});
 window.addEventListener("kpm-signed-in",syncOwner);window.addEventListener("kpm-signed-out",()=>{seenRows=false;syncOwner();updateRows()});
 updateRows();syncOwner();
}
const select=by("lm-section"),lmBody=by("lm-body");
if(select&&lmBody){
 const bar=node("div",null,"kai-segment kaf-monitor-tabs");bar.setAttribute("role","group");bar.setAttribute("aria-label","Authorized login monitor views");
 const old=select.closest(".toolbar"),top=node("div",null,"kaf-lm-bar");old.before(top);top.append(bar,by("lm-search").closest("label"));
 const exp=by("lm-export"),head=by("tab-login-monitor").querySelector(".pagehead>div:last-child");head.append(exp);
 const adv=node("details",null,"kaf-advanced");adv.append(node("summary","Advanced filters"),old);top.after(adv);const note=by("lm-note");if(note)old.closest(".panel")?.append(note);
 const refresh=()=>{bar.replaceChildren();for(const option of select.options){if(option.disabled)continue;const b=btn(option.text,"");b.setAttribute("aria-pressed",String(select.value===option.value));b.onclick=()=>{if(![...select.options].some(o=>o.value===option.value&&!o.disabled))return;select.value=option.value;select.dispatchEvent(new Event("change",{bubbles:true}));};bar.append(b)}bar.hidden=!bar.children.length;};
 new MutationObserver(refresh).observe(select,{childList:true,subtree:true,attributes:true});select.addEventListener("change",refresh);refresh();
 const decorate=()=>{
  for(const r of lmBody.rows){if(r.cells.length<2||r.classList.contains("kaf-lm-row"))continue;
   const account=[...r.cells].find(c=>c.dataset.label==="Account");if(!account)continue;
   r.classList.add("kaf-lm-row");const i=node("span",null,"kaf-softicon");i.append(icon("MonitorSmartphone"));account.prepend(i);
   const extras=[...r.cells].filter(c=>["Network","Activity","Sign-in","Actions"].includes(c.dataset.label));
   if(extras.length){const c=r.insertCell();c.className="kaf-lm-more";const b=btn("Details");b.setAttribute("aria-expanded","false");b.onclick=()=>{const show=r.classList.toggle("kaf-expanded");b.setAttribute("aria-expanded",String(show));};c.append(b);}
  }
 };
 new MutationObserver(decorate).observe(lmBody,{childList:true});decorate();
 for(const [id,i] of [["lm-total","Users"],["lm-online","CircleCheck"],["lm-offline","MonitorSmartphone"],["lm-failed","ShieldCheck"]]){const e=by(id);if(e)e.parentElement.prepend(icon(i));}
}
const settings=by("tab-settings"),theme=()=>settings?.querySelector(".kpm-theme-panel");
if(settings){
 const moveTheme=()=>{const t=theme(),dest=settings.querySelector(".kaf-store-settings");if(t&&dest&&t.parentElement!==dest)dest.append(t)};
 moveTheme();new MutationObserver(moveTheme).observe(settings,{childList:true});
 const profile=settings.querySelector(".kaf-profile .live"),security=by("my-tfa");if(profile&&security)security.before(profile);
 const renderProfile=()=>{
  const rec=profile?.querySelector(".record");if(!rec||rec.classList.contains("kaf-profile-pairs"))return;
  rec.classList.add("kaf-profile-pairs");
  const u=auth();const labels=[["Name",u?.name||u?.username],["Email",u?.email],["Account",u?.superAdmin?"Super Admin":"Admin"]].filter(x=>x[1]);
  [...rec.children].forEach((c,i)=>{const key=node("span",labels[i]?.[0]||"");c.prepend(key)});
 };
 if(profile)new MutationObserver(renderProfile).observe(profile,{childList:true,subtree:true});
 const billing=by("billing-profile"),status=by("billing-status");
 if(billing&&status){
  const section=billing.closest("section"),editor=node("details",null,"kaf-billing-editor"),summary=node("summary","Edit invoice details"),display=node("div",null,"kaf-billing-overview"),label=node("div"),title=node("b","Invoice details"),sub=node("small","Waiting for saved billing details"),i=node("span",null,"kaf-softicon");
  i.append(icon("ReceiptText"));label.append(title,sub);display.append(i,label);
  billing.before(display,editor);editor.append(summary,billing);
  const update=()=>{const user=auth();if(!user||section.hasAttribute("data-denied")){title.textContent="Invoice details";sub.textContent="Billing access unavailable";return}
   const message=status.textContent;const confirmed=/Shared settings loaded|Loaded saved details|Saved\./.test(message);
   if(confirmed){title.textContent=by("bill-name").value||"Registered business name not reported";sub.textContent=by("bill-gstin").value?"GSTIN "+by("bill-gstin").value:"GSTIN not configured";}else if(/could not|unavailable/i.test(message)){title.textContent="Invoice details";sub.textContent="Saved details unavailable. Open editor to retry."}else if(/No saved details/.test(message)){title.textContent="Invoice details";sub.textContent="No saved billing details yet."}
  };
  new MutationObserver(update).observe(status,{childList:true,subtree:true}); window.addEventListener("kpm-signed-out",()=>{editor.open=false;title.textContent="Invoice details";sub.textContent="Waiting for saved billing details"});update();
 }
}
function reportControls(controls,from,to){
 if(!controls||controls.classList.contains("kaf-report-controls"))return;controls.classList.add("kaf-report-controls");
 const adv=node("details",null,"kaf-advanced"),content=node("div",null,"kaf-report-filter-grid");adv.append(node("summary","Filters"),content);
 const actions=node("div",null,"kaf-report-actions"),range=node("select");range.setAttribute("aria-label","Reporting period");
 for(const [k,t] of [["all","All recorded dates"],["7","Last 7 days"],["30","Last 30 days"],["custom","Custom range"]])range.add(new Option(t,k));
 const exportButton=[...controls.children].find(x=>x.tagName==="BUTTON"&&x.textContent==="Export CSV");for(const e of [...controls.children])if(e!==exportButton)content.append(e);
 const time=node("label",null,"kaf-period");time.append(icon("Clock3"),range);actions.append(time);if(exportButton){exportButton.prepend(icon("Download"));actions.append(exportButton)}controls.append(actions,adv);
 const emit=()=>from.dispatchEvent(new Event("input",{bubbles:true}));const asDay=ms=>new Date(ms).toISOString().slice(0,10);
 range.onchange=()=>{if(range.value==="custom"){adv.open=true;from.focus();return}if(range.value==="all"){from.value=to.value=""}else{const today=Date.now()+19800000;to.value=asDay(today);from.value=asDay(today-(Number(range.value)-1)*86400000)}emit();};
 for(const i of [from,to])i.addEventListener("input",e=>{if(e.isTrusted)range.value="custom"});
}
function reportRefresh(area,refresh){const target=area.querySelector(".kaf-report-actions");if(target&&refresh){refresh.classList.add("kaf-report-refresh");target.after(refresh)}}
function day(o){const v=String(o.createdAt||"");const t=Date.parse(/[Zz]|[+-]\d\d:\d\d$/.test(v)?v:v.replace(" ","T")+"Z");return Number.isFinite(t)?new Date(t+19800000).toISOString().slice(0,10):null}
function leaves(){
 const f=d.createElementNS(svgNS,"svg");f.setAttribute("class","kaf-frond");f.setAttribute("viewBox","0 0 135 142");f.setAttribute("aria-hidden","true");f.setAttribute("fill","none");f.setAttribute("stroke","currentColor");f.setAttribute("stroke-width",".78");
 const p=path=>{const x=d.createElementNS(svgNS,"path");x.setAttribute("d",path);f.append(x)};p("M135 3 Q80 76 16 100");
 for(let i=0;i<21;i++){const u=i/22,x=130-109*u,y=9+132*u-42*u*u,z=7+Math.sin((u+.05)*Math.PI)*28;p(`M${x} ${y}q${-z*.9} ${-z*.28} ${-z*1.4} ${z*.15}q${z*.64} -2 ${z*1.4} ${-z*.15}q${-z*.2} ${z*.6} ${-z*.1} ${z*1.42}q${z*.28} ${-z*.87} ${z*.1} ${-z*1.42}`)}
 return f;
}
function reportChart(host,orders,money){
 const old=host.querySelector(".metrics");if(old)old.remove();
 const delivered=orders.filter(o=>o.status==="delivered"),shipped=orders.filter(o=>o.status==="shipped"),sum=a=>a.reduce((n,o)=>n+(Number(o.totalMinor)||0),0);
 const cards=node("div",null,"kaf-report-kpis");
 const specs=[["Order value",money(sum(orders)),"Selected records","Wallet"],["Total orders",String(orders.length),"Selected records","ShoppingBag"],["Delivered",String(delivered.length),orders.length?Math.round(delivered.length/orders.length*100)+"% of orders":"No orders","CircleCheck"],["Dispatched",String(shipped.length),"In transit","Truck"]];
 for(const [name,value,desc,i] of specs){const c=node("article",null,"kaf-kpi");if(name==="Order value")c.append(leaves());c.append(iconLabel(i,name),node("strong",value),node("small",desc));cards.append(c)}
 host.append(cards);
 const split=node("div",null,"kaf-report-split"),chart=node("section",null,"kaf-report-box"),life=node("section",null,"kaf-report-box"),top=node("div",null,"kaf-boxhead"),seg=node("div",null,"kai-segment kaf-chart-controls"),sales=btn("Sales",""),count=btn("Orders","");
 seg.setAttribute("role","group");seg.setAttribute("aria-label","Order performance measure");seg.append(sales,count);top.append(node("h2","Order performance"),seg);chart.append(top);
 const legend=node("div",null,"kaf-chart-legend");legend.append(node("i"),node("span","Dates with recorded orders"),node("small","Prior period not available"));chart.append(legend);
 const chartHost=node("div",null,"kaf-line-chart");chart.append(chartHost);
 const daily=new Map();for(const o of orders){const key=day(o);if(!key)continue;const r=daily.get(key)||{value:0,count:0};r.value+=Number(o.totalMinor)||0;r.count++;daily.set(key,r)}
 const sorted=[...daily].sort((a,b)=>a[0].localeCompare(b[0])).slice(-30);
 function plot(mode){
  sales.setAttribute("aria-pressed",String(mode==="value"));count.setAttribute("aria-pressed",String(mode==="count"));chartHost.replaceChildren();
  if(!sorted.length){chartHost.append(node("p","No order measurements for this selection.","kaf-no-chart"));return}
  const axis=node("div",null,"kaf-chart-axis"),max=Math.max(1,...sorted.map(x=>x[1][mode])),ceiling=Math.ceil(max/4)*4;
  for(let n=4;n>=0;n--)axis.append(node("small",mode==="value"?money(ceiling*n/4):String(Math.round(ceiling*n/4))));
  const box=node("div",null,"kaf-chart-plot"),svg=d.createElementNS(svgNS,"svg");svg.setAttribute("viewBox","0 0 500 180");svg.setAttribute("preserveAspectRatio","none");svg.setAttribute("role","img");svg.setAttribute("aria-label",mode==="value"?"Order value by date":"Order count by date");
  const pts=sorted.map((r,i)=>[sorted.length===1?250:i*500/(sorted.length-1),180-180*r[1][mode]/ceiling]);
  const add=(kind,attrs)=>{const n=d.createElementNS(svgNS,kind);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);svg.append(n);return n};
  const path=pts.map((p,i)=>(i?"L":"M")+p.join(",")).join(" ");
  add("path",{d:path+" L"+pts.at(-1)[0]+",180 L"+pts[0][0]+",180 Z",class:"kaf-chart-area"});
  add("path",{d:path,class:"kaf-chart-line"});
  for(const p of pts)add("circle",{cx:p[0],cy:p[1],r:3.7,class:"kaf-chart-point"});
  box.append(svg);const labels=node("div",null,"kaf-chart-labels");const step=Math.max(1,Math.ceil(sorted.length/7));sorted.forEach((r,i)=>{if(i%step===0||i===sorted.length-1){const label=node("span",r[0].slice(5));label.style.left=(sorted.length===1?50:i*100/(sorted.length-1))+"%";labels.append(label)}});box.append(labels);chartHost.append(axis,box);
 }
 sales.onclick=()=>plot("value");count.onclick=()=>plot("count");plot("value");
 life.append(node("h2","Order lifecycle"));
 const states=["delivered","shipped","packed","requested",...new Set(orders.map(o=>o.status).filter(s=>!["delivered","shipped","packed","requested"].includes(s)))];
 for(const [i,s] of states.entries()){const n=orders.filter(o=>o.status===s).length;if(i>3&&!n)continue;const row=node("div",null,"kaf-stage"),meta=node("div");meta.append(node("span",window.KPMOrderProgress?.label(s)||s),node("b",String(n)));const meter=node("div",null,"kaf-meter"),fill=node("i");fill.style.width=(orders.length?n/orders.length*100:0)+"%";fill.dataset.color=String(i%4);meter.append(fill);row.append(meta,meter);life.append(row)}
 split.append(chart,life);host.append(split);
 const recent=node("section",null,"kaf-recent"),rh=node("div",null,"kaf-boxhead");rh.append(node("h2","Recent orders"),node("small","All matching orders"));recent.append(rh);host.append(recent);
 queueMicrotask(()=>{if(!recent.isConnected)return;while(recent.nextSibling)recent.append(recent.nextSibling);});
 const secondary=statStrip([["Delivered value",money(sum(delivered)),"Wallet"],["To verify",String(orders.filter(o=>o.payment==="pending").length),"Clock3"],["Returns",String(orders.filter(o=>o.status==="return_requested").length),"Undo2"]],"kaf-report-secondary");queueMicrotask(()=>{if(recent.isConnected)host.append(secondary)});
}
function auditCard(card,x){
 card.classList.add("kaf-audit-record");const title=card.querySelector("strong"),avatar=node("span",null,"kaf-avatar");avatar.append(icon("History"));
 const row=node("div",null,"kaf-audit-row"),main=node("div"),meta=node("small",[x.actor_user_id,x.entity_type].filter(Boolean).join(" · ")||"Actor not reported"),time=node("time",card.children[1]?.textContent||"Time not recorded");main.append(title,meta);row.append(avatar,main,time);
 const raw=node("details",null,"kaf-audit-detail");raw.append(node("summary","Event details"),...card.childNodes);card.replaceChildren(row,raw);
}
function auditBoard(area){
 const cards=[...area.querySelectorAll(".kaf-audit-record")];const top=node("div",null,"kaf-boxhead");top.append(node("h2","Account activity"),node("span",cards.length+(cards.length===1?" record":" records"),"pill"));const bar=node("div",null,"kaf-audit-search"),input=node("input"),empty=node("p","No matching audit events.","kaf-audit-empty");input.type="search";input.placeholder="Search actions or users";input.setAttribute("aria-label","Search recorded actions");bar.append(icon("Search"),input);area.prepend(top,bar);empty.hidden=true;area.append(empty);input.oninput=()=>{const q=input.value.trim().toLowerCase();let n=0;for(const card of cards){card.hidden=!card.textContent.toLowerCase().includes(q);if(!card.hidden)n++}empty.hidden=n>0;};
}
function userRow(tr,p,modules){
 if(!owner()||p.superAdmin||p.self)return;
 const count=p.access?Object.keys(modules).filter(k=>p.access[k]&&p.access[k]!=="none").length:null;
 const cell=tr.cells[3],label=node("small",count===null?"Standard access":count+" of "+Object.keys(modules).length+" modules","kaf-permission-label");cell.append(label);
 const details=node("details",null,"kaf-permission-preview");details.append(node("summary","Permissions"));if(p.access){for(const [k,name] of Object.entries(modules))details.append(node("div",name+" · "+(p.access[k]||"Not reported")))}else details.append(node("p","Custom module assignment not reported."));cell.append(details);
}
window.KPMAdminFinal=Object.freeze({reportControls,reportRefresh,reportChart,auditCard,auditBoard,userRow});
})();
