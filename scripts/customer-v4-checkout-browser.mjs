/* Entirely synthetic V4 checkout/confirmation/documents browser acceptance.
   Intercept every network request. No live order, payment, address or account write. */
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,extname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),review=process.env.KPM_CUSTOMER_V4_REVIEW_DIR;
if(review)await mkdir(review,{recursive:true});
const base='https://kpmprivatelimited.github.io/KPM-design',api='https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev';
const types={'.html':'text/html; charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const user={id:'synthetic-owner',role:'customer',username:'test-buyer',name:'Synthetic Buyer',status:'active'},token='c'.repeat(64);
const id='11111111-1111-4111-8111-111111111111',pendingId='22222222-2222-4222-8222-222222222222',unknownId='33333333-3333-4333-8333-333333333333';
const address={name:'Synthetic buyer',mobile:'9000000000',pin:'635207',address:'Synthetic lane',state:'Tamil Nadu',district:'Krishnagiri',village:'Uthangarai',city:'',type:'Home'};
const order=(id,orderNumber,status,payment,invoiceNumber)=>({id,orderNumber,status,payment,invoiceNumber,invoiceDate:invoiceNumber?'2026-12-29':undefined,paymentMethod:'upi',createdAt:'2026-12-29 12:00:00',totalMinor:2290,currency:'INR',items:[{name:'Synthetic product',quantity:1,unitPriceMinor:3000}],delivery:address});
const orders=[order(id,'SYNTH-01','delivered','verified','KPM/26-27/000001'),order(pendingId,'SYNTH-02','accepted','pending'),order('three','SYNTH-03','returned','pending','KPM/26-27/000002'),order('four','SYNTH-04','shipped','verified'),order('five','SYNTH-05','accepted','pending','INVALID-DRAFT')];
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 const page=await browser.newPage({viewport:{width:1365,height:900}}),errors=[],requests=[],writes=[],photos=[];
 let fail=false,method='upi',placed=false,logged=true;
 page.on('pageerror',e=>errors.push(e.message));
 const headers={'access-control-allow-origin':new URL(base).origin,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type'};
 await page.route('**/*',async route=>{
  let r=route.request(),u=new URL(r.url()),path=u.pathname,m=r.method();
  if(r.url().startsWith(base+'/')){try{const raw=decodeURIComponent(path.slice(new URL(base).pathname.length)),p=resolve(root,'.'+raw+(raw.endsWith('/')?'index.html':''));if(!p.startsWith(root+'/'))throw Error();return route.fulfill({contentType:types[extname(p)]||'application/octet-stream',body:await readFile(p)})}catch{return route.fulfill({status:404,body:'not found'})}}
  if(!r.url().startsWith(api+'/'))return route.abort();
  const reply=(json,status=200)=>route.fulfill({status,headers,json});
  if(m==='OPTIONS')return route.fulfill({status:204,headers});
  requests.push([m,path,u.search]);
  if(path.endsWith('/account/login/request')){logged=true;return reply({token,expiresInSeconds:3600,user})}
  if(path.endsWith('/account/me'))return reply({user});
  if(path.endsWith('/account/logout')){logged=false;return reply({ok:true})}
  if(!logged||r.headers().authorization!=='Bearer '+token)return reply({error:'FORBIDDEN'},403);
  if(path.endsWith('/portal/addresses'))return reply({data:[{id:'synthetic-address',details:JSON.stringify(address)}]});
  if(path.endsWith('/portal/quote'))return reply({data:{fee:1290,packing:290,courier:1000,manualUPI:true,methods:{upi:true,cod:true,netbanking:false}}});
  if(path.endsWith('/portal/rewards'))return reply({data:[{available_points:20,points_balance:20}]});
  if(path.startsWith('/api/commerce/photos/')){photos.push(path);return route.fulfill({status:200,headers,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="14" fill="#876743"/></svg>'})}
  if(path.endsWith('/commerce/orders')&&m==='GET'){
   assert.equal(u.searchParams.get('customer'),null,'no other customer parameter');
   const offset=Number(u.searchParams.get('offset')||0),limit=Number(u.searchParams.get('limit')||25);
   return reply({data:orders.slice(offset,offset+limit)});
  }
  if(path.endsWith('/commerce/orders')&&m==='POST'){const v=r.postDataJSON();writes.push(v);assert.equal(v.checkoutVersion,2);assert.equal(v.items[0].expectedPrice,3000);assert.equal(v.delivery.pin,address.pin);assert.equal(v.paymentMethod,method);assert.ok(v.requestKey);if(method==='cod')return reply({id,orderNumber:'SYNTH-01',status:'requested',totalMinor:2290},201);return reply({id:pendingId,orderNumber:'SYNTH-02',state:'upi',total:2290,upi:'synthetic@bank',merchant:'Synthetic test-only merchant',seconds:120})}
  if(path.endsWith('/portal/upi-proof')){const v=r.postDataJSON();assert.equal(v.id,pendingId);assert.equal(v.reference,'SYNTHETIC1234');writes.push(v);if(fail)return reply({error:'TEMPORARY'},503);placed=true;return reply({data:{id:pendingId,state:'placed',orderNumber:'SYNTH-02'}})}
  if(path.endsWith('/portal/payment-status')){const v=r.postDataJSON();if(v.id===unknownId)return reply({error:'FORBIDDEN'},403);if(v.id!==pendingId)return reply({error:'FORBIDDEN'},403);return reply({data:{id:pendingId,state:placed?'placed':'failed',orderNumber:'SYNTH-02'}})}
  return reply({data:[]});
 });
 const setBag=()=>page.evaluate(()=>{sessionStorage.setItem('kpm-bag',JSON.stringify([{id:'variant-test',title:'Synthetic product',price:30,qty:1}]));});
 async function login(){const gate=page.locator('#kpm-login-gate');if(await gate.count()){await page.locator('#kpm-username').fill('test-buyer');await page.locator('#kpm-password').fill('Synthetic-test-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();await gate.waitFor({state:'detached'})}}
 async function capture(name){await page.evaluate(()=>window.scrollTo(0,0));for(const width of [1365,390,320]){await page.setViewportSize({width,height:width===390?844:900});await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(1600);assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1),name+' overflow '+width);if(review)await page.screenshot({path:join(review,name+'-'+width+'.png'),animations:'disabled'});}await page.setViewportSize({width:1365,height:900})}
 await page.goto(base+'/customer/checkout/');await login();
 await setBag();await page.reload();await page.locator('#saved-address-cards button').first().waitFor();await page.locator('#saved-address-cards button').first().click();
 await page.locator('#fee-info').getByText(/Packing/).waitFor();await page.locator('#redeem-rewards').check();await page.locator('#method [value=upi]').check();
 assert.equal(await page.locator('#method [value=netbanking]').isDisabled(),true);
 assert.equal(await page.locator('[data-kvc-stage][aria-current=page]').innerText(),'Checkout');
 assert.equal(await page.locator('[data-kvc-stage]:disabled').count(),3,'payment/result stages cannot dispatch an order');
 assert.match(await page.locator('#kvc-account-name').innerText(),/Synthetic Buyer/);
 assert.equal(await page.locator('#address-editor').isVisible(),false);await page.locator('#edit-address').click();assert.equal(await page.locator('#address-editor').isVisible(),true);await page.locator('#saved-address-cards button').first().click();await page.locator('#fee-info').getByText(/Packing/).waitFor();await page.locator('#method [value=upi]').check();
 await page.setViewportSize({width:390,height:844});await page.locator('#kvc-menu').click();await page.locator('#kv4-shopping-navigation.kv4-menu-open').waitFor();assert.equal(await page.locator('#kvc-menu').getAttribute('aria-expanded'),'true');await page.keyboard.press('Escape');assert.equal(await page.locator('#kvc-menu').getAttribute('aria-expanded'),'false');assert.equal(await page.locator('.kv4-shopping-dock a').count(),5);assert.equal(await page.getByRole('button',{name:'Logout',exact:true}).isVisible(),true,'native signout remains visible on mobile checkout');
 await page.setViewportSize({width:1365,height:900});await capture('checkout');
 assert.equal(writes.length,0,'rendering checkout did not create order');
 await page.locator('#place-order').click();await page.locator('#upi-form canvas').waitFor();
 assert.equal(new URL(await page.locator('#open-app').getAttribute('href')).searchParams.get('am'),'22.90');assert.ok(new URL(await page.locator('#open-app').getAttribute('href')).searchParams.get('pa')==='synthetic@bank');
 assert.equal(await page.locator('[data-kvc-stage][aria-current=page]').innerText(),'Payment');await capture('payment');
 await page.locator('#upi-form [name=reference]').fill('SYNTHETIC1234');
 fail=true;await page.locator('#upi-form button').click();await page.locator('#upi-form [role=alert]').getByText(/Retry with the same ID/).waitFor();
 assert.equal(await page.evaluate(()=>!!sessionStorage.getItem('kpm-bag')),true);
 fail=false;await page.locator('#upi-form button').click();await page.locator('#confirmation:not([hidden])').waitFor();
 assert.match(await page.locator('#confirmation').innerText(),/Submitted for manual verification/);assert.doesNotMatch(await page.locator('#confirmation').innerText(),/Payment verified|Paid successfully/);
 assert.equal(await page.evaluate(()=>sessionStorage.getItem('kpm-bag')),null);assert.equal(writes.filter(v=>v.checkoutVersion===2).length,1);
 assert.equal(await page.locator('[data-kvc-stage][aria-current=page]').innerText(),'Order result');await capture('confirmation');
 await page.locator('#confirmation-view').click();await page.waitForURL('**/customer/#orders');await page.locator('#tab-orders details[open]').getByText('Under review',{exact:false}).first().waitFor();
 await page.locator('button[data-tab=documents]').click();
 const docs=page.locator('#tab-documents');await docs.locator('.kvc-doc-row').first().waitFor();
 assert.equal(await docs.locator('.kvc-doc-row').count(),3);assert.equal(await docs.getByRole('button',{name:'Invoice',exact:true}).count(),2);assert.equal(await docs.getByRole('button',{name:'Payment receipt',exact:true}).count(),2);
 assert.ok(!((await docs.innerText()).includes('INVALID-DRAFT')));assert.ok(requests.some(([m,p,q])=>m==='GET'&&p.endsWith('/commerce/orders')&&q==='?limit=25&offset=0'));
 await docs.getByRole('searchbox').fill('KPM/26-27/000002');assert.equal(await docs.locator('.kvc-doc-row').count(),1);await docs.getByRole('searchbox').fill('');
 await capture('documents');
 await docs.getByRole('button',{name:'Invoice',exact:true}).first().click();
 const preview=page.locator('dialog.kpm-billing-preview');await preview.waitFor({timeout:12000});assert.equal(await preview.getByRole('button',{name:'Download PDF'}).count(),1);assert.ok(await preview.locator('img').count()>0);const [pdf]=await Promise.all([page.waitForEvent('download'),preview.getByRole('button',{name:'Download PDF'}).click()]);assert.match(pdf.suggestedFilename(),/^KPM-invoice-.*\.pdf$/);assert.equal((await readFile(await pdf.path())).subarray(0,4).toString(),'%PDF');
 await preview.getByRole('button',{name:'Back to orders'}).click();await preview.waitFor({state:'detached'});
 await docs.getByRole('button',{name:'Payment receipt',exact:true}).first().click();await preview.waitFor({timeout:12000});assert.match(await preview.innerText(),/Payment receipt preview/);const [receipt]=await Promise.all([page.waitForEvent('download'),preview.getByRole('button',{name:'Download PDF'}).click()]);assert.match(receipt.suggestedFilename(),/^KPM-receipt-.*\.pdf$/);assert.equal((await readFile(await receipt.path())).subarray(0,4).toString(),'%PDF');await preview.getByRole('button',{name:'Back to orders'}).click();await preview.waitFor({state:'detached'});
 // Existing receipt rendering remains the canonical renderer; the action is
 // wired from only payment-verified returned orders. Do not generate real PDF.
 await page.getByRole('button',{name:'Logout',exact:true}).click();await page.locator('#kpm-login-gate').waitFor();
 assert.equal(await docs.locator('.kvc-doc-row').count(),0,'logout must clear document rows');
 // A failed existing pending request is reported without creating a new order.
 await page.goto(base+'/customer/checkout/');await login();await setBag();placed=false;
 await page.evaluate(({uid,id})=>sessionStorage.setItem('kpm-pending-'+uid,JSON.stringify({id,orderNumber:'SYNTH-02',method:'upi',bag:sessionStorage.getItem('kpm-bag')})),{uid:user.id,id:pendingId});
 const before=writes.length;await page.reload();await page.locator('#confirmation:not([hidden])').waitFor();assert.match(await page.locator('#confirmation').innerText(),/Payment failed or timed out/);assert.equal(writes.length,before);assert.ok(await page.evaluate(()=>sessionStorage.getItem('kpm-bag')));
 await page.locator('#confirmation-retry').click();await page.locator('#saved-address-cards button').first().waitFor();await page.locator('#saved-address-cards button').first().click();await page.locator('#fee-info').getByText(/Packing/).waitFor();await page.locator('#redeem-rewards').check();method='cod';await page.locator('#method [value=cod]').check();await page.locator('#place-order').click();await page.locator('#confirmation:not([hidden])').waitFor();assert.match(await page.locator('#confirmation').innerText(),/Due on delivery/);assert.equal(await page.evaluate(()=>sessionStorage.getItem('kpm-bag')),null);assert.equal(writes.length,before+1);
 const written=writes.length;await page.goto(base+'/customer/checkout/?payment='+unknownId);await page.getByText('Payment not confirmed',{exact:false}).waitFor();assert.equal(writes.length,written,'unrecognized direct payment status cannot place an order');assert.equal(await page.locator('#upi-form').count(),0);assert.equal(await page.locator('#confirmation').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('PASS V4 checkout/payment/result/documents desktop+mobile; server quote and saved address, manual UPI retry/idempotency, real result and native order selection, verified receipt and delivered/returned invoice eligibility, scoped 25-order page, logout clear. Login/new shell actual stage guards, native PDF downloads, direct unauthorized payment-status denial. No network escaped synthetic fixture.');
}finally{await browser.close()}
