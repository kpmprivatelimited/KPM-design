// Server-side, sanitized login telemetry. Never return token hashes or collect credentials/OTP values.
const now=()=>Math.floor(Date.now()/1000);
const uuid=()=>crypto.randomUUID();
const hash=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),x=>x.toString(16).padStart(2,'0')).join('');
const clean=(v,n)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,n):null;
const ipOf=req=>{const ip=req.headers.get('CF-Connecting-IP');return ip&&/^[0-9a-f:.]{3,45}$/i.test(ip)?ip:null};
const meta=req=>[ipOf(req),clean(req.cf?.country,2),clean(req.cf?.region,100),clean(req.cf?.city,100),clean(req.headers.get('User-Agent'),350)];
// Device details are self-reported telemetry; never use them for authentication.
const modelOf=v=>clean(v,100)?.trim()||null;
const hostnameOf=v=>typeof v==='string'&&v.length<=128&&v.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))?v:null;
const detailsOf=(b,role)=>({model:modelOf(b?.deviceModel),hostname:role==="admin"?hostnameOf(b?.hostname):null});
const sessionDetails=(db,tokenHash,d)=>db.prepare('INSERT INTO login_monitor_session_details(session_id,device_model,hostname) SELECT id,?,? FROM login_monitor_sessions WHERE token_hash=? AND ended_at IS NULL ON CONFLICT(session_id) DO UPDATE SET device_model=COALESCE(login_monitor_session_details.device_model,excluded.device_model),hostname=COALESCE(login_monitor_session_details.hostname,excluded.hostname)').bind(d.model,d.hostname,tokenHash);
const eventDetails=(db,eventId,d)=>db.prepare('INSERT OR IGNORE INTO login_monitor_event_details(event_id,device_model,hostname) VALUES(?,?,?)').bind(eventId,d.model,d.hostname);
const tokenOf=req=>/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')?.[1];
const json=(h,v,status=200)=>Response.json(v,{status,headers:{...h,'cache-control':'no-store','x-content-type-options':'nosniff'}});
export const permissionKeys=['live','ip','location','device','hostname','history','activity','alerts','export','revoke','block','suspend'];
const validPermissions=p=>Array.isArray(p)&&p.length<=permissionKeys.length&&p.every(x=>permissionKeys.includes(x));
const root=async(db,a)=>a.role==='admin'&&!!await db.prepare('SELECT 1 FROM account_super_admin WHERE user_id=?').bind(a.id).first();
export async function monitorAccess(db,a){
 if(a.role!=='admin')return {owner:false,permissions:[]};
 if(await root(db,a))return {owner:true,permissions:permissionKeys};
 const row=await db.prepare('SELECT permissions FROM login_monitor_access WHERE user_id=?').bind(a.id).first();
 let permissions=[];try{const parsed=JSON.parse(row?.permissions||'[]');if(validPermissions(parsed))permissions=parsed}catch{}
 return {owner:false,permissions};
}
async function event(db,req,{id=null,role=null,username=null,event,details={}}){
 const eventId=uuid(),writes=[db.prepare('INSERT INTO login_monitor_events VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(eventId,id,role,username,...meta(req),event,now())];
 const d=detailsOf(details,role);if(d.model||d.hostname)writes.push(eventDetails(db,eventId,d));
 await db.batch(writes);
}
export async function isLoginBlocked(db,req){
 const ip=ipOf(req);if(!ip)return false;
 try{return !!await db.prepare('SELECT 1 FROM login_monitor_blocks WHERE ip=?').bind(ip).first()}catch{return false}
}
export async function recordLogin(db,req,res,method,verify=false,details=null){
 try{
  // Only count definitive auth outcomes, never a challenge request as a successful login.
  if(res.status===200){
   const d=await res.clone().json();
   if(!d.token||!d.user?.id||!['admin','customer','partner'].includes(d.user.role))return;
   const u=d.user,stamp=now(),tokenHash=await hash(d.token),device=detailsOf(details,u.role),eventId=uuid();
   const prior=await db.prepare('SELECT 1 FROM login_monitor_sessions WHERE user_id=? AND agent=? AND ip IS ? LIMIT 1').bind(u.id,meta(req)[4],ipOf(req)).first();
   const writes=[
    db.prepare('INSERT OR IGNORE INTO login_monitor_sessions(id,token_hash,user_id,role,name,username,ip,country,region,city,agent,started_at,seen_at,expires_at,method) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(uuid(),tokenHash,u.id,u.role,clean(u.name,100),clean(u.username,64),...meta(req),stamp,stamp,stamp+Number(d.expiresInSeconds),method),
    db.prepare('INSERT INTO login_monitor_events VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(eventId,u.id,u.role,clean(u.username,64),...meta(req),prior?'login_success':'new_login_device',stamp)
   ];
   if(device.model||device.hostname)writes.push(sessionDetails(db,tokenHash,device),eventDetails(db,eventId,device));
   await db.batch(writes);
  }else if([401,403,429].includes(res.status)){
   const role=['admin','customer','partner'].includes(details?.role)?details.role:null;
   const username=typeof details?.username==='string'&&/^[a-z0-9_.-]{3,64}$/i.test(details.username)?details.username.toLowerCase():null;
   await event(db,req,{role,username,details,event:res.status===429?'login_rate_limited':res.status===403?'login_denied':verify?'verification_failed':'login_failed'});
  }
 }catch(e){console.error('Login monitor write failed',e?.name||'Error');}
}
export async function heartbeat(req,db,a,details=null){
 const token=tokenOf(req);if(!token)return;
 const hashValue=await hash(token),table=a.role==='customer'?'auth_sessions':'commerce_staff_sessions';
 const s=await db.prepare('SELECT expires_at FROM '+table+' WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>?').bind(hashValue,a.id,now()).first();
 if(!s)return;
 const stamp=now(),user=await db.prepare('SELECT username,full_name FROM account_credentials WHERE user_id=?').bind(a.id).first();
 const writes=[db.prepare('INSERT INTO login_monitor_sessions(id,token_hash,user_id,role,name,username,ip,country,region,city,agent,started_at,seen_at,expires_at,method) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET seen_at=excluded.seen_at WHERE ended_at IS NULL AND seen_at<=excluded.seen_at-10')
 .bind(uuid(),hashValue,a.id,a.role,user?.full_name||null,user?.username||null,...meta(req),stamp,stamp,s.expires_at,'observed_existing_session')];
 const d=detailsOf(details,a.role);if(d.model||d.hostname)writes.push(sessionDetails(db,hashValue,d));
 await db.batch(writes);
}
export async function recordLogout(req,db,a){
 try{await db.prepare("UPDATE login_monitor_sessions SET end_reason='logout' WHERE token_hash=? AND user_id=?").bind(await hash(tokenOf(req)),a.id).run();}catch{}
}
export async function purgeMonitor(db){
 const cutoff=now()-90*86400;
 await db.batch([db.prepare('DELETE FROM login_monitor_events WHERE created_at<?').bind(cutoff),db.prepare('DELETE FROM login_monitor_sessions WHERE expires_at<?').bind(cutoff)]);
}
// Route is reachable only after the existing actor() validates the bearer token.
export async function handleLoginMonitor(req,db,h,a,helpers,authorizeOwner){
 const u=new URL(req.url),base='/api/auth/account/login-monitor',p=u.pathname,m=req.method;
 if(p===base+'/heartbeat'&&m==='POST'){const b=await helpers.body(req);await heartbeat(req,db,a,b);return json(h,{ok:true});}
 if(p===base+'/access'&&m==='GET')return json(h,await monitorAccess(db,a));
 const rights=await monitorAccess(db,a),has=x=>rights.permissions.includes(x);
 if(!rights.permissions.length)return json(h,{error:'FORBIDDEN'},403);
 if(p===base&&m==='GET'){
  const selected=u.searchParams.get('role')||'',role=['admin','customer','partner'].includes(selected)?selected:null;
  const page=Math.max(0,Math.min(10000,Number(u.searchParams.get('page'))||0))|0;
  const section=u.searchParams.get('section')||'live';
  if(!has(section)||!['live','history','activity','alerts'].includes(section))return json(h,{error:'FORBIDDEN'},403);
  const count=200,cutoff=now()-90*86400,from=Number(u.searchParams.get('from')||cutoff),to=Number(u.searchParams.get('to')||now()+1);
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>to)return json(h,{error:'INVALID_DATES'},400);
  const ip=has('ip')?'s.ip':'NULL',loc=has('location')?'s.country,s.region,s.city':'NULL country,NULL region,NULL city';
  // Model and user-supplied hostname have separate permission checks.
  const sm=has('device')?'(SELECT device_model FROM login_monitor_session_details WHERE session_id=s.id)':'NULL';
  const em=has('device')?'(SELECT device_model FROM login_monitor_event_details WHERE event_id=s.id)':'NULL';
  const sh=has('hostname')?'(SELECT hostname FROM login_monitor_session_details WHERE session_id=s.id)':'NULL';
  const eh=has('hostname')?'(SELECT hostname FROM login_monitor_event_details WHERE event_id=s.id)':'NULL';
  let rows=[],counts=null;
  if(section==='live'){
   const data=await db.prepare(`SELECT s.id,s.user_id,s.name,s.username,CASE WHEN EXISTS(SELECT 1 FROM account_super_admin WHERE user_id=s.user_id) THEN 'superadmin' ELSE s.role END role,${ip} ip,${loc},${sm} device_model,${sh} hostname,s.agent,s.started_at,s.seen_at,s.expires_at,s.ended_at,s.end_reason,s.method,(SELECT status FROM users WHERE id=s.user_id) account_status,COALESCE((SELECT enabled FROM account_email_tfa WHERE user_id=s.user_id),CASE WHEN s.role='admin' THEN 1 ELSE 0 END) email_tfa,EXISTS(SELECT 1 FROM staff_credentials WHERE user_id=s.user_id AND seed_cipher IS NOT NULL) app_tfa,
   CASE WHEN s.ended_at IS NULL AND s.expires_at>? AND s.seen_at>? AND EXISTS(SELECT 1 FROM users u WHERE u.id=s.user_id AND u.status='active') THEN 'online' ELSE 'offline' END status
   FROM login_monitor_sessions s WHERE (? IS NULL OR s.role=?) ORDER BY s.seen_at DESC LIMIT ? OFFSET ?`).bind(now(),now()-60,role,role,count,page*count).all();
   rows=data.results;
   counts=await db.prepare(`SELECT (SELECT count(DISTINCT u.id) FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.status='active' AND r.code IN ('admin','customer','partner')) total,
   (SELECT count(DISTINCT s.user_id) FROM login_monitor_sessions s JOIN users u ON u.id=s.user_id WHERE u.status='active' AND s.ended_at IS NULL AND s.expires_at>? AND s.seen_at>?) online`).bind(now(),now()-60).first();
   counts.offline=Math.max(0,counts.total-counts.online);
   if(has('history')||has('alerts'))counts.failed=(await db.prepare("SELECT count(*) n FROM login_monitor_events WHERE created_at>? AND event IN ('login_failed','verification_failed','login_denied','login_rate_limited')").bind(now()-86400).first()).n;
  }else if(section==='history'||section==='alerts'){
   const alerts=section==='alerts'?" AND s.event<>'login_success'":"";
   const source=section==='history'?`(SELECT s.id,user_id,username,role,ip,country,region,city,agent,event,created_at,${em} device_model,${eh} hostname FROM login_monitor_events s UNION ALL SELECT s.id||'-end',user_id,username,role,ip,country,region,city,agent,COALESCE(end_reason,'expired'),COALESCE(ended_at,expires_at),${sm} device_model,${sh} hostname FROM login_monitor_sessions s WHERE ended_at IS NOT NULL OR expires_at<=unixepoch())`:'login_monitor_events';
   const model=section==='history'?'s.device_model':em,hostname=section==='history'?'s.hostname':eh;
   const result=await db.prepare(`SELECT s.id,s.user_id,s.username,CASE WHEN EXISTS(SELECT 1 FROM account_super_admin WHERE user_id=s.user_id) THEN 'superadmin' ELSE s.role END role,${ip} ip,${loc},${model} device_model,${hostname} hostname,s.agent,s.event,s.created_at FROM ${source} s WHERE (? IS NULL OR s.role=?) AND s.created_at BETWEEN ? AND ? ${alerts} ORDER BY s.created_at DESC,s.id LIMIT ? OFFSET ?`).bind(role,role,Math.max(cutoff,from),to,count,page*count).all();rows=result.results;
  }else{
   const result=await db.prepare('SELECT id,actor_user_id,action,entity_type,CASE WHEN entity_type=\'ip\' AND ?=0 THEN NULL ELSE entity_id END entity_id,created_at FROM audit_logs WHERE created_at BETWEEN datetime(?,\'unixepoch\') AND datetime(?,\'unixepoch\') ORDER BY created_at DESC,id LIMIT ? OFFSET ?').bind(Number(has('ip')),Math.max(cutoff,from),to,count,page*count).all();rows=result.results;
  }
  return json(h,{rows,counts,permissions:rights.permissions,owner:rights.owner,page,hasMore:rows.length===count,serverTime:now()});
 }
 if(p===base+'/revoke'&&m==='POST'&&has('revoke')){
  const b=await helpers.body(req),id=clean(b?.id,64);if(!id)return json(h,{error:'INVALID_FIELDS'},400);
  const target=await db.prepare('SELECT s.token_hash,s.user_id,s.role FROM login_monitor_sessions s WHERE s.id=? AND s.ended_at IS NULL AND s.expires_at>? AND s.user_id<>? AND NOT EXISTS(SELECT 1 FROM account_super_admin WHERE user_id=s.user_id)').bind(id,now(),a.id).first();
  if(!target||(!rights.owner&&target.role==='admin'))return json(h,{error:'FORBIDDEN'},403);
  const t=target.role==='customer'?'auth_sessions':'commerce_staff_sessions';
  await db.batch([db.prepare('UPDATE '+t+' SET revoked_at=? WHERE token_hash=? AND user_id=? AND revoked_at IS NULL').bind(now(),target.token_hash,target.user_id),db.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) VALUES(?,?,'login_session_revoked','session',?)").bind(uuid(),a.id,id)]);
  return json(h,{ok:true});
 }
 if(p===base+'/blocks'&&m==='GET'&&has('block'))return json(h,{rows:(await db.prepare('SELECT ip,created_at FROM login_monitor_blocks ORDER BY created_at DESC LIMIT 500').all()).results});
 if(p===base+'/blocks'&&m==='POST'&&has('block')){
  const b=await helpers.body(req),ip=clean(b?.ip,45);if(!ip||!/^[0-9a-f:.]{3,45}$/i.test(ip)||ip===ipOf(req)||typeof b.blocked!=='boolean')return json(h,{error:'INVALID_FIELDS'},400);
  // Protect owner's currently known networks from delegated blocking.
  if(!rights.owner&&await db.prepare('SELECT 1 FROM login_monitor_sessions s JOIN account_super_admin r ON r.user_id=s.user_id WHERE s.ip=?').bind(ip).first())return json(h,{error:'FORBIDDEN'},403);
  await db.batch([b.blocked?db.prepare('INSERT OR IGNORE INTO login_monitor_blocks VALUES(?,?,?)').bind(ip,now(),a.id):db.prepare('DELETE FROM login_monitor_blocks WHERE ip=?').bind(ip),db.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) VALUES(?,?,?,'ip',?)").bind(uuid(),a.id,b.blocked?'login_ip_blocked':'login_ip_unblocked',ip)]);
  return json(h,{ok:true});
 }
 if((p===base+'/suspend'||p===base+'/restore')&&m==='POST'&&has('suspend')){
  const restore=p.endsWith('/restore');
  const b=await helpers.body(req),id=clean(b?.id,64);if(!id||id===a.id)return json(h,{error:'INVALID_FIELDS'},400);
  const target=await db.prepare("SELECT u.id,r.code FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.id=? AND u.status=? AND NOT EXISTS(SELECT 1 FROM account_super_admin WHERE user_id=u.id)").bind(id,restore?'suspended':'active').first();
  if(!target||(!rights.owner&&target.code==='admin'))return json(h,{error:'FORBIDDEN'},403);
  await db.batch([db.prepare('UPDATE users SET status=? WHERE id=? AND status=?').bind(restore?'active':'suspended',id,restore?'suspended':'active'),...['auth_sessions','commerce_staff_sessions'].map(t=>db.prepare('UPDATE '+t+' SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').bind(now(),id)),db.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) VALUES(?,?,?,'user',?)").bind(uuid(),a.id,restore?'login_account_restored':'login_account_suspended',id)]);
  return json(h,{ok:true});
 }
 return json(h,{error:'FORBIDDEN'},403);
}
export async function manageMonitorAccess(req,db,h,a,helpers,target,verifyOwner){
 if(!await root(db,a))return json(h,{error:'FORBIDDEN'},403);
 const row=await db.prepare("SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.id=? AND r.code='admin' AND u.status IN ('active','pending') AND NOT EXISTS(SELECT 1 FROM account_super_admin WHERE user_id=u.id)").bind(target).first();
 if(!row)return json(h,{error:'NOT_FOUND'},404);
 if(req.method==='GET')return json(h,await monitorAccess(db,{id:target,role:'admin'}));
 if(req.method!=='PATCH')return json(h,{error:'NOT_FOUND'},404);
 const b=await helpers.body(req);if(!validPermissions(b?.permissions))return json(h,{error:'INVALID_FIELDS'},400);
 if(!await verifyOwner(b.password))return json(h,{error:'INVALID_DETAILS'},401);
 const perms=[...new Set(b.permissions)];
 await db.batch([db.prepare('INSERT INTO login_monitor_access VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET permissions=excluded.permissions').bind(target,JSON.stringify(perms)),db.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id,metadata_json) VALUES(?,?,'login_monitor_permissions_changed','admin',?,?)").bind(uuid(),a.id,target,JSON.stringify(perms))]);
 return json(h,{ok:true,permissions:perms});
}
