/* Real login gate with local mock auth only. Never sends requests to production. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,extname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'), review=process.env.KPM_LOGIN_REVIEW_DIR;
if(review)await mkdir(review,{recursive:true});
const types={'.html':'text/html; charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp'};
const server=createServer(async(req,res)=>{try{const raw=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname),p=resolve(root,'.'+raw+(raw.endsWith('/')?'index.html':''));if(!p.startsWith(root+'/'))throw Error();res.writeHead(200,{'Content-Type':types[extname(p)]||'application/octet-stream'});res.end(await readFile(p));}catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const view of ['customer','partner','admin','superadmin']){
  const role=view==='superadmin'?'admin':view;let grantSuperAdmin=false;const user={id:'mock-'+role,username:'synthetic-test',role};
  const context=await browser.newContext({viewport:{width:1365,height:900},reducedMotion:'reduce'});const page=await context.newPage();const calls=[];
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.origin===base||url.protocol==='data:')return route.continue();
   const path=url.pathname.split('/api/auth/account/')[1];
   if(!path)return route.abort();
   const headers={'access-control-allow-origin':base,'access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'content-type, authorization'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers,body:''});
   calls.push(path);const body=req.postDataJSON()||{};if(path==='login/request')assert.equal(body.role,role);
   if(path==='login/request'&&body.password==='Incorrect-password-123')return route.fulfill({status:401,headers,json:{error:'INVALID_DETAILS'}});
   if(path.endsWith('/request'))return route.fulfill({headers,json:{challengeId:'mock-'+role,expiresInSeconds:300,appRequired:role==='admin',emailRequired:!(path==='login/request'&&grantSuperAdmin)}});
   if(path.endsWith('/verify')){
    if((path==='login/verify'&&grantSuperAdmin?body.code!=='':body.code!=='123456')||role==='admin'&&body.authenticatorCode!=='654321')return route.fulfill({status:401,headers,json:{error:'INVALID_DETAILS'}});
    if(path==='login/verify')return route.fulfill({headers,json:{token:'b'.repeat(64),expiresInSeconds:1800,user:{...user,superAdmin:grantSuperAdmin}}});
    return route.fulfill({headers,json:{approvalRequired:role==='partner'&&path==='signup/verify'}}); // reset/signup only, no authenticated user.
   }
   return route.fulfill({headers,status:404,json:{}});
  });
  await page.goto(base+'/'+role+'/'+(view==='superadmin'?'?login-view=superadmin':''));const gate=page.locator('#kpm-login-gate');
  await gate.waitFor({state:'visible'});
  assert.equal(await gate.getAttribute('data-login-role'),role);assert.equal(await gate.getAttribute('data-login-view'),view);assert.equal(await gate.locator('.kpm-login-role-cards a').count(),4);assert.equal(await gate.locator('.kpm-login-role-cards a[aria-current=page]').getAttribute('data-login-card'),view);assert.equal(await gate.locator('a[data-login-card=superadmin]').getAttribute('href').then(x=>new URL(x).pathname),'/admin/');assert.equal(await gate.locator('#kpm-username').inputValue(),'');assert.equal(await gate.locator('#kpm-password').inputValue(),'');
  assert.match(await gate.innerText(),new RegExp(role.toUpperCase()+' PORTAL'));
  assert.equal(await page.locator('.kpm-login-art').isVisible(),true);
  assert.equal(await gate.evaluate(el=>getComputedStyle(el,'::before').content),'none');
  assert.equal(await gate.locator('.kpm-login-brand').evaluate(el=>getComputedStyle(el).position),'static');
  assert.equal(await page.locator('.kpm-login-art-artwork').count(),1);await page.locator('.kpm-login-art-artwork').evaluate(el=>el.decode());assert.match(await page.locator('.kpm-login-art-artwork').evaluate(el=>el.currentSrc),new RegExp('kpm-login-hero-'+view+'\\.webp'));assert.deepEqual(await page.locator('.kpm-login-art-artwork').evaluate(el=>[el.naturalWidth,el.naturalHeight]),[1086,1448]);
  assert.match(await gate.locator('.kpm-login-brand img').evaluate(img=>img.currentSrc),/kpm-brand-static\.svg/);
  assert.equal(await gate.locator('input[type=checkbox]').count(),0);
  assert.equal(await gate.locator('#kpm-signup').count(),role==='admin'?0:1);
  assert.equal(await gate.locator('#kpm-setup').count(),role==='partner'?1:0);
  assert.equal(await gate.evaluate(el=>el.scrollWidth>innerWidth+1),false);
  if(review)await page.screenshot({path:join(review,view+'-desktop.png'),animations:'disabled'});
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(100);
  assert.equal(await page.locator('.kpm-login-art').isVisible(),false);
  assert.equal(await gate.evaluate(el=>el.scrollWidth>innerWidth+1),false);
  const mobileArt=gate.locator('.kpm-login-mobile-art');
  assert.equal(await mobileArt.isVisible(),true);
  await mobileArt.locator('img').evaluate(img=>img.decode());
  assert.deepEqual(await mobileArt.locator('img').evaluate(img=>[img.naturalWidth,img.naturalHeight,getComputedStyle(img).objectFit]),[1086,1448,'cover']);
  assert.ok((await mobileArt.boundingBox()).height>=200&& (await mobileArt.boundingBox()).height<=260);
  assert.match(await mobileArt.locator('img').evaluate(el=>el.currentSrc),new RegExp('kpm-login-hero-'+view+'\\.webp'));
  assert.equal(await gate.locator('.kpm-login-brand').isVisible(),true);
  assert.equal(await gate.locator('.kpm-login-hero-brand').isVisible(),false);
  for(const [width,height] of [[320,568],[360,640],[390,844],[430,932],[540,844],[768,844],[905,844]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(50);
    const artBox=await mobileArt.boundingBox(),photoBox=await mobileArt.locator('img').boundingBox(),copyBox=await mobileArt.locator('.kpm-login-mobile-copy').boundingBox();
    assert.ok(Math.abs(photoBox.width-artBox.width)<2,'Photo spans banner width');
    assert.ok(Math.abs(photoBox.height-Math.min(photoBox.width/1.68,224))<2,'Bounded landscape composition');
    assert.ok(Math.abs(copyBox.y-(photoBox.y+photoBox.height))<2&&Math.abs(copyBox.width-artBox.width)<2,'Motto has separate strip below photo');
    assert.equal(await mobileArt.locator('img').evaluate(img=>getComputedStyle(img).objectPosition),`50% ${{customer:'63%',partner:'31%',admin:'55%',superadmin:'51%'}[view]}`);
    assert.equal(await mobileArt.locator('strong').getAttribute('aria-label'),'Quality • Trust • Growth');
    assert.equal(await gate.locator('.kpm-login-brand').isVisible(),true);
    assert.equal(await gate.locator('.kpm-login-hero-brand').isVisible(),false);
    await gate.evaluate(el=>el.scrollTop=0);
    if(review)await page.screenshot({path:join(review,view+'-mobile-'+width+'.png'),animations:'disabled'});
    assert.equal(await gate.evaluate(el=>el.scrollWidth>innerWidth+1),false);
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflow),'hidden');
    await gate.getByRole('button',{name:'Sign in',exact:true}).scrollIntoViewIfNeeded();
    assert.equal(await gate.getByRole('button',{name:'Sign in',exact:true}).isVisible(),true);
    const cta=await gate.getByRole('button',{name:'Sign in',exact:true}).boundingBox();assert.ok(cta.y>=0&&cta.y+cta.height<=height+2,'Sign in remains reachable without underlying root scroll');
  }
  for(const [width,height] of [[906,600],[1024,600],[1280,720],[1365,936]]){
    await page.setViewportSize({width,height});await page.waitForTimeout(50);
    const hero=gate.locator('.kpm-login-art'),card=gate.locator('.kpm-login-card');
    assert.equal(await hero.isVisible(),true);assert.equal(await mobileArt.isVisible(),false);
    assert.ok(Math.abs((await hero.boundingBox()).height-(height-36))<2);
    assert.equal(await gate.evaluate(el=>el.scrollHeight>el.clientHeight+1),false);
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflow),'hidden');
    assert.equal(await card.evaluate(el=>getComputedStyle(el).overflowY),'auto');
    await gate.getByRole('button',{name:'Sign in',exact:true}).scrollIntoViewIfNeeded();
    assert.equal(await gate.getByRole('button',{name:'Sign in',exact:true}).isVisible(),true);
  }
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(50);
  await gate.evaluate(el=>el.scrollTop=0);
  if(review)await page.screenshot({path:join(review,view+'-mobile.png'),animations:'disabled'});
  await gate.locator('#kpm-username').fill('synthetic-test');
  await gate.locator('#kpm-password').fill('Incorrect-password-123');
  await gate.getByRole('button',{name:'Show password',exact:true}).click();assert.equal(await gate.locator('#kpm-password').getAttribute('type'),'text');await gate.getByRole('button',{name:'Hide password',exact:true}).click();assert.equal(await gate.locator('#kpm-password').getAttribute('type'),'password');
  await gate.getByRole('button',{name:'Sign in',exact:true}).click();
  await gate.getByText('Incorrect details or verification code.').waitFor();
  await gate.locator('#kpm-password').fill('Test-only-password-123');
  await gate.getByRole('button',{name:'Sign in',exact:true}).click();
  await gate.locator('#kpm-otp').waitFor();
  if(role==='admin')await gate.locator('#kpm-totp').waitFor();
  assert.equal(await gate.locator('#kpm-password').isVisible(),false);assert.equal(await gate.locator('.kpm-login-role-cards').isVisible(),false);assert.match(await gate.locator('h1').innerText(),role==='admin'?/Verify your identity/:/Verify your email/);
  assert.match(await gate.locator('#kpm-expiry').innerText(),/Code expires/);assert.equal(await gate.locator('#kpm-otp').locator('..').locator('span').count(),6);await gate.locator('#kpm-otp').fill('123456');assert.equal(await gate.locator('#kpm-otp').locator('..').locator('span').allTextContents().then(x=>x.join('')),'123456');await gate.locator('#kpm-otp').fill('');
  if(review)await page.screenshot({path:join(review,view+'-otp-mobile.png'),animations:'disabled'});
  await gate.locator('#kpm-resend').click();
  await gate.locator('#kpm-switch').click();
  await gate.locator('#kpm-email').fill('synthetic@example.test');
  await gate.locator('#kpm-username').fill('synthetic-test');
  await gate.locator('#kpm-password').fill('Test-only-password-123');
  await gate.locator('#kpm-confirm').fill('Test-only-password-123');
  await gate.getByRole('button',{name:'Send OTP'}).click();await gate.locator('#kpm-otp').waitFor();
  await gate.locator('#kpm-otp').fill('123456');
  if(role==='admin')await gate.locator('#kpm-totp').fill('654321');
  await gate.getByRole('button',{name:'Reset password',exact:true}).click();
  await gate.getByText('Password updated.').waitFor();
  if(role!=='admin'){
   await gate.locator('#kpm-signup').click();
   await page.setViewportSize({width:1024,height:600});await page.waitForTimeout(50);
   assert.ok(Math.abs((await gate.locator('.kpm-login-art').boundingBox()).height-564)<2);
   assert.ok(await gate.locator('.kpm-login-card').evaluate(el=>el.scrollHeight>el.clientHeight));
   await gate.getByRole('button',{name:'Send OTP'}).scrollIntoViewIfNeeded();
   assert.equal(await gate.evaluate(el=>el.scrollHeight>el.clientHeight+1),false);
   await page.setViewportSize({width:390,height:844});await page.waitForTimeout(50);
   await gate.locator('#kpm-name').fill('Synthetic Test');
   await gate.locator('#kpm-email').fill('synthetic@example.test');await gate.locator('#kpm-username').fill('synthetic-test');
   await gate.locator('#kpm-password').fill('Test-only-password-123');await gate.locator('#kpm-confirm').fill('Test-only-password-123');
   await gate.getByRole('button',{name:'Send OTP'}).click();await gate.locator('#kpm-otp').waitFor();await gate.locator('#kpm-otp').fill('123456');
   await gate.getByRole('button',{name:'Verify & Sign up',exact:true}).click();
   await gate.getByText(role==='partner'?'Account created. Wait for KPM admin approval before logging in.':'Verification completed. Log in to continue.').waitFor();
  }
  // The Super Admin visual choice cannot grant access; only the real verified API role does.
  async function signIn(){await gate.locator('#kpm-username').fill('synthetic-test');await gate.locator('#kpm-password').fill('Test-only-password-123');await gate.getByRole('button',{name:'Sign in',exact:true}).click();if(grantSuperAdmin){await gate.locator('#kpm-totp').waitFor();assert.equal(await gate.locator('#kpm-otp').isVisible(),false);assert.equal(await gate.locator('label[for=kpm-otp]').isVisible(),false);assert.match(await gate.locator('h1').innerText(),/Authenticator check/);}else await gate.locator('#kpm-otp').fill('123456');if(role==='admin')await gate.locator('#kpm-totp').fill('654321');await gate.getByRole('button',{name:'Verify',exact:true}).click();await gate.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>window.KPMAuth.getUser().role),role);assert.equal(await page.evaluate(()=>window.KPMAuth.getUser().superAdmin),grantSuperAdmin);}
  await signIn();
  if(view==='superadmin'){await page.getByRole('button',{name:'Logout',exact:true}).click();await gate.waitFor();grantSuperAdmin=true;await signIn();}
  assert(calls.includes('login/request')&&calls.includes('reset/request')&&calls.includes('reset/verify'));
  await context.close();
 }
 console.log('Login V3 local mock PASS: four visual choices / three actual gates, shared verified Admin/Super Admin auth, desktop/mobile, reduced-motion logo, error, OTP/MFA, recovery, registration.');
}finally{await browser.close();await new Promise(r=>server.close(r))}
