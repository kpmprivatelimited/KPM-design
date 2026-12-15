import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";
import {totp} from "../src/auth.js";

let DatabaseSync;
try { ({DatabaseSync}=await import("node:sqlite")); } catch {}
const cases = DatabaseSync ? test : test.skip;

function setup(){
 const db=new DatabaseSync(":memory:");
 for(const name of ["0001_initial.sql","0002_marketplace_categories.sql","0003_customer_auth.sql","0004_email_quota.sql","0005_commerce_requests.sql","0006_staff_auth.sql"]){
  db.exec(readFileSync(new URL("../migrations/"+name,import.meta.url),"utf8"));
 }
 const env={AUTH_ENABLED:"true",OTP_PEPPER:"local-test-only-secret-abcdefghijklmnopqrstuvwxyz",OTP_DELIVERY_TOKEN:"local-test-only-token",OTP_DELIVERY_URL:"https://otp.test.invalid/send",DB:{
  prepare(sql){
   const make=(args=[])=>({bind(...v){return make(v)},async first(){return db.prepare(sql).get(...args)||null},async run(){const result=db.prepare(sql).run(...args);return {success:true,meta:{changes:result.changes}}},async all(){return {results:db.prepare(sql).all(...args)}}});
   return make();
  },
  async batch(statements){
   db.exec("BEGIN");
   try {const results=[];for(const statement of statements)results.push(await statement.run());db.exec("COMMIT");return results;}
   catch(e){db.exec("ROLLBACK");throw e;}
  }
 }};
 const sent=[];
 const original=globalThis.fetch;
 globalThis.fetch=async (url,options)=>{assert.equal(url,"https://otp.test.invalid/send");sent.push(JSON.parse(options.body));return new Response(null,{status:204});};
 const call=(path,body,token,method=body===undefined?"GET":"POST")=>worker.fetch(new Request("https://kpm.local"+path,{method,headers:{"content-type":"application/json","CF-Connecting-IP":"192.0.2.3",...(token?{authorization:"Bearer "+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
 const start=async(channel,destination)=>{const response=await call("/api/auth/otp/request",{channel,destination});assert.equal(response.status,202);return (await response.json()).challengeId;};
 return {db,env,sent,call,start,close(){globalThis.fetch=original;db.close();}};
}
cases("email signup, session verification, revocation and replay prevention",async()=>{
 const s=setup();try{
  const id=await s.start("email"," Customer@example.test ");
  assert.equal(s.sent[0].destination,"customer@example.test");
  const code=s.sent[0].code;assert.match(code,/^\d{6}$/);
  const stored=s.db.prepare("SELECT otp_mac FROM auth_challenges").get();
  assert.notEqual(stored.otp_mac,code);
  const wrong=code==="000000"?"111111":"000000";
  assert.equal((await s.call("/api/auth/otp/verify",{challengeId:id,code:wrong})).status,401);
  const v=await s.call("/api/auth/otp/verify",{challengeId:id,code});assert.equal(v.status,200);
  const {token,user}=await v.json();assert.equal(user.role,"customer");assert.match(token,/^[0-9a-f]{64}$/);
  assert.notEqual(s.db.prepare("SELECT token_hash FROM auth_sessions").get().token_hash,token);
  assert.equal((await s.call("/api/auth/me",undefined,token)).status,200);
  assert.equal((await s.call("/api/auth/me",undefined,"a".repeat(64))).status,401);
  assert.equal((await s.call("/api/auth/otp/verify",{challengeId:id,code})).status,401);
  assert.equal((await s.call("/api/auth/logout",{},token)).status,200);
  assert.equal((await s.call("/api/auth/me",undefined,token)).status,401);
 }finally{s.close();}
});
cases("SMS, expired code, maximum attempts, and rate limit",async()=>{
 const s=setup();try{
  const id=await s.start("sms","+919876543210");assert.equal(s.sent[0].channel,"sms");
  let code=s.sent[0].code;const wrong=code==="000000"?"111111":"000000";
  for(let i=0;i<5;i++)assert.equal((await s.call("/api/auth/otp/verify",{challengeId:id,code:wrong})).status,401);
  assert.equal((await s.call("/api/auth/otp/verify",{challengeId:id,code})).status,401);
  const exp=await s.start("sms","+919876543210");code=s.sent[1].code;
  s.db.prepare("UPDATE auth_challenges SET expires_at=0 WHERE id=?").run(exp);
  assert.equal((await s.call("/api/auth/otp/verify",{challengeId:exp,code})).status,401);
  await s.start("sms","+919876543210");
  assert.equal((await s.call("/api/auth/otp/request",{channel:"sms",destination:"+919876543210"})).status,429);
 }finally{s.close();}
});
cases("admin, partner, and suspended account cannot obtain customer sessions",async()=>{
 const s=setup();try{
  for(const role of ["admin","partner","support"]){
   assert.equal((await s.call("/api/auth/otp/request",{channel:"email",destination:"new@example.test",role})).status,403);
   s.db.prepare("INSERT INTO users(id,email,password_hash,status) VALUES(?,?,?,'active')").run(role,role+"@example.test","not-a-password");
   s.db.prepare("INSERT INTO user_roles(user_id,role_id) SELECT ?,id FROM roles WHERE code=?").run(role,role);
   const id=await s.start("email",role+"@example.test");
   assert.equal((await s.call("/api/auth/otp/verify",{challengeId:id,code:s.sent.at(-1).code})).status,401);
  }
  s.db.prepare("INSERT INTO users(id,email,password_hash,status) VALUES('suspended','suspended@example.test','not-a-password','suspended')").run();
  s.db.prepare("INSERT INTO user_roles(user_id,role_id) SELECT 'suspended',id FROM roles WHERE code='customer'").run();
  const id=await s.start("email","suspended@example.test");
  assert.equal((await s.call("/api/auth/otp/verify",{challengeId:id,code:s.sent.at(-1).code})).status,401);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM auth_sessions").get().n,0);
 }finally{s.close();}
});
cases("fail closed without configured delivery; malformed requests denied",async()=>{
 const s=setup();try{
  delete s.env.OTP_DELIVERY_TOKEN;
  assert.equal((await s.call("/api/auth/otp/request",{channel:"email",destination:"new@example.test"})).status,503);
  assert.equal(s.sent.length,0);
  s.env.OTP_DELIVERY_TOKEN="local-test-only-token";
  assert.equal((await s.call("/api/auth/otp/request",{channel:"sms",destination:"123"})).status,400);
  assert.equal((await s.call("/api/auth/me")).status,401);
 }finally{s.close();}
});
cases("valid SMS code creates a customer; switching role or suspending revokes access",async()=>{
 const s=setup();try{
  const id=await s.start("sms","+919876543211");const code=s.sent[0].code;
  const results=await Promise.all([s.call("/api/auth/otp/verify",{challengeId:id,code}),s.call("/api/auth/otp/verify",{challengeId:id,code})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);
  const good=results.find(r=>r.status===200);const {token,user}=await good.json();
  assert.equal((await s.call("/api/auth/me",undefined,token)).status,200);
  s.db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(user.id);
  assert.equal((await s.call("/api/auth/me",undefined,token)).status,401);
  s.db.prepare("UPDATE auth_challenges SET created_at=0,expires_at=0").run();
  s.db.prepare("UPDATE auth_sessions SET expires_at=0").run();
  await worker.scheduled(null,s.env);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM auth_challenges").get().n,0);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM auth_sessions").get().n,0);
 }finally{s.close();}
});
cases("Brevo uses email only, authenticates requests, and enforces a daily cap",async()=>{
 const s=setup();try{
  Object.assign(s.env,{OTP_PROVIDER:"brevo",BREVO_API_KEY:"test-only-not-an-api-key",BREVO_FROM_EMAIL:"sender@example.test"});
  globalThis.fetch=async(url,options)=>{
   assert.equal(url,"https://api.brevo.com/v3/smtp/email");
   assert.equal(options.redirect,"manual");
   assert.equal(options.headers["api-key"],s.env.BREVO_API_KEY);
   const payload=JSON.parse(options.body);
   assert.equal(payload.sender.email,"sender@example.test");
   assert.equal(payload.to[0].email,"customer@example.test");
   assert.match(payload.textContent,/\d{6}/);
   s.sent.push(payload);
   return new Response(null,{status:201});
  };
  assert.equal((await s.call("/api/auth/otp/request",{channel:"sms",destination:"+919876543210"})).status,503);
  const id=await s.start("email","customer@example.test");
  const code=s.sent[0].textContent.match(/\d{6}/)[0];
  assert.equal((await s.call("/api/auth/otp/verify",{challengeId:id,code})).status,200);
  const now=Math.floor(Date.now()/1000);
  for(let i=0;i<249;i++)s.db.prepare("INSERT INTO auth_email_quota VALUES(?,?)").run("quota"+i,now);
  assert.equal((await s.call("/api/auth/otp/request",{channel:"email",destination:"other@example.test"})).status,429);
  assert.equal(s.sent.length,1);
  s.db.prepare("UPDATE auth_email_quota SET created_at=0").run();
  await worker.scheduled(null,s.env);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM auth_email_quota").get().n,0);
 }finally{s.close();}
});
cases("staff invitation, email verification, authenticator enrollment, role and replay checks",async()=>{
 const s=setup();try{
 s.env.STAFF_AUTH_ENABLED="true";
 const invite="a".repeat(64),digest=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(invite))).toString("hex");
 s.db.prepare("INSERT INTO users(id,email,password_hash,status) VALUES('a','admin@example.test','staff-otp-only','active')").run();
 s.db.prepare("INSERT INTO user_roles(user_id,role_id) SELECT 'a',id FROM roles WHERE code='admin'").run();
 s.db.prepare("INSERT INTO staff_credentials(user_id,invite_hash,invite_expires_at) VALUES('a',?,?)").run(digest,Math.floor(Date.now()/1000)+600);
 const request=async()=>{const r=await s.call("/api/auth/staff/request",{channel:"email",destination:"admin@example.test"});assert.equal(r.status,202);return {...await r.json(),code:s.sent.at(-1).code};};
 let c=await request();assert.equal((await s.call("/api/auth/otp/verify",{challengeId:c.challengeId,code:c.code})).status,401);
 assert.equal((await s.call("/api/auth/staff/enroll",{challengeId:c.challengeId,code:c.code,invite:"b".repeat(64)})).status,401);
 const enrollment=await s.call("/api/auth/staff/enroll",{challengeId:c.challengeId,code:c.code,invite});assert.equal(enrollment.status,200);
 const secret=(await enrollment.json()).authenticatorSecret;assert.match(secret,/^[A-Z2-7]{32}$/);
 const abc="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let bits=0,acc=0;const arr=[];for(const char of secret){acc=(acc<<5)|abc.indexOf(char);bits+=5;if(bits>=8){arr.push((acc>>>(bits-=8))&255);}}
 c=await request();const authenticatorCode=await totp(new Uint8Array(arr),Math.floor(Date.now()/30000));
 const login=await s.call("/api/auth/staff/verify",{challengeId:c.challengeId,code:c.code,authenticatorCode});assert.equal(login.status,200);const session=await login.json();assert.equal(session.user.role,"admin");
 assert.equal((await s.call("/api/auth/me",undefined,session.token)).status,401);
 c=await request();assert.equal((await s.call("/api/auth/staff/verify",{challengeId:c.challengeId,code:c.code,authenticatorCode})).status,401);
 s.env.COMMERCE_ENABLED="true";assert.equal((await s.call("/api/commerce/inventory",undefined,session.token)).status,200);
 assert.equal((await s.call("/api/auth/staff/logout",{},session.token)).status,200);
 assert.equal((await s.call("/api/commerce/inventory",undefined,session.token)).status,401);
 }finally{s.close();}
});

cases("provider configuration problems do not prevent session revocation",async()=>{
 const s=setup();try{
  const id=await s.start("email","logout@example.test");
  const result=await s.call("/api/auth/otp/verify",{challengeId:id,code:s.sent[0].code});
  assert.equal(result.status,200);
  const {token}=await result.json();
  delete s.env.OTP_DELIVERY_TOKEN;
  assert.equal((await s.call("/api/auth/me",undefined,token)).status,200);
  assert.equal((await s.call("/api/auth/logout",{},token)).status,200);
  assert.equal((await s.call("/api/auth/me",undefined,token)).status,401);
  assert.equal((await s.call("/api/auth/otp/request",{channel:"email",destination:"another@example.test"})).status,503);
 }finally{s.close();}
});

cases("OTP endpoints reject incorrect JSON media types",async()=>{
 const s=setup();try{
  const req=new Request("https://kpm.local/api/auth/otp/request",{method:"POST",headers:{"content-type":"application/json-malformed"},body:JSON.stringify({channel:"email",destination:"wrong@example.test"})});
  assert.equal((await worker.fetch(req,s.env)).status,400);
  assert.equal(s.sent.length,0);
 }finally{s.close();}
});

cases("Brevo failures record only safe categories and expire diagnostics",async()=>{
 const s=setup();try{
  Object.assign(s.env,{OTP_PROVIDER:"brevo",BREVO_API_KEY:"test-only-not-an-api-key",BREVO_FROM_EMAIL:"sender@example.test"});
  globalThis.fetch=async()=>Response.json({code:"unauthorized",message:"Access denied for resource transactional email; sensitive recipient customer@example.test"}, {status:403});
  const r=await s.call("/api/auth/otp/request",{channel:"email",destination:"customer@example.test"});
  assert.equal(r.status,503);
  assert.deepEqual(await r.json(),{error:"DELIVERY_UNAVAILABLE",message:"Could not send a code. Try again later."});
  const log=s.db.prepare("SELECT action,entity_type,entity_id,actor_user_id,metadata_json FROM audit_logs").get();
  assert.equal(log.action,"otp_delivery_failure");
  assert.equal(log.entity_type,"auth_delivery");
  assert.equal(log.entity_id,null);
  assert.equal(log.actor_user_id,null);
  assert.deepEqual(JSON.parse(log.metadata_json),{provider:"brevo",httpStatus:403,category:"permission_denied"});
  assert.equal(s.db.prepare("SELECT status FROM auth_challenges").get().status,"failed");
  globalThis.fetch=async()=>{throw new TypeError("fetch failed, private details")};
  const r2=await s.call("/api/auth/otp/request",{channel:"email",destination:"other@example.test"});
  assert.equal(r2.status,503);
  const logs=s.db.prepare("SELECT metadata_json FROM audit_logs").all().map(x=>JSON.parse(x.metadata_json));
  assert.ok(logs.some(x=>x.httpStatus===0&&x.category==="connection_error"));
  s.db.prepare("UPDATE audit_logs SET created_at='2000-01-01 00:00:00'").run();
  await worker.scheduled(null,s.env);
  assert.equal(s.db.prepare("SELECT count(*) AS n FROM audit_logs WHERE action='otp_delivery_failure'").get().n,0);
 }finally{s.close();}
});

cases("Brevo permits only one exact same-origin method-preserving canonical redirect",async()=>{
 const s=setup();try{
  Object.assign(s.env,{OTP_PROVIDER:"brevo",BREVO_API_KEY:"test-only-not-an-api-key",BREVO_FROM_EMAIL:"sender@example.test"});
  const calls=[];
  globalThis.fetch=async(url,options)=>{
   calls.push({url,options});
   if(calls.length===1)return new Response(null,{status:307,headers:{location:"/v3/smtp/email/"}});
   return new Response(null,{status:201});
  };
  await s.start("email","recipient@example.test");
  assert.equal(calls.length,2);
  assert.equal(calls[1].url,"https://api.brevo.com/v3/smtp/email/");
  assert.equal(calls[1].options.body,calls[0].options.body);
  assert.equal(calls[1].options.redirect,"manual");
  assert.equal(calls[1].options.headers["api-key"],s.env.BREVO_API_KEY);
 }finally{s.close();}
});
cases("Brevo redirects cannot forward secrets to a new host or unintended path",async()=>{
 const s=setup();try{
  Object.assign(s.env,{OTP_PROVIDER:"brevo",BREVO_API_KEY:"test-only-not-an-api-key",BREVO_FROM_EMAIL:"sender@example.test"});
  const checks=[
   [307,"https://api.brevo.com.evil.invalid/v3/smtp/email/","redirect_external_blocked"],
   [308,"http://api.brevo.com/v3/smtp/email/","redirect_external_blocked"],
   [307,"https://api.brevo.com/other/path","redirect_unexpected_path"],
   [302,"/v3/smtp/email/","redirect_method_change"],
   [307,"/v3/smtp/email/?extra=1","redirect_unexpected_path"],
   [307,null,"redirect_missing_location"]
  ];
  for(let i=0;i<checks.length;i++){
   const [status,location,category]=checks[i];let callCount=0;
   globalThis.fetch=async()=>{callCount++;return new Response(null,{status,headers:location?{location}:{}});};
   const r=await s.call("/api/auth/otp/request",{channel:"email",destination:"recipient"+i+"@example.test"});
   assert.equal(r.status,503);
   assert.equal(callCount,1);
   const logs=s.db.prepare("SELECT metadata_json FROM audit_logs WHERE action='otp_delivery_failure'").all().map(x=>JSON.parse(x.metadata_json));
   assert.ok(logs.some(x=>x.httpStatus===status&&x.category===category));
  }
  let count=0;
  globalThis.fetch=async()=>{count++;return new Response(null,{status:307,headers:{location:"/v3/smtp/email/"}});};
  const r=await s.call("/api/auth/otp/request",{channel:"email",destination:"chain@example.test"});
  assert.equal(r.status,503);assert.equal(count,2);
  const logs=s.db.prepare("SELECT metadata_json FROM audit_logs WHERE action='otp_delivery_failure'").all().map(x=>JSON.parse(x.metadata_json));
  assert.ok(logs.some(x=>x.category==="redirect_chain_blocked"));
 }finally{s.close();}
});
