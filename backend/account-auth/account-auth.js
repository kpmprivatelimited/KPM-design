// Additive username/password + email OTP authentication for the original KPM portals.
import { scryptSync, timingSafeEqual } from 'node:crypto';
import { actor, adminRights, storedAccess, rightsFor, permits } from './commerce.js';
import { handleLoginMonitor, manageMonitorAccess, recordLogin, recordLogout, isLoginBlocked, purgeMonitor } from './login-monitor.js';

const enc = new TextEncoder();
const now = () => Math.floor(Date.now()/1000);
const hex = b => Array.from(new Uint8Array(b), x=>x.toString(16).padStart(2,'0')).join('');
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const bytes = s => Uint8Array.from(s.match(/../g)||[], x=>parseInt(x,16));
const digest = async v => hex(await crypto.subtle.digest('SHA-256',enc.encode(v)));
const sign = async (secret, text) => {
  const key = await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,enc.encode(text)));
};
const safeEq = (a,b) => typeof a==='string' && typeof b==='string' && a.length===b.length && timingSafeEqual(enc.encode(a),enc.encode(b));
const normalizeUsername = v => typeof v==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/.test(v.trim()) ? v.trim().toLowerCase():null;
const normalizeEmail = v => typeof v==='string' && v.trim().length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? v.trim().toLowerCase():null;
const validPassword = p => typeof p==='string' && p.length>=12 && p.length<=128 && enc.encode(p).length<=512;
const validRole = r => ['admin','partner','customer'].includes(r);
const codeOK = v => typeof v==='string' && /^\d{6}$/.test(v);
const idOK = v => typeof v==='string' && /^[a-f0-9-]{36}$/.test(v);
const response = (headers,data,status=200) => Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff',...headers}});
const invalid = h => response(h,{error:'INVALID_DETAILS',message:'Unable to verify your details.'},401);
const unavailable = h => response(h,{error:'AUTH_UNAVAILABLE',message:'Account authentication is temporarily unavailable.'},503);
const otp = () => {const buf=new Uint32Array(1); do{crypto.getRandomValues(buf)}while(buf[0]>=4294000000);return String(buf[0]%1000000).padStart(6,'0')};

// scrypt with a memory cost of 32 MiB, three passes, unique salt and server pepper.
export async function passwordHash(password, pepper, salt=random(16)){
  const key = await sign(pepper,'kpm:account-password:v1:'+password);
  const hash = scryptSync(bytes(key),bytes(salt),32,{N:32768,r:8,p:3,maxmem:64*1024*1024});
  return 'scrypt-v1$'+salt+'$'+hex(hash);
}
async function verifyPassword(password, pepper, stored){
  const m=/^scrypt-v1\$([a-f0-9]{32})\$[a-f0-9]{64}$/.exec(stored||'');
  if(!m)return false;
  return safeEq(await passwordHash(password,pepper,m[1]),stored);
}
const getAccount = (db,username,role) => db.prepare(`SELECT u.id,u.email,u.status,c.username,c.full_name,c.password_hash,c.updated_at,COALESCE((SELECT enabled FROM account_email_tfa WHERE user_id=c.user_id),CASE WHEN r.code='admin' THEN 1 ELSE 0 END) AS tfa,
  EXISTS(SELECT 1 FROM account_verified_email v WHERE v.user_id=u.id AND v.email=u.email) AS verified_email,
  EXISTS(SELECT 1 FROM staff_credentials sc WHERE sc.user_id=u.id AND sc.seed_cipher IS NOT NULL) AS app,p.approval_status
  FROM account_credentials c JOIN users u ON u.id=c.user_id
  JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
  LEFT JOIN partner_profiles p ON p.user_id=u.id
  WHERE c.username=? COLLATE NOCASE AND r.code=?
  AND NOT EXISTS(SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id=ur2.role_id WHERE ur2.user_id=u.id AND r2.code<>r.code)`).bind(username,role).first();
const getExistingStaff = (db,email,role) => db.prepare(`SELECT u.id,u.email,u.status,c.user_id AS credential_id,p.approval_status,s.seed_cipher,s.last_step
 FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id JOIN staff_credentials s ON s.user_id=u.id
 LEFT JOIN account_credentials c ON c.user_id=u.id LEFT JOIN partner_profiles p ON p.user_id=u.id
 WHERE u.email=? AND u.status='active' AND r.code=? AND NOT EXISTS(SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id=ur2.role_id WHERE ur2.user_id=u.id AND r2.code<>r.code)`).bind(email,role).first();
