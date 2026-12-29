/* Visual helpers only. All security permissions, actions and data are owned by existing controllers. */
(()=>{
 "use strict";
 if(!document.body.classList.contains("ka-admin"))return;
 const d=document,node=(tag,text,cls)=>{const x=d.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
 const select=d.getElementById("lm-section");
 if(select){
  const bar=node("div",null,"kai-segment kaf-monitor-tabs");
  bar.setAttribute("role","group");bar.setAttribute("aria-label","Authorized login monitor views");select.closest(".toolbar").before(bar);
  const refresh=()=>{
   bar.replaceChildren();
   for(const option of select.options){
    if(option.disabled)continue;
    const b=node("button",option.text);b.type="button";b.setAttribute("aria-pressed",String(select.value===option.value));
    b.addEventListener("click",()=>{if(![...select.options].some(o=>o.value===option.value&&!o.disabled))return;select.value=option.value;select.dispatchEvent(new Event("change",{bubbles:true}));});
    bar.append(b);
   }
   bar.hidden=!bar.children.length;
  };
  new MutationObserver(refresh).observe(select,{childList:true,subtree:true,attributes:true});
  select.addEventListener("change",refresh);refresh();
 }
 const adminRows=d.getElementById("identity-admin-rows");
 if(adminRows){
  const initials=()=>{for(const r of adminRows.rows){if(r.cells.length<2)continue;const c=r.cells[0],name=c.querySelector("b")?.textContent||c.textContent;c.dataset.kafInitial=[...name.trim().split(/\s+/).slice(0,2).map(s=>[...s][0]||"")].join("").toUpperCase();}};
  new MutationObserver(initials).observe(adminRows,{childList:true});initials();
 }
 window.KPMAdminFinal=Object.freeze({
  reportChart(host,orders,money){
   // Derived from the currently filtered, already authorized order rows, not a new data source.
   const days=new Map(),statuses=new Map();
   for(const o of orders){
    const key=new Date(Date.parse(o.createdAt.replace(" ","T")+"Z")+19800000).toISOString().slice(0,10);
    const value=days.get(key)||0;days.set(key,value+(o.status==="delivered"?Number(o.totalMinor)||0:0));
    statuses.set(o.status,(statuses.get(o.status)||0)+1);
   }
   const split=node("div",null,"kaf-report-split"),chart=node("section",null,"kaf-report-box"),status=node("section",null,"kaf-report-box");
   chart.append(node("h3","Delivered order value by placed date"),node("p","Current filtered orders · latest 14 dates with orders"));
   const sorted=[...days].sort((a,b)=>a[0].localeCompare(b[0])).slice(-14);
   const peak=Math.max(1,...sorted.map(x=>x[1]));
   const plot=node("div",null,"kaf-report-chart");plot.setAttribute("aria-label","Delivered order values by IST order date");
   for(const [day,value] of sorted){
    const bar=node("div",null,"kaf-report-column"),fill=node("span",null,"kaf-report-fill"),label=node("small",day.slice(5));
    bar.setAttribute("aria-label",day+": "+money(value));bar.title=day+" · "+money(value);
    fill.style.height=(Math.max(0,value)/peak*100)+"%";bar.append(fill,label);plot.append(bar);
   }
   chart.append(plot,node("p","Maximum displayed day: "+money(Math.max(0,...sorted.map(x=>x[1])))));
   status.append(node("h3","Orders by status"),node("p",orders.length+" matching orders"));
   for(const [state,count] of [...statuses].sort((a,b)=>b[1]-a[1])){
    const row=node("div",null,"kaf-report-status"),meter=node("span",null,"kaf-report-meter"),fill=node("i");
    fill.style.width=(count/orders.length*100)+"%";meter.append(fill);row.append(node("span",window.KPMOrderProgress?.label(state)||state),node("strong",String(count)),meter);status.append(row);
   }
   split.append(chart,status);host.append(split);
  },
  auditCard(card){card.classList.add("kaf-audit-record");},
  auditBoard(area){
   const cards=[...area.querySelectorAll(".kaf-audit-record")];if(!cards.length)return;
   const box=node("div",null,"kaf-audit-search"),label=node("label","Search recorded actions"),input=node("input"),empty=node("p","No matching audit events.","kaf-audit-empty");
   input.type="search";input.placeholder="Action, entity or actor";input.setAttribute("aria-label","Search recorded actions");label.append(input);box.append(label);area.prepend(box);empty.hidden=true;area.append(empty);
   input.addEventListener("input",()=>{const q=input.value.trim().toLowerCase();let count=0;for(const card of cards){card.hidden=!card.textContent.toLowerCase().includes(q);if(!card.hidden)count++;}empty.hidden=count>0;});
  }
 });
})();
