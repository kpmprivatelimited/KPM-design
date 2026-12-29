/* The real Care client/actual Admin markup, all support and portal requests intercepted.
   No real messages, tickets, calls, provider connections or customer records. */
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,extname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),base='https://kpmprivatelimited.github.io/KPM-design/',support='https://kpm-support-api.kpmprivatelimited.workers.dev/api/support/',review=process.env.KPM_CARE_REVIEW_DIR;
if(review)await mkdir(review,{recursive:true});
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp'};
const user={id:'synthetic-admin',role:'admin',username:'fixture',superAdmin:true,display_name:'Synthetic Agent'};
const conversations=[
 {id:'no-ticket',created_by:'synthetic-user-one',customer_name:'Synthetic Chat Only',subject:'General chat',status:'open',created_at:'2026-12-29 06:00:00',assigned_to:user.id},
 {id:'active-ticket',created_by:'synthetic-user-two',customer_name:'Synthetic Active Ticket',subject:'Fixture Support request',ticket_id:'TICKET-001',ticket_status:'open',status:'open',created_at:'2026-12-29 07:00:00',assigned_to:user.id},
 {id:'closed-ticket',created_by:'synthetic-user-three',customer_name:'Synthetic Closed Ticket',subject:'Fixture closed request',ticket_id:'TICKET-002',ticket_status:'resolved',status:'resolved',created_at:'2026-12-28 06:00:00'}
];
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{for(const width of [1365,390]){
 const page=await browser.newPage({viewport:{width,height:900}}),errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(user=>{sessionStorage.setItem('kpm-account-session-admin',JSON.stringify({user,token:'f'.repeat(64),expiresAt:Date.now()+3600000}));window.fixtureUser=user;},{...user});
 await page.route('**/*',async route=>{const req=route.request(),url=req.url();
  if(url.startsWith(support)){
   const path=url.slice(support.length).split('?')[0];requests.push([path,req.method()]);
   const headers={'access-control-allow-origin':new URL(base).origin,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers,body:''});
   if(path==='conversations')return route.fulfill({headers,json:{conversations,agents:[{display_name:'Synthetic Agent',id:user.id}]}});
   if(path.endsWith('/messages'))return route.fulfill({headers,json:{messages:[{body:'Synthetic support message',sender_id:'fixture-user',message_type:'text',created_at:'2026-12-29 07:00:00'}]}});
   if(path.endsWith('/history'))return route.fulfill({headers,json:{calls:path.includes('active-ticket')?[{id:'synthetic-call',status:'missed',started_at:'2026-12-29 07:05:00'}]:[],tickets:[]}});
   return route.fulfill({headers,json:{calls:[],messages:[],iceServers:[],signals:[]}});
  }
  if(!url.startsWith(base))return route.abort();
  const rel=new URL(url).pathname.slice(new URL(base).pathname.length),p=resolve(root,rel.endsWith('/')?rel+'index.html':rel);
  if(!p.startsWith(root+'/'))return route.abort();
  if(rel==='assets/kpm-login.js')return route.fulfill({contentType:'text/javascript',body:`document.body.dataset.kpmVisualRole='superadmin';window.KPMAuth={getUser:()=>window.fixtureUser,request:async()=>new Response(JSON.stringify({data:[],fields:{}}),{headers:{'content-type':'application/json'}}),profileTFA:()=>{},drawQR:()=>{},logout:()=>{window.fixtureUser=null;dispatchEvent(new Event('kpm-signed-out'))}};dispatchEvent(new Event('kpm-signed-in'));`});
  try{return route.fulfill({contentType:types[extname(p)]||'application/octet-stream',body:await readFile(p)})}catch{return route.abort()}
 });
 await page.goto(base+'admin/#support');await page.locator('.kc-layout').waitFor({state:'visible'});
 await page.locator('[data-conversation-id="no-ticket"]').waitFor();await page.locator('[data-conversation-id="active-ticket"]').waitFor();
 assert.equal(await page.locator('.kc-tabs').getByRole('button',{name:'Tickets',exact:true}).isVisible(),true);
 assert.equal(await page.locator('.kc-tabs').getByRole('button',{name:'Chats',exact:true}).getAttribute('aria-pressed'),'true');
 if(width<761){
  await page.locator('#kqm-staff-quicknav').waitFor();
  const bounds=await page.evaluate(()=>{const b=document.getElementById('kqm-staff-quicknav').getBoundingClientRect(),desk=document.querySelector('#tab-support.active .kc-layout').getBoundingClientRect();return {barTop:b.top,deskBottom:desk.bottom};});
  assert.ok(bounds.deskBottom<=bounds.barTop+1,'Care mobile workspace overlaps quick navigation');
 }
 if(width>=1280){
  assert.equal(await page.locator('header.top').isVisible(),true);assert.equal(await page.locator('.shell>aside').isVisible(),true);
  assert.equal(await page.locator('#tab-support>.pagehead').isVisible(),true);
  assert.equal(await page.locator('.kc-details').isVisible(),true);
  await page.locator('.kc-expand').click();assert.equal(await page.locator('header.top').isVisible(),false);
  await page.locator('.kc-expand').click();assert.equal(await page.locator('header.top').isVisible(),true);
 }
 await page.locator('.kc-tabs').getByRole('button',{name:'Tickets',exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector('[data-conversation-id="no-ticket"]')&&document.querySelector('[data-conversation-id="active-ticket"]'));
 assert.equal(await page.locator('.kc-tabs').getByRole('button',{name:'Tickets',exact:true}).getAttribute('aria-pressed'),'true');
 assert.match(await page.locator('[data-conversation-id="active-ticket"]').innerText(),/TICKET-001/);
 if(review)await page.screenshot({path:join(review,'tickets-'+width+'.png'),animations:'disabled'});
 await page.locator('.kc-filters').getByRole('button',{name:'Closed',exact:true}).click();
 await page.locator('[data-conversation-id="closed-ticket"]').waitFor();assert.equal(await page.locator('[data-conversation-id="active-ticket"]').count(),0);
 await page.locator('.kc-filters').getByRole('button',{name:'Active',exact:true}).click();
 await page.locator('[data-conversation-id="active-ticket"]').waitFor();
 await page.locator('.kc-tabs').getByRole('button',{name:'Chats',exact:true}).click();
 await page.locator('[data-conversation-id="no-ticket"]').waitFor();
 await page.locator('[data-conversation-id="active-ticket"]').click();
 await page.locator('.kpm-chat-messages').getByText('Synthetic support message').waitFor();
 assert.equal(await page.locator('[aria-label="Assign support agent"]').count(),1);
 assert.equal(await page.locator('#kpm-support-panel button[aria-label="Attach file"]').count()>0,true);
 if(width<761)await page.locator('.kc-back').click();
 await page.locator('.kc-tabs').getByRole('button',{name:'Calls',exact:true}).click();
 await page.locator('[data-call="synthetic-call"]').waitFor();
 assert.equal(await page.locator('.kc-tabs').getByRole('button',{name:'Calls',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(requests.some(([p,m])=>m==='POST'&&/calls/.test(p)),false);
 await page.goto(base+'admin/#whatsapp');await page.locator('#tab-whatsapp.active').waitFor();
 assert.match(await page.locator('#tab-whatsapp .cols').first().innerText(),/Business account[\s\S]*Message templates/);
 assert.equal(await page.locator('#tab-whatsapp>.pagehead+.wa-primary-cards').count(),1);assert.equal(await page.locator('#tab-whatsapp>.wa-primary-cards+.wa-secondary-metrics').count(),1);assert.equal(await page.locator('.wa-account-more').getAttribute('open'),null);await page.locator('.wa-account-more summary').click();assert.equal(await page.locator('.wa-account-more').getByText('Quality rating').isVisible(),true);await page.locator('.wa-account-more summary').click();
 assert.equal(await page.locator('#wa-send-message').isDisabled(),true);
 assert.equal(await page.locator('#wa-save-config').count(),1);
 assert.equal(await page.locator('#wa-preview-demo').count(),1);
 if(review)await page.screenshot({path:join(review,'whatsapp-'+width+'.png'),animations:'disabled'});
 await page.close();console.log('Care exact UI '+width+'px PASS: actual ticket filter, chat/call history, details, mobile and desktop/expanded navigation, WhatsApp structure and disabled sending.');
}}finally{await browser.close()}
