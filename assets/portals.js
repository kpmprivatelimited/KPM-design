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
   if(type==='number'){input.min=['quantity','fee','commission'].includes(key)?0:1;input.max=({rating:5,commission:100,discount:99,fee:10000000})[key]||1000000000}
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
  const cols=['orderNumber','id','createdAt','status','customerId','totalMinor','rewardDiscount','packing','courier','paymentMethod','payment','reference','tracking'];
  const cell=v=>'"'+String(v??'').replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"';
  const csv=[cols,...rows.map(o=>cols.map(k=>k==='orderNumber'?o.orderNumber||o.id:o[k]))].map(row=>row.map(cell).join(',')).join('\r\n');
  const a=el('a');a.download='KPM-orders.csv';a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 function receiptFilename(o,kind){
  return 'KPM-'+kind+'-'+String(kind==='invoice'?o.invoiceNumber:(o.orderNumber||o.id)).replace(/[^A-Za-z0-9_-]/g,'_')+'.pdf';
 }
 function saveReceipt(blob,o,kind){
  const a=el('a');a.download=receiptFilename(o,kind);a.href=URL.createObjectURL(blob);
  document.body.append(a);a.click();a.remove();
  const revoke=()=>{clearTimeout(timer);URL.revokeObjectURL(a.href);window.removeEventListener('kpm-signed-out',revoke)};
  const timer=setTimeout(revoke,30000);window.addEventListener('kpm-signed-out',revoke,{once:true});
 }
 async function receipt(o,kind='receipt'){
  const account=user();
  const blob=await KPMPaymentReceipt.create(o,{date:date(o.createdAt),method:payLabel(o)},kind);
  if(account!==user())throw Error('Session changed.');
  saveReceipt(blob,o,kind);
 }
 let activeBillingPreview=null,billingPreviewGeneration=0;
 async function viewReceipt(o,kind='receipt'){
  const account=user(),locationAtStart=location.href,generation=++billingPreviewGeneration,opener=document.activeElement;
  activeBillingPreview?.();
  const rendered=await KPMPaymentReceipt.preview(o,{date:date(o.createdAt),method:payLabel(o)},kind);
  if(account!==user()||locationAtStart!==location.href||generation!==billingPreviewGeneration)throw Error('Session or page changed.');
  // Use the exact rendered PDF pages as images. This is reliable on mobile
  // browsers which cannot embed PDFs, and keeps the document entirely local.
  const dialog=el('dialog',null,'kpm-billing-preview');
  dialog.setAttribute('aria-labelledby','kpm-billing-preview-title');
  Object.assign(dialog.style,{width:'min(850px,94vw)',maxHeight:'92vh',boxSizing:'border-box',padding:'16px',border:'1px solid #c8d6ca',borderRadius:'12px',background:'#fff',color:'#222',overflow:'auto'});
  const toolbar=el('div');Object.assign(toolbar.style,{display:'flex',alignItems:'center',gap:'12px',flexWrap:'wrap',position:'sticky',top:'0',background:'#fff',padding:'8px 0',zIndex:'1'});
  const title=el('h2',kind==='invoice'?'Invoice preview':'Payment receipt preview');title.id='kpm-billing-preview-title';title.style.margin='0 auto 0 0';
  const close=el('button','Back to orders'),download=el('button','Download PDF');close.type=download.type='button';
  toolbar.append(title,download,close);dialog.append(toolbar);
  const urls=rendered.pages.map(page=>URL.createObjectURL(page));
  urls.forEach((url,i)=>{
   const img=el('img');img.src=url;img.alt=(kind==='invoice'?'Invoice':'Payment receipt')+' page '+(i+1)+' of '+urls.length;
   Object.assign(img.style,{display:'block',width:'100%',height:'auto',border:'1px solid #d6e1da',boxSizing:'border-box',margin:'10px 0'});
   dialog.append(img);
  });
  const marker='kpm-billing-preview-'+Date.now()+'-'+Math.random();
  let closed=false,historyAdded=false;
  function cleanup(back=false){
   if(closed)return;closed=true;
   window.removeEventListener('kpm-signed-out',closePreview);
   window.removeEventListener('kpm-signed-in',closePreview);
   window.removeEventListener('popstate',onBack);
   window.removeEventListener('pagehide',onHide);
   urls.forEach(url=>URL.revokeObjectURL(url));
   if(dialog.open)dialog.close();dialog.remove();if(activeBillingPreview===closePreview)activeBillingPreview=null;
   if(account===user()&&opener?.isConnected)opener.focus();
   if(back&&historyAdded&&history.state?.kpmBillingPreview===marker)history.back();
  }
  function closePreview(){cleanup(true)}
  function onBack(){cleanup(false)}
  function onHide(){cleanup(false)}
  close.onclick=closePreview;dialog.addEventListener('cancel',e=>{e.preventDefault();closePreview()});
  dialog.addEventListener('close',closePreview);
  download.onclick=()=>{if(account!==user()){closePreview();return}saveReceipt(rendered.blob,o,kind)};
  window.addEventListener('kpm-signed-out',closePreview);
  window.addEventListener('kpm-signed-in',closePreview);
  window.addEventListener('popstate',onBack);
  window.addEventListener('pagehide',onHide);
  activeBillingPreview=closePreview;document.body.append(dialog);
  try{
   // Preserve the current order route. Browser/device Back dismisses the
   // preview rather than leaving the customer's orders page.
   history.pushState({...history.state,kpmBillingPreview:marker},'',location.href);historyAdded=true;
   dialog.showModal();close.focus();
  }catch(error){cleanup(true);throw error}
 }
 const payLabel=o=>({upi:'UPI',netbanking:'NetBanking',bank:'Bank transfer (legacy)',cod:'Cash on delivery'})[o.paymentMethod]||'UPI';
 const fees=o=>o.packing!=null?'Packing '+money(o.packing)+' · Courier '+money(o.courier):'Delivery and packing '+money(o.fee||0);
 function rateEditor(area,rows,save,owner){
  area.append(el('h3','Packing and courier charges by PIN'),line('Enter rupees per order. Set either charge to ₹0 to remove it. Removing the PIN restores manual review for future orders.'));
  let edit;
  if(owner){
   edit=form('Save PIN charge',[['id','Six-digit PIN','text','',6],['packing','Packing charge (₹)','text','0',9],['courier','Courier charge (₹)','text','0',9]],v=>{
    const packing=Math.round(Number(v.packing)*100),courier=Math.round(Number(v.courier)*100);
    if(packing+courier>10000000)throw Error('Combined charges must be ₹1,00,000 or less.');
    if(confirm('Apply '+money(packing+courier)+' to future orders for '+v.id+'?'))return save('rates',{id:v.id,packing,courier});
   });
   const fields=edit.elements;
   Object.assign(fields.namedItem('id'),{inputMode:'numeric',pattern:'[1-9][0-9]{5}'});
   for(const key of ['packing','courier'])Object.assign(fields[key],{inputMode:'decimal',pattern:'[0-9]+([.][0-9]{1,2})?',title:'Rupees with up to two decimal places'});
   area.append(edit);
  }
  for(const x of rows){
   const row=record(area,x.id,fees(x),'Total '+money(x.fee));
   if(!owner)continue;
   row.append(button('Edit charges',()=>{
    edit.elements.namedItem('id').value=x.id;
    edit.elements.packing.value=((x.packing||0)/100).toFixed(2);
    edit.elements.courier.value=((x.courier??x.fee)/100).toFixed(2);
    edit.elements.packing.focus();
   }),button('Remove PIN',()=>confirm('Remove both charges for '+x.id+' and return it to manual review?')&&save('rates',{id:x.id},'DELETE')));
  }
 }
 function upiPanel(p,id){
  const panel=el('div',null,'upi-panel');
  const params={pa:p.upi,pn:p.merchant,tr:id.replaceAll('-',''),tn:'KPM '+id.slice(0,8),am:(p.total/100).toFixed(2),cu:'INR'};
  const uri='upi://pay?'+Object.entries(params).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
  const controls=el('div'),link=el('a','Open UPI app');
  link.href=uri;
  controls.append(el('h3',money(p.total)+' · '+p.merchant),el('strong',p.upi),line('Check the recipient and amount in your UPI app. Pay only once.'),link,
   button('Copy UPI ID',async()=>{
    try{await navigator.clipboard.writeText(p.upi);copyNote.textContent='UPI ID copied.'}
    catch{copyNote.textContent='Select and copy the UPI ID above.'}
   }));
  const copyNote=line('');copyNote.setAttribute('role','status');controls.append(copyNote);
  try{
   const qr=KPMAuth.drawQR(uri);qr.setAttribute('aria-label','Scan to pay '+money(p.total)+' to '+p.upi);
   panel.append(qr);
  }catch{controls.append(line('QR unavailable. Use the UPI ID or payment link.'))}
  if(p.youpi)controls.append(button('Open YouPI checkout',async()=>{
   const session=await api('portal/youpi',{id});
   location.assign(session.checkoutUrl);
  }));
  panel.append(controls);return panel;
 }
 async function campaignEditor(area,identity,save,act){
  const editable=!identity.access||identity.access.offers==='full';
  const [rows,products]=await Promise.all([all('portal/campaigns'),all('portal/campaign-products')]);
  const editor=el('div',null,'promo-editor');
  const campaignList=el('div',null,'kai-campaign-grid');
  area.append(editor,el('h3','Offers, banners and announcements'),campaignList);
  const labels={offer:'Offer',banner:'Banner',announcement:'Announcement'};
  const names=new Map(products.map(x=>[x.id,[x.name,x.unit,x.sku,money(x.price_minor)].filter(Boolean).join(' · ')]));
  function edit(row={}){
   const form=el('form',null,'promo-form'),fields=el('div'),side=el('div');
   editor.replaceChildren(form);form.append(fields,side);
   fields.append(el('h3',row.id?'Edit promotion':'New promotion'));
   function field(text,control){
    const label=el('label',text);label.append(control);fields.append(label);return control;
   }
   const kind=field('Type',el('select')),title=field('Title',el('input')),description=field('Announcement',el('textarea'));
   for(const [id,text] of Object.entries(labels))kind.add(new Option(text,id));
   kind.value=row.kind||'offer';
   Object.assign(title,{required:true,maxLength:90,value:row.title||'',placeholder:'Enter a headline'});
   Object.assign(description,{required:true,maxLength:350,rows:3,value:row.description||'',placeholder:'Describe the offer or share an update'});
   const start=field('Start date',el('input')),end=field('End date',el('input'));
   Object.assign(start,{type:'date',name:'startDate',value:row.startDate||''});
   Object.assign(end,{type:'date',name:'endDate',value:row.endDate||''});
   fields.append(el('small','India time (IST). Leave dates blank to start immediately or run without an end date. The end date is included.'));
   const target=field('Shop now destination',el('select'));
   target.add(new Option('All products',''));
   for(const [id,text] of names)target.add(new Option(text,id));
   if(row.variantId&&!names.has(row.variantId))target.add(new Option('Unavailable product · choose another',row.variantId));
   target.value=row.variantId||'';
   const file=field('Attach image (optional)',el('input'));
   file.type='file';file.accept='image/jpeg,image/png,image/webp';
   const note=el('small','JPG, PNG or WebP up to 3 MB. A square image works best.');
   const message=line('');message.setAttribute('role','alert');
   const heading=el('h3','Design template'),themes=el('div',null,'promo-themes');
   const preview=el('div',null,'promo-card'),copy=el('div'),tag=el('small'),headline=el('strong'),body=line(''),image=el('img');
   image.alt='Attachment preview';image.hidden=true;
   copy.append(tag,headline,body,el('span','Shop now →','promo-cta'));preview.append(copy,image);
   const publish=el('button',row.id?'Save changes':'Publish','btn');publish.type='submit';
   let theme=row.theme||'grove',attachment,token=0,processing=false;
   const clear=button('Remove image',()=>{
    token++;processing=false;attachment=row.hasImage?null:undefined;file.value='';image.hidden=clear.hidden=true;image.removeAttribute('src');message.textContent='';
   });
   clear.hidden=!row.hasImage;
   fields.append(note,clear);
   function update(){
    end.min=start.value;
    end.setCustomValidity(start.value&&end.value&&end.value<start.value?'Choose an end date on or after the start date.':'');
    target.required=kind.value==='offer';
    target.options[0].textContent=target.required?'Select a product':'All products';
    tag.textContent=labels[kind.value];headline.textContent=title.value||'Your headline';
    body.textContent=description.value||'Your announcement will appear here.';
    preview.dataset.theme=theme;
    for(const b of themes.children)b.setAttribute('aria-pressed',String(b.dataset.theme===theme));
   }
   for(const [id,text] of Object.entries({grove:'Grove',sunrise:'Sunrise',ocean:'Ocean',rose:'Rose'})){
    const b=el('button',text);b.type='button';b.dataset.theme=id;b.onclick=()=>{theme=id;update()};themes.append(b);
   }
   side.append(heading,themes,preview,line('Preview · Set actual prices under KPM product discounts.'),publish);
   if(row.id)side.append(button('Cancel',()=>edit()));
   side.append(message);
   function show(data){image.src='data:image/jpeg;base64,'+data;image.hidden=clear.hidden=false}
   if(row.hasImage)api('portal/campaign-image?id='+encodeURIComponent(row.id)+'&v='+encodeURIComponent(row.revision))
    .then(data=>{if(!token&&data)show(data)}).catch(()=>{if(!token)message.textContent='Preview unavailable. Your saved image will be kept.'});
   file.onchange=async()=>{
    const f=file.files[0];if(!f)return;
    const n=++token;processing=true;message.textContent='Preparing image…';
    try{
     if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>3145728)throw Error();
     const bitmap=await createImageBitmap(f);
     try{
      if(n!==token)return;
      for(const size of [1200,900,640,480]){
       const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height)),canvas=el('canvas');
       canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
       const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
       ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
       const data=canvas.toDataURL('image/jpeg',.84).split(',')[1];
       if(data.length<=420000){attachment=data;show(data);message.textContent='';return}
      }
      throw Error();
     }finally{bitmap.close()}
    }catch{if(n===token){file.value='';message.textContent='Image not attached. Choose a valid image up to 3 MB.'}}
    finally{if(n===token)processing=false}
   };
   form.oninput=update;update();
   form.onsubmit=async e=>{
    e.preventDefault();if(processing||publish.disabled)return;
    if(target.value&&!names.has(target.value)){message.textContent='Choose an available product.';return}
    publish.disabled=true;message.textContent='Saving…';
    try{await save('campaigns',{id:row.id,revision:row.revision,kind:kind.value,title:title.value.trim(),description:description.value.trim(),
      theme,startDate:start.value||null,endDate:end.value||null,variantId:target.value||null,image:attachment},row.id?'PATCH':'POST')}
    catch(err){message.textContent=err.message}finally{publish.disabled=false}
   };
  }
  if(editable)edit();
  if(!rows.length)campaignList.append(line('No promotions yet.'));
  for(const x of rows){
   const state=x.status==='published'?x.scheduleStatus||x.status:x.status;
   const dates=[x.startDate&&'From '+x.startDate,x.endDate&&'Through '+x.endDate].filter(Boolean).join(' · ');
   const n=record(campaignList,x.title,x.description,[labels[x.kind],state,dates&&dates+' IST',x.theme,x.hasImage?'Image attached':'',x.variantId?names.get(x.variantId)||'Product unavailable':'All products'].filter(Boolean).join(' · '));
   window.KPMAdminRest?.campaignCard(n,x,state);
   window.KPMV3Supplementary?.campaignCard(n,x,()=>api('portal/campaign-image?id='+encodeURIComponent(x.id)+'&v='+encodeURIComponent(x.revision)));
   if(!editable){window.KPMV3Supplementary?.campaignActions(n,x);continue;}
   n.append(button('Edit',()=>{edit(x);if(window.KPMV3Supplementary)window.KPMV3Supplementary.campaignOpen(editor);else editor.scrollIntoView({block:'start'})}));
   if(x.status!=='published')act(n,'campaigns',x.id,'published');
   if(x.status!=='archived')act(n,'campaigns',x.id,'archived');
   n.append(button('Delete',()=>confirm('Permanently delete “'+x.title+'” and its attachment?')&&save('campaigns',{id:x.id,revision:x.revision},'DELETE')));window.KPMV3Supplementary?.campaignActions(n,x);
  }
  window.KPMAdminRest?.campaignBoard(area,campaignList);
  window.KPMV3Supplementary?.campaignEditor(area,editor,edit,editable);
 }
 function checkoutEditor(area,cfg,save){
  const box=el('div',null,'checkout-settings');
  const enabled=(text,value)=>{
   const label=el('label'),input=el('input');input.type='checkbox';input.checked=!!value;label.append(input,' '+text);box.append(label);return input;
  };
  box.append(el('h3','Checkout payment methods'),el('strong',(cfg.upi?'UPI · '+cfg.upi:'UPI unavailable')+' · '+(cfg.gateway?'NetBanking '+cfg.gateway:'NetBanking unavailable')),
   line('UPI receipts require bank verification. Online payments require a delivery rate for the PIN code.'));
  const cod=enabled('Cash on delivery',cfg.cod);
  const unlimited=enabled('Unlimited open orders per customer',!cfg.openOrderLimit);
  const label=el('label','Maximum open orders per customer '),limit=el('input');
  Object.assign(limit,{type:'number',min:'1',max:'2147483647',step:'1',required:true,value:cfg.openOrderLimit||'',inputMode:'numeric'});
  label.append(limit);
  const toggle=()=>{label.hidden=limit.disabled=unlimited.checked;label.style.display=unlimited.checked?'none':'block'};
  unlimited.onchange=()=>{toggle();if(!unlimited.checked)limit.focus()};toggle();
  box.append(label,line('Requested and accepted orders count toward the limit. Changing it does not cancel existing orders.'));
  box.append(button('Save checkout settings',()=>{
   if(!unlimited.checked&&!limit.reportValidity())return;
   if(!cod.checked&&!cfg.gateway&&!cfg.upi)return alert('Enable online checkout before disabling cash on delivery.');
   return save('checkout-config',{bank:cfg.bank??null,cod:cod.checked,version:cfg.version,openOrderLimit:unlimited.checked?0:limit.valueAsNumber});
  }));
  area.prepend(box);return box;
 }
 // Check only while the customer is looking at orders or the account overview.
 let reviewTimer,reviewDialog,reviewBusy=false;
 const skipped=new Set();
 function reviewPage(){
  return user()?.role==='customer'&&!document.hidden&&
   !!document.querySelector('#tab-overview:not(.hidden),#tab-orders:not(.hidden),#tab-tracking:not(.hidden)')&&
   !document.querySelector('dialog[open],#kpm-login-gate')&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]');
 }
 function checkReviewsLater(delay=30000){
  clearTimeout(reviewTimer);
  if(user()?.role!=='customer')return;
  reviewTimer=setTimeout(async()=>{
   const account=user();
   try{
    if(!reviewPage()||reviewBusy)return;
    const list=await api('portal/review-requests');
    if(account!==user()||!reviewPage())return;
    const next=list.find(x=>!skipped.has(x.itemId));
    if(next)reviewProduct(next);
   }catch{/* My orders remains available if an automatic check fails. */}
   finally{if(account===user())checkReviewsLater()}
  },delay);
 }
 async function reviewJPEG(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>3*1024*1024)throw Error('Choose a JPG, PNG or WebP up to 3 MB.');
  const bitmap=await createImageBitmap(file);
  try{
   const canvas=el('canvas');
   for(const size of [1280,960,720,480]){
    const ratio=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
    canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const data=canvas.toDataURL('image/jpeg',.82).split(',')[1];
    if(data&&data.length<=320000)return data;
   }
   throw Error('Choose a smaller image.');
  }finally{bitmap.close()}
 }
 function reviewAttachments(send,message){
  const box=el('div',null,'review-files'),label=el('label','Add photos (optional)'),file=el('input'),strip=el('div',null,'review-strip');
  const photos=[];
  Object.assign(file,{type:'file',multiple:true,accept:'image/jpeg,image/png,image/webp'});
  label.append(file);box.append(label,el('small','Up to 3 photos · JPG, PNG or WebP · 3 MB each'),strip);
  function render(){
   strip.replaceChildren();
   photos.forEach((data,index)=>{
    const tile=el('div'),img=el('img'),remove=el('button','Remove');
    img.src='data:image/jpeg;base64,'+data;img.alt='Photo '+(index+1);
    remove.type='button';remove.setAttribute('aria-label','Remove photo '+(index+1));
    remove.onclick=()=>{if(!send.disabled){photos.splice(index,1);render();message.textContent=''}};
    tile.append(img,remove);strip.append(tile);
   });
  }
  file.onchange=async()=>{
   const files=Array.from(file.files);file.value='';
   if(files.length+photos.length>3){message.textContent='You can attach up to three photos.';return}
   file.disabled=send.disabled=true;message.textContent='Preparing photos…';
   try{
    const next=[];
    for(const f of files)next.push(await reviewJPEG(f));
    photos.push(...next);render();message.textContent='';
   }catch(e){message.textContent=e.name==='Error'?e.message:'Could not open this image. Try another photo.'}
   finally{file.disabled=send.disabled=false}
  };
  return {box,photos,file};
 }
 function moderationPhotos(host,review,approve){
  const strip=el('div',null,'review-strip');
  const view=button('View photos ('+review.photoCount+')',async()=>{
   const urls=await Promise.all(Array.from({length:review.photoCount},(_,position)=>
    api('portal/review-photo?id='+encodeURIComponent(review.id)+'&position='+position)));
   const pictures=urls.map((data,index)=>{
    const img=el('img');img.alt='Review photo '+(index+1);img.src='data:image/jpeg;base64,'+data;
    const toggle=el('button');toggle.type='button';toggle.append(img);toggle.setAttribute('aria-expanded','false');
    toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(toggle.getAttribute('aria-expanded')!=='true'));
    return toggle;
   });
   await Promise.all(pictures.map(b=>b.firstChild.decode()));
   strip.replaceChildren(...pictures);view.remove();if(approve)approve.disabled=false;
  });
  if(approve)approve.disabled=true;
  host.append(view,strip);
 }
 function reviewProduct(item){
  if(reviewDialog||reviewBusy||user()?.role!=='customer')return;
  const account=user(),dialog=reviewDialog=el('dialog',null,'kpm-review'),form=el('form');
  const heading=el('h2','How was your product?'),name=el('strong',item.name||item.variantId);
  heading.id='review-heading';dialog.setAttribute('aria-labelledby',heading.id);
  const later=el('button','Maybe later'),send=el('button','Submit review'),actions=el('div',null,'review-actions');
  const rating=el('fieldset'),stars=el('div',null,'review-stars'),caption=el('span','Select a rating');
  caption.setAttribute('aria-live','polite');
  rating.append(el('legend','Your rating'),stars,caption);
  for(let i=1;i<=5;i++){
   const label=el('label'),radio=el('input'),star=el('span','★');
   Object.assign(radio,{type:'radio',name:'rating',value:String(i),required:true});
   radio.setAttribute('aria-label',i+(i===1?' star':' stars'));
   star.setAttribute('aria-hidden','true');label.append(radio,star);stars.append(label);
   radio.onchange=()=>{
    [...stars.children].forEach((node,index)=>node.classList.toggle('chosen',index<i));
    caption.textContent=i+' out of 5';
   };
  }
  const label=el('label','Your review'),body=el('textarea'),message=line('');
  Object.assign(body,{name:'body',rows:4,required:true,maxLength:1000,placeholder:'What did you like? What could be better?'});
  body.oninput=()=>body.setCustomValidity('');
  label.append(body);message.setAttribute('role','status');
  later.type='button';send.type='submit';actions.append(later,send);
  const product=el('div',null,'review-item');product.append(name,el('small','Order '+(item.orderNumber||item.orderId)));
  const attachment=reviewAttachments(send,message);
  form.append(el('small','DELIVERED'),heading,product,rating,label,attachment.box,
   el('small','Your review and photos will be public after approval. Leave out personal details and shipping labels.'),message,actions);
  dialog.append(form);document.body.append(dialog);
  later.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(send.disabled)e.preventDefault()};
  dialog.onclose=()=>{
   if(account===user())skipped.add(item.itemId);
   if(reviewDialog===dialog)reviewDialog=null;
   dialog.remove();
  };
  form.onsubmit=async e=>{
   e.preventDefault();
   if(reviewBusy||send.disabled||account!==user())return;
   if(!body.value.trim()){body.setCustomValidity('Please enter your review.');body.reportValidity();return}
   reviewBusy=attachment.file.disabled=send.disabled=later.disabled=true;
   message.textContent='Submitting…';
   try{
    await api('portal/reviews',{id:item.itemId,rating:Number(form.elements.rating.value),body:body.value.trim(),photos:attachment.photos});
    if(user()!==account||!dialog.open)return;
    skipped.add(item.itemId);
    const done=el('button','Done');done.type='button';done.onclick=()=>dialog.close();
    heading.textContent='Thank you for your review';
    dialog.replaceChildren(heading,line('Your review of '+name.textContent+' is awaiting approval.'),done);
    done.focus();
    show(document.querySelector('[data-tab].active')?.dataset.tab);
   }catch(err){message.textContent=err.message}
   finally{reviewBusy=attachment.file.disabled=send.disabled=later.disabled=false}
  };
  dialog.showModal();
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkReviewsLater(500)});
 window.addEventListener('pageshow',()=>checkReviewsLater(500));
 function orderProductThumb(order){
  const items=[...new Map((order.items||[]).map((item,index)=>[item.productId||item.variantId||item.itemId||index,item])).values()];
  const first=items[0],name=first?.name||'Product';
  const box=el('span',null,'kp-order-products');
  if(!first)return box;
  const tile=el('span',null,'kp-order-thumb'),fallback=el('span',name.slice(0,1).toUpperCase(),'kp-order-thumb-fallback');
  tile.title=name;fallback.setAttribute('role','img');fallback.setAttribute('aria-label',name+' (photo unavailable)');
  tile.append(fallback);
  if(first.productId&&first.hasPhoto!==false){
   const image=el('img');image.alt=name;image.loading='lazy';image.decoding='async';
   image.addEventListener('load',()=>{fallback.hidden=true;image.classList.add('kp-order-photo-ready')},{once:true});
   image.addEventListener('error',()=>{image.remove();fallback.hidden=false},{once:true});
   image.src='https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/commerce/photos/'+encodeURIComponent(first.productId)+'/0';
   tile.append(image);
  }
  box.append(tile);
  if(items.length>1){const count=el('span','+'+(items.length-1),'kp-order-more');count.title=items.slice(1).map(i=>i.name||'Product').join(', ');count.setAttribute('aria-label',(items.length-1)+' more products');box.append(count)}
  return box;
 }
 function orderSummaryRef(order){
  const ref=el('span',null,'kp-order-ref');
  const thumb=orderProductThumb(order);
  if(thumb.childElementCount)ref.append(thumb);
  ref.append(el('strong','#'+(order.orderNumber||order.id)));
  return ref;
 }
 // V3 customer overview is composed from existing authorized live reads.
 function customerNav(label,key){return button(label,()=>document.querySelector('button[data-tab="'+key+'"]')?.click())}
 function customerOverview(area,orders,points,addresses,refresh){
  area.classList.add('kv3-overview');
  const top=el('div',null,'kv3-overview-top'),active=el('section',null,'kv3-card kv3-active'),reward=el('section',null,'kv3-card kv3-reward');
  const sorted=[...orders].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
  const order=sorted.find(o=>['requested','accepted','packed','shipped','return_requested'].includes(o.status));
  const hero=el('div',null,'kv3-order-hero');
  if(order){
   const first=order.items?.[0],status=el('span',KPMOrderProgress.label(order.status),'kv3-hero-status');const symbol=window.KPMAccountFidelity?.icon(order.status==='shipped'?'Truck':'Package');if(symbol)status.prepend(symbol);
   hero.append(status,el('h2',first?.name||'Current order'),el('p',[first?.name&&first.quantity?first.name+' × '+first.quantity:null,'#'+(order.orderNumber||order.id)].filter(Boolean).join(' · ')));
   const thumb=orderProductThumb(order);if(thumb.childElementCount)hero.append(thumb);
   hero.append(button('Track order',()=>{window.KPMCustomerTracking?.choose('#'+(order.orderNumber||order.id));document.querySelector('button[data-tab="tracking"]')?.click()}));
   const terminal=['return_requested','returned','refunded'].includes(order.status);
   active.append(hero,KPMOrderProgress.renderMini(order));
   if(terminal)active.append(el('p','Current status: '+KPMOrderProgress.label(order.status),'kv3-active-note'));
  }else{hero.append(el('span','Order activity','kv3-hero-status'),el('h2','No active orders'),line('Track your next order here.'),button('Shop marketplace',()=>location.assign('../')));active.append(hero)}
  const balance=points[0]?.available_points??Math.max(0,points[0]?.points_balance??0),frond=window.KPMAccountFidelity?.frond();if(frond)reward.append(frond);const rt=el('h2','KPM Rewards'),ri=window.KPMAccountFidelity?.icon('Award');if(ri)rt.prepend(ri);const pointsValue=el('strong',balance+' ','kv3-points');pointsValue.append(el('small','points'));
  reward.append(rt,pointsValue,el('b',balance>=20?'₹20 off unlocked':'Keep earning rewards'),line(balance>=20?'Select KPM Rewards at checkout to use 20 points.':'Earn 5 points after every two qualifying delivered orders.'),customerNav('View rewards','rewards'));
  top.append(active,reward);area.append(top);
  const lower=el('div',null,'kv3-overview-lower'),recent=el('section',null,'kv3-card kv3-recent'),saved=el('section',null,'kv3-card kv3-addresses');
  const rh=el('div',null,'kv3-cardhead');rh.append(el('h2','Recent orders'),customerNav('View all','orders'));recent.append(rh);
  orderList(recent,sorted.slice(0,3),refresh,'overview');
  const ah=el('div',null,'kv3-cardhead');ah.append(el('h2','Saved addresses'),customerNav('Manage','addresses'));saved.append(ah);
  for(const row of addresses.slice(0,2)){
   let d;try{d=JSON.parse(row.details)}catch{continue}if(!d||typeof d!=='object')continue;
   const card=el('div',null,'kv3-address'),icon=window.KPMAccountFidelity?.icon('Package'),copy=el('div');copy.append(el('b',d.type||'Saved address'),line([d.address,d.village,d.city,d.district,d.state,d.pin].filter(Boolean).join(', ')));if(icon)card.append(icon);card.append(copy);saved.append(card);
  }
  if(!addresses.length)saved.append(line('No saved addresses yet.'),customerNav('Add address','addresses'));
  lower.append(recent,saved);area.append(lower);
 }
 function orderList(host,rows,refresh,mode){
  const admin=user().role==='admin',can=key=>admin&&(!user().access||user().access[key]==='full');
  const manage=can('orders'),dispatch=can('delivery'),buyer=user().role==='customer',partner=user().role==='partner'&&!!window.KPMPartnerV3,compact=buyer&&mode==='overview'||partner&&mode==='dashboard',v3Orders=buyer&&['overview','orders'].includes(mode)||partner&&['dashboard','orders','delivery'].includes(mode);
  const controls=el('div',null,'filters'),filter=el('input'),state=el('select'),from=el('input'),to=el('input'),results=el('div');
  filter.placeholder=v3Orders?'Search orders or products':'Search order or item';filter.type='search';filter.setAttribute('aria-label','Search orders or products');
  state.setAttribute('aria-label','Order status');state.add(new Option('All statuses',''));
  for(const x of new Set(rows.map(r=>r.status)))state.add(new Option(KPMOrderProgress.label(x),x));
  from.type=to.type='date';from.setAttribute('aria-label','From date');to.setAttribute('aria-label','Through date');
  if(v3Orders&&!compact&&mode==='orders'){
   controls.classList.add('kv3-table-filters');const searchWrap=el('label',null,'kv3-search-filter'),searchIcon=window.KPMAccountFidelity?.icon('Search');if(searchIcon)searchWrap.append(searchIcon);searchWrap.append(filter);const actions=el('div',null,'kv3-filter-actions'),dates=el('div',null,'kv3-date-filters');dates.hidden=true;dates.append(from,to);const toggle=el('button','Date range','kv3-date-toggle');toggle.type='button';toggle.setAttribute('aria-expanded','false');toggle.onclick=()=>{dates.hidden=!dates.hidden;toggle.setAttribute('aria-expanded',String(!dates.hidden))};actions.append(state,toggle);controls.append(searchWrap,actions,dates);
  }else controls.append(filter,state,from,to);
  if(!compact)host.append(controls);host.append(results);if(v3Orders)results.className='kv3-order-results'+(compact?' kv3-compact':'');
  if(admin&&mode==='orders')window.KPMAdminInterior?.controls(controls,state);
  const attention=admin&&['payments','delivery'].includes(mode)?el('select'):null;
  if(attention){
   results.classList.add('kxo-queue-results');
   const payments=mode==='payments';
   attention.setAttribute('aria-label',payments?'Payment review':'Return review');
   attention.add(new Option('All orders',''));
   attention.add(new Option(payments?'Verify UPI payments':'Return requests','review'));
   if(host.dataset.review)attention.value='review';
   controls.append(attention);
  }
  const adminQueue=attention?(window.KPMOperationalV3?.queueControls(controls,state,attention,mode,filter,from,to)??window.KPMAdminRest?.queueControls(controls,state,attention,mode)):null;
  let focusOrder=null;
  if(buyer&&mode==='orders'){const focusKey='kpm-result-order-'+user().id;focusOrder=sessionStorage.getItem(focusKey);sessionStorage.removeItem(focusKey);if(focusOrder&&!rows.some(o=>o.id===focusOrder))focusOrder=null;if(focusOrder)filter.value=focusOrder;}
  let shown=[];
  if(mode==='reports'&&can('reports'))controls.append(button('Export CSV',()=>download(shown)));
  if(admin&&mode==='reports')window.KPMAdminFinal?.reportControls(controls,from,to);
  if(partner&&mode==='delivery')window.KPMPartnerV3?.deliveryToolbar(host,controls,()=>shown);
  function render(){
   shown=rows.filter(o=>{
    if(attention?.value==='review'&&(mode==='payments'?o.payment!=='pending':o.status!=='return_requested'))return false;
    if(adminQueue&&!adminQueue(o))return false;
    const day=new Date(Date.parse(o.createdAt.replace(' ','T')+'Z')+19800000).toISOString().slice(0,10);
    return (!state.value||o.status===state.value)&&(!from.value||day>=from.value)&&(!to.value||day<=to.value)&&JSON.stringify(o).toLowerCase().includes(filter.value.toLowerCase().trim());
   });
   results.replaceChildren();
   if(!shown.length){if(admin&&mode==='reports')window.KPMAdminFinal?.reportChart(results,shown,money);results.append(line(rows.length?'No matching orders.':'No orders yet.'));return}
   const stats={'Orders':shown.length,'Delivered value':money(shown.filter(o=>o.status==='delivered').reduce((n,o)=>n+o.totalMinor,0))};
   if(admin){
    stats['To verify']=shown.filter(o=>o.payment==='pending').length;
    stats['Returns']=shown.filter(o=>o.status==='return_requested').length;
   }
   if(partner&&mode==='delivery'){const extra=el('details',null,'kpx-delivery-metrics');extra.append(el('summary','Order summary'));metrics(extra,stats);results.append(extra);}else if(!compact&&!(v3Orders&&mode==='orders'))metrics(results,stats);
   if(admin&&mode==='reports')window.KPMAdminFinal?.reportChart(results,shown,money);
   if(v3Orders){const labels=el('div',null,'kv3-order-labels');for(const text of ['Order ID','Product','Amount','Payment','Status',''])labels.append(el('span',text));results.append(labels)}
   if(admin){
    const labels=el('div',null,'ka-order ka-order-labels');
    for(const title of ['Order','Placed','Amount','Status'])labels.append(el('span',title));
    if(['orders','delivery','payments','reports'].includes(mode))window.KPMAdminInterior?.labels(labels);
    results.append(labels);
   }
   for(const o of shown){
    const n=el('details'),id=o.id,orderNumber=o.orderNumber||id;
    if(buyer&&mode==='orders'&&focusOrder===id)n.open=true;
    if(admin){
     const summary=el('summary',null,'ka-order');
     const badge=el('span',KPMOrderProgress.label(o.status),'pill');
     if(['rejected','cancelled'].includes(o.status))badge.classList.add('ka-negative');
     else if(!['delivered','refunded'].includes(o.status))badge.classList.add('pending');
     const ref=orderSummaryRef(o);summary.append(ref,el('time',date(o.createdAt)),el('b',money(o.totalMinor)),badge);
     if(['orders','delivery','payments','reports'].includes(mode))window.KPMAdminInterior?.summary(summary,o,ref);
     if(mode==='payments')window.KPMOperationalV3?.paymentSummary(summary,o,orderNumber);
     n.append(summary);
    }else if(v3Orders){
     n.classList.add('kv3-order-card');const summary=el('summary',null,'kp-order-summary kv3-order-row');
     const ref=orderSummaryRef(o);ref.append(el('time',new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(o.createdAt.replace(' ','T')+'Z')),'kv3-order-date'));
     const first=o.items?.[0];const product=el('span',first?.name||first?.variantId||'Product information unavailable','kv3-order-product');
     if(first?.quantity)product.append(el('small',' × '+first.quantity+(o.items.length>1?' + '+(o.items.length-1)+' more':'')));
     const pay=el('span',o.payment==='pending'?'Under review':o.payment||'Not recorded','kv3-order-payment');if(buyer)pay.append(el('small',({upi:'UPI',netbanking:'NetBanking',bank:'Bank transfer (legacy)',cod:'Cash on delivery'})[o.paymentMethod]||'Method not recorded'));
     const badge=el('span',KPMOrderProgress.label(o.status),'kv3-order-status');badge.dataset.status=o.status;
     const arrow=el('span','›','kv3-order-chevron');arrow.setAttribute('aria-hidden','true');
     summary.append(ref,product,el('b',money(o.totalMinor),'kv3-order-amount'),pay,badge,arrow);if(partner&&mode==='delivery')window.KPMPartnerV3?.deliverySummary(summary,o,ref,badge);n.append(summary);
    }else{
     const summary=el('summary',null,'kp-order-summary');
     summary.append(orderSummaryRef(o),el('span',KPMOrderProgress.label(o.status)+' · '+money(o.totalMinor),'kp-order-summary-meta'));
     n.append(summary);
    }
    n.append(KPMOrderProgress.render(o));
    if(o.fee>0||o.packing!=null)n.append(line(fees(o)));
    if(o.rewardDiscount)n.append(line('KPM Rewards discount −'+money(o.rewardDiscount)));
    if(admin||buyer)n.append(line('Payment method · '+payLabel(o)));
    if(o.delivery)n.append(line(Object.values(o.delivery).filter(Boolean).join(', ')));
    if(o.returnReason)n.append(line('Return request · '+o.returnReason),line(o.returnNote||''));
    const returns=(label,status,caption)=>n.append(form(label,[['note',caption,'text','',500]],v=>confirm(label+' for order '+id+'?')&&save('returns',{id,status,note:v.note.trim()})));
    if(buyer&&o.status==='delivered'&&!o.returnReason)returns('Request return','return_requested','Reason for return');
    if(dispatch&&o.status==='return_requested'){
     returns('Confirm goods received','returned','Return inspection note');
     returns('Decline return','delivered','Reason for declining');
    }
    if(admin&&user().superAdmin&&o.status==='returned'){
     n.append(line('Record only a full refund already paid through your bank. This form does not transfer money.'));
     returns('Record completed refund','refunded','Bank refund reference');
    }
    if(o.tracking)n.append(line('Shipment · '+o.tracking));
    if(o.invoiceNumber)n.append(line('Invoice number · '+o.invoiceNumber));
    if(admin&&user().access?.invoices!=='none'&&window.KPMInvoiceDraft)n.append(button('Create invoice draft',()=>{
     const d=o.delivery||{},packing=o.packing??0;
     const status=o.status==='refunded'?'Refunded':['cancelled','rejected'].includes(o.status)?'Cancelled':o.payment==='verified'?'Paid':o.payment==='pending'?'Under verification':o.paymentMethod==='cod'?'Cash on delivery':'Awaiting payment';
     KPMInvoiceDraft.open({source:'Marketplace order',reference:orderNumber,invoiceNumber:o.invoiceNumber,invoiceDate:o.invoiceDate,date:o.invoiceDate||new Date(Date.parse(o.createdAt.replace(' ','T')+'Z')+19800000).toISOString().slice(0,10),buyer:d.name,buyerphone:d.mobile,buyeraddr:[d.address,d.village,d.city,d.district,d.state,d.pin].filter(Boolean).join(', '),items:o.items.map(i=>({name:i.name||i.variantId,qty:i.quantity,price:i.unitPriceMinor/100,category:i.category,sku:i.sku,image:i.productId&&i.hasPhoto!==false?'https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/commerce/photos/'+encodeURIComponent(i.productId)+'/0':undefined})),packing:packing/100,courier:(o.courier??Math.max(0,(o.fee??0)-packing))/100,discount:(o.rewardDiscount??0)/100,tax:0,payment:payLabel(o),paymentstatus:status});
    }));
    if(o.payment==='verified'&&(buyer||admin&&user().access?.payments!=='none')){
     n.append(button('View payment receipt',()=>viewReceipt(o)));
     n.append(button('Download payment receipt',()=>receipt(o)));
    }
    if((buyer||admin&&user().access?.invoices!=='none')&&o.invoiceNumber&&o.invoiceDate&&['delivered','return_requested','returned','refunded'].includes(o.status)){
     n.append(button('View invoice',()=>viewReceipt(o,'invoice')),button('Download invoice PDF',()=>receipt(o,'invoice')));
    }
    if(o.payment)n.append(line('Payment · '+(o.payment==='pending'?'Under review':o.payment)+(o.reference?' · '+o.reference:'')));
    for(const i of o.items){
     n.append(line((i.name||i.variantId)+' × '+i.quantity+' · '+money(i.unitPriceMinor*i.quantity)));
     if(buyer&&o.status==='delivered'){
      if(i.reviewed)n.append(line('Review · '+(i.reviewed==='pending'?'Awaiting approval':i.reviewed)));
      else n.append(button('Review product',()=>reviewProduct({...i,orderId:o.id,orderNumber:o.orderNumber})));
     }
    }
    async function save(key,v){await api('portal/'+key,v);await refresh()}
    if(o.status==='requested'&&(buyer||manage)){
     for(const status of (buyer?['cancelled']:['accepted','rejected'])){
      n.append(button(({cancelled:'Cancel order',accepted:'Accept order',rejected:'Reject order'})[status],async()=>{
       if(!confirm('Change order '+id+' to '+status+'?'))return;
       await api('orders/'+encodeURIComponent(id),{status},'PATCH');await refresh();
      }));
     }
    }
    const cod=o.paymentMethod==='cod';
    if(cod&&!o.payment&&!['rejected','cancelled'].includes(o.status))n.append(line('Due on delivery · '+money(o.totalMinor)));
    if(buyer&&!cod&&o.status==='requested')n.append(line('Payment details will appear here after KPM confirms your order.'));
    if(buyer&&!cod&&o.status==='accepted'&&(!o.payment||o.payment==='rejected')){
     const bank=o.paymentMethod==='bank';
     const pay=button(bank?'View bank details':'View UPI details',async()=>{
      const p=await api('portal/'+(bank?'bank':'upi')+'?order='+encodeURIComponent(id));
      pay.replaceWith(bank?line(p.name+' · Account '+p.account+' · IFSC '+p.ifsc+' · '+money(p.total)):upiPanel(p,id),
       line('Pay once. KPM will verify your reference manually.'),
       form('Submit payment reference',[['reference',bank?'Bank transfer reference / UTR':'UPI transaction reference','text','',32]],v=>save('payment',{id,reference:v.reference.trim()})));
     });
     n.append(pay);
    }
    if(admin&&user().access?.payments!=='none'&&o.paymentMethod==='upi'&&o.reference){
     const proof=button('View payment attachment',async()=>{
      const r=await KPMAuth.request(path+'portal/upi-receipt?id='+encodeURIComponent(id));
      if(r.status===404){proof.textContent='No attachment';return}
      if(!r.ok)throw Error('Unable to load receipt.');
      const image=el('img');image.alt='Customer payment attachment';image.style.maxWidth='100%';
      image.onload=image.onerror=()=>URL.revokeObjectURL(image.src);
      image.src=URL.createObjectURL(await r.blob());proof.replaceWith(image);
     });
     n.append(proof);
    }
    if(can('payments')&&o.payment==='pending')for(const status of ['verified','rejected'])n.append(button(status==='verified'?'Verify bank receipt':'Reject reference',()=>{
     if(confirm((status==='rejected'&&o.paymentMethod==='upi'?'Rejecting a checkout payment cancels the order. ':'')+'After checking the bank statement, mark '+money(o.totalMinor)+' for '+o.reference+' as '+status+'?'))return save('payment',{id,reference:o.reference,status});
    }));
    const next={accepted:'packed',packed:'shipped',shipped:'delivered'}[o.status];
    if(dispatch&&cod&&next==='delivered')n.append(button('Confirm cash collected & delivered',()=>{
     if(confirm('Confirm the full '+money(o.totalMinor)+' was collected and the order was delivered?'))return save('dispatch',{id,status:next,collected:true});
    }));
    else if(dispatch&&next&&(cod||o.payment==='verified'))n.append(form('Mark '+next,next==='shipped'?[['provider','Courier'],['tracking','Tracking ID']]:[],v=>save('dispatch',{id,status:next,...v})));
    if(buyer&&mode==='tracking')window.KPMCustomerTracking?.setOrder(n,o);
    results.append(n);
   }
  }
  controls.oninput=render;render();
 }
 const versions=new WeakMap();
 async function load(host,key,customer){
  if(['payments','delivery'].includes(key))window.KPMOperationalV3?.clearPanel(key);
  const identity=user(),rev=Symbol();
  versions.set(host,rev);host.replaceChildren();
  if(!identity)return;
  const refresh=()=>versions.get(host)===rev&&identity===user()&&load(host,key,customer),admin=identity.role==='admin';
  const area=el('div'),notice=line('Loading…');
  if(admin&&host.dataset.review){
   area.dataset.review='1';delete host.dataset.review;
  }
  const refreshButton=button('Refresh',refresh);
  if(identity.role==='customer'&&['overview','orders'].includes(key)){const toolbar=el('div',null,'kv3-toolbar');toolbar.append(button('Shop marketplace',()=>location.assign('../')),refreshButton);host.append(toolbar,notice)}else host.append(refreshButton,notice);
  const save=async(k,data,method)=>{await api('portal/'+k,data,method);await refresh()};
  const act=(row,k,id,status)=>row.append(button('Mark '+status,()=>save(k,{id,status})));
  try{
   if(key==='documents'){
    if(identity.role!=='customer'||customer)throw Error('Billing documents are unavailable for this account.');
    // Native orders endpoint enforces the signed-in customer scope. Fetch one
    // bounded page on demand, never prefetch other accounts or all orders.
    const list=el('section',null,'kvc-doc-panel'),bar=el('div',null,'kvc-doc-head'),search=el('input'),rows=el('div',null,'kvc-doc-list'),paging=el('div',null,'kvc-doc-paging');
    search.type='search';search.placeholder='Search order or invoice';search.setAttribute('aria-label','Search order or invoice on this page');
    bar.append(el('h3','Billing documents'),refreshButton,search);list.append(bar,rows,paging);area.append(list,el('p','Invoices are issued at delivery and retained after a return. Receipts require verified payment.','kvc-doc-note'));
    const validInvoice=o=>!!(o.invoiceNumber&&o.invoiceDate&&['delivered','return_requested','returned','refunded'].includes(o.status));
    const validReceipt=o=>o.payment==='verified';
    let offset=0,pageRows=[],readVersion=0;
    const pageSize=25;
    const render=()=>{
     rows.replaceChildren();
     const q=search.value.trim().toLowerCase(),available=pageRows.filter(o=>(validInvoice(o)||validReceipt(o))&&[o.orderNumber,o.id,o.invoiceNumber].some(v=>String(v||'').toLowerCase().includes(q)));
     if(!available.length){rows.append(el('p',q?'No matching billing documents on this page.':'No issued billing documents on this page.','kvc-doc-empty'));return}
     for(const o of available){
      const row=el('div',null,'kvc-doc-row'),ref=el('div',null,'kvc-doc-reference'),title=el('div',null,'kvc-doc-refcopy'),details=el('div',null,'kvc-doc-pair'),actions=el('div',null,'kvc-doc-actions');
      title.append(el('b',o.items?.[0]?.name||'Product information unavailable'),el('small',o.orderNumber||o.id));ref.append(orderProductThumb(o),title);
      details.append(el('b',validInvoice(o)?o.invoiceNumber:'Awaiting invoice'),el('span',money(o.totalMinor)));
      if(validInvoice(o))actions.append(button('Invoice',()=>viewReceipt(o,'invoice')));
      if(validReceipt(o))actions.append(button('Payment receipt',()=>viewReceipt(o)));
      row.append(ref,details,actions);rows.append(row);
     }
    };
    search.oninput=render;
    async function page(next){
     const generation=++readVersion;rows.replaceChildren(line('Loading billing documents…'));paging.replaceChildren();
     try{
      const data=await api('orders?limit='+pageSize+'&offset='+next);
      if(user()!==identity||versions.get(host)!==rev||generation!==readVersion)return;
      if(!Array.isArray(data))throw Error('Unable to load billing documents.');
      offset=next;pageRows=data;render();
      if(offset>0)paging.append(button('Previous orders',()=>page(Math.max(0,offset-pageSize))));
      if(data.length===pageSize)paging.append(button('Next orders',()=>page(offset+pageSize)));
     }catch(e){if(user()===identity&&versions.get(host)===rev&&generation===readVersion){rows.replaceChildren(line(e.message));paging.replaceChildren(button('Retry',()=>page(next)))}}
    }
    await page(0);
   }
   if(['overview','dashboard','orders','payments','reports','delivery','tracking','analytics','customer'].includes(key)){
    const section=admin&&['payments','delivery','reports'].includes(key)?key:'orders';
    const canList=identity.access?.[section]!=='none';
    const partnerDashboard=identity.role==='partner'&&['dashboard','analytics'].includes(key)&&!!window.KPMPartnerV3;
    const partnerExtras=partnerDashboard?Promise.all([all('inventory'),all('portal/earnings').catch(()=>null)]).then(result=>({result}),error=>({error})):null;
    const orders=canList?await all('orders'+(customer?'?customer='+encodeURIComponent(customer):section!=='orders'?'?view='+section:'')):[];
    if(key==='overview'){
     const [points,addresses]=await Promise.all([all('portal/rewards'),all('portal/addresses')]);
     if(identity.role==='customer')customerOverview(area,orders,points,addresses,refresh);
     else{metrics(area,{'Reward points':points[0]?.available_points??Math.max(0,points[0]?.points_balance??0),'Saved addresses':addresses.length});area.append(button('Shop now',()=>location.assign('../')))}
    }
    if(key==='dashboard'||partnerDashboard){
     if(partnerDashboard){const extra=await partnerExtras;if(extra.error)throw extra.error;const [inventory,earnings]=extra.result;KPMPartnerV3.renderDashboard({area,orders,inventory,earnings,refresh,refreshButton,orderList,el,button,money,pageKey:key});}
     else{const items=await all('inventory');metrics(area,{'Active listings':items.filter(x=>x.active&&x.productStatus==='published').length,'Out of stock':items.filter(x=>!x.quantity).length})}
    }
    if(canList&&!partnerDashboard&&!(key==='overview'&&identity.role==='customer'))orderList(area,orders,refresh,key);
    if(admin&&key==='reports')window.KPMAdminFinal?.reportRefresh(area,refreshButton);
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
    const fields={name:'Recipient name',mobile:'Mobile number',pin:'PIN code',address:'House, street or area',state:'State',district:'District',village:'Village / post office',city:'City (optional)',type:'Label (Home, Work, Other)'};
    const edit=el('div');
    function editor(item={}){
     const f=form(item.id?'Update address':'Save address',Object.entries(fields).map(([k,label])=>[k,label,'text',item[k]||'',180]),v=>save('addresses',{...v,id:item.id}));
     f.elements.city.required=false;
     Object.assign(f.elements.mobile,{inputMode:'numeric',pattern:'[6-9][0-9]{9}',maxLength:10});
     Object.assign(f.elements.pin,{inputMode:'numeric',pattern:'[1-9][0-9]{5}',maxLength:6});
     f.append(button('Cancel',()=>edit.replaceChildren()));
     edit.replaceChildren(f);KPMAddress.addressForm(f);f.elements.namedItem('name').focus();
    }
    area.append(line(addresses.length+' of 20 addresses saved. Choose any saved address at checkout.'));
    if(addresses.length<20)area.append(button('Add address',()=>editor()));
    area.append(edit);
    for(const row of addresses){
     const d=JSON.parse(row.details),n=record(area,d.type+' · '+d.name,[d.address,d.village,d.city,d.district,d.state,d.pin].filter(Boolean).join(', '),d.mobile);
     n.append(button('Edit',()=>editor({...d,id:row.id})),button('Remove',()=>confirm('Remove this saved address?')&&save('addresses',{id:row.id},'DELETE')));
    }
   }
   if(key==='settings'){
    record(area,identity.name||identity.username,identity.email,identity.superAdmin?'Super Admin':'Admin');
    if(identity.superAdmin)area.append(button('Open CRM',()=>location.assign('crm/')));
   }
   if(key==='onboarding'||(key==='listings'&&identity.superAdmin)){
    area.append(el('h3','Business document review'));
    const docs=await all('portal/documents');
    if(!docs.length)area.append(line('No documents submitted.'));
    if(!admin&&docs.filter(x=>x.review_status==='pending').length<5){
     const kind=el('select'),image=el('input');
     kind.setAttribute('aria-label','Document type');image.type='file';image.accept='image/jpeg,image/png';image.setAttribute('aria-label','Document image');
     for(const label of ['Business registration','GST registration','Trading licence'])kind.add(new Option(label,label));
     area.append(line('Provide a legible JPEG or PNG of a business document only. Exclude personal ID and banking details.'),kind,image,button('Submit document',async()=>{
      const file=image.files[0];
      if(!file||file.size>8000000||!['image/jpeg','image/png'].includes(file.type))throw Error('Choose a JPEG or PNG up to 8 MB.');
      const bitmap=await createImageBitmap(file),scale=Math.min(1,1900/Math.max(bitmap.width,bitmap.height));
      const canvas=el('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
      const jpeg=canvas.toDataURL('image/jpeg',.8).split(',')[1];
      if(!jpeg||jpeg.length>820000)throw Error('Use a smaller, cropped document image.');
      if(user()===identity)await save('documents',{type:kind.value,jpeg});
     }));
    }
    for(const x of docs){
     const row=record(area,x.display_name,x.document_type,x.review_status,date(x.uploaded_at));if(identity.role==='partner')row.classList.add('kpv3-document-record');
     row.append(button('View document',async()=>{
      const img=el('img');img.alt=x.document_type;img.style.maxWidth='100%';
      img.src='data:image/jpeg;base64,'+(await api('portal/document?id='+encodeURIComponent(x.id))).jpeg;
      row.append(img,button('Close image',()=>img.remove()));
     }));
     if(admin&&x.review_status==='pending')for(const status of ['verified','rejected'])row.append(button('Mark '+status,()=>confirm('Mark this document '+status+'?')&&save('documents',{id:x.id,status})));
    }
   }
   if(key==='listings'&&identity.superAdmin)window.KPMV3Supplementary?.submissionDocs(area);
   if(key==='delivery'&&admin){
    const rates=el('div',null,'kai-rate-panel');rateEditor(rates,await all('portal/rates'),save,identity.superAdmin);area.classList.add('kai-delivery-workspace');area.prepend(rates);
   }
   if(key==='payments'&&identity.superAdmin){
    checkoutEditor(area,await api('portal/checkout-config'),save);
    area.append(el('h3','Partner commission'),line('Rates apply to future orders only.'));
    for(const x of await all('portal/commissions')){
     const row=record(area,x.display_name,x.percent==null?'No rate set':x.percent+'%');
     row.append(form('Set commission',[['commission','Whole percent','number',x.percent??'']],v=>confirm('Set commission to '+v.commission+'%?')&&save('commissions',{id:x.id,percent:Number(v.commission)})));
     if(x.percent!=null)row.append(button('Remove rate',()=>confirm('Remove this rate for new orders?')&&save('commissions',{id:x.id},'DELETE')));
    }
   }
   if(key==='payments'||key==='settlements'){
    area.append(el('h3','Delivered and paid items'),line('Estimated proceeds before settlement. Payments are made separately.'));
    const earnings=await all('portal/earnings');
    if(identity.role==='partner'&&key==='settlements')window.KPMPartnerV3?.settlementTotals(area,earnings,money);
    if(!earnings.length)area.append(line('No eligible order lines.'));
    for(const x of earnings){const row=record(area,x.order_id,x.partner_id,'Gross '+money(x.gross),x.commission==null?'No rate at checkout':'Commission '+money(x.commission)+' · Net '+money(x.gross-x.commission));if(identity.role==='partner')row.classList.add('kpv3-earning-record')}
   }
   if(key==='campaigns'&&admin){
    await campaignEditor(area,identity,save,act);
    area.append(el('h3','KPM product discounts'),line('Applying a discount changes the selling price. Publishing a promotion does not.'));
    for(const x of await all('portal/discounts')){
     const row=record(area,x.name+' · '+x.id,'List '+money(x.price_minor)+' · Selling price '+money(x.net));
     row.append(form('Apply discount',[['discount','Whole percent (1–99)','number',x.percent??'']],v=>confirm('Apply '+v.discount+'% off '+x.name+'?')&&save('discounts',{id:x.id,percent:Number(v.discount)})));
     if(x.percent)row.append(button('Remove discount',()=>confirm('Restore list price?')&&save('discounts',{id:x.id},'DELETE')));
    }
    window.KPMV3Supplementary?.campaignDiscounts(area);

   }
   if(key==='onboarding'){
    const p=await api('portal/business');
    const business=record(area,p.display_name,p.legal_name,p.approval_status);if(identity.role==='partner')business.classList.add('kpv3-business-record');
    area.append(form('Update profile',[['type','Business type','text',p.business_type||'',80]],v=>save('business',v)));
   }
   if(key==='support')area.append(line('Contact the KPM team for orders, payments, returns or account help.'),button('Open KPM Care',()=>document.getElementById('kpm-support-launcher')?.click()));
   if(['inventory','products'].includes(key)){
    if(key==='products')area.append(form('Submit for review',[['name','Product name'],['description','Description','text','',1500],['price','Price in paise','number'],['quantity','Stock','number']],v=>save('listings',{...v,price:Number(v.price),quantity:Number(v.quantity)})));
    const rows=await all('inventory');
    if(identity.role==='partner'&&window.KPMPartnerV3)area.classList.add(key==='products'?'kpv3-products':'kpv3-inventory');
    for(const x of rows){
     const n=record(area,x.name,x.productStatus+' · '+money(x.priceMinor)+' · '+x.quantity+' in stock');
     if(identity.role==='partner')window.KPMPartnerV3?.productRow(n,x,key,money);
     if(key==='inventory')n.append(form('Update stock',[['quantity','Quantity','number',x.quantity]],async v=>{
      await api('inventory',{variantId:x.variantId,expectedQuantity:x.quantity,quantity:Number(v.quantity)},'PATCH');await refresh();
     }));
    }
    if(!rows.length)area.append(line('No products yet.'));
   }
   if(!admin&&['offers','banners'].includes(key)){
    for(const kind of [key.slice(0,-1)])area.append(form('Submit '+kind,[['title','Title','text','',90],['description','Announcement','text','',350]],v=>save('campaigns',{kind,...v})));
    for(const x of await all('portal/campaigns')){
     if(!admin&&key!==x.kind+'s')continue;
     const n=record(area,x.title,x.description,x.status);if(identity.role==='partner'){n.classList.add('kpv3-campaign-record');window.KPMPartnerV3?.campaignRecord(n,x);}

    }
   }
   const dataset=({payments:'settlements',loyalty:'rewards'})[key]||key;
   if(['reviews','listings','settlements','audit','rewards'].includes(dataset)){
    if(key==='payments')area.append(el('h3','Partner settlements'));
    const rows=await all('portal/'+dataset);
    if(dataset==='reviews'&&admin){
     const pending=rows.filter(x=>x.moderation_status==='pending').length;
     area.append(line(pending+' awaiting approval · Only approved reviews appear on products.'));
    }
    const board=admin&&['reviews','rewards'].includes(dataset)?el('div',null,'kai-'+dataset+'-list'):area;
    if(board!==area)area.append(board);
    if(!rows.length)board.append(line(dataset==='reviews'?'No customer reviews yet.':'No records yet.'));
    for(const x of rows){
     if(dataset==='listings'){
      const n=record(area,x.name,x.display_name,x.description,money(x.price_minor));
      for(const s of ['published','rejected'])act(n,dataset,x.id,s);if(admin)window.KPMV3Supplementary?.submissionCard(n,x);
     }
     if(dataset==='reviews'){
      const n=record(board,x.name,x.rating+' / 5 · '+x.moderation_status,x.body);if(identity.role==='partner'){n.classList.add('kpv3-review-record');window.KPMPartnerV3?.reviewRecord(n,x);}
      if(admin){
       window.KPMAdminRest?.reviewCard(n,x);
       if(x.orderId)n.append(line('Order '+(x.orderNumber||x.orderId)));
       let approve;
       const controls=el('div');
       for(const status of ['approved','rejected']){
        if(status===x.moderation_status)continue;
        const decision=button(status==='approved'?'Approve':'Reject',()=>save('reviews',{id:x.id,status,previous:x.moderation_status}));
        if(status==='approved')approve=decision;
        controls.append(decision);
       }
       if(x.photoCount)moderationPhotos(n,x,approve);
       n.append(controls);window.KPMV3Supplementary?.reviewCard(n,x);
      }
     }
     if(dataset==='settlements'){const row=record(area,money(x.amount_minor),x.status,x.partner_id,[x.period_start,x.period_end].filter(Boolean).join(' – '));if(identity.role==='partner'){row.classList.add('kpv3-settlement-record');window.KPMPartnerV3?.settlementRecord(row,x,money);}}
     if(dataset==='audit'){const card=record(area,x.action,date(x.created_at),x.entity_type,x.entity_id,x.actor_user_id);if(admin)window.KPMAdminFinal?.auditCard(card,x);}
     if(dataset==='rewards'){
      const available=x.available_points??Math.max(0,x.points_balance),delivered=x.delivered_orders??0;
      const n=record(board,(admin?x.points_balance:available)+' points',admin?x.customer_id:'Available balance',delivered+' qualifying delivered orders',x.points_balance<0?'Points reversal debt: '+(-x.points_balance)+' points; future earnings will offset it.':'');
      n.append(line('Earn 5 points for every 2 delivered orders. Redeem 20 points for ₹20 off at checkout.'));
      if(admin){window.KPMAdminRest?.rewardCard(n,x);window.KPMV3Supplementary?.rewardCard(n,x,available);}
      if(!admin)n.append(line(available>=20?'Coupon unlocked — select KPM Rewards at checkout.':(20-available)+' more points to unlock your coupon.'),button('Shop now',()=>location.assign('../')));
     }
    }
    if(admin&&dataset==='audit')window.KPMAdminFinal?.auditBoard(area);
    if(admin&&dataset==='reviews')window.KPMAdminRest?.reviewBoard(area,board);
    if(admin&&dataset==='rewards')window.KPMAdminRest?.rewardBoard(area,board);
   }
   if(identity.access?.[({campaigns:'offers',listings:'products'})[key]||key]==='view'&&['listings','campaigns','reviews'].includes(key)){
    area.querySelectorAll('form,.record button').forEach(n=>n.remove());
   }
   if(user()===identity&&versions.get(host)===rev){if(identity.role==='partner')window.KPMPartnerV3?.decorate(key,area);notice.replaceWith(area);if(admin&&['payments','delivery'].includes(key))window.KPMOperationalV3?.finishQueue(area,refreshButton,key);if(key==='payments'&&identity.superAdmin){const panel=area.querySelector('.checkout-settings');if(panel)window.KPMOperationalV3?.ownerPanel(panel,'payments');}if(key==='delivery'&&admin){const panel=area.querySelector('.kai-rate-panel');if(panel)window.KPMOperationalV3?.ownerPanel(panel,'delivery');}}
  }catch(e){notice.textContent=e.message}
 }
 function show(key){
  if(!user())return;
  if(['orders','overview','tracking'].includes(key))checkReviewsLater(500);
  if(document.getElementById('tab-'+key)?.hasAttribute('data-denied'))return;
  const host=document.getElementById('tab-'+key)?.querySelector('[data-live]');
  if(host)load(host,host.dataset.live);
 }
 function signIn(){
  checkReviewsLater(600);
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
  clearTimeout(reviewTimer);skipped.clear();reviewDialog?.close();
  document.querySelectorAll('[data-live],#customer-orders,#customer-care-history').forEach(n=>n.replaceChildren());
  const b=document.querySelector('.business-card b');if(b)b.textContent='Business partner';
 });
 if(user())signIn();
})();
