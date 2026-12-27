/* Local-only PDF generation. Canvas preserves Unicode and INR symbols without
   sending receipt information to third parties or requiring external fonts. */
(()=>{
 'use strict';
 const W=595,H=842,margin=42,right=W-margin;
 const green='#146237',ink='#19362a',muted='#52655b';
 const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',currencyDisplay:'code'}).format((value||0)/100);
 const font='system-ui, sans-serif';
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
 function create(order,labels){
  if(order.payment!=='verified')throw Error('Payment has not been verified.');
  const pages=[];let canvas,ctx,y;
  function text(value,x,baseline,{size=11,bold=false,color=ink,align='left'}={}){
   ctx.font=(bold?'600 ':'400 ')+size+'px '+font;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(value??''),x,baseline);
  }
  function rule(at){ctx.strokeStyle='#d6e1da';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(margin,at);ctx.lineTo(right,at);ctx.stroke()}
  function wrap(value,width,size=11,bold=false){
   ctx.font=(bold?'600 ':'400 ')+size+'px '+font;
   const lines=[];let line='';
   // Break exceptionally long identifiers too, without splitting surrogate pairs.
   for(const word of String(value??'').split(/\s+/)){
    if(line&&ctx.measureText(line+' '+word).width<=width){line+=' '+word;continue}
    if(line){lines.push(line);line=''}
    for(const char of word){
     if(line&&ctx.measureText(line+char).width>width){lines.push(line);line=''}
     line+=char;
    }
   }
   if(line)lines.push(line);
   return lines.length?lines:[''];
  }
  function finish(){
   rule(H-48);text('KPM Private Limited',margin,H-31,{size:9,color:muted});text('Page '+(pages.length+1),right,H-31,{size:9,color:muted,align:'right'});
   const raw=atob(canvas.toDataURL('image/jpeg',.95).split(',')[1]);
   pages.push({width:canvas.width,height:canvas.height,data:Uint8Array.from(raw,c=>c.charCodeAt(0))});
  }
  function start(){
   canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=H*2;
   ctx=canvas.getContext('2d');if(!ctx)throw Error('PDF generation is unavailable in this browser.');
   ctx.scale(2,2);ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);
   text('KPM PRIVATE LIMITED',margin,56,{size:20,bold:true,color:green});
   text('PAYMENT RECEIPT',margin,80,{size:12,bold:true,color:green});
   rule(94);y=115;
  }
  function ensure(height){if(y+height>H-65){finish();start()}}
  function paragraph(value,opts={}){
   for(const row of wrap(value,right-margin,opts.size||11,opts.bold)){
    ensure(18);text(row,margin,y,opts);y+=18;
   }
  }
  function heading(){
   ensure(29);ctx.fillStyle='#edf5ee';ctx.fillRect(margin,y-13,right-margin,23);
   text('Item',margin+7,y,{bold:true});text('Qty',342,y,{bold:true,align:'right'});text('Price',442,y,{bold:true,align:'right'});text('Amount',right-7,y,{bold:true,align:'right'});y+=27;
  }
  start();
  paragraph('Order '+order.id,{bold:true});paragraph('Ordered '+labels.date+' IST',{color:muted});
  if(order.delivery?.name)paragraph('Customer: '+order.delivery.name);
  y+=12;heading();
  for(const item of order.items||[]){
   const rows=wrap(item.name||item.variantId||'',244);
   if(y+rows.length*16+8>H-65){finish();start();heading()}
   rows.forEach((row,i)=>{
    if(y+18>H-65){finish();start();heading()}
    text(row,margin+7,y);
    if(i===0){text(item.quantity,342,y,{align:'right'});text(money(item.unitPriceMinor),442,y,{align:'right'});text(money(item.unitPriceMinor*item.quantity),right-7,y,{align:'right'})}
    y+=16;
   });
   rule(y-5);y+=8;
  }
  y+=8;paragraph(String(labels.fees).replaceAll('₹','INR '));
  if(order.rewardDiscount)paragraph('KPM Rewards discount −'+money(order.rewardDiscount));
  ensure(48);ctx.fillStyle='#edf5ee';ctx.fillRect(margin,y-13,right-margin,31);
  text('Verified payment',margin+8,y+7,{size:13,bold:true,color:green});
  text(money(order.totalMinor),right-8,y+7,{size:15,bold:true,color:green,align:'right'});y+=39;
  paragraph(labels.method+(order.reference?' reference · '+order.reference:''));
  paragraph('Order status at download · '+order.status);
  y+=10;paragraph('For a tax invoice, contact KPM. This receipt confirms the recorded payment only.',{size:10,color:muted});
  finish();return pdf(pages);
 }
 window.KPMPaymentReceipt={create};
})();