const isSuperAdmin = async (db,id,role) => role==='admin' && !!await db.prepare('SELECT user_id FROM account_super_admin WHERE singleton=1 AND user_id=?').bind(id).first();
const eligible = (account,role) => !!account && account.status==='active' && (role!=='partner'||account.approval_status==='approved');
async function rate(db,cfg,req,identity,max=5){
  const stamp=now(),k=await sign(cfg.secret,'kpm:account:identity:'+identity),ip=await sign(cfg.secret,'kpm:account:ip:'+(req.headers.get('CF-Connecting-IP')||'unknown'));
  return !!await db.prepare(`INSERT INTO account_rate(id,identity_key,ip_key,created_at)
   SELECT ?,?,?,? WHERE (SELECT count(*) FROM account_rate WHERE identity_key=? AND created_at>?)<?
   AND (SELECT count(*) FROM account_rate WHERE ip_key=? AND created_at>?)<30 RETURNING id`)
   .bind(crypto.randomUUID(),k,ip,stamp,k,stamp-900,max,ip,stamp-900).first();
}
async function requestCode(req,env,h,helpers,operation){
  const cfg=helpers.configuration(env); if(!cfg || cfg.provider!=='brevo')return unavailable(h);
  const b=await helpers.body(req), role=b?.role, username=normalizeUsername(b?.username);
  if(!validRole(role)||!username||!validPassword(b?.password))return response(h,{error:'INVALID_FIELDS',message:'Enter a valid username and a password of at least 12 characters.'},400);
  if(role!=='customer'&&env.STAFF_AUTH_ENABLED!=='true')return unavailable(h);
  if(operation==='signup'&&role==='admin')return response(h,{error:'FORBIDDEN'},403);
  if(operation==='setup'&&role!=='partner')return response(h,{error:'FORBIDDEN'},403);
  if(!await rate(env.DB,cfg,req,username))return response(h,{error:'TRY_LATER'},429);
  let user=null, email=null, fullname=null, passHash=null, version=null;
  if(operation==='login'||operation==='reset'){
    user=await getAccount(env.DB,username,role);
    if(operation==='reset'&&role==='admin'&&b.invite)return invalid(h);
    if(!eligible(user,role)){
      if(operation==='login'&&user?.status==='active'&&role==='partner'&&user.approval_status!=='approved'&&await verifyPassword(b.password,cfg.secret,user.password_hash))return response(h,{error:'APPROVAL_REQUIRED',message:'Your partner account is awaiting approval.'},403);
      return invalid(h);
    }
    email=user.email; version=user.updated_at;
    if(operation==='login'){
      if(!await verifyPassword(b.password,cfg.secret,user.password_hash))return invalid(h);
      if(user.verified_email && !user.tfa && b.requireEmail!==true){
        if(!user.app)return issueSession(env.DB,h,user,role,now(),false);
        const id=crypto.randomUUID(),stamp=now();
        await env.DB.prepare("INSERT INTO account_challenges(id,operation,role,user_id,username,email,credential_version,otp_mac,status,created_at,expires_at) VALUES(?,'login',?,?,?,?,?,'app-only','sent',?,?)").bind(id,role,user.id,username,email,version,stamp,stamp+300).run();
        return response(h,{challengeId:id,expiresInSeconds:300,emailRequired:false,appRequired:true},202);
      }
    }else{
      if(normalizeEmail(b.email)!==email)return invalid(h);
      // Existing staff recovery must not allow an email account alone to reset a privileged password.
      if(role==='admin' && !(await getExistingStaff(env.DB,email,role))?.seed_cipher)return invalid(h);
      passHash=await passwordHash(b.password,cfg.secret);
    }
  }else{
    if(username==='kpm')return invalid(h);
    email=normalizeEmail(b.email);fullname=typeof b.name==='string'?b.name.trim().slice(0,100):'';
    if(!email||!fullname)return response(h,{error:'INVALID_FIELDS'},400);
    if(operation==='setup'){
      user=await getExistingStaff(env.DB,email,role);
      if(!eligible(user,role)||!user.seed_cipher||user.credential_id)return invalid(h);
    }else{
      // Never claim an existing account or role, even with the same email.
      if(await env.DB.prepare('SELECT id FROM users WHERE email=? COLLATE NOCASE').bind(email).first())return invalid(h);
    }
    if(await env.DB.prepare('SELECT user_id FROM account_credentials WHERE username=? COLLATE NOCASE').bind(username).first())return invalid(h);
    passHash=await passwordHash(b.password,cfg.secret);
  }
  if(!email || !await rate(env.DB,cfg,req,'email:'+email,3))return response(h,{error:'TRY_LATER'},429);
  const id=crypto.randomUUID(),created=now(),code=otp(),mac=await sign(cfg.secret,'kpm:account:otp:'+id+':'+code);
  // Store only a password verifier for enrollment/reset, not the raw password.
  await env.DB.prepare(`INSERT INTO account_challenges(id,operation,role,user_id,username,email,full_name,password_hash,credential_version,otp_mac,status,created_at,expires_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,'pending',?,?)`).bind(id,operation,role,user?.id||null,username,email,fullname,passHash,version,mac,created,created+300).run();
  const quota=await env.DB.prepare('INSERT INTO auth_email_quota(id,created_at) SELECT ?,? WHERE (SELECT count(*) FROM auth_email_quota WHERE created_at>?)<250 RETURNING id').bind(id,created,created-86400).first();
  if(!quota){await env.DB.prepare("UPDATE account_challenges SET status='failed',password_hash=NULL WHERE id=?").bind(id).run();return response(h,{error:'TRY_LATER'},429);}
  const sent=await helpers.deliver(cfg,'email',email,code,{purpose:operation,createdAt:created,expiresInSeconds:300});
  const accepted=await env.DB.prepare("UPDATE account_challenges SET status=?, password_hash=CASE WHEN ?='sent' THEN password_hash ELSE NULL END WHERE id=? AND status='pending' AND expires_at>? RETURNING id").bind(sent.ok?'sent':'failed',sent.ok?'sent':'failed',id,now()).first();
  if(!sent.ok||!accepted){await helpers.recordDeliveryFailure(env,cfg,sent.ok?{status:sent.status,category:'challenge_expired'}:sent);return unavailable(h);}
  return response(h,{challengeId:id,expiresInSeconds:300,emailRequired:true,appRequired:operation==='setup'||!!user?.app},202);
}
async function verifyCode(req,env,h,helpers,operation){
  const cfg=helpers.configuration(env); if(!cfg)return unavailable(h);
  const b=await helpers.body(req);
  if(!idOK(b?.challengeId))return invalid(h);
  const row=await env.DB.prepare("UPDATE account_challenges SET attempts=attempts+1 WHERE id=? AND operation=? AND status='sent' AND expires_at>? AND attempts<5 RETURNING *").bind(b.challengeId,operation,now()).first();
  if(!row)return invalid(h);
  const emailProof=row.otp_mac!=='app-only';
  if(emailProof?(!codeOK(b.code)||!safeEq(row.otp_mac,await sign(cfg.secret,'kpm:account:otp:'+row.id+':'+b.code))):operation!=='login')return invalid(h);
  const db=env.DB,stamp=now(),role=row.role;
  if(role!=='customer'&&env.STAFF_AUTH_ENABLED!=='true')return unavailable(h);
  if(operation==='setup'&&role!=='partner')return invalid(h);
  // Staff first enrollment requires the already enrolled authenticator in addition to email OTP.
  let staff=null, step=-1;
  if(operation==='reset'&&role==='admin'&&row.full_name)return invalid(h);
  if(operation==='setup'){
    staff=await getExistingStaff(db,row.email,role);
    if(!eligible(staff,role)||staff.id!==row.user_id||!staff.seed_cipher||staff.credential_id)return invalid(h);
    step=await matchCode(env,helpers,staff.id,staff.seed_cipher,b.authenticatorCode);
    if(step<=staff.last_step)return invalid(h);
  }
  let user;
  if(operation==='login'||operation==='reset'){
  user=await getAccount(db,row.username,role);
  if(!eligible(user,role)||user.id!==row.user_id||user.email!==row.email||user.updated_at!==row.credential_version)return invalid(h);
  if(!emailProof&&(!user.app||user.tfa||!user.verified_email))return invalid(h);
  if(user.app&&!await consumeApp(env,helpers,user.id,b.authenticatorCode))return invalid(h);
  }
  // Atomic one-time consume. A conflicting/replayed verification never issues a session.
  const used=await db.prepare("UPDATE account_challenges SET status='consumed',password_hash=NULL WHERE id=? AND status='sent' AND expires_at>? RETURNING id").bind(row.id,stamp).first();
  if(!used)return invalid(h);
  if(operation==='signup'){
    if(role==='admin')return invalid(h);
    const id=crypto.randomUUID();
    try{
      const statements=[
        db.prepare("INSERT INTO users(id,email,password_hash,status) VALUES(?,?,'account-auth:external-verifier','active')").bind(id,row.email),
        db.prepare('INSERT INTO user_roles(user_id,role_id) SELECT ?,id FROM roles WHERE code=?').bind(id,role),
        db.prepare('INSERT INTO account_credentials(user_id,username,full_name,password_hash,updated_at) VALUES(?,?,?,?,?)').bind(id,row.username,row.full_name,row.password_hash,stamp)
      ];
      statements.push(db.prepare('INSERT INTO account_verified_email VALUES(?,?,?)').bind(id,row.email,stamp));
      if(role==='partner')statements.push(db.prepare("INSERT INTO partner_profiles(id,user_id,legal_name,display_name,approval_status) VALUES(?,?,?,?,'submitted')").bind(crypto.randomUUID(),id,row.full_name,row.full_name));
      await db.batch(statements);
    }catch{return response(h,{error:'ACCOUNT_CONFLICT'},409);}
    return response(h,{ok:true,approvalRequired:role==='partner'},201);
  }
  if(operation==='setup'){
    const changed=await db.prepare('UPDATE staff_credentials SET last_step=? WHERE user_id=? AND last_step<? AND seed_cipher=? RETURNING user_id').bind(step,staff.id,step,staff.seed_cipher).first();
    if(!changed)return invalid(h);
    try{await db.prepare('INSERT INTO account_credentials(user_id,username,full_name,password_hash,updated_at) VALUES(?,?,?,?,?)').bind(staff.id,row.username,row.full_name,row.password_hash,stamp).run();}
    catch{return response(h,{error:'ACCOUNT_CONFLICT'},409);}
    await db.prepare('INSERT INTO account_verified_email VALUES(?,?,?)').bind(staff.id,row.email,stamp).run();
    return response(h,{ok:true},201);
  }
  if(operation==='reset'){
    if(role==='admin'&&!user.app)return invalid(h);
    // Guard by credential version, revoke every session, then notify the user to log in again.
    const result=await db.batch([
      db.prepare('UPDATE account_credentials SET password_hash=?,updated_at=? WHERE user_id=? AND updated_at=? RETURNING user_id').bind(row.password_hash,Math.max(stamp,user.updated_at+1),user.id,user.updated_at),
      db.prepare('UPDATE auth_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').bind(stamp,user.id),
      db.prepare('UPDATE commerce_staff_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').bind(stamp,user.id)
    ]);
    if(!result[0]?.results?.length)return invalid(h);
    return response(h,{ok:true});
  }
  if(operation!=='login')return invalid(h);
  if(emailProof)await db.prepare('INSERT OR REPLACE INTO account_verified_email SELECT user_id,?,? FROM account_credentials WHERE user_id=? AND updated_at=?').bind(user.email,stamp,user.id,user.updated_at).run();
  return issueSession(db,h,user,role,stamp,true);
}
async function issueSession(db,h,user,role,stamp,verified){
  if(!verified&&(!user.verified_email||user.tfa||user.app))return invalid(h);
  const lifetime=role==='customer'?43200:3600, token=random(32),hash=await digest(token);
  // Recheck the credential version inside the session insert, protecting concurrent password resets.
  const session=role==='customer'
    ?db.prepare('INSERT INTO auth_sessions(token_hash,user_id,created_at,expires_at) SELECT ?,user_id,?,? FROM account_credentials WHERE user_id=? AND updated_at=? RETURNING user_id').bind(hash,stamp,stamp+lifetime,user.id,user.updated_at)
    :db.prepare('INSERT INTO commerce_staff_sessions(token_hash,user_id,role,mfa_verified_at,expires_at) SELECT ?,user_id,?,?,? FROM account_credentials WHERE user_id=? AND updated_at=? RETURNING user_id').bind(hash,role,verified?stamp:0,stamp+lifetime,user.id,user.updated_at);
  if(!await session.first())return invalid(h);
  return response(h,{token,expiresInSeconds:lifetime,user:{id:user.id,role,username:user.username,name:user.full_name,access:await rightsFor(db,{id:user.id,role}),superAdmin:await isSuperAdmin(db,user.id,role)}});
}
async function matchCode(env,helpers,id,cipher,code){
  if(!codeOK(code))return -1;
  if(cipher.startsWith('v2:'))return await env.AUTH.match(id,cipher,code);
  const seed=await helpers.openSeed(cipher,helpers.configuration(env),id),step=Math.floor(now()/30);
  for(const n of [step+1,step,step-1])if(safeEq(await helpers.totp(seed,n),code))return n;
  return -1;
}
async function consumeApp(env,helpers,id,code){
  const row=await env.DB.prepare('SELECT seed_cipher FROM staff_credentials WHERE user_id=?').bind(id).first();
  if(!row?.seed_cipher)return false;
  const n=await matchCode(env,helpers,id,row.seed_cipher,code);
  return Number.isSafeInteger(n)&&n>=0&&!!await env.DB.prepare('UPDATE staff_credentials SET last_step=? WHERE user_id=? AND seed_cipher=? AND last_step<? RETURNING user_id').bind(n,id,row.seed_cipher,n).first();
}

