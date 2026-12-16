import { chromium } from "playwright";
import { previewAssets } from "./build-preview-ui.mjs";

const base = process.env.KPM_TEST_BASE || "http://127.0.0.1:4173/KPM-design";
const routes = [
  "/", "/customer/", "/customer/login/", "/customer/checkout/",
  "/partner/", "/partner/invoices/", "/admin/", "/admin/audit-logs/",
  "/admin/crm/", "/admin/integrations/", "/admin/invoices/",
  "/admin/payments/gateway/", "/admin/products/add/",
  "/commerce/?role=customer", "/about/", "/contact/", "/faq/", "/privacy/", "/terms/", "/shipping/"
];
const browser = await chromium.launch({ headless: true, ...(process.env.KPM_CHROMIUM ? {executablePath:process.env.KPM_CHROMIUM} : {}) });
const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
const errors = [];
// Test-only API interception: no live account, password or email is used.
const accountPrefix = "https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/auth/account/";
const sessions = new Map();
const apiBase=accountPrefix.split('/auth/')[0];
let groups=[],listings=[],monitorHits=0;
await page.route(apiBase+'/commerce/monitor**',route=>{
 const req=route.request(),headers={'access-control-allow-origin':base,'access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'authorization'};
 if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
 if(sessions.get(req.headers().authorization?.slice(7))?.role!=='admin')return route.fulfill({status:403,headers,json:{}});
 const query=new URL(req.url()).searchParams;
 monitorHits++;
 return route.fulfill({headers,json:{catalogue:{categories:groups.length,drafts:0,live:listings.length},next:null,
 items:[{id:'monitor-'+monitorHits,day:query.get('to'),status:'accepted',amount:5000,currency:'INR',customer:'Example',shipments:[],refunds:[{id:'case',status:'pending',amount:500}]}]}});
});
await page.route(apiBase+'/products**',route=>route.fulfill({headers:{'access-control-allow-origin':base},json:{data:[{id:'one',name:'Fresh Coconut',ownershipType:'kpm',category:{id:'naturals',name:'Naturals'},variants:[{id:'variant',priceMinor:3000,stockQuantity:10}]}]}}));
await page.route(apiBase+'/commerce/catalogue**',route=>{
 const req=route.request(),method=req.method(),path=new URL(req.url()).pathname;
 const headers={'access-control-allow-origin':base,'access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'content-type,authorization'};
 if(method==='OPTIONS')return route.fulfill({status:204,headers});
 if(sessions.get(req.headers().authorization?.slice(7))?.role!=='admin')return route.fulfill({status:403,headers,json:{}});
 if(method==='POST'&&path.endsWith('/categories'))groups.push({name:req.postDataJSON().name,id:'group',active:1,used:0});
 if(method==='POST'&&path.endsWith('/products'))listings.push({...req.postDataJSON(),id:'item'});
 if(method==='GET'&&path.endsWith('/products/item'))return route.fulfill({headers,json:{...listings[0],revision:'demo'}});
 if(method==='PATCH'){
   const data=req.postDataJSON();
   if(path.endsWith('/categories/group'))groups[0].name=data.name;
   else if(data.revision)Object.assign(listings[0],data);
   else listings[0].status=data.active?'published':'archived';
 }
 if(method==='DELETE')listings=[];
 return route.fulfill({headers,json:{products:listings,categories:groups}});
});
const admins=[{id:"root",username:"kpm",name:"KPM",email:"owner@example.test",status:"active",self:true,superAdmin:true}];
let pendingRole = null,pendingUsername=null;
const mockCustomer={id:'22222222-2222-4222-8222-222222222222',name:'Registered Test Customer',username:'real-test-user',email:'customer@example.test',phone:null,status:'active',created_at:'2026-12-01 12:00:00',orders:2,cancelled:1,last_login:1797336000};
let customers=[mockCustomer];
const applicant={id:'12345678-1234-4000-8000-000000000000',name:'Test seller',full_name:'Test Partner',username:'test-seller',email:'seller@example.test',status:'submitted'};
await page.route(accountPrefix + "**", async route => {
  const req = route.request(), path = req.url().slice(accountPrefix.length);
  const headers = {"access-control-allow-origin":base,"access-control-allow-methods":"GET, POST, PATCH, DELETE, OPTIONS","access-control-allow-headers":"content-type, authorization"};
  const json = (status, body) => route.fulfill({status,headers,contentType:"application/json",body:JSON.stringify(body)});
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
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
      admins.push({id:"test-id",username,email,name,status:"active",superAdmin:false});
      return json(201,{ok:true});
    }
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
async function signIn(role,username="test-"+role){
  await page.locator("#kpm-login-gate").waitFor({state:"visible"});
  if(!await page.locator("#kpm-login-gate").innerText().then(t=>t.includes(role.toUpperCase()+" PORTAL")))throw new Error("Unexpected login portal role");
  if(await page.locator('#kpm-login-gate input[type="checkbox"]').count())throw Error('Unexpected login checkbox');
  await page.locator("#kpm-username").fill(username);
  await page.locator("#kpm-password").fill("Incorrect-password-123");
  await page.getByRole("button",{name:"Log in",exact:true}).click();
  await page.getByText("Incorrect details or verification code.",{exact:false}).waitFor();
  await page.locator("#kpm-password").fill("Test-only-password-123");
  await page.getByRole("button",{name:"Log in",exact:true}).click();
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

page.on("pageerror", error => errors.push(error.stack || error.message));
// External integrations and images are intentionally not exercised by local smoke tests.
await page.route("**/*",route=>route.request().url().startsWith(base+"/")?route.continue():route.abort());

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
  if (await page.locator(".category-strip-compact").count() !== 1 || await page.locator(".category-button").count() !== 7) throw new Error("Compact seven-button category strip is missing.");
  await page.locator(".product").first().waitFor({timeout:5000});
  if(await page.locator(".product").count()!==1)throw Error("Storefront must reflect API listings only");
  if (await page.locator(".product-filter").count() < 1) throw new Error("Product category filters are missing.");
  const copra=page.locator(".product").filter({hasText:"Copra · per kg"});
  if(!await copra.locator(".add").isDisabled())throw new Error("Unpriced Copra is purchasable.");
  await copra.locator(".product-details-link").click();
  if(!await page.locator(".detail-add").isDisabled())throw new Error("Unpriced detail allows bag addition.");
  await page.locator(".detail-close").click();
  await page.locator("#product-sort").selectOption("price-low");
  if(!await page.locator(".product").last().filter({hasText:"Copra"}).count())throw new Error("Unpriced product sorted as cheapest.");
  await page.locator("#product-sort").selectOption("featured");
  if(await page.locator(".product").first().getAttribute("data-source-index")!=="0")throw new Error("Featured order did not restore.");
  await page.locator(".add").first().click();
  if ((await page.locator("#cart-count").innerText()).trim() !== "1") throw new Error("Add-to-bag did not update cart count.");
  await page.locator(".cart-drawer").waitFor({ state: "visible" });
  if (!(await page.locator(".cart-drawer").innerText()).includes("Fresh Coconut")) throw new Error("Added product is missing from the cart drawer.");
  await page.evaluate(()=>{for(let i=0;i<110;i++){document.querySelector('.cart-controls button:last-child').click();}});
  if((await page.locator("#cart-count").innerText()).trim()!=="100"||!await page.locator(".cart-controls button:last-child").isDisabled())throw new Error("Bag quantity exceeded its limit.");
  await page.locator(".cart-continue").click();
  await page.locator(".cart-drawer").waitFor({ state: "detached" });

  await page.goto(base + "/admin/#whatsapp", { waitUntil: "domcontentloaded" });
  await page.locator("#tab-whatsapp.active").waitFor({ state: "attached" });

  await page.goto(base+"/customer/",{waitUntil:"domcontentloaded"});
  await signIn("customer");
  // Exercise the existing partner/admin navigation, not just their page loads.
  await page.goto(base + "/partner/", { waitUntil: "domcontentloaded" });
  await signIn("partner");
  await page.locator('button[data-tab="onboarding"]').click();
  await page.locator("#tab-onboarding.active").waitFor({ state: "attached" });
  await page.locator('button[data-tab="products"]').click();
  await page.locator("#tab-products.active").waitFor({ state: "attached" });
  if (!(await page.locator("#tab-products").innerText()).includes("Add product")) {
    throw new Error("Partner product workspace is not reachable.");
  }

  await page.clock.install();
  await page.goto(base + "/admin/", { waitUntil: "domcontentloaded" });

  if(await page.locator("#kpm-setup").count())throw Error("Public admin setup is still available");
  await signIn("admin");
  await page.locator('button[data-tab="dashboard"]').click();
  await page.locator('#dashboard-order-rows').getByText(/monitor-/).waitFor({timeout:5000});
  if(await page.locator('#kpi-confirmed').textContent()!=='1'||await page.locator('#kpi-refund-pending').textContent()!=='1')throw Error('Incorrect dashboard data');
  await page.waitForFunction(()=>document.getElementById('monitor-state').textContent.startsWith('Updated '),null,{timeout:5000});
  const beforeTick=monitorHits;
  await page.locator('#dashboard-order-rows').getByText('monitor-'+beforeTick).waitFor({timeout:5000});
  await page.clock.fastForward(61000);
  await page.locator('#dashboard-order-rows').getByText('monitor-'+(beforeTick+1)).waitFor({timeout:5000});
  await page.locator('#order-period').selectOption('month');
  await page.waitForFunction(()=>document.getElementById('monitor-state').textContent.startsWith('Updated '),null,{timeout:5000});
  await page.locator('#dashboard-order-search').fill('absent');
  await page.locator('#dashboard-order-empty').waitFor({timeout:5000});
  await page.locator('#dashboard-order-search').fill('');
  await page.locator('#dashboard-order-rows').getByText(/monitor-/).waitFor({timeout:5000});
  await page.locator('button[data-tab="users"]').click();
  await page.locator('#identity-admin-rows').getByText('You',{exact:true}).waitFor({timeout:5000});
  if(await page.locator('#identity-admin-rows button').count())throw Error("Self deletion available");
  await page.locator('#new-account-name').fill('Demo Admin');
  await page.locator('#new-account-email').fill('demo@example.test');
  await page.locator('#admin-username').fill('testmanager');
  await page.locator('#create-identity-account').click();
  await page.locator('#admin-new-password').fill('Assigned-test-password-123');
  await page.locator('#admin-new-confirm').fill('Assigned-test-password-123');
  await page.locator('#admin-confirm-password').fill('Test-only-password-123');
  await page.locator('#admin-submit').click();
  await page.locator('#kpm-action-code').fill('123456',{timeout:5000});
  await page.getByRole('button',{name:'Verify and continue'}).click();
  await page.locator('#identity-admin-rows').getByText('testmanager',{exact:true}).waitFor({timeout:5000});
  if(await page.locator('#admin-link').count())throw Error('Invitation link remains');
  await page.locator('#identity-admin-rows').getByText('Turn off email TFA').waitFor({timeout:5000});
  await page.locator('#identity-admin-rows').getByText('Edit & set password').click();
  await page.locator('#admin-edit-username').fill('updatedmanager');
  await page.locator('#admin-new-password').fill('Updated-test-password-456');
  await page.locator('#admin-new-confirm').fill('Updated-test-password-456');
  await page.locator('#admin-confirm-password').fill('Test-only-password-123');
  await page.locator('#admin-submit').click();
  await page.locator('#identity-admin-rows').getByText('updatedmanager',{exact:true}).waitFor({timeout:5000});
  await page.locator('#identity-admin-rows').getByText('Delete admin').click({timeout:5000});
  await page.locator('#admin-confirm-password').fill('Test-only-password-123');
  await page.locator('#admin-submit').click();
  await page.locator('#identity-admin-rows').getByText('updatedmanager').waitFor({state:'detached',timeout:5000});
  await page.locator('#identity-admin-rows').getByText('You',{exact:true}).waitFor({timeout:5000});
  if(admins.length!==1)throw Error("Unexpected admin count");
  if(await page.locator('#identity-user-rows,#new-account-type').count())throw Error('Customer management remains in Users & roles');
  await page.locator('button[data-tab="customers"]').click();
  await page.locator('#customer-admin-rows').getByText(mockCustomer.name,{exact:true}).waitFor();
  if((await page.locator('#customer-admin-rows').innerText()).includes('Priya S.'))throw Error('Sample customer remains');
  await page.locator('#customer-admin-rows').getByText('View details',{exact:true}).click();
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
  await page.locator("#partner-list-rows .partner-open").click({timeout:5000});
  await page.locator("#partner-kyc-decision").selectOption("Verified");
  await page.locator("#partner-kyc-notes").fill("Checked test profile");
  page.once("dialog",d=>d.accept());
  await page.locator("#partner-save-kyc").click();
  await page.getByText("Review saved. Verified.",{exact:true}).waitFor({timeout:5000});
  await page.locator("#partner-refresh").click();
  await page.locator("#partner-list-rows .partner-open").click({timeout:5000});
  if(await page.locator("#partner-save-kyc").isEnabled()||await page.locator("#partner-kyc-notes").inputValue()!=="Checked test profile")throw Error("Partner decision did not persist");

  await page.locator('button[data-tab="products"]').click();
  await page.locator("#tab-products.active").waitFor({ state: "attached" });
  if (!(await page.locator("#tab-products").innerText()).toLowerCase().includes("categor")) {
    throw new Error("Admin products and categories workspace is not reachable.");
  }

  await page.locator('#cat-items').getByText(/No KPM products/).waitFor({timeout:5000});
  await page.locator('#cat-name').fill('Test group');
  await page.locator('#cat-form button').click();
  await page.locator('#cat-groups').getByText('Test group').waitFor({timeout:5000});
  await page.locator('#cat-groups').getByRole('button',{name:'Edit'}).click();
  await page.getByRole('textbox',{name:'Category name',exact:true}).fill('Renamed group');
  await page.locator('#cat-groups').getByRole('button',{name:'Save'}).click();
  await page.locator('#cat-groups').getByText('Renamed group').waitFor({timeout:5000});
  await page.locator('#tab-products a').click();
  await page.locator('#name').fill('New listing',{timeout:5000});
  await page.locator('#category').selectOption('group',{timeout:5000});

  for(const [id,value] of Object.entries({
    price:'12.50',
    mrp:'15',
    stock:'5',
    description:'Example for testing'
  })) {
    await page.locator('#'+id).fill(value);
  }

  await page.getByRole('button',{name:'Publish product'}).click();
  await page.locator('#cat-items').getByText('Live',{exact:true}).waitFor({timeout:6000});
  await page.locator('#cat-items').getByRole('button',{name:'Edit'}).click();
  await page.getByRole('button',{name:'Save changes',exact:true}).waitFor({timeout:6000});

  if(await page.locator('#name').inputValue()!=='New listing'||await page.locator('#price').inputValue()!=='12.50')
    throw Error('Product details missing');

  await page.locator('#name').fill('Updated product');
  await page.locator('#price').fill('13.25');
  await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await page.locator('#cat-items').getByText('Updated product').waitFor({timeout:6000});
  await page.locator('#cat-items').getByText('₹13.25').waitFor({timeout:5000});

  for(const [action,expected] of [
    ['Remove','Removed'],
    ['Publish','Live'],
    ['Delete','No KPM products']
  ]){
    page.once('dialog',d=>d.accept());
    await page.locator('#cat-items').getByRole('button',{name:action,exact:true}).click();
    await page.locator('#cat-items').getByText(expected).waitFor({timeout:5000});
  }

  // Verify admin session restoration and logout.
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Logout",exact:true}).waitFor();
  await page.getByRole("button",{name:"Logout",exact:true}).click();
  await page.locator("#kpm-login-gate").waitFor({state:"visible"});

  // Verify ordinary Admin permissions.
  customers=[mockCustomer];
  await signIn("admin","ordinary-admin");
  await page.locator('button[data-tab="dashboard"]').click();
  await page.locator('#monitor-categories').getByText('1',{exact:true}).waitFor({timeout:5000});
  await page.locator('button[data-tab="products"]').click();
  await page.locator('#cat-groups').getByText('Renamed group').waitFor({timeout:5000});
  await page.locator('button[data-tab="customers"]').click();
  await page.locator('#customer-admin-rows').getByText(mockCustomer.name,{exact:true}).waitFor();

  if(await page.locator('.customer-delete-action').count())
    throw Error('Ordinary admin has customer delete action');

  await page.locator('#customer-admin-rows').getByText('View details',{exact:true}).click();

  if(await page.locator('#customer-tfa button').count())
    throw Error("Unauthorized TFA buttons");

  if(await page.locator('#customer-admin-delete').isVisible())
    throw Error('Ordinary admin has profile delete action');

  await page.locator('button[data-tab="users"]').click();

  if(await page.locator('#create-identity-panel').isVisible())
    throw Error('Ordinary admin can create administrators');

  await page.getByRole("button",{name:"Logout",exact:true}).click();
  await page.locator("#kpm-login-gate").waitFor({state:"visible"});

  // Verify customer portal does not expose staff navigation.
  await page.goto(base + "/commerce/?role=customer",{waitUntil:"domcontentloaded"});

  if(await page.locator('.nav a[href="?role=admin"], .nav a[href="?role=partner"]').count())
    throw new Error("Customer commerce exposes staff navigation.");
  await page.route("https://api.postalpincode.in/pincode/600001", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([{ Status: "Success", PostOffice: [{ Name: "Chennai GPO", District: "Chennai", State: "Tamil Nadu" }] }])
  }));
  await page.evaluate(() => sessionStorage.setItem("kpm-checkout-preview", JSON.stringify([{ id: "TEST-1", title: "Fresh Coconut", price: 30, seller: "KPM Naturals", qty: 1 }])));
  const checkoutResponse = await page.goto(base + "/customer/checkout/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("domcontentloaded");
  const pinCount = await page.locator("#delivery-pin").count();
  if (!checkoutResponse || checkoutResponse.status() >= 400 || pinCount !== 1) {
    const diagnostic = await page.locator("body").innerText().catch(() => "body unavailable");
    throw new Error("Checkout PIN field missing. URL=" + page.url() + "; title=" + await page.title() + "; status=" + checkoutResponse?.status() + "; matching fields=" + pinCount + "; body=" + diagnostic.slice(0, 1200));
  }
  await page.locator("#delivery-pin").waitFor({ state: "visible", timeout: 5000 });
  await page.locator("#delivery-pin").fill("600001");
  await page.getByText("PIN code found", { exact: false }).waitFor({ state: "visible", timeout: 5000 });
  if (await page.locator("#delivery-state").inputValue() !== "Tamil Nadu") throw new Error("PIN lookup did not populate State.");
  if (await page.locator("#delivery-district").inputValue() !== "Chennai") throw new Error("PIN lookup did not populate District.");
  await page.locator("#delivery-village").selectOption("__manual__");
  if (!(await page.locator("#delivery-village-manual").isVisible())) throw new Error("Manual post-office entry fallback did not open.");

  // Corrupt local preview state must not produce negative/invalid totals.
  await page.evaluate(()=>sessionStorage.setItem("kpm-checkout-preview",JSON.stringify([{title:"Invalid",price:-20,qty:1},{title:"Fraction",price:30,qty:0.5},{title:"Unpriced",price:null,qty:1}])));
  await page.reload({waitUntil:"domcontentloaded"});
  if(!await page.locator("#empty-state").isVisible())throw new Error("Invalid bag values were accepted.");
  await page.evaluate(()=>sessionStorage.setItem("kpm-checkout-preview",JSON.stringify([{title:"Fresh Coconut",price:30,qty:1}])));
  // Secure workspace service tabs use a fake API; no actual OTP, payment, or call is initiated.
  const sentMessages=[];
  await page.route("https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/**",async route=>{
    const url=new URL(route.request().url()),path=url.pathname,method=route.request().method(),body=route.request().postDataJSON?.()||{};
    let data={data:[]};
    if(path==="/api/auth/otp/request")data={challengeId:"test-challenge",expiresInSeconds:300};
    else if(path==="/api/auth/otp/verify")data={token:"1".repeat(64),user:{role:"customer"},expiresInSeconds:3600};
    else if(path==="/api/services/status")data={manualUpi:true,support:true,offers:true,reviews:true};
    else if(path==="/api/services/payments")data={merchantUpi:"example@bank",merchantName:"KPM Test",data:[{orderId:"test-order",orderStatus:"accepted",amountMinor:500}]};
    else if(path==="/api/services/offers")data={data:[{title:"Test discount",discountPercent:10,productId:"p1",endsAt:"2027-01-01T00:00:00Z"}]};
    else if(path==="/api/services/support/threads")data={data:[{id:"test-thread",customerId:"test-customer"}]};
    else if(path.endsWith("/messages")&&method==="POST"){sentMessages.push(body);data={id:"test-msg"};}
    else if(path.endsWith("/messages"))data={data:sentMessages.map((x,i)=>({seq:i+1,id:"test-msg",text:x.text,senderRole:"customer",attachmentName:x.attachment?.name}))};
    else if(path.endsWith("/calls"))data={call:null};
    await route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"authorization,content-type","access-control-allow-methods":"GET,POST,PATCH,OPTIONS"},body:JSON.stringify(data)});
  });
  await page.goto(base+"/commerce/?role=customer",{waitUntil:"domcontentloaded"});
  await page.locator("#email").fill("example@example.test");
  await page.locator("#email-form button").click();
  await page.locator("#code").fill("123456");
  await page.locator("#verify-form button[type=submit]").click();
  await page.getByRole("button",{name:"Payments",exact:true}).click();
  await page.getByText("UPI ID: example@bank").waitFor();
  const upiLink=await page.getByRole("link",{name:"Open UPI payment app"}).getAttribute("href");
  if(!upiLink.includes("am=5.00"))throw new Error("UPI amount does not match server order.");
  await page.getByRole("button",{name:"Offers",exact:true}).click();
  await page.getByText("Test discount").waitFor();
  await page.getByRole("button",{name:"Support",exact:true}).click();
  await page.getByRole("textbox",{name:"Support message"}).fill("Test support message");
  await page.getByRole("button",{name:"Send message"}).click();
  await page.getByText("Test support message",{exact:true}).waitFor();
  if(sentMessages.length!==1)throw new Error("Support send did not call the backend.");
  await page.locator("#logout").click();
  await page.locator("#login").waitFor({state:"visible"});
  if(await page.locator("#services").innerText())throw new Error("Private service content remained after logout.");

  // Exercise the original admin design using simulated authenticated server records.
  const preview=previewAssets(),host=new URL(base).origin;
  await page.route(host+"/preview/**",async route=>{
    const asset=preview[new URL(route.request().url()).pathname];
    if(asset)await route.fulfill({status:200,contentType:asset.type,body:asset.body});else await route.abort();
  });
  await page.route(host+"/api/**",async route=>{
    const path=new URL(route.request().url()).pathname;let data={data:[]};
    if(path==="/api/auth/staff/request")data={challengeId:"test-admin-challenge",expiresInSeconds:300};
    if(path==="/api/auth/staff/verify")data={token:"2".repeat(64),user:{role:"admin"},expiresInSeconds:3600};
    if(path==="/api/commerce/orders")data={data:[{id:"admin-test-order",createdAt:new Date().toISOString(),status:"accepted",totalMinor:49900,items:[{name:"Test coconut",quantity:1}]}]};
    if(path==="/api/services/status")data={manualUpi:true,support:true,offers:true,reviews:true};
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(data)});
  });
  await page.goto(host+"/preview/admin/",{waitUntil:"domcontentloaded"});
  if(await page.locator("#workspace").isVisible())throw new Error("Admin design visible before sign-in.");
  await page.locator("#email").fill("admin@example.test");
  await page.locator("#email-form button").click();
  await page.locator("#code").fill("123456");
  await page.locator("#authenticator").fill("123456");
  await page.locator("#verify-form button[type=submit]").click();
  await page.getByText("admin-test-order",{exact:true}).waitFor();
  if((await page.locator("#kpi-orders").innerText())!=="1")throw new Error("Admin KPI did not use server orders.");
  await page.locator('[data-tab="payments"]').click();
  await page.getByText("Manual UPI payment verification",{exact:true}).waitFor();
  await page.locator('[data-tab="partners"]').click();
  await page.locator("#unavailable").waitFor({state:"visible"});
  await page.locator("#logout").click();
  await page.locator("#login").waitFor({state:"visible"});
  if((await page.locator("#dashboard-order-rows").innerText()).includes("admin-test-order"))throw new Error("Admin order retained after sign out.");
  if(errors.length)throw new Error(errors.join(" | "));

  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/", "/customer/login/", "/customer/checkout/", "/partner/", "/admin/"]) {
    await page.goto(base + route, { waitUntil: "domcontentloaded" });
    if (errors.length) throw new Error("Mobile browser JavaScript error on " + route + ": " + errors.join(" | "));
  }
  console.log("Browser smoke tests passed: " + routes.length + " routes, homepage catalogue/cart, price/quantity limits, portal navigation, PIN lookup/manual fallback, invalid bag storage and mobile page loads.");
} finally {
  await browser.close();
}
