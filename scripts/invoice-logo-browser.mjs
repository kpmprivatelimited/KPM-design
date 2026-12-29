// Isolated browser test. All identities, orders and images are synthetic.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve,extname,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const cutoff='2026-12-30';
const review=process.env.KPM_INVOICE_REVIEW_DIR;
if(review)await mkdir(review,{recursive:true});
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://127.0.0.1');
  if(u.pathname==='/__invoice_test'){
   const html='<!doctype html><html><body>'+(u.searchParams.has('nohelper')?'':'<script src="/assets/kpm-invoice-logo-policy.js"></script>')+'<script src="/assets/payment-receipt.js"></script></body></html>';
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);
  }
  const raw=decodeURIComponent(u.pathname);
  const p=resolve(root,'.'+raw+(raw.endsWith('/')?'index.html':''));
  if(!p.startsWith(root+'/'))throw Error();
  const data=await readFile(p);
  res.writeHead(200,{'Content-Type':types[extname(p)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const mockPhoto='<svg xmlns="http://www.w3.org/2000/svg" width="96" height="76" viewBox="0 0 96 76"><rect width="96" height="76" fill="white"/><ellipse cx="48" cy="40" rx="30" ry="25" fill="#a56824"/><circle cx="40" cy="33" r="5" fill="#593819"/></svg>';
const localPolicy=await readFile(join(root,'assets/kpm-invoice-logo-policy.js'),'utf8');
assert.ok(localPolicy.includes('const CUTOVER_IST_DATE='+JSON.stringify(cutoff)+';'),'candidate cutoff must equal the declared release proof date');
const disabledPolicy=localPolicy.replace('const CUTOVER_IST_DATE='+JSON.stringify(cutoff)+';','const CUTOVER_IST_DATE=null;');
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 async function makePage({active=false,studio=false,fail=false,custom=false,draft,nohelper=false}={}){
  const context=await browser.newContext({viewport:{width:1365,height:900},acceptDownloads:true});
  const page=await context.newPage();
  // Block all external requests except the synthetic product photo interception.
  await page.route('**/*',async route=>{
   const url=route.request().url();
   if(url.startsWith(base+'/')){
    if(nohelper&&url.includes('/assets/kpm-invoice-logo-policy.js'))return route.abort();
    if(!active&&url.includes('/assets/kpm-invoice-logo-policy.js'))return route.fulfill({contentType:types['.js'],body:disabledPolicy});
    if(fail&&url.includes('/assets/kpm-brand-static.svg'))return route.abort();
    if(studio&&url.includes('/assets/kpm-login.js'))return route.fulfill({contentType:types['.js'],body:"const user={id:'synthetic-admin',role:'admin',access:{invoices:'full'}};window.KPMAuth={getUser:()=>user,request:async()=>new Response(JSON.stringify({data:{fields:{seller:'KPM Private Limited'},version:0}}),{headers:{'Content-Type':'application/json'}})};window.dispatchEvent(new Event('kpm-signed-in'));"});
    return route.continue();
   }
   if(url.startsWith('https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/commerce/photos/')){
    return route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:'image/svg+xml',body:mockPhoto});
   }
   return route.abort();
  });
  if(studio)await page.addInitScript(({draft,custom})=>{
   if(draft)sessionStorage.setItem('kpm-invoice-draft-v1',JSON.stringify({owner:'synthetic-admin',at:Date.now(),draft}));
   if(custom)localStorage.setItem('kpm-admin-portal-logo-v1',custom==='legacy'?new URL('/assets/kpm-invoice-logo.webp',location.href).href:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lhslGQAAAABJRU5ErkJggg==');
  },{draft,custom});
  if(!studio)await page.addInitScript(()=>{
   const drawImage=CanvasRenderingContext2D.prototype.drawImage,fillText=CanvasRenderingContext2D.prototype.fillText;
   window.__draws=[];window.__texts=[];
   CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
    window.__draws.push({src:img.src||'',width:img.naturalWidth,height:img.naturalHeight,args});return drawImage.call(this,img,...args);
   };
   CanvasRenderingContext2D.prototype.fillText=function(value,...args){
    window.__texts.push({value:String(value),args});return fillText.call(this,value,...args);
   };
  });
  await page.goto(base+(studio?'/admin/invoices/':'/__invoice_test'+(nohelper?'?nohelper':'')));
  return page;
 }
 const order=(invoiceDate,count=1)=>({id:'test-order',orderNumber:'TEST-261230-01',invoiceNumber:'SYNTHETIC/26-27/000001',invoiceDate,status:'delivered',payment:'verified',paymentMethod:'upi',reference:'SYNTHETIC-ONLY',delivery:{name:'Example Buyer',address:'Sample address',city:'Example city',pin:'123456'},items:Array.from({length:count},(_,i)=>({productId:'synthetic-product',name:'Sample coconut '+(i+1),category:'Test category',sku:'SYNTHETIC-'+(i+1),quantity:1,unitPriceMinor:5000})),packing:3000,courier:3000,rewardDiscount:2000,totalMinor:count*5000+4000});
 async function render(page,o,kind='invoice'){
  return page.evaluate(async({o,kind})=>{
   window.__draws=[];window.__texts=[];
   const result=await KPMPaymentReceipt.preview(o,{date:'2026-12-29 08:00',method:'Test UPI'},kind);
   const b64=async b=>{
    const a=new Uint8Array(await b.arrayBuffer());
    let s='';for(let offset=0;offset<a.length;offset+=16384)s+=String.fromCharCode(...a.subarray(offset,offset+16384));
    return btoa(s);
   };
   return {pdf:await b64(result.blob),pages:await Promise.all(result.pages.map(b64)),draws:window.__draws,texts:window.__texts};
  },{o,kind});
 }
 function logoDraws(r,wide){
  const images=r.draws.filter(d=>d.src.includes(wide?'kpm-brand-static.svg':'kpm-invoice-logo.webp'));
  assert.equal(images.length,r.pages.length);
  for(const d of images){
   assert.ok(d.args[1]>=20&&d.args[1]+d.args[3]<=84.01,'must fit the unchanged vertical logo box');
   if(wide){assert.equal(d.width,1050);assert.equal(d.height,370);assert.equal(d.args[2],180);assert.ok(Math.abs(d.args[2]/d.args[3]-1050/370)<1e-8);}
   else assert.ok(d.args[2]<=64.01&&d.args[3]<=64.01);
  }
  assert.ok(r.draws.some(d=>d.src.includes('/commerce/photos/synthetic-product/0')));
  const seller=r.texts.filter(t=>t.value==='KPM Private Limited');
  assert.equal(seller.length,r.pages.length);
  for(const t of seller)assert.equal(t.args[1],113,'seller baseline unchanged');
  const pdf=Buffer.from(r.pdf,'base64');
  assert.equal(pdf.subarray(0,8).toString(),'%PDF-1.4');
  assert.equal(pdf.subarray(-6).toString(),'%%EOF\n');
  assert.equal((pdf.toString('latin1').match(/\/MediaBox \[0 0 595 842\]/g)||[]).length,r.pages.length);
 }
 const disabled=await makePage(),active=await makePage({active:true});
 assert.equal(await disabled.evaluate(()=>KPMInvoiceLogo.issuedVariant('invoice','2026-12-30')),'legacy','disabled staged release');
 const policy=await active.evaluate(()=>[
  KPMInvoiceLogo.issuedVariant('invoice','2026-12-29'),
  KPMInvoiceLogo.issuedVariant('invoice','2026-12-30'),
  KPMInvoiceLogo.issuedVariant('invoice','2026-12-31'),
  KPMInvoiceLogo.issuedVariant('receipt','2026-12-31'),
  ...[null,'','2099-2-03','2099-02-30','2026-12-31T00:00:00Z',' 2026-12-31','2099-13-03',20990103].map(d=>KPMInvoiceLogo.issuedVariant('invoice',d)),
  KPMInvoiceLogo.issuedVariant('invoice','2026-12-31','invalid')
 ]);
 assert.deepEqual(policy,['legacy','wide','wide','legacy',...Array(9).fill('legacy')]);
 const old=await render(active,order('2026-12-29')),oldBaseline=await render(disabled,order('2026-12-29'));
 logoDraws(old,false);assert.equal(old.pdf,oldBaseline.pdf,'pre-cutoff PDF remains byte-identical');
 const future=await render(active,order(cutoff)),futureBaseline=await render(disabled,order(cutoff));
 logoDraws(future,true);logoDraws(futureBaseline,false);
 assert.deepEqual(future.texts,futureBaseline.texts,'all content and positioning except logo unchanged');
 assert.deepEqual(future.draws.filter(d=>!d.src.includes('kpm-brand-static.svg')),futureBaseline.draws.filter(d=>!d.src.includes('kpm-invoice-logo.webp')),'item photo geometry identical');
 assert.notEqual(future.pdf,futureBaseline.pdf);
 const receipt=await render(active,order(cutoff),'receipt'),receiptBaseline=await render(disabled,order(cutoff),'receipt');
 logoDraws(receipt,false);assert.equal(receipt.pdf,receiptBaseline.pdf,'payment receipt remains byte-identical');
 const missing=await makePage({nohelper:true});assert.equal((await render(missing,order(cutoff))).pdf,futureBaseline.pdf,'missing policy defaults to legacy');
 const failing=await makePage({active:true,fail:true});assert.equal((await render(failing,order(cutoff))).pdf,futureBaseline.pdf,'failed SVG defaults to legacy');
 const many=await render(active,order(cutoff,18)),manyBaseline=await render(disabled,order(cutoff,18));
 assert.ok(many.pages.length>1);logoDraws(many,true);assert.equal(many.pages.length,manyBaseline.pages.length);assert.deepEqual(many.texts,manyBaseline.texts);
 const belowHeaderDiff=await active.evaluate(async({a,b})=>{
  const pixels=async data=>{
   const img=new Image();img.src='data:image/jpeg;base64,'+data;await img.decode();
   const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
   const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(0,192,img.width,img.height-192).data;
  };
  const p=await pixels(a),q=await pixels(b);let diff=0;for(let i=0;i<p.length;i++)if(p[i]!==q[i])diff++;return diff;
 },{a:future.pages[0],b:futureBaseline.pages[0]});
 assert.equal(belowHeaderDiff,0,'every pixel below the logo unchanged');
 if(review)for(const [name,value] of Object.entries({old,future,receipt,many})){
  await writeFile(join(review,name+'.pdf'),Buffer.from(value.pdf,'base64'));
  for(const [i,page] of value.pages.entries())await writeFile(join(review,name+'-page-'+(i+1)+'.jpg'),Buffer.from(page,'base64'));
 }
 async function studioLogo(page,expect){
  const state=await page.locator('#logo').evaluate(e=>({src:e.src,hidden:e.hidden,wide:e.classList.contains('kpm-invoice-wide'),naturalWidth:e.naturalWidth,naturalHeight:e.naturalHeight,box:e.getBoundingClientRect().toJSON()}));
  if(expect==='none'){assert.equal(state.hidden,true);return;}
  assert.equal(state.hidden,false);
  if(expect==='wide'){assert.match(state.src,/kpm-brand-static\.svg/);assert.equal(state.wide,true);assert.equal(state.naturalWidth,1050);assert.equal(state.naturalHeight,370);assert.ok(state.box.width<=180&&state.box.height<=64);const overlaps=await page.evaluate(()=>document.querySelector('#logo').getBoundingClientRect().right>document.querySelector('.invoice-head>div:nth-child(2)').getBoundingClientRect().left);assert.equal(overlaps,false);}
  else if(expect==='legacy'){assert.match(state.src,/kpm-invoice-logo\.webp/);assert.equal(state.wide,false);}
  else {assert.match(state.src,/^data:image\/png/);assert.equal(state.wide,false);}
 }
 const fresh=await makePage({studio:true,active:true});
 await fresh.locator('#logo').evaluate(img=>img.decode());await studioLogo(fresh,'wide');
 await fresh.locator('#item').fill('Synthetic product');await fresh.locator('#price').fill('100');await fresh.locator('#refresh').click();
 if(review){await fresh.locator('#invoice').screenshot({path:join(review,'studio-fresh.png')});await fresh.pdf({path:join(review,'studio-fresh-print.pdf'),format:'A4',printBackground:true});}
 const [download]=await Promise.all([fresh.waitForEvent('download'),fresh.locator('#download').click()]);
 const chunks=[];for await(const c of await download.createReadStream())chunks.push(c);
 const downloaded=Buffer.concat(chunks).toString();assert.match(downloaded,/class="brandmark kpm-invoice-wide"/);assert.match(downloaded,/kpm-brand-static\.svg/);assert.match(downloaded,/max-height:64px;object-fit:contain;display:block;background:#fff/);
 await fresh.locator('#kind').selectOption('partner');await studioLogo(fresh,'none');
 await fresh.locator('#kind').selectOption('kpm');await fresh.locator('#logo').evaluate(img=>img.decode());await studioLogo(fresh,'wide');
 const draft={source:'Marketplace order',reference:'SYNTHETIC',invoiceNumber:'SYNTHETIC/26-27/000001',invoiceDate:'2026-12-29',date:'2026-12-31',items:[]};
 const pastStudio=await makePage({studio:true,active:true,draft});
 await pastStudio.waitForFunction(()=>document.querySelector('#invno').value==='SYNTHETIC/26-27/000001');await studioLogo(pastStudio,'legacy');
 await pastStudio.locator('#date').fill(cutoff);await pastStudio.locator('#refresh').click();await studioLogo(pastStudio,'legacy');
 const futureStudio=await makePage({studio:true,active:true,draft:{...draft,invoiceDate:cutoff,date:'2026-12-29'}});
 await futureStudio.waitForFunction(()=>document.querySelector('#invno').value==='SYNTHETIC/26-27/000001');await futureStudio.locator('#logo').evaluate(img=>img.decode());await studioLogo(futureStudio,'wide');
 const unknownStudio=await makePage({studio:true,active:true,draft:{...draft,invoiceDate:undefined}});await unknownStudio.waitForFunction(()=>document.querySelector('#invno').value==='SYNTHETIC/26-27/000001');await studioLogo(unknownStudio,'legacy');
 const crmStudio=await makePage({studio:true,active:true,draft:{...draft,source:'CRM invoice record',invoiceDate:cutoff}});await crmStudio.waitForFunction(()=>document.querySelector('#invno').value==='SYNTHETIC');await studioLogo(crmStudio,'legacy');
 const customStudio=await makePage({studio:true,active:true,custom:true});await customStudio.locator('#logo').evaluate(img=>img.decode());await studioLogo(customStudio,'wide');await customStudio.locator('#kind').selectOption('partner');await studioLogo(customStudio,'custom');
 const staleStudio=await makePage({studio:true,active:true,custom:'legacy'});await staleStudio.locator('#logo').evaluate(img=>img.decode());await studioLogo(staleStudio,'wide');
 await staleStudio.reload();await staleStudio.locator('#logo').evaluate(img=>img.decode());await studioLogo(staleStudio,'wide');
 const formats=await staleStudio.locator('#design option').evaluateAll(options=>options.map(o=>o.value));assert.equal(formats.length,11);
 for(const format of formats){await staleStudio.locator('#design').selectOption(format);await studioLogo(staleStudio,'wide');}
 await staleStudio.locator('#design').selectOption('reference');
 if(review)await staleStudio.locator('#invoice').screenshot({path:join(review,'studio-stale-key-corrected.png')});
 await staleStudio.setViewportSize({width:390,height:844});await studioLogo(staleStudio,'wide');
 if(review)await staleStudio.locator('#invoice').screenshot({path:join(review,'studio-stale-key-mobile.png')});
 assert.match(await staleStudio.evaluate(()=>localStorage.getItem('kpm-admin-portal-logo-v1')),/kpm-invoice-logo\.webp/,'legacy shared local value preserved');
 await staleStudio.locator('#kind').selectOption('partner');await studioLogo(staleStudio,'legacy');
 const futureCustom=await makePage({studio:true,active:true,custom:'legacy',draft:{...draft,invoiceDate:cutoff}});await futureCustom.waitForFunction(()=>document.querySelector('#invno').value==='SYNTHETIC/26-27/000001');await futureCustom.locator('#logo').evaluate(img=>img.decode());await studioLogo(futureCustom,'wide');
 const historicalCustom=await makePage({studio:true,active:true,custom:true,draft});await historicalCustom.waitForFunction(()=>document.querySelector('#invno').value==='SYNTHETIC/26-27/000001');await studioLogo(historicalCustom,'custom');
 const nohelperStudio=await makePage({studio:true,active:true,nohelper:true,custom:'legacy'});await nohelperStudio.locator('#logo').evaluate(img=>img.decode());await studioLogo(nohelperStudio,'wide');
 const failedStudio=await makePage({studio:true,active:true,fail:true});await failedStudio.waitForFunction(()=>document.querySelector('#logo').src.includes('kpm-invoice-logo.webp'));await studioLogo(failedStudio,'legacy');
 console.log('PASS: cutoff policy, historical and receipt PDF byte preservation, new 180×64 static lockup, all content unchanged, zero pixels changed below header, fallback, exact A4, multipage, Studio imported date, custom and Partner logo behavior, downloadable HTML.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
