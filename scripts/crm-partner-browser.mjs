import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import worker,{DEFAULT} from '../backend/crm/worker.mjs';
const base='https://kpmprivatelimited.github.io/KPM-design/',crm='https://kpm-crm.kpmprivatelimited.workers.dev',market='https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev';
const sql=new DatabaseSync(':memory:');
for(const file of ['schema.sql','google-forms.sql','lead-workflow.sql','developer-tools.sql','partner-crm.sql'])sql.exec(readFileSync(new URL('../backend/crm/'+file,import.meta.url),'utf8'));
sql.prepare('INSERT INTO crm_config VALUES(1,1,?)').run(JSON.stringify(DEFAULT));
const globalLead=crypto.randomUUID();
sql.prepare("INSERT INTO crm_records(id,module,values_json,created,updated) VALUES(?,'leads',?,?,?)").run(globalLead,JSON.stringify({name:'Global synthetic lead must remain private'}),new Date().toISOString(),new Date().toISOString());
const stm=(query,args=[])=>({bind:(...a)=>stm(query,a),async first(){return sql.prepare(query).get(...args)},async all(){return {results:sql.prepare(query).all(...args)}},run(){const r=sql.prepare(query).run(...args);return {meta:{changes:Number(r.changes)}}}});
const DB={prepare:stm,async batch(stmts){sql.exec('BEGIN');try{const results=stmts.map(x=>x.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}};
const users={
 'partner-a':{id:'browser-partner-a',role:'partner',username:'partner-a',name:'Synthetic Partner A',superAdmin:false},
 'partner-b':{id:'browser-partner-b',role:'partner',username:'partner-b',name:'Synthetic Partner B',superAdmin:false},
 'super-owner':{id:'browser-owner',role:'admin',username:'super-owner',name:'Synthetic Super Admin',superAdmin:true},
 'regular-staff':{id:'browser-staff',role:'admin',username:'regular-staff',name:'Synthetic Admin',superAdmin:false}
};
const sessions=new Map(),tokens=new Map(Object.keys(users).map((u,i)=>[u,(['a','b','c','d'][i]).repeat(64)]));
const actor=headers=>sessions.get(new Headers(headers).get('Authorization')?.slice(7));
const binding={async fetch(req){const user=actor(req.headers);if(!user)return Response.json({error:'INVALID_DETAILS'},{status:401});return Response.json(new URL(req.url).pathname.endsWith('/admins')?{data:[users['super-owner'],users['regular-staff']]}:{user});}};
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const cors={'access-control-allow-origin':new URL(base).origin,'access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS','access-control-allow-headers':'authorization,content-type'};
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1365,height:900}});
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.href.startsWith(base)){
   const p=u.pathname.slice(new URL(base).pathname.length);let file=resolve(p);if(existsSync(file)&&statSync(file).isDirectory())file=join(file,'index.html');
   if(existsSync(file)&&statSync(file).isFile())return route.fulfill({path:file,contentType:mime[extname(file)]||'application/octet-stream'});
   return route.fulfill({status:404,body:'not found'});
  }
  if(u.origin===crm){const options={method:req.method(),headers:req.headers()};if(req.postDataBuffer())options.body=req.postDataBuffer();const result=await worker.fetch(new Request(req.url(),options),{DB,AUTH_SERVICE:binding});return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:await result.text()});}
  if(u.origin===market){
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
   const json=(data,status=200)=>route.fulfill({status,headers:cors,json:data});
   const path=u.pathname;
   if(path==='/api/auth/account/login/request'){
    const data=req.postDataJSON(),user=users[data.username];if(!user||user.role!==data.role||data.password!=='Synthetic-Test-Password-123')return json({error:'INVALID_DETAILS'},401);
    const token=tokens.get(data.username);sessions.set(token,user);return json({token,expiresInSeconds:3600,user});
   }
   const user=actor(req.headers());
   if(path==='/api/auth/account/me')return user?json({user}):json({error:'INVALID_DETAILS'},401);
   if(path==='/api/auth/account/logout'){sessions.delete(new Headers(req.headers()).get('Authorization')?.slice(7));return json({ok:true});}
   if(path==='/api/auth/account/tfa')return user?json({enabled:false,app:false,superAdmin:user.superAdmin}):json({},401);
   if(path==='/api/auth/account/login-monitor/heartbeat')return user?json({ok:true}):json({},401);
   if(path.startsWith('/api/commerce/'))return json({data:[]});
   return json({error:'NOT_FOUND'},404);
  }
  // Support/catalogue/media requests are intentionally isolated from external services.
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  return route.abort();
 });
 const failures=[];
 async function login(username,path){
  const page=await context.newPage();page.on('pageerror',e=>failures.push(e.message));
  await page.goto(base+path);
  await page.locator('#kpm-username').fill(username);
  await page.locator('#kpm-password').fill('Synthetic-Test-Password-123');
  await page.locator('#kpm-login-gate form').getByRole('button',{name:'Sign in'}).click();
  await page.locator('#kpm-login-gate').waitFor({state:'hidden'});return page;
 }
 const pa=await login('partner-a','partner/');
 await pa.getByRole('button',{name:'Partner CRM',exact:false}).click();
 await pa.locator('#pcrm-request').waitFor();
 assert.equal(await pa.locator('#pcrm-new').count(),0);
 await pa.locator('#pcrm-request').click();
 await pa.getByText('Your access request is pending.',{exact:false}).waitFor();
 const pb=await login('partner-b','partner/');
 await pb.getByRole('button',{name:'Partner CRM',exact:false}).click();
 await pb.locator('#pcrm-request').click();
 await pb.getByText('Your access request is pending.',{exact:false}).waitFor();
 const admin=await login('super-owner','admin/crm/#partner-access');
 await admin.getByRole('heading',{name:'Partner CRM Access'}).waitFor();
 const cardA=admin.locator('.pca-card').filter({hasText:'Synthetic Partner A'}),cardB=admin.locator('.pca-card').filter({hasText:'Synthetic Partner B'});
 await cardA.getByRole('button',{name:'Enable CRM access'}).waitFor();
 await cardB.getByRole('button',{name:'Enable CRM access'}).waitFor();
 admin.once('dialog',d=>d.accept());await cardA.getByRole('button',{name:'Enable CRM access'}).click();
 await cardA.getByRole('button',{name:'Revoke access'}).waitFor();
 await pa.locator('#pcrm-recheck').click();await pa.locator('#pcrm-new').waitFor();
 assert.equal(await pa.locator('#kpm-login-gate').count(),0); // same existing session, no separate CRM login
 await pb.locator('#pcrm-recheck').click();await pb.getByText('Your access request is pending.',{exact:false}).waitFor();assert.equal(await pb.locator('#pcrm-new').count(),0);
 // Small-screen workflow via the actual existing Partner portal.
 await pa.setViewportSize({width:390,height:844});
 await pa.locator('#pcrm-new').click();
 await pa.locator('#pcrm-field-name').fill('A private browser lead');
 await pa.locator('#pcrm-field-company').fill('Synthetic A company');
 await pa.locator('#pcrm-field-email').fill('a-browser@example.test');
 await pa.locator('#pcrm-field-phone').fill('0123456789');
 await pa.locator('#pcrm-field-interest').fill('Hospital Billing');
 await pa.locator('#pcrm-save').click();
 const leadA=pa.getByRole('row').filter({hasText:'A private browser lead'});
 await leadA.getByRole('button',{name:'Open'}).click();
 await pa.locator('#pcrm-field-status').selectOption('Qualified');
 await pa.locator('#pcrm-save').click();
 await leadA.getByText('Qualified').waitFor();
 await leadA.getByRole('button',{name:'Open'}).click();
 await pa.locator('#pcrm-activity-kind').selectOption('Call');
 await pa.locator('#pcrm-activity-notes').fill('A private call note');
 await pa.locator('#pcrm-activity-followup').fill('2027-01-12');
 await pa.locator('#pcrm-log-activity').click();
 await pa.locator('.pcrm-history').getByText('A private call note').waitFor();
 assert.equal(await pa.locator('#pcrm-field-followup').inputValue(),'2027-01-12');
 await pa.locator('#pcrm-create-deal').check();
 await pa.locator('#pcrm-deal-title').fill('A own deal');
 await pa.locator('#pcrm-deal-value').fill('200');
 await pa.locator('#pcrm-review-conversion').click();
 await pa.locator('#pcrm-conversion-preview').getByText('A private browser lead',{exact:false}).waitFor();
 pa.once('dialog',d=>d.accept());await pa.locator('#pcrm-confirm-conversion').click();
 await pa.locator('#pcrm-open-customer').waitFor();
 assert.equal(await pa.locator('#pcrm-field-status').inputValue(),'Converted');
 assert.equal(await pa.locator('#pcrm-open-deal').count(),1);
 assert.equal(await pa.locator('#partner-crm').evaluate(e=>e.scrollWidth<=e.clientWidth+2),true);
 await pa.locator('#pcrm-open-deal').click();
 assert.equal(await pa.locator('#pcrm-field-title').inputValue(),'A own deal');
 assert.equal(await pa.locator('#pcrm-field-value').inputValue(),'200');
 assert.equal(await pa.getByRole('button',{name:'Open linked customer'}).count(),1);
 // B still must be individually enabled; no global or A records can appear in its lists.
 admin.once('dialog',d=>d.accept());await cardB.getByRole('button',{name:'Enable CRM access'}).click();await cardB.getByRole('button',{name:'Revoke access'}).waitFor();
 await pb.locator('#pcrm-recheck').click();await pb.locator('#pcrm-new').waitFor();
 await pb.locator('#pcrm-table').getByText('No records in your workspace yet.').waitFor();
 assert.equal(await pb.getByText('A private browser lead').count(),0);
 assert.equal(await pb.getByText('Global synthetic lead must remain private').count(),0);
 await pb.locator('#pcrm-new').click();
 await pb.locator('#pcrm-field-name').fill('B private browser lead');
 await pb.locator('#pcrm-save').click();
 await pb.getByRole('row').filter({hasText:'B private browser lead'}).waitFor();
 // The first partner cannot find the other partner's record.
 await pa.locator('[data-pcrm-module=leads]').click();
 await pa.locator('#pcrm-search').fill('B private browser lead');await pa.locator('#pcrm-find').click();
 await pa.locator('#pcrm-table').getByText('No records in your workspace yet.').waitFor();
 assert.equal(await pa.getByText('B private browser lead',{exact:true}).count(),0);
 // Admin revocation is effective on the next request without affecting Partner login.
 admin.once('dialog',d=>d.accept());await cardA.getByRole('button',{name:'Revoke access'}).click();await cardA.getByText('revoked',{exact:true}).waitFor();
 await pa.locator('#pcrm-refresh-access').click();await pa.getByText('Your CRM access is disabled.',{exact:false}).waitFor();
 assert.equal(await pa.locator('#pcrm-new').count(),0);assert.equal(await pa.locator('#kpm-login-gate').count(),0);
 // B remains enabled, can refresh own list, and sign-out removes private content.
 await pb.locator('#pcrm-refresh-access').click();await pb.getByRole('row').filter({hasText:'B private browser lead'}).waitFor();
 await pb.getByRole('button',{name:'Logout',exact:true}).click();await pb.locator('#kpm-login-gate').waitFor();
 assert.equal(await pb.locator('#partner-crm').evaluate(e=>e.childElementCount),0);
 const staff=await login('regular-staff','admin/crm/#partner-access');
 await staff.getByRole('heading',{name:'CRM overview'}).waitFor();
 assert.equal(await staff.getByRole('button',{name:'Partner CRM Access',exact:false}).count(),0);
 // Tests confirm both owner IDs and no global records have been overwritten/imported.
 assert.equal(sql.prepare("SELECT count(*) n FROM crm_partner_records WHERE partner_id='browser-partner-a'").get().n,3);
 assert.equal(sql.prepare("SELECT count(*) n FROM crm_partner_records WHERE partner_id='browser-partner-b'").get().n,1);
 assert.equal(sql.prepare('SELECT count(*) n FROM crm_records').get().n,1);
 assert.deepEqual(failures,[]);
 console.log('Partner CRM actual existing portal login + Admin grant UI + Worker/SQLite: two partners, default pending, individual enable/revoke, mobile lead/activity/customer/deal conversion, scoped search, logout clearing, admin/staff separation passed.');
}finally{await browser.close();sql.close();}