async function security(req,env,h,helpers,a,path){
  const db=env.DB,cfg=helpers.configuration(env),root=await isSuperAdmin(db,a.id,a.role);
  const profile=id=>db.prepare(`SELECT c.*,u.email,sc.seed_cipher,
    COALESCE(t.enabled,?) enabled FROM account_credentials c JOIN users u ON u.id=c.user_id
    LEFT JOIN staff_credentials sc ON sc.user_id=u.id LEFT JOIN account_email_tfa t ON t.user_id=u.id
    WHERE c.user_id=? AND u.status='active'`).bind(Number(a.role==='admin'),id).first();
  const c=await profile(a.id);
  if(!c)return invalid(h);
  if(req.method==='GET'&&path.endsWith('/tfa'))return response(h,{enabled:!!c.enabled,app:!!c.seed_cipher,superAdmin:root});
  if(!cfg||req.method!=='POST')return unavailable(h);
  const b=await helpers.body(req),hash=await digest(helpers.bearer(req)),stamp=now();
  const lookup=()=>getAccount(db,normalizeUsername(b?.username)||'',b?.role||'');
  if(path.endsWith('/tfa/profile')){
    if(!root)return response(h,{error:'FORBIDDEN'},403);
    const t=await lookup();
    if(!t||t.status!=='active'||t.id===a.id)return invalid(h);
    return response(h,{targetId:t.id,enabled:!!t.tfa,app:!!t.app,actorApp:!!c.seed_cipher});
  }
  if(path.endsWith('/tfa/request')){
    const action=b?.action??(b?.enabled?'email-on':'email-off');
    if(!['email-on','email-off','enroll','disable','reset','manage-on','manage-off'].includes(action)||!validPassword(b?.password))return invalid(h);
    const managed=action==='reset'||action.startsWith('manage-');
    if(managed&&!root)return response(h,{error:'FORBIDDEN'},403);
    if(!await rate(db,cfg,req,'security:'+a.id,5))return response(h,{error:'TRY_LATER'},429);
    if(!await verifyPassword(b.password,cfg.secret,c.password_hash))return invalid(h);
    const target=managed?await lookup():null;
    if(managed&&(!target||target.id===a.id||target.status!=='active'||(action==='reset'&&!target.app)||((action!=='reset'||b.targetId!==undefined)&&b.targetId!==target.id)))return invalid(h);
    if((action==='enroll'&&c.seed_cipher)||(action==='disable'&&!c.seed_cipher))return invalid(h);
    if(c.seed_cipher&&!await consumeApp(env,helpers,a.id,b.authenticatorCode))return invalid(h);
    if(!await rate(db,cfg,req,'tfa-email:'+a.id,3))return response(h,{error:'TRY_LATER'},429);
    const id=crypto.randomUUID(),code=otp(),mac=await sign(cfg.secret,'kpm:factor:'+id+':'+code);
    const setup=action==='enroll'?await env.AUTH.enroll(a.id,c.username):null;
    if(!await db.prepare('INSERT INTO auth_email_quota(id,created_at) SELECT ?,? WHERE (SELECT count(*) FROM auth_email_quota WHERE created_at>?)<250 RETURNING id').bind(id,stamp,stamp-86400).first())return response(h,{error:'TRY_LATER'},429);
    await db.prepare('INSERT INTO account_factor_requests(id,actor_id,target_id,actor_version,target_version,session_hash,action,cipher,mac,expires) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .bind(id,a.id,target?.id||a.id,c.updated_at,target?.updated_at??c.updated_at,hash,action,setup?.cipher||null,mac,stamp+300).run();
    const sent=await helpers.deliver(cfg,'email',c.email,code,{purpose:'factor',createdAt:stamp,expiresInSeconds:300});
    if(!sent.ok){await helpers.recordDeliveryFailure(env,cfg,sent);return unavailable(h);}
    await db.prepare('UPDATE account_factor_requests SET sent=1 WHERE id=?').bind(id).run();
    return response(h,{challengeId:id,expiresInSeconds:300,secret:setup?.secret,uri:setup?.uri,target:target?.username},202);
  }
  if(!path.endsWith('/tfa/verify')||!idOK(b?.challengeId)||!codeOK(b.code))return invalid(h);
  const r=await db.prepare('UPDATE account_factor_requests SET attempts=attempts+1 WHERE id=? AND actor_id=? AND session_hash=? AND actor_version=? AND expires>? AND attempts<5 AND sent=1 RETURNING *').bind(b.challengeId,a.id,hash,c.updated_at,stamp).first();
  if(!r||!safeEq(r.mac,await sign(cfg.secret,'kpm:factor:'+r.id+':'+b.code)))return invalid(h);
  const other=r.action==='reset'||r.action.startsWith('manage-'),id=r.target_id,t=await profile(id);
  if(!t||(other?(!root||id===a.id):id!==a.id))return invalid(h);
  const step=r.action==='enroll'?await matchCode(env,helpers,id,r.cipher,b.authenticatorCode):-1;
  if(r.action==='enroll'&&(!Number.isSafeInteger(step)||step<0))return invalid(h);
  const table=a.role==='customer'?'auth_sessions':'commerce_staff_sessions';
  const event=crypto.randomUUID(),guard='EXISTS(SELECT 1 FROM audit_logs WHERE id=?)';
  const batch=[
    db.prepare(`INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id)
      SELECT ?,actor_id,'factor_'||action,'account',target_id FROM account_factor_requests r
      WHERE r.id=? AND sent=1 AND expires>unixepoch()
      AND EXISTS(SELECT 1 FROM ${table} s JOIN account_credentials ac ON ac.user_id=s.user_id
        WHERE s.token_hash=r.session_hash AND s.user_id=r.actor_id AND ac.updated_at=r.actor_version AND s.revoked_at IS NULL AND s.expires_at>unixepoch())
      AND EXISTS(SELECT 1 FROM account_credentials tc WHERE tc.user_id=r.target_id AND tc.updated_at=r.target_version)
      AND (actor_id=target_id OR EXISTS(SELECT 1 FROM account_super_admin WHERE singleton=1 AND user_id=r.actor_id))
      RETURNING id`).bind(event,r.id),
    db.prepare('UPDATE account_credentials SET updated_at=MAX(updated_at+1,?) WHERE user_id=? AND '+guard).bind(stamp,id,event),
    ...['auth_sessions','commerce_staff_sessions'].map(x=>db.prepare('UPDATE '+x+' SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND '+guard).bind(stamp,id,event)),
    db.prepare('DELETE FROM account_factor_requests WHERE (actor_id=? OR target_id=?) AND '+guard).bind(id,id,event)
  ];
  if(r.action.startsWith('email-')||r.action.startsWith('manage-'))batch.push(db.prepare('INSERT OR REPLACE INTO account_email_tfa(user_id,enabled) SELECT ?,? WHERE '+guard).bind(id,Number(r.action.endsWith('-on')),event));
  else if(r.action==='enroll')batch.push(db.prepare('INSERT INTO staff_credentials(user_id,seed_cipher,last_step) SELECT ?,?,? WHERE '+guard+' ON CONFLICT(user_id) DO UPDATE SET seed_cipher=excluded.seed_cipher,last_step=excluded.last_step,invite_hash=NULL,invite_expires_at=NULL').bind(id,r.cipher,step,event));
  else batch.push(db.prepare('DELETE FROM staff_credentials WHERE user_id=? AND '+guard).bind(id,event));
  if(r.action==='reset')batch.push(db.prepare('DELETE FROM account_verified_email WHERE user_id=? AND '+guard).bind(id,event));
  else if(!other)batch.push(db.prepare('INSERT OR REPLACE INTO account_verified_email SELECT ?,?,? WHERE '+guard).bind(id,t.email,stamp,event));
  if(!(await db.batch(batch))[0].results.length)return invalid(h);
  let notified=false;
  if(other)try{notified=await env.AUTH.notify(t.email,r.action);}catch{}
  return response(h,{ok:true,enabled:r.action.endsWith('-on'),notified});
}
async function manageAdmins(req,env,h,a,helpers,path){
 const db=env.DB,base='/api/auth/account/admins';
 if(!await isSuperAdmin(db,a.id,a.role))return response(h,{error:'FORBIDDEN'},403);
 const roster=` FROM users u JOIN account_credentials c ON c.user_id=u.id JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id
 WHERE r.code='admin' AND u.status IN ('active','pending') AND NOT EXISTS(SELECT 1 FROM user_roles z JOIN roles y ON y.id=z.role_id WHERE z.user_id=u.id AND y.code<>'admin')`;
 if(path===base&&req.method==='GET'){
  const list=await db.prepare('SELECT u.id,u.email,u.status,c.username,c.full_name AS name,c.updated_at AS version,(SELECT rights FROM admin_module_access WHERE user_id=u.id) AS rights,EXISTS(SELECT 1 FROM account_super_admin sa WHERE sa.user_id=u.id) AS super_admin'+roster+' ORDER BY super_admin DESC,c.username').all();
  return response(h,{data:list.results.map(({super_admin,rights,...x})=>({...x,access:rights?storedAccess(rights):undefined,self:x.id===a.id,superAdmin:!!super_admin}))});
 }
 const accessOnly=req.method==='PATCH'&&path.endsWith('/access');
 const target=path.slice(base.length+1,accessOnly?-7:undefined);
 const create=path===base&&req.method==='POST',remove=req.method==='DELETE'&&idOK(target),edit=req.method==='PATCH'&&idOK(target);
 if(!create&&target===a.id)return response(h,{error:'SELF_PROTECTED'},403);
 if(!create&&!remove&&!edit)return response(h,{error:'NOT_FOUND'},404);
 const b=await helpers.body(req),cfg=helpers.configuration(env);
 if(!cfg||!validPassword(b?.password))return invalid(h);
 if(!await rate(db,cfg,req,'admin-management:'+a.id,10))return response(h,{error:'TRY_LATER'},429);
 const current=await db.prepare('SELECT password_hash FROM account_credentials WHERE user_id=?').bind(a.id).first();
 if(!current||!await verifyPassword(b.password,cfg.secret,current.password_hash))return invalid(h);
 const token=await digest(helpers.bearer(req)),stamp=now();
 const guard=`EXISTS(SELECT 1 FROM commerce_staff_sessions s JOIN users actor ON actor.id=s.user_id JOIN account_super_admin sa ON sa.user_id=actor.id AND sa.singleton=1 JOIN account_credentials ac ON ac.user_id=actor.id JOIN user_roles ar ON ar.user_id=actor.id JOIN roles rr ON rr.id=ar.role_id WHERE s.token_hash=? AND actor.id=? AND ac.password_hash=? AND s.role='admin' AND rr.code='admin' AND actor.status='active' AND s.revoked_at IS NULL AND s.expires_at>unixepoch() AND s.mfa_verified_at>unixepoch()-43200)`;
 const auth=[token,a.id,current.password_hash],id=create?crypto.randomUUID():target,event=crypto.randomUUID();
 const targetGuard=`id IN (SELECT u.id${roster}) AND NOT EXISTS(SELECT 1 FROM account_super_admin WHERE user_id=users.id) AND ${guard}`;
 const audit=action=>db.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,?,'admin',? WHERE changes()=1").bind(event,a.id,action,id);
 const eventGuard='EXISTS(SELECT 1 FROM audit_logs WHERE id=? AND actor_user_id=? AND entity_id=?)';
 const eventArgs=[event,a.id,id];
 const revoke=()=>['commerce_staff_sessions','auth_sessions'].map(t=>db.prepare("UPDATE "+t+" SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND "+eventGuard).bind(stamp,id,...eventArgs));
 const rights=adminRights(b.access??{});
 const writeRights=()=>db.prepare('INSERT INTO admin_module_access(user_id,rights) SELECT ?,? WHERE '+eventGuard+' ON CONFLICT(user_id) DO UPDATE SET rights=excluded.rights').bind(id,JSON.stringify(rights),...eventArgs);
 if(accessOnly){
  if(!rights||!b.access)return response(h,{error:'INVALID_FIELDS'},400);
  const result=await db.batch([
   db.prepare(`UPDATE users SET status=status WHERE id=? AND ${targetGuard} RETURNING id`).bind(id,...auth),
   audit('admin_access_updated'),writeRights(),...revoke()
  ]);
  return result[0].results.length?response(h,{ok:true}):invalid(h);
 }
 if(remove){
  const result=await db.batch([
   db.prepare(`UPDATE users SET status='closed',email=NULL,phone=NULL WHERE id=? AND ${targetGuard} RETURNING id`).bind(id,...auth),
   audit('admin_deleted'),...revoke(),
   ...['admin_module_access','admin_invitations','staff_credentials','account_credentials','user_roles'].map(t=>db.prepare("DELETE FROM "+t+" WHERE user_id=? AND "+eventGuard).bind(id,...eventArgs))
  ]);
  return result[0].results.length?response(h,{ok:true}):invalid(h);
 }
 const name=typeof b.name==='string'?b.name.trim():'',email=normalizeEmail(b.email),username=normalizeUsername(b.username);
 // Only this endpoint can create ordinary administrators; no caller may assign super-admin.
 if(!rights||!name||name.length>100||!email||!username||username==='kpm'||b.role!==undefined||b.superAdmin!==undefined||!validPassword(b.newPassword)||b.newPassword!==b.confirmPassword)return response(h,{error:'INVALID_FIELDS'},400);
 const verifier=await passwordHash(b.newPassword,cfg.secret);
 try{
  if(create){
   const result=await db.batch([
    db.prepare(`INSERT INTO users(id,email,password_hash,status) SELECT ?,?,'account-auth:external-verifier','active' WHERE ${guard} RETURNING id`).bind(id,email,...auth),
    db.prepare("INSERT INTO user_roles(user_id,role_id) SELECT id,(SELECT id FROM roles WHERE code='admin') FROM users WHERE id=?").bind(id),
    db.prepare("INSERT INTO account_credentials(user_id,username,full_name,password_hash,updated_at) SELECT id,?,?,?,? FROM users WHERE id=?").bind(username,name,verifier,stamp,id),
    audit('admin_created'),writeRights()
   ]);
   if(!result[0].results.length)return invalid(h);
   return response(h,{ok:true},201);
  }
  const result=await db.batch([
   db.prepare(`UPDATE users SET email=?,status='active' WHERE id=? AND ${targetGuard} RETURNING id`).bind(email,id,...auth),
   audit('admin_updated'),
   db.prepare('UPDATE account_credentials SET username=?,full_name=?,password_hash=?,updated_at=MAX(updated_at+1,?) WHERE user_id=? AND '+eventGuard).bind(username,name,verifier,stamp,id,...eventArgs),
   ...revoke(),
   db.prepare('DELETE FROM admin_invitations WHERE user_id=? AND '+eventGuard).bind(id,...eventArgs)
  ]);
  return result[0].results.length?response(h,{ok:true}):invalid(h);
 }catch{return response(h,{error:'ACCOUNT_CONFLICT'},409);}
}
// Administrative customer roster. Closed accounts retain their original identity and references
// to orders, invoices and payments, but cannot authenticate or register again with the same identity.
async function manageCustomers(req,env,h,a,helpers,path){
 const db=env.DB,base='/api/auth/account/customers';
 if(a.role!=='admin')return response(h,{error:'FORBIDDEN'},403);
 const customerOnly=`EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code='customer')
 AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code<>'customer')
 AND NOT EXISTS(SELECT 1 FROM account_super_admin sa WHERE sa.user_id=u.id)`;
 if(path===base&&req.method==='GET'){
  const params=new URL(req.url).searchParams,q=(params.get('q')||'').trim().toLowerCase().slice(0,254),status=params.get('status')||'';
  if(status&&!['active','pending','suspended'].includes(status))return response(h,{error:'INVALID_FIELDS'},400);
  const offset=Math.min(1000000,Math.max(0,parseInt(params.get('offset'),10)||0));
  const list=await db.prepare(`SELECT u.id,u.email,u.phone,u.status,u.created_at,c.username,c.full_name AS name,
    (SELECT COUNT(*) FROM orders o WHERE o.customer_id=u.id) AS orders,
    (SELECT COUNT(*) FROM orders o WHERE o.customer_id=u.id AND LOWER(o.status) IN ('cancelled','canceled')) AS cancelled,
    (SELECT MAX(s.created_at) FROM auth_sessions s WHERE s.user_id=u.id) AS last_login
    FROM users u LEFT JOIN account_credentials c ON c.user_id=u.id
    WHERE u.status<>'closed' AND ${customerOnly} AND (?='' OR u.status=?)
    AND (?='' OR instr(lower(coalesce(u.id,'')||' '||coalesce(u.email,'')||' '||coalesce(u.phone,'')||' '||coalesce(c.username,'')||' '||coalesce(c.full_name,'')),?)>0)
    ORDER BY u.created_at DESC,u.id LIMIT 101 OFFSET ?`).bind(status,status,q,q,offset).all();
  const rows=list.results||[];
  return response(h,{data:rows.slice(0,100),nextOffset:rows.length>100?offset+100:null,canDelete:await isSuperAdmin(db,a.id,a.role)});
 }
 const id=path.slice(base.length+1);
 if(req.method!=='DELETE'||!idOK(id))return response(h,{error:'NOT_FOUND'},404);
 if(!await isSuperAdmin(db,a.id,a.role))return response(h,{error:'FORBIDDEN'},403);
 const b=await helpers.body(req),cfg=helpers.configuration(env);
 if(!cfg||!validPassword(b?.password))return invalid(h);
 if(!await rate(db,cfg,req,'customer-management:'+a.id,10))return response(h,{error:'TRY_LATER'},429);
 const current=await db.prepare('SELECT password_hash FROM account_credentials WHERE user_id=?').bind(a.id).first();
 if(!current||!await verifyPassword(b.password,cfg.secret,current.password_hash))return invalid(h);
 const token=await digest(helpers.bearer(req)),stamp=now(),event=crypto.randomUUID();
 const guard=`EXISTS(SELECT 1 FROM commerce_staff_sessions s JOIN users actor ON actor.id=s.user_id JOIN account_super_admin sa ON sa.user_id=actor.id AND sa.singleton=1 JOIN account_credentials ac ON ac.user_id=actor.id JOIN user_roles ar ON ar.user_id=actor.id JOIN roles rr ON rr.id=ar.role_id WHERE s.token_hash=? AND actor.id=? AND ac.password_hash=? AND s.role='admin' AND rr.code='admin' AND actor.status='active' AND s.revoked_at IS NULL AND s.expires_at>unixepoch() AND s.mfa_verified_at>unixepoch()-43200 AND NOT EXISTS(SELECT 1 FROM user_roles z JOIN roles y ON y.id=z.role_id WHERE z.user_id=actor.id AND y.code<>'admin'))`;
 const eventGuard="EXISTS(SELECT 1 FROM audit_logs WHERE id=? AND actor_user_id=? AND action='customer_deleted' AND entity_id=?)";
 const args=[event,a.id,id];
 const result=await db.batch([
  db.prepare(`UPDATE users AS u SET status='closed',password_hash='account-closed' WHERE u.id=? AND u.status<>'closed' AND ${customerOnly} AND ${guard} RETURNING id`).bind(id,token,a.id,current.password_hash),
  db.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,'customer_deleted','customer',? WHERE changes()=1").bind(...args),
  ...['auth_sessions','commerce_staff_sessions'].map(t=>db.prepare("UPDATE "+t+" SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL AND "+eventGuard).bind(stamp,id,...args)),
  db.prepare("UPDATE account_credentials SET password_hash='account-closed',updated_at=MAX(updated_at+1,?) WHERE user_id=? AND "+eventGuard).bind(stamp,id,...args),
  db.prepare("UPDATE account_challenges SET status='failed',password_hash=NULL WHERE (user_id=? OR email=(SELECT email FROM users WHERE id=?)) AND status IN ('pending','sent') AND "+eventGuard).bind(id,id,...args),
  db.prepare("UPDATE auth_challenges SET status='failed' WHERE status IN ('pending','sent') AND ((channel='email' AND destination=(SELECT email FROM users WHERE id=?)) OR (channel='sms' AND destination=(SELECT phone FROM users WHERE id=?))) AND "+eventGuard).bind(id,id,...args),
  ...['account_tfa_changes','account_email_tfa'].map(t=>db.prepare("DELETE FROM "+t+" WHERE user_id=? AND "+eventGuard).bind(id,...args))
 ]);
 return result[0].results.length?response(h,{ok:true}):response(h,{error:'NOT_FOUND_OR_CLOSED'},409);
}
async function adminPartners(req,env,h,path,user,helpers){
  if(user.role!=='admin')return response(h,{error:'FORBIDDEN'},403);
  if(path==='/api/auth/account/partners'&&req.method==='GET'){
    const params=new URL(req.url).searchParams;
    const all=params.get('view')==='all', offset=Math.max(0,parseInt(params.get('offset'),10)||0);
    const data=await env.DB.prepare(`SELECT p.id,p.display_name AS name,p.approval_status AS status,c.username,u.email,c.full_name,u.phone,p.created_at,p.review_note,p.reviewed_at
      FROM partner_profiles p JOIN users u ON u.id=p.user_id JOIN account_credentials c ON c.user_id=u.id WHERE (?=1 OR p.approval_status IN ('submitted','under_review')) ORDER BY p.created_at DESC,p.id LIMIT 100 OFFSET ?`).bind(all?1:0,offset).all();
    return response(h,{data:(data.results||[]).map(({review_note,...item})=>{
      let detail={notes:review_note||''};
      try{const v=JSON.parse(review_note);if(v?.format==='kpm-review-1')detail=v;}catch{}
      return {...item,notes:detail.notes,category:detail.category,documentsRequired:item.status==='under_review'&&detail.documentsRequired===true};
    })});
  }
  const match=/^\/api\/auth\/account\/partners\/([a-f0-9-]{36})$/.exec(path);
  if(!match||req.method!=='PATCH')return response(h,{error:'NOT_FOUND'},404);
  const b=await helpers.body(req);
  if(!['approved','rejected','under_review','submitted','documents_required'].includes(b?.decision))return response(h,{error:'INVALID_DECISION'},400);
  const notes=typeof b.notes==='string'?b.notes.trim():'',category=typeof b.category==='string'?b.category.trim():'';
  if(notes.length>1000||category.length>80||(['rejected','documents_required'].includes(b.decision)&&!notes))return response(h,{error:'INVALID_NOTES',message:'Add a reason of up to 1,000 characters.'},400);
  const note=JSON.stringify({format:'kpm-review-1',notes,category,documentsRequired:b.decision==='documents_required'});
  const row=await env.DB.prepare("UPDATE partner_profiles SET approval_status=?,reviewed_by=?,review_note=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND approval_status IN ('submitted','under_review') RETURNING id").bind(b.decision==='documents_required'?'under_review':b.decision,user.id,note,match[1]).first();
  return row?response(h,{ok:true}):response(h,{error:'NOT_FOUND_OR_REVIEWED'},409);
}
// The customer profile always belongs to the authenticated account, not a client-supplied ID.
async function customerProfile(req,env,h,helpers,a){
  if(a.role!=='customer')return response(h,{error:'FORBIDDEN'},403);
  const db=env.DB;
  if(req.method==='PATCH'){
    const b=await helpers.body(req),name=typeof b?.name==='string'?b.name.trim():'';
    if(!name||name.length>100||/[\u0000-\u001f\u007f]/.test(name)||Object.keys(b||{}).some(key=>key!=='name'))
      return response(h,{error:'INVALID_FIELDS',message:'Enter a full name of up to 100 characters. Login identity fields cannot be changed here.'},400);
    const tokenHash=await digest(helpers.bearer(req));
    const updated=await db.prepare(`UPDATE account_credentials SET full_name=? WHERE user_id=?
      AND EXISTS(SELECT 1 FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.user_id=account_credentials.user_id
      AND s.revoked_at IS NULL AND s.expires_at>? AND u.status='active') RETURNING user_id`).bind(name,a.id,tokenHash,now()).first();
    if(!updated)return invalid(h);
  }else if(req.method!=='GET')return response(h,{error:'METHOD_NOT_ALLOWED'},405);
  const row=await db.prepare(`SELECT u.id,u.email,u.phone,u.status,c.username,c.full_name AS name,
    EXISTS(SELECT 1 FROM account_verified_email v WHERE v.user_id=u.id AND v.email=u.email) AS email_verified
    FROM account_credentials c JOIN users u ON u.id=c.user_id WHERE c.user_id=? AND u.status='active'`).bind(a.id).first();
  if(!row)return invalid(h);
  return response(h,{profile:{id:row.id,username:row.username,name:row.name,email:row.email||null,phone:row.phone||null,status:row.status,emailVerified:!!row.email_verified}});
}
export async function handleAccount(req,env,h,helpers){
  if(env.AUTH_ENABLED!=='true'||!env.DB)return unavailable(h);
  const path=new URL(req.url).pathname,m=req.method;
  try{
    const match=/^\/api\/auth\/account\/(login|signup|reset|setup)\/(request|verify)$/.exec(path);
    if(match&&m==='POST'){
      if(match[1]!=='login')return match[2]==='request'?await requestCode(req,env,h,helpers,match[1]):await verifyCode(req,env,h,helpers,match[1]);
      const details=await helpers.body(req.clone()),verify=match[2]==='verify';
      let d=details,method='password';
      if(verify&&idOK(details?.challengeId)){
        const challenge=await env.DB.prepare("SELECT c.user_id,c.role,c.username,c.otp_mac,EXISTS(SELECT 1 FROM staff_credentials sc WHERE sc.user_id=c.user_id AND sc.seed_cipher IS NOT NULL) app FROM account_challenges c WHERE c.id=? AND c.operation='login'").bind(details.challengeId).first();
        if(challenge){d={role:challenge.role,username:challenge.username,id:challenge.user_id,deviceModel:details?.deviceModel,hostname:details?.hostname};method=challenge.otp_mac==='app-only'?'authenticator':challenge.app?'email + authenticator':'email OTP';}
      }
      if(await isLoginBlocked(env.DB,req)){
        const owner=verify?d?.id&&await isSuperAdmin(env.DB,d.id,d.role):d?.role==='admin'&&normalizeUsername(d.username)&&await env.DB.prepare('SELECT 1 FROM account_super_admin sa JOIN account_credentials c ON c.user_id=sa.user_id WHERE c.username=?').bind(normalizeUsername(d.username)).first();
        if(!owner){const denied=response(h,{error:'LOGIN_RESTRICTED'},403);await recordLogin(env.DB,req,denied,method,verify,d);return denied;}
      }
      const result=verify?await verifyCode(req,env,h,helpers,match[1]):await requestCode(req,env,h,helpers,match[1]);
      await recordLogin(env.DB,req,result,method,verify,d);
      return result;
    }
    const a=await actor(req,env);
    if(!a)return invalid(h);
    if(path==='/api/auth/account/login-monitor'||path.startsWith('/api/auth/account/login-monitor/'))return await handleLoginMonitor(req,env.DB,h,a,helpers);
    const permissionPath=/^\/api\/auth\/account\/admins\/([a-f0-9-]{36})\/login-monitor$/.exec(path);
    if(permissionPath)return await manageMonitorAccess(req,env.DB,h,a,helpers,permissionPath[1],async password=>{
      const cfg=helpers.configuration(env);if(!cfg||!validPassword(password)||!await rate(env.DB,cfg,req,'monitor-access:'+a.id,10))return false;
      const row=await env.DB.prepare('SELECT c.password_hash FROM account_credentials c JOIN commerce_staff_sessions s ON s.user_id=c.user_id WHERE c.user_id=? AND s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.mfa_verified_at>?').bind(a.id,await digest(helpers.bearer(req)),now(),now()-43200).first();
      return !!row&&await verifyPassword(password,cfg.secret,row.password_hash);
    });
    if(a.role==='admin'&&/^\/api\/auth\/account\/(customers|partners)(?:\/|$)/.test(path)&&!permits(await rightsFor(env.DB,a),path.split('/')[4],m))return response(h,{error:'FORBIDDEN'},403);
    if(path==='/api/auth/account/customers'||path.startsWith('/api/auth/account/customers/'))return await manageCustomers(req,env,h,a,helpers,path);
    if(path==='/api/auth/account/admins'||path.startsWith('/api/auth/account/admins/'))return await manageAdmins(req,env,h,a,helpers,path);
    if(path==='/api/auth/account/tfa'||path.startsWith('/api/auth/account/tfa/'))return await security(req,env,h,helpers,a,path);
    if(path==='/api/auth/account/profile')return await customerProfile(req,env,h,helpers,a);
    if(path==='/api/auth/account/me'&&m==='GET'){
      const c=await env.DB.prepare('SELECT username,full_name FROM account_credentials WHERE user_id=?').bind(a.id).first();
      if(!c)return invalid(h);
      return response(h,{user:{id:a.id,role:a.role,username:c.username,name:c.full_name,access:await rightsFor(env.DB,a),superAdmin:await isSuperAdmin(env.DB,a.id,a.role)}});
    }
    if(path==='/api/auth/account/logout'&&m==='POST'){
      const hash=await digest(helpers.bearer(req));const table=a.role==='customer'?'auth_sessions':'commerce_staff_sessions';
      await recordLogout(req,env.DB,a);
      await env.DB.prepare(`UPDATE ${table} SET revoked_at=? WHERE token_hash=? AND user_id=? AND revoked_at IS NULL`).bind(now(),hash,a.id).run();return response(h,{ok:true});
    }
    if(path.startsWith('/api/auth/account/partners'))return await adminPartners(req,env,h,path,a,helpers);
    return response(h,{error:'NOT_FOUND'},404);
  }catch{return unavailable(h);}
}
export async function purgeAccounts(env){
  if(!env.DB)return;
  try{await purgeMonitor(env.DB)}catch{}
  await env.DB.batch([env.DB.prepare('DELETE FROM account_factor_requests WHERE expires<=?').bind(now()),env.DB.prepare('DELETE FROM account_tfa_changes WHERE expires_at<=?').bind(now()),env.DB.prepare('DELETE FROM account_rate WHERE created_at<=?').bind(now()-900),env.DB.prepare('DELETE FROM account_challenges WHERE expires_at<=?').bind(now())]);
}
