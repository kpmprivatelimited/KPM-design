import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base='http://127.0.0.1:4173';
const routes=['/','/about/','/contact/','/faq/','/privacy/','/shipping/','/terms/','/commerce/','/customer/','/customer/checkout/','/partner/','/partner/invoices/','/admin/','/admin/crm/','/admin/integrations/','/admin/invoices/','/admin/products/add/'];
const protectedRoutes=routes.filter(r=>/^\/(admin|customer|partner)\//.test(r));
const browser=await chromium.launch({headless:true});
try{
  // No traffic to production: verify the actual local route markup and loaded images.
  for(const reducedMotion of ['no-preference','reduce']){
    const context=await browser.newContext({viewport:{width:1365,height:900},reducedMotion,serviceWorkers:'block'});
    await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    const page=await context.newPage();
    const failures=[];
    page.on('response',response=>{if(response.url().includes('kpm-brand-')&&!response.ok())failures.push(response.url());});
    for(const route of routes){
      await page.goto(base+route,{waitUntil:'domcontentloaded'});
      const regular=page.locator('.kpm-brand-lockup img').first();
      await regular.waitFor({state:'attached'});
      const src=reducedMotion==='reduce'?'kpm-brand-static.svg':'kpm-brand-animated.svg';
      await regular.evaluate(img=>img.decode());
      const loaded=await regular.evaluate(img=>({src:img.currentSrc,width:img.naturalWidth}));
      assert.ok(loaded.width>0&&loaded.src.includes(src),route+' '+reducedMotion+' header brand: '+JSON.stringify(loaded));
      if(protectedRoutes.includes(route)){
        const login=page.locator('#kpm-login-gate .kpm-brand-lockup img:visible');
        await login.waitFor({state:'visible'});
        assert.equal(await login.count(),1,route+' exactly one visible login logo');
        await login.evaluate(img=>img.decode());
        assert.match(await login.evaluate(img=>img.currentSrc),new RegExp(src.replace('.','\\.')),route+' login brand');
      }
      if(/^\/(|about\/|contact\/|faq\/|privacy\/|shipping\/|terms\/|commerce\/)$/.test(route)){
        await regular.waitFor({state:'visible'});
      }
    }
    assert.deepEqual(failures,[]);
    await page.goto(base+'/assets/kpm-brand-animated.svg');
    await page.waitForFunction(()=>document.querySelector('.fold2'));
    const running=await page.locator('.fold2').evaluate(g=>g.getAnimations().length);
    if(reducedMotion==='reduce'){
      assert.equal(running,0);
      assert.equal(await page.locator('.stem').evaluate(g=>getComputedStyle(g).opacity),'1');
    }else{
      // Browser renders the actual vector animation; it is not a static approximation.
      assert.ok(running>0,'SVG fold animation should run');
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.word')).opacity==='1');
      assert.equal(await page.locator('.fold2').evaluate(g=>getComputedStyle(g).opacity),'1');
    }
    await context.close();
  }
  const mobile=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await mobile.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const page=await mobile.newPage();
  for(const route of routes){
    await page.goto(base+route,{waitUntil:'domcontentloaded'});
    // Inspect header geometry independent of auth by removing the local gate in this test only.
    // The full frontend regression separately exercises authenticated admin/customer/partner routes.
    if(protectedRoutes.includes(route)){
      const mobileLogin=page.locator('#kpm-login-gate .kpm-brand-lockup img:visible');
      await mobileLogin.waitFor({state:'visible'});assert.equal(await mobileLogin.count(),1,route+' exactly one visible mobile login logo');
      await page.evaluate(()=>document.querySelector('#kpm-login-gate')?.remove());
    }
    const image=route==='/admin/'?page.locator('header .kpm-brand-mobile-icon'):page.locator('.kpm-brand-lockup img').first();
    await image.waitFor({state:'visible'});
    await image.evaluate(img=>img.decode());
    const box=await image.boundingBox();
    assert.ok(box&&box.width>20&&box.height>20&&box.x>=0&&box.x+box.width<=391,route+' logo exceeds mobile viewport');
  }
  await mobile.close();
  console.log('Brand browser checks passed: 17 pages, mobile header geometry, authenticated-workspace login marks, standard animation and reduced-motion static vector.');
}finally{await browser.close();}
