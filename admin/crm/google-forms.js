(() => {
 'use strict';
 // The copied script runs in a private, standalone Apps Script project owned by the form owner.
 // Only the short-lived pairing code is in its source. The live credential stays in User Properties.
 function newKPMForm(){
  const form=FormApp.create(KPM.name,false);
  form.setDescription('Tell KPM Private Limited what you need. Our team will use your contact details to respond to your enquiry. If entered, your PIN may be used to look up State and District.');
  form.setConfirmationMessage('Thank you. KPM Private Limited has received your enquiry.');
  const names=KPM.mapping;
  form.addTextItem().setTitle(names.name).setRequired(true);
  form.addTextItem().setTitle(names.phone).setRequired(true).setValidation(FormApp.createTextValidation().requireTextMatchesPattern('^[+0-9() .-]{5,40}$').setHelpText('Enter a phone number with its area or country code.').build());
  if(names.email)form.addTextItem().setTitle(names.email).setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  if(names.company)form.addTextItem().setTitle(names.company);
  if(names.interest)form.addListItem().setTitle(names.interest).setChoiceValues(['E-commerce (KPM Portal)','Hospital Billing','Store Billing & Portal Booking Application']);
  if(names.address&&typeof names.address==='object'){form.addTextItem().setTitle(names.address.street);form.addTextItem().setTitle(names.address.city);form.addTextItem().setTitle(names.address.pin).setValidation(FormApp.createTextValidation().requireTextMatchesPattern('^[1-9][0-9]{5}$').setHelpText('Enter a six-digit Indian PIN.').build());}
  if(names.notes)form.addParagraphTextItem().setTitle(names.notes);
  return form;
 }
 function setupKPM(){
  const props=PropertiesService.getUserProperties(),slot='KPM_'+KPM.linkId;
  const existing=KPM.formId||props.getProperty(slot+'_form');
  if(!props.getProperty(slot)&&Date.now()>KPM.expires)throw Error('Setup code expired. Disconnect this setup in CRM and start again.');
  const form=existing?FormApp.openById(existing):newKPMForm();
  const formId=form.getId();
  props.setProperty(slot+'_form',formId);
  const items=form.getItems(),ids={};
  function questionId(title){
   if(title==='@email'){
    if(!form.collectsEmail())throw Error('Enable Collect email addresses on the form or map an email question.');
    return '@email';
   }
   const matches=items.filter(item=>item.getTitle().trim()===title);
   if(matches.length!==1)throw Error('Expected one question titled "'+title+'". Check spelling and duplicate titles.');
   if(['FILE_UPLOAD','PAGE_BREAK','SECTION_HEADER','IMAGE','VIDEO'].includes(String(matches[0].getType())))throw Error('Choose a response question for '+title);
   return String(matches[0].getId());
  }
  for(const field of Object.keys(KPM.mapping)){
   const title=KPM.mapping[field];
   ids[field]=typeof title==='object'?Object.fromEntries(['street','city','pin'].map(k=>[k,questionId(title[k])])):questionId(title);
  }
  let key=props.getProperty(slot);
  if(!key){
   key=postKPM(KPM.code,{action:'pair',formId:formId}).key;
   props.setProperty(slot,key);
  }
  props.setProperty(slot+'_items',JSON.stringify(ids));
  const triggers=ScriptApp.getProjectTriggers();
  if(!triggers.some(t=>t.getHandlerFunction()==='submitKPM'&&t.getTriggerSourceId()===formId)){
   ScriptApp.newTrigger('submitKPM').forForm(form).onFormSubmit().create();
  }
  console.log('KPM CRM ready. Open the form to review its publishing settings: '+form.getEditUrl());
 }
 function postKPM(key,payload){
  const result=UrlFetchApp.fetch(KPM.endpoint,{method:'post',contentType:'application/json',
   followRedirects:false,muteHttpExceptions:true,headers:{Authorization:'Bearer '+key},payload:JSON.stringify(payload)});
  const data=JSON.parse(result.getContentText());
  if(result.getResponseCode()<200||result.getResponseCode()>=300)throw Error(data.error||'CRM import failed.');
  return data;
 }
 function submitKPM(event){
  const props=PropertiesService.getUserProperties(),slot='KPM_'+KPM.linkId;
  const formId=props.getProperty(slot+'_form');
  if(!event||!event.response||event.source.getId()!==formId)throw Error('Submit a response through Google Forms.');
  const ids=JSON.parse(props.getProperty(slot+'_items')),answers={};
  const items=event.response.getItemResponses();
  function answerFor(id){
   if(id==='@email')return event.response.getRespondentEmail()||'';
   const item=items.find(r=>String(r.getItem().getId())===id);
   if(!item)return '';
   const answer=item.getResponse();
   return Array.isArray(answer)?answer.join(', '):String(answer);
  }
  for(const field of Object.keys(ids)){
   const id=ids[field];
   if(typeof id==='object')answers[field]=composeKPMAddress(answerFor(id.street),answerFor(id.city),answerFor(id.pin));
   else answers[field]=answerFor(id);
  }
  postKPM(props.getProperty(slot),{action:'submit',formId:formId,responseId:event.response.getId(),answers});
 }
 function composeKPMAddress(street,city,pin){
  street=String(street||'').trim();city=String(city||'').trim().replace(/[\r\n]/g,' ');pin=String(pin||'').trim().replace(/[\r\n]/g,' ');
  if(!street&&!city&&!pin)return '';
  let state='',district='';
  // Only a valid postal PIN is sent to the lookup provider. Failure never loses the enquiry.
  if(/^[1-9][0-9]{5}$/.test(pin))try{
   const res=UrlFetchApp.fetch('https://api.postalpincode.in/pincode/'+pin,{muteHttpExceptions:true,followRedirects:false});
   if(res.getResponseCode()===200){
    const [result]=JSON.parse(res.getContentText());
    if(result?.Status==='Success'&&Array.isArray(result.PostOffice)){
     const rows=result.PostOffice.filter(r=>r&&(!r.Pincode||String(r.Pincode)===pin));
     const unique=k=>[...new Set(rows.map(r=>String(r[k]||'').trim().replace(/[\r\n]/g,' ')).filter(x=>x&&!/^(na|n\/a|null)$/i.test(x)))];
     const states=unique('State'),districts=unique('District');
     if(states.length===1)state=states[0];
     if(districts.length===1)district=districts[0];
    }
   }
  }catch{}
  return 'Street / Address: '+street+'\nCity: '+city+'\nDistrict: '+district+'\nState: '+state+'\nPIN Code: '+pin;
 }
 function removeKPM(){
  const slot='KPM_'+KPM.linkId,props=PropertiesService.getUserProperties();
  for(const trigger of ScriptApp.getProjectTriggers()){
   if(trigger.getHandlerFunction()==='submitKPM'&&trigger.getTriggerSourceId()===props.getProperty(slot+'_form'))ScriptApp.deleteTrigger(trigger);
  }
  props.deleteProperty(slot);
  props.deleteProperty(slot+'_items');
 }
 const time=s=>new Date(s).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})+' IST';
 const eligible=f=>['Single Line','Multiple Lines','Description','Notes','Address','Phone Number','Email','URL','Picklist'].includes(f.type);
 const label=(f,m)=>m.id==='leads'&&f.type==='Picklist'&&f.options.includes(({source:'Google Forms',status:'New'})[f.id])?({source:'Google Forms',status:'New'})[f.id]:'';
 window.renderCRMForms=async({api,modules,esc,page,go,endpoint,current})=>{
  const root=document.getElementById('content');
  const $=id=>root.querySelector('#'+id);
  const targets=modules.filter(m=>!m.archived&&['leads','customers','contacts'].includes(m.id));
  const formUrl=id=>'https://docs.google.com/forms/d/'+encodeURIComponent(id)+'/edit';
  const header=page('Integrations','Send new Google Forms responses to KPM CRM.','<a class="btn light" href="https://forms.google.com" target="_blank" rel="noopener noreferrer">Open Google Forms ↗</a>');
  root.innerHTML=header+'<section class="panel">Loading connections…</section>';
  const {forms}=await api('/google-forms');
  if(!current())return;
  root.innerHTML=header+`
  <section class="panel gf-main">
   <div class="gf-intro"><span class="gf-icon" aria-hidden="true">☷</span><div><h2>Google Forms</h2><p>Each new response creates one record. Earlier responses stay in Google Forms.</p></div>
   <div class="toolbar"><button class="btn" id="gf-new">Create new form</button><button class="btn light" id="gf-add">Connect form</button></div></div>
   <p class="muted" role="status" id="gf-status"></p>
   <div id="gf-list"></div>
  </section><section id="gf-editor" class="panel" hidden></section>`;
  function showList(){
   $('gf-list').innerHTML=forms.map((f,i)=>{
    const m=targets.find(t=>t.id===f.module);
    const state=f.imported?'Receiving responses':f.connected?'Paired · Awaiting response':Date.now()>=f.expires?'Setup expired':'Setup pending';
    return `<article class="gf-card"><div class="panel-head"><h3>${esc(f.name)}</h3><span class="gf-state ${f.imported?'ok':''}">${state}</span></div>
    <p>${esc(m?.name||f.module)} · ${Number(f.imported)} imported${f.last_import?' · Last import '+esc(time(f.last_import)):''}</p>
    <details><summary>Field mapping</summary>${Object.entries(f.mapping).map(([k,v])=>'<p>'+esc(typeof v==='object'?Object.values(v).join(' / '):v==='@email'?'Collected email':v)+' → '+esc(m?.fields.find(x=>x.id===k)?.name||k)+'</p>').join('')}</details>
    <div class="toolbar">${f.form_id.startsWith('pending:')?'':'<a class="btn light" href="'+formUrl(f.form_id)+'" target="_blank" rel="noopener noreferrer">Open form ↗</a>'}
    ${m?'<button class="btn light" data-records="'+i+'">View records</button>':''}
    <button class="btn light" data-refresh>Check status</button><button class="btn danger" data-remove="${i}">Disconnect</button></div></article>`;
   }).join('')||'<p class="muted">No forms connected yet. Create a lead enquiry form or connect a form you can edit.</p>';
  }
  showList();
  $('gf-list').onclick=async e=>{
   const b=e.target.closest('button');if(!b)return;
   const d=b.dataset;
   if(d.records!==undefined)return go('module:'+forms[d.records].module);
   if(d.refresh!==undefined)return checkStatus();
   const f=forms[d.remove];
   if(!f||!confirm('Stop imports from '+f.name+'? Existing records will stay in CRM. Run removeKPM in the Apps Script project to remove its trigger.'))return;
   b.disabled=true;
   try{await api('/google-forms/'+f.id,'DELETE');if(current())go('integrations')}
   catch(err){if(current()){$('gf-status').textContent=err.message;b.disabled=false}}
  };
  async function checkStatus(){
   try{
    const data=await api('/google-forms');if(!current())return;
    forms.splice(0,forms.length,...data.forms);showList();
    $('gf-status').textContent='Updated '+time(Date.now());
    const box=$('gf-editor'),active=forms.find(f=>f.id===box.dataset.link);
    if(active?.connected){
     box.innerHTML='<h2>Form paired</h2><p>Confirm setupKPM finished in Google. Open the form above and review its publishing settings. Submit a new response to verify delivery.</p>';
    }
   }catch(err){if(current())$('gf-status').textContent=err.message}
  }
  $('gf-new').onclick=()=>begin(true);
  $('gf-add').onclick=()=>begin(false);
  function begin(create){
   const box=$('gf-editor');
   if(!box.hidden&&$('gf-script')&&!confirm('Leave this one-time setup script? Save it privately first or disconnect and start again.'))return;
   box.hidden=false;delete box.dataset.link;
   if(!targets.length||(create&&!targets.some(m=>m.id==='leads'))){box.textContent='Enable the Leads module in Modules & Fields first.';return}
   box.innerHTML=`<form id="gf-create">
   <h2>Connect a Google Form</h2>
   <div class="formgrid"><label class="field">Connection name<input name="name" required maxlength="100" placeholder="Sales enquiries"></label>
   <label class="field">Save responses in<select id="gf-module" name="module">${targets.map(m=>'<option value="'+esc(m.id)+'" '+(m.id==='leads'?'selected':'')+'>'+esc(m.name)+'</option>').join('')}</select></label></div>
   <label class="field">Form editor link<input type="url" name="url" required placeholder="https://docs.google.com/forms/d/…/edit"></label>
   <h3>Match questions to CRM fields</h3><p>Enter the exact question titles. Leave unused fields blank. Use <b>@email</b> for the email collected by Google.</p>
   <div class="formgrid" id="gf-mapping"></div>
   <p class="muted">Only mapped answers will be sent. A Google account with edit access must authorize the connection in the next step.</p>
   <div role="alert" id="gf-error"></div>
   <div class="toolbar"><button class="btn" type="submit">Generate setup script</button><button type="button" id="gf-cancel" class="btn light">Cancel</button></div></form>`;
   if(create){
    $('gf-create').innerHTML=`<h2>Create a Google Form for Leads</h2>
     <label class="field">Form title<input name="name" required maxlength="100" value="KPM Private Limited – Product enquiry"></label>
     <input type="hidden" name="module" value="leads">
     <p>Google will create an unpublished draft in your account when you run the setup script.</p>
     <h3>Included questions</h3><ul><li>Full name and phone number (required)</li><li>Email address and company</li><li>Product of interest</li><li>Enquiry details</li></ul>
     <p>New submissions go to Leads with source Google Forms and status New. Review the draft before publishing.</p>
     <div role="alert" id="gf-error"></div><div class="toolbar"><button class="btn" type="submit">Generate setup script</button><button type="button" id="gf-cancel" class="btn light">Cancel</button></div>`;
   }
   const update=()=>{
    const m=targets.find(t=>t.id===$('gf-module').value);
    $('gf-mapping').innerHTML=m.fields.filter(eligible).map(f=>{
     const fallback=label(f,m),required=f.required&&!fallback;
     const hint=fallback?'Default · '+fallback:f.type==='Picklist'?f.options.join(' / '):'Question title';
     if(f.type==='Address')return '<div class="field"><label>'+esc(f.name)+(required?' *':'')+'</label><input data-field="'+esc(f.id)+'" maxlength="250" placeholder="One existing address question (optional)"> <small>Or map the three address questions below:</small>'+['street','city','pin'].map(k=>'<input data-address="'+esc(f.id)+'" data-part="'+k+'" maxlength="250" aria-label="'+esc(f.name)+' '+k+'" placeholder="'+({street:'Street question title',city:'City question title',pin:'PIN question title'})[k]+'">').join('')+'</div>';
     return '<label class="field">'+esc(f.name)+(required?' *':'')+'<input data-field="'+esc(f.id)+'" '+(required?'required':'')+' maxlength="250" placeholder="'+esc(hint)+'"></label>';
    }).join('');
   };
   if(!create){$('gf-module').onchange=update;update()}
   $('gf-cancel').onclick=()=>{box.hidden=true;box.replaceChildren()};
   box.scrollIntoView({block:'start'});
   $('gf-create').onsubmit=async event=>{
    event.preventDefault();
    const form=event.target,button=form.querySelector('button[type=submit]'),fields=new FormData(form);
    const match=create?['','']:fields.get('url').trim().match(/^https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/([\w-]{10,200})\/edit(?:[?#].*)?$/);
    if(!match){$('gf-error').textContent='Copy the editor link ending in /edit. A public response link cannot install the connection.';return}
    const mapping=Object.fromEntries([...form.querySelectorAll('[data-field]')].filter(n=>n.value.trim()).map(n=>[n.dataset.field,n.value.trim()]));
    const addressParts={};
    for(const n of form.querySelectorAll('[data-address]'))if(n.value.trim())(addressParts[n.dataset.address]??={})[n.dataset.part]=n.value.trim();
    for(const [id,parts] of Object.entries(addressParts)){
     if(mapping[id]||Object.keys(parts).length!==3||new Set(Object.values(parts)).size!==3){$('gf-error').textContent='Map either one address question, or three distinct Street, City and PIN questions.';return;}
     mapping[id]=parts;
    }
    button.disabled=true;
    const formId=match[1];
    try{
     const result=await api('/google-forms','POST',{name:fields.get('name'),module:fields.get('module'),formId,mapping,create});
     if(!current())return;
     const config={formId,name:fields.get('name'),expires:result.expires,linkId:result.id,code:result.key,mapping:result.mapping,endpoint:endpoint+'/google-forms/submit'};
     const script='const KPM = '+JSON.stringify(config)+';\n\n'+[setupKPM,postKPM,submitKPM,composeKPMAddress,removeKPM,...(create?[newKPMForm]:[])].join('\n\n');
     box.dataset.link=result.id;
     box.innerHTML=`<h2>Finish in Google Apps Script</h2>
      <p>Your private setup code expires at ${esc(time(result.expires))}. Use one private project per form. Do not share the script.</p>
      <ol><li>Copy the script and open Apps Script with the form owner’s account.</li>
      <li>Choose <b>New project</b>, replace the starter code, and save.</li>
      <li>Select <b>setupKPM</b>, click <b>Run</b> and review Google’s permission request.</li>
      <li>${create?"Check status here, then open the draft. Review and publish it when ready.":"Submit a new response and check its status here."}</li></ol>
      <div class="toolbar"><button class="btn" id="gf-copy">Copy script</button><a class="btn light" href="https://script.google.com/home" target="_blank" rel="noopener noreferrer">Open Apps Script ↗</a>
      <button class="btn light" id="gf-check">Check status</button></div>
      <details><summary>Show setup script</summary><textarea id="gf-script" aria-label="Setup script" rows="9" readonly></textarea></details>`;
     $('gf-script').value=script;
     $('gf-copy').onclick=async()=>{
      try{await navigator.clipboard.writeText(script);if($('gf-copy'))$('gf-copy').textContent='Copied'}
      catch{const t=$('gf-script');if(t){t.closest('details').open=true;t.select()}}
     };
     $('gf-check').onclick=checkStatus;
     await checkStatus();
     if(current())box.scrollIntoView({block:'start'});
    }catch(err){if(current()&&form.isConnected){$('gf-error').textContent=err.message;button.disabled=false}}
   };
  };
 };
})();
