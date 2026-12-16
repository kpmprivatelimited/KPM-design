import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {handleAuth} from './auth.js';
import {passwordHash} from './account-auth.js';
const file=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const sqlite=new DatabaseSync(':memory:');sqlite.exec(file('schema.sql')+file('security.sql')+file('login-monitor.sql'));
class Stmt{constructor(q,args=[]){this.q=q;this.args=args}bind(...args){return new Stmt(this.q,args)}async first(){return sqlite.prepare(this.q).get(...this.args)||null}async all(){return {results:sqlite.prepare(this.q).all(...this.args)}}async run(){return {success:true,meta:sqlite.prepare(this.q).run(...this.args)}}}
const DB={prepare:q=>new Stmt(q),batch:async ss=>{sqlite.exec('BEGIN');try{const rs=[];for(const s of ss)rs.push(/RETURNING/i.test(s.q)?await s.all():await s.run());sqlite.exec('COMMIT');return rs}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const env={DB,AUTH_ENABLED:'true',STAFF_AUTH_ENABLED:'true',OTP_PROVIDER:'brevo',OTP_PEPPER:'c'.repeat(44),BREVO_API_KEY:'b'.repeat(32),BREVO_FROM_EMAIL:'test@example.test'};
const password='Test-only-strong-password-27',ph=await passwordHash(password,env.OTP_PEPPER),stamp=Math.floor(Date.now()/1000);
sqlite.exec("INSERT INTO roles(code) VALUES('admin'),('customer'),('partner')");
const users={};
for(const [i,name] of ['root','admin','customer','partner'].entries()){
 const id=crypto.randomUUID(),role=i<2?'admin':name,token=String(i).repeat(64),hash=createHash('sha256').update(token).digest('hex');users[name]={id,role,token};
 sqlite.prepare("INSERT INTO users(id,email,password_hash,status) VALUES(?,?,'test','active')").run(id,name+'@example.test');
 sqlite.prepare("INSERT INTO user_roles SELECT ?,id FROM roles WHERE code=?").run(id,role);
 sqlite.prepare('INSERT INTO account_credentials VALUES(?,?,?,?,1)').run(id,name,name,ph);
 sqlite.prepare('INSERT INTO account_verified_email VALUES(?,?,?)').run(id,name+'@example.test',stamp);
 if(name==='root')sqlite.prepare('INSERT INTO account_super_admin VALUES(1,?)').run(id);
 if(role==='partner')sqlite.prepare("INSERT INTO partner_profiles(id,user_id,legal_name,display_name,approval_status) VALUES('p',?,'Partner','Partner','approved')").run(id);
 if(role==='customer')sqlite.prepare('INSERT INTO auth_sessions VALUES(?,?,?,?,NULL)').run(hash,id,stamp,stamp+3600);
 else sqlite.prepare('INSERT INTO commerce_staff_sessions VALUES(?,?,?,?,?,NULL)').run(hash,id,role,stamp,stamp+3600);
}
const base='https://test.example/api/auth/account/';
async function call(path,who,expected=200,body,method=body?'POST':'GET'){
 const req=new Request(base+path,{method,headers:{'content-type':'application/json','CF-Connecting-IP':who==='root'?'203.0.113.1':'203.0.113.2','User-Agent':'Test browser',...(who?{Authorization:'Bearer '+users[who].token}:{})},body:body?JSON.stringify(body):undefined});
 Object.defineProperty(req,'cf',{value:{country:'IN',region:'Tamil Nadu',city:'Coimbatore'}});
 const res=await handleAuth(req,env,{}),d=await res.json();assert.equal(res.status,expected,path+JSON.stringify(d));return d;
}
const rootModel='Pixel Test',otherModel='Android Test',rootHost='KPM-ADMIN-PC',otherHost='KPM-CUSTOMER-PC';
for(const who of Object.keys(users))await call('login-monitor/heartbeat',who,200,who==='root'?{deviceModel:rootModel,hostname:rootHost}:who==='customer'||who==='partner'?{deviceModel:otherModel,hostname:otherHost}:{deviceId:'12345678-1234-4123-8123-123456789abc',hostname:'invalid hostname'});
await call('login-monitor/heartbeat','root',200,{deviceModel:otherModel,hostname:otherHost});
await call('login-monitor?section=live',null,401);
for(const who of ['admin','customer','partner'])await call('login-monitor?section=live',who,403);
let d=await call('login-monitor?section=live','root');assert.equal(d.counts.online,4);assert.equal(d.rows.length,4);assert.equal(d.rows.find(r=>r.role==='superadmin').ip,'203.0.113.1');assert(d.rows.every(r=>!('token_hash' in r)));assert.equal(d.rows.find(r=>r.role==='superadmin').device_model,rootModel);assert.equal(d.rows.find(r=>r.role==='superadmin').hostname,rootHost);assert.equal(d.rows.find(r=>r.role==='admin').device_model,null);assert.equal(d.rows.find(r=>r.role==='admin').hostname,null);assert.equal(d.rows.find(r=>r.role==='customer').hostname,null);assert.equal(d.rows.find(r=>r.role==='partner').hostname,null);assert.equal(d.rows.find(r=>r.role==='customer').device_model,otherModel);assert(d.rows.every(r=>!('device_id' in r)));assert.equal(sqlite.prepare('SELECT count(*) n FROM login_monitor_session_devices').get().n,0);
const route='admins/'+users.admin.id+'/login-monitor';
await call(route,'admin',403,{permissions:['live'],password},'PATCH');
await call(route,'root',401,{permissions:['live'],password:'wrong-password-123'},'PATCH');
await call(route,'root',200,{permissions:['live','history'],password},'PATCH');
d=await call('login-monitor?section=live','admin');assert(d.rows.every(r=>r.ip===null&&r.city===null&&r.device_model===null&&r.hostname===null));await call('login-monitor?section=activity','admin',403);
const c=d.rows.find(r=>r.role==='customer');await call('login-monitor/revoke','admin',403,{id:c.id});
await call(route,'root',200,{permissions:['live','history','revoke','ip','location','device'],password},'PATCH');
d=await call('login-monitor?section=live','admin');assert(d.rows.some(r=>r.city==='Coimbatore'));assert(d.rows.some(r=>r.device_model===rootModel));assert(d.rows.every(r=>r.hostname===null));await call(route,'root',200,{permissions:['live','history','revoke','ip','location','device','hostname'],password},'PATCH');d=await call('login-monitor?section=live','admin');assert(d.rows.some(r=>r.hostname===rootHost));
await call('login-monitor/revoke','admin',403,{id:d.rows.find(r=>r.role==='superadmin').id});
await call('login-monitor/revoke','admin',200,{id:c.id});await call('login-monitor/heartbeat','customer',401,{});
d=await call('login-monitor?section=live','root');assert.equal(d.counts.online,3);assert.equal(d.rows.find(r=>r.id===c.id).status,'offline');
await call('login/request',null,401,{role:'customer',username:'customer',password:'Wrong-password-12345',deviceModel:otherModel,hostname:otherHost});
d=await call('login-monitor?section=history','root');assert(d.rows.some(r=>r.event==='login_failed'&&r.device_model===otherModel&&r.hostname===null));assert(d.rows.some(r=>r.event==='revoked'&&r.device_model===otherModel&&r.hostname===null));
await call('login-monitor?section=activity','root');
await call(route,'root',200,{permissions:[],password},'PATCH');await call('login-monitor?section=live','admin',403);
await call('login-monitor/blocks','root',200,{ip:'203.0.113.2',blocked:true});await call('login/request',null,403,{role:'customer',username:'customer',password});
await call('login-monitor/blocks','root',200,{ip:'203.0.113.2',blocked:false});
await call('login-monitor/suspend','root',200,{id:users.partner.id});await call('login-monitor/heartbeat','partner',401,{});
await call('login-monitor/restore','root',200,{id:users.partner.id});
const success=await call('login/request',null,200,{role:'customer',username:'customer',password,deviceModel:otherModel,hostname:otherHost});assert(success.token);
d=await call('login-monitor?section=history','root');assert(d.rows.some(r=>(r.event==='new_login_device'||r.event==='login_success')&&r.device_model===otherModel&&r.hostname===null));d=await call('login-monitor?section=alerts','root');assert(d.rows.some(r=>r.event==='login_failed'&&r.device_model===otherModel&&r.hostname===null));
console.log('Login monitor: all roles, heartbeats, IP redaction, permissions, revocation, blocks, history and suspension passed.');
