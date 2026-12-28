const ORIGIN='https://kpmprivatelimited.github.io';
const AUTH='https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/auth/account/me';
const TYPES=['Single Line','Picklist','Multi-select Picklist','Address','Email','Phone Number','Multiple Lines','Notes','Description','User Assign','Attachment','Number','Currency','Date','Date & Time','Checkbox','URL','Lookup','Auto Number','Formula'];
const field=(id,name,type='Single Line',extra={})=>({id,name,type,required:false,access:'edit',...extra});
const base=(id,name,fields)=>({id,name,fields,grants:[],archived:false});
const named=(id,name,label)=>base(id,name,[field('name',label,'Single Line',{required:true}),field('notes','Notes','Notes')]);
const DEFAULT={modules:[
base('customers','Customers',[field('name','Customer Name','Single Line',{required:true}),field('email','Email','Email'),field('phone','Phone Number','Phone Number'),field('address','Address','Address'),field('status','Status','Picklist',{options:['Active','Inactive']}),field('notes','Notes','Notes')]),
base('leads','Leads',[field('name','Lead Name','Single Line',{required:true}),field('company','Company'),field('email','Email','Email'),field('phone','Phone Number','Phone Number'),field('source','Source','Picklist',{options:['Website','Google Forms','Facebook','Instagram','WhatsApp','Referral','Other']}),field('status','Status','Picklist',{options:['New','Contacted','Qualified','Converted','Lost']}),field('interest','Interested in'),field('address','Address','Address'),field('followup','Follow-up','Date'),field('notes','Notes','Notes')]),
base('deals','Deals',[field('title','Deal Title','Single Line',{required:true}),field('customer','Customer / Company','Single Line',{required:true}),field('value','Value','Currency'),field('stage','Stage','Picklist',{options:['New','Qualified','Proposal','Negotiation','Won','Lost']}),field('close','Expected close','Date'),field('owner','Owner','User Assign'),field('notes','Notes','Notes')]),
base('invoices','Invoices',[field('number','Invoice reference','Auto Number'),field('customer','Customer','Single Line',{required:true}),field('email','Customer email','Email'),field('date','Invoice date','Date'),field('due','Due date','Date'),field('item','Item'),field('qty','Quantity','Number'),field('price','Unit Price','Currency'),field('subtotal','Subtotal','Formula',{formula:{left:'qty',op:'*',right:'price'}}),field('tax','Tax rate (%)','Number'),field('status','Payment status','Picklist',{options:['Unpaid','Partially paid','Paid','Void']})]),
named('contacts','Contacts','Contact Name'),named('companies','Companies','Company Name'),named('products','Products','Product Name'),named('quotations','Quotations','Quotation Title'),named('partners','Business Partners','Business Name'),named('tasks','Tasks','Task Name'),named('meetings','Meetings','Meeting Title'),named('documents','Documents','Document Name')
]};
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=(s,m)=>{throw new HttpError(s,m)};
const assert=(v,m)=>{if(!v)fail(400,m)};
const ident=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,63}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const label=x=>typeof x==='string'&&x.trim().length>0&&x.length<=100;
const username=x=>typeof x==='string'&&/^[a-zA-Z0-9_.@-]{1,100}$/.test(x);
const text=(x,n)=>typeof x==='string'&&x.length<=n;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e12;
const own=(o,k)=>Object.hasOwn(o,k);
const recordID=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const computed=f=>['Auto Number','Formula'].includes(f.type);
const permitted=(m,u,p)=>u.superAdmin===true||m.grants.some(g=>g.userId===u.id&&g[p]===true);
const visible=(f,u)=>u.superAdmin===true||f.access!=='hidden';
const writable=(f,u)=>!computed(f)&&(u.superAdmin===true||f.access==='edit');
function moduleFor(cfg,id,u,p){const m=cfg.modules.find(x=>x.id===id&&!x.archived);if(!m||!permitted(m,u,p))fail(403,'Module access denied.');return m;}
async function authenticate(req,fetcher=fetch){
 const token=req.headers.get('Authorization')||'';
 if(!/^Bearer [a-f0-9]{64}$/.test(token))fail(401,'Sign in to your KPM Admin account.');
 let r;try{r=await fetcher(AUTH,{headers:{Authorization:token},redirect:'manual'});}catch(e){console.error(JSON.stringify({event:'crm_auth_unavailable',stage:'binding',name:e.name}));fail(503,'KPM authentication is unavailable.');}
 if(r.status===401||r.status===403)fail(401,'Your KPM session is not valid.');
 if(!r.ok){console.error(JSON.stringify({event:'crm_auth_unavailable',stage:'upstream',status:r.status}));fail(503,'KPM authentication is unavailable.');}
 const {user}=await r.json();if(user?.role!=='admin'||!username(user.username)||typeof user.id!=='string'||!user.id)fail(403,'Admin access required.');
 return user;
}
async function body(req,limit=800000){
 const reader=req.body?.getReader();if(!reader)fail(400,'Request body required.');const chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();fail(413,'Request is too large.');}chunks.push(value);}
 const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
 try{const x=JSON.parse(new TextDecoder().decode(bytes));if(!x||typeof x!=='object'||Array.isArray(x))throw Error();return x;}catch{fail(400,'Invalid JSON.');}
}
function checkConfig(input,old,staff=[]){
 assert(Array.isArray(input.modules)&&input.modules.length>0&&input.modules.length<=60,'Choose 1–60 modules.');
 const ids=new Set(),names=new Set();
 const modules=input.modules.map(m=>{
 assert(m&&ident(m.id)&&label(m.name)&&!ids.has(m.id)&&!names.has(m.name.trim().toLowerCase()),'Module names and IDs must be unique.');ids.add(m.id);names.add(m.name.trim().toLowerCase());
 assert(Array.isArray(m.fields)&&m.fields.length<=100,'Too many fields.');
 const fields=[],fids=new Set(),fnames=new Set();
 for(const f of m.fields){
 assert(f&&ident(f.id)&&label(f.name)&&TYPES.includes(f.type)&&!fids.has(f.id)&&!fnames.has(f.name.trim().toLowerCase()),'Field names and IDs must be unique.');fids.add(f.id);fnames.add(f.name.trim().toLowerCase());
 const clean=field(f.id,f.name.trim(),f.type,{required:f.required===true&&!computed(f),access:['edit','read','hidden'].includes(f.access)?f.access:'edit'});
 if(['Picklist','Multi-select Picklist'].includes(f.type)){assert(Array.isArray(f.options)&&f.options.length>0&&f.options.length<=100&&f.options.every(label)&&new Set(f.options).size===f.options.length,'Enter unique picklist options.');clean.options=f.options;}
 if(f.type==='Lookup'){assert(ident(f.target),'Select a lookup module.');clean.target=f.target;}
 if(f.type==='Formula'){assert(f.formula&&ident(f.formula.left)&&ident(f.formula.right)&&['+','-','*','/'].includes(f.formula.op),'Choose two numeric operands and an operator.');clean.formula={left:f.formula.left,right:f.formula.right,op:f.formula.op};}
 fields.push(clean);
 }
 assert(m.archived===true||fields.length>0,'Active modules require at least one field.');
 for(const f of fields.filter(x=>x.type==='Formula')){const operands=[f.formula.left,f.formula.right].map(id=>fields.find(x=>x.id===id));assert(operands.every(x=>x&&['Number','Currency'].includes(x.type)),'Formula operands must be number or currency fields.');}
 const prev=old.modules.find(x=>x.id===m.id);
 // Existing field IDs cannot silently change type; create a new field instead.
 for(const f of fields){const p=prev?.fields.find(x=>x.id===f.id);assert(!p||p.type===f.type,'Existing field types cannot be changed; add a new field instead.');}
 assert(Array.isArray(m.grants)&&m.grants.length<=200,'Invalid module permissions.');
 const users=new Set();const grants=m.grants.map(g=>{assert(g&&username(g.username)&&!users.has(g.username.toLowerCase()),'Grant usernames must be unique and valid.');users.add(g.username.toLowerCase());const person=staff.find(p=>(g.userId?p.id===g.userId:p.username.toLowerCase()===g.username.toLowerCase())&&!p.superAdmin);assert(person,'Select an existing KPM admin account.');return {username:person.username,userId:person.id,read:g.read===true,create:g.read===true&&g.create===true,edit:g.read===true&&g.edit===true,delete:g.read===true&&g.delete===true};});
 return {id:m.id,name:m.name.trim(),archived:m.archived===true,fields,grants};
 });
 for(const m of modules)for(const f of m.fields)if(f.type==='Lookup')assert(modules.some(x=>x.id===f.target&&!x.archived)||m.archived,'Lookup target must be active.');
 assert(old.modules.every(m=>ids.has(m.id)),'Archive modules instead of deleting them.');
 return {modules};
}
function validate(f,v){
 if(v===null||v===undefined||v===''||(Array.isArray(v)&&!v.length)){assert(!f.required,f.name+' is required.');return null;}
 const bad=()=>fail(400,'Invalid value for '+f.name);
 switch(f.type){
 case 'Number':case 'Currency':if(!finite(v))bad();return v;
 case 'Checkbox':if(typeof v!=='boolean'||(f.required&&!v))bad();return v;
 case 'Picklist':if(!f.options.includes(v))bad();return v;
 case 'Multi-select Picklist':if(!Array.isArray(v)||!v.every(x=>f.options.includes(x))||new Set(v).size!==v.length)bad();return v;
 case 'Date':if(!date(v))bad();return v;
 case 'Date & Time':if(!text(v,40)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?Z?$/.test(v)||!Number.isFinite(Date.parse(v)))bad();return v;
 case 'Email':if(!text(v,254)||!/^\S+@[^\s@]+\.[^\s@]+$/.test(v))bad();return v;
 case 'Phone Number':if(!text(v,40)||!/^[+0-9() .-]{5,40}$/.test(v))bad();return v;
 case 'URL':try{if(!text(v,2048)||!['https:','http:'].includes(new URL(v).protocol))bad();}catch{bad();}return v;
 case 'Lookup':if(!recordID(v))bad();return v;
 case 'User Assign':if(!username(v))bad();return v;
 case 'Attachment':if(!v||typeof v!=='object'||!text(v.name,150)||!text(v.data,350000)||!/^[A-Za-z0-9+/]*={0,2}$/.test(v.data)||!['application/pdf','image/png','image/jpeg','text/plain','text/csv'].includes(v.mime))bad();return {name:v.name,mime:v.mime,data:v.data};
 default:if(!text(v,['Multiple Lines','Notes','Description','Address'].includes(f.type)?12000:500))bad();return v;
 }
}
function projected(row,m,u,detail=false){const values=JSON.parse(row.values_json),out=Object.create(null);
 for(const f of m.fields){if(!visible(f,u))continue;let v=values[f.id]??null;if(f.type==='Auto Number')v=m.id.toUpperCase()+'-'+String(row.seq).padStart(6,'0');
 if(f.type==='Formula'){const a=m.fields.find(x=>x.id===f.formula.left),b=m.fields.find(x=>x.id===f.formula.right);if(!a||!b||!visible(a,u)||!visible(b,u))continue;const x=values[a.id],y=values[b.id];v=finite(x)&&finite(y)?({'+':()=>x+y,'-':()=>x-y,'*':()=>x*y,'/':()=>y?x/y:null}[f.formula.op]()) :null;if(v!==null&&!finite(v))v=null;}
 if(f.type==='Attachment'&&v&&!detail)v={name:v.name};out[f.id]=v;}
 return {id:row.id,created:row.created,updated:row.updated,values:out};
}
async function getStaff(req,fetcher){const r=await fetcher(AUTH.replace(/me$/,'admins'),{headers:{Authorization:req.headers.get('Authorization')},redirect:'manual'});if(!r.ok)fail(503,'Admin directory unavailable.');const data=(await r.json()).data;assert(Array.isArray(data),'Invalid admin directory.');return data.filter(x=>typeof x.id==='string'&&username(x.username)).map(x=>({id:x.id,username:x.username,name:x.name,superAdmin:x.superAdmin===true}));}
// Each credential can only pair once or insert responses for one mapped form.
const enquiryMapping={name:'Full name',phone:'Phone number',email:'Email address',company:'Company',interest:'Product of interest',notes:'Enquiry details',address:{street:'Street / Address',city:'City',pin:'PIN Code'}};
const validFormId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{10,200}$/.test(value);
const formTargets=['leads','customers','contacts'];
const formField=f=>['Single Line','Multiple Lines','Description','Notes','Address','Phone Number','Email','URL','Picklist'].includes(f.type);
const token=()=>crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
async function digest(s){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
 return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
}
function formModule(cfg,id){
 const m=cfg.modules.find(x=>x.id===id&&!x.archived&&formTargets.includes(id));
 assert(m,'Choose an active Leads, Customers or Contacts module.');
 return m;
}
function leadDefault(m,f){
 const v=m.id==='leads'&&({source:'Google Forms',status:'New'})[f.id];
 return v&&f.type==='Picklist'&&f.options.includes(v)?v:null;
}
async function manageForms(req,db,cfg,u,id,now,json){
 if(u.superAdmin!==true)fail(403,'Super Admin access required.');
 const audit=(action,target)=>db.prepare('INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE changes()=1').bind(u.username,action,target,now);
 if(!id&&req.method==='GET'){
  const list=await db.prepare('SELECT id,form_id,name,module,mapping,expires,connected,last_import,imported FROM crm_forms ORDER BY created DESC').all();
  return json({forms:list.results.map(r=>({...r,mapping:JSON.parse(r.mapping)}))});
 }
 if(id&&req.method==='DELETE'){
  const [r]=await db.batch([db.prepare('DELETE FROM crm_forms WHERE id=?').bind(id),audit('Disconnect Google Form',id)]);
  if(!r.meta.changes)fail(404,'Connection not found.');
  return json({ok:true});
 }
 if(id||req.method!=='POST')fail(405,'Method not allowed.');
 const data=await body(req,16384),m=formModule(cfg,data.module);
 const create=data.create===true&&m.id==='leads';
 if(create)data.mapping=enquiryMapping;
 assert(label(data.name)&&(create||validFormId(data.formId)),'Enter a name and a Google Form editor link.');
 const mapping=Object.create(null);
 for(const f of m.fields){
  const q=data.mapping?.[f.id];
  if(!q){assert(!f.required||computed(f)||leadDefault(m,f),'Map the required field '+f.name+'.');continue}
  if(f.type==='Address'&&q&&typeof q==='object'&&!Array.isArray(q)){
   const parts=['street','city','pin'];
   assert(Object.keys(q).length===parts.length&&parts.every(k=>own(q,k)&&typeof q[k]==='string'&&q[k].trim()&&q[k].length<=250)&&new Set(parts.map(k=>q[k].trim())).size===parts.length,'Map three distinct address questions for '+f.name+'.');
   mapping[f.id]=Object.fromEntries(parts.map(k=>[k,q[k].trim()]));
  }else{
   assert(formField(f)&&typeof q==='string'&&q.trim()&&q.length<=250,'Invalid question for '+f.name+'.');
   mapping[f.id]=q.trim();
  }
 }
 assert(Object.keys(mapping).length,'Map at least one question.');
 const key=token(),link=crypto.randomUUID(),expires=Date.now()+30*60000;
 const stmt=db.prepare('INSERT INTO crm_forms(id,form_id,name,module,mapping,token_hash,expires,created) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(form_id) DO NOTHING')
  .bind(link,create?'pending:'+link:data.formId,data.name.trim(),m.id,JSON.stringify(mapping),await digest(key),expires,now);
 const [r]=await db.batch([stmt,audit('Set up Google Form',link)]);
 if(!r.meta.changes)fail(409,'This form already has a connection. Disconnect it before setting it up again.');
 return json({id:link,key,expires,mapping},201);
}
async function receiveForm(req,db,now,json){
 const credential=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'');
 if(!credential)fail(401,'A Google Forms connection is required.');
 const hash=await digest(credential[1]);
 const link=await db.prepare('SELECT * FROM crm_forms WHERE token_hash=?').bind(hash).first();
 if(!link)fail(401,'Connection expired or disconnected.');
 const data=await body(req,65536);
 const creating=link.form_id==='pending:'+link.id;
 if(!validFormId(data.formId)||(!creating&&data.formId!==link.form_id))fail(403,'Wrong Google Form.');
 if(!link.connected){
  if(data.action!=='pair'||link.expires<=Date.now())fail(403,'Set up this connection again.');
  const key=token();
  const res=await db.batch([
   db.prepare('UPDATE OR IGNORE crm_forms SET form_id=?,token_hash=?,expires=NULL,connected=? WHERE id=? AND token_hash=? AND connected IS NULL AND expires>?').bind(data.formId,await digest(key),now,link.id,hash,Date.now()),
   db.prepare("INSERT INTO crm_audit(actor,action,target,created) SELECT 'Google Forms','Connect form',?,? WHERE changes()=1").bind(link.id,now)
  ]);
  if(!res[0].meta.changes)fail(409,'This form is already connected or the pairing code has been used.');
  return json({key});
 }
 assert(data.action==='submit'&&typeof data.responseId==='string'&&/^[a-zA-Z0-9_-]{1,512}$/.test(data.responseId),'Invalid form response.');
 assert(data.answers&&typeof data.answers==='object'&&!Array.isArray(data.answers),'Missing answers.');
 const state=await db.prepare('SELECT revision,data FROM crm_config WHERE id=1').first();
 const m=formModule(JSON.parse(state.data),link.module),mapping=JSON.parse(link.mapping),values=Object.create(null);
 for(const key of Object.keys(mapping))assert(m.fields.some(f=>f.id===key&&formField(f)),'CRM fields changed. Reconnect this form.');
 for(const f of m.fields){
  if(computed(f))continue;
  const answer=own(mapping,f.id)?data.answers[f.id]:leadDefault(m,f);
  values[f.id]=validate(f,typeof answer==='string'?answer.trim():answer);
 }
 const rid=crypto.randomUUID();
 // D1 executes the batch transactionally. A duplicate, revoked key or schema change cannot create a record.
 const [receipt]=await db.batch([
  db.prepare('INSERT OR IGNORE INTO crm_form_receipts(form_id,response_id,record_id) SELECT form_id,?,? FROM crm_forms WHERE id=? AND token_hash=? AND (SELECT revision FROM crm_config WHERE id=1)=?').bind(data.responseId,rid,link.id,hash,state.revision),
  db.prepare('INSERT INTO crm_records(id,module,values_json,created,updated) SELECT ?,?,?,?,? WHERE changes()=1').bind(rid,m.id,JSON.stringify(values),now,now),
  db.prepare("INSERT INTO crm_audit(actor,action,target,created) SELECT 'Google Forms','Import response',?,? WHERE changes()=1").bind(m.id+'/'+rid,now),
  db.prepare('UPDATE crm_forms SET imported=imported+1,last_import=? WHERE id=? AND changes()=1').bind(now,link.id)
 ]);
 if(receipt.meta.changes)return json({accepted:true},201);
 if(await db.prepare('SELECT 1 AS seen FROM crm_form_receipts WHERE form_id=? AND response_id=?').bind(link.form_id,data.responseId).first())return json({duplicate:true});
 fail(409,'Connection or CRM configuration changed.');
}

