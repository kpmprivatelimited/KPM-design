import {pathToFileURL} from "node:url";
import {join} from "node:path";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");

const base = process.env.KPM_SMOKE_BASE || "http://127.0.0.1:4173";
const routes = [
  "/", "/customer/", "/customer/login/", "/customer/checkout/",
  "/partner/", "/partner/invoices/", "/admin/", "/admin/audit-logs/",
  "/admin/crm/", "/admin/integrations/", "/admin/invoices/",
  "/admin/payments/gateway/", "/admin/products/add/",
  "/about/", "/contact/", "/faq/", "/privacy/", "/terms/", "/shipping/"
];
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}) });
const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
const errors = [];
const capture=async name=>{
 if(process.env.KPM_VISUAL_REVIEW_DIR){
  // Let the existing animated brand settle before taking private review captures.
  await page.waitForTimeout(1800);
  await page.screenshot({path:join(process.env.KPM_VISUAL_REVIEW_DIR,name+'.png'),animations:'disabled'});
 }
};
async function accountVisual(role){
 await page.locator('#kpm-login-gate').waitFor({state:'detached',timeout:5000});
 const theme=await page.evaluate(role=>({
  background:getComputedStyle(document.body).backgroundColor,
  sidebar:getComputedStyle(document.querySelector(role==='customer'?'.layout>.side':'.shell>aside')).backgroundColor,
  header:getComputedStyle(document.querySelector('header.top')).backgroundColor,
  green:getComputedStyle(document.body).getPropertyValue('--green').trim(),
  brand:document.querySelector('header.top .kpm-brand-lockup img').getAttribute('src'),
  navigation:[...document.querySelectorAll('button[data-tab]')].length,
  overflow:document.body.scrollWidth>innerWidth+1
 }),role);
 if(theme.background!=='rgb(245, 247, 245)'||theme.sidebar!=='rgb(255, 255, 255)'||theme.header!=='rgb(255, 255, 255)'||theme.green!=='#106749'||!theme.brand.includes('kpm-brand-animated.svg')||theme.navigation!==(role==='customer'?8:13)||theme.overflow) throw Error('Incorrect account v3 theme '+JSON.stringify(theme));
}
async function mobileAccountNav(role){
 const defaultTab=role==='customer'?'overview':'dashboard',other=role==='customer'?'addresses':'inventory';
 const menu=page.locator('.kvm-mobile-menu'),drawer=page.locator('#kvm-account-menu'),quick=page.locator('.kv3-quicknav');
 if(!await menu.isVisible()||await page.locator('.kpm-header-logout').isVisible()||await page.locator(role==='customer'?'.layout>.side':'.shell>aside').isVisible())throw Error('Old inline mobile account shell remains');
 await menu.click();await drawer.waitFor({state:'visible'});
 if(await drawer.locator('button[data-tab]').count()!==(role==='customer'?8:13))throw Error('Complete real navigation missing from drawer');
 await drawer.getByRole('button',{name:'Sign out',exact:true}).waitFor();await drawer.getByRole('link',{name:'Marketplace',exact:true}).waitFor();
 await drawer.locator('button[data-tab="'+other+'"]').click();await drawer.waitFor({state:'hidden'});
 await page.waitForFunction(tab=>location.hash==='#'+tab,other);if(!await page.locator('button[data-tab="'+other+'"]').evaluate(n=>n.classList.contains('active')))throw Error('Mobile drawer navigation lost real route');
 await page.locator('.kvm-role-pill').click();await drawer.waitFor({state:'visible'});await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
 await menu.click();await drawer.waitFor({state:'visible'});await page.setViewportSize({width:1365,height:900});await drawer.waitFor({state:'hidden'});
 if(!await page.locator(role==='customer'?'.layout>.side':'.shell>aside').isVisible())throw Error('Desktop sidebar not restored after resize');
 await page.setViewportSize({width:390,height:844});
 if(await quick.locator('button').count()!==5||!await quick.getByRole('button',{name:'KPM Care',exact:true}).isVisible()||await quick.getByText('More',{exact:true}).count())throw Error('Original mobile bottom navigation missing');
 await quick.getByRole('button',{name:'KPM Care',exact:true}).click();await page.waitForFunction(()=>location.hash==='#support');
 await page.locator('#kpm-support-panel.open').waitFor({timeout:5000});
 if(await page.locator('.kpm-chat-close').isVisible())await page.locator('.kpm-chat-close').click();
 await quick.locator('[data-go="'+defaultTab+'"]').click();await page.waitForFunction(tab=>location.hash==='#'+tab,defaultTab);
 await page.locator('.kvm-support-update').click();await page.waitForFunction(()=>location.hash==='#support');await page.locator('#kpm-support-panel.open').waitFor({timeout:5000});
 if(await page.locator('.kpm-chat-close').isVisible())await page.locator('.kpm-chat-close').click();
 await quick.locator('[data-go="'+defaultTab+'"]').click();await page.waitForFunction(tab=>location.hash==='#'+tab,defaultTab);
 if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Mobile shell overflow');
 await page.setViewportSize({width:320,height:720});
 if(await page.evaluate(()=>{const h=document.querySelector('header.top'),n=document.querySelector('.kv3-quicknav'),c=document.querySelector('#kpm-support-launcher');const nr=n.getBoundingClientRect(),cr=c?.getBoundingClientRect();return h.scrollWidth>h.clientWidth+1||n.scrollWidth>n.clientWidth+1||nr.bottom>innerHeight+1||(cr&&cr.height>0&&cr.bottom>nr.top+1)}))throw Error('Compact mobile header/nav overlap or overflow');
 await menu.click();await drawer.waitFor({state:'visible'});
 if(await drawer.evaluate(el=>el.scrollWidth>el.clientWidth+1))throw Error('Compact mobile menu overflow');
 await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});await page.setViewportSize({width:390,height:844});
}
async function reloadSection(role,tab,other){
 const selector='button[data-tab="'+tab+'"]';
 await page.locator(selector).click();
 await page.waitForFunction(tab=>location.hash==='#'+tab,tab,{timeout:5000});
 await page.reload({waitUntil:'domcontentloaded'});
 await page.locator('#kpm-login-gate').waitFor({state:'detached',timeout:5000});
 await page.locator(selector+'.active').waitFor({timeout:5000});
 if(await page.evaluate(tab=>location.hash!=='#'+tab,tab))throw Error(role+' reload lost active section');
 await page.locator('button[data-tab="'+other+'"]').click();
 await page.goBack({waitUntil:'domcontentloaded'});
 await page.locator(selector+'.active').waitFor({timeout:5000});
 await page.goForward({waitUntil:'domcontentloaded'});
 await page.locator('button[data-tab="'+other+'"].active').waitFor({timeout:5000});
}
async function visualTheme(role){
 await page.waitForFunction(role=>document.body.dataset.kpmVisualRole===role,role,{timeout:5000});
 const theme=await page.evaluate(()=>({
  background:getComputedStyle(document.body).backgroundColor,
  sidebar:getComputedStyle(document.querySelector(".shell>aside")).backgroundColor,
  green:getComputedStyle(document.body).getPropertyValue('--g').trim(),
  heading:getComputedStyle(document.querySelector("#tab-dashboard .pagehead h1")).fontFamily,
  role:document.querySelector("#active-admin-role").textContent,
  brand:document.querySelector("#admin-header-brand img").getAttribute("src"),
  visiblePreviewSwitcher:!!document.querySelector("[data-do^='role:'],[aria-label='Switch portal']")
 }));
 if(theme.background!=='rgb(245, 247, 245)'||theme.sidebar!=='rgb(255, 255, 255)'||
    theme.green!==(role==='superadmin'?'#135e59':'#106749')||
    !theme.heading.includes("Playfair Display")||theme.role!==(role==='superadmin'?'KPM · Super Admin':'Admin')||
    !theme.brand.includes('kpm-brand-animated.svg')||theme.visiblePreviewSwitcher)
  throw Error("Incorrect actual-session v3 theme "+JSON.stringify(theme));
}

