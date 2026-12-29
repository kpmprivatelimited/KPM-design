/* Configuration workspace only. No provider authorization or secrets handled here. */
(()=>{'use strict';
 const $=id=>document.getElementById(id),user=()=>window.KPMAuth?.getUser?.(),owner=()=>user()?.role==='admin'&&user()?.superAdmin===true;
 const integrationAccess=()=>{const u=user();return u?.role==='admin'&&(u.superAdmin===true||['full','view'].includes(u.access?.integrations));};
 const integrationWrite=()=>owner()||user()?.role==='admin'&&user()?.access?.integrations==='full';
 const text=(el,value)=>{if(el)el.textContent=value;};
 const safe=(s,max=100)=>typeof s==='string'&&s.length<=max&&(s===''||/\p{L}/u.test(s))&&/^[\p{L}\p{N} ._&()\-]*$/u.test(s);
 const numeric=(s)=>s===''||/^\d{5,30}$/.test(s);
 const draftKey=(provider)=>{const u=user();return u?.id&&u.role==='admin'?'kpm-setup-v2:'+encodeURIComponent(u.id)+':'+provider:null;};
 function read(provider){const k=draftKey(provider);if(!k)return {};try{const d=JSON.parse(localStorage.getItem(k)||'{}');return d&&typeof d==='object'?d:{};}catch{return {};}}
 function save(provider,data){const k=draftKey(provider);if(!k)return false;try{localStorage.setItem(k,JSON.stringify(data));return true;}catch{return false;}}
 function listen(id,event,handler){$(id)?.addEventListener(event,handler);}
 function visible(el,yes){if(el){el.hidden=!yes;el.toggleAttribute('inert',!yes);}}
 const providers={
  google:{label:'Google',status:'Backend integration required',field:'OAuth client ID (public only)',validate:s=>s===''||/^[0-9]{6,40}-[a-z0-9]{8,100}\.apps\.googleusercontent\.com$/i.test(s),steps:['Create your own Google Cloud project and OAuth consent screen.','Select required APIs and least-privilege scopes; record only your public OAuth client ID.','KPM backend OAuth callbacks/token exchange are not implemented here. Do not add secrets to this page or connect yet.'],demo:'Example plan: Google project → public OAuth client ID → pending backend OAuth → not connected.'},
  facebook:{label:'Facebook',status:'Backend integration required',field:'Meta app ID (numeric; public)',validate:numeric,steps:['Create your own Meta developer app and select the needed Facebook Page permissions.','Obtain App Review and approved redirect/webhook URLs for your use case.','Server-side token exchange and event handling are not implemented here. No account connection occurs.'],demo:'Example plan: Meta App ID → Page permissions → pending backend → not connected.'},
  instagram:{label:'Instagram',status:'Backend integration required',field:'Meta app ID (numeric; public)',validate:numeric,steps:['Use your own eligible Instagram professional account and Meta developer app.','Select required messaging/content permissions and obtain approval.','KPM Instagram OAuth/event integration must be implemented before connecting.'],demo:'Example plan: Professional account → approved permissions → pending integration → not connected.'},
  webforms:{label:'Website webforms',status:'Backend integration required',field:'Public form alias (letters/numbers/hyphen)',validate:s=>s===''||/^[a-z0-9-]{2,60}$/i.test(s),steps:['Choose an enquiry form and its target CRM module.','Define required fields, consent and spam controls.','A verified webhook receiver and field mapping are not implemented here; use the CRM Google Forms workflow for available pairing.'],demo:'Example plan: enquiry form → field mapping → pending secure receiver → not connected.'},
  googleforms:{label:'Google Forms',status:'CRM setup available · pairing not verified here',field:'Public Form ID (optional)',validate:s=>s===''||/^[A-Za-z0-9_-]{10,100}$/.test(s),steps:['Open KPM CRM → Integrations → Google Forms.','Create the form with your account; authorize Apps Script and use CRM pairing.','Submit a deliberately authorized test response and confirm it becomes a CRM lead. This guide itself creates no form or lead.'],demo:'Example workflow: Google Form response → paired CRM webhook → Leads. No form submitted in this demo.'},
  whatsapp:{label:'WhatsApp Business',status:'Setup available · connection unverified',field:'WhatsApp Business Account ID (numeric)',validate:numeric,steps:['Use your own Meta business portfolio and WhatsApp Business Account.','Record your public WABA/phone IDs; configure credentials in your Worker secret manager, not here.','Verify the webhook and approved templates in Meta. Existing Check connection is read-only when clicked. Sending remains disabled in this release; pricing and approval depend on Meta.'],demo:'Example workflow: owner creates WABA → verifies phone/callback → approves template. This demo does not send anything.'},
  brevo:{label:'Brevo Email / OTP',status:'Existing OTP service · configuration managed server-side',field:'Approved sender domain (public)',validate:s=>s===''||/^[a-z0-9](?:[a-z0-9.-]{0,90}[a-z0-9])?\.[a-z]{2,24}$/i.test(s),steps:['Use your own verified Brevo sender address/domain.','Manage the API key in the server-side secret manager; never enter it here.','Verify delivery only with an explicitly authorized test. This setup does not send an email or change existing OTP.'],demo:'Example flow: login → OTP requested on authorised account → email verified. Nothing sent by this demonstration.'}
 };
 function integrations(){
  const root=$('provider-integrations'),form=$('provider-draft'),status=$('provider-access');let selected='';
  const reset=()=>{selected='';$('app-name').value='';$('app-owner').value='';$('app-client').value='';$('app-ready').checked=false;text($('config-title'),'Application configuration');text($('app-feedback'),'Choose a provider; no connection or credential is created.');$('provider-guide').hidden=true;form.hidden=true;};
  function sync(){visible(root,integrationAccess());text(status,user()&&!integrationAccess()?'Your account does not have Integrations access.':'Sign in to use the Integrations workspace.');status.hidden=integrationAccess();reset();}
  function choose(key,guide=false){if(!integrationAccess()||!providers[key])return;selected=key;const p=providers[key],d=read(key);text($('config-title'),p.label+' configuration');$('app-name').value=p.label;text($('app-client-label'),p.field);$('app-owner').value=safe(d.owner||'')?d.owner||'':'';$('app-client').value=p.validate(d.publicId||'')?d.publicId||'':'';$('app-ready').checked=d.prepared===true;
   const readonly=!integrationWrite();for(const el of [$('app-owner'),$('app-client'),$('app-ready'),$('save-app')])el.disabled=readonly;
   text($('app-feedback'),p.status+'. '+(readonly?'View-only access.':'Draft only; no authorization or connection.'));
   form.hidden=false;const guideBox=$('provider-guide');guideBox.hidden=false;text($('guide-title'),p.label+' · setup guide');const steps=$('guide-steps');steps.replaceChildren(...p.steps.map(step=>{const li=document.createElement('li');li.textContent=step;return li;}));text($('guide-demo'),p.demo);
   (guide?guideBox:form).scrollIntoView({block:'start',behavior:'smooth'});
  }
  document.querySelectorAll('[data-provider-config]').forEach(b=>b.addEventListener('click',()=>choose(b.dataset.providerConfig)));
  document.querySelectorAll('[data-provider-guide]').forEach(b=>b.addEventListener('click',()=>choose(b.dataset.providerGuide,true)));
  listen('save-app','click',()=>{if(!integrationWrite()||!providers[selected])return;const alias=$('app-owner').value.trim(),publicId=$('app-client').value.trim();
   if(!safe(alias)||!providers[selected].validate(publicId)){text($('app-feedback'),'Use a short business nickname and the expected PUBLIC identifier format only. Never enter secrets.');return;}
   text($('app-feedback'),save(selected,{owner:alias,publicId,prepared:$('app-ready').checked})?'Account-scoped browser draft saved for this signed-in account and provider. No connection made.':'Draft could not be saved.');
  });
  $('payment-setup-card').hidden=!owner();
  window.addEventListener('kpm-signed-in',()=>{$('payment-setup-card').hidden=!owner();sync();});
  window.addEventListener('kpm-signed-out',()=>{$('payment-setup-card').hidden=true;sync();});
  sync();
 }
 function payments(){
  const root=$('payment-setup'),access=$('payment-access');let epoch=0;
  const modes=new Set(['manual','cashfree_sandbox','cashfree_production_plan']);
  function sync(){epoch++;visible(root,owner());access.hidden=owner();text(access,user()&&!owner()?'Super Admin access required.':'Sign in as Super Admin to view payment configuration.');
   $('payment-mode').value='manual';$('payment-provider-account').value='';$('payment-checklist').checked=false;
   text($('payment-feedback'),'Draft only; no order, payment or provider changes.');text($('payment-server-status'),'Server configuration not checked.');$('payment-demo').hidden=true;
   if(owner()){const d=read('payment');$('payment-mode').value=modes.has(d.mode)?d.mode:'manual';$('payment-provider-account').value=safe(d.owner||'')?d.owner||'':'';$('payment-checklist').checked=d.prepared===true;}
   updateGuide();
  }
  function updateGuide(){const mode=$('payment-mode').value,manual=mode==='manual';text($('payment-guide-title'),manual?'Manual UPI · server configuration':'Cashfree · secure server configuration');
   text($('payment-instructions'),manual?'Use your verified merchant account. Existing production KPM manual UPI remains subject to its approved-beneficiary guard and delivery rules. A different client merchant needs a separately reviewed client payment configuration; this page cannot change the beneficiary. Server-only settings: MANUAL_UPI_ENABLED, MERCHANT_UPI_ID, MERCHANT_UPI_NAME. Do not alter a pending order’s beneficiary or mark payment as verified from a draft.':'Use your own approved merchant account; store CASHFREE_APP_ID and CASHFREE_SECRET_KEY securely on the Worker. CASHFREE_MODE=sandbox for testing; keep LIVE_PAYMENTS false. A separate reviewed merchant activation is required for production. Fees and KYC depend on the provider. Current supported gateway checkout is NetBanking; manual UPI is separate.');
   text($('payment-demo-text'),manual?'Demonstration only: choose Manual UPI → customer submits transaction reference → administrator reconciles actual settlement. No QR, bank app or order created.':'Demonstration only: select NetBanking → provider checkout → server verifies transaction → order status changes. No redirect, gateway order, charge or transaction created.');
  }
  listen('payment-mode','change',()=>{$('payment-demo').hidden=true;updateGuide();});
  listen('payment-save','click',()=>{if(!owner())return;const alias=$('payment-provider-account').value.trim(),mode=$('payment-mode').value;
   if(!safe(alias)||!modes.has(mode)){text($('payment-feedback'),'Use a business nickname only; never enter keys or account numbers.');return;}
   text($('payment-feedback'),save('payment',{mode,owner:alias,prepared:$('payment-checklist').checked})?'Browser setup draft saved for your account. No payment activation.':'Could not save draft.');});
  listen('payment-preview','click',()=>{if(owner()){$('payment-demo').hidden=false;updateGuide();}});
  listen('payment-check-server','click',async()=>{if(!owner())return;const current=++epoch;const button=$('payment-check-server');button.disabled=true;text($('payment-server-status'),'Checking current server configuration only…');
   try{const r=await KPMAuth.request('/api/commerce/portal/checkout-config',{method:'GET',cache:'no-store'});if(!r.ok)throw Error();const {data}=await r.json();if(current!==epoch||!owner())return;
    if(!data||!Object.hasOwn(data,'gateway')||!Object.hasOwn(data,'upi'))throw Error();
    const gateway=data.gateway==='sandbox'?'Sandbox configuration reported':data.gateway==='production'?'Production configuration reported; verification not established':'Cashfree not configured / disabled';
    text($('payment-server-status'),(data.upi?'Merchant UPI configuration present; checkout/settlement not verified.':'Manual UPI not configured / disabled.')+' '+gateway+'. No payment or external provider request performed.');
   }catch{if(current===epoch&&owner())text($('payment-server-status'),'Status unavailable. No provider connection verified.');}
   finally{if(current===epoch)button.disabled=false;}
  });
  window.addEventListener('kpm-signed-in',()=>{$('payment-check-server').disabled=false;sync();});
  window.addEventListener('kpm-signed-out',()=>{$('payment-check-server').disabled=false;sync();});sync();
 }
 function whatsapp(){
  const ids=['wa-waba-id','wa-phone-id','wa-display-name','wa-phone-number','wa-business-id','wa-country'];let epoch=0;
  const allowed=owner;
  const note=()=> $('wa-setup-feedback');
  function reset(){
   epoch++;const permitted=allowed(),d=permitted?read('whatsapp-account'):{};
   for(const id of ids){const input=$(id),value=typeof d[id]==='string'?d[id]:'';input.value=id==='wa-country'?(['91','1','44','971'].includes(value)?value:'91'):id==='wa-display-name'?(safe(value)?value:''):id==='wa-phone-number'?(/^\+?[\d ()-]{7,24}$/.test(value)?value:''):(numeric(value)?value:'');input.disabled=!permitted;}
   for(const id of ['wa-save-config','wa-test-connection','wa-copy-webhook','wa-preview-demo'])$(id).disabled=!permitted;
   $('wa-send-message').disabled=true;$('wa-recipient').value='';$('wa-message-body').value='';$('wa-template-name').value='';$('wa-consent').checked=false;$('wa-demo-output').hidden=true;
   text($('wa-api-status'),'Not verified');text($('wa-connection-kpi'),'Not verified');text($('wa-webhook-state'),'Not verified');
   text(note(),permitted?'Account-scoped browser draft only. No provider connection has been made.':'Super Admin access required for provider setup.');
  }
  listen('wa-save-config','click',()=>{if(!allowed())return;const d=Object.fromEntries(ids.map(id=>[id,$(id).value.trim()]));
   if(!/^\d{5,30}$/.test(d['wa-waba-id'])||!/^\d{5,30}$/.test(d['wa-phone-id'])||!numeric(d['wa-business-id'])||!safe(d['wa-display-name'])||!/^\+?[\d ()-]{7,24}$/.test(d['wa-phone-number'])||!['91','1','44','971'].includes(d['wa-country'])){
    text(note(),'Use public numeric Meta IDs, business display name, business phone and country. Never enter a token.');return;}
   text(note(),save('whatsapp-account',d)?'Account-scoped browser draft saved. No Meta connection or message sent.':'Draft could not be saved.');
  });
  listen('wa-test-connection','click',async()=>{if(!allowed())return;const n=++epoch;$('wa-test-connection').disabled=true;text(note(),'Checking existing server connection (read-only)…');
   try{const r=await KPMAuth.request('/api/commerce/portal/whatsapp',{method:'GET',cache:'no-store'});if(!r.ok)throw Error();const {data}=await r.json();if(n!==epoch||!allowed())return;
    if(!data||typeof data.api!=='boolean'||typeof data.webhook!=='boolean')throw Error();
    text($('wa-api-status'),data.api?'Phone ID verified':'Not connected');text($('wa-connection-kpi'),data.api?'Phone ID verified':'Not connected');text($('wa-webhook-state'),data.webhook?'Secrets present; callback not verified':'Secrets missing');text(note(),'Connection check only. Sending remains disabled.');
   }catch{if(n===epoch&&allowed())text(note(),'Connection status unavailable. No setup changed.');}
   finally{if(n===epoch&&allowed())$('wa-test-connection').disabled=false;}
  });
  listen('wa-copy-webhook','click',()=>{if(!allowed())return;const value=$('wa-webhook-url').value;if(navigator.clipboard?.writeText)navigator.clipboard.writeText(value).then(()=>text(note(),'Callback URL copied.')).catch(()=>text(note(),'Copy the shown callback URL.'));else text(note(),'Copy the shown callback URL.');});
  listen('wa-preview-demo','click',()=>{if(allowed())$('wa-demo-output').hidden=false;});
  const filter=()=>{const q=$('wa-history-search').value.toLowerCase(),st=$('wa-history-filter').value;[...$('wa-history-rows').rows].forEach(row=>row.hidden=!!row.cells.length&&(!row.innerText.toLowerCase().includes(q)||(st&&!row.innerText.includes(st))));};
  listen('wa-history-search','input',filter);listen('wa-history-filter','change',filter);
  listen('wa-refresh-history','click',()=>text(note(),'No outbound message events available here; sending is disabled.'));
  window.addEventListener('kpm-signed-in',reset);window.addEventListener('kpm-signed-out',reset);reset();
 }
 const init=()=>{if($('provider-integrations'))integrations();if($('payment-setup'))payments();if($('wa-setup-feedback'))whatsapp();};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
