(()=>{
 'use strict';
 const el=(tag,value,cls)=>{
  const n=document.createElement(tag);
  if(value!=null)n.textContent=value;
  if(cls)n.className=cls;
  return n;
 };
 const line=text=>el('p',text);
 const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value/100);
 const user=()=>window.KPMAuth?.getUser();
 const path='/api/commerce/';
 const date=value=>new Date(value.replace(' ','T')+'Z').toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
 async function api(key,data,method=data?'POST':'GET'){
  const account=user();
  const response=await KPMAuth.request(path+key,{method,cache:'no-store',signal:AbortSignal.timeout(15000),
   ...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
  if(account!==user())throw Error('Session changed.');
  if(!response.ok)throw Error(({401:'Please sign in again.',403:'This action is unavailable for your account.',409:'This record has changed or is already in use. Refresh and try again.',400:'Check the details and try again.'})[response.status]||'Unable to load or save this record. Try again.');
  return (await response.json()).data;
 }
 async function all(key){
  const result=[],account=user();
  for(;;){
   const rows=await api(key+(key.includes('?')?'&':'?')+'limit=100&offset='+result.length);
   if(account!==user()||!Array.isArray(rows))throw Error('Unable to read these records.');
   result.push(...rows);
   if(rows.length<100)return result;
  }
 }
 function button(label,fn){
  const b=el('button',label);b.type='button';
  b.onclick=async()=>{
   b.disabled=true;
   const msg=line('');msg.setAttribute('role','alert');
   b.parentElement.querySelector(':scope > [role="alert"]')?.remove();b.after(msg);
   try{await fn();msg.remove()}catch(e){msg.textContent=e.message}finally{b.disabled=false}
  };
  return b;
 }
 function form(title,fields,save){
  const f=el('form');
  for(const [key,label,type='text',value='',max=100] of fields){
   const l=el('label',label),input=el('input');
   Object.assign(input,{name:key,type,value,required:true,maxLength:max});
   if(type==='number'){input.min=key==='quantity'?0:1;input.max=key==='rating'?5:1000000000}
   l.append(input);f.append(l);
  }
  const b=button(title,()=>f.reportValidity()&&save(Object.fromEntries(new FormData(f))));
  f.onsubmit=e=>{e.preventDefault();b.click()};f.append(b);return f;
 }
 function metrics(host,fields){
  const wrap=el('div',null,'metrics');
  for(const [label,value] of Object.entries(fields)){const n=el('div',label);n.append(el('strong',value));wrap.append(n)}
  host.append(wrap);
 }
 const record=(host,title,...lines)=>{
  const n=el('div',null,'record');n.append(el('strong',title),...lines.filter(Boolean).map(line));host.append(n);return n;
 };
 function download(rows){
  const cols=['id','createdAt','status','customerId','totalMinor','payment','reference','tracking'];
  const cell=v=>'"'+String(v??'').replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"';
  const csv=[cols,...rows.map(o=>cols.map(k=>o[k]))].map(row=>row.map(cell).join(',')).join('\r\n');
  const a=el('a');a.download='KPM-orders.csv';a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 function orderList(host,rows,refresh,mode){
  const admin=user().role==='admin',buyer=user().role==='customer';
  const controls=el('div',null,'filters'),filter=el('input'),state=el('select'),from=el('input'),to=el('input'),results=el('div');
  filter.placeholder='Search order or item';filter.type='search';
  state.setAttribute('aria-label','Order status');state.add(new Option('All statuses',''));
  for(const x of new Set(rows.map(r=>r.status)))state.add(new Option(x,x));
  from.type=to.type='date';from.setAttribute('aria-label','From date');to.setAttribute('aria-label','Through date');
  controls.append(filter,state,from,to);host.append(controls,results);
  let shown=[];
  if(mode==='reports')controls.append(button('Export CSV',()=>download(shown)));
  function render(){
   shown=rows.filter(o=>{
    const day=new Date(Date.parse(o.createdAt.replace(' ','T')+'Z')+19800000).toISOString().slice(0,10);
    return (!state.value||o.status===state.value)&&(!from.value||day>=from.value)&&(!to.value||day<=to.value)&&JSON.stringify(o).toLowerCase().includes(filter.value.toLowerCase().trim());
   });
   results.replaceChildren();
   if(!shown.length){results.append(line(rows.length?'No matching orders.':'No orders yet.'));return}
   metrics(results,{'Orders':shown.length,'Delivered value':money(shown.filter(o=>o.status==='delivered').reduce((n,o)=>n+o.totalMinor,0))});
   for(const o of shown){
    const n=el('details'),id=o.id;
    n.append(el('summary',o.status+' · '+money(o.totalMinor)+' · '+id),line(date(o.createdAt)),line(o.timeline||'Request received'));
    if(o.delivery)n.append(line(Object.values(o.delivery).filter(Boolean).join(', ')));
    if(o.returnReason)n.append(line('Return request · '+o.returnReason),line(o.returnNote||''));
    const returns=(label,status,caption)=>n.append(form(label,[['note',caption,'text','',500]],v=>confirm(label+' for order '+id+'?')&&save('returns',{id,status,note:v.note.trim()})));
    if(buyer&&o.status==='delivered'&&!o.returnReason)returns('Request return','return_requested','Reason for return');
    if(admin&&o.status==='return_requested'){
     returns('Confirm goods received','returned','Return inspection note');
     returns('Decline return','delivered','Reason for declining');
    }
    if(admin&&user().superAdmin&&o.status==='returned'){
     n.append(line('Record only a full refund already paid through your bank. This form does not transfer money.'));
     returns('Record completed refund','refunded','Bank refund reference');
    }
    if(o.tracking)n.append(line('Shipment · '+o.tracking));
    if(o.payment)n.append(line('UPI · '+o.payment+' · '+o.reference));
    for(const i of o.items){
     n.append(line((i.name||i.variantId)+' × '+i.quantity+' · '+money(i.unitPriceMinor*i.quantity)));
     if(buyer&&o.status==='delivered'){
      if(i.reviewed)n.append(line('Review · '+i.reviewed));
      else n.append(form('Submit review',[['rating','Rating 1–5','number'],['body','Your review','text','',1000]],v=>save('reviews',{id:i.itemId,rating:Number(v.rating),body:v.body})));
     }
    }
    async function save(key,v){await api('portal/'+key,v);await refresh()}
    if(o.status==='requested'&&(buyer||admin)){
     for(const status of (buyer?['cancelled']:['accepted','rejected'])){
      n.append(button(({cancelled:'Cancel order',accepted:'Accept order',rejected:'Reject order'})[status],async()=>{
       if(!confirm('Change order '+id+' to '+status+'?'))return;
       await api('orders/'+encodeURIComponent(id),{status},'PATCH');await refresh();
      }));
     }
    }
    if(buyer&&o.status==='accepted'&&(!o.payment||o.payment==='rejected')){
     const pay=button('View UPI details',async()=>{
      const p=await api('portal/upi?order='+encodeURIComponent(id));
      pay.replaceWith(line(p.merchant+' · '+p.upi+' · '+money(p.total)),line('Pay once using your UPI app. KPM will check your bank reference manually.'),
       form('Submit payment reference',[['reference','UPI transaction reference','text','',32]],v=>save('payment',{id,reference:v.reference.trim()})));
     });
     n.append(pay);
    }
    if(admin&&o.payment==='pending')for(const status of ['verified','rejected'])n.append(button(status==='verified'?'Verify bank receipt':'Reject reference',()=>{
     if(confirm('After checking the bank statement, mark '+money(o.totalMinor)+' for '+o.reference+' as '+status+'?'))return save('payment',{id,reference:o.reference,status});
    }));
    const next={accepted:'packed',packed:'shipped',shipped:'delivered'}[o.status];
    if(admin&&next&&o.payment==='verified')n.append(form('Mark '+next,next==='shipped'?[['provider','Courier'],['tracking','Tracking ID']]:[],v=>save('dispatch',{id,status:next,...v})));
    results.append(n);
   }
  }
  controls.oninput=render;render();
 }
 const versions=new WeakMap();
 async function load(host,key,customer){
  const identity=user(),rev=Symbol();
  versions.set(host,rev);host.replaceChildren();
  if(!identity)return;
  const refresh=()=>versions.get(host)===rev&&identity===user()&&load(host,key,customer),admin=identity.role==='admin';
  const area=el('div'),notice=line('Loading…');
  host.append(button('Refresh',refresh),notice);
  const save=async(k,data,method)=>{await api('portal/'+k,data,method);await refresh()};
  const act=(row,k,id,status)=>row.append(button('Mark '+status,()=>save(k,{id,status})));
  try{
   if(['overview','dashboard','orders','payments','reports','delivery','tracking','analytics','customer'].includes(key)){
    const orders=await all('orders'+(customer?'?customer='+encodeURIComponent(customer):''));
    if(key==='overview'){
     const [points,addresses]=await Promise.all([all('portal/rewards'),all('portal/addresses')]);
     metrics(area,{'Reward points':points[0]?.points_balance??0,'Saved addresses':addresses.length});
     area.append(button('Shop now',()=>location.assign('../')));
    }
    if(key==='dashboard'){
     const items=await all('inventory');
     metrics(area,{'Active listings':items.filter(x=>x.active&&x.productStatus==='published').length,'Out of stock':items.filter(x=>!x.quantity).length});
    }
    orderList(area,orders,refresh,key);
    if(customer){
     if(identity.superAdmin){
      const key=crypto.randomUUID();
      area.append(form('Adjust points',[['points','Points to add or subtract'],['reason','Reason']],v=>{
       const points=Number(v.points);
       if(!Number.isSafeInteger(points)||!points)throw Error('Enter a non-zero whole number.');
       if(confirm('Adjust points by '+points+' for this customer?'))return save('rewards',{id:customer,key,points,reason:v.reason});
      }));
     }
     area.append(el('h3','Login history'));
     try{
      const logins=await all('portal/logins?customer='+encodeURIComponent(customer));
      if(!logins.length)area.append(line('No login events recorded.'));
      for(const row of logins)record(area,row.event,date(row.time),[row.ip,row.city,row.region,row.country,row.device_model,row.agent].filter(Boolean).join(' · '));
     }catch(e){area.append(line(e.message))}
    }
   }
   if(key==='addresses'){
    const addresses=await all('portal/addresses');
    const fields=['name','mobile','pin','address','state','district','village','city','type'];
    function editor(item={}){
     return form('Save address',fields.map(k=>[k,k==='type'?'Address label':k,'text',item[k]||'',180]),v=>save('addresses',{...v,id:item.id}));
    }
    const edit=el('div');edit.append(editor());area.append(edit);
    for(const row of addresses){
     const d=JSON.parse(row.details),n=record(area,d.type,Object.values(d).join(', '));
     n.append(button('Edit',()=>{edit.replaceChildren(editor({...d,id:row.id}));edit.scrollIntoView()}),button('Remove',()=>confirm('Remove this saved address?')&&save('addresses',{id:row.id},'DELETE')));
    }
   }
   if(key==='settings'){
    record(area,identity.name||identity.username,identity.email,identity.superAdmin?'Super Admin':'Admin');
    if(identity.superAdmin)area.append(button('Open CRM',()=>location.assign('crm/')));
   }
   if(key==='onboarding'){
    const p=await api('portal/business');
    record(area,p.display_name,p.legal_name,p.approval_status);
    area.append(form('Update profile',[['type','Business type','text',p.business_type||'',80]],v=>save('business',v)));
   }
   if(key==='support')area.append(line('Contact the KPM team for orders, payments, returns or account help.'),button('Open KPM Care',()=>document.getElementById('kpm-support-launcher')?.click()));
   if(['inventory','products'].includes(key)){
    if(key==='products')area.append(form('Submit for review',[['name','Product name'],['description','Description','text','',1500],['price','Price in paise','number'],['quantity','Stock','number']],v=>save('listings',{...v,price:Number(v.price),quantity:Number(v.quantity)})));
    const rows=await all('inventory');
    for(const x of rows){
     const n=record(area,x.name,x.productStatus+' · '+money(x.priceMinor)+' · '+x.quantity+' in stock');
     if(key==='inventory')n.append(form('Update stock',[['quantity','Quantity','number',x.quantity]],async v=>{
      await api('inventory',{variantId:x.variantId,expectedQuantity:x.quantity,quantity:Number(v.quantity)},'PATCH');await refresh();
     }));
    }
    if(!rows.length)area.append(line('No products yet.'));
   }
   if(['campaigns','offers','banners'].includes(key)){
    for(const kind of admin?['offer','banner']:[key.slice(0,-1)])area.append(form(admin?'Publish '+kind:'Submit '+kind,[['title','Title','text','',90],['description','Announcement','text','',350]],v=>save('campaigns',{kind,...v})));
    for(const x of await all('portal/campaigns')){
     if(!admin&&key!==x.kind+'s')continue;
     const n=record(area,x.title,x.description,x.status);
     if(admin){if(x.status!=='published')act(n,'campaigns',x.id,'published');if(x.status!=='archived')act(n,'campaigns',x.id,'archived')}
    }
   }
   const dataset=({payments:'settlements',loyalty:'rewards'})[key]||key;
   if(['reviews','listings','settlements','audit','rewards'].includes(dataset)){
    if(key==='payments')area.append(el('h3','Partner settlements'));
    const rows=await all('portal/'+dataset);
    if(!rows.length)area.append(line('No records yet.'));
    for(const x of rows){
     if(dataset==='listings'){
      const n=record(area,x.name,x.display_name,x.description,money(x.price_minor));
      for(const s of ['published','rejected'])act(n,dataset,x.id,s);
     }
     if(dataset==='reviews'){
      const n=record(area,x.name,x.rating+' / 5 · '+x.moderation_status,x.body);
      if(admin)for(const s of ['approved','rejected'])act(n,dataset,x.id,s);
     }
     if(dataset==='settlements')record(area,money(x.amount_minor),x.status,x.partner_id,[x.period_start,x.period_end].filter(Boolean).join(' – '));
     if(dataset==='audit')record(area,x.action,date(x.created_at),x.entity_type,x.entity_id,x.actor_user_id);
     if(dataset==='rewards')record(area,x.points_balance+' points',admin?x.customer_id:'Current balance');
    }
   }
   if(user()===identity&&versions.get(host)===rev)notice.replaceWith(area);
  }catch(e){notice.textContent=e.message}
 }
 function show(key){
  if(!user())return;
  const host=document.getElementById('tab-'+key)?.querySelector('[data-live]');
  if(host)load(host,host.dataset.live);
 }
 function signIn(){
  const hash=location.hash.replace(/^#(tab-)?/,'');
  if(hash&&Array.from(document.querySelectorAll('[data-tab]')).some(b=>b.dataset.tab===hash))showTab(hash);
  const business=document.querySelector('.business-card b');
  if(business)business.textContent=user().name||user().username;
  show(document.querySelector('[data-tab].active')?.dataset.tab);
 }
 document.addEventListener('click',e=>{const b=e.target.closest('[data-tab],[data-go]');if(b)show(b.dataset.tab||b.dataset.go)});
 window.addEventListener('kpm-customer',e=>{
  const host=document.getElementById('customer-orders');
  if(e.detail)load(host,'customer',e.detail);else if(host){versions.set(host,0);host.replaceChildren()}
 });
 window.addEventListener('kpm-signed-in',signIn);
 window.addEventListener('kpm-signed-out',()=>{
  document.querySelectorAll('[data-live],#customer-orders,#customer-care-history').forEach(n=>n.replaceChildren());
  const b=document.querySelector('.business-card b');if(b)b.textContent='Business partner';
 });
 if(user())signIn();
})();