// Lead workflow is additive: the original Lead remains the source of truth.
const leadField=(m,kind)=>{const specs={
 name:[['name'],['lead name','contact name','company name','name'],['Single Line']],
 company:[['company','customer'],['company','customer / company','company name','organization','account name'],['Single Line']],
 email:[['email'],['email','email id','email address','customer email'],['Email']],
 phone:[['phone'],['phone','phone number','mobile','mobile number'],['Phone Number']],
 address:[['address'],['address','mailing address','billing address'],['Address']],
 notes:[['notes'],['notes','description'],['Notes','Description','Multiple Lines']],
 interest:[['interest'],['interested in','product of interest','product interest'],['Single Line']],
 owner:[['owner','assigned_to','user_assign'],['owner','lead owner','user assign','assigned to'],['User Assign']],
 followup:[['followup'],['follow-up','follow-up date','next follow-up'],['Date']],
 status:[['status'],['status','lead status'],['Picklist']],
 source:[['source'],['source','lead source'],['Picklist']],
 title:[['title'],['deal title','deal name','title','name'],['Single Line']],
 stage:[['stage'],['stage','deal stage'],['Picklist']],
 value:[['value'],['value','deal value','amount'],['Currency','Number']],
 close:[['close'],['expected close','closing date','expected closing date'],['Date']]
 }[kind];if(!specs)return null;
 const [ids,names,types]=specs;
 return m.fields.find(f=>types.includes(f.type)&&ids.includes(f.id))||m.fields.find(f=>types.includes(f.type)&&names.includes(f.name.trim().toLowerCase()))||null;};
