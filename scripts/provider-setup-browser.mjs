import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.KPM_PROVIDER_TEST_BASE||'http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true,...(process.env.KPM_CHROMIUM?{executablePath:process.env.KPM_CHROMIUM}:{}),args:['--no-sandbox']});
try{
 for(const width of [1280,360]){
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.addInitScript(()=>{window.testUser={id:'owner-fixture-a',role:'admin',superAdmin:true};window.requests=[];});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==base)return route.abort();
   if(u.pathname.endsWith('/assets/kpm-login.js')){
    return route.fulfill({contentType:'text/javascript',body:`
    window.KPMAuth={getUser:()=>window.testUser,request:async(path,opts={})=>{window.requests.push([path,opts.method]);if(path.endsWith('/checkout-config'))return {ok:true,json:async()=>({data:{gateway:'sandbox',upi:'fixture@example',bank:{account:'fixture-only'}}})};if(path.endsWith('/whatsapp'))return {ok:true,json:async()=>({data:{api:false,webhook:false}})};return {ok:true,json:async()=>({data:[]})};},profileTFA:()=>{},drawQR:()=>{},logout:()=>{}};
    window.changeUser=u=>{window.testUser=null;dispatchEvent(new Event('kpm-signed-out'));window.testUser=u;if(u)dispatchEvent(new Event('kpm-signed-in'));};
    dispatchEvent(new Event('kpm-signed-in'));
    `});
   }return route.continue();
  });
  const go=path=>page.goto(base+path,{waitUntil:'domcontentloaded'});
  await go('/admin/integrations/');
  await page.locator('#provider-integrations').waitFor({state:'visible'});
  await page.locator('[data-provider-config=facebook]').click();
  await page.locator('#app-owner').fill('Fixture business');
  await page.locator('#app-client').fill('1234567890');
  await page.locator('#save-app').click();
  assert.match(await page.locator('#app-feedback').textContent(),/No connection made/);
  await page.locator('[data-provider-config=instagram]').click();
  assert.equal(await page.locator('#app-client').inputValue(),'');
  await page.locator('[data-provider-config=facebook]').click();
  assert.equal(await page.locator('#app-client').inputValue(),'1234567890');
  await page.locator('#app-client').fill('secret-token-that-must-not-save');
  await page.locator('#save-app').click();
  assert.match(await page.locator('#app-feedback').textContent(),/PUBLIC identifier/);
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('kpm-setup-v2:')).length),1);
  await page.evaluate(()=>changeUser({id:'owner-fixture-b',role:'admin',superAdmin:true}));
  await page.locator('[data-provider-config=facebook]').click();
  assert.equal(await page.locator('#app-client').inputValue(),'');
  await page.locator('[data-provider-guide=googleforms]').click();
  assert.match(await page.locator('#guide-demo').textContent(),/No form submitted/);
  assert.equal(await page.evaluate(()=>requests.length),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>changeUser({id:'admin-view',role:'admin',superAdmin:false,access:{integrations:'view'}}));
  await page.locator('[data-provider-guide=google]').click();
  assert(await page.locator('#save-app').isDisabled());
  assert.equal(await page.locator('#payment-setup-card').isVisible(),false);
  await page.evaluate(()=>changeUser({id:'admin-none',role:'admin',superAdmin:false,access:{integrations:'none'}}));
  assert.equal(await page.locator('#provider-integrations').isVisible(),false);
  await go('/admin/payments/gateway/');
  await page.locator('#payment-setup').waitFor({state:'visible'});
  await page.locator('#payment-mode').selectOption('cashfree_sandbox');
  await page.locator('#payment-preview').click();
  assert.match(await page.locator('#payment-demo').textContent(),/No redirect, gateway order, charge/);
  await page.locator('#payment-provider-account').fill('Fixture merchant');
  await page.locator('#payment-save').click();
  assert.match(await page.locator('#payment-feedback').textContent(),/No payment activation/);
  assert.equal(await page.evaluate(()=>requests.length),0);
  await page.locator('#payment-check-server').click();
  await page.getByText(/Sandbox configuration reported/).waitFor();
  assert.deepEqual(await page.evaluate(()=>requests),[['/api/commerce/portal/checkout-config','GET']]);
  assert(!((await page.locator('#payment-server-status').textContent()).includes('fixture@example')));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>changeUser({id:'regular-admin',role:'admin',superAdmin:false,access:{payments:'full'}}));
  assert.equal(await page.locator('#payment-setup').isVisible(),false);
  await page.evaluate(()=>changeUser({id:'different-owner',role:'admin',superAdmin:true}));
  assert.equal(await page.locator('#payment-provider-account').inputValue(),'');
  assert.equal(await page.locator('#payment-mode').inputValue(),'manual');
  // Verify exact existing admin WhatsApp entry point. All API calls remain mocked.
  await go('/admin/#whatsapp');
  await page.locator('#wa-setup-feedback').waitFor({state:'visible'});
  assert(await page.locator('#wa-send-message').isDisabled());
  const before=await page.evaluate(()=>requests.length);
  await page.locator('#wa-waba-id').fill('123456789');
  await page.locator('#wa-phone-id').fill('987654321');
  await page.locator('#wa-display-name').fill('Fixture business');
  await page.locator('#wa-phone-number').fill('+919111111111');
  await page.locator('#wa-save-config').click();
  assert.match(await page.locator('#wa-setup-feedback').textContent(),/No Meta connection or message sent/);
  await page.locator('#wa-preview-demo').click();
  assert.match(await page.locator('#wa-demo-output').textContent(),/does not send messages/);
  assert.equal(await page.evaluate(()=>requests.slice(0).filter(([p,m])=>p.endsWith('/whatsapp')||m==='POST').length),0);
  await page.evaluate(()=>changeUser({id:'different-owner',role:'admin',superAdmin:true}));
  assert.equal(await page.locator('#wa-waba-id').inputValue(),'');
  assert(await page.locator('#wa-send-message').isDisabled());
  await page.close();console.log('Provider setup browser passed '+width+'px: account isolation, permission guard, drafts, demo only, read-only server status.');
 }
}finally{await browser.close();}
