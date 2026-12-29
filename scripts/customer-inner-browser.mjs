/* Synthetic Customer-only acceptance: no account, commerce or support request
   reaches production. Check existing actions against the v3-adapted surfaces. */
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,extname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),review=process.env.KPM_CUSTOMER_INNER_REVIEW_DIR;
if(review)await mkdir(review,{recursive:true});
const types={'.html':'text/html; charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const base='https://kpmprivatelimited.github.io/KPM-design';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 const page=await browser.newPage({viewport:{width:1365,height:900}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const user={id:'test-only-customer',role:'customer',username:'test-only-user',name:'Synthetic Buyer',status:'active'};
 let profile={...user,email:'synthetic@example.test',phone:'9000000000',emailVerified:true},available=20;
 const token='c'.repeat(64);
 let saved=[{id:'addr1',details:JSON.stringify({name:'Synthetic Home',mobile:'9000000000',pin:'635207',address:'Synthetic address only',state:'Tamil Nadu',district:'Krishnagiri',village:'Uthangarai',city:'',type:'Home'})},{id:'addr2',details:JSON.stringify({name:'Synthetic Work',mobile:'9000000000',pin:'635207',address:'Synthetic office only',state:'Tamil Nadu',district:'Krishnagiri',village:'Uthangarai',city:'',type:'Work'})}];
 let changes=0;
 const orders=[
  {id:'one',orderNumber:'SYNTHETIC-01',status:'shipped',createdAt:'2026-12-09 12:00:00',statusHistory:[{status:'accepted',at:'2026-12-09 13:00:00'},{status:'packed',at:'2026-12-10 13:00:00'},{status:'shipped',at:'2026-12-11 13:00:00'}],items:[{name:'Synthetic product',itemId:'one-p',productId:'one-p',quantity:2,unitPriceMinor:1000}],totalMinor:2000,payment:'verified',paymentMethod:'upi',reference:'SYNTHETIC-UTR',tracking:'TRACK-TEST',delivery:{city:'Synthetic city'}},
  {id:'two',orderNumber:'SYNTHETIC-02',status:'delivered',createdAt:'2026-12-07 12:00:00',statusHistory:[{status:'accepted',at:'2026-12-07 13:00:00'},{status:'shipped',at:'2026-12-08 13:00:00'},{status:'delivered',at:'2026-12-09 13:00:00'}],items:[{name:'Second synthetic product',itemId:'two-p',quantity:1,unitPriceMinor:2000}],totalMinor:2000,payment:'verified',paymentMethod:'cod'}
 ];
 const headers={'access-control-allow-origin':new URL(base).origin,'access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'authorization,content-type'};
 await page.route('**/*',async route=>{
  const req=route.request(),url=req.url();if(url.startsWith(base+'/')){try{const raw=decodeURIComponent(new URL(url).pathname.slice(new URL(base).pathname.length)),p=resolve(root,'.'+raw+(raw.endsWith('/')?'index.html':''));if(!p.startsWith(root+'/'))throw Error();return route.fulfill({contentType:types[extname(p)]||'application/octet-stream',body:await readFile(p)})}catch{return route.fulfill({status:404,body:'not found'})}}
  const isSupport=url.startsWith('https://kpm-support-api.kpmprivatelimited.workers.dev/');if(!isSupport&&!url.startsWith('https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/'))return route.abort();
  const path=new URL(url).pathname,method=req.method(),reply=(body,status=200)=>route.fulfill({status,headers,json:body});
  if(method==='OPTIONS')return route.fulfill({status:204,headers});
  if(isSupport){if(path.endsWith('/conversations'))return reply({conversations:[{id:'customer-own-support-test',subject:'Synthetic own support request',created_at:'2026-12-29 12:00:00',last_message_at:'2026-12-29 12:00:00',status:'open',assigned_to:'fixture-agent'}],agents:[]});if(path.endsWith('/messages'))return reply({messages:[{id:'m1',message_type:'text',sender_id:'fixture-agent',body:'Synthetic own support reply',created_at:'2026-12-29 12:00:00',seq:1}]});return reply({ok:true,calls:[],signals:[],messages:[]});}
  if(path.endsWith('/account/login/request'))return reply({token,expiresInSeconds:3600,user});
  if(path.endsWith('/account/me'))return reply({user});
  if(path.endsWith('/account/logout'))return reply({ok:true});
  if(path.endsWith('/account/tfa/profile'))return reply({enabled:true,app:true,targetId:'test-target'});
  if(path.endsWith('/account/tfa'))return reply({enabled:false,app:false});
  if(path.endsWith('/account/profile')){if(method==='PATCH')profile.name=req.postDataJSON().name;return reply({profile})}
  if(path.endsWith('/commerce/orders'))return reply({data:orders});
  if(path.endsWith('/commerce/portal/rewards'))return reply({data:[{points_balance:available,available_points:available,delivered_orders:8}]});
  if(path.endsWith('/commerce/portal/addresses')){
   if(method==='POST'){const v=req.postDataJSON(),id=v.id||'addr'+(saved.length+1);delete v.id;saved=saved.filter(x=>x.id!==id).concat({id,details:JSON.stringify(v)});changes++}
   if(method==='DELETE'){saved=saved.filter(x=>x.id!==req.postDataJSON().id);changes++}
   return reply({data:saved});
  }
  if(path.startsWith('/api/commerce/photos/'))return route.fulfill({headers,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="14" fill="#876743"/></svg>'});
  return reply({data:[]});
 });
 await page.goto(base+'/customer/');
 await page.locator('#kpm-username').fill('test-only-user');await page.locator('#kpm-password').fill('Test-only-password-123');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.locator('#kpm-login-gate').waitFor({state:'detached'});
 async function tab(key,selector){await page.locator('button[data-tab="'+key+'"]').click();await page.locator(selector).first().waitFor({state:'visible'});}
 async function capture(key){if(review){await page.waitForTimeout(1600);await page.screenshot({path:join(review,key+'.png'),animations:'disabled'});}}
 async function mobile(key){await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1),key+' mobile overflow');await capture(key+'-mobile');await page.setViewportSize({width:1365,height:900});}
 await tab('overview','#tab-overview .kv3-mini-timeline');
 const overview=page.locator('#tab-overview .kv3-mini-timeline');
 assert.deepEqual(await overview.locator('li b').allTextContents(),['Placed','Accepted','Packed','Shipped','Delivered']);
 assert.equal(await overview.locator('[data-stage="packed"]').getAttribute('class'),'reached');
 assert.equal(await overview.locator('[data-stage="shipped"]').getAttribute('aria-current'),'step');
 const progressCases=await page.evaluate(()=>{
  const fixtures=[
   ['requested',{},['reached','pending','pending','pending','pending'],'requested'],
   ['accepted',{},['reached','reached','pending','pending','pending'],'accepted'],
   ['packed',{},['reached','reached','reached','pending','pending'],'packed'],
   ['shipped',{statusHistory:[{status:'packed'}]},['reached','reached','reached','reached','pending'],'shipped'],
   ['shipped',{},['reached','reached','unrecorded','reached','pending'],'shipped'],
   ['delivered',{timeline:'accepted · 2026-12-01 / packed · 2026-12-02'},['reached','reached','reached','reached','reached'],'delivered'],
   ['delivered',{statusHistory:[]},['reached','reached','unrecorded','reached','reached'],'delivered'],
   ['return_requested',{},['reached','reached','unrecorded','reached','reached'],null],
   ['returned',{statusHistory:[{status:'packed'}]},['reached','reached','reached','reached','reached'],null],
   ['refunded',{},['reached','reached','unrecorded','reached','reached'],null],
   ['cancelled',{},['reached','pending','pending','pending','pending'],null],
   ['rejected',{statusHistory:[{status:'accepted'}]},['reached','reached','pending','pending','pending'],null]
  ];
  return fixtures.map(([status,detail,expected,current])=>{const n=KPMOrderProgress.renderMini({status,...detail});return {status,actual:[...n.children].map(x=>x.className),expected,actualCurrent:n.querySelector('[aria-current]')?.dataset.stage||null,current,unrecorded:n.querySelector('.unrecorded small')?.textContent||null}})
 });
 for(const row of progressCases){assert.deepEqual(row.actual,row.expected,row.status);assert.equal(row.actualCurrent,row.current,row.status);if(row.actual.includes('unrecorded'))assert.equal(row.unrecorded,'Not recorded');}
 await capture('overview-v4-five-stage-desktop');await mobile('overview-v4-five-stage');
 await tab('tracking','#tab-tracking .kci-track-card');
 const tracking=page.locator('#tab-tracking'),picker=tracking.getByRole('combobox',{name:'Select an order to track'});
 assert.equal(await picker.locator('option').count(),2);assert.equal(await tracking.locator('.kci-track-card:not(.kci-track-hidden)').count(),1);
 await picker.selectOption('1');await tracking.locator('.kci-track-card:not(.kci-track-hidden)').getByText('Delivered',{exact:true}).first().waitFor();
 assert.equal(await tracking.locator('.kci-track-card:not(.kci-track-hidden) .kpm-progress').count(),1);
 assert.equal(await tracking.locator('.kci-track-card:not(.kci-track-hidden) .kv3-mini-timeline [data-stage=packed]').getAttribute('class'),'unrecorded');
 await tracking.locator('.kci-track-card:not(.kci-track-hidden) .kv3-mini-timeline').getByText('Not recorded').waitFor();
 assert.equal(await tracking.locator('.kci-track-card:not(.kci-track-hidden)').getByRole('button',{name:'View payment receipt'}).count(),1);
 await picker.selectOption('0');await tracking.getByText('Shipment · TRACK-TEST').waitFor();
 assert.equal(await tracking.locator('.kci-track-card:not(.kci-track-hidden) .kci-track-details').count(),1);assert.equal(await tracking.locator('.kci-track-card:not(.kci-track-hidden) .kv3-mini-timeline li').count(),5);assert.equal(await tracking.locator('.kci-track-card:not(.kci-track-hidden) .kci-delivery-updates .kpm-progress').count(),1);
 await capture('tracking-desktop');await mobile('tracking');
 const addr=page.locator('#tab-addresses');
 await tab('addresses','#tab-addresses .kci-address-card');
 assert.equal(await addr.locator('.kci-address-card').count(),2);
 await addr.getByRole('button',{name:'Edit',exact:true}).first().click();await addr.locator('form input[name=name]').fill('Synthetic Home Revised');
 await addr.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(changes,0);assert.equal(await addr.locator('form').count(),0);
 page.once('dialog',d=>d.accept());await addr.getByRole('button',{name:'Remove',exact:true}).last().click();
 await addr.getByText('1 of 20 addresses saved.',{exact:false}).waitFor();assert.equal(changes,1);assert.equal(saved.length,1);
 await capture('addresses-desktop');await mobile('addresses');
 await tab('rewards','#tab-rewards .kci-points-card');const rewards=page.locator('#tab-rewards');
 await rewards.locator('.kci-points-card').getByText('20 points',{exact:true}).waitFor();assert.match(await rewards.locator('.kci-rewards-activity').innerText(),/8 qualifying delivered orders/);
 assert.equal(await rewards.getByRole('button',{name:'Shop now',exact:true}).count(),1);
 assert.equal(await rewards.locator('.kci-points-card .kv3-frond').count(),1);assert.equal(await rewards.locator('.kci-reward-rule').count(),2);await capture('rewards-desktop');await mobile('rewards');
 available=5;await rewards.getByRole('button',{name:'Refresh',exact:true}).click();await rewards.locator('.kci-points-card').getByText('5 points',{exact:true}).waitFor();await rewards.getByText('15 more points to unlock your coupon.').waitFor();
 await tab('profile','#kci-profile-summary');await page.getByRole('button',{name:'Edit profile',exact:true}).click();const name=page.locator('#profile-name');await name.waitFor();await page.waitForFunction(()=>!document.querySelector('#profile-name').disabled);
 assert.ok(await page.locator('#profile-email').getAttribute('readonly')!==null);assert.ok((await page.locator('#summary-email').textContent()).includes('•••'));assert.equal(await page.locator('#tab-profile .kci-security-card #my-tfa').count(),1);
 await name.fill('Synthetic Revised');await page.locator('#profile-save').click();await page.getByText('Profile saved.',{exact:true}).waitFor();assert.equal(profile.name,'Synthetic Revised');
 await page.locator('#tab-profile .kci-address-card').first().waitFor();await page.getByRole('button',{name:'Close editor',exact:true}).click();await capture('profile-desktop');await mobile('profile');
 await tab('support','#kci-care-preview #kpm-support-panel.open');
 assert.equal(await page.locator('#kpm-support-panel').count(),1);assert.equal(await page.locator('#kpm-support-panel [aria-label="Insert emoji"]').count(),1);assert.equal(await page.locator('#kpm-support-panel .kpm-header-call').count(),1);await page.locator('#kci-recent-conversations').getByText('Synthetic own support request').waitFor();await page.locator('#kpm-support-panel').getByText('Synthetic own support reply').waitFor();
 assert.equal(await page.locator('#kci-care-tools button').count(),2);await capture('support-desktop');
 await page.setViewportSize({width:390,height:844});await page.locator('body>#kpm-support-panel.open').waitFor();assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth+1));assert.equal(await page.locator('#kpm-support-panel').evaluate(n=>getComputedStyle(n).getPropertyValue('--sheet').trim()),'#fff');assert.equal(await page.locator('#kpm-support-panel .kpm-chat-form button[aria-label^=Send]').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(16, 103, 73)');await capture('support-mobile');
 await page.locator('#kpm-support-panel .kpm-chat-close').click();
 await page.locator('.kv3-quicknav button[data-go="overview"]').click();assert.equal(await page.locator('body>#kpm-support-panel').count(),1);assert.equal(await page.locator('#kpm-support-panel').evaluate(n=>getComputedStyle(n).getPropertyValue('--sheet').trim()),'#172338');await page.setViewportSize({width:1365,height:900});
 await page.getByRole('button',{name:'Logout',exact:true}).click();await page.locator('#kpm-login-gate').waitFor({state:'visible'});
 assert.equal(await page.locator('[data-live] .kci-track-card,[data-live] .kci-address-card,[data-live] .kci-points-card').count(),0,'no retained visual record after logout');
 assert.deepEqual(errors,[]);console.log('PASS: five Customer interiors; real-rendered synthetic tracking selection, existing receipt/shipments, edit/cancel/remove address, rewards refresh, profile edit/identity/security, original support controls and desktop/mobile layout; logout clears records.');
}finally{await browser.close()}
