(() => {
"use strict";
const origin="https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev";
const roleRequested=location.pathname.match(/\/preview\/(admin|customer|partner)\/?$/)?.[1] || new URLSearchParams(location.search).get("role");
const role=["admin","partner"].includes(roleRequested)?roleRequested:"customer";
const staff=role!=="customer", el=id=>document.getElementById(id);
let token=null,challenge=null,expires=0,working=false,attempt=null,timer,disposeServices=null;
const message=t=>el("message").textContent=t;
el("heading").textContent=role==="admin"?"Order monitoring dashboard":role==="partner"?"Business partner dashboard":"Customer account";
el("portal-brand").textContent=role==="admin"?"ADMINISTRATION PORTAL":role==="partner"?"BUSINESS PARTNER PORTAL":"CUSTOMER PORTAL";
if(location.pathname.startsWith("/preview/"))for(const link of document.querySelectorAll(".nav a"))link.href="/preview/"+link.getAttribute("href").split("=")[1]+"/";
el("staff-fields").hidden=!staff;
if(!staff)document.querySelectorAll(".nav a").forEach(link=>{if(link.textContent!=="Customer")link.remove();});

const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const designedAdmin=document.body.dataset.adminDesign==="true";
let activePanel="overview";
const sections={overview:"Dashboard",inventory:staff?"Products & inventory":"Shop products",orders:staff?"Orders":"My orders",services:"Payments, offers & support"};
function selectPanel(name){
 activePanel=name;
 for(const id of Object.keys(sections))el(id).hidden=id!==name&&!(name==="overview"&&(id==="orders"||id==="services"||id==="inventory"));
 for(const b of el("portal-menu").querySelectorAll("button"))b.setAttribute("aria-current",String(b.dataset.panel===name));
}
if(designedAdmin)window.KPMAdminUI.init();else {for(const [id,title] of Object.entries(sections)){const b=node("button",title);b.type="button";b.dataset.panel=id;b.addEventListener("click",()=>selectPanel(id));el("portal-menu").append(b);}selectPanel("overview");}
function renderMetrics(records){
 if(designedAdmin){window.KPMAdminUI.renderRecords(records);return;}
 const m=el("metrics");m.replaceChildren();
 const entries=[["Order requests",records.length],["Gross request value",money(records.reduce((sum,x)=>sum+x.totalMinor,0))],["Awaiting review",records.filter(x=>x.status==="requested").length],["Approved",records.filter(x=>x.status==="accepted").length],["Delivered",records.filter(x=>x.status==="delivered").length],["Cancelled / rejected",records.filter(x=>["cancelled","rejected"].includes(x.status)).length]];
 for(const [label,value] of entries){const card=node("div");card.className="metric";card.append(node("span",label),node("strong",String(value)));m.append(card);}
}
const money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(n/100);
async function api(path,method="GET",data){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(origin+"/api/"+path,{method,headers:{Accept:"application/json",...(data?{"Content-Type":"application/json"}:{}),...(token?{Authorization:"Bearer "+token}:{})},body:data?JSON.stringify(data):undefined,signal:controller.signal});
 if(!r.ok)throw new Error(r.status===503?"Service is not enabled yet.":r.status===401||r.status===403?"Verification or permission failed.":r.status===409?"Data changed. Refresh and retry.":r.status===429?"Request limit reached. Try again later.":"Unable to complete request.");
 return await r.json();}finally{clearTimeout(timeout);}
}
async function run(fn){if(working)return;working=true;message("");for(const b of document.querySelectorAll("button"))b.disabled=true;try{await fn();}catch(e){message(e.message||"Request failed.");}finally{working=false;for(const b of document.querySelectorAll("button"))b.disabled=false;}}
function clear(){disposeServices?.();disposeServices=null;token=null;challenge=null;expires=0;clearTimeout(timer);attempt=null;el("workspace").hidden=true;el("login").hidden=false;el("verify-form").hidden=true;el("enrollment").hidden=true;el("secret").textContent="";el("code").value="";el("authenticator").value="";el("invite").value="";el("inventory").replaceChildren();el("orders").replaceChildren();if(designedAdmin)window.KPMAdminUI.clear();else{el("metrics").replaceChildren();selectPanel("overview");}}
function button(text,fn){const b=node("button",text);b.type="button";b.addEventListener("click",()=>run(fn));return b;}
el("email-form").addEventListener("submit",e=>{e.preventDefault();void run(async()=>{challenge=null;el("verify-form").hidden=true;el("code").value="";const r=await api(staff?"auth/staff/request":"auth/otp/request","POST",{channel:"email",destination:el("email").value.trim()});challenge=r.challengeId;el("verify-form").hidden=false;el("enrollment").hidden=true;el("secret").textContent="";message("If the account is eligible, check your email for the code.");});});
el("enroll").addEventListener("click",()=>run(async()=>{if(!staff||!challenge)throw new Error("Request an email code first.");const r=await api("auth/staff/enroll","POST",{challengeId:challenge,code:el("code").value,invite:el("invite").value});el("secret").textContent=r.authenticatorSecret;el("enrollment").hidden=false;el("invite").value="";el("code").value="";challenge=null;el("verify-form").hidden=true;message("Authenticator setup key generated. Save it securely before requesting a new code.");}));
el("verify-form").addEventListener("submit",e=>{e.preventDefault();void run(async()=>{if(!challenge)throw new Error("Request a new code.");const r=await api(staff?"auth/staff/verify":"auth/otp/verify","POST",{challengeId:challenge,code:el("code").value,...(staff?{authenticatorCode:el("authenticator").value}:{})});if(r.user.role!==role){token=r.token;try{await api("auth/staff/logout","POST",{});}finally{clear();}throw new Error("Use the portal for your assigned role.");}token=r.token;expires=Date.now()+r.expiresInSeconds*1000;el("login").hidden=true;el("workspace").hidden=false;el("secret").textContent="";el("code").value="";el("authenticator").value="";el("invite").value="";timer=setTimeout(()=>{clear();message("Session expired. Sign in again.");},expires-Date.now());disposeServices=window.KPMServices?.mount(el("services"),api,role);await refresh();});});
el("logout").addEventListener("click",()=>run(async()=>{try{await api(staff?"auth/staff/logout":"auth/logout","POST",{});}finally{clear();}}));
el("refresh").addEventListener("click",()=>run(refresh));
async function refresh(){
 if(!token||Date.now()>=expires){clear();throw new Error("Sign in again.");}
 const session=token;const inv=el("inventory"),orders=el("orders");inv.replaceChildren();orders.replaceChildren();
 if(staff){const r=await api("commerce/inventory?limit=100");if(token!==session)return;inv.append(node("h2","Available inventory"));
 for(const x of r.data){const row=node("div");row.className="line";row.append(node("strong",x.name),node("p",x.variantId+" · "+money(x.priceMinor)+" · Available: "+x.quantity));const q=node("input");q.type="number";q.min="0";q.max="1000000";q.step="1";q.value=x.quantity;q.setAttribute("aria-label","New stock for "+x.name);row.append(q,button("Update stock",async()=>{if(!q.value||!Number.isSafeInteger(Number(q.value))||!q.checkValidity())throw new Error("Enter a valid whole quantity.");await api("commerce/inventory","PATCH",{variantId:x.variantId,expectedQuantity:x.quantity,quantity:Number(q.value)});await refresh();}));inv.append(row);}
 if(!r.data.length)inv.append(node("p","No stock records available."));
 }else{
 const catalog=[];let activeOffers=[];try{activeOffers=(await api("services/public/offers")).data||[];}catch{}for(let page=1;page<=10;page++){const r=await api("products?page="+page+"&limit=100");catalog.push(...r.data);if(r.data.length<100)break;}
 if(token!==session)return;inv.append(node("h2","Choose products"));const lines=[];
 for(const p of catalog)for(const v of p.variants){if(v.currency!=="INR")continue;const row=node("div");row.className="line";const percent=Math.max(0,...activeOffers.filter(o=>o.productId===p.id).map(o=>o.discountPercent));const estimated=v.priceMinor-Math.floor(v.priceMinor*percent/100);row.append(node("strong",p.name+(v.sku?" · "+v.sku:"")),node("p",money(estimated)+(percent?" ("+percent+"% off)":"")+" · Available: "+v.stockQuantity));row.append(button("View verified reviews",async()=>{const r=await api("services/public/reviews?productId="+encodeURIComponent(p.id));const box=node("div");for(const x of r.data)box.append(node("p",x.rating+"/5 · "+x.body));if(!r.data.length)box.textContent="No verified reviews.";row.append(box);}));const q=node("input");q.type="number";q.min="0";q.max=String(Math.min(v.stockQuantity,100));q.value="0";q.step="1";q.setAttribute("aria-label","Quantity for "+p.name+" "+v.id);q.disabled=!v.stockQuantity;row.append(q);lines.push({variantId:v.id,q});inv.append(row);}
 inv.append(button("Submit order request",async()=>{if(lines.some(x=>!x.q.checkValidity()||!Number.isSafeInteger(Number(x.q.value))))throw new Error("Enter valid quantities.");const items=lines.filter(x=>Number(x.q.value)>0).map(x=>({variantId:x.variantId,quantity:Number(x.q.value)})).sort((a,b)=>a.variantId.localeCompare(b.variantId));if(!items.length||items.length>20)throw new Error("Choose 1–20 product variants.");const fingerprint=JSON.stringify(items);if(attempt?.fingerprint!==fingerprint)attempt={fingerprint,key:crypto.randomUUID()};await api("commerce/orders","POST",{requestKey:attempt.key,items});attempt=null;message("Request submitted for manual review.");try{await refresh();}catch{message("Request submitted for manual review. Refresh records to see it; do not submit again.");}}));
 }
 if(token!==session)return;const r=await api("commerce/orders?limit=100");if(token!==session)return;renderMetrics(r.data);orders.append(node("h2","Recent order requests"));
 for(const o of r.data){const row=node("div");row.className="line";row.append(node("strong",o.id+" · "+o.status),node("p",money(o.totalMinor)));for(const i of o.items)row.append(node("p",(i.name||i.variantId)+" × "+i.quantity));
 const actions=role==="admin"?(o.status==="requested"?["accepted","rejected","cancelled"]:o.status==="accepted"?["cancelled"]:[]):role==="customer"&&o.status==="requested"?["cancelled"]:[];
 for(const status of actions)row.append(button(status==="accepted"?"Approve request":status==="rejected"?"Reject request":"Cancel request",async()=>{await api("commerce/orders/"+encodeURIComponent(o.id),"PATCH",{status});await refresh();}));orders.append(row);}
 if(!r.data.length)orders.append(node("p","No requests yet."));
}
})();
