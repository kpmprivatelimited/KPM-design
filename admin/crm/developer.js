(()=>{'use strict';
window.renderCRMDeveloper=async ctx=>{
 const {api,esc,page,current,revision,username,endpoint}=ctx,$=id=>document.getElementById(id),content=$('content');
 const fnRoute='/developer/functions',keyRoute='/developer/credentials';
 const time=x=>x?new Date(x).toLocaleString():'—';
 const ops={equals:'Equals',not_equals:'Does not equal',is_empty:'Is empty',is_not_empty:'Is not empty',gt:'Greater than',gte:'At least',lt:'Less than',lte:'At most',set:'Set value',clear:'Clear value',add:'Add number'};
 const option=(v,label,selected)=>'<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(label)+'</option>';
 const show=(id,msg,error=false)=>{const e=$(id);if(current()&&e){e.textContent=msg;e.classList.toggle('dev-error',error);}};
 const valueText=v=>v===null||v===undefined?'(empty)':typeof v==='boolean'?(v?'Yes':'No'):String(v);
 let tab='functions',fdata,kdata,editor=null,runnerGeneration=0;
 content.innerHTML=page('Developer Tools','Controlled CRM functions and scoped integrations. Super Admin only.')+'<section class="panel"><p>Loading developer tools…</p></section>';
 try{[fdata,kdata]=await Promise.all([api(fnRoute),api(keyRoute)]);}catch(e){if(current())content.innerHTML=page('Developer Tools',e.message);return;}
 if(!current())return;
 const moduleFor=id=>fdata.modules.find(m=>m.id===id);
 function shell(){
  if(!current())return;
  content.innerHTML=page('Developer Tools','Control single-record functions and create-only, server-to-server integration access.')+
   '<div class="dev-tabs" role="tablist" aria-label="Developer Tools"><button type="button" class="btn '+(tab==='functions'?'':'light')+'" id="dev-functions-tab" role="tab" aria-selected="'+(tab==='functions')+'">Custom Functions</button><button type="button" class="btn '+(tab==='credentials'?'':'light')+'" id="dev-credentials-tab" role="tab" aria-selected="'+(tab==='credentials')+'">API Credentials</button></div><div id="dev-content"></div>';
  $('dev-functions-tab').onclick=()=>{tab='functions';editor=null;runnerGeneration++;shell();};
  $('dev-credentials-tab').onclick=()=>{tab='credentials';editor=null;runnerGeneration++;shell();};
  if(tab==='functions')renderFunctions();else renderCredentials();
 }
 function renderFunctions(){
  const root=$('dev-content');if(!root)return;
  root.innerHTML='<section class="panel"><div class="panel-head"><h2>Custom Functions</h2><button type="button" class="btn" id="dev-new-function">+ New function</button></div><p class="muted">Build a manual function from up to five matching conditions and five supported field actions. Preview one saved record, then explicitly apply it. No arbitrary code, external network requests or automatic messages.</p><div id="dev-function-list" class="dev-card-list"></div><p id="dev-function-status" role="status" aria-live="polite"></p></section><div id="dev-function-editor"></div><div id="dev-runner"></div>';
  const list=$('dev-function-list');
  list.innerHTML=fdata.functions.map(f=>'<article class="dev-card"><div class="panel-head"><div><b>'+esc(f.name)+'</b><small>'+esc(moduleFor(f.module)?.name||f.module)+' · revision '+esc(f.revision)+' · '+esc(f.runs)+' runs</small></div><span class="badge">'+(f.archived?'Archived':'Manual')+'</span></div><div class="toolbar">'+(!f.archived?'<button type="button" class="btn light" data-f-edit="'+esc(f.id)+'">Edit</button><button type="button" class="btn" data-f-test="'+esc(f.id)+'">Preview &amp; run</button><button type="button" class="btn danger" data-f-archive="'+esc(f.id)+'">Archive</button>':'')+'<button type="button" class="btn light" data-f-runs="'+esc(f.id)+'">Run history</button></div></article>').join('')||'<p class="muted">No functions created yet.</p>';
  $('dev-new-function').disabled=!fdata.modules.length;
  $('dev-new-function').onclick=()=>openEditor();
  list.querySelectorAll('[data-f-edit]').forEach(b=>b.onclick=()=>openEditor(fdata.functions.find(f=>f.id===b.dataset.fEdit)));
  list.querySelectorAll('[data-f-test]').forEach(b=>b.onclick=()=>openRunner(fdata.functions.find(f=>f.id===b.dataset.fTest)));
  list.querySelectorAll('[data-f-runs]').forEach(b=>b.onclick=()=>showRuns(fdata.functions.find(f=>f.id===b.dataset.fRuns)));
  list.querySelectorAll('[data-f-archive]').forEach(b=>b.onclick=async()=>{
   const f=fdata.functions.find(x=>x.id===b.dataset.fArchive);if(!f||!confirm('Archive this function? Its previous runs and record changes stay in CRM.'))return;
   b.disabled=true;try{await api(fnRoute+'/'+f.id,'DELETE',{functionRevision:f.revision});const fresh=await api(fnRoute);if(current()&&tab==='functions'){fdata=fresh;editor=null;runnerGeneration++;renderFunctions();show('dev-function-status','Function archived.');}}catch(e){show('dev-function-status',e.message,true);b.disabled=false;}
  });
 }
 const defaultValue=(f,op)=>{
  if(op==='clear'||op==='is_empty'||op==='is_not_empty')return undefined;
  if(op==='add'||['Number','Currency'].includes(f.type))return 0;
  if(f.type==='Checkbox')return false;
  if(f.type==='Picklist')return f.options?.[0]||'';
  if(f.type==='User Assign')return username;
  return '';
 };
 const firstField=m=>m?.fields.find(f=>f.type==='Notes')||m?.fields[0];
 const rowFor=(m,kind)=>{const f=firstField(m);if(!f)return null;const op=(kind==='conditions'?f.conditionOps:f.actionOps)[0];return {field:f.id,op,value:defaultValue(f,op)};};
 function openEditor(existing){
  runnerGeneration++;$('dev-runner')?.replaceChildren();
  const m=existing?moduleFor(existing.module):fdata.modules.find(m=>m.id==='leads')||fdata.modules[0];
  if(!m){show('dev-function-status','This module is unavailable or has no supported fields.',true);return;}
  editor=existing?{id:existing.id,functionRevision:existing.revision,name:existing.name,module:m.id,...structuredClone(existing.definition)}:{name:'',module:m.id,conditions:[],actions:[rowFor(m,'actions')]};
  renderEditor();
 }
 function renderEditor(){
  const host=$('dev-function-editor');if(!host||!editor||!current())return;
  const m=moduleFor(editor.module),draft=editor;
  function valueInput(f,row,kind,i){
   if(!f||['clear','is_empty','is_not_empty'].includes(row.op))return '<span class="muted">No value</span>';
   const attrs='data-dev-value="'+kind+':'+i+'" aria-label="'+(kind==='conditions'?'Condition':'Action')+' value '+(i+1)+'"';
   if(f.type==='Picklist'||f.type==='Checkbox'||f.type==='User Assign'){
    const options=f.type==='Picklist'?f.options:f.type==='Checkbox'?['true','false']:[...new Set([username,...(f.assignees||[])])];
    return '<select '+attrs+'>'+options.map(v=>option(String(v),f.type==='Checkbox'?(v==='true'?'Yes':'No'):v,String(row.value))).join('')+'</select>';
   }
   const type=['Number','Currency'].includes(f.type)?'number':f.type==='Date'?'date':f.type==='Date & Time'?'datetime-local':'text';
   return '<input '+attrs+' type="'+type+'" '+(type==='number'?'step="any"':'')+' maxlength="12000" value="'+esc(row.value??'')+'">';
  }
  function rows(kind){
   return draft[kind].map((row,i)=>{const f=m.fields.find(x=>x.id===row.field),choices=f?(kind==='conditions'?f.conditionOps:f.actionOps):[];
    return '<div class="dev-rule-row"><div class="field"><label>Field '+(i+1)+'<select data-dev-field="'+kind+':'+i+'" aria-label="'+(kind==='conditions'?'Condition':'Action')+' field '+(i+1)+'">'+(!f?'<option value="">Select field</option>':'')+m.fields.map(x=>option(x.id,x.name+' · '+x.type,row.field)).join('')+'</select></label></div><div class="field"><label>Operation<select data-dev-op="'+kind+':'+i+'" aria-label="'+(kind==='conditions'?'Condition':'Action')+' operation '+(i+1)+'">'+choices.map(o=>option(o,ops[o]||o,row.op)).join('')+'</select></label></div><div class="field"><label>Value'+valueInput(f,row,kind,i)+'</label></div><button type="button" class="btn danger" data-dev-remove="'+kind+':'+i+'" aria-label="Remove '+(kind==='conditions'?'condition':'action')+' '+(i+1)+'">Remove</button></div>';
   }).join('');
  }
  host.innerHTML='<section class="panel"><div class="panel-head"><h2>'+(draft.id?'Edit function':'New custom function')+'</h2><button type="button" class="btn light" id="dev-cancel-function">Cancel</button></div><div class="formgrid"><div class="field"><label for="dev-function-name">Function name</label><input id="dev-function-name" maxlength="100" value="'+esc(draft.name)+'" placeholder="e.g. Qualify lead"></div><div class="field"><label for="dev-function-module">Target module</label><select id="dev-function-module" '+(draft.id?'disabled':'')+'>'+fdata.modules.map(x=>option(x.id,x.name,draft.module)).join('')+'</select></div></div><div class="panel-head"><h3>Conditions · all must match</h3><button type="button" class="btn light" data-dev-add="conditions" '+(draft.conditions.length>=5?'disabled':'')+'>+ Add condition</button></div>'+(rows('conditions')||'<p class="muted">No conditions: any explicitly selected record can match.</p>')+'<div class="panel-head"><h3>Actions · one per field</h3><button type="button" class="btn light" data-dev-add="actions" '+(draft.actions.length>=5?'disabled':'')+'>+ Add action</button></div>'+rows('actions')+'<p class="muted">A saved function does not execute automatically.</p><button type="button" class="btn" id="dev-save-function">Save function</button><p id="dev-editor-status" role="alert"></p></section>';
  $('dev-function-name').oninput=e=>draft.name=e.target.value;
  $('dev-cancel-function').onclick=()=>{editor=null;host.replaceChildren();};
  $('dev-function-module').onchange=e=>{draft.module=e.target.value;draft.conditions=[];draft.actions=[rowFor(moduleFor(draft.module),'actions')];renderEditor();};
  host.querySelectorAll('[data-dev-add]').forEach(b=>b.onclick=()=>{const k=b.dataset.devAdd;if(draft[k].length<5)draft[k].push(rowFor(m,k));renderEditor();});
  host.querySelectorAll('[data-dev-remove]').forEach(b=>b.onclick=()=>{const [k,i]=b.dataset.devRemove.split(':');draft[k].splice(Number(i),1);renderEditor();});
  host.querySelectorAll('[data-dev-field]').forEach(el=>el.onchange=()=>{const [k,i]=el.dataset.devField.split(':'),f=m.fields.find(f=>f.id===el.value),op=(k==='conditions'?f.conditionOps:f.actionOps)[0];draft[k][Number(i)]={field:f.id,op,value:defaultValue(f,op)};renderEditor();});
  host.querySelectorAll('[data-dev-op]').forEach(el=>el.onchange=()=>{const [k,i]=el.dataset.devOp.split(':'),row=draft[k][Number(i)],f=m.fields.find(f=>f.id===row.field);row.op=el.value;row.value=defaultValue(f,row.op);renderEditor();});
  host.querySelectorAll('[data-dev-value]').forEach(el=>el.oninput=()=>{const [k,i]=el.dataset.devValue.split(':'),row=draft[k][Number(i)],f=m.fields.find(f=>f.id===row.field);row.value=['Number','Currency'].includes(f.type)?(el.value===''?null:Number(el.value)):f.type==='Checkbox'?el.value==='true':el.value;});
  $('dev-save-function').onclick=async()=>{const b=$('dev-save-function');b.disabled=true;try{
   const data={revision,name:draft.name,module:draft.module,definition:{conditions:draft.conditions,actions:draft.actions},...(draft.id?{functionRevision:draft.functionRevision}:{})};
   await api(fnRoute+(draft.id?'/'+draft.id:''),draft.id?'PUT':'POST',data);
   const fresh=await api(fnRoute);if(current()&&tab==='functions'){fdata=fresh;editor=null;renderFunctions();show('dev-function-status','Function saved. Preview it before running.');}
  }catch(e){show('dev-editor-status',e.message,true);b.disabled=false;}};
 }
 async function openRunner(fn){
  const m=moduleFor(fn.module),host=$('dev-runner'),g=++runnerGeneration;if(!m){show('dev-function-status','The function module is unavailable.',true);return;}
  const active=()=>current()&&tab==='functions'&&g===runnerGeneration&&host.isConnected;
  editor=null;$('dev-function-editor').replaceChildren();
  host.innerHTML='<section class="panel"><div class="panel-head"><h2>Preview &amp; run · '+esc(fn.name)+'</h2><button type="button" class="btn light" id="dev-run-close">Close</button></div><p class="muted">Choose one saved record, review every change, and explicitly apply. Preview never writes to the database.</p><div class="field"><label for="dev-run-select">Recent records</label><select id="dev-run-select"><option value="">Loading…</option></select></div><div class="field"><label for="dev-run-id">Record ID</label><input id="dev-run-id" placeholder="Or paste a CRM record ID"></div><button type="button" class="btn light" id="dev-preview-function">Preview changes</button><div id="dev-preview-output"></div><p id="dev-run-status" role="status" aria-live="polite"></p></section>';
  $('dev-run-close').onclick=()=>{runnerGeneration++;host.replaceChildren();};
  const invalidate=()=>{$('dev-preview-output').replaceChildren();show('dev-run-status','');};
  $('dev-run-id').oninput=invalidate;
  $('dev-run-select').onchange=e=>{$('dev-run-id').value=e.target.value;invalidate();};
  try{const {rows}=await api('/records/'+m.id);if(!active())return;const pick=$('dev-run-select');
   pick.innerHTML='<option value="">Select recent record…</option>'+rows.map(r=>{const first=Object.values(r.values||{}).find(v=>typeof v==='string'&&v.length)||r.id;return option(r.id,first.slice(0,80)+' · '+r.id.slice(0,8),'');}).join('');
  }catch(e){if(active())show('dev-run-status',e.message,true);}
  if(!active())return;
  $('dev-preview-function').onclick=async()=>{
   const b=$('dev-preview-function'),out=$('dev-preview-output'),recordId=$('dev-run-id').value.trim();invalidate();b.disabled=true;
   try{const data={revision,functionRevision:fn.revision,recordId},p=await api(fnRoute+'/'+fn.id+'/preview','POST',data);if(!active()||$('dev-run-id').value.trim()!==recordId)return;
    out.innerHTML='<div class="dev-preview"><b>'+(p.matched?'Conditions matched':'Conditions did not match')+'</b>'+
     (p.changes.length?'<dl>'+p.changes.map(c=>'<dt>'+esc(c.label)+'</dt><dd><span class="muted">'+esc(valueText(c.before))+'</span><span aria-hidden="true"> → </span><strong>'+esc(valueText(c.after))+'</strong></dd>').join('')+'</dl><button class="btn" type="button" id="dev-apply-function">Apply to this record</button>':'<p>No field changes will be made.</p>')+'</div>';
    $('dev-apply-function')?.addEventListener('click',async()=>{if(!confirm('Apply only these previewed changes to this saved CRM record?'))return;const a=$('dev-apply-function');a.disabled=true;
     try{const result=await api(fnRoute+'/'+fn.id+'/run','POST',{...data,updated:p.updated});if(active()){out.replaceChildren();show('dev-run-status',result.applied?'Applied '+result.changes.length+' field change(s). Run recorded in audit history.':'No changes applied.');}}
     catch(e){if(active())show('dev-run-status',e.message,true);a.disabled=false;}
    });
   }catch(e){if(active())show('dev-run-status',e.message,true);}finally{if(active())b.disabled=false;}
  };
 }
 async function showRuns(fn){
  const host=$('dev-runner'),g=++runnerGeneration;editor=null;$('dev-function-editor').replaceChildren();
  host.innerHTML='<section class="panel"><h2>Run history · '+esc(fn.name)+'</h2><p class="muted">Loading…</p></section>';
  try{const {rows}=await api(fnRoute+'/'+fn.id+'/runs');if(!current()||tab!=='functions'||g!==runnerGeneration)return;
   host.innerHTML='<section class="panel"><div class="panel-head"><h2>Run history · '+esc(fn.name)+'</h2><button type="button" class="btn light" id="dev-runs-close">Close</button></div><div class="table-wrap"><table><thead><tr><th>Time</th><th>User</th><th>Record</th><th>Changes</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(time(r.created))+'</td><td>'+esc(r.actor)+'</td><td title="'+esc(r.record_id)+'">'+esc(r.record_id.slice(0,8))+'</td><td>'+esc(r.changes)+'</td></tr>').join('')+'</tbody></table></div>'+(!rows.length?'<p class="muted">No successful runs yet.</p>':'')+'</section>';
   $('dev-runs-close').onclick=()=>{runnerGeneration++;host.replaceChildren();};
  }catch(e){if(current()&&tab==='functions'&&g===runnerGeneration)host.textContent=e.message;}
 }
 function renderCredentials(){
  const root=$('dev-content');root.innerHTML='<section class="panel"><div class="panel-head"><h2>API Credentials</h2><button type="button" class="btn light" id="dev-refresh-keys">Refresh usage</button></div><p class="muted">Use a server-side, scoped key to create new Leads or custom-module records. Credentials cannot read, update, delete or access existing customer, billing or healthcare records. Never embed a key in a public browser or share it in email.</p><div class="dev-notice">POST only · 1–90 day expiry or explicitly choose Never expires · 30 requests/minute and 500/day per key · maximum 20 active keys · stable field IDs · idempotency required</div><div id="dev-key-list" class="dev-card-list"></div><p id="dev-key-status" role="status" aria-live="polite"></p></section><section class="panel"><h2>Issue an intake credential</h2><div class="formgrid"><div class="field"><label for="dev-key-name">Credential name</label><input id="dev-key-name" maxlength="100" placeholder="e.g. Website enquiry intake"></div><div class="field"><label for="dev-key-module">Allowed module</label><select id="dev-key-module">'+kdata.modules.map(m=>option(m.id,m.name,'leads')).join('')+'</select></div><div class="field"><label for="dev-key-expiry">Expiry days</label><input type="number" min="1" max="90" value="30" id="dev-key-expiry"><label class="check"><input type="checkbox" id="dev-key-never-expires"> Never expires</label><small class="muted" id="dev-key-never-warning" hidden>Long-lived keys remain valid until explicitly revoked. Store server-side only and revoke immediately if compromised.</small></div><div class="field"><label>Method</label><div class="permission-info">POST · create new record only</div></div></div><h3>Allowed field IDs</h3><div id="dev-key-fields"></div><button type="button" class="btn" id="dev-issue-key">Generate scoped key</button><p id="dev-issue-status" role="alert"></p><div id="dev-one-time"></div></section><section class="panel"><h2>Integration request</h2><p class="muted">Send a request from your server. Generate a different Idempotency-Key for each new enquiry; retry the same enquiry with the same key. Do not send a human KPM login token.</p><pre id="dev-api-example"></pre><p class="muted">Use only selected field IDs. Returns an opaque new record ID, never record contents. Configure API/Other source and New status on Leads if needed.</p></section>';
  renderKeys();$('dev-refresh-keys').onclick=async()=>{const b=$('dev-refresh-keys');b.disabled=true;try{const fresh=await api(keyRoute);if(current()&&tab==='credentials'){kdata=fresh;renderKeys();show('dev-key-status','Usage refreshed.');}}catch(e){show('dev-key-status',e.message,true);}finally{if(current()&&tab==='credentials')b.disabled=false;}};
  function fields(){
   const m=kdata.modules.find(x=>x.id===$('dev-key-module').value),host=$('dev-key-fields'),b=$('dev-issue-key');
   host.innerHTML=m?m.fields.map(f=>'<label class="check"><input type="checkbox" data-key-field="'+esc(f.id)+'" '+(f.required?'checked disabled':'')+'> '+esc(f.name)+' <small>'+esc(f.id)+' · '+esc(f.type)+'</small>'+(f.required?' · required':'')+'</label>').join('')+(m.blocked.length?'<p class="dev-error">Unsupported required fields: '+esc(m.blocked.join(', '))+'. Adjust the module before issuing.</p>':''):'<p>No eligible modules.</p>';
   b.disabled=!m||!m.fields.length||!!m.blocked.length;
   $('dev-api-example').textContent='POST '+endpoint+'/integration/records/'+(m?.id||'MODULE_ID')+'\nAuthorization: Bearer YOUR_NEW_KEY\nContent-Type: application/json\nIdempotency-Key: unique-enquiry-0001\n\n'+JSON.stringify({values:{[m?.fields.find(f=>f.required)?.id||'name']:'Example enquiry'}},null,2);
  }
  $('dev-key-module').onchange=fields;fields();
  $('dev-key-never-expires').onchange=()=>{const never=$('dev-key-never-expires').checked;$('dev-key-expiry').disabled=never;$('dev-key-never-warning').hidden=!never;};
  $('dev-issue-key').onclick=async()=>{
   const b=$('dev-issue-key'),host=$('dev-one-time');if(host.childElementCount&&!confirm('Discard the currently displayed one-time key? It cannot be recovered.'))return;
   host.replaceChildren();b.disabled=true;show('dev-issue-status','');
   try{const r=await api(keyRoute,'POST',{revision,name:$('dev-key-name').value,module:$('dev-key-module').value,method:'POST',fields:[...root.querySelectorAll('[data-key-field]:checked')].map(x=>x.dataset.keyField),...($('dev-key-never-expires').checked?{neverExpires:true}:{expiryDays:Number($('dev-key-expiry').value)})});
    if(!current()||tab!=='credentials'||!host.isConnected)return;
    host.innerHTML='<div class="dev-notice"><h3>Copy this key now</h3><p>It is shown once. Store it in your server secret manager. Never put it in a website or public repository.</p><div class="field"><label for="dev-generated-key">One-time API key</label><textarea id="dev-generated-key" readonly rows="2" spellcheck="false"></textarea></div><div class="toolbar"><button type="button" class="btn" id="dev-copy-key">Copy key</button><button type="button" class="btn light" id="dev-hide-key">Hide permanently</button></div></div>';
    $('dev-generated-key').value=r.key;
    $('dev-copy-key').onclick=async()=>{try{await navigator.clipboard.writeText($('dev-generated-key').value);show('dev-issue-status','Copied. Store it securely.');}catch{$('dev-generated-key').select();show('dev-issue-status','Copy the selected key manually.');}};
    $('dev-hide-key').onclick=()=>{$('dev-generated-key').value='';host.replaceChildren();show('dev-issue-status','Key hidden. Revoke and replace it if lost.');};
    const fresh=await api(keyRoute);if(current()&&tab==='credentials'){kdata=fresh;renderKeys();}
   }catch(e){show('dev-issue-status',e.message,true);}finally{if(current()&&tab==='credentials')b.disabled=false;}
  };
 }
 function renderKeys(){
  const list=$('dev-key-list');if(!list)return;
  list.innerHTML=kdata.credentials.map(k=>{const status=k.revoked?'Revoked':(k.expires!==0&&k.expires<=Date.now())?'Expired':'Active';
   return '<article class="dev-card"><div class="panel-head"><div><b>'+esc(k.name)+'</b><small>'+esc(kdata.modules.find(m=>m.id===k.module)?.name||k.module)+' · POST only · Key '+esc(k.id.slice(0,8))+'</small></div><span class="badge">'+status+'</span></div><p class="muted">Fields: '+esc(k.fields.map(f=>f.id).join(', '))+'</p><small>'+ (k.expires===0?'Never expires':'Expires '+esc(time(k.expires)))+' · Last use '+esc(time(k.last_used))+' · Today '+esc(k.day_count)+'/500</small>'+(!k.revoked?'<div class="toolbar"><button class="btn danger" type="button" data-key-revoke="'+esc(k.id)+'">Revoke</button></div>':'')+'</article>';
  }).join('')||'<p class="muted">No API credentials issued yet.</p>';
  list.querySelectorAll('[data-key-revoke]').forEach(b=>b.onclick=async()=>{if(!confirm('Revoke this credential? Its server integration will immediately stop accepting requests. Existing records remain.'))return;b.disabled=true;
   try{await api(keyRoute+'/'+b.dataset.keyRevoke,'DELETE');const fresh=await api(keyRoute);if(current()&&tab==='credentials'){kdata=fresh;renderKeys();$('dev-one-time')?.replaceChildren();show('dev-key-status','Credential revoked.');}}
   catch(e){show('dev-key-status',e.message,true);b.disabled=false;}
  });
 }
 shell();
};
})();
