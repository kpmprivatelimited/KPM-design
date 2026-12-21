// Exercise the shipped markup and styles with local fixtures only.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const site='https://kpmprivatelimited.github.io/KPM-design/';
const customerNames=['Arun Ravi','Meera Iyer','Karthik Mani','Nila Raj','Vikram Das','Revathi Kumar','Dev Anand'];
const created_at='2026-12-21 04:09:02';
(async()=>{
 const browser=await chromium.launch();
 try{
 for(const role of ['admin','partner','customer']){
  const admin=role==='admin';
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(4000);
  const errors=[],reads=[];
  page.on('pageerror',e=>errors.push(e.message));
  const messages=[
   {sender_id:'buyer',body:'Could you send my GST invoice?'},
   {sender_id:'agent',body:'Of course. Here’s your invoice.'},
   {sender_id:'agent',message_type:'attachment',attachment_name:'Invoice-2841.pdf',attachment_size:126976},
   {sender_id:'buyer',body:'Thanks! Can you call me about the delivery time?'}
  ].map((m,j)=>({message_type:'text',id:'m'+j,seq:j+1,created_at,...m}));
  const conversations=customerNames.map((customer_name,j)=>({id:'c'+j,created_by:'buyer',customer_name,
   subject:['Invoice and delivery','Order pickup','Change delivery address','Account support','Invoice for order #2845','Shipping date','Bulk order'][j],
   created_at,last_message_at:created_at,ticket_id:'T'+(2841+j),assigned_to:'agent',ticket_status:j===6?'closed':'in_progress',unread:j===1?2:0}));
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(r.request().isNavigationRequest()){
    const body=fs.readFileSync(role+'/index.html','utf8').replace(/<script[\s\S]*?<\/script>/gi,'');
    return r.fulfill({contentType:'text/html',body});
   }
   if(u.href.startsWith(site+'assets/')&&/\.(css|svg|js)$/.test(u.pathname))
    return r.fulfill({path:u.pathname.slice('/KPM-design/'.length)});
   if(!u.pathname.startsWith('/api/support/'))return r.abort();
   const cid=u.pathname.split('/')[4];
   if(u.pathname.endsWith('/read'))reads.push(cid);
   const calls=cid==='c0'||cid==='c1'?[{id:cid+'call',started_at:created_at,ended_at:'2026-12-21 04:12:03',status:cid==='c0'?'ended':'missed',recording_id:cid==='c0'?'rec':null}]:[];
   return r.fulfill({json:{calls,conversations,messages,agents:[{id:'agent',display_name:'Priya Nair'}],rows:[{actor:'Priya Nair',kind:'attachment',attachment:'Invoice-2841.pdf',time:created_at},{actor:'Priya Nair',kind:'conversation.assigned',time:created_at}]}});
  });
  await page.goto(site+role+'/');
  await page.evaluate(role=>{
   const user={id:role==='admin'?'agent':'buyer',name:'Priya Nair',role,superAdmin:role==='admin'};
   window.KPMAuth={getUser:()=>user};
   sessionStorage.setItem('kpm-account-session-'+role,JSON.stringify({user,token:'x'.repeat(64),expiresAt:Date.now()+120000}));
   document.querySelector('[data-tab=support]')?.addEventListener('click',()=>document.querySelectorAll('.tab').forEach(n=>n.classList.toggle('active',n.id==='tab-support')));
  },role);
  await page.addScriptTag({url:site+'assets/kpm-support.js?v=48'});
  const panel=page.locator('#kpm-support-panel'),field=page.getByLabel('Type your question');
  const resize=async(width,height)=>page.setViewportSize({width,height});
  if(admin){
   await page.locator('[data-tab="support"]').first().click();
   await page.locator('.kc-queue [data-conversation-id="c0"]').waitFor();
   await field.waitFor();
   await page.locator('.kc-details select[aria-label="Assign support agent"]').waitFor();
   assert.equal(await page.locator('.kc-details select[aria-label="Assign support agent"]').inputValue(),'agent');
   await page.locator('.kc-tabs').getByText('Calls').click();
   await page.locator('.kc-record').getByText('Play recording').waitFor();
   await page.locator('.kc-filters:visible').getByText('Missed').click();
   assert.equal(await page.locator('[data-call]:visible').count(),1);
   await page.locator('[data-call="c1call"]').click();
   await page.locator('.kc-log-head').getByText('Meera Iyer').waitFor();
   assert(!reads.includes('c1'));
   await page.locator('.kc-log-head').getByText('Chat').click();
   await panel.getByText('Meera Iyer').first().waitFor();
   await resize(390,844);
   await page.getByRole('button',{name:'Back to inbox'}).click();
   await page.locator('.kc-queue [data-conversation-id="c0"]').click();
   await panel.getByText('Arun Ravi').first().waitFor();
   await page.getByRole('button',{name:'Customer details',exact:true}).click();
   await page.locator('.kc-details').getByText('Recent activity').waitFor();
   await page.getByRole('button',{name:'Back to conversation'}).click();
  }else{
   await resize(390,844);
   await page.locator('#kpm-support-launcher').click();
   assert.equal(await panel.getAttribute('data-care'),role==='partner'?'evergreen':'pulse');
  }
  await panel.getByText('Invoice-2841.pdf').waitFor();
  for(const [w,h] of [[390,844],[320,640],[768,900],[1366,768]]){
   await resize(w,h);
   await field.waitFor();
   const rect=await field.boundingBox();
   assert(rect.x>=0&&rect.y>=0&&rect.width>65&&rect.y+rect.height<=h,JSON.stringify({role,w,rect}));
   assert(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  }
  // Use a copy of the shipped controls so layout tests never start a real call.
  const call=await page.locator('.care-call').evaluateHandle(source=>{
    const card=source.cloneNode(true);
    card.hidden=false;
    card.dataset.direction='incoming';
    card.querySelector('.care-avatar').textContent='H';
    card.querySelector('h2').textContent='Harish';
    card.querySelector('.sound-key').hidden=true;
    document.body.append(card);
    return card;
  });
  for(const [w,h] of [[1440,900],[1366,768],[1142,700],[871,768],[390,844],[320,568],[844,390]]){
    await resize(w,h);
    for(const mode of ['ringing','connected','recording','held']){
      const layout=await call.evaluate((card,{mode,admin})=>{
        const live=mode!=='ringing',held=mode==='held';
        card.classList.toggle('kc-connected',live);
        card.classList.toggle('ringing',!live);
        card.classList.toggle('recording',mode==='recording');
        card.classList.toggle('kc-held',held);
        card.querySelector('small').textContent=held?'ON HOLD':live?'CONNECTED':'INCOMING CALL';
        card.querySelector('.care-clock').textContent=live?'0:21':'';
        card.querySelector('p').textContent=!live?'Tap Answer to connect':held?'Support agent is on hold':mode==='recording'?'● Recording both voices':'Voice connected';
        const buttons=[...card.querySelectorAll('.care-actions button')];
        const labels=[!live&&'Answer',live&&'Unmute',live&&'Speaker',live&&admin&&(held?'Resume':'Hold'),live&&admin&&mode==='connected'&&'Start Recording',admin&&mode==='recording'&&'Stop Recording',live?'End call':'Decline'];
        buttons.forEach((b,i)=>{b.hidden=!labels[i];if(labels[i])b.textContent=labels[i]});
        buttons[1].dataset.icon='Mic';
        buttons[1].setAttribute('aria-pressed','true');
        buttons[3].dataset.icon=held?'Play':'Pause';
        const visible=buttons.filter(b=>!b.hidden).map(b=>{
          const {x,y,width,height,bottom}=b.getBoundingClientRect();
          const style=getComputedStyle(b,'::before');
          return {x,y,width,height,bottom,icon:parseFloat(style.width),label:b.textContent,overflow:b.scrollWidth-b.clientWidth};
        });
        return {visible,overflow:card.scrollWidth-card.clientWidth,vertical:card.scrollHeight-card.clientHeight};
      },{mode,admin});
      const report=JSON.stringify({role,w,h,mode,...layout});
      const keys=layout.visible.slice(0,-1),end=layout.visible.at(-1);
      assert(layout.overflow<=1&&layout.vertical<=1,report);
      for(const key of layout.visible){
        assert(key.width>=Math.max(key.icon,44)&&key.height>=44&&key.overflow<=1,report);
      }
      for(const [i,key] of keys.entries()){
        assert(Math.abs(key.y-keys[0].y)<1,report);
        if(i)assert(key.x>=keys[i-1].x+keys[i-1].width+3,report);
      }
      if(mode==='ringing')assert(Math.abs(end.y-keys[0].y)<1&&end.x+end.width<=keys[0].x,report);
      else assert(keys.every(key=>end.y>=key.bottom+6),report);
    }
  }
  await call.evaluate(card=>card.remove());
  await page.evaluate(()=>window.dispatchEvent(new Event('kpm-signed-out')));
  assert.equal(await page.locator('.kc-layout').count(),0);
  assert.deepEqual(errors,[]);
  console.log(role+' layout passed');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
