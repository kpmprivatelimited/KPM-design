import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleAccount,passwordHash} from './account-auth.js';
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE audit_logs(id TEXT PRIMARY KEY,actor_user_id TEXT,action TEXT,entity_type TEXT,entity_id TEXT);
CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,phone TEXT UNIQUE,password_hash TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending');
CREATE TABLE roles(id INTEGER PRIMARY KEY,code TEXT UNIQUE);
INSERT INTO roles VALUES (1,'customer'),(2,'partner'),(3,'admin');
CREATE TABLE user_roles(user_id TEXT REFERENCES users(id),role_id INTEGER REFERENCES roles(id),PRIMARY KEY(user_id,role_id));
CREATE TABLE partner_profiles(id TEXT PRIMARY KEY,user_id TEXT UNIQUE REFERENCES users(id),legal_name TEXT,display_name TEXT,approval_status TEXT,reviewed_by TEXT,reviewed_at TEXT,review_note TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE auth_email_quota(id TEXT PRIMARY KEY,created_at INTEGER);
CREATE TABLE auth_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),created_at INTEGER,expires_at INTEGER,revoked_at INTEGER);
CREATE TABLE commerce_staff_sessions(token_hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),role TEXT,mfa_verified_at INTEGER,expires_at INTEGER,revoked_at INTEGER);
CREATE TABLE staff_credentials(user_id TEXT PRIMARY KEY,seed_cipher TEXT,last_step INTEGER);
INSERT INTO users VALUES('test-admin','admin@example.test',NULL,'legacy','active');
INSERT INTO user_roles VALUES('test-admin',3);
INSERT INTO staff_credentials VALUES('test-admin','test-seed',-1);
`);
sqlite.exec(readFileSync(new URL('./account-auth.sql',import.meta.url),'utf8'));
class Stmt{
 constructor(q,args=[]){this.q=q;this.args=args;}
 bind(...args){return new Stmt(this.q,args)}
 async first(){return sqlite.prepare(this.q).get(...this.args)||null}
 async all(){return {results:sqlite.prepare(this.q).all(...this.args)}}
 async run(){return {success:true,meta:sqlite.prepare(this.q).run(...this.args)}}
}
const DB={prepare:q=>new Stmt(q),batch:async list=>{
 sqlite.exec('BEGIN');try{const out=[];for(const s of list){if(/RETURNING/i.test(s.q))out.push(await s.all());else out.push(await s.run());}sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}
}};
const env={DB,AUTH_ENABLED:'true',STAFF_AUTH_ENABLED:'true'};
let lastCode, lastEmail, deliveryOK=true;
const helpers={configuration:()=>({provider:'brevo',secret:'test-only-secret-abcdefghijklmnopqrstuvwxyz'}),body:req=>req.json(),deliver:async(cfg,channel,email,code)=>{lastCode=code;lastEmail=email;return {ok:deliveryOK,status:deliveryOK?201:503}},recordDeliveryFailure:async()=>{},bearer:r=>r.headers.get('authorization')?.slice(7),openSeed:async()=>new Uint8Array(20),totp:async()=> '123456'};
let ip=1,ok=0;
const password='Test-only-strong-password-27';
async function req(path,body,method='POST',token){const r=await handleAccount(new Request('https://test.example/api/auth/account/'+path,{method,headers:{'CF-Connecting-IP':'192.0.2.'+ip,'Content-Type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env,{},helpers);return {status:r.status,data:await r.json()}}
function expect(r,status){assert.equal(r.status,status,JSON.stringify(r));ok++}
const signup={role:'customer',username:'sampleuser',email:'customer@example.test',name:'Sample Customer',password};
let r=await req('signup/request',signup);expect(r,202);assert.equal(lastEmail,signup.email);
const challengeId=r.data.challengeId,code=lastCode;
expect(await req('signup/verify',{challengeId,code:code==='000000'?'000001':'000000'}),401);
expect(await req('signup/verify',{challengeId,code}),201);
expect(await req('signup/verify',{challengeId,code}),401);
assert.equal(sqlite.prepare('SELECT count(*) count FROM account_credentials').get().count,1);
assert.ok(!sqlite.prepare('SELECT password_hash FROM account_credentials').get().password_hash.includes(password));
expect(await req('login/request',{role:'customer',username:signup.username,password:'Wrong-password-123'}),401);
async function change(token,enabled){
 const x=await req('tfa/request',{enabled,password},'POST',token);expect(x,202);
 const payload={challengeId:x.data.challengeId,code:lastCode};
 expect(await req('tfa/verify',{...payload,code:lastCode==='111111'?'000000':'111111'},'POST',token),401);
 expect(await req('tfa/verify',payload,'POST',token),200);
 expect(await req('me',undefined,'GET',token),401);
}
async function direct(account){
 lastCode=null;
 const r=await req('login/request',{role:account.role,username:account.username,password});expect(r,200);
 assert.equal(lastCode,null);assert.equal(r.data.user.role,account.role);
 assert.equal((await req('tfa',undefined,'GET',r.data.token)).data.enabled,false);
 return r;
}
let login=await direct(signup);
expect(await req('me',undefined,'GET',login.data.token),200);
expect(await req('partners',undefined,'GET',login.data.token),403);
expect(await req('logout',{},'POST',login.data.token),200);
expect(await req('me',undefined,'GET',login.data.token),401);
expect(await req('signup/request',{...signup,role:'admin',username:'publicadmin'}),403);
ip++;
const partner={role:'partner',username:'partneruser',email:'partner@example.test',name:'Sample Partner',password};
r=await req('signup/request',partner);expect(r,202);expect(await req('signup/verify',{challengeId:r.data.challengeId,code:lastCode}),201);
expect(await req('login/request',{role:'partner',username:partner.username,password}),403);
const admin={role:'admin',username:'kpm',email:'admin@example.test',name:'Admin',password};
expect(await req('setup/request',admin),403);
sqlite.prepare('INSERT INTO account_credentials VALUES(?,?,?,?,?)').run('test-admin',admin.username,admin.name,await passwordHash(password,helpers.configuration().secret),1);
sqlite.exec(readFileSync(new URL('./account-auth.sql',import.meta.url),'utf8'));
r=await req('login/request',{role:'admin',username:admin.username,password});expect(r,202);
const adminLogin=await req('login/verify',{challengeId:r.data.challengeId,code:lastCode});expect(adminLogin,200);assert.equal(adminLogin.data.user.superAdmin,true);assert.equal((await req('me',undefined,'GET',adminLogin.data.token)).data.user.superAdmin,true);
r=await req('partners',undefined,'GET',adminLogin.data.token);expect(r,200);assert.equal(r.data.data.length,1);
const reviewPath='partners/'+r.data.data[0].id;
expect(await req(reviewPath,{decision:'rejected'},'PATCH',adminLogin.data.token),400);
expect(await req(reviewPath,{decision:'documents_required',notes:'Provide ID',category:'Business identity'},'PATCH',adminLogin.data.token),200);
const pending=(await req('partners?view=all',undefined,'GET',adminLogin.data.token)).data.data[0];
assert.equal(pending.documentsRequired,true);assert.equal(pending.notes,'Provide ID');
expect(await req(reviewPath,{decision:'approved'},'PATCH',adminLogin.data.token),200);
expect(await req(reviewPath,{decision:'rejected',notes:'late'},'PATCH',adminLogin.data.token),409);
assert.equal((await req('partners?view=all',undefined,'GET',adminLogin.data.token)).data.data[0].status,'approved');
expect(await req('tfa',undefined,'GET',adminLogin.data.token),403);
sqlite.exec('DELETE FROM account_rate');
const firstPartner=await direct(partner);
await change(firstPartner.data.token,true);
r=await req('login/request',{role:'partner',username:partner.username,password,tfa:false});expect(r,202);
const partnerLogin=await req('login/verify',{challengeId:r.data.challengeId,code:lastCode});expect(partnerLogin,200);
expect(await req('partners',undefined,'GET',partnerLogin.data.token),403);
await change(partnerLogin.data.token,false);
await direct(partner);
ip++;
sqlite.exec('DELETE FROM account_rate');
login=await direct(signup);await change(login.data.token,true);
// Clear simulated rate rows to start an independent reset scenario.
sqlite.exec('DELETE FROM account_rate');
r=await req('login/request',{role:'customer',username:signup.username,password});expect(r,202);
login=await req('login/verify',{challengeId:r.data.challengeId,code:lastCode});expect(login,200);
const newPassword='New-test-password-only-88';
r=await req('reset/request',{role:'customer',username:signup.username,email:signup.email,password:newPassword});expect(r,202);
expect(await req('reset/verify',{challengeId:r.data.challengeId,code:lastCode}),200);
expect(await req('me',undefined,'GET',login.data.token),401);
expect(await req('login/request',{role:'customer',username:signup.username,password}),401);
r=await req('login/request',{role:'customer',username:signup.username,password:newPassword});expect(r,202);
sqlite.prepare('UPDATE account_challenges SET expires_at=0 WHERE id=?').run(r.data.challengeId);
expect(await req('login/verify',{challengeId:r.data.challengeId,code:lastCode}),401);
sqlite.exec('DELETE FROM account_rate');
const root=adminLogin.data.token;
expect(await req('admins',undefined,'GET',root),200);
expect(await req('admins',undefined,'GET'),401);
const actor2=await direct(partner);
expect(await req('admins',undefined,'GET',actor2.data.token),403);
const secondPassword='Second-admin-password-123';
const details={email:'second@example.test',username:'secondadmin',name:'Second Admin',password,newPassword:secondPassword,confirmPassword:secondPassword};
expect(await req('admins',details,'POST',actor2.data.token),403);
expect(await req('admins',{...details,password:'wrong-password-here'},'POST',root),401);
expect(await req('admins',{...details,confirmPassword:'mismatch'},'POST',root),400);
expect(await req('admins',{...details,username:'kpm'},'POST',root),400);
expect(await req('admins',{...details,superAdmin:true},'POST',root),400);
lastCode=null;
const created=await req('admins',details,'POST',root);expect(created,201);
assert.equal(created.data.code,undefined);assert.equal(lastCode,null);
expect(await req('admins',details,'POST',root),409);
const roster=(await req('admins',undefined,'GET',root)).data.data;
assert.equal(roster.find(x=>x.self).superAdmin,true);
const row=roster.find(x=>!x.self);assert.equal(row.status,'active');assert.equal(row.superAdmin,false);
const id=row.id,path='admins/'+id;
const reg={role:'admin',username:details.username,email:details.email,password:secondPassword};
expect(await req('reset/request',{...reg,invite:'d'.repeat(64)}),401);
r=await req('login/request',reg);expect(r,202);
const second=await req('login/verify',{challengeId:r.data.challengeId,code:lastCode});expect(second,200);assert.equal(second.data.user.superAdmin,false);
expect(await req('admins',undefined,'GET',second.data.token),403);
expect(await req('admins',details,'POST',second.data.token),403);
expect(await req('admins/test-admin',details,'PATCH',root),403);
expect(await req('admins/test-admin',{password},'DELETE',root),403);
expect(await req(path,details,'PATCH',second.data.token),403);
expect(await req(path,{password},'DELETE',second.data.token),403);
expect(await req(path,{password},'DELETE',actor2.data.token),403);
expect(await req('partners?view=all',undefined,'GET',second.data.token),200);
sqlite.exec('DELETE FROM account_rate');
const changedPassword='Changed-admin-password-321';
expect(await req(path,{...details,username:'changedadmin',newPassword:changedPassword,confirmPassword:changedPassword},'PATCH',root),200);
expect(await req('me',undefined,'GET',second.data.token),401);
expect(await req('login/request',reg),401);
expect(await req('login/request',{...reg,username:'changedadmin'}),401);
r=await req('login/request',{...reg,username:'changedadmin',password:changedPassword});expect(r,202);
const updated=await req('login/verify',{challengeId:r.data.challengeId,code:lastCode});expect(updated,200);
expect(await req(path,{password},'DELETE',root),200);
expect(await req('me',undefined,'GET',updated.data.token),401);
assert.equal((await req('admins',undefined,'GET',root)).data.data.length,1);
assert.equal(sqlite.prepare("SELECT count(*) AS n FROM audit_logs WHERE action='admin_deleted'").get().n,1);
assert.equal(sqlite.prepare("SELECT count(*) AS n FROM account_super_admin").get().n,1);
sqlite.exec('DELETE FROM account_rate');
deliveryOK=false;
expect(await req('login/request',{role:'customer',username:signup.username,password:newPassword}),503);
sqlite.exec('DELETE FROM account_rate');
await direct(partner);
console.log(ok+' authentication assertions passed: signup, OTP replay, role isolation, partner approval, staff enrollment, login, logout, reset, expiry, and provider failure.');
