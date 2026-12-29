/* Local-only PDF generation. Canvas preserves Unicode and INR symbols without
   sending receipt information to third parties or requiring external fonts. */
(()=>{
 'use strict';
 const W=595,H=842,margin=42,right=W-margin;
 const green='#165638',ink='#222222',muted='#666666';
 const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',currencyDisplay:'code'}).format((value||0)/100);
 const font='Arial, sans-serif';
 const logoURL=new URL('kpm-invoice-logo.webp',document.currentScript.src).href;
 const wideLogoURL=new URL('kpm-brand-static.svg?v=1',document.currentScript.src).href;
 const photoBase='https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/commerce/photos/';
 const ascii=s=>new TextEncoder().encode(s);
 function pdf(images){
  const chunks=[],offsets=[0];let length=0;
  const push=value=>{const bytes=typeof value==='string'?ascii(value):value;chunks.push(bytes);length+=bytes.length};
  const object=(id,body)=>{offsets[id]=length;push(id+' 0 obj\n');push(body);push('\nendobj\n')};
  push('%PDF-1.4\n');push(new Uint8Array([37,226,227,207,211,10]));
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  object(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
  images.forEach((image,i)=>{
   const page=3+i*3,draw=page+1,img=page+2;
   object(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /XObject << /Receipt '+img+' 0 R >> >> /Contents '+draw+' 0 R >>');
   const stream='q '+W+' 0 0 '+H+' 0 0 cm /Receipt Do Q\n';
   object(draw,'<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
   offsets[img]=length;
   push(img+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+image.width+' /Height '+image.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.data.length+' >>\nstream\n');
   push(image.data);push('\nendstream\nendobj\n');
  });
  const xref=length;
  push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(const offset of offsets.slice(1))push(String(offset).padStart(10,'0')+' 00000 n \n');
  push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(chunks,{type:'application/pdf'});
 }
 function loadImage(url,crossOrigin=false){
  return new Promise(resolve=>{
   const img=new Image();let done=false;
   const finish=value=>{if(done)return;done=true;clearTimeout(timer);img.onload=null;img.onerror=null;resolve(value)};
   const timer=setTimeout(()=>finish(null),2500);
   img.onload=()=>finish(img.naturalWidth?img:null);img.onerror=()=>finish(null);
   img.referrerPolicy='no-referrer';if(crossOrigin)img.crossOrigin='anonymous';
   img.src=url;
  });
 }
 async function render(order,labels,kind='receipt'){
  if(kind==='receipt'&&order.payment!=='verified')throw Error('Payment has not been verified.');
  if(kind==='invoice'&&(!order.invoiceNumber||!order.invoiceDate||!['delivered','return_requested','returned','refunded'].includes(order.status)))throw Error('Invoice has not been issued.');
  if(!['receipt','invoice'].includes(kind))throw Error('Unknown document type.');
  const invoice=kind==='invoice',items=order.items||[],ids=[...new Set(items.map(i=>i.productId).filter(id=>typeof id==='string'&&id&&id.length<=256))];
  const logoPromise=(async()=>{
   if(window.KPMInvoiceLogo?.issuedVariant(kind,order.invoiceDate)==='wide'){
    const image=await loadImage(wideLogoURL);if(image)return {image,wide:true};
   }
   return {image:await loadImage(logoURL),wide:false};
  })();
  const [{image:logo,wide:wideLogo},...photos]=await Promise.all([logoPromise,...ids.map(id=>loadImage(photoBase+encodeURIComponent(id)+'/0',true))]);
  const images=new Map(ids.map((id,index)=>[id,photos[index]]));
  const pages=[];let canvas,ctx,y;
  const edges=[margin,margin+30,margin+93,margin+282,margin+323,margin+414,right];
  function text(value,x,baseline,{size=10,bold=false,color=ink,align='left',maxWidth}={}){
   ctx.font=(bold?'600 ':'400 ')+size+'px '+font;ctx.fillStyle=color;ctx.textAlign=align;
   if(maxWidth)ctx.fillText(String(value??''),x,baseline,maxWidth);else ctx.fillText(String(value??''),x,baseline);
  }
  function wrap(value,width,size=10,bold=false){
   ctx.font=(bold?'600 ':'400 ')+size+'px '+font;const lines=[];let line='';
   for(const word of String(value??'').split(/\s+/)){
    if(line&&ctx.measureText(line+' '+word).width<=width){line+=' '+word;continue}
    if(line){lines.push(line);line=''}
    for(const char of word){if(line&&ctx.measureText(line+char).width>width){lines.push(line);line=''}line+=char}
   }
   if(line)lines.push(line);return lines.length?lines:[''];
  }
  function fitImage(img,x,y,w,h){
   if(!img)return false;
   const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
   if(!iw||!ih)return false;
   const scale=Math.min(w/iw,h/ih);ctx.drawImage(img,x+(w-iw*scale)/2,y+(h-ih*scale)/2,iw*scale,ih*scale);return true;
  }
  function rule(at){ctx.strokeStyle=green;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(margin,at);ctx.lineTo(right,at);ctx.stroke()}
  function band(){ctx.fillStyle=green;ctx.fillRect(0,0,W,8)}
  function finish(final=false){
   ctx.fillStyle=green;ctx.fillRect(margin,H-63,right-margin,24);
   text('Thank you for shopping with KPM Private Limited!',W/2,H-48,{size:10,bold:true,color:'#fff',align:'center'});
   text(invoice?'This is a system-generated invoice · Not a GST tax invoice':'This is a system-generated payment receipt · Not a GST tax invoice',margin,H-23,{size:9,color:muted});
   text('Page '+(pages.length+1),right,H-23,{size:9,color:muted,align:'right'});
   const raw=atob(canvas.toDataURL('image/jpeg',.95).split(',')[1]);
   pages.push({width:canvas.width,height:canvas.height,data:Uint8Array.from(raw,c=>c.charCodeAt(0))});
  }
  function start(){
   canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=H*2;ctx=canvas.getContext('2d');
   if(!ctx)throw Error('PDF generation is unavailable in this browser.');
   ctx.scale(2,2);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);band();
   const first=!pages.length;
   const sellerName='KPM Private Limited',sellerSize=19,logoSize=64;
   ctx.font='600 '+sellerSize+'px '+font;
   const sellerWidth=Math.min(270,ctx.measureText(sellerName).width);
   // Keep the name and contact details left-aligned; center the emblem above
   // the name's real text width, with a dedicated 29-point baseline gap.
   const logoTop=20,logoBottom=logoTop+logoSize;
   // The approved static lockup is wide; retain the original 64-point
   // header box height and all subsequent invoice content positions.
   const logoWidth=wideLogo?180:logoSize;
   if(logo)fitImage(logo,margin+(sellerWidth-logoWidth)/2,logoTop,logoWidth,logoSize);
   const sellerY=logo?logoBottom+29:45;
   text(sellerName,margin,sellerY,{size:sellerSize,bold:true,color:green,maxWidth:270});
   text('kpmprivatelimited@gmail.com',margin,sellerY+15,{size:10});
   text('WhatsApp: +91 90259 45243',margin,sellerY+28,{size:10});
   text('GSTIN: NA',margin,sellerY+41,{size:10});
   text(invoice?'INVOICE':'PAYMENT RECEIPT',right,46,{size:22,bold:true,color:green,align:'right',maxWidth:230});
   let metaY=65;
   for(const value of [order.invoiceNumber?'Invoice No: '+order.invoiceNumber:'',order.invoiceDate?'Date: '+order.invoiceDate:'','Order No: '+(order.orderNumber||order.id),'Ordered: '+labels.date+' IST'].filter(Boolean)){
    const orderID=value.startsWith('Order No:'),size=orderID?8.5:10,bold=value.startsWith('Invoice No');
    for(const line of wrap(value,215,size,bold)){text(line,right,metaY,{size,align:'right',bold});metaY+=size+3}
   }
   const at=Math.max(sellerY+53,metaY+3);rule(at);y=at+14;
   if(first){
    const d=order.delivery||{};
    text('Bill To',margin,y,{size:11,bold:true});y+=15;
    const address=[d.address,d.village,d.city,d.district,d.state,d.pin].filter(Boolean).join(', ');
    for(const value of [d.name,address,d.mobile?'Phone: '+d.mobile:''].filter(Boolean))paragraph(value);
    y+=8;
   }
  }
  function ensure(height){if(y+height>H-73){finish();start()}}
  function paragraph(value,opts={}){
   for(const row of wrap(value,right-margin,opts.size||10,opts.bold)){
    ensure(15);text(row,margin,y+10,opts);y+=15;
   }
  }
  function grid(height,fill=null){
   if(fill){ctx.fillStyle=fill;ctx.fillRect(margin,y,right-margin,height)}
   ctx.strokeStyle='#bababa';ctx.lineWidth=.65;ctx.strokeRect(margin,y,right-margin,height);
   for(const x of edges.slice(1,-1)){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+height);ctx.stroke()}
  }
  function heading(){
   ensure(25);grid(25);
   for(const [i,label] of ['S/N','Image','Item / Description','Qty','Rate','Amount'].entries())text(label,(edges[i]+edges[i+1])/2,y+16,{size:10,bold:true,color:muted,align:'center',maxWidth:edges[i+1]-edges[i]-4});
   y+=25;
  }
  start();heading();
  for(const [index,item] of items.entries()){
   const lines=[...wrap(item.name||item.variantId||'Item',edges[3]-edges[2]-12,10,true).map(t=>({t,bold:true})),
    ...[item.category?'Category: '+item.category:'',item.sku?'SKU: '+item.sku:''].filter(Boolean).flatMap(v=>wrap(v,edges[3]-edges[2]-12,9).map(t=>({t,bold:false})))];
   let offset=0;
   while(offset<lines.length){
    if(y+60>H-73){finish();start();heading()}
    const capacity=Math.max(1,Math.floor((H-73-y-16)/13)),part=lines.slice(offset,offset+capacity),height=Math.max(60,part.length*13+16);
    grid(height);
    text(String(index+1),margin+15,y+24,{align:'center'});
    const photo=images.get(item.productId);
    if(offset===0&&!fitImage(photo,edges[1]+5,y+5,53,50))text('No image',edges[1]+31.5,y+30,{size:8,color:muted,align:'center'});
    if(offset>0)text('Continued',edges[1]+31.5,y+30,{size:8,color:muted,align:'center'});
    part.forEach((r,i)=>text(r.t,edges[2]+6,y+15+i*13,{size:r.bold?10:9,bold:r.bold,color:r.bold?ink:muted}));
    if(offset===0){
     text(item.quantity,edges[4]-7,y+24,{align:'right',maxWidth:edges[4]-edges[3]-12});
     text(money(item.unitPriceMinor),edges[5]-7,y+24,{align:'right',maxWidth:edges[5]-edges[4]-12});
     text(money(item.unitPriceMinor*item.quantity),right-7,y+24,{align:'right',maxWidth:right-edges[5]-12});
    }
    y+=height;offset+=part.length;
   }
  }
  y+=10;
  const rows=[['Items total',items.reduce((sum,item)=>sum+item.unitPriceMinor*item.quantity,0)]];
  if(order.packing!=null||order.courier!=null)rows.push(['Packing charge',order.packing||0],['Courier charge',order.courier||0]);
  else rows.push(['Delivery and packing',order.fee||0]);
  if(order.rewardDiscount)rows.push(['KPM Rewards discount',-order.rewardDiscount]);
  ensure(rows.length*19+39);
  for(const [label,value] of rows){
   text(label,right-135,y+13,{align:'right'});text(money(value),right,y+13,{align:'right'});y+=19;
  }
  ctx.fillStyle='#edf5ee';ctx.fillRect(right-265,y,265,28);
  text(invoice?'Grand total':'Verified payment',right-136,y+18,{size:12,bold:true,color:green,align:'right'});
  text(money(order.totalMinor),right-7,y+18,{size:12,bold:true,color:green,align:'right'});y+=38;
  const status=order.status==='refunded'?'Refunded':order.payment==='verified'?'Verified / Paid':order.payment==='pending'?'Under verification':order.paymentMethod==='cod'?'Cash on delivery':order.payment||'Awaiting confirmation';
  paragraph('Payment method: '+labels.method,{bold:true});paragraph('Payment status: '+status,{bold:true});
  if(order.reference)paragraph('Payment reference: '+order.reference);
  paragraph('Order status: '+order.status);
  if(!invoice)paragraph('This receipt confirms recorded payment only. Contact KPM for tax documentation.',{size:9,color:muted});
  finish(true);return {blob:pdf(pages),pages:pages.map(p=>new Blob([p.data],{type:'image/jpeg'}))};
 }
 async function create(order,labels,kind='receipt'){return (await render(order,labels,kind)).blob}
 window.KPMPaymentReceipt={create,preview:render};
})();
