const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='https://kpm-support-staging.kpmprivatelimited.workers.dev';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{
 for(const role of ['customer','partner','admin']){
   const page=await browser.newPage();
   page.setDefaultTimeout(3000);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const messages=[];
   let downloads=0;
   page.on('download',()=>downloads++);
   await page.route('**/*',route=>{
     const req=route.request();
     const path=new URL(req.url()).pathname;
     if(['/KPM-design/assets/kpm-attachment-viewer.mjs','/KPM-design/assets/vendor/pdfjs/pdf.min.mjs','/KPM-design/assets/vendor/pdfjs/pdf.worker.min.mjs'].includes(path)){
       return route.fulfill({contentType:'application/javascript',path:path.slice('/KPM-design/'.length)});
     }
     if(req.isNavigationRequest())return route.fulfill({contentType:'text/html',body:'<body></body>'});
     if(!path.startsWith('/api/support/'))return route.abort();
     assert.equal(req.headers().authorization,'Bearer '+'a'.repeat(64));
     if(path.endsWith('/attachments')){
       const mid=new URL(req.url()).searchParams.get('messageId');
       assert.equal(path,'/api/support/conversations/first/attachments');
       if(mid==='denied')return route.fulfill({status:403,json:{error:'Access denied'}});
       return route.fulfill({contentType:'application/octet-stream',headers:{'content-disposition':'attachment'},
        body:mid==='photo'?Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'):'KPM <b>private</b> document'});
     }
     if(path.endsWith('/messages')&&req.method()==='POST')messages.push({sender_id:'one',body:req.postDataJSON().body,seq:1});
     return route.fulfill({json:{conversations:[{id:'first',subject:'Request',created_at:'today',customer_name:'Tester'}],messages,users:[]}});
   });
   await page.goto(origin+'/'+role+'/');
   await page.evaluate(role=>{
     const user={role,id:'one',superAdmin:role==='admin'};
     window.KPMAuth={getUser:()=>user};
     sessionStorage.setItem('kpm-account-session-'+role,JSON.stringify({user,token:'a'.repeat(64),expiresAt:Date.now()+60000}));
   },role);
   let unavailable=true;
   await page.route('**/api/support/conversations',route=>unavailable?route.fulfill({status:503,json:{error:'Temporary outage'}}):route.fallback());
   await page.addScriptTag({path:'assets/kpm-support.js'});
   await page.locator('#kpm-support-launcher').click();
   await page.getByText('Temporary outage',{exact:true}).waitFor();
   const field=page.locator('.kpm-chat-form input[aria-label="Type your question"]');
   await field.fill('Test message');
   await page.locator('.kpm-chat-form button[aria-label^=Send]').click();
   assert.equal(await field.inputValue(),'Test message');
   assert.equal(messages.length,0);
   await page.waitForTimeout(250);
   unavailable=false;
   if(role!=='admin'){
     assert.equal(await field.isVisible(),true);
     await page.getByRole('button',{name:'History',exact:true}).click();
     assert.equal(await field.isVisible(),false);
   }
   await page.locator('[data-conversation-id="first"]').waitFor({state:'visible',timeout:10000});
   await page.locator('[data-conversation-id="first"]').click();
   assert.equal(await field.isVisible(),true);
   assert.equal(await page.getByText('Admin permissions',{exact:true}).count(),role==='admin'?1:0);
   assert.equal(await field.inputValue(),'Test message');
   await page.locator('.kpm-chat-form button[aria-label^=Send]').click();
   await page.getByText('Test message',{exact:true}).waitFor();
   assert.equal(messages.length,1);
   for(const [id,attachment_name] of [['file','Notes.txt'],['photo','Image.png'],['denied','Denied.txt']])
     messages.push({id,sender_id:'one',message_type:'attachment',attachment_name,attachment_size:123,seq:messages.length+1});
   await field.fill('Refresh conversation');
   await page.locator('.kpm-chat-form button[aria-label^=Send]').click();
   const bubble=filename=>page.locator('.kpm-bubble').filter({hasText:filename});
   const view=filename=>bubble(filename).getByRole('button',{name:'View',exact:true}).click();
   const preview=page.getByRole('dialog',{name:'Attachment preview'});
   await view('Notes.txt');
   await preview.locator('pre').waitFor();
   assert.equal(await preview.locator('pre').innerText(),'KPM <b>private</b> document');
   assert.equal(downloads,0);
   await page.keyboard.press('Escape');
   await preview.waitFor({state:'detached'});
   await view('Image.png');
   await preview.locator('img').waitFor();
   assert.equal(await preview.locator('img').evaluate(x=>x.naturalWidth),1);
   await preview.getByText('Close',{exact:true}).click();
   await view('Denied.txt');
   await preview.getByText(/no longer have access/).waitFor();
   assert.equal(await preview.getByText('Download',{exact:true}).isDisabled(),true);
   await preview.getByText('Close',{exact:true}).click();
   assert.equal(downloads,0);
   const [download]=await Promise.all([page.waitForEvent('download'),bubble('Notes.txt').getByText('Download',{exact:true}).click()]);
   assert.equal(download.suggestedFilename(),'Notes.txt');
   if(role==='admin'){
     await page.route('**/api/support/customer-history?**',route=>route.fulfill({json:{rows:[{id:'first',subject:'Order help',ticket:'T1',ticketStatus:'closed',assigned:'Agent A',created_at:'2026-01-01 00:00:00'}]}}));
     await page.route('**/api/support/conversations/first/activity?**',route=>route.fulfill({json:{rows:[{id:'file',kind:'attachment',attachment:'Notes.txt',time:'2026-01-01 00:02:00'},{kind:'conversation.assigned',actor:'Agent B',detail:'Agent A',time:'2026-01-01 00:01:00'}]}}));
     await page.route('**/api/support/conversations/first/history?**',route=>route.fulfill({json:{calls:[]}}));
     await page.evaluate(()=>{
       const host=document.createElement('div');host.id='customer-care-history';document.body.append(host);
       window.dispatchEvent(new CustomEvent('kpm-customer',{detail:'buyer'}));
     });
     const host=page.locator('#customer-care-history');
     await host.getByText('Support history · 1 ticket',{exact:true}).waitFor();
     await host.locator('summary').click();
     await host.getByText(/Agent B/).waitFor();
     await host.getByText('View',{exact:true}).click();
     await preview.locator('pre').waitFor();
     await preview.getByText('Close',{exact:true}).click();
     await host.getByLabel('Ticket status').selectOption('open');
     assert.equal(await host.locator('details').count(),0);
     await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kpm-customer')));
     assert.equal(await host.innerText(),'');
   }
   await view('Notes.txt');
   await preview.locator('pre').waitFor();
   await page.evaluate(()=>window.dispatchEvent(new Event('kpm-signed-out')));
   assert.equal(await preview.count(),0);
   assert.equal(await page.getByText('Test message',{exact:true}).count(),0);
   assert.deepEqual(errors,[]);
   console.log(role+' widget passed');
   await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