// Test-only API interception: no live account, password or email is used.
const accountPrefix = "https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/auth/account/";
const sessions = new Map();
const apiBase=accountPrefix.split('/auth/')[0];
// Support is intercepted for synthetic mobile navigation; no live support records.
await page.route('https://kpm-support-api.kpmprivatelimited.workers.dev/**',route=>{
 const req=route.request(),path=new URL(req.url()).pathname,headers={'access-control-allow-origin':new URL(base).origin,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type'};
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
 if(path.endsWith('/conversations'))return route.fulfill({headers,json:{conversations:[]}});
 return route.fulfill({headers,json:{messages:[],calls:[],conversations:[]}});
});

let groups=[],listings=[],monitorHits=0,priorMonitorHits=0;
await page.route(apiBase+'/commerce/monitor**',route=>{
 const req=route.request(),headers={'access-control-allow-origin':base,'access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'authorization'};
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
 if(sessions.get(req.headers().authorization?.slice(7))?.role!=='admin')return route.fulfill({status:403,headers,json:{}});
 const query=new URL(req.url()).searchParams;
 const today=new Date(Date.now()+330*60000).toISOString().slice(0,10),previous=query.get('to')<today;
 if(previous)priorMonitorHits++;else monitorHits++;
 return route.fulfill({headers,json:{catalogue:{categories:groups.length,drafts:0,live:listings.length},next:null,
 items:[{id:previous?'prior-fixture':'monitor-'+monitorHits,day:query.get('to'),status:'accepted',amount:previous?2500:5000,currency:'INR',customer:'Example',shipments:[],refunds:[{id:'case',status:'pending',amount:500}]}]}});
});
const storeHeaders={'access-control-allow-origin':base};
await page.route(apiBase+'/commerce/photos/**',route=>route.fulfill({status:404,headers:storeHeaders,body:''}));
await page.route(apiBase+'/categories**',route=>route.fulfill({headers:storeHeaders,json:{data:[{id:'naturals',name:'Naturals',productCount:1}]}}));
await page.route(apiBase+'/planned-products**',route=>route.fulfill({headers:storeHeaders,json:{data:[]}}));
await page.route(apiBase+'/products**',route=>route.fulfill({headers:{'access-control-allow-origin':base},json:{data:[{id:'one',name:'Fresh Coconut',...(customerReview?.moderation_status==='approved'?{averageRating:5,reviewCount:1}:{}),ownershipType:'kpm',category:{id:'naturals',name:'Naturals'},variants:[{id:'variant',priceMinor:3000,stockQuantity:10}]}]}}));
await page.route(apiBase+'/commerce/catalogue**',route=>{
 const req=route.request(),method=req.method(),path=new URL(req.url()).pathname;
 const headers={'access-control-allow-origin':base,'access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'content-type,authorization'};
 if(method==='OPTIONS')return route.fulfill({status:204,headers});
 if(sessions.get(req.headers().authorization?.slice(7))?.role!=='admin')return route.fulfill({status:403,headers,json:{}});
 if(method==='POST'&&path.endsWith('/categories'))groups.push({image:req.postDataJSON().image,name:req.postDataJSON().name,id:'naturals',active:1,used:0});
 if(method==='POST'&&path.endsWith('/products'))listings.push({...req.postDataJSON(),id:'item'});
 if(method==='GET'&&path.endsWith('/products/item'))return route.fulfill({headers,json:{...listings[0],revision:'demo'}});
 if(method==='PATCH'){
   const data=req.postDataJSON();
   if(path.endsWith('/categories/naturals'))groups[0].name=data.name;
   else if(data.revision)Object.assign(listings[0],data);
   else listings[0].status=data.active?'published':'archived';
 }
 if(method==='DELETE')listings=[];
 return route.fulfill({headers,json:{products:listings,categories:groups}});
});
let allowOrdinaryMonitor=false;
const admins=[{id:"root",username:"kpm",name:"KPM",email:"owner@example.test",status:"active",self:true,superAdmin:true},{id:"dashboard-fixture-admin",username:"dashboard-fixture",name:"Synthetic dashboard admin",email:"dashboard-fixture@example.test",status:"active",superAdmin:false,access:{dashboard:"view",chat:"none"}}];
let pendingRole = null,pendingUsername=null;
const mockCustomer={id:'22222222-2222-4222-8222-222222222222',name:'Registered Test Customer',username:'real-test-user',email:'customer@example.test',phone:null,status:'active',created_at:'2026-12-01 12:00:00',orders:2,cancelled:1,last_login:1797336000};
let customers=[mockCustomer];
const applicant={id:'12345678-1234-4000-8000-000000000000',name:'Test seller',full_name:'Test Partner',username:'test-seller',email:'seller@example.test',status:'submitted'};
await page.route(accountPrefix + "**", async route => {
  const req = route.request(), path = req.url().slice(accountPrefix.length);
  const headers = {"access-control-allow-origin":base,"access-control-allow-methods":"GET, POST, PATCH, DELETE, OPTIONS","access-control-allow-headers":"content-type, authorization"};
  const json = (status, body) => route.fulfill({status,headers,contentType:"application/json",body:JSON.stringify(body)});
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  if(path.startsWith("login-monitor")){
    const actor=sessions.get((req.headers().authorization||"").slice(7));if(!actor?.superAdmin&&!(actor?.role==="admin"&&allowOrdinaryMonitor))return json(403,{});
    const owner=actor.superAdmin===true,permissions=owner?["live","history","activity","alerts","export"]:["live"];
    if(path==="login-monitor/access")return json(200,{permissions,owner});
    const section=new URL(req.url()).searchParams.get("section");
    const now=Math.floor(Date.now()/1000);
    const row=section==="activity"?{action:"synthetic_audit",created_at:now,entity_type:"fixture",entity_id:"fixture",actor_user_id:"synthetic"}:{username:"monitor-fixture",name:"Monitor Fixture",role:"admin",status:"online",account_status:"active",started_at:now-60,seen_at:now,expires_at:now+600,method:"password"};
    return json(200,{permissions,owner,rows:[row],counts:section==="live"?{total:1,online:1,offline:0,failed:0}:null,hasMore:false,serverTime:now});
  }
  if(path.startsWith("customers")){
    const actor=sessions.get((req.headers().authorization||"").slice(7));
    if(actor?.role!=="admin")return json(403,{});
    if(req.method()==="GET"){
      const q=(new URL(req.url()).searchParams.get('q')||'').toLowerCase();
      return json(200,{data:customers.filter(p=>[p.name,p.email,p.username,p.id].join(' ').toLowerCase().includes(q)),nextOffset:null,canDelete:actor.superAdmin===true});
    }
    if(req.method()==="DELETE"&&path==="customers/"+mockCustomer.id){
      if(!actor.superAdmin)return json(403,{});
      if(req.postDataJSON().password!=="Test-only-password-123")return json(401,{});
      customers=[];return json(200,{ok:true});
    }
    return json(404,{});
  }
  if(path.startsWith("admins")){
    if(sessions.get((req.headers().authorization||"").slice(7))?.superAdmin!==true)return json(403,{});
    if(req.method()==="GET")return json(200,{data:admins});
    if(req.method()==="POST"){
      const {username,email,name,newPassword,confirmPassword,password}=req.postDataJSON();
      if(newPassword!=="Assigned-test-password-123"||confirmPassword!==newPassword||password!=="Test-only-password-123")return json(400,{});
      admins.push({id:"test-id",username,email,name,access:req.postDataJSON().access,status:"active",superAdmin:false});
      return json(201,{ok:true});
    }
    if(req.method()==="PATCH"&&path==="admins/test-id/access"){admins[1].access=req.postDataJSON().access;return json(200,{ok:true});}
    if(req.method()==="PATCH"&&path==="admins/test-id"){const {username,email,name,newPassword,confirmPassword}=req.postDataJSON();if(newPassword!=="Updated-test-password-456"||newPassword!==confirmPassword)return json(400,{});Object.assign(admins[1],{username,email,name});return json(200,{ok:true});}
    if(req.method()==="DELETE"&&path==="admins/test-id"){admins.pop();return json(200,{ok:true});}
    return json(400,{});
  }
  if(path.startsWith("partners")){
    if(sessions.get((req.headers().authorization||"").slice(7))?.role!=="admin")return json(403,{});
    if(path.startsWith("partners?view=all")&&req.method()==="GET")return json(200,{data:[applicant]});
    if(path==="partners/"+applicant.id&&req.method()==="PATCH"&&req.postDataJSON().decision==="approved"){
      applicant.status="approved";applicant.notes=req.postDataJSON().notes;return json(200,{ok:true});
    }
    return json(400,{});
  }
  if(path==="tfa/profile")return json(200,{enabled:true,app:true,targetId:'test-target'});
  if(path==="tfa")return json(200,{enabled:pendingRole!=="customer",app:false,superAdmin:pendingRole==="admin"&&pendingUsername!=="ordinary-admin"});
  if(path==="login/request"){
    const body=req.postDataJSON();
    if(body.password!=="Test-only-password-123")return json(401,{error:"INVALID_DETAILS"});
    pendingRole=body.role;pendingUsername=body.username;
    if(pendingRole==="admin"&&pendingUsername==="test-admin"&&!body.requireEmail){
      const token="e".repeat(64),user={id:"test-user",role:"admin",username:pendingUsername,superAdmin:true};
      sessions.set(token,user);return json(200,{token,expiresInSeconds:3600,user});
    }
    if(pendingRole==="customer"){
      const token="c".repeat(64),user={id:"test-user",role:pendingRole,username:"test-customer"};
      sessions.set(token,user);return json(200,{token,expiresInSeconds:3600,user});
    }
    return json(202,{emailRequired:true,challengeId:"00000000-0000-4000-8000-000000000001",expiresInSeconds:300});
  }
  if(path==="login/verify"){
    if(req.postDataJSON().code!=="123456")return json(401,{error:"INVALID_DETAILS"});
    const token=({admin:"a",partner:"b",customer:"c"}[pendingRole]||"d").repeat(64);
    const user={id:"test-user",role:pendingRole,username:"test-"+pendingRole,name:"Test account",superAdmin:pendingRole==="admin"&&pendingUsername!=="ordinary-admin"};
    sessions.set(token,user);return json(200,{token,expiresInSeconds:3600,user});
  }
  if(path==="me"){
    const user=sessions.get((req.headers().authorization||"").slice(7));
    return user?json(200,{user}):json(401,{error:"INVALID_DETAILS"});
  }
  if(path==="logout"){sessions.delete((req.headers().authorization||"").slice(7));return json(200,{ok:true});}
  return json(404,{error:"NOT_FOUND"});
});
async function checkCategoryImage(selector) {
  // A rename replaces the row. Wait for the current lazy image to load before decoding.
  await page.locator(selector).scrollIntoViewIfNeeded({timeout:5000});
  await page.waitForFunction(sel=>{
    const img=document.querySelector(sel);
    return img?.complete && img.naturalWidth > 0 && img.naturalHeight === img.naturalWidth;
  },selector,{timeout:5000});
  await page.locator(selector).evaluate(async img=>{
    await img.decode();
    const bitmap = await createImageBitmap(img);
    const valid = [216,640].includes(bitmap.width) && bitmap.height===bitmap.width;
    bitmap.close();
    if(!valid)throw Error("Unexpected category image dimensions");
  });
}

async function signIn(role,username="test-"+role){
  await page.locator("#kpm-login-gate").waitFor({state:"visible"});
  if(!await page.locator("#kpm-login-gate").innerText().then(t=>t.includes(role.toUpperCase()+" PORTAL")))throw new Error("Unexpected login portal role");
  if(await page.locator('#kpm-login-gate input[type="checkbox"]').count())throw Error('Unexpected login checkbox');
  await page.locator("#kpm-username").fill(username);
  await page.locator("#kpm-password").fill("Incorrect-password-123");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await page.getByText("Incorrect details or verification code.",{exact:false}).waitFor();
  await page.locator("#kpm-password").fill("Test-only-password-123");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  if(role!=="customer"&&username!=="test-admin"){
  await page.locator("#kpm-otp").waitFor({state:"visible"});
  await page.locator("#kpm-otp").fill("111111");
  await page.getByRole("button",{name:"Verify",exact:true}).click();
  await page.getByText("Incorrect details or verification code.",{exact:false}).waitFor();
  await page.locator("#kpm-otp").fill("123456");
  await page.getByRole("button",{name:"Verify",exact:true}).click();
  }
  await page.locator("#kpm-login-gate").waitFor({state:"detached"});
  {
    if(await page.locator('header #kpm-security').count())throw Error('Unexpected header Security button');
    const profile={admin:'settings',customer:'profile',partner:'onboarding'}[role];
    await page.locator('button[data-tab="'+profile+'"]').click({timeout:5000});
    const panel=page.locator('#my-tfa');
    await panel.getByText(role==='customer'?'Turn on email TFA':'Turn off email TFA',{exact:true}).waitFor({timeout:5000});
    await panel.getByText('Set up authenticator',{exact:true}).click();
    const dialog=page.locator("#kpm-security-dialog");
    await dialog.locator("#kpm-confirm-pass").waitFor();
    await page.locator("#kpm-security-dialog .kpm-login-secondary").click();
  }
  await page.getByRole("button",{name:"Logout",exact:true}).waitFor();
}

await page.route(apiBase+'/commerce/review-photos/**',route=>route.fulfill({headers:storeHeaders,contentType:'image/jpeg',body:Buffer.from(customerReview.photos[0],'base64')}));
page.on("pageerror", error => errors.push(error.stack || error.message));
let deliveredForReview=false,customerReview,postedPromotion, submitted, orderFixtures=[], partnerFixtureActive=false, invoiceProfile={version:0,fields:{}};
await page.route(/\/api\/commerce\/(inventory|orders|portal|public)\b/,route=>{
 const r=route.request(),headers={'access-control-allow-origin':base,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type,authorization'};
 if(r.method()==='OPTIONS')return route.fulfill({status:204,headers});
 if(r.method()==='GET'&&new URL(r.url()).pathname==='/api/commerce/orders')
  return route.fulfill({headers,json:{data:orderFixtures}});
 if(partnerFixtureActive&&r.method()==='GET'&&sessions.get((r.headers().authorization||'').slice(7))?.role==='partner'){
  if(new URL(r.url()).pathname==='/api/commerce/inventory')return route.fulfill({headers,json:{data:[{name:'Synthetic partner coconut',variantId:'own-variant',priceMinor:4000,quantity:7,active:true,productStatus:'published'},{name:'Synthetic soldout',variantId:'own-zero',priceMinor:2000,quantity:0,active:false,productStatus:'archived'}]}});
  if(new URL(r.url()).pathname==='/api/commerce/portal/earnings')return route.fulfill({headers,json:{data:[{order_id:'partner-own-1',gross:4000,commission:400}]}});
 }
 if(r.url().includes('/portal/review-photo?'))return route.fulfill({headers,json:{data:customerReview.photos[0]}});
 if(r.url().endsWith('/portal/review-requests'))return route.fulfill({headers,json:{data:deliveredForReview&&!customerReview?[{orderId:'normal',itemId:'item-1',name:'Fresh Coconut'}]:[]}});
 if(r.url().includes('/portal/reviews')){
  if(r.method()==='POST'){
   const payload=r.postDataJSON();
   if(payload.status)customerReview.moderation_status=payload.status;
   else customerReview={...payload,photoCount:payload.photos?.length||0,id:'review-1',name:'Fresh Coconut',orderId:'normal',moderation_status:'pending'};
   return route.fulfill({headers,json:{data:{id:'review-1'}}});
  }
  return route.fulfill({headers,json:{data:customerReview?[customerReview]:[]}});
 }
 if(r.url().endsWith('/commerce/public?variant=variant'))return route.fulfill({headers,json:{data:customerReview?.moderation_status==='approved'?[customerReview]:[]}});
 if(r.url().endsWith('/commerce/public'))return route.fulfill({headers,json:{data:[{title:'Weekend harvest',description:'Fresh today',theme:'rose',kind:'offer',variantId:'variant'}]}});
 if(r.url().includes('/portal/campaign-products?'))return route.fulfill({headers,json:{data:[{id:'variant',name:'Fresh Coconut',price_minor:3000}]}});
 if(r.url().includes('/portal/campaigns?')&&r.method()==='GET'&&sessions.get((r.headers().authorization||'').slice(7))?.role==='admin')return route.fulfill({headers,json:{data:[{id:'synthetic-promo',kind:'offer',title:'Synthetic offer',description:'Review fixture only',status:'published',theme:'grove',revision:'fixture',variantId:'variant'}]}});
 if(r.url().endsWith('/portal/campaigns')&&r.method()==='POST'){
  postedPromotion=r.postDataJSON();
  return route.fulfill({headers,json:{data:{id:'new-offer'}}});
 }
 if(r.url().includes('/portal/audit?'))return route.fulfill({headers,json:{data:[{action:'fixture.updated',created_at:'2026-12-12 10:00:00',entity_type:'test',entity_id:'fixture',actor_user_id:'synthetic'}]}});
 if(r.url().includes('/portal/listings?')&&r.method()==='GET')return route.fulfill({headers,json:{data:[{id:'listing-synthetic',name:'Synthetic listing for review',description:'Synthetic description only',status:'pending_review',display_name:'Test partner',price_minor:2750}]}});
 if(r.url().includes('/portal/rewards'))return route.fulfill({headers,json:{data:[{customer_id:'customer',points_balance:20,available_points:20,earned_points:20,delivered_orders:8}]}});
 if(r.url().includes('/portal/quote?'))return route.fulfill({headers,json:{data:{fee:1290,packing:290,courier:1000,manualUPI:true,methods:{upi:true,cod:true,netbanking:false}}}});
 if(r.url().endsWith('/portal/upi-proof')){
  const proof=r.postDataJSON();
  if(proof.id!=='ordered'||proof.reference!=='123456789000')return route.fulfill({headers,status:400,json:{}});
  return route.fulfill({headers,json:{data:{state:'placed',id:proof.id}}});
 }
 if(r.url().endsWith('/portal/checkout-config'))return route.fulfill({headers,json:{data:{cod:true,bank:null,version:0}}});
 if(r.url().endsWith('/portal/invoice-profile')){
  if(sessions.get(r.headers().authorization?.slice(7))?.role!=='admin')return route.fulfill({status:403,headers,json:{}});
  if(r.method()==='POST')invoiceProfile={fields:r.postDataJSON().fields,version:invoiceProfile.version+1};
  return route.fulfill({headers,json:{data:invoiceProfile}});
 }
 if(r.method()==='POST'&&r.url().endsWith('/orders')){
  if(sessions.get(r.headers().authorization?.slice(7))?.role!=='customer')return route.fulfill({status:403,headers,json:{}});
  submitted=r.postDataJSON();
  if(submitted.paymentMethod==='upi')return route.fulfill({headers,json:{id:'ordered',state:'upi',total:submitted.redeemRewards?2290:4290,merchant:'KPM Test',upi:'test@bank',seconds:120}});
  return route.fulfill({status:201,headers,json:{id:'ordered'}});
 }
 return route.fulfill({headers,json:{data:[]}});
});
try {
  for (const route of routes) {
    const response = await page.goto(base + route, { waitUntil: "domcontentloaded" });
    if (!response || response.status() >= 400) throw new Error("Page failed: " + route + " (" + (response?.status() ?? "no response") + ")");
    await page.waitForTimeout(100);
    const title = await page.title();
    if (!title) throw new Error("Missing page title: " + route);
    if (errors.length) throw new Error("Browser JavaScript error on " + route + ": " + errors.join(" | "));
  }

  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  if (await page.locator("#bogo").count() !== 0) throw new Error("Removed BOGO campaign section is still visible.");
  await page.locator(".product-filter").getByText("Naturals").waitFor({timeout:5000});
  if (await page.locator("#shopby, #home .directory").count()) throw Error("Duplicate homepage category directory");
  await page.locator('.subnav [data-action="categories"]').click();
  await page.locator(".allcats .category-button").getByText("Naturals").waitFor({timeout:5000});
  if(await page.locator(".allcats .category-button").count()!==1)throw Error("Categories must match the published catalogue");
  await checkCategoryImage('.allcats .tile img');
  await page.locator('dialog #close').click();
  await page.locator('.departments [data-action="categories"]').click();
  for (const selector of [".allcats .category-button", ".product-filter"]) {
    const art = page.locator(selector+" img");
    if (!((await art.getAttribute("src"))||"").endsWith("/21-kpm-naturals.webp")) throw Error("Category artwork missing");
    await checkCategoryImage(selector+' img');
  }
  await page.locator('dialog #close').click();
  await page.locator(".product").first().waitFor({timeout:5000});
  if(await page.locator(".product").count()!==1)throw Error("Storefront must reflect API listings only");
  if (await page.locator(".product-filter").count() < 1) throw new Error("Product category filters are missing.");
  await page.locator('.hero h1',{hasText:'Weekend harvest'}).waitFor({timeout:5000});
  await page.locator('#shopNow').click();
  await page.locator('#inside h2',{hasText:'Fresh Coconut'}).waitFor({timeout:5000});
  await page.locator('dialog #close').click();
  if(await page.locator('#campaigns').count())throw Error('Duplicate homepage promotions section');
  await page.locator('.subnav [data-action=promotions]').click();
  await page.locator('#offers .promo-cta').click();
  await page.locator('#inside h2',{hasText:'Fresh Coconut'}).waitFor({timeout:5000});
  await page.locator('dialog #close').click();
  await page.locator('#offers [data-action=home]').click();
  await page.locator(".location").click();
  await page.locator("#pinValue").fill("635207");
  await page.locator("#postcode .primary").click();
  await page.locator(".add").first().click();
  if ((await page.locator("#cart-count").innerText()).trim() !== "1") throw new Error("Add-to-bag did not update cart count.");
  await page.locator(".cart-drawer").waitFor({ state: "visible" });
  if (!(await page.locator(".cart-drawer").innerText()).includes("Fresh Coconut")) throw new Error("Added product is missing from the cart drawer.");
  await page.locator(".cart-continue").click();
  await page.locator(".cart-drawer").waitFor({ state: "detached" });

  const customImage=await page.screenshot({type:'jpeg',clip:{x:0,y:0,width:216,height:216}});
  await page.route(apiBase+'/commerce/category-images/empty**',route=>route.fulfill({headers:storeHeaders,body:customImage,contentType:'image/jpeg'}));
  await page.route(apiBase+'/categories?includeEmpty=1',route=>route.fulfill({
    headers:storeHeaders,json:{data:[{id:'empty',name:'New department',imageRevision:'revision1',productCount:0}]}
  }),{times:1});
  await page.route(apiBase+'/products**',route=>route.fulfill({headers:storeHeaders,json:{data:[]}}),{times:1});
  await page.reload();
  await page.locator('.departments [data-action=categories]').click({timeout:5000});
  await checkCategoryImage('.allcats .category-button img[src*="category-images/empty?v=revision1"]');
  await page.locator('.allcats .category-button').getByText('New department').click({timeout:5000});
  await page.locator('#items .empty').waitFor({timeout:5000});
  if(await page.locator('.product').count())throw Error('Empty catalogue must never show sample listings');
  await page.route(apiBase+'/products**',route=>route.fulfill({headers:storeHeaders,status:503,json:{}}),{times:1});
  await page.reload();
  await page.getByRole('button',{name:'Try again',exact:true}).click({timeout:5000});
  await page.locator('.product').getByText('Fresh Coconut').waitFor({timeout:5000});

  await page.goto(base + "/admin/#whatsapp", { waitUntil: "domcontentloaded" });
  await page.locator("#tab-whatsapp.active").waitFor({ state: "attached" });

  await page.goto(base+"/customer/",{waitUntil:"domcontentloaded"});
  await signIn("customer");
  await reloadSection("customer","addresses","overview");
  await page.locator('button[data-tab="overview"]').click();
  await page.locator('#tab-overview .kv3-overview-top').waitFor({timeout:5000});
  await accountVisual("customer");
  await capture("customer-desktop-dashboard");
  await page.setViewportSize({width:390,height:844});
  await accountVisual("customer");
  await mobileAccountNav("customer");
  await capture("customer-mobile-dashboard");
  await page.setViewportSize({width:1365,height:900});
  const stages=['accepted','packed','shipped','delivered','return_requested','returned','refunded'];
  const history=stages.map((status,i)=>({status,at:'2026-12-11 18:'+ (42+i) +':00'}));
  const order=(id,events)=>({id,status:events.at(-1).status,createdAt:'2026-12-11 18:41:00',
    items:[],totalMinor:4000,statusHistory:events});
  orderFixtures=[
    order('normal',history.slice(0,4)),order('request',history.slice(0,5)),
    order('processing',history.slice(0,6)),order('completed',history),
    order('declined',[...history.slice(0,5),{from:'return_requested',status:'delivered',at:'2026-12-12 08:00:00'}]),
    order('cancelled',[{status:'cancelled',at:'2026-12-11 18:42:00'}])
  ];
  Object.assign(orderFixtures[0],{orderNumber:'26121200001',payment:'verified',paymentMethod:'upi',reference:'TEST12345678',invoiceNumber:'KPM/26-27/000001',invoiceDate:'2026-12-12',
    delivery:{name:'Test customer தமிழ்',address:'Test billing address',mobile:'0000000000'},items:[{itemId:'item-1',name:'Fresh Coconut',productId:'test-product',category:'Naturals',sku:'TEST-SKU',quantity:1,unitPriceMinor:4000}]});
  orderFixtures[1].items=[{itemId:'unpictured-1',name:'Coconut Oil',quantity:1,unitPriceMinor:2000},{itemId:'unpictured-2',name:'Copra',quantity:1,unitPriceMinor:2000}];
  const billingFixture=structuredClone(orderFixtures[0]);
  await page.route(apiBase+'/commerce/photos/test-product/0',route=>route.fulfill({headers:storeHeaders,contentType:'image/jpeg',body:customImage}));
  await page.locator('button[data-tab="overview"]').click();
  await page.locator('#tab-overview .kv3-overview-top').waitFor({timeout:5000});
  await page.locator('#tab-overview .kv3-card.kv3-recent').waitFor();
  if(await page.locator('#tab-overview .kv3-recent .kv3-order-card').count()!==3||!(await page.locator('#tab-overview .kv3-reward').textContent()).includes('20 points'))throw Error('Overview did not use real order/reward fixtures');
  if(await page.locator('#tab-overview .kv3-mini-timeline li').count()!==5||await page.locator('#tab-overview .kv3-reward .kv3-frond').count()!==1)throw Error('Original overview layout: compact timeline or decorated rewards missing');
  await page.locator('#tab-overview .kv3-order-hero button').click();
  await page.getByLabel('Select an order to track').waitFor({timeout:5000});
  if(!(await page.getByLabel('Select an order to track').locator('option:checked').textContent()).includes('request'))throw Error('Overview tracking did not select the actual active order');
  await page.locator('button[data-tab="overview"]').click();await page.locator('#tab-overview .kv3-overview-top').waitFor();
  await capture('customer-v3-interior-overview-desktop');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Customer V3 interior mobile overflow');
  await capture('customer-v3-interior-overview-mobile');
  await page.setViewportSize({width:1365,height:900});

  await page.locator('button[data-tab="orders"]').click();
  const cards=page.locator('#tab-orders details');
  await cards.first().locator('summary').waitFor({timeout:5000});
  await page.locator('#tab-orders .kv3-order-labels').waitFor();
  if(await page.locator('#tab-orders .kv3-order-results>.metrics').count())throw Error('Original My Orders table contains unrelated KPI cards');
  const accountSearch=page.getByRole('searchbox',{name:'Search orders or products'});await accountSearch.fill('Fresh Coconut');if(await cards.count()!==1)throw Error('Original order search failed');await accountSearch.fill('');await page.locator('#tab-orders .kv3-date-toggle').click();if(!await page.locator('#tab-orders').getByLabel('From date').isVisible())throw Error('Existing date filter lost');await page.locator('#tab-orders .kv3-date-toggle').click();
  await capture('customer-v3-interior-orders-desktop');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Orders mobile overflow');
  await capture('customer-v3-interior-orders-mobile');
  await page.setViewportSize({width:1365,height:900});
  for(const [i,current,count,pending] of [[0,'delivered',4,0],[1,'return_requested',7,2],[2,'returned',7,1],
    [3,'refunded',7,0],[4,'return_declined',6,0],[5,'cancelled',2,0]]){
    const card=cards.nth(i);
    await card.locator('summary').click();
    if(i===0){
      if(!(await card.locator('summary').textContent()).includes('26121200001')||(await card.locator('summary').textContent()).includes('normal'))throw Error('Short order number not displayed');
      const thumb=card.locator('summary .kp-order-ref');
      await thumb.locator('img.kp-order-photo-ready').waitFor({timeout:5000});
      if(!(await thumb.locator('img').evaluate(i=>i.naturalWidth>0))||!(await thumb.locator('img').getAttribute('src')).endsWith('/commerce/photos/test-product/0'))throw Error('Order thumbnail is not the purchased product');
      await card.getByRole('button',{name:'View invoice',exact:true}).click();
      const preview=page.locator('.kpm-billing-preview[open]');
      await preview.waitFor({timeout:8000});
      await preview.getByRole('img',{name:'Invoice page 1 of 1'}).waitFor();
      await page.waitForFunction(()=>document.querySelector('.kpm-billing-preview img')?.naturalWidth>0,null,{timeout:5000});
      await page.setViewportSize({width:360,height:760});
      if(await preview.evaluate(n=>n.scrollWidth>n.clientWidth+1))throw Error('Invoice preview overflows mobile');
      await page.keyboard.press('Escape');
      await preview.waitFor({state:'detached'});
      await page.setViewportSize({width:1365,height:900});
      await card.getByRole('button',{name:'View payment receipt',exact:true}).click();
      await preview.waitFor({timeout:8000});
      await preview.getByRole('img',{name:'Payment receipt page 1 of 1'}).waitFor();
      await page.goBack();
      await preview.waitFor({state:'detached'});
      if(!page.url().includes('/customer/'))throw Error('Back closed customer portal instead of preview');
      const downloadInvoice=await Promise.all([page.waitForEvent('download',{timeout:8000}),card.getByRole('button',{name:'Download invoice PDF'}).click()]).then(v=>v[0]);
      if(downloadInvoice.suggestedFilename()!=='KPM-invoice-KPM_26-27_000001.pdf')throw Error('Invoice filename incorrect');
      const invoiceChunks=[];for await(const chunk of await downloadInvoice.createReadStream())invoiceChunks.push(chunk);
      const invoiceBytes=Buffer.concat(invoiceChunks);if(!invoiceBytes.subarray(0,8).equals(Buffer.from('%PDF-1.4'))||!invoiceBytes.subarray(-6).equals(Buffer.from('%%EOF\n')))throw Error('Invoice is not an actual PDF');
      const receipt=await Promise.all([page.waitForEvent('download',{timeout:8000}),card.getByRole('button',{name:'Download payment receipt'}).click()]).then(v=>v[0]);
      if(receipt.suggestedFilename()!=='KPM-receipt-26121200001.pdf')throw Error('Receipt filename is not PDF');
      const chunks=[];for await(const chunk of await receipt.createReadStream())chunks.push(chunk);
      const bytes=Buffer.concat(chunks);
      if(!bytes.subarray(0,8).equals(Buffer.from('%PDF-1.4'))||!bytes.subarray(-6).equals(Buffer.from('%%EOF\n'))||!bytes.includes(Buffer.from('/Type /Page ')))throw Error('Receipt is not an actual PDF');
    }else if(await card.getByRole('button',{name:'Download payment receipt'}).count()||await card.getByRole('button',{name:'Download invoice PDF'}).count()||await card.getByRole('button',{name:'View invoice',exact:true}).count()||await card.getByRole('button',{name:'View payment receipt',exact:true}).count())throw Error('Unauthorized billing document exposed');
    if(i===1){
      if(await card.locator('summary .kp-order-thumb-fallback').textContent()!=='C'||await card.locator('summary .kp-order-more').textContent()!=='+1')throw Error('Missing photo fallback or multi-product count incorrect');
      if(await card.locator('summary .kp-order-thumb img').count())throw Error('Missing photo was replaced by an unrelated image');
    }
    const steps=card.locator('.kp-step');
    if(await steps.count()!==count || await card.locator('[aria-current=step]').getAttribute('data-stage')!==current ||
       await card.locator('.kp-pending').count()!==pending || await card.locator('.kp-step time').count()!==count-pending ||
       await card.locator('[data-state=pending] time').count())throw Error('Invalid timeline for '+current);
    if(i===4 && await card.locator('[data-stage=delivered] time').getAttribute('datetime')!=='2026-12-11T18:45:00.000Z')
      throw Error('Declined return changed delivery date');
    if(i===3){
      if(!/12 Dec 2026\s+12:11 am/.test(await steps.first().locator('time').textContent()))throw Error('Expected IST');
      const list=card.locator('.kp-steps');
      if(await list.evaluate(n=>getComputedStyle(n).flexDirection!=='row'))throw Error('Desktop timeline layout');
      await page.setViewportSize({width:320,height:700});
      if(await list.evaluate(n=>getComputedStyle(n).flexDirection!=='column'||n.scrollWidth>n.clientWidth))
        throw Error('Mobile timeline layout');
      await page.setViewportSize({width:1365,height:900});
    }
    await card.locator('summary').click();
  }
  deliveredForReview=true;
  orderFixtures[0].items=[{itemId:'item-1',name:'Fresh Coconut',quantity:1,unitPriceMinor:4000}];
  // The automatic review prompt can appear while the tab is already active.
  // Trigger the refresh only if it has not arrived yet, without racing a modal overlay.
  await page.evaluate(()=>{if(!document.querySelector('dialog.kpm-review[open]'))document.querySelector('button[data-tab="orders"]').click()});
  const popup=page.locator('dialog.kpm-review');
  await popup.waitFor({timeout:5000});
  await popup.getByText('Maybe later').click();
  await cards.first().locator('summary').click();
  await cards.first().getByText('Review product').click();
  await popup.getByRole('radio',{name:'5 stars'}).check({timeout:5000});
  await popup.locator('textarea').fill('Very fresh coconut');
  await popup.locator('input[type=file]').setInputFiles({name:'review.jpg',mimeType:'image/jpeg',buffer:customImage});
  await popup.locator('.review-strip img').waitFor({timeout:5000});
  await popup.getByText('Submit review').click();
  await popup.getByText(/awaiting approval/).waitFor({timeout:5000});
  await popup.getByText('Done').click();
  if(customerReview?.rating!==5||customerReview?.moderation_status!=='pending')throw Error('Review did not enter approval queue');
  orderFixtures=[];
  await page.route("https://api.postalpincode.in/pincode/635207",route=>route.abort());
  await page.goto(base+"/customer/checkout/",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.querySelector("#delivery-pin").value==="635207",null,{timeout:5000});
  await page.evaluate(()=>sessionStorage.removeItem("kpm-store-pin"));
  // Exercise the existing partner/admin navigation, not just their page loads.
  await page.goto(base + "/partner/", { waitUntil: "domcontentloaded" });
  await signIn("partner");
  partnerFixtureActive=true;const recentDate=new Date().toISOString().slice(0,19).replace('T',' ');
  orderFixtures=[{id:'partner-own-1',orderNumber:'26122900001',createdAt:recentDate,status:'delivered',totalMinor:4000,payment:'verified',items:[{name:'Synthetic partner coconut',quantity:1,unitPriceMinor:4000}]},{id:'partner-own-2',orderNumber:'26122900002',createdAt:recentDate,status:'shipped',totalMinor:6000,payment:'verified',items:[{name:'Synthetic partner item',quantity:2,unitPriceMinor:3000}]}];
  await reloadSection("partner","inventory","dashboard");
  await page.locator('button[data-tab="dashboard"]').click();
  await page.locator('#tab-dashboard .kpv3-metrics').waitFor({timeout:5000});
  const pm=page.locator('#tab-dashboard .kpv3-metric');
  if(!(await pm.nth(0).textContent()).includes('₹40.00')||!(await pm.nth(1).textContent()).includes('2')||!(await pm.nth(2).textContent()).includes('1 out of stock')||!(await pm.nth(3).textContent()).includes('₹36.00'))throw Error('Partner dashboard ignored actual owned data');
  await page.getByLabel('Reporting period').selectOption('30');
  await page.locator('#tab-dashboard .kpv3-segments button').getByText('Delivered value').click();
  if(await page.locator('#tab-dashboard .kpv3-segments button[data-mode="value"]').getAttribute('aria-pressed')!=='true'||await page.locator('#tab-dashboard .kpv3-point').count()!==6)throw Error('Partner report range or metric switch lost');
  const actualPartnerFixture=orderFixtures;
  orderFixtures=[];
  await page.locator('#tab-dashboard .kpv3-refresh').click();
  await page.locator('#tab-dashboard .kpv3-chart-wrap').getByText('No delivered order value recorded in either selected period.',{exact:true}).waitFor({timeout:5000});
  const zero=await page.locator('#tab-dashboard .kpv3-ylabels span').allTextContents();
  if(zero.length!==1||zero[0]!=='₹0.00')throw Error('Partner zero-value axis introduces duplicate or nonzero labels');
  await page.locator('#tab-dashboard .kpv3-segments [data-mode=orders]').click();
  const zeroOrders=await page.locator('#tab-dashboard .kpv3-ylabels span').allTextContents();
  if(zeroOrders.length!==1||zeroOrders[0]!=='0')throw Error('Partner zero order count baseline inaccurate');
  orderFixtures=[{...actualPartnerFixture[0],totalMinor:1,items:[{name:'Synthetic one-paise fixture',quantity:1,unitPriceMinor:1}]}];
  await page.locator('#tab-dashboard .kpv3-refresh').click();
  await page.locator('#tab-dashboard .kpv3-metric').first().getByText('₹0.01',{exact:true}).waitFor({timeout:5000});
  const low=await page.locator('#tab-dashboard .kpv3-ylabels span').allTextContents();
  if(new Set(low).size!==low.length||!low.includes('₹0.01')||!low.includes('₹0.00'))throw Error('Partner tiny-amount axis labels not unique minor units');
  orderFixtures=actualPartnerFixture;
  await page.locator('#tab-dashboard .kpv3-refresh').click();
  await page.locator('#tab-dashboard .kpv3-metric').first().getByText('₹40.00',{exact:true}).waitFor({timeout:5000});

  await accountVisual("partner");
  await capture("partner-desktop-dashboard");
  await page.setViewportSize({width:390,height:844});
  await accountVisual("partner");
  await mobileAccountNav("partner");
  await capture("partner-mobile-dashboard");
  await page.setViewportSize({width:1365,height:900});
  await page.locator('button[data-tab="orders"]').click();
  const partnerRows=page.locator('#tab-orders .kv3-order-card');await partnerRows.first().waitFor();
  if(await partnerRows.count()!==2||!(await partnerRows.first().innerText()).includes('26122900001'))throw Error('Partner owned order rows missing');
  if(await page.locator('#tab-orders .kv3-order-results>.metrics').count())throw Error('Original Partner Orders table contains unrelated KPI cards');
  if(await page.locator('.kv3-nav-section').count()!==4||await page.locator('#tab-dashboard .kpv3-forest .kv3-frond').count()!==1)throw Error('Original Partner grouped navigation or metric ornament missing');
  await capture('partner-v3-interior-orders-desktop');
  await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Partner orders mobile overflow');
  await capture('partner-v3-interior-orders-mobile');await page.setViewportSize({width:1365,height:900});
  await partnerRows.first().locator('summary').click();
  if(await partnerRows.first().getByRole('button',{name:'View invoice',exact:true}).count()||await partnerRows.first().getByRole('button',{name:'Cancel order',exact:true}).count())throw Error('Partner gained restricted owner/customer actions');
  await page.locator('button[data-tab="onboarding"]').click();
  await page.locator("#tab-onboarding.active").waitFor({ state: "attached" });
  await page.locator('button[data-tab="products"]').click();
  await page.locator("#tab-products.active").waitFor({ state: "attached" });
  await page.locator("#tab-products .kpx-head-action").click({timeout:5000});
  await page.getByRole("button",{name:"Submit for review"}).waitFor({timeout:5000});
  await capture("partner-desktop-products");
  if (!(await page.locator("#tab-products").innerText()).includes("Product name")) {
    throw new Error("Partner product workspace is not reachable.");
  }

  partnerFixtureActive=false;orderFixtures=[];
  await page.clock.install();
  await page.goto(base + "/admin/", { waitUntil: "domcontentloaded" });
  if(await page.locator("#kpm-setup").count())throw Error("Public admin setup is still available");
  await signIn("admin");
  await reloadSection("superadmin","settings","dashboard");
  orderFixtures=[billingFixture];
  await page.locator('button[data-tab="orders"]').click();
  const adminOrder=page.locator('#tab-orders details').filter({hasText:'26121200001'});
  await adminOrder.locator('summary .kp-order-ref img.kp-order-photo-ready').waitFor({timeout:5000});
  if(!await adminOrder.locator('summary .kai-order-product').isVisible()||!await adminOrder.locator('summary .kai-order-payment').isVisible())throw Error('Admin order detail presentation missing');
  await page.locator('#tab-orders .kai-order-shortcuts button[data-status=delivered]').click();
  if(await page.locator('#tab-orders select[aria-label="Order status"]').inputValue()!=='delivered')throw Error('Quick status did not set real filter');
  await page.locator('#tab-orders .kai-order-shortcuts button[data-status=""]').click();
  if(!await adminOrder.locator('.kai-order-date-inline').isVisible())throw Error('Order date missing in enhanced row');
  await capture('superadmin-desktop-orders');
  const toolbar=await page.locator('#tab-orders .filters').evaluate(e=>{const a=e.querySelector('.kai-order-shortcuts').getBoundingClientRect(),b=e.querySelector('input[type=search]').getBoundingClientRect();return Math.abs(a.y-b.y)<20});if(!toolbar)throw Error('Original single-row Orders toolbar not restored');
  await page.locator('#tab-orders .kax-order-advanced summary').click();await page.locator('#tab-orders .kax-order-advanced').getByRole('button',{name:'Refresh',exact:true}).waitFor();await page.locator('#tab-orders .kax-order-advanced summary').click();
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Admin Orders interior mobile overflow');
  await capture('superadmin-mobile-orders');
  await page.setViewportSize({width:1365,height:900});
  await adminOrder.locator('summary').click({timeout:5000});
  await adminOrder.getByRole('button',{name:'View invoice',exact:true}).click();
  const adminPreview=page.locator('.kpm-billing-preview[open]');
  await adminPreview.getByRole('img',{name:'Invoice page 1 of 1'}).waitFor({timeout:8000});
  const adminInvoice=await Promise.all([page.waitForEvent('download',{timeout:8000}),adminPreview.getByRole('button',{name:'Download PDF',exact:true}).click()]).then(v=>v[0]);
  if(adminInvoice.suggestedFilename()!=='KPM-invoice-KPM_26-27_000001.pdf')throw Error('Admin invoice download filename incorrect');
  await adminPreview.getByRole('button',{name:'Back to orders'}).click();
  await adminPreview.waitFor({state:'detached'});
  orderFixtures=[];
  await page.locator('button[data-tab="dashboard"]').click();
  await page.locator('#kaxo-online').getByText('1',{exact:true}).waitFor({timeout:5000});
  await page.locator('#kaxo-administrators').getByText('2',{exact:true}).waitFor({timeout:5000});
  if(await page.locator('#kpi-delivered').isVisible()||await page.locator('#kpi-dispatched').isVisible())throw Error('Owner dashboard showing ordinary Admin KPIs');
  await page.locator('#kaxo-activity-list').getByText('fixture.updated',{exact:true}).waitFor({timeout:5000});
  await page.locator('#kaxo-team-list').getByRole('button',{name:/Synthetic dashboard admin/}).click();
  await page.locator('#admin-operation').getByText('Save access',{exact:true}).waitFor({timeout:5000});
  if(!(await page.locator('#admin-target').textContent()).includes('dashboard-fixture'))throw Error('Actual team role selection not wired');
  await page.locator('#admin-cancel').click();admins.pop();
  const ownerCacheRequests=[];const countOwnerReads=req=>{const u=req.url();if(req.method()==='GET'&&(u.includes('/api/auth/account/admins')||u.includes('login-monitor?section=live&role=admin')||u.includes('/portal/audit?limit=3')))ownerCacheRequests.push(u)};page.on('request',countOwnerReads);
  await page.locator('button[data-tab="dashboard"]').click();
  await page.locator('#kaxo-administrators').getByText('2',{exact:true}).waitFor({timeout:5000});
  await page.waitForTimeout(80);if(ownerCacheRequests.length)throw Error('Returning to same owner Dashboard refetched still-valid metrics');
  await page.locator('#kaxo-more').click();await page.locator('#tab-dashboard .kax-recent-advanced summary').click();
  await page.locator('#monitor-refresh').click();await page.locator('#kaxo-administrators').getByText('1',{exact:true}).waitFor({timeout:5000});
  await page.locator('#tab-dashboard .kax-recent-advanced summary').click();await page.locator('#kaxo-more').click();
  if(ownerCacheRequests.length!==3)throw Error('Explicit owner refresh did not refresh exactly three bounded metrics');page.off('request',countOwnerReads);
  await page.locator('#kaxo-more').click();
  await page.locator('#dashboard-order-rows').getByText(/monitor-/).waitFor({timeout:5000});
  if(await page.locator('#kpi-confirmed').textContent()!=='1'||await page.locator('#kpi-refund-pending').textContent()!=='1')throw Error('Incorrect dashboard data');
  await page.waitForFunction(()=>document.getElementById('monitor-state').textContent.startsWith('Updated '),null,{timeout:5000});
  await page.locator('#ka-chart.kaxo-line-chart svg[role=img]').waitFor({timeout:5000});
  if(await page.locator('[data-kai-chart=value]').getAttribute('aria-pressed')!=='true')throw Error('Owner Sales should be default');
  await page.locator('#ka-chart svg path[stroke-dasharray]').waitFor({state:'attached',timeout:5000});
  const sales=await page.locator('#ka-chart svg circle title').allTextContents();
  if(sales.length!==7||!sales.at(-1).includes('50')||!sales.at(-1).includes('25'))throw Error('True current/prior Sales points incorrect');
  if(!await page.locator('#ka-chart .kaxo-line-plot').evaluate(n=>n.getBoundingClientRect().width>n.parentElement.clientWidth*.7))throw Error('Owner Sales graph squeezed into legacy bar width');
  if(!await page.locator('.kaxo-summary-grid').evaluate(n=>getComputedStyle(n).display==='grid'&&n.children[0].getBoundingClientRect().width>n.children[1].getBoundingClientRect().width))throw Error('Owner activity/team grid mismatch');
  await page.locator('[data-kai-chart=orders]').click();
  if(await page.locator('#ka-chart .kax-prior-bar').count()!==7||await page.locator('#kax-prior-label').textContent()!=='Previous period')throw Error('Existing order comparison bars lost');
  const bars=await page.locator('#ka-chart b').allTextContents();
  if(bars.length!==7||bars.join('')!=='0000001')throw Error('Order chart lost current IST day or empty day');
  await page.locator('[data-kai-chart=value]').click();
  if(!await page.locator('#ka-chart.kaxo-line-chart svg').isVisible())throw Error('Owner Sales cannot be selected');
  if(await page.locator('#ka-returns').textContent()!=='0')throw Error('Chart measure reset return request data');
  await page.locator('[data-kai-chart=orders]').click();
  const beforeTick=monitorHits,beforePriorTick=priorMonitorHits;
  await page.locator('#dashboard-order-rows').getByText('monitor-'+beforeTick).waitFor({timeout:5000});
  await page.clock.fastForward(61000);
  await page.locator('#dashboard-order-rows').getByText('monitor-'+(beforeTick+1)).waitFor({timeout:5000});
  if(priorMonitorHits!==beforePriorTick)throw Error('Prior comparison refetched during minute refresh');
  await page.locator('#order-period').selectOption('month');
  await page.waitForFunction(()=>document.getElementById('monitor-state').textContent.startsWith('Updated '),null,{timeout:5000});
  await page.locator('#tab-dashboard .kax-recent-advanced summary').click();
  await page.locator('#dashboard-order-search').fill('absent');
  await page.locator('#dashboard-order-empty').waitFor({timeout:5000});
  await page.locator('#dashboard-order-search').fill('');
  await page.locator('#tab-dashboard .kax-recent-advanced summary').click();
  await page.locator('#dashboard-order-rows').getByText(/monitor-/).waitFor({timeout:5000});
  await page.locator('#kaxo-more').click();
  await page.locator('[data-kai-chart=value]').click();
  await visualTheme("superadmin");
  if(await page.locator('#kqm-staff-quicknav').isVisible())throw Error('Desktop mobile navigation leaked');
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>[...document.querySelectorAll('#kqm-staff-quicknav button')].map(b=>b.textContent.trim()).join('|')==='Home|Access|Monitor|Orders|KPM Care');
  const quick=page.locator('#kqm-staff-quicknav');await quick.waitFor();
  if(await quick.getByRole('button',{name:'Home'}).getAttribute('aria-current')!=='page')throw Error('Owner Home not active');
  if(await page.locator('.kax-header-role').innerText()!=='Super Admin')throw Error('Mobile identity is not actual owner');
  if(!await page.locator('.kax-header-role').isVisible()||!await page.locator('.ka-settings').isVisible()||!await page.locator('header').getByRole('button',{name:'Logout'}).isVisible())throw Error('Mobile auth/header controls lost');
  const gap=await page.evaluate(()=>{const bar=document.getElementById('kqm-staff-quicknav').getBoundingClientRect(),bubble=document.getElementById('kpm-support-launcher');return !bubble||bubble.hidden||getComputedStyle(bubble).display==='none'||bubble.getBoundingClientRect().bottom<=bar.top-5;});
  if(!gap)throw Error('Care launcher overlaps quick navigation');
  await capture('superadmin-mobile-quicknav');
  await quick.getByRole('button',{name:'Orders',exact:true}).click();await page.locator('#tab-orders.active').waitFor();
  if(await quick.getByRole('button',{name:'Orders'}).getAttribute('aria-current')!=='page')throw Error('Quick Orders did not activate the actual tab');
  await quick.getByRole('button',{name:'Home',exact:true}).click();await page.locator('#tab-dashboard.active').waitFor();
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Owner mobile quick bar overflow');
  await page.setViewportSize({width:1365,height:900});
  // Native selector, isolated browser-local cosmetic state, both original themes retained.
  async function checkStaffTheme(theme,sidebar,background){
    await page.locator('.ka-settings').click();
    const select=page.getByLabel('Workspace theme');
    if(await select.locator('option').count()!==6)throw Error('Staff theme choices missing');
    await select.selectOption(theme);
    await page.locator('button[data-tab="dashboard"]').click();
    const current=await page.evaluate(()=>({theme:document.body.dataset.kpmStaffTheme,sidebar:getComputedStyle(document.querySelector('.shell>aside')).backgroundColor,background:getComputedStyle(document.body).backgroundColor,currentRole:document.querySelector('#active-admin-role').textContent,classic:!document.body.classList.contains('kpm-v3-staff'),overflow:document.body.scrollWidth>innerWidth+1}));
    if(current.theme!==theme||current.sidebar!==sidebar||current.background!==background||current.classic!==(theme==='classic')||current.currentRole!=='KPM · Super Admin'||current.overflow)throw Error('Staff theme incorrect '+JSON.stringify(current));
    await capture('theme-'+theme+'-desktop');
  }
  await checkStaffTheme('classic','rgb(13, 56, 47)','rgb(244, 246, 243)');
  await page.locator('button[data-tab="products"]').click();
  await page.locator('#cat-name').waitFor({state:'visible',timeout:5000});
  if(await page.locator('.kai-catalogue-switch').isVisible())throw Error('Classic catalogue layout changed');
  await checkStaffTheme('midnight','rgb(23, 38, 56)','rgb(16, 27, 41)');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Midnight mobile overflow');
  await capture('theme-midnight-mobile');
  await page.setViewportSize({width:1365,height:900});
  await checkStaffTheme('blue','rgb(255, 255, 255)','rgb(237, 242, 248)');
  await checkStaffTheme('premium','rgb(255, 255, 255)','rgb(247, 245, 237)');
  await page.locator('.ka-settings').click();
  await page.getByLabel('Workspace theme').selectOption('custom');
  const customCode=page.getByLabel('Primary color (HEX code)');
  await customCode.fill('#QWERTY');
  if(await page.getByRole('button',{name:'Apply custom color'}).isEnabled())throw Error('Malformed custom color accepted');
  await customCode.fill('#FFFFFF');
  if(await page.getByRole('button',{name:'Apply custom color'}).isEnabled())throw Error('Unreadable custom color accepted');
  await page.getByLabel('Choose primary color').fill('#295a45');
  await page.getByRole('button',{name:'Apply custom color'}).click();
  await page.getByRole('button',{name:'Reset custom color'}).click();
  if(await customCode.inputValue()!=='#285D95')throw Error('Custom color reset failed');
  await customCode.fill('#163D67');
  await page.getByRole('button',{name:'Apply custom color'}).click();
  await capture('theme-custom-settings');
  await page.locator('button[data-tab="dashboard"]').click();
  if(await page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--g').trim())!=='#163D67')throw Error('Valid color not applied');
  await capture('theme-custom-desktop');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.body.dataset.kpmStaffTheme==='custom'&&document.body.style.getPropertyValue('--kpm-custom-primary')==='#163D67');
  await checkStaffTheme('v3','rgb(255, 255, 255)','rgb(245, 247, 245)');
  await capture("superadmin-desktop-dashboard");
  await page.setViewportSize({width:360,height:800});
  await capture("superadmin-mobile-dashboard");
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1||document.querySelector('.ka-period').clientWidth<290))throw Error('Admin mobile report controls are too narrow');
  await page.locator('.ka-tasks [data-go="payments"]').click();
  await page.locator('#tab-payments.active').waitFor();
  const review=page.locator('#tab-payments select[aria-label="Payment review"]');
  if(await review.inputValue()!=='review')throw Error('Payment shortcut lost its verification filter');
  await page.locator('.ka-menu').click();
  await page.locator('#ka-sections input').fill('dashboard');
  await page.locator('#ka-sections input').press('Enter');
  await page.locator('#ka-sections').waitFor({state:'hidden'});
  await page.locator('#tab-dashboard.active').waitFor();
  await page.setViewportSize({width:1365,height:900});
  orderFixtures=[billingFixture,{...billingFixture,id:'return-fixture',orderNumber:'26121200002',status:'return_requested',invoiceNumber:null,invoiceDate:null,returnReason:'Synthetic return'},{...billingFixture,id:'pending-fixture',orderNumber:'26121200003',status:'requested',payment:'pending',invoiceNumber:null,invoiceDate:null}];
  await page.locator('button[data-tab="delivery"]').click();
  await page.locator('#tab-delivery .kai-order-row').first().waitFor({timeout:5000});
  await page.locator('#tab-delivery .kxo-segment button[data-value=returns]').click();
  if(await page.locator('#tab-delivery .kai-order-row').count()!==1||!(await page.locator('#tab-delivery .kai-order-row').textContent()).includes('26121200002'))throw Error('Return queue group did not preserve actual filtered data');
  await page.locator('#tab-delivery .kxo-segment button[data-value=shipments]').click();
  if(await page.locator('#tab-delivery .kai-order-row').count()!==1||!(await page.locator('#tab-delivery .kai-order-row').textContent()).includes('26121200001'))throw Error('Shipment queue group did not preserve actual filtered data');
  await page.locator('#tab-delivery .kxo-segment button[data-value=""]').click();
  await capture('superadmin-desktop-delivery');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Delivery interior mobile overflow');
  await capture('superadmin-mobile-delivery');await page.setViewportSize({width:1365,height:900});
  await page.locator('button[data-tab="payments"]').click();
  await page.locator('#tab-payments .kai-order-row').first().waitFor({timeout:5000});
  await page.locator('#tab-payments .kxo-segment button[data-value=review]').click();
  if(await page.locator('#tab-payments .kai-order-row').count()!==1||!(await page.locator('#tab-payments .kai-order-row').textContent()).includes('26121200003'))throw Error('Payment verification quick group failed');
  if(await page.locator('#tab-payments select[aria-label="Payment review"]').inputValue()!=='review')throw Error('Pending verification selection lost original filter');
  await page.locator('#tab-payments .kxo-segment button[data-value=""]').click();
  await capture('superadmin-desktop-payments');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Payments interior mobile overflow');
  await capture('superadmin-mobile-payments');await page.setViewportSize({width:1365,height:900});
  orderFixtures=[];
  await page.locator('button[data-tab="users"]').click();
  await page.locator('#identity-admin-rows').getByText('You',{exact:true}).waitFor({timeout:5000});
  await capture("superadmin-desktop-users");
  if(await page.locator('#identity-admin-rows button').count())throw Error("Self deletion available");
  await page.locator('#kaf-create-open').click();await page.locator('#new-account-name').fill('Demo Admin');
  await page.locator('#new-account-email').fill('demo@example.test');
  await page.locator('#admin-username').fill('testmanager');
  await page.locator('#create-identity-account').click();
  await page.locator('#access-template').selectOption('support');
  if(await page.inputValue('#access-chat')!=='full'||await page.inputValue('#access-orders')!=='view'||await page.inputValue('#access-products')!=='none')throw Error('Incorrect support template');
  await page.locator('#admin-new-password').fill('Assigned-test-password-123');
  await page.locator('#admin-new-confirm').fill('Assigned-test-password-123');
  await page.locator('#admin-confirm-password').fill('Test-only-password-123');
  await page.locator('#admin-submit').click();
  await page.locator('#kpm-action-code').fill('123456',{timeout:5000});
  await page.getByRole('button',{name:'Verify and continue'}).click();
  await page.locator('#identity-admin-rows').getByText('testmanager',{exact:true}).waitFor({timeout:5000});
  if(await page.locator('.kaf-create-editor').getAttribute('open')!==null)await page.locator('.kaf-create-editor>summary').click();
  if(await page.locator('#admin-link').count())throw Error('Invitation link remains');
  await page.locator('#identity-admin-rows .kaf-row-actions>summary').click();await page.locator('#identity-admin-rows').getByText('Turn off email TFA').waitFor({timeout:5000});
  await page.locator('#identity-admin-rows').getByText('Custom access').click();
  if(await page.inputValue('#access-chat')!=='full')throw Error('Missing saved chat access');
  await page.locator('#access-chat').selectOption('view');
  await page.locator('#admin-confirm-password').fill('Test-only-password-123');
  await page.locator('#admin-submit').click();
  await page.locator('#admin-confirm').waitFor({state:'hidden',timeout:4000});
  if(admins[1].access.chat!=='view')throw Error('Access change was not sent');
  if(!(await page.locator('#identity-admin-rows .kaf-row-actions').getAttribute('open')!==null))await page.locator('#identity-admin-rows .kaf-row-actions>summary').click();await page.locator('#identity-admin-rows').getByText('Edit & set password').click();
  await page.locator('#admin-edit-username').fill('updatedmanager');
  await page.locator('#admin-new-password').fill('Updated-test-password-456');
  await page.locator('#admin-new-confirm').fill('Updated-test-password-456');
  await page.locator('#admin-confirm-password').fill('Test-only-password-123');
  await page.locator('#admin-submit').click();
  await page.locator('#identity-admin-rows').getByText('updatedmanager',{exact:true}).waitFor({timeout:5000});
  if(await page.locator('#identity-admin-rows .kaf-row-actions').getAttribute('open')===null)await page.locator('#identity-admin-rows .kaf-row-actions>summary').click();await page.locator('#identity-admin-rows').getByText('Delete admin').click({timeout:5000});
  await page.locator('#admin-confirm-password').fill('Test-only-password-123');
  await page.locator('#admin-submit').click();
  await page.locator('#identity-admin-rows').getByText('updatedmanager').waitFor({state:'detached',timeout:5000});
  await page.locator('#identity-admin-rows').getByText('You',{exact:true}).waitFor({timeout:5000});
  if(admins.length!==1)throw Error("Unexpected admin count");
  if(await page.locator('#identity-user-rows,#new-account-type').count())throw Error('Customer management remains in Users & roles');
  await page.locator('button[data-tab="customers"]').click();
  await page.locator('#customer-admin-rows').getByText(mockCustomer.name,{exact:true}).waitFor();
  if((await page.locator('#customer-admin-rows').innerText()).includes('Priya S.'))throw Error('Sample customer remains');
  await page.locator('#tab-customers .kxo-extra-toggle').click();await page.locator('#customer-admin-status').selectOption('active');
  await page.locator('#customer-admin-rows').getByText(mockCustomer.name,{exact:true}).waitFor();
  await capture('superadmin-desktop-customers');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Customer directory mobile overflow');
  await capture('superadmin-mobile-customers');await page.setViewportSize({width:1365,height:900});
  await page.locator('#customer-admin-status').selectOption('');
  await page.locator('#customer-admin-rows').getByText(mockCustomer.name,{exact:true}).waitFor();

  await page.locator('#customer-admin-rows').locator('.customer-admin-open').click();
  await page.locator('#customer-tfa').getByText('TFA reset').click({timeout:5000});
  await page.locator('#kpm-security-dialog').getByText(/real-test-user/).waitFor({timeout:5000});
  await page.locator('#kpm-security-dialog .kpm-login-secondary').click();
  await page.locator('#customer-admin-name').getByText(mockCustomer.name,{exact:true}).waitFor();
  if(await page.locator('#customer-admin-orders').innerText()!=='2')throw Error('Live order count missing');
  await page.locator('#customer-admin-delete').click();
  await page.locator('#customer-delete-cancel').click();
  if(customers.length!==1)throw Error('Cancel deleted account');
  await page.locator('#customer-admin-delete').click();
  await page.locator('#customer-delete-password').fill('Wrong-test-password-123');
  await page.locator('#customer-delete-submit').click();
  await page.locator('#customer-delete-error').getByText('Check your Super Admin password or sign in again.',{exact:true}).waitFor();
  if(customers.length!==1)throw Error('Wrong password deleted account');
  await page.locator('#customer-delete-password').fill('Test-only-password-123');
  await page.locator('#customer-delete-submit').click();
  await page.getByText('No customers registered yet.',{exact:true}).waitFor();
  if(customers.length!==0)throw Error('Customer deletion did not persist');

  if(await page.locator(".kpm-account-controls").count())throw Error("Floating account bar remains");
  await page.locator("header").getByRole("button",{name:"Logout",exact:true}).waitFor();
  await page.locator('button[data-tab="partners"]').click();
  await page.locator("#partner-list-rows .partner-open").waitFor({timeout:5000});
  await page.locator('#tab-partners .kxo-segment button[data-value=__pending]').click();
  await page.locator("#partner-list-rows .partner-open").waitFor({timeout:5000});
  await capture('superadmin-desktop-partners');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Partner directory mobile overflow');
  await capture('superadmin-mobile-partners');await page.setViewportSize({width:1365,height:900});
  await page.locator('#tab-partners .kxo-segment button[data-value=""]').click();
  await page.locator("#partner-list-rows .partner-open").click({timeout:5000});
  await page.locator("#partner-kyc-decision").selectOption("Verified");
  await page.locator("#partner-kyc-notes").fill("Checked test profile");
  page.once("dialog",d=>d.accept());
  await page.locator("#partner-save-kyc").click();
  await page.getByText("Review saved. Verified.",{exact:true}).waitFor({timeout:5000});
  await page.locator("#partner-refresh").click();
  await page.locator("#partner-list-rows .partner-open").click({timeout:5000});
  if(await page.locator("#partner-save-kyc").isEnabled()||await page.locator("#partner-kyc-notes").inputValue()!=="Checked test profile")throw Error("Partner decision did not persist");
  await page.locator('button[data-tab="reviews"]').click();
  await page.locator('#tab-reviews').getByText('Very fresh coconut').waitFor({timeout:5000});
  await page.locator('#tab-reviews .kai-rest-segment button[data-value=rejected]').click();
  if(await page.locator('#tab-reviews .kai-review-card').isVisible())throw Error('Review rejected filter failed');
  await page.locator('#tab-reviews .kai-rest-segment button[data-value=pending]').click();
  await page.locator('#tab-reviews .kai-review-card').waitFor({timeout:5000});
  await capture('superadmin-desktop-reviews');
  await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Review interior mobile overflow');
  await capture('superadmin-mobile-reviews');await page.setViewportSize({width:1365,height:900});

  await page.locator('#tab-reviews').getByRole('button',{name:'View photos (1)'}).click({timeout:5000});
  await page.locator('#tab-reviews .review-strip img').waitFor({timeout:5000});
  await page.locator('#tab-reviews').getByRole('button',{name:'Approve',exact:true}).click();
  await page.locator('#tab-reviews').getByText(/5 \/ 5 · approved/).waitFor({timeout:5000});
  await page.locator('button[data-tab="loyalty"]').click();
  await page.locator('#tab-loyalty .kai-reward-card').getByText('20 points',{exact:true}).waitFor({timeout:5000});
  if(!await page.locator('.kxp-reward-card .kxp-reward-open').isVisible())throw Error('Owner loyalty profile entry missing');
  await page.locator('#tab-loyalty .kai-rest-filter input').fill('nonexistent');
  if(await page.locator('#tab-loyalty .kai-reward-card').isVisible())throw Error('Loyalty search failed');
  await page.locator('#tab-loyalty .kai-rest-filter input').fill('customer');
  await page.locator('#tab-loyalty .kai-reward-card').waitFor({timeout:5000});
  await capture('superadmin-desktop-loyalty');
  await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Loyalty interior mobile overflow');
  await capture('superadmin-mobile-loyalty');await page.setViewportSize({width:1365,height:900});
  await page.locator('button[data-tab="campaigns"]').click();
  const promo=page.locator('#tab-campaigns .promo-form');
  await page.locator('#tab-campaigns .kai-campaign-card').getByText('Synthetic offer',{exact:true}).waitFor({timeout:5000});
  await page.locator('#tab-campaigns .kai-rest-segment button[data-value=banner]').click();
  if(await page.locator('#tab-campaigns .kai-campaign-card').isVisible())throw Error('Promotion type filter failed');
  await page.locator('#tab-campaigns .kai-rest-segment button[data-value=offer]').click();
  const separateCard=page.locator('#tab-campaigns .kxp-promo-card');
  if(await separateCard.locator('.kxp-promo-extra').isVisible())throw Error('Campaign actions must be collapsed by default');
  await separateCard.locator('.kxp-promo-actions').getByRole('button',{name:'More',exact:true}).click();
  await separateCard.locator('.kxp-promo-extra').getByRole('button',{name:'Mark archived',exact:true}).waitFor({timeout:5000});
  await separateCard.locator('.kxp-promo-actions').getByRole('button',{name:'More',exact:true}).click();
  if(!await page.locator('#tab-campaigns .kai-rest-filter .kxp-campaign-refresh').isVisible())throw Error('Campaign refresh lost when moving toolbar');

  if(await promo.isVisible()||!await page.locator('#kxp-promotion-create').isVisible())throw Error('Promotion editor should open on demand');
  await capture('superadmin-desktop-campaigns');
  await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Promotions mobile overflow');
  await capture('superadmin-mobile-campaigns');await page.setViewportSize({width:1365,height:900});

  await page.locator('#kxp-promotion-create').click();await promo.locator('select').first().selectOption('announcement',{timeout:5000});
  await promo.getByLabel('Title').fill('Weekend special');
  await promo.locator('textarea').fill('Fresh today');
  await promo.locator('[name=startDate]').fill('2027-01-10');
  await promo.locator('[name=endDate]').fill('2027-01-09');
  if(await promo.evaluate(f=>f.checkValidity()))throw Error('Reversed schedule accepted');
  await promo.locator('[name=endDate]').fill('2027-01-12');
  await promo.locator('select').last().selectOption('variant');
  await promo.locator('[data-theme=ocean]').click();
  await promo.locator('input[type=file]').setInputFiles({name:'announcement.jpg',mimeType:'image/jpeg',buffer:customImage});
  await promo.locator('img').waitFor({timeout:5000});
  await Promise.all([page.waitForResponse(r=>r.url().endsWith('/portal/campaigns')&&r.request().method()==='POST',{timeout:5000}),promo.locator('button[type=submit]').click()]);
  await page.locator('#tab-campaigns .promo-form textarea').waitFor({state:'attached',timeout:5000});
  if(postedPromotion?.startDate!=='2027-01-10'||postedPromotion?.endDate!=='2027-01-12'||postedPromotion?.variantId!=='variant'||postedPromotion?.theme!=='ocean'||postedPromotion.kind!=='announcement'||!postedPromotion.image?.startsWith('/9j/'))throw Error('Campaign publish data missing');
  await page.locator('button[data-tab="whatsapp"]').click();
  if(await page.locator('#wa-send-message').isEnabled())throw Error('WhatsApp sending must remain disabled');
  await capture('superadmin-desktop-whatsapp');
  await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('WhatsApp mobile overflow');
  await capture('superadmin-mobile-whatsapp');await page.setViewportSize({width:1365,height:900});
  const priorReportFixtures=orderFixtures;orderFixtures=[billingFixture,{...billingFixture,id:'report-pending',orderNumber:'26121200999',status:'requested',payment:'pending',invoiceNumber:null}];
  await page.locator('button[data-tab="reports"]').click();
  await page.locator('#tab-reports .kaf-report-kpis').waitFor({timeout:5000});
  await page.locator('#tab-reports .kaf-line-chart').waitFor({timeout:5000});
  if(await page.locator('#tab-reports .kaf-kpi').count()!==4||await page.locator('#tab-reports .kaf-stage').count()<4)throw Error('Report V3 KPI and lifecycle hierarchy missing');
  await page.locator('#tab-reports .kaf-chart-controls').getByRole('button',{name:'Orders'}).click();if(await page.locator('#tab-reports .kaf-chart-controls').getByRole('button',{name:'Orders'}).getAttribute('aria-pressed')!=='true')throw Error('Report chart measure did not switch');
  await page.locator('#tab-reports').getByRole('button',{name:'Export CSV',exact:true}).waitFor();
  await capture('superadmin-desktop-reports');
  await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Reports mobile overflow');
  await capture('superadmin-mobile-reports');await page.setViewportSize({width:1365,height:900});orderFixtures=priorReportFixtures;
  await page.locator('button[data-tab="audit"]').click();
  await page.locator('#tab-audit .kaf-audit-record').getByText('fixture.updated',{exact:true}).waitFor({timeout:5000});
  await page.locator('#tab-audit .kaf-audit-search input').fill('absent');if(await page.locator('#tab-audit .kaf-audit-record').isVisible())throw Error('Audit search did not filter');
  await page.locator('#tab-audit .kaf-audit-search input').fill('fixture');await page.locator('#tab-audit .kaf-audit-record').waitFor();
  await capture('superadmin-desktop-audit');await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Audit mobile overflow');await capture('superadmin-mobile-audit');await page.setViewportSize({width:1365,height:900});
  await page.locator('#login-monitor-nav').click({timeout:5000});
  await page.locator('#lm-state').getByText(/^Updated/).waitFor({timeout:5000});
  await page.locator('.kaf-monitor-tabs').getByRole('button',{name:'Audit activity'}).click();
  await page.locator('#lm-body').getByText('synthetic_audit',{exact:true}).waitFor({timeout:5000});
  await page.locator('.kaf-monitor-tabs').getByRole('button',{name:'Live sessions'}).click();
  await page.locator('#lm-total').getByText('1',{exact:true}).waitFor({timeout:5000});
  await capture('superadmin-desktop-login-monitor');await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Login monitor mobile overflow');await capture('superadmin-mobile-login-monitor');await page.setViewportSize({width:1365,height:900});
  await page.locator('button[data-tab="users"]').click();await page.locator('#identity-admin-rows').getByText('You',{exact:true}).waitFor({timeout:5000});
  await page.locator('#kaf-create-open').click();if(await page.locator('.kaf-create-editor').getAttribute('open')===null)throw Error('Create editor did not open');await page.locator('.kaf-create-editor>summary').click();
  await capture('superadmin-desktop-users-final');await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Users mobile overflow');await capture('superadmin-mobile-users-final');await page.setViewportSize({width:1365,height:900});
  await page.locator('button[data-tab="settings"]').click();await page.locator('#billing-profile').waitFor({state:'attached',timeout:5000});
  await capture('superadmin-desktop-settings-final');await page.setViewportSize({width:390,height:844});if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Settings mobile overflow');await capture('superadmin-mobile-settings-final');await page.setViewportSize({width:1365,height:900});
  await page.locator('button[data-tab="products"]').click();
  await page.locator("#tab-products.active").waitFor({ state: "attached" });
  if (!(await page.locator("#tab-products").innerText()).toLowerCase().includes("categor")) {
    throw new Error("Admin products and categories workspace is not reachable.");
  }

  await page.locator('#cat-items').getByText(/No KPM products/).waitFor({timeout:5000});
  // Public planned discovery records stay separate from actual inventory and have no mutation controls.
  let plannedPublicHits=0;
  await page.route(apiBase+'/planned-products?**',route=>{
    plannedPublicHits++;
    if(route.request().headers().authorization)throw Error('Public planned fetch sent credentials');
    return route.fulfill({headers:storeHeaders,json:{data:[{id:'planned-12345678-1234-1234-1234-123456789abc',name:'Public planned fixture',categoryName:'Naturals',availability:'not_yet_available',priceMinor:null,stockQuantity:null},{id:'planned-12345678-1234-1234-1234-123456789abd',name:'Invalid priced fixture',categoryName:'Naturals',availability:'not_yet_available',priceMinor:100,stockQuantity:null}]}});
  });
  if(!await page.locator('#cat-refresh').isVisible())await page.locator('.kxo-catalogue-advanced .kxo-extra-toggle').click();
  await page.locator('#cat-refresh').click();
  await page.locator('#cat-planned-items').getByText('Public planned fixture',{exact:true}).waitFor({timeout:5000});
  if(await page.locator('#cat-planned-items tr').count()!==1||await page.locator('#cat-planned-items button').count()||!(await page.locator('#cat-planned-items').innerText()).includes('Not yet available'))throw Error('Planned inventory separation failed');
  await page.locator('#cat-filter').selectOption('planned');
  if(await page.locator('#cat-items').isVisible())throw Error('Planned-only filter showed inventory');
  await page.locator('#cat-search').fill('absent');if(await page.locator('#cat-planned-items tr').count())throw Error('Planned search not applied');
  await page.locator('#cat-search').fill('');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Planned catalogue mobile overflow');
  await page.locator('#cat-planned-items').getByText('Public planned fixture',{exact:true}).waitFor();
  await page.setViewportSize({width:1365,height:900});
  await page.locator('#cat-filter').selectOption('published');if(await page.locator('#cat-planned-panel').isVisible())throw Error('Live inventory filter showed planned');
  await page.locator('#cat-filter').selectOption('');

  await page.locator('[data-kai-catalogue=categories]').click();
  await page.locator('.kxo-category-add').click();await page.locator('#cat-name').fill('Test group');
  const sample=await page.locator('#cat-name').screenshot();
  await page.locator('#category-image').setInputFiles({name:'category.png',mimeType:'image/png',buffer:sample});
  await page.locator('#cat-form img').waitFor({timeout:5000});
  await page.locator('#cat-form button').filter({hasText:'Add category'}).click();
  await page.locator('#cat-groups').getByText('Test group').waitFor({timeout:5000});
  if(!groups[0].image?.startsWith('/9j/'))throw Error('Category attachment missing');
  await page.locator('#cat-groups').getByRole('button',{name:'Edit'}).click();
  await page.getByRole('textbox',{name:'Category name',exact:true}).fill('Renamed group');
  await page.locator('#cat-groups').getByRole('button',{name:'Save'}).click();
  await page.locator('#cat-groups').getByText('Renamed group').waitFor({timeout:5000});
  await checkCategoryImage('#cat-groups img[src$="21-kpm-naturals.webp"]');
  await capture('superadmin-desktop-categories');
  await page.locator('[data-kai-catalogue=submissions]').click();
  const submission=page.locator('.kxp-submission-card');await submission.getByText('Synthetic listing for review').waitFor({timeout:5000});
  await submission.getByRole('button',{name:'Review',exact:true}).click();
  if(!await submission.getByRole('button',{name:'Mark published',exact:true}).isVisible()||!await submission.getByRole('button',{name:'Mark rejected',exact:true}).isVisible())throw Error('Submission review actions lost');
  await page.locator('[data-kai-catalogue=products]').click();
  await page.locator('#tab-products a[href="products/add/"]').click();
  await page.locator('#name').fill('New listing',{timeout:5000});
  await page.locator('#category').selectOption('naturals',{timeout:5000});
  for(const [id,value] of Object.entries({price:'12.50',mrp:'15',stock:'5',description:'Example for testing'}))await page.locator('#'+id).fill(value);
  await page.getByRole('button',{name:'Publish product'}).click();
  await page.waitForURL('**/admin/#tab-products',{timeout:10000});
  await page.locator('#tab-products.active').waitFor({state:'attached',timeout:5000});
  // The editor redirects back to the catalogue; explicitly refresh after the
  // auth session has been restored so the assertion checks the persisted API record.
  await page.locator('.kxo-catalogue-advanced .kxo-extra-toggle').first().click();await page.locator('#cat-refresh').click();
  await page.locator('#cat-items').getByText('New listing',{exact:true}).waitFor({timeout:10000});
  await page.locator('#cat-items .kai-product-status:visible').filter({hasText:'Live'}).waitFor({timeout:10000});
  await page.locator('#cat-items .kai-product-fallback').waitFor({timeout:5000});
  await capture('superadmin-desktop-products');
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Admin product interior mobile overflow');
  await capture('superadmin-mobile-products');
  await page.setViewportSize({width:1365,height:900});
  await page.locator('#cat-items').getByRole('button',{name:'Edit'}).click();
  await page.getByRole('button',{name:'Save changes',exact:true}).waitFor({timeout:6000});
  if(await page.locator('#name').inputValue()!=='New listing'||await page.locator('#price').inputValue()!=='12.50')throw Error('Product details missing');
  await page.locator('#name').fill('Updated product');
  await page.locator('#price').fill('13.25');
  await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await page.locator('#cat-items').getByText('Updated product').waitFor({timeout:6000});
  await page.locator('#cat-items').getByText('₹13.25').waitFor({timeout:5000});
  for(const [action,expected] of [['Remove','Removed'],['Publish','Live'],['Delete','No KPM products']]){
    await page.locator('#cat-items .kxo-row-toggle').click();
    page.once('dialog',d=>d.accept());
    await page.locator('#cat-items').getByRole('button',{name:action,exact:true}).click();
    await page.locator('#cat-items').getByText(expected).filter({visible:true}).waitFor({timeout:5000});
  }

  await page.locator('button[data-tab="settings"]').click();
  if(await page.locator('.kaf-billing-editor').getAttribute('open')===null)await page.locator('.kaf-billing-editor>summary').click();await page.locator('#bill-email').fill('accounts@example.test');
  await page.locator('#bill-gstin').fill('33ABCDE1234F1Z5');
  await page.locator('#bill-tax').fill('5');
  await page.getByRole('button',{name:'Save invoice details'}).click();
  await page.locator('#billing-status').filter({hasText:'Saved.'}).waitFor({timeout:5000});
  await page.getByText('Open Invoice Studio',{exact:true}).click();
  await page.locator('#invoice-register-draft').waitFor({state:'visible'});
  if(!await page.locator('#invoice-studio').isVisible())await page.locator('#invoice-register-draft').click();
  await page.locator('#pv-contact').filter({hasText:'accounts@example.test'}).waitFor({timeout:5000});
  if(await page.locator('#gstin').inputValue()!=='33ABCDE1234F1Z5')throw Error('GSTIN was not filled');
  await page.locator('#price').fill('200');
  if(!(await page.locator('#pv-total').innerText()).includes('210.00'))throw Error('Invoice rate was not applied');
  if(await page.locator('#design').inputValue()!=='reference')throw Error('Reference invoice not selected');
  await page.locator('#packing').fill('30');
  await page.locator('#courier').fill('10');
  await page.locator('#discount').fill('20');
  await page.locator('#buyerphone').fill('9000000000');
  await page.locator('#buyeremail').fill('buyer@example.test');
  await page.locator('#paymentstatus').selectOption('Awaiting payment');
  await page.locator('#itemphoto').setInputFiles({name:'item.jpg',mimeType:'image/jpeg',buffer:customImage});
  await page.locator('#pv-itemphoto').waitFor({state:'visible'});
  await page.locator('#refresh').click();
  if(!(await page.locator('#pv-total').innerText()).includes('229.00'))throw Error('Reference invoice fees, GST or discount incorrect');
  await page.locator('#add-line').click();
  await page.locator('#extra-items [data-key=name]').fill('Coconut oil');
  await page.locator('#extra-items [data-key=qty]').fill('2');
  await page.locator('#extra-items [data-key=price]').fill('50');
  await page.locator('#refresh').click();
  if(await page.locator('#pv-lines tr').count()!==2||!(await page.locator('#pv-total').innerText()).includes('334.00'))throw Error('Multiple invoice items not calculated correctly');
  await page.locator('#extra-items button').click();

  if(!(await page.locator('#pv-buyer').innerText()).includes('buyer@example.test')||!(await page.locator('#pv-payment').innerText()).includes('Awaiting payment'))throw Error('Reference invoice contact or payment status missing');

  await page.locator('#kind').selectOption('partner');
  if(await page.locator('#gstin').inputValue()||await page.locator('#pv-contact').innerText())throw Error('Partner template retained KPM details');
  // A saved GSTIN can be cleared without changing other invoice defaults.
  await page.goto(base+'/admin/#tab-settings',{waitUntil:'domcontentloaded'});
  if(await page.locator('.kaf-billing-editor').getAttribute('open')===null)await page.locator('.kaf-billing-editor>summary').click();await page.locator('#billing-status').filter({hasText:'Shared settings loaded'}).waitFor({timeout:5000});
  const gstin=page.locator('#bill-gstin');
  await gstin.fill('short');
  if(await gstin.evaluate(field=>field.checkValidity()))throw Error('Invalid GSTIN accepted');
  await gstin.fill('');
  await page.getByRole('button',{name:'Save invoice details'}).click();
  await page.locator('#billing-status').filter({hasText:'Saved.'}).waitFor({timeout:5000});
  await page.getByText('Open Invoice Studio',{exact:true}).click();
  await page.locator('#invoice-register-draft').waitFor({state:'visible'});
  if(!await page.locator('#invoice-studio').isVisible())await page.locator('#invoice-register-draft').click();
  await page.locator('#pv-contact').filter({hasText:'accounts@example.test'}).waitFor({timeout:5000});
  if(await page.locator('#gstin').inputValue()||await page.locator('#tax').inputValue()!=='5')throw Error('Optional GSTIN was not cleared independently');
  await page.locator('#buyergst').fill('   ');
  await page.locator('#refresh').click();
  if((await page.locator('#pv-gst').innerText())!=='GSTIN: NA'||await page.locator('#pv-buyergst').innerText())throw Error('Missing GSTIN availability or fabricated buyer GSTIN');
  await page.goto(base+'/admin/',{waitUntil:'domcontentloaded'});
  await page.getByRole("button",{name:"Logout",exact:true}).waitFor({timeout:7000});

  // A refresh restores the verified admin session; logout returns to the gate.
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Logout",exact:true}).waitFor();
  await page.getByRole("button",{name:"Logout",exact:true}).click();
  await page.locator("#kpm-login-gate").waitFor({state:"visible"});

  // Ordinary administrators can view customers but cannot delete them.
  customers=[mockCustomer];
  await signIn("admin","ordinary-admin");
  await reloadSection("admin","products","dashboard");
  await page.locator('button[data-tab="dashboard"]').click();
  await page.locator('#monitor-categories').getByText('1',{exact:true}).waitFor({timeout:5000});
  await visualTheme("admin");
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>[...document.querySelectorAll('#kqm-staff-quicknav button')].map(b=>b.textContent.trim()).join('|')==='Home|Orders|Products|Delivery|KPM Care');
  if(await page.locator('#kqm-staff-quicknav [data-kqm-dest=users],#kqm-staff-quicknav [data-kqm-dest=login-monitor]').count())throw Error('Regular Admin got owner quick links');
  if(await page.locator('.kax-header-role').innerText()!=='Admin'||!await page.locator('.kax-header-role').isVisible())throw Error('Admin mobile identity not actual role');
  const visibleKpis=await page.locator('#order-kpis .stat:visible').evaluateAll(rows=>rows.map(n=>({label:n.querySelector('small').textContent,caption:n.querySelector('em').textContent,icon:getComputedStyle(n.querySelector('svg')).display!=='none',shown:getComputedStyle(n.querySelector('em')).display!=='none'})));
  if(visibleKpis.length!==4||visibleKpis.some(k=>!k.icon||!k.shown||!k.caption)||!visibleKpis.some(k=>k.label==='Delivered')||!visibleKpis.some(k=>k.label==='Dispatched'))throw Error('Original ordinary Admin KPI icons/captions or real role-specific metrics lost');

  await capture('admin-mobile-quicknav');
  await page.setViewportSize({width:1365,height:900});
  if(await page.locator("#kaxo-online").isVisible()||await page.locator("#kaxo-team-list").isVisible()||await page.locator("#ka-chart.kaxo-line-chart").count())throw Error("Ordinary Admin dashboard altered");
  if(await page.evaluate(()=>document.body.dataset.kpmStaffTheme)!=='v3')throw Error('Super Admin preference leaked into Admin');
  await page.locator('.ka-settings').click();
  const adminTheme=page.getByLabel('Workspace theme');
  await adminTheme.focus();await adminTheme.press('Home');await adminTheme.press('ArrowDown');
  if(await adminTheme.inputValue()!=='classic')throw Error('Keyboard theme selection unavailable');
  await adminTheme.selectOption('premium');
  await page.locator('button[data-tab="dashboard"]').click();
  if(await page.evaluate(()=>document.body.dataset.kpmVisualRole)!=='admin')throw Error('Theme modified Admin authorization identity');
  await capture('theme-admin-premium-desktop');
  await page.locator('.ka-settings').click();await adminTheme.selectOption('v3');
  await page.locator('button[data-tab="dashboard"]').click();
  await capture("admin-desktop-dashboard");
  await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error("Admin v3 dashboard overflows mobile");
  await capture("admin-mobile-dashboard");
  await page.setViewportSize({width:1365,height:900});
  await page.locator('button[data-tab="products"]').click();
  await page.locator('[data-kai-catalogue=categories]').click();
  await page.locator('#cat-groups').getByText('Renamed group').waitFor({timeout:5000});
  await page.locator('[data-kai-catalogue=products]').click();
  await page.locator('#tab-products a[href="products/planned/"]:not(#cat-planned-manage)').waitFor({state:"attached"});
  await capture("admin-desktop-products");
  await page.locator('button[data-tab="customers"]').click();
  await page.locator('#customer-admin-rows').getByText(mockCustomer.name,{exact:true}).waitFor();
  if(await page.locator('.customer-delete-action').count())throw Error('Ordinary admin has customer delete action');
  await page.locator('#customer-admin-rows').locator('.customer-admin-open').click();
  if(await page.locator('#customer-tfa button').count())throw Error("Unauthorized TFA buttons");
  if(await page.locator('#customer-admin-delete').isVisible())throw Error('Ordinary admin has profile delete action');
  await page.locator('button[data-tab="reports"]').click();
  await page.locator('#tab-reports .kaf-report-kpis').waitFor({timeout:5000});
  await capture('admin-desktop-reports');await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Admin reports mobile overflow');
  await capture('admin-mobile-reports');await page.setViewportSize({width:1365,height:900});
  await page.locator('button[data-tab="settings"]').click();await page.locator('.kaf-settings-grid').waitFor();
  await capture('admin-desktop-settings');await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Admin settings mobile overflow');
  await capture('admin-mobile-settings');await page.setViewportSize({width:1365,height:900});
  // Synthetic server-granted live-only monitor rights; no owner/export/security
  // action is implicitly granted by the new row presentation.
  allowOrdinaryMonitor=true;await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#login-monitor-nav').waitFor({timeout:5000});
  await page.locator('#login-monitor-nav').click();
  await page.locator('#lm-state').getByText(/^Updated/).waitFor({timeout:5000});
  if(await page.locator('.kaf-monitor-tabs button').count()!==1||await page.locator('#lm-export').isVisible()||await page.locator('#lm-body').getByRole('button',{name:'Force logout'}).count())throw Error('Admin gained unavailable monitor permissions');
  await capture('admin-desktop-login-monitor');await page.setViewportSize({width:390,height:844});
  if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error('Admin login monitor mobile overflow');
  await capture('admin-mobile-login-monitor');await page.setViewportSize({width:1365,height:900});allowOrdinaryMonitor=false;
  await page.locator('button[data-tab="users"]').click();
  if(await page.locator('#create-identity-panel').isVisible()||await page.locator('#kaf-create-open').isVisible())throw Error('Ordinary admin can create administrators');

  sessions.get('a'.repeat(64)).access={dashboard:'full',settings:'full',products:'view'};
  await page.goto(base+'/admin/#products');await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#cat-planned-items').getByText('Public planned fixture',{exact:true}).waitFor({timeout:5000});
  if(await page.locator('#cat-planned-manage').isVisible()||await page.locator('#cat-planned-panel button').count())throw Error('View-only Admin gained planned editing');
  const beforeDeniedPlanned=plannedPublicHits;
  // Simulate permissions narrowed by server, then direct URL of now-denied tab.
  sessions.get('a'.repeat(64)).access={dashboard:'full',settings:'full',users:'none',audit:'none',orders:'none',delivery:'none',products:'none',chat:'none',payments:'none',offers:'none',customers:'none',partners:'none',whatsapp:'none',reviews:'none',loyalty:'none',reports:'none',crm:'none',integrations:'none',invoices:'none'};
  await page.goto(base+'/admin/#users');await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#kpm-login-gate').waitFor({state:'detached',timeout:5000});
  await page.locator('button[data-tab="dashboard"].active').waitFor({timeout:5000});
  if(await page.locator('button[data-tab="users"]').isVisible()||await page.evaluate(()=>location.hash==='#users'))throw Error('Denied active tab was restored');
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>[...document.querySelectorAll('#kqm-staff-quicknav button')].map(b=>b.textContent.trim()).join('|')==='Home|Settings');
  if(await page.locator('#kqm-staff-quicknav [data-kqm-dest=users],#kqm-staff-quicknav [data-kqm-dest=login-monitor],#kqm-staff-quicknav [data-kqm-dest=support]').count())throw Error('Denied quick routes not removed');
  if(await page.locator('#cat-planned-panel').isVisible()||plannedPublicHits!==beforeDeniedPlanned)throw Error('Denied Admin requested planned listings');
  await capture('restricted-admin-mobile-quicknav');
  await page.setViewportSize({width:1365,height:900});
  await page.getByRole("button",{name:"Logout",exact:true}).click();
  if(await page.evaluate(()=>location.hash))throw Error('Logout retained old active section');
  await page.locator("#kpm-login-gate").waitFor({state:"visible"});

  await page.route("https://api.postalpincode.in/pincode/600001", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([{ Status: "Success", PostOffice: [{ Name: "Chennai GPO", District: "Chennai", State: "Tamil Nadu" }] }])
  }));
  await page.evaluate(() => sessionStorage.setItem("kpm-bag", JSON.stringify([{ id: "TEST-1", title: "Fresh Coconut", price: 30, seller: "KPM Naturals", qty: 1 }])));
  const checkoutResponse = await page.goto(base + "/customer/checkout/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("domcontentloaded");
  const pinCount = await page.locator("#delivery-pin").count();
  if (!checkoutResponse || checkoutResponse.status() >= 400 || pinCount !== 1) {
    const diagnostic = await page.locator("body").innerText().catch(() => "body unavailable");
    throw new Error("Checkout PIN field missing. URL=" + page.url() + "; title=" + await page.title() + "; status=" + checkoutResponse?.status() + "; matching fields=" + pinCount + "; body=" + diagnostic.slice(0, 1200));
  }
  await page.locator("#delivery-pin").waitFor({ state: "visible", timeout: 5000 });
  await page.context().grantPermissions(['geolocation'],{origin:base});
  await page.context().setGeolocation({latitude:13.09,longitude:80.28});
  await page.route('https://api.bigdatacloud.net/data/reverse-geocode-client**',route=>route.fulfill({
    headers:{'access-control-allow-origin':base},json:{countryCode:'IN',postcode:'600001',locality:'Chennai GPO',city:'Chennai'}
  }));
  await page.getByRole('button',{name:'Use my location'}).click();
  await page.getByText("PIN code found", { exact: false }).waitFor({ timeout: 5000 });
  if(await page.locator('#delivery-pin').inputValue()!=='600001'||await page.locator('#delivery-village').inputValue()!=='Chennai GPO')throw Error('Location lookup did not select the matching PIN and area.');
  await page.locator('#delivery-pin').fill('');
  await page.locator("#delivery-pin").fill("600001");
  await page.getByText("PIN code found", { exact: false }).waitFor({ state: "visible", timeout: 5000 });
  if (await page.locator("#delivery-state").inputValue() !== "Tamil Nadu") throw new Error("PIN lookup did not populate State.");
  if (await page.locator("#delivery-district").inputValue() !== "Chennai") throw new Error("PIN lookup did not populate District.");
  await page.locator("#delivery-village").selectOption("__manual__");
  if (!(await page.locator("#delivery-village-manual").isVisible())) throw new Error("Manual post-office entry fallback did not open.");

  await page.locator('#delivery-village-manual').fill('Test PO');
  for(const [field,value] of Object.entries({name:'Test',mobile:'9000000000',address:'Street'}))await page.locator('[name="'+field+'"]').fill(value);
  await page.locator('#fee-info').getByText(/Packing .*2.90/).waitFor({timeout:5000});
  await page.locator('#rewards-balance').getByText('20 points available').waitFor({timeout:5000});
  await page.locator('#redeem-rewards').check();
  if(!(await page.locator('#fee-info').innerText()).includes('22.90'))throw Error('Reward discount missing from checkout total');
  await page.locator('#method [value="upi"]').check();
  if(!await page.getByText('UPI',{exact:true}).first().isVisible())throw Error('Missing UPI choice');
  if(!await page.locator('#method [value="netbanking"]').isDisabled())throw Error('Unconfigured NetBanking offered');
  await page.locator('#place-order').click();
  await page.locator('#upi-form canvas').waitFor({timeout:5000});
  const uri=new URL(await page.locator('#open-app').getAttribute('href'));
  if(uri.searchParams.get('am')!=='22.90'||uri.searchParams.get('pa')!=='test@bank')throw Error('Incorrect UPI recipient or amount');
  if(!await page.locator('#upi-form time').isVisible())throw Error('UPI timer missing');
  await page.locator('#upi-form [name=reference]').fill('123456789000');
  await page.locator('#upi-form button').click();
  await page.locator('#confirmation:not([hidden])').waitFor({timeout:6000});
  if(!(await page.locator('#confirmation').innerText()).includes('Submitted for manual verification'))throw Error('Manual payment falsely marked verified');
  if(await page.locator('#checkout-form').isVisible())throw Error('Submitted payment still shows checkout form');
  await page.getByRole('link',{name:'My orders',exact:true}).last().click();
  await page.waitForURL('**/customer/#orders',{timeout:6000});
  if(submitted?.paymentMethod!=='upi'||submitted.checkoutVersion!==2||submitted.redeemRewards!==true||submitted.fee!==1290||submitted?.delivery?.village!=='Test PO'||submitted.items[0].expectedPrice!==3000||!submitted.requestKey)throw Error('Checkout submission missing');
  if(await page.evaluate(()=>sessionStorage.getItem('kpm-bag')))throw Error('Submitted bag not cleared');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/", "/customer/", "/customer/login/", "/customer/checkout/", "/partner/", "/admin/"]) {
    await page.goto(base + route, { waitUntil: "domcontentloaded" });
    if(route==="/customer/"){
      await page.locator("#kpm-login-gate").waitFor({state:"detached",timeout:5000});
      if(await page.evaluate(()=>document.body.scrollWidth>innerWidth+1))throw Error("Customer layout overflows mobile viewport");
    }
    if (errors.length) throw new Error("Mobile browser JavaScript error on " + route + ": " + errors.join(" | "));
  }
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  await page.locator('.product .rating-point').filter({hasText:'5.0'}).first().waitFor({timeout:5000});
  await page.locator('.product .open').first().click({timeout:5000});
  await page.locator('#inside .reviews').getByText(/Very fresh coconut/).waitFor({timeout:5000});
  await page.locator('#inside .detailArt .rating-point').filter({hasText:'5.0'}).waitFor({timeout:5000});
  const photo=page.locator('#inside .reviews .review-strip img');
  await photo.scrollIntoViewIfNeeded({timeout:5000});
  await photo.evaluate(img=>img.decode());
  await photo.click();
  console.log("Browser smoke tests passed: " + routes.length + " routes, homepage catalogue/cart, WhatsApp deep link, PIN lookup/manual fallback, and mobile page loads.");
} finally {
  await browser.close();
}
