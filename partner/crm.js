(()=>{'use strict';
const origin='https://kpm-crm.kpmprivatelimited.workers.dev',host=document.getElementById('partner-crm'),$=id=>document.getElementById(id);
if(!host)return;
const user=()=>window.KPMAuth?.getUser(),active=()=>!!user()&&user().role==='partner'&&document.getElementById('tab-crm').classList.contains('active');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const option=(v,label,selected)=>'<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(label)+'</option>';
const time=v=>v?new Date(v).toLocaleString():'—';
const shown=v=>v===null||v===undefined||v===''?'—':String(v);
const money=v=>v===null||v===undefined?'—':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(v);
let epoch=0,listEpoch=0,editEpoch=0,workspace=null,module='leads',query='',offset=0,next=null;
const route='/api/crm/partner';
async function api(path,method='GET',data){
 const auth=user();let saved;try{saved=JSON.parse(sessionStorage.getItem('kpm-account-session-partner')||'null')}catch{}
 if(!auth||auth.role!=='partner'||saved?.role!=='partner'||saved.user?.id!==auth.id||saved.expiresAt<=Date.now()||!/^[a-f0-9]{64}$/.test(saved.token||''))throw Object.assign(Error('Sign in to the Partner portal first.'),{status:401});
 const r=await fetch(origin+route+path,{method,headers:{Authorization:'Bearer '+saved.token,...(data!==undefined?{'Content-Type':'application/json'}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{}),cache:'no-store',signal:AbortSignal.timeout(15000)});
 const result=await r.json();if(auth!==user())throw Error('Session changed.');
 if(!r.ok)throw Object.assign(Error(result.error||'Unable to load Partner CRM.'),{status:r.status});return result;
}
function clear(){epoch++;listEpoch++;editEpoch++;workspace=null;module='leads';query='';offset=0;next=null;host.replaceChildren();}
function failure(error,target='pcrm-status'){
 if(!active())return;
 if(error.status===401||error.status===403){clear();host.innerHTML='<h2>Partner CRM</h2><p class="pcrm-error">'+esc(error.message)+'</p><button class="btn light" type="button" id="pcrm-recheck">Check access again</button>';$('pcrm-recheck').onclick=loadStatus;return;}
 const e=$(target);if(e){e.textContent=error.message;e.classList.add('pcrm-error');}
}
const msg=(id,text,err=false)=>{const n=$(id);if(n){n.textContent=text;n.classList.toggle('pcrm-error',err);}};
const current=(g)=>active()&&g===epoch;
async function loadStatus(){
 if(!active())return;const g=++epoch;listEpoch++;editEpoch++;workspace=null;
 host.innerHTML='<h2>Partner CRM</h2><p role="status">Checking your private workspace…</p>';
 try{const data=await api('/status');if(!current(g))return;
  workspace=data;
  if(data.state!=='enabled'){
   const states={none:'Request access to your own CRM workspace. No records are available until KPM Super Admin enables your account.',pending:'Your access request is pending. Super Admin must enable this account before CRM records are available.',revoked:'Your CRM access is disabled. Contact KPM Super Admin if access is needed again.'};
   host.innerHTML='<div class="panel-head"><h2>Partner CRM</h2><span class="pill pending">'+esc(data.state==='none'?'Not enabled':data.state)+'</span></div><p><b>'+esc(data.details.name)+'</b> · '+esc(data.details.username)+'</p><div class="banner">'+esc(states[data.state]||'Workspace unavailable.')+'</div><p class="file-note">Your normal Partner login and commerce features are unchanged. This workspace is separate from global CRM and other partners.</p><div class="toolbar">'+(data.state==='none'?'<button class="btn" type="button" id="pcrm-request">Request CRM access</button>':'')+'<button class="btn light" type="button" id="pcrm-recheck">Refresh access status</button></div><p id="pcrm-status" role="status"></p>';
   $('pcrm-recheck').onclick=loadStatus;
   $('pcrm-request')?.addEventListener('click',async()=>{const b=$('pcrm-request');b.disabled=true;try{await api('/request','POST',{});if(current(g))await loadStatus();}catch(e){if(current(g)){failure(e);b.disabled=false;}}});
   return;
  }
  if(!data.modules.some(m=>m.id===module))module='leads';
  renderWorkspace();await loadList();
 }catch(e){if(current(g)){host.innerHTML='<h2>Partner CRM</h2><p id="pcrm-status" role="status"></p><button class="btn light" type="button" id="pcrm-recheck">Try again</button>';$('pcrm-recheck').onclick=loadStatus;failure(e);}}
}
const findModule=id=>workspace?.modules?.find(m=>m.id===id);
function renderWorkspace(){
 const data=workspace;
 host.innerHTML='<div class="panel-head"><div><h2>Partner CRM</h2><p class="file-note">Private workspace · '+esc(data.details.name)+' · '+esc(data.details.username)+'</p></div><button type="button" class="btn light" id="pcrm-refresh-access">Refresh access</button></div><div class="banner">Only records created in your own CRM workspace are shown. These are separate business contacts and opportunities, not marketplace customer accounts, orders or payments.</div><div class="pcrm-stats" id="pcrm-stats"></div><div class="pcrm-tabs" aria-label="Partner CRM modules">'+data.modules.map(m=>'<button class="btn '+(m.id===module?'':'light')+'" type="button" data-pcrm-module="'+esc(m.id)+'" aria-pressed="'+(m.id===module)+'">'+esc(m.name)+'</button>').join('')+'</div><section class="pcrm-list"><div class="panel-head"><h3 id="pcrm-module-heading">'+esc(findModule(module).name)+'</h3><button class="btn" type="button" id="pcrm-new">+ New record</button></div><div class="toolbar"><input aria-label="Search your records" id="pcrm-search" placeholder="Search your records" maxlength="100" value="'+esc(query)+'"><button class="btn light" type="button" id="pcrm-find">Search</button><button class="btn light" type="button" id="pcrm-refresh">Refresh</button></div><div id="pcrm-table"></div><div class="toolbar pcrm-pages"><button class="btn light" type="button" id="pcrm-prev" disabled>Previous</button><span id="pcrm-page"></span><button class="btn light" type="button" id="pcrm-next" disabled>Next</button></div><p id="pcrm-status" role="status" aria-live="polite"></p></section><div id="pcrm-editor"></div>';
 // Original V3 workspace header and one-row module/search controls; all
 // existing access, refresh, editor and record controls are moved intact.
 const head=host.querySelector(':scope>.panel-head'),actions=document.createElement('div');actions.className='kpx-crm-actions';actions.append($('pcrm-refresh-access'),$('pcrm-new'));head.append(actions);
 const list=host.querySelector(':scope>.pcrm-list'),tabs=host.querySelector(':scope>.pcrm-tabs'),toolbar=list.querySelector(':scope>.toolbar'),bar=document.createElement('div');bar.className='kpx-crm-filterbar';bar.append(tabs,toolbar);list.prepend(bar);
 const notice=host.querySelector(':scope>.banner');if(notice)host.append(notice);
 renderCounts();
 host.querySelectorAll('[data-pcrm-module]').forEach(b=>b.onclick=()=>changeModule(b.dataset.pcrmModule));
 $('pcrm-refresh-access').onclick=loadStatus;
 $('pcrm-new').onclick=()=>openEditor();
 $('pcrm-find').onclick=()=>{query=$('pcrm-search').value.trim();offset=0;loadList();};
 $('pcrm-search').onkeydown=e=>{if(e.key==='Enter'){$('pcrm-find').click();e.preventDefault();}};
 $('pcrm-refresh').onclick=loadList;
 $('pcrm-prev').onclick=()=>{offset=Math.max(0,offset-25);loadList();};
 $('pcrm-next').onclick=()=>{if(next!==null){offset=next;loadList();}};
}
function renderCounts(){if($('pcrm-stats')&&workspace?.counts)$('pcrm-stats').innerHTML=workspace.counts.map(c=>'<div class="pcrm-stat"><span>'+esc(findModule(c.id)?.name||c.id)+'</span><strong>'+esc(c.count)+'</strong></div>').join('');}
async function refreshCounts(){const g=epoch;try{const r=await api('/status');if(!current(g))return;if(r.state!=='enabled'){await loadStatus();return;}workspace=r;renderCounts();}catch(e){if(current(g))failure(e);}}
async function changeModule(id,recordId){
 if(!findModule(id))return;module=id;query='';offset=0;next=null;editEpoch++;$('pcrm-editor').replaceChildren();
 $('pcrm-module-heading').textContent=findModule(module).name;$('pcrm-search').value='';
 host.querySelectorAll('[data-pcrm-module]').forEach(b=>{const yes=b.dataset.pcrmModule===module;b.classList.toggle('light',!yes);b.setAttribute('aria-pressed',String(yes));});
 await loadList();if(recordId&&active()&&module===id)await openEditor(recordId);
}
async function loadList(){
 if(!active()||workspace?.state!=='enabled')return;const g=epoch,n=++listEpoch,mid=module,table=$('pcrm-table');
 table.innerHTML='<p class="file-note">Loading…</p>';msg('pcrm-status','');
 $('pcrm-prev').disabled=true;$('pcrm-next').disabled=true;
 try{const data=await api('/records/'+mid+'?q='+encodeURIComponent(query)+'&offset='+offset);if(!current(g)||n!==listEpoch||module!==mid)return;next=data.next;
  const fields=mid==='leads'?[['name','Lead name'],['company','Company'],['status','Status'],['followup','Next follow-up']]:mid==='customers'?[['name','Customer name'],['company','Company'],['status','Status']]:[['title','Deal title'],['customer','Customer'],['stage','Stage'],['value','Value']];
  table.innerHTML='<div class="table-wrap"><table><thead><tr>'+fields.map(f=>'<th>'+esc(f[1])+'</th>').join('')+'<th>Action</th></tr></thead><tbody>'+data.rows.map(r=>'<tr>'+fields.map(f=>'<td>'+esc(f[0]==='value'?money(r.values[f[0]]):shown(r.values[f[0]]))+'</td>').join('')+'<td><button type="button" class="btn light" data-pcrm-record="'+esc(r.id)+'">Open</button></td></tr>').join('')+'</tbody></table></div>'+(!data.rows.length?'<p class="empty">No records in your workspace yet.</p>':'');
  for(const tr of table.querySelectorAll('tbody tr')){
   const cell=tr.cells[0];if(cell&&tr.cells.length>1){cell.classList.add('kpx-crm-identity');cell.dataset.initial=cell.textContent.trim().split(/\s+/).slice(0,2).map(v=>v.charAt(0).toUpperCase()).join('');}
   const idx=fields.findIndex(f=>f[0]==='status'||f[0]==='stage'),target=tr.cells[idx];
   if(idx>=0&&target){const badge=document.createElement('span');badge.className='kpx-crm-badge';badge.textContent=target.textContent;target.replaceChildren(badge);}
  }
  table.querySelectorAll('[data-pcrm-record]').forEach(b=>b.onclick=()=>openEditor(b.dataset.pcrmRecord));
  $('pcrm-prev').disabled=offset===0;$('pcrm-next').disabled=next===null;$('pcrm-page').textContent='Page '+(offset/25+1);
 }catch(e){if(current(g)&&n===listEpoch){table.replaceChildren();failure(e);}}
}
const def=(mid,id)=>mid==='leads'&&id==='status'?'New':mid==='leads'&&id==='source'?'Direct':mid==='customers'&&id==='status'?'Active':mid==='deals'&&id==='stage'?'New':'';
function input(f,value,converted){
 const attrs='id="pcrm-field-'+esc(f.id)+'" data-pcrm-field="'+esc(f.id)+'" '+(f.required?'required':'');
 if(f.type==='Picklist'){
  const options=f.id==='status'&&module==='leads'&&!converted?f.options.filter(x=>x!=='Converted'):f.options;
  return '<select '+attrs+' '+(converted&&f.id==='status'?'disabled':'')+'>'+(!f.required?option('','Select…',value??''):'')+options.map(o=>option(o,o,value)).join('')+'</select>';
 }
 if(f.type==='Lookup')return '<select '+attrs+'><option value="">No customer link</option>'+(value?option(value,'Current linked customer · '+String(value).slice(0,8),value):'')+'</select>';
 if(['Notes','Address','Multiple Lines','Description'].includes(f.type))return '<textarea '+attrs+' maxlength="12000" rows="3">'+esc(value??'')+'</textarea>';
 const type=({Email:'email','Phone Number':'tel','Currency':'number',Number:'number',Date:'date'})[f.type]||'text';
 return '<input '+attrs+' type="'+type+'" '+(type==='number'?'step="any"':'')+' maxlength="500" value="'+esc(value??'')+'">';
}
async function openEditor(recordId=null){
 const g=epoch,n=++editEpoch,mid=module,m=findModule(mid),editor=$('pcrm-editor');if(!m||!editor)return;
 const still=()=>current(g)&&n===editEpoch&&module===mid&&editor.isConnected;
 editor.innerHTML='<div class="pcrm-editor"><p class="file-note">Loading record…</p></div>';
 try{const data=recordId?await api('/records/'+mid+'/'+recordId):null;if(!still())return;
  const record=data?.record,converted=mid==='leads'&&record?.values.status==='Converted';
  editor.innerHTML='<div class="pcrm-editor"><div class="panel-head"><div><h3>'+(record?'Edit ':'Create ')+esc(m.name.slice(0,-1))+'</h3>'+(record?'<small>Record ID: '+esc(record.id)+'</small>':'')+'</div><button type="button" class="btn light" id="pcrm-close-editor">Close</button></div><form id="pcrm-record-form"><div class="form-grid">'+m.fields.map(f=>'<div class="field"><label for="pcrm-field-'+esc(f.id)+'">'+esc(f.name)+(f.required?' *':'')+'</label>'+input(f,record?record.values[f.id]:def(mid,f.id),converted)+'</div>').join('')+'</div><button class="btn" type="submit" id="pcrm-save">Save record</button></form><p id="pcrm-editor-status" role="alert"></p><div id="pcrm-workflow"></div></div>';
  $('pcrm-close-editor').onclick=()=>{editEpoch++;editor.replaceChildren();};
  const picker=$('pcrm-field-customerId');
  if(picker){
   picker.disabled=true;
   try{const {rows}=await api('/records/customers');if(!still())return;
    const existing=new Set([...picker.options].map(o=>o.value));for(const r of rows)if(!existing.has(r.id)){const opt=new Option((r.values.name||r.id)+' · '+r.id.slice(0,8),r.id);opt.dataset.customerName=r.values.name||'';picker.add(opt);}
    picker.onchange=()=>{const name=picker.selectedOptions[0]?.dataset.customerName;if(name)$('pcrm-field-customer').value=name;};
   }catch(e){if(still())failure(e,'pcrm-editor-status');}finally{if(still())picker.disabled=false;}
  }
  if(!still())return;
  $('pcrm-record-form').onsubmit=async e=>{e.preventDefault();const b=$('pcrm-save');if(b.disabled)return;b.disabled=true;
   const values={};for(const el of editor.querySelectorAll('[data-pcrm-field]')){if(el.disabled)continue;const f=m.fields.find(x=>x.id===el.dataset.pcrmField);values[f.id]=['Number','Currency'].includes(f.type)?(el.value===''?null:Number(el.value)):el.value;}
   try{await api('/records/'+mid+(record?'/'+record.id:''),record?'PUT':'POST',{values,...(record?{updated:record.updated}:{})});if(still()){editEpoch++;editor.replaceChildren();await loadList();if(current(g))await refreshCounts();msg('pcrm-status','Record saved.');}}
   catch(e){if(still()){failure(e,'pcrm-editor-status');b.disabled=false;}}
  };
  if(record&&mid==='leads')renderWorkflow(record,data.workflow,still);
  if(record&&mid==='deals'&&record.values.customerId){
   const btn=document.createElement('button');btn.type='button';btn.className='btn light';btn.textContent='Open linked customer';btn.onclick=()=>changeModule('customers',record.values.customerId);$('pcrm-workflow').append(btn);
  }
  if(still())editor.scrollIntoView({block:'start',behavior:'smooth'});
 }catch(e){if(still()){editor.replaceChildren();failure(e);}}
}
function renderWorkflow(record,flow,still){
 const wrap=$('pcrm-workflow'),path='/records/leads/'+record.id;
 const reload=async()=>{if(!still())return;await loadList();if(still())await openEditor(record.id);if(active())await refreshCounts();};
 wrap.innerHTML='<section class="pcrm-workflow"><h3>Lead workflow</h3><p class="file-note">Workflow actions apply to the saved lead. Save edits above before continuing. Activities are internal notes, not messages or calls sent to customers.</p>'+
  (flow.conversion?'<div class="banner"><b>Converted</b> · '+esc(time(flow.conversion.created))+'<div class="toolbar"><button type="button" class="btn light" id="pcrm-open-customer">Open customer</button>'+(flow.conversion.dealId?'<button type="button" class="btn light" id="pcrm-open-deal">Open deal</button>':'')+'</div></div>':'')+
  '<h3>Log activity</h3><div class="form-grid"><div class="field"><label for="pcrm-activity-kind">Type</label><select id="pcrm-activity-kind">'+['Note','Call','Meeting','Follow-up'].map(k=>option(k,k,'Note')).join('')+'</select></div><div class="field"><label for="pcrm-activity-followup">Next follow-up (optional)</label><input id="pcrm-activity-followup" type="date"></div></div><div class="field"><label for="pcrm-activity-notes">Activity notes</label><textarea id="pcrm-activity-notes" rows="2" maxlength="2000"></textarea></div><button type="button" class="btn light" id="pcrm-log-activity">Log activity</button><h3>Activity history</h3><div class="pcrm-history">'+(flow.activities.length?flow.activities.map(a=>'<article><b>'+esc(a.kind)+'</b><small>'+esc(time(a.created))+'</small><p>'+esc(a.summary)+'</p>'+(a.followup?'<small>Next follow-up '+esc(a.followup)+'</small>':'')+'</article>').join(''):'<p class="file-note">No activities yet.</p>')+'</div>'+
  (!flow.conversion?(record.values.status==='Qualified'?'<div class="pcrm-convert"><h3>Convert qualified lead</h3><p class="file-note">Create a customer, or explicitly reuse a matching customer in your own workspace. Optionally create a deal. The original lead stays in your CRM.</p><label class="pcrm-check"><input id="pcrm-create-deal" type="checkbox"> Create a deal</label><div id="pcrm-deal-fields" hidden><div class="form-grid"><div class="field"><label for="pcrm-deal-title">Deal title (optional)</label><input id="pcrm-deal-title" maxlength="500"></div><div class="field"><label for="pcrm-deal-value">Value ₹ (optional)</label><input id="pcrm-deal-value" type="number" min="0" step="any"></div><div class="field"><label for="pcrm-deal-close">Expected close (optional)</label><input type="date" id="pcrm-deal-close"></div></div></div><button class="btn light" type="button" id="pcrm-review-conversion">Review conversion</button><div id="pcrm-conversion-preview"></div></div>':'<p class="file-note">Save the lead with Qualified status to convert it.</p>'):'')+
  '<p id="pcrm-workflow-status" role="alert"></p></section>';
 $('pcrm-open-customer')?.addEventListener('click',()=>changeModule('customers',flow.conversion.customerId));
 $('pcrm-open-deal')?.addEventListener('click',()=>changeModule('deals',flow.conversion.dealId));
 $('pcrm-log-activity').onclick=async()=>{const b=$('pcrm-log-activity'),summary=$('pcrm-activity-notes').value.trim();if(!summary){msg('pcrm-workflow-status','Enter activity notes.',true);return;}b.disabled=true;try{await api(path+'/activity','POST',{updated:record.updated,kind:$('pcrm-activity-kind').value,summary,...($('pcrm-activity-followup').value?{followup:$('pcrm-activity-followup').value}:{})});await reload();}catch(e){if(still()){failure(e,'pcrm-workflow-status');b.disabled=false;}}};
 let previewEpoch=0;
 const invalidate=()=>{previewEpoch++;$('pcrm-conversion-preview')?.replaceChildren();msg('pcrm-workflow-status','');};
 $('pcrm-create-deal')?.addEventListener('change',e=>{$('pcrm-deal-fields').hidden=!e.target.checked;invalidate();});
 for(const id of ['pcrm-deal-title','pcrm-deal-value','pcrm-deal-close'])$(id)?.addEventListener('input',invalidate);
 $('pcrm-review-conversion')?.addEventListener('click',async()=>{
  const b=$('pcrm-review-conversion'),out=$('pcrm-conversion-preview'),createDeal=$('pcrm-create-deal').checked,details={updated:record.updated,createDeal,...(createDeal?{dealTitle:$('pcrm-deal-title').value,dealValue:$('pcrm-deal-value').value===''?null:Number($('pcrm-deal-value').value),dealClose:$('pcrm-deal-close').value||null}:{})};
  invalidate();const pe=previewEpoch;b.disabled=true;
  try{const plan=await api(path+'/preview-conversion','POST',details);if(!still()||pe!==previewEpoch)return;
   out.innerHTML='<div class="banner"><h3>Review customer</h3>'+(plan.candidates.length?'<p>Possible match in your own CRM. Choose an existing customer only after verifying the details; it will not be overwritten.</p><div class="field"><label for="pcrm-convert-customer">Choose matching customer</label><select id="pcrm-convert-customer"><option value="">Select…</option>'+plan.candidates.map(r=>option(r.id,[r.values.name,r.values.company,r.values.email,r.values.phone,r.id.slice(0,8)].filter(Boolean).join(' · '),'')).join('')+'</select></div>':'<p>Create <b>'+esc(plan.customer.name)+'</b> · '+esc(plan.customer.company||'')+'</p>')+(plan.deal?'<h3>New deal</h3><p>'+esc(plan.deal.title)+' · '+esc(money(plan.deal.value))+'</p>':'')+'<button class="btn" type="button" id="pcrm-confirm-conversion">Confirm conversion</button></div>';
   $('pcrm-confirm-conversion').onclick=async()=>{const pick=plan.candidates.length?$('pcrm-convert-customer').value:null;if(plan.candidates.length&&!pick){msg('pcrm-workflow-status','Select a matching customer.',true);return;}
    if(!confirm('Convert this saved lead inside your own Partner CRM?'))return;const btn=$('pcrm-confirm-conversion');btn.disabled=true;try{await api(path+'/convert','POST',{...details,customerId:pick});await reload();}catch(e){if(still()){failure(e,'pcrm-workflow-status');btn.disabled=false;}}};
  }catch(e){if(still())failure(e,'pcrm-workflow-status');}finally{if(still())b.disabled=false;}
 });
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-tab],[data-go]');if(!b)return;if((b.dataset.tab||b.dataset.go)==='crm'){if(user())loadStatus();}else if(workspace||host.childElementCount)clear();});
window.addEventListener('kpm-signed-out',clear);
window.addEventListener('kpm-signed-in',()=>{clear();if(active())loadStatus();});
if(active())loadStatus();
})();
