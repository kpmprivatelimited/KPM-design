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
  if (await page.locator(".product").count() !== 8) throw new Error("Expected eight KPM catalogue products on the storefront.");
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

  // Exercise the existing partner/admin navigation, not just their page loads.
  await page.goto(base + "/partner/", { waitUntil: "domcontentloaded" });
  await page.locator("#kpm-preview-open").click();
  await page.locator('button[data-tab="onboarding"]').click();
  await page.locator("#tab-onboarding.active").waitFor({ state: "attached" });
  await page.locator('button[data-tab="products"]').click();
  await page.locator("#tab-products.active").waitFor({ state: "attached" });
  if (!(await page.locator("#tab-products").innerText()).includes("Add product")) {
    throw new Error("Partner product workspace is not reachable.");
  }

  await page.goto(base + "/admin/", { waitUntil: "domcontentloaded" });
  await page.locator("#kpm-preview-open").click();
  await page.locator('button[data-tab="products"]').click();
  await page.locator("#tab-products.active").waitFor({ state: "attached" });
  if (!(await page.locator("#tab-products").innerText()).toLowerCase().includes("categor")) {
    throw new Error("Admin products and categories workspace is not reachable.");
  }

  await page.goto(base + "/admin/index.html",{waitUntil:"domcontentloaded"});
  if(!((await page.locator("#kpm-live-open").getAttribute("href")).endsWith("/commerce/?role=admin")))throw new Error("Explicit admin link routes to incorrect role.");
  if(await page.locator("#kpm-login-gate input[type=password]").count())throw new Error("Preview asks for real credentials.");
  await page.goto(base + "/commerce/?role=customer",{waitUntil:"domcontentloaded"});
  if(await page.locator('.nav a[href="?role=admin"], .nav a[href="?role=partner"]').count())throw new Error("Customer commerce exposes staff navigation.");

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
