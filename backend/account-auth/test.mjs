import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleAuth,totp} from './auth.js';
import {passwordHash} from './account-auth.js';
import {actor} from './commerce.js';
const file=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(file('schema.sql')+file('security.sql')+file('login-monitor.sql'));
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
const Factors=(await import('data:text/javascript;base64,'+Buffer.from(file('kpm-auth.js').replace("import { WorkerEntrypoint } from 'cloudflare:workers';","class WorkerEntrypoint {}")).toString('base64'))).default;
const AUTH=new Factors();AUTH.env={AUTH_ENCRYPTION_KEY:'a'.repeat(44)};
const env={DB,AUTH,AUTH_ENABLED:'true',STAFF_AUTH_ENABLED:'true',OTP_PROVIDER:'brevo',BREVO_API_KEY:'b'.repeat(32),BREVO_FROM_EMAIL:'from@example.test',OTP_PEPPER:'c'.repeat(44)};
let mail,notice;
global.fetch=async(url,o)=>{const s=JSON.parse(o.body).textContent;if(s.includes('Super Admin'))notice=true;else mail=s.match(/\d{6}/)[0];return new Response('{}',{status:201})};
const password='Test-only-strong-password-27',ph=await passwordHash(password,env.OTP_PEPPER);
let time=Date.now();Date.now=()=>time;
const request=(path,b,token)=>new Request('https://test.example/api/auth/account/'+path,{method:b?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(b)});
async function call(path,b,token,status=200){
 const r=await handleAuth(request(path,b,token),env,{}),d=await r.json();
 assert.equal(r.status,status,path+' '+d.error+' '+r.status);return d;
}
sqlite.exec("INSERT INTO roles(code) VALUES('customer'),('partner'),('admin')");
let root,admin;
for(const username of ['kpm','admin','customer','partner']){
 time+=901000;
 const role=username==='kpm'?'admin':username,id=crypto.randomUUID(),credentials={role,username,password};
 sqlite.prepare("INSERT INTO users(id,email,password_hash,status) VALUES(?,?,'external','active')").run(id,username+'@example.test');
 sqlite.prepare("INSERT INTO user_roles SELECT ?,id FROM roles WHERE code=?").run(id,role);
 sqlite.prepare("INSERT INTO account_credentials VALUES(?,?,?,?,1)").run(id,username,username,ph);
 if(username==='kpm')sqlite.prepare('INSERT INTO account_super_admin VALUES(1,?)').run(id);
 if(role==='partner')sqlite.prepare("INSERT INTO partner_profiles(id,user_id,legal_name,display_name,approval_status) VALUES('partner',?,'test','test','approved')").run(id);
 const login=()=>call('login/request',credentials,null,202);
 let q=await login();assert(q.emailRequired);
 const proof={code:mail,challengeId:q.challengeId};
 let {token}=await call('login/verify',proof);
 await call('login/verify',proof,null,401);
 const me=async t=>await actor(request('me',undefined,t),env);
 assert.equal((await me(token)).role,role);
 const change=async(action,additional={})=>call('tfa/request',{password,action,...additional},token,202);
 const confirm=async(q,app)=>call('tfa/verify',{challengeId:q.challengeId,code:mail,authenticatorCode:app},token);
 if(role==='admin'){await confirm(await change('email-off'));assert(!await me(token));}
 token=(await call('login/request',credentials)).token;assert.equal((await me(token)).role,role);
 if(username==='kpm'){root=token;continue;}
 if(username==='admin'){admin=token;await call('tfa/request',{password,action:'reset',username:'kpm',role:'admin'},token,403);}
 q=await change('enroll');
 const bits=Array.from(q.secret,x=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(x).toString(2).padStart(5,'0')).join('');
 const app=()=>totp(Uint8Array.from(bits.match(/.{8}/g),b=>parseInt(b,2)),Math.floor(time/30000));
 await confirm(q,await app());assert(!await me(token));
 q=await login();assert(q.appRequired&&!q.emailRequired);
 await call('login/verify',{challengeId:q.challengeId,authenticatorCode:await app()},null,401);
 time+=31000;
 token=(await call('login/verify',{challengeId:q.challengeId,authenticatorCode:await app()})).token;
 assert.equal((await me(token)).role,role);
 if(role==='admin'){
   await call('tfa/profile',{username,role},token,403);
   await call('tfa/request',{password,action:'manage-off',username,role,targetId:id},token,403);
   const profile=()=>call('tfa/profile',{username,role},root);
   assert.equal((await profile()).targetId,id);
   for(const action of ['manage-on','manage-off']){
     q=await call('tfa/request',{password,action,username,role,targetId:id},root,202);
     const proof={challengeId:q.challengeId,code:mail};
     await call('tfa/verify',proof,root);
     await call('tfa/verify',proof,root,401);
     const state=await profile();
     assert.equal(state.enabled,action==='manage-on');assert(state.app);
     assert(!await me(token));
   }
   q=await call('tfa/request',{password,action:'reset',username,role},root,202);
   await call('tfa/verify',{challengeId:q.challengeId,code:mail},root);
   assert(notice&&!await me(token));assert((await login()).emailRequired);
 }else{
   time+=31000;await confirm(await change('email-on',{authenticatorCode:await app()}));
   q=await login();assert(q.emailRequired&&q.appRequired);time+=31000;
   await call('login/verify',{challengeId:q.challengeId,code:mail},null,401);
   await call('login/verify',{challengeId:q.challengeId,code:mail,authenticatorCode:await app()});
 }
 console.log(username,'passed');
}
console.log('All roles passed');