const leadKinds=['Note','Call','Meeting','Follow-up'];
const nextTimestamp=old=>new Date(Math.max(Date.now(),(Date.parse(old.updated)||0)+1)).toISOString();
const fieldValue=(m,kind,values,u)=>{const f=leadField(m,kind);return f&&visible(f,u)?values[f.id]??null:null;};
function conversionLinks(row,cfg,u){if(!row)return null;const links=[];
 for(const [module,id] of [['contacts',row.contact_id],['companies',row.company_id],['deals',row.deal_id]])if(id&&cfg.modules.some(m=>m.id===module&&!m.archived&&permitted(m,u,'read')))links.push({module,id});
 return {created:row.created,links};}
function duplicateSpec(m,values,u){
 const criteria=[];
 const normalize=(v,k)=>k==='phone'?v.replace(/[+() .-]/g,''):v.trim().toLowerCase();
 const add=(kind)=>{const f=leadField(m,kind);if(!f||!visible(f,u))return;
  const val=values[f.id];if(typeof val!=='string'||!val.trim())return;
  const raw='CAST(json_extract(values_json, ?) AS TEXT)';
  const norm=kind==='phone'?['+','(',')',' ','.','-'].reduce((s,c)=>"replace("+s+",'"+c+"','')",raw):'lower(trim('+raw+'))';
  criteria.push({sql:norm+' = ?',args:['$.'+f.id,normalize(val,kind)]});
 };
 if(m.id==='contacts'){add('name');add('email');add('phone');}
 if(m.id==='companies')add('name');
 if(m.id==='deals'){add('title');add('company');}
 assert(criteria.length&&(m.id!=='deals'||criteria.length===2),'Cannot safely find duplicates in '+m.name+'; check the required visible identity fields.');
 return {sql:'('+criteria.map(c=>c.sql).join(m.id==='deals'?' AND ':' OR ')+')',args:criteria.flatMap(c=>c.args)};
}
async function prepareConversion(db,cfg,u,lead,row,data){
 const raw=JSON.parse(row.values_json),status=leadField(lead,'status');
 assert(status&&writable(status,u)&&status.options.includes('Qualified')&&status.options.includes('Converted'),'Configure editable Qualified and Converted lead status options first.');
 assert(raw[status.id]==='Qualified','Save this lead with Qualified status before converting.');
 const name=fieldValue(lead,'name',raw,u);assert(typeof name==='string'&&name.trim(),'A visible lead name is required.');
 const company=fieldValue(lead,'company',raw,u),interest=fieldValue(lead,'interest',raw,u);
 const plans=[];
 const target=async(mid,entries)=>{
  const m=moduleFor(cfg,mid,u,'read'),values=Object.create(null),matched=new Set();
  const identity=mid==='deals'?'title':'name';
  // Never move a hidden field or write a field denied by the destination layout.
  for(const [kind,value] of entries){if(value===null||value===undefined||value==='')continue;
   const f=leadField(m,kind);if(!f||!visible(f,u))continue;
   if(f.type==='User Assign'&&typeof value==='string'&&value.toLowerCase()!==u.username.toLowerCase()&&!m.grants.some(g=>g.read&&g.username.toLowerCase()===value.toLowerCase()))continue;
   if(writable(f,u))try{values[f.id]=validate(f,value);matched.add(kind);}catch(e){if(kind===identity||kind==='company'&&mid==='deals')throw e;}
   else if([identity,'email','phone'].includes(kind)||kind==='company'&&mid==='deals')try{values[f.id]=validate(f,value);}catch(e){if(kind===identity||kind==='company')throw e;} // compare visible identities without writing them
  }
  const identityField=leadField(m,identity);
  assert(identityField&&visible(identityField,u)&&typeof values[identityField.id]==='string','Configure a visible '+identity+' field in '+m.name+' before converting.');
  const duplicate=duplicateSpec(m,values,u);
  const candidateRows=(await db.prepare('SELECT * FROM crm_records WHERE module=? AND deleted=0 AND '+duplicate.sql+' ORDER BY seq DESC LIMIT 51').bind(mid,...duplicate.args).all()).results;
  assert(candidateRows.length<=50,'Too many possible matches in '+m.name+'. Clean up duplicates before converting.');
  const required=m.fields.filter(f=>f.required&&!computed(f)&&(!own(values,f.id)||values[f.id]===null||!writable(f,u))).map(f=>visible(f,u)?f.name:'A restricted required field');
  // Unwritable identity fields may locate an existing record but cannot be written.
  const canCreate=permitted(m,u,'create')&&!required.length&&writable(identityField,u)&&
   (mid!=='deals'||writable(leadField(m,'company'),u));
  const writableValues=Object.fromEntries(Object.entries(values).filter(([id])=>writable(m.fields.find(f=>f.id===id),u)));
  for(const f of m.fields)if(writable(f,u)&&!computed(f)&&!own(writableValues,f.id)&&!f.required)writableValues[f.id]=null;
  const candidates=candidateRows.map(r=>{
   const v=projected(r,m,u).values,details=[];
   for(const kind of [identity,'email','phone','company']){const f=leadField(m,kind),value=f&&v[f.id];if(value&&!details.some(x=>x.label===f.name))details.push({label:f.name,value});}
   return {id:r.id,details};
  });
  plans.push({mid,m,values:writableValues,duplicate,candidates,canCreate,required,
   mapped:m.fields.filter(f=>visible(f,u)&&own(writableValues,f.id)&&writableValues[f.id]!==null).map(f=>({label:f.name,value:writableValues[f.id]})),
   unmapped:entries.filter(([k,v])=>v!==null&&v!==undefined&&v!==''&&!matched.has(k)).map(([k])=>k)});
 };
 const sourceEntries=(...keys)=>keys.map(k=>[k,fieldValue(lead,k,raw,u)]);
 await target('contacts',[['name',name],...sourceEntries('email','phone','address','notes','company','interest','source','owner')]);
 if(typeof company==='string'&&company.trim())await target('companies',[['name',company],...sourceEntries('address','notes')]);
 if(data.createDeal===true){
  const title=(typeof data.dealTitle==='string'&&data.dealTitle.trim())||((typeof interest==='string'&&interest.trim())?interest+' · '+name:name+' · Opportunity');
  assert(text(title,500),'Enter a deal title up to 500 characters.');
  if(data.dealValue!==undefined&&data.dealValue!==null)assert(finite(data.dealValue)&&data.dealValue>=0,'Enter a valid non-negative deal value.');
  if(data.dealClose!==undefined&&data.dealClose!==null&&data.dealClose!=='')assert(date(data.dealClose),'Enter a valid expected close date.');
  await target('deals',[['title',title],['company',company||name],['stage','Qualified'],['value',data.dealValue??null],['close',data.dealClose??null],...sourceEntries('notes','owner','interest')]);
 }
 return {status,raw,plans};
}
async function manageLeadWorkflow(req,db,cfg,rev,u,rid,action,json){
 const lead=moduleFor(cfg,'leads',u,'read'),row=await db.prepare('SELECT * FROM crm_records WHERE id=? AND module=\'leads\' AND deleted=0').bind(rid).first();
 if(!row)fail(404,'Lead not found.');
 const prior=()=>db.prepare('SELECT * FROM crm_lead_conversions WHERE lead_id=?').bind(rid).first();
 const previous=await prior(),now=nextTimestamp(row),basePath='leads/'+rid;
 if(!action&&req.method==='GET'){
  const activities=(await db.prepare('SELECT actor,kind,summary,followup,created FROM crm_lead_activities WHERE lead_id=? ORDER BY seq DESC LIMIT 100').bind(rid).all()).results;
  const raw=JSON.parse(row.values_json),status=leadField(lead,'status'),followup=leadField(lead,'followup');
  return json({activities:followup&&visible(followup,u)?activities:activities.map(a=>({...a,followup:null})),conversion:conversionLinks(previous,cfg,u),canLog:permitted(lead,u,'edit'),canSetFollowup:!!followup&&writable(followup,u)&&permitted(lead,u,'edit'),
   canConvert:!previous&&permitted(lead,u,'edit')&&!!status&&writable(status,u)&&raw[status.id]==='Qualified',
   savedStatus:status&&visible(status,u)?raw[status.id]??null:null});
 }
 if(req.method!=='POST'||!['activity','preview','convert'].includes(action))fail(405,'Method not allowed.');
 moduleFor(cfg,'leads',u,'edit');
 if(action==='convert'&&previous)return json({alreadyConverted:true,conversion:conversionLinks(previous,cfg,u)});
 const data=await body(req,16000);
 if(data.revision!==rev||data.updated!==row.updated)fail(409,'Lead or layout changed; reopen it before continuing.');
 const audit=(action,target)=>db.prepare('INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE changes()=1').bind(u.username,action,target,now);
 if(action==='activity'){
  assert(leadKinds.includes(data.kind),'Choose a valid activity type.');
  assert(typeof data.summary==='string'&&data.summary.trim().length>0&&data.summary.length<=2000,'Enter activity notes (up to 2,000 characters).');
  const values=JSON.parse(row.values_json);let followup=null;
  if(own(data,'followup')){const f=leadField(lead,'followup');if(!f||!writable(f,u))fail(403,'Follow-up is not editable.');
   assert(data.followup===null||date(data.followup),'Enter a valid follow-up date.');
   followup=validate(f,data.followup);values[f.id]=followup;
  }
  const results=await db.batch([
   db.prepare('UPDATE crm_records SET values_json=?,updated=? WHERE id=? AND module=\'leads\' AND updated=? AND deleted=0 AND (SELECT revision FROM crm_config WHERE id=1)=?').bind(JSON.stringify(values),now,rid,row.updated,rev),
   db.prepare('INSERT INTO crm_lead_activities(lead_id,actor,kind,summary,followup,created) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(rid,u.username,data.kind,data.summary.trim(),followup,now),
   audit('Log lead activity',basePath)
  ]);
  if(results[0].meta.changes!==1)fail(409,'Lead or layout changed; reopen it.');
  return json({ok:true,updated:now},201);
 }
 if(previous)fail(409,'Lead was already converted.');
 const plan=await prepareConversion(db,cfg,u,lead,row,data);
 if(action==='preview')return json({targets:plan.plans.map(p=>({module:p.mid,name:p.m.name,candidates:p.candidates,canCreate:p.canCreate,missingRequired:p.required,mapped:p.mapped,unmapped:p.unmapped}))});
 assert(data.choices&&typeof data.choices==='object'&&!Array.isArray(data.choices),'Choose how each target is handled.');
 const op=crypto.randomUUID(),chosen=Object.create(null),guards=[],args=[];
 for(const p of plan.plans){
  const pick=data.choices[p.mid];assert(own(data.choices,p.mid),'Confirm each conversion target.');
  if(p.candidates.length){assert(recordID(pick)&&p.candidates.some(c=>c.id===pick),'Possible duplicate in '+p.m.name+'. Select the existing record to reuse.');chosen[p.mid]={id:pick,new:false};}
  else{assert(pick===null&&p.canCreate,'Select an authorized target or configure missing required fields in '+p.m.name+'.');chosen[p.mid]={id:crypto.randomUUID(),new:true};}
  // Recheck matching records in the same D1 transaction; concurrent conversions cannot create duplicates.
  const {id,new:isNew}=chosen[p.mid];
  guards.push((isNew?'NOT ':'')+'EXISTS(SELECT 1 FROM crm_records WHERE module=? AND deleted=0 AND '+p.duplicate.sql+(isNew?'':' AND id=?')+')');args.push(p.mid,...p.duplicate.args,...(isNew?[]:[id]));
 }
 assert(Object.keys(data.choices).length===plan.plans.length,'Unexpected conversion target.');
 const statements=[
  db.prepare('INSERT OR IGNORE INTO crm_lead_conversions(lead_id,operation_id,contact_id,company_id,deal_id,actor,created) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM crm_records WHERE id=? AND module=\'leads\' AND updated=? AND deleted=0 AND json_extract(values_json,?)=\'Qualified\') AND (SELECT revision FROM crm_config WHERE id=1)=? AND '+guards.join(' AND '))
   .bind(rid,op,chosen.contacts.id,chosen.companies?.id??null,chosen.deals?.id??null,u.username,now,rid,row.updated,'$.'+plan.status.id,rev,...args)
 ];
 const gate="EXISTS(SELECT 1 FROM crm_lead_conversions WHERE lead_id=? AND operation_id=?)";
 for(const p of plan.plans){if(!chosen[p.mid].new)continue;
  statements.push(db.prepare('INSERT INTO crm_records(id,module,values_json,created,updated) SELECT ?,?,?,?,? WHERE '+gate).bind(chosen[p.mid].id,p.mid,JSON.stringify(p.values),now,now,rid,op));
  statements.push(db.prepare('INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE '+gate).bind(u.username,'Create conversion record',p.mid+'/'+chosen[p.mid].id,now,rid,op));
 }
 plan.raw[plan.status.id]='Converted';
 statements.push(db.prepare('UPDATE crm_records SET values_json=?,updated=? WHERE id=? AND '+gate).bind(JSON.stringify(plan.raw),now,rid,rid,op));
 statements.push(db.prepare('INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE '+gate).bind(u.username,'Convert lead',basePath,now,rid,op));
 const result=await db.batch(statements),converted=await prior();
 if(!result[0].meta.changes){if(converted)return json({alreadyConverted:true,conversion:conversionLinks(converted,cfg,u)});fail(409,'Possible duplicate, record or layout changed; reopen the lead and preview again.');}
 return json({conversion:conversionLinks(converted,cfg,u)},201);
}

// Developer Tools: deliberately bounded manual functions and server-side, write-only intake.
const functionTypes=new Set(['Single Line','Picklist','Multiple Lines','Notes','Description','User Assign','Number','Currency','Date','Date & Time','Checkbox']);
const apiTypes=new Set(['Single Line','Picklist','Multi-select Picklist','Email','Phone Number','Address','Multiple Lines','Notes','Description','Number','Currency','Date','Date & Time','Checkbox','URL']);
const numeric=f=>['Number','Currency'].includes(f.type);
const emptyValue=v=>v===null||v===undefined||v===''||(Array.isArray(v)&&!v.length);
const functionField=f=>f.access==='edit'&&functionTypes.has(f.type);
const conditionOps=f=>['equals','not_equals','is_empty','is_not_empty',...(numeric(f)?['gt','gte','lt','lte']:[])];
function normalizedValue(f,v){return validate(f,typeof v==='string'?v.trim():v);}
function allowedAssignment(m,u,f,v){if(f.type==='User Assign'&&v)assert(v.toLowerCase()===u.username.toLowerCase()||m.grants.some(g=>g.read&&g.username.toLowerCase()===v.toLowerCase()),'Choose a user granted module read access.');return v;}
function functionDefinition(m,u,raw){
 assert(raw&&Array.isArray(raw.conditions)&&raw.conditions.length<=5&&Array.isArray(raw.actions)&&raw.actions.length>=1&&raw.actions.length<=5,'Use up to five conditions and one to five actions.');
 const get=id=>{const f=m.fields.find(x=>x.id===id&&functionField(x));assert(f,'Use a supported editable field from this module.');return f;};
 const conditions=raw.conditions.map(c=>{assert(c&&typeof c==='object','Invalid condition.');const f=get(c.field);assert(conditionOps(f).includes(c.op),'Unsupported condition.');if(['is_empty','is_not_empty'].includes(c.op))return {field:f.id,op:c.op};const value=normalizedValue(f,c.value);assert(value!==null,'Choose an explicit comparison value or use an empty condition.');if(['gt','gte','lt','lte'].includes(c.op))assert(finite(value),'Enter a bounded numeric comparison.');return {field:f.id,op:c.op,value};});
 const seen=new Set();
 const actions=raw.actions.map(a=>{
  assert(a&&typeof a==='object','Invalid action.');const f=get(a.field);assert(!seen.has(f.id)&&['set','clear',...(numeric(f)?['add']:[])].includes(a.op),'Use each action field only once with a supported operation.');seen.add(f.id);
  let value=null;if(a.op==='set'){value=normalizedValue(f,a.value);assert(value!==null,'Use Clear to remove a value.');allowedAssignment(m,u,f,value);}
  if(a.op==='clear')validate(f,null);
  if(a.op==='add'){assert(finite(a.value),'Enter a bounded number to add.');value=a.value;}
  if(m.id==='leads'&&f.id===leadField(m,'status')?.id)assert(a.op==='set'&&value!=='Converted','Use the lead conversion flow for Converted status.');
  return {field:f.id,op:a.op,...(a.op==='clear'?{}:{value})};
 });
 return {conditions,actions};
}
function evaluateFunction(m,u,def,row){
 const values=Object.assign(Object.create(null),JSON.parse(row.values_json));
 const matches=def.conditions.every(c=>{
  const actual=values[c.field]??null;
  switch(c.op){case 'is_empty':return emptyValue(actual);case 'is_not_empty':return !emptyValue(actual);case 'equals':return actual===c.value;case 'not_equals':return actual!==c.value;case 'gt':return finite(actual)&&actual>c.value;case 'gte':return finite(actual)&&actual>=c.value;case 'lt':return finite(actual)&&actual<c.value;case 'lte':return finite(actual)&&actual<=c.value;default:return false;}
 });
 if(!matches)return {matched:false,changes:[],values};
 const changes=[];
 for(const a of def.actions){const f=m.fields.find(x=>x.id===a.field),before=values[f.id]??null;
  if(m.id==='leads'&&f.id===leadField(m,'status')?.id&&before==='Converted')fail(409,'Converted leads cannot have status changed by a custom function.');
  let after=a.op==='clear'?null:a.value;if(a.op==='add'){assert(finite(before),'Set a numeric value before adding to '+f.name+'.');after=before+a.value;}
  after=allowedAssignment(m,u,f,validate(f,after));if(before!==after)changes.push({field:f.id,label:f.name,before,after});values[f.id]=after;
 }
 assert(JSON.stringify(values).length<700000,'Record is too large.');
 return {matched:true,changes,values};
}
function functionModule(cfg,id,u){return moduleFor(cfg,id,u,'edit');}
function functionMetadata(cfg){return cfg.modules.filter(m=>!m.archived).map(m=>({id:m.id,name:m.name,fields:m.fields.filter(functionField).map(f=>({id:f.id,name:f.name,type:f.type,required:f.required===true,options:f.options,conditionOps:conditionOps(f),actionOps:['set',...(!f.required?['clear']:[]),...(numeric(f)?['add']:[])],...(f.type==='User Assign'?{assignees:m.grants.filter(g=>g.read).map(g=>g.username)}:{})}))})).filter(m=>m.fields.length);}
async function manageFunctions(req,db,cfg,rev,u,id,action,now,json){
 if(u.superAdmin!==true)fail(403,'Super Admin access required.');
 const audit=(a,t)=>db.prepare('INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE changes()=1').bind(u.username,a,t,now);
 if(!id&&req.method==='GET'){
  const functions=(await db.prepare('SELECT id,name,module,revision,definition,archived,created,updated,(SELECT COUNT(*) FROM crm_function_runs WHERE function_id=crm_custom_functions.id) AS runs FROM crm_custom_functions ORDER BY archived,updated DESC LIMIT 200').all()).results;
  return json({functions:functions.map(f=>({...f,definition:JSON.parse(f.definition)})),modules:functionMetadata(cfg)});
 }
 if(!id&&req.method==='POST'){
  const data=await body(req,24000);if(data.revision!==rev)fail(409,'CRM layout changed; refresh before creating a function.');assert(label(data.name),'Enter a function name.');
  const m=functionModule(cfg,data.module,u),def=functionDefinition(m,u,data.definition),fid=crypto.randomUUID();
  const r=await db.batch([db.prepare('INSERT OR IGNORE INTO crm_custom_functions(id,name,module,revision,definition,actor,created,updated) SELECT ?,?,?,1,?,?,?,? WHERE (SELECT revision FROM crm_config WHERE id=1)=? AND (SELECT COUNT(*) FROM crm_custom_functions WHERE archived=0)<100').bind(fid,data.name.trim(),m.id,JSON.stringify(def),u.username,now,now,rev),audit('Create custom function',fid)]);
  if(r[0].meta.changes!==1)fail(409,'Function name already exists, limit reached or layout changed.');
  return json({id:fid,revision:1},201);
 }
 if(!id)fail(405,'Method not allowed.');
 const stored=await db.prepare('SELECT * FROM crm_custom_functions WHERE id=?').bind(id).first();if(!stored)fail(404,'Function not found.');
 if(action==='runs'&&req.method==='GET'){
  const rows=(await db.prepare('SELECT module,record_id,actor,changes,created FROM crm_function_runs WHERE function_id=? ORDER BY seq DESC LIMIT 50').bind(id).all()).results;return json({rows});
 }
 if(!action&&req.method==='DELETE'){
  const data=await body(req,2000);assert(Number.isInteger(data.functionRevision),'Function revision required.');
  const r=await db.batch([db.prepare('UPDATE crm_custom_functions SET archived=1,revision=revision+1,updated=? WHERE id=? AND revision=? AND archived=0').bind(now,id,data.functionRevision),audit('Archive custom function',id)]);
  if(r[0].meta.changes!==1)fail(409,'Function changed or was archived.');return json({ok:true});
 }
 if(stored.archived)fail(409,'Function is archived.');
 if(!action&&req.method==='PUT'){
  const data=await body(req,24000);assert(label(data.name)&&data.module===stored.module,'Enter a valid name; a saved function stays in its original module.');
  if(data.functionRevision!==stored.revision||data.revision!==rev)fail(409,'Function or layout changed.');
  const m=functionModule(cfg,stored.module,u),def=functionDefinition(m,u,data.definition);
  const r=await db.batch([db.prepare('UPDATE OR IGNORE crm_custom_functions SET name=?,definition=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND archived=0 AND (SELECT revision FROM crm_config WHERE id=1)=?').bind(data.name.trim(),JSON.stringify(def),now,id,stored.revision,rev),audit('Update custom function',id)]);
  if(r[0].meta.changes!==1)fail(409,'Function name, layout or revision changed.');return json({id,revision:stored.revision+1});
 }
 if(!['preview','run'].includes(action)||req.method!=='POST')fail(405,'Method not allowed.');
 const data=await body(req,4000);
 if(data.revision!==rev||data.functionRevision!==stored.revision)fail(409,'Function or layout changed; refresh before continuing.');
 assert(recordID(data.recordId),'Select a record.');
 const m=functionModule(cfg,stored.module,u),def=functionDefinition(m,u,JSON.parse(stored.definition));
 const row=await db.prepare('SELECT * FROM crm_records WHERE id=? AND module=? AND deleted=0').bind(data.recordId,m.id).first();if(!row)fail(404,'Record not found in this module.');
 const result=evaluateFunction(m,u,def,row),out={matched:result.matched,changes:result.changes,updated:row.updated};
 if(action==='preview')return json(out);
 if(data.updated!==row.updated)fail(409,'Record changed; preview again.');
 if(!result.matched||!result.changes.length)return json({...out,applied:false});
 const timestamp=nextTimestamp(row);
 const r=await db.batch([
  db.prepare('UPDATE crm_records SET values_json=?,updated=? WHERE id=? AND module=? AND updated=? AND deleted=0 AND (SELECT revision FROM crm_config WHERE id=1)=? AND EXISTS(SELECT 1 FROM crm_custom_functions WHERE id=? AND revision=? AND archived=0)').bind(JSON.stringify(result.values),timestamp,row.id,m.id,row.updated,rev,id,stored.revision),
  db.prepare('INSERT INTO crm_function_runs(function_id,module,record_id,actor,changes,created) SELECT ?,?,?,?,?,? WHERE changes()=1').bind(id,m.id,row.id,u.username,result.changes.length,timestamp),
  audit('Run custom function',m.id+'/'+row.id)
 ]);
 if(r[0].meta.changes!==1)fail(409,'Record, layout or function changed; preview again.');
 return json({...out,applied:true,updated:timestamp});
}
const apiModuleAllowed=m=>!!m&&!m.archived&&(m.id==='leads'||/^m[a-f0-9]{32}$/.test(m.id));
function intakeField(m,f){
 if(f.access!=='edit'||!apiTypes.has(f.type))return false;
 if(m.id==='leads'&&['status','source','followup','owner'].some(k=>leadField(m,k)?.id===f.id))return false;
 return true;
}
function intakeDefault(m,f){
 if(m.id!=='leads'||f.type!=='Picklist')return null;
 if(leadField(m,'status')?.id===f.id)return f.options.includes('New')?'New':null;
 if(leadField(m,'source')?.id===f.id)return f.options.includes('API')?'API':f.options.includes('Other')?'Other':null;
 return null;
}
function intakeModules(cfg){
 return cfg.modules.filter(apiModuleAllowed).map(m=>({
  id:m.id,name:m.name,fields:m.fields.filter(f=>intakeField(m,f)).map(f=>({id:f.id,name:f.name,type:f.type,required:f.required===true})),
  blocked:m.fields.filter(f=>f.required&&!computed(f)&&!intakeField(m,f)&&intakeDefault(m,f)===null).map(f=>f.name)
 }));
}
function intakeScope(cfg,mid,fields){
 const m=cfg.modules.find(x=>x.id===mid&&apiModuleAllowed(x));assert(m,'Only active Leads and custom modules may receive intake records.');
 assert(Array.isArray(fields)&&fields.length>=1&&fields.length<=30&&new Set(fields).size===fields.length&&fields.every(id=>typeof id==='string'&&m.fields.some(f=>f.id===id&&intakeField(m,f))),'Select 1–30 supported editable field IDs.');
 for(const f of m.fields)if(f.required&&!computed(f))assert(fields.includes(f.id)||intakeDefault(m,f)!==null,'Map required field '+f.name+' or make it optional before issuing a credential.');
 return m;
}
const intakeToken=()=> 'kpm_api_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const apiActor=id=>'CRM API '+id.slice(0,8);
async function manageIntakeCredentials(req,db,cfg,rev,u,id,now,json){
 if(u.superAdmin!==true)fail(403,'Super Admin access required.');
 if(!id&&req.method==='GET'){
  const rows=(await db.prepare('SELECT id,name,module,method,fields,created,expires,revoked,last_used,day_count,day_window FROM crm_api_credentials ORDER BY CASE WHEN revoked IS NULL AND expires>? THEN 0 ELSE 1 END,created DESC LIMIT 200').bind(Date.now()).all()).results;
  return json({credentials:rows.map(({day_window,...r})=>({...r,fields:JSON.parse(r.fields),day_count:day_window===Math.floor(Date.now()/86400000)?r.day_count:0})),modules:intakeModules(cfg),limits:{perMinute:30,perDay:500,maxActive:20}});
 }
 const audit=(a,t)=>db.prepare('INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE changes()=1').bind(u.username,a,t,now);
 if(id&&req.method==='DELETE'){
  const r=await db.batch([db.prepare('UPDATE crm_api_credentials SET revoked=? WHERE id=? AND revoked IS NULL').bind(now,id),audit('Revoke API credential',id)]);
  if(!r[0].meta.changes)fail(404,'Active credential not found.');return json({ok:true});
 }
 if(id||req.method!=='POST')fail(405,'Method not allowed.');
 const data=await body(req,12000);assert(label(data.name)&&data.method==='POST'&&Number.isInteger(data.expiryDays)&&data.expiryDays>=1&&data.expiryDays<=90,'Use a name, POST method and 1–90 expiry days.');
 if(data.revision!==rev)fail(409,'CRM layout changed; refresh before issuing.');
 const m=intakeScope(cfg,data.module,data.fields),key=intakeToken(),cid=crypto.randomUUID(),expires=Date.now()+data.expiryDays*86400000;
 const fields=m.fields.filter(f=>data.fields.includes(f.id)).map(f=>({id:f.id,type:f.type})); // stable typed field IDs
 const r=await db.batch([
  db.prepare("INSERT INTO crm_api_credentials(id,name,module,method,fields,token_hash,actor,created,expires) SELECT ?,?,?,'POST',?,?,?,?,? WHERE (SELECT revision FROM crm_config WHERE id=1)=? AND (SELECT COUNT(*) FROM crm_api_credentials WHERE revoked IS NULL AND expires>?)<20").bind(cid,data.name.trim(),m.id,JSON.stringify(fields),await digest(key),u.username,now,expires,rev,Date.now()),
  audit('Issue scoped API credential',cid)
 ]);
 if(r[0].meta.changes!==1)fail(409,'Layout changed or twenty active credentials already exist.');
 return json({id:cid,key,module:m.id,method:'POST',fields,expires},201);
}
async function receiveIntake(req,db,mid,now,json){
 if(req.method!=='POST')fail(405,'Only POST intake is supported.');
 if(req.headers.has('Origin'))fail(403,'Use a server-to-server integration, not a browser API credential.');
 const match=/^Bearer (kpm_api_[a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'');
 if(!match)fail(401,'A scoped CRM API credential is required.');
 const hash=await digest(match[1]),link=await db.prepare('SELECT * FROM crm_api_credentials WHERE token_hash=?').bind(hash).first();
 const ms=Date.now();if(!link||link.revoked||link.expires<=ms)fail(401,'Credential expired, revoked or invalid.');
 if(link.module!==mid||link.method!==req.method)fail(403,'Credential scope does not permit this module or method.');
 const minute=Math.floor(ms/60000),day=Math.floor(ms/86400000);
 const meter=await db.batch([db.prepare('UPDATE crm_api_credentials SET minute_count=CASE WHEN minute_window=? THEN minute_count+1 ELSE 1 END,minute_window=?,day_count=CASE WHEN day_window=? THEN day_count+1 ELSE 1 END,day_window=?,last_used=? WHERE id=? AND token_hash=? AND revoked IS NULL AND expires>? AND (minute_window<>? OR minute_count<30) AND (day_window<>? OR day_count<500)').bind(minute,minute,day,day,now,link.id,hash,ms,minute,day)]);
 if(!meter[0].meta.changes){const active=await db.prepare('SELECT 1 AS active FROM crm_api_credentials WHERE id=? AND token_hash=? AND revoked IS NULL AND expires>?').bind(link.id,hash,Date.now()).first();if(!active)fail(401,'Credential expired, revoked or invalid.');fail(429,'Credential rate limit exceeded. Retry later.');}
 const idem=req.headers.get('Idempotency-Key')||'';assert(/^[a-zA-Z0-9_.:-]{8,128}$/.test(idem),'Provide a unique Idempotency-Key header (8–128 characters).');
 const state=await db.prepare('SELECT revision,data FROM crm_config WHERE id=1').first();if(!state)fail(503,'CRM layout unavailable.');
 const cfg=JSON.parse(state.data),scope=JSON.parse(link.fields);
 let m;try{m=intakeScope(cfg,link.module,scope.map(f=>f.id));assert(scope.every(f=>m.fields.some(x=>x.id===f.id&&x.type===f.type)),'Field type changed.');}
 catch{fail(403,'CRM layout no longer matches this credential. Ask Super Admin to issue a new credential.');}
 const data=await body(req,65536);assert(data.values&&typeof data.values==='object'&&!Array.isArray(data.values)&&Object.keys(data).length===1,'Send only a values object.');
 const allowed=scope.map(f=>f.id);for(const id of Object.keys(data.values))if(!allowed.includes(id))fail(403,'Credential scope does not permit this field.');
 const values=Object.create(null);for(const f of m.fields){if(computed(f))continue;values[f.id]=normalizedValue(f,allowed.includes(f.id)?data.values[f.id]:intakeDefault(m,f));}
 assert(JSON.stringify(values).length<700000,'Record is too large.');
 const idemHash=await digest(idem),requestHash=await digest(JSON.stringify(Object.fromEntries([...allowed].sort().map(id=>[id,values[id]])))),rid=crypto.randomUUID();
 const r=await db.batch([
  db.prepare('INSERT OR IGNORE INTO crm_api_receipts(credential_id,idempotency_hash,request_hash,record_id) SELECT id,?,?,? FROM crm_api_credentials WHERE id=? AND token_hash=? AND revoked IS NULL AND expires>? AND (SELECT revision FROM crm_config WHERE id=1)=?').bind(idemHash,requestHash,rid,link.id,hash,Date.now(),state.revision),
  db.prepare('INSERT INTO crm_records(id,module,values_json,created,updated) SELECT ?,?,?,?,? WHERE changes()=1').bind(rid,m.id,JSON.stringify(values),now,now),
  db.prepare('INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE changes()=1').bind(apiActor(link.id),'Import API record',m.id+'/'+rid,now)
 ]);
 if(r[0].meta.changes)return json({accepted:true,id:rid},201);
 const prior=await db.prepare('SELECT request_hash,record_id FROM crm_api_receipts WHERE credential_id=? AND idempotency_hash=?').bind(link.id,idemHash).first();
 if(prior){const active=await db.prepare('SELECT 1 AS active FROM crm_api_credentials WHERE id=? AND token_hash=? AND revoked IS NULL AND expires>?').bind(link.id,hash,Date.now()).first();if(!active)fail(401,'Credential expired, revoked or invalid.');if(prior.request_hash!==requestHash)fail(409,'Idempotency key was already used with different values.');return json({duplicate:true,id:prior.record_id});}
 fail(409,'Credential or layout changed. Retry after verifying scope.');
}

async function handler(req,env,fetcher=fetch){
 const origin=req.headers.get('Origin'),headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
 if(origin===ORIGIN){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Headers']='Authorization, Content-Type';headers['Access-Control-Allow-Methods']='GET, POST, PUT, DELETE, OPTIONS';}
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
 try{
 if(origin&&origin!==ORIGIN)fail(403,'Origin not allowed.');
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 const url=new URL(req.url),path=url.pathname;
 if(path==='/health'&&req.method==='GET')return json({ok:true,service:'KPM CRM'});
 if(path==='/api/crm/google-forms/submit'&&req.method==='POST')return await receiveForm(req,env.DB,new Date().toISOString(),json);
 const intakePath=path.match(/^\/api\/crm\/integration\/records\/([a-z0-9_-]{1,64})$/);if(intakePath)return await receiveIntake(req,env.DB,intakePath[1],new Date().toISOString(),json);
 const u=await authenticate(req,fetcher),db=env.DB,now=new Date().toISOString();
 const state=await db.prepare('SELECT revision,data FROM crm_config WHERE id=1').first();const cfg=state?JSON.parse(state.data):DEFAULT,rev=state?.revision||0;
 const audit=(action,target)=>db.prepare('INSERT INTO crm_audit(actor,action,target,created) VALUES(?,?,?,?)').bind(u.username,action,target,now);
 const fnPath=path.match(/^\/api\/crm\/developer\/functions(?:\/([a-f0-9-]{36})(?:\/(preview|run|runs))?)?$/);if(fnPath)return await manageFunctions(req,db,cfg,rev,u,fnPath[1],fnPath[2],now,json);
 const credentialPath=path.match(/^\/api\/crm\/developer\/credentials(?:\/([a-f0-9-]{36}))?$/);if(credentialPath)return await manageIntakeCredentials(req,db,cfg,rev,u,credentialPath[1],now,json);
 const formPath=path.match(/^\/api\/crm\/google-forms(?:\/([a-f0-9-]{36}))?$/);
 if(formPath)return await manageForms(req,db,cfg,u,formPath[1],now,json);
 const leadPath=path.match(/^\/api\/crm\/lead-workflow\/([a-f0-9-]{36})(?:\/(activity|preview|convert))?$/);
 if(leadPath)return await manageLeadWorkflow(req,db,cfg,rev,u,leadPath[1],leadPath[2],json);
 if(path==='/api/crm/config'&&req.method==='GET'){
 const modules=u.superAdmin===true?cfg.modules:cfg.modules.filter(m=>!m.archived&&permitted(m,u,'read')).map(m=>({id:m.id,name:m.name,fields:m.fields.filter(f=>visible(f,u)),assignees:[u.username,...m.grants.filter(g=>g.read).map(g=>g.username)],permissions:Object.fromEntries(['read','create','edit','delete'].map(p=>[p,permitted(m,u,p)]))}));
 return json({revision:rev,modules,superAdmin:u.superAdmin===true,username:u.username,types:TYPES});
 }
 if(path==='/api/crm/staff'&&req.method==='GET'){if(u.superAdmin!==true)fail(403,'Super Admin access required.');return json({staff:await getStaff(req,fetcher)});}
 if(path==='/api/crm/config'&&req.method==='PUT'){
 if(u.superAdmin!==true)fail(403,'Super Admin access required.');
 const data=await body(req,400000);if(data.revision!==rev)fail(409,'Configuration changed; reload before publishing.');
 const staff=data.modules?.some(m=>m.grants?.length)?await getStaff(req,fetcher):[];const next=checkConfig(data,cfg,staff);
 const result=await db.batch([db.prepare('UPDATE crm_config SET data=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(next),rev),db.prepare("INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE changes()=1").bind(u.username,'Publish configuration','Revision '+(rev+1),now)]);
 if(result[0].meta.changes!==1)fail(409,'Configuration changed; reload before publishing.');return json({revision:rev+1});
 }
 if(path==='/api/crm/audit'&&req.method==='GET'){if(u.superAdmin!==true)fail(403,'Super Admin access required.');return json({rows:(await db.prepare('SELECT actor,action,target,created FROM crm_audit ORDER BY seq DESC LIMIT 100').all()).results});}
 if(path==='/api/crm/overview'&&req.method==='GET'){
 const counts=(await db.prepare('SELECT module,COUNT(*) AS count FROM crm_records WHERE deleted=0 GROUP BY module').all()).results;
 return json({counts:cfg.modules.filter(m=>!m.archived&&permitted(m,u,'read')).map(m=>({id:m.id,name:m.name,count:counts.find(x=>x.module===m.id)?.count||0}))});
 }
 const match=path.match(/^\/api\/crm\/records\/([a-z0-9_-]+)(?:\/([a-f0-9-]{36}))?$/);if(!match)fail(404,'Route not found.');
 const [,mid,rid]=match;const method=req.method;const p=({GET:'read',POST:'create',PUT:'edit',DELETE:'delete'})[method];if(!p)fail(405,'Method not allowed.');
 const m=moduleFor(cfg,mid,u,p);
 if(method==='GET'&&!rid){const offset=Math.max(0,Math.min(100000,Number(url.searchParams.get('offset'))||0));const rows=(await db.prepare('SELECT * FROM crm_records WHERE module=? AND deleted=0 ORDER BY seq DESC LIMIT 26 OFFSET ?').bind(mid,Math.floor(offset)).all()).results;return json({rows:rows.slice(0,25).map(r=>projected(r,m,u)),next:rows.length>25?Math.floor(offset)+25:null});}
 const old=rid?await db.prepare('SELECT * FROM crm_records WHERE module=? AND id=? AND deleted=0').bind(mid,rid).first():null;
 if(rid&&!old)fail(404,'Record not found.');
 if(method==='GET')return json({record:projected(old,m,u,true)});
 if(method==='DELETE'){if(!rid)fail(400,'Record ID required.');const result=await db.batch([db.prepare('UPDATE crm_records SET deleted=1,updated=? WHERE id=? AND deleted=0').bind(now,rid),audit('Archive record',mid+'/'+rid)]);return json({ok:result[0].meta.changes===1});}
 if((method==='POST'&&rid)||(method==='PUT'&&!rid))fail(400,'Invalid record request.');
 const data=await body(req);assert(data.values&&typeof data.values==='object'&&!Array.isArray(data.values),'Field values required.');
 if(old&&data.updated!==old.updated)fail(409,'Record changed; reopen it before saving.');
 if(data.revision!==rev)fail(409,'Module configuration changed; reload.');
 const values=Object.assign(Object.create(null),old?JSON.parse(old.values_json):{});
 for(const k of Object.keys(data.values)){const f=m.fields.find(x=>x.id===k);if(!f||!writable(f,u))fail(403,'Field is not editable.');}
 for(const f of m.fields){if(!writable(f,u))continue;
 if(!own(data.values,f.id)&&old)continue;
 const v=validate(f,data.values[f.id]);
 if(f.type==='Lookup'&&v){moduleFor(cfg,f.target,u,'read');const target=await db.prepare('SELECT id FROM crm_records WHERE id=? AND module=? AND deleted=0').bind(v,f.target).first();assert(target,'Lookup record not found.');}
 if(f.type==='User Assign'&&v)assert(v.toLowerCase()===u.username.toLowerCase()||m.grants.some(g=>g.read&&g.username.toLowerCase()===v.toLowerCase()),'Choose a username granted access to this module.');
 values[f.id]=v;
 }
 assert(JSON.stringify(values).length<700000,'Record is too large.');
 const id=rid||crypto.randomUUID();const stmt=old?db.prepare('UPDATE crm_records SET values_json=?,updated=? WHERE id=? AND updated=? AND deleted=0 AND (SELECT revision FROM crm_config WHERE id=1)=?').bind(JSON.stringify(values),now,id,old.updated,rev):db.prepare('INSERT INTO crm_records(id,module,values_json,created,updated) SELECT ?,?,?,?,? WHERE (SELECT revision FROM crm_config WHERE id=1)=?').bind(id,mid,JSON.stringify(values),now,now,rev);
 const response=await db.batch([stmt,db.prepare("INSERT INTO crm_audit(actor,action,target,created) SELECT ?,?,?,? WHERE changes()=1").bind(u.username,old?'Update record':'Create record',mid+'/'+id,now)]);
 if(response[0].meta.changes!==1)fail(409,'Configuration or record changed; reload.');
 return json({id,updated:now},old?200:201);
 }catch(e){if(e instanceof HttpError)return json({error:e.message},e.status);console.error(JSON.stringify({event:'crm_error',name:e.name}));return json({error:'CRM service temporarily unavailable.'},500);}
}
export {DEFAULT,TYPES,checkConfig,validate,projected,handler};
// Workers in the same account must communicate through a service binding.
// Do not fall back to unauthenticated requests or route session tokens elsewhere.
export default {fetch(request,env){
 const authFetch=(url,init)=>env.AUTH_SERVICE.fetch(new Request(url,{method:'GET',headers:init.headers,redirect:'manual'}));
 return handler(request,env,authFetch);
}};
