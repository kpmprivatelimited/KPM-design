import { handleAccount, purgeAccounts } from "./account-auth/account-auth.js";
import { recordLogin,isLoginBlocked } from "./account-auth/login-monitor.js";
const encoder = new TextEncoder();
const OTP_LIFETIME = 300, SESSION_LIFETIME = 12 * 3600, RATE_WINDOW = 900;
const OPTIONAL_LOCAL_PASSWORD_MARKER = "otp-only:no-local-password";
const nowSeconds = () => Math.floor(Date.now() / 1000);
const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,"0")).join("");
const unhex = value => Uint8Array.from(value.match(/../g) || [], x => parseInt(x,16));
const randomHex = size => hex(crypto.getRandomValues(new Uint8Array(size)));
const sha256 = async value => hex(await crypto.subtle.digest("SHA-256",encoder.encode(value)));
const hmacKey = secret => crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const hmac = async (key,value) => hex(await crypto.subtle.sign("HMAC",key,encoder.encode(value)));
const otpMessage = (id,code) => "kpm:otp:v1:"+id+":"+code;
const response = (data,status,headers) => Response.json(data,{status,headers:{"cache-control":"no-store",...headers}});
const unavailable = headers => response({error:"AUTH_UNAVAILABLE",message:"Secure OTP delivery has not been configured."},503,headers);
const badCode = headers => response({error:"INVALID_CODE",message:"The code is invalid or expired."},401,headers);
const unauthorized = headers => response({error:"UNAUTHORIZED",message:"A valid customer session is required."},401,headers);

function configuration(env) {
 if (env.AUTH_ENABLED !== "true" || !env.DB || typeof env.OTP_PEPPER !== "string" || env.OTP_PEPPER.length < 32) return null;
 if(env.OTP_PROVIDER==="brevo"){
  if(typeof env.BREVO_API_KEY!=="string" || env.BREVO_API_KEY.length<16 || !normalize("email",env.BREVO_FROM_EMAIL)) return null;
  return {provider:"brevo",secret:env.OTP_PEPPER,apiKey:env.BREVO_API_KEY,from:normalize("email",env.BREVO_FROM_EMAIL)};
 }
 if(typeof env.OTP_DELIVERY_TOKEN!=="string" || env.OTP_DELIVERY_TOKEN.length<16 || !env.OTP_DELIVERY_URL) return null;
 try {
  const url = new URL(env.OTP_DELIVERY_URL);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) return null;
  return {url:url.href,secret:env.OTP_PEPPER,deliveryToken:env.OTP_DELIVERY_TOKEN};
 } catch {return null;}
}
function normalize(channel,value) {
 if (typeof value !== "string") return null;
 value=value.trim();
 if(channel==="email"){
  const email=value.toLowerCase();
  return email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:null;
 }
 if(channel==="sms") return /^\+[1-9]\d{7,14}$/.test(value)?value:null;
 return null;
}
function otp() {
 const buf=new Uint32Array(1);
 // Rejection sampling avoids modulo bias in the six-digit OTP.
 const limit=Math.floor(2**32/1000000)*1000000;
 do {crypto.getRandomValues(buf);} while(buf[0]>=limit);
 return String(buf[0]%1000000).padStart(6,"0");
}
async function body(request) {
 if (!request.headers.get("content-type")?.split(";")[0].trim().toLowerCase().match(/^application\/json$/) || !request.body) return null;
 const reader=request.body.getReader(), decoder=new TextDecoder();
 let size=0,text="";
 try {
  for (;;) {
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>2048){await reader.cancel();return null;}
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
  const data=JSON.parse(text);
  return data && typeof data==="object" && !Array.isArray(data)?data:null;
 } catch {return null;} finally {reader.releaseLock();}
}
function bearer(request) {
 const h=request.headers.get("authorization") || "";
 const m=/^Bearer ([0-9a-f]{64})$/.exec(h);
 return m?m[1]:null;
}
// Keep provider response content out of logs and client responses. Only fixed
// diagnostic categories and HTTP status are retained for operator troubleshooting.
function deliveryCategory(status, message = "") {
 if (/ip address|unauthori[sz]ed ip|whitelist|allowlist/.test(message)) return "ip_restricted";
 if (/key not found|invalid api key|invalid key|key is invalid/.test(message)) return "invalid_key";
 if (/access denied for resource|permission|scope|forbidden/.test(message)) return "permission_denied";
 if (/suspend|not activated|not enabled|disabled|blocked/.test(message)) return "service_restricted";
 if (/sender|domain/.test(message)) return "sender_rejected";
 if (/credit|quota|limit/.test(message) || status === 429) return "quota_or_rate";
 if (status === 401 || status === 403) return "authorization_rejected";
 if (status >= 300 && status < 400) return "redirect_rejected";
 if (status === 400) return "invalid_request";
 if (status >= 500) return "provider_error";
 return "provider_rejected";
}
const BREVO_EMAIL_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const BREVO_EMAIL_CANONICAL = BREVO_EMAIL_ENDPOINT + "/";
const isRedirect = status => [301,302,303,307,308].includes(status);
function brevoRedirect(status, location) {
 if (!location) return {category:"redirect_missing_location"};
 let target;
 try { target = new URL(location, BREVO_EMAIL_ENDPOINT); } catch { return {category:"redirect_invalid_location"}; }
 // Never forward API credentials or an OTP to another origin, a URL containing
 // credentials, or a different provider endpoint. Only one method-preserving
 // canonical trailing-slash redirect on the exact Brevo origin is permitted.
 if (target.origin !== new URL(BREVO_EMAIL_ENDPOINT).origin || target.username || target.password) return {category:"redirect_external_blocked"};
 if (target.href !== BREVO_EMAIL_CANONICAL) return {category:"redirect_unexpected_path"};
 if (![307,308].includes(status)) return {category:"redirect_method_change"};
 return {category:"redirect_canonical",target:BREVO_EMAIL_CANONICAL};
}
async function deliver(cfg,channel,destination,code) {
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
 try {
  if(cfg.provider==="brevo"){
   const options={method:"POST",redirect:"manual",signal:ctrl.signal,
    headers:{"content-type":"application/json","accept":"application/json","api-key":cfg.apiKey},
    body:JSON.stringify({sender:{name:"KPM Private Limited",email:cfg.from},to:[{email:destination}],
     subject:"Your KPM verification code",textContent:"Your KPM sign-in code is "+code+". It expires in 5 minutes. Never share this code. If you did not request it, ignore this email."})};
   let reply=await fetch(BREVO_EMAIL_ENDPOINT,options);
   if(isRedirect(reply.status)){
    const redirect=brevoRedirect(reply.status,reply.headers.get("location"));
    if(!redirect.target) return {ok:false,status:reply.status,category:redirect.category};
    reply=await fetch(redirect.target,options);
    if(isRedirect(reply.status)) return {ok:false,status:reply.status,category:"redirect_chain_blocked"};
   }
   if(reply.status===201) return {ok:true,status:201,category:"accepted"};
   // Bound provider error parsing; never store the provider's raw body or headers.
   const error=await body(reply);
   return {ok:false,status:reply.status,category:deliveryCategory(reply.status,typeof error?.message==="string"?error.message.toLowerCase():"")};
  }
  const reply=await fetch(cfg.url,{method:"POST",redirect:"error",signal:ctrl.signal,
   headers:{"content-type":"application/json","authorization":"Bearer "+cfg.deliveryToken},
   body:JSON.stringify({channel,destination,code,expiresInSeconds:OTP_LIFETIME})});
  return {ok:reply.ok,status:reply.status,category:reply.ok?"accepted":deliveryCategory(reply.status)};
 } catch(error){
  const m=String(error?.message||"").toLowerCase();
  const category=error?.name==="AbortError"?"timeout":
   /header|invalid value|invalid character/.test(m)?"invalid_header":
   /dns|resolve/.test(m)?"dns_error":
   /tls|ssl|certificate/.test(m)?"tls_error":
   /redirect/.test(m)?"redirect_error":
   /forbidden|denied|blocked|not allowed/.test(m)?"network_policy_error":
   /connect|network|fetch/.test(m)?"connection_error":"delivery_exception";
  return {ok:false,status:0,category};
 } finally {clearTimeout(timer);}
}
async function recordDeliveryFailure(env,cfg,result) {
 // No recipient, code, challenge ID, key, IP or raw error is recorded.
 const metadata=JSON.stringify({provider:cfg.provider==="brevo"?"brevo":"custom",httpStatus:result.status,category:result.category});
 try {await env.DB.prepare("INSERT INTO audit_logs(id,action,entity_type,metadata_json) VALUES(?,'otp_delivery_failure','auth_delivery',?)")
  .bind(crypto.randomUUID(),metadata).run();}
 catch {console.warn("otp_delivery_failure",metadata);}
}
async function start(request,env,cfg,headers,staff=false) {
 const table=staff?"staff_challenges":"auth_challenges";
 const data=await body(request);
 const channel=data?.channel,destination=normalize(channel,data?.destination);
 if(!destination || (channel!=="email"&&channel!=="sms"))return response({error:"INVALID_CONTACT",message:"Enter a valid email address or international mobile number."},400,headers);
 if(cfg.provider==="brevo" && channel!=="email")return response({error:"CHANNEL_UNAVAILABLE",message:"Mobile OTP is not available. Use email instead."},503,headers);
 // No client-specified role is accepted. This route is customer-only.
 if (data.role!==undefined && data.role!=="customer")return response({error:"ROLE_NOT_ALLOWED"},403,headers);
 if(staff){if(channel!=="email")return response({error:"CHANNEL_UNAVAILABLE"},400,headers);if(!await staffUser(env,destination))return response({challengeId:crypto.randomUUID(),expiresInSeconds:OTP_LIFETIME},202,headers);}
 const time=nowSeconds(),id=crypto.randomUUID(),secret=await hmacKey(cfg.secret),code=otp();
 const identity=await hmac(secret,"identity:"+channel+":"+destination);
 // Workers supplies this request metadata; the shared unknown bucket is restrictive.
 const ip=await hmac(secret,"ip:"+(request.headers.get("CF-Connecting-IP")||"unknown"));
 const mac=await hmac(secret,otpMessage(id,code));
 const row=await env.DB.prepare(`INSERT INTO ${table}(id,channel,destination,identity_key,ip_key,otp_mac,created_at,expires_at,status)
 SELECT ?,?,?,?,?,?,?,?,'pending'
 WHERE (SELECT count(*) FROM ${table} WHERE identity_key=? AND created_at>?)<3
 AND (SELECT count(*) FROM ${table} WHERE ip_key=? AND created_at>?)<20
 RETURNING id`).bind(id,channel,destination,identity,ip,mac,time,time+OTP_LIFETIME,identity,time-RATE_WINDOW,ip,time-RATE_WINDOW).first();
 if(!row)return response({error:"TRY_LATER",message:"Too many requests. Try again later."},429,headers);
 if(cfg.provider==="brevo"){
  // Reserve a quota slot atomically before attempting delivery. Failed requests also count.
  const quota=await env.DB.prepare("INSERT INTO auth_email_quota(id,created_at) SELECT ?,? WHERE (SELECT count(*) FROM auth_email_quota WHERE created_at>?)<250 RETURNING id").bind(id,time,time-86400).first();
  if(!quota){
   await env.DB.prepare(`UPDATE ${table} SET status='failed' WHERE id=?`).bind(id).run();
   return response({error:"TRY_LATER",message:"Daily email limit reached. Try again later."},429,headers);
  }
 }
 const delivered=await deliver(cfg,channel,destination,code);
 const sent=await env.DB.prepare(`UPDATE ${table} SET status=? WHERE id=? AND status='pending' AND expires_at>? RETURNING id`)
  .bind(delivered.ok?"sent":"failed",id,nowSeconds()).first();
 if(!delivered.ok||!sent){
  await recordDeliveryFailure(env,cfg,delivered.ok?{status:delivered.status,category:"challenge_expired"}:delivered);
  return response({error:"DELIVERY_UNAVAILABLE",message:"Could not send a code. Try again later."},503,headers);
 }
 return response({challengeId:id,expiresInSeconds:OTP_LIFETIME},202,headers);
}
async function customerByContact(env,channel,destination) {
 // The column names are selected only from the two validated fixed options.
 const field=channel==="email"?"email":"phone";
 const candidate=crypto.randomUUID();
 const created=await env.DB.batch([
  env.DB.prepare(`INSERT INTO users(id,${field},password_hash,status) VALUES(?,?,?,'active') ON CONFLICT(${field}) DO NOTHING`).bind(candidate,destination,OPTIONAL_LOCAL_PASSWORD_MARKER),
  env.DB.prepare("INSERT INTO user_roles(user_id,role_id) SELECT u.id,r.id FROM users u,roles r WHERE u.id=? AND r.code='customer'").bind(candidate)
 ]);
 if(!created?.[0]?.success||!created?.[1]?.success)throw new Error("Unable to register.");
 return env.DB.prepare(`SELECT u.id,u.email,u.phone FROM users u WHERE u.${field}=? AND u.status='active'
   AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id=r.id WHERE ur.user_id=u.id AND r.code='customer')
   AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id=r.id WHERE ur.user_id=u.id AND r.code<>'customer')
   AND NOT EXISTS(SELECT 1 FROM account_credentials ac WHERE ac.user_id=u.id)`).bind(destination).first();
}
async function verify(request,env,cfg,headers) {
 const data=await body(request),id=data?.challengeId,code=data?.code;
 if(typeof id!=="string"||!/^[0-9a-f-]{36}$/.test(id)||typeof code!=="string"||!/^\d{6}$/.test(code))return badCode(headers);
 if (data.role!==undefined && data.role!=="customer")return response({error:"ROLE_NOT_ALLOWED"},403,headers);
 const row=await env.DB.prepare("UPDATE auth_challenges SET attempts=attempts+1 WHERE id=? AND status='sent' AND expires_at>? AND attempts<5 RETURNING channel,destination,otp_mac").bind(id,nowSeconds()).first();
 if(!row||typeof row.otp_mac!=="string"||!/^[0-9a-f]{64}$/.test(row.otp_mac))return badCode(headers);
 const key=await hmacKey(cfg.secret),valid=await crypto.subtle.verify("HMAC",key,unhex(row.otp_mac),encoder.encode(otpMessage(id,code)));
 if(!valid)return badCode(headers);
 // Atomically consume before issuing a session. Concurrent replays are rejected.
 const used=await env.DB.prepare("UPDATE auth_challenges SET status='consumed' WHERE id=? AND status='sent' AND expires_at>? RETURNING id").bind(id,nowSeconds()).first();
 if(!used)return badCode(headers);
 const user=await customerByContact(env,row.channel,row.destination);
 if(!user)return unauthorized(headers);
 const token=randomHex(32),hash=await sha256(token),time=nowSeconds();
 const result=await env.DB.prepare("INSERT INTO auth_sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)").bind(hash,user.id,time,time+SESSION_LIFETIME).run();
 if(!result.success)throw new Error("Unable to create session.");
 return response({token,expiresInSeconds:SESSION_LIFETIME,user:{id:user.id,role:"customer"}},200,headers);
}
async function me(request,env,headers) {
 const token=bearer(request);if(!token)return unauthorized(headers);
 const row=await env.DB.prepare(`SELECT u.id FROM auth_sessions s JOIN users u ON u.id=s.user_id
 WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.status='active'
 AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id=r.id WHERE ur.user_id=u.id AND r.code='customer')
 AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id=r.id WHERE ur.user_id=u.id AND r.code<>'customer')`).bind(await sha256(token),nowSeconds()).first();
 if(!row)return unauthorized(headers);
 return response({user:{id:row.id,role:"customer"}},200,headers);
}
async function logout(request,env,headers){
 const token=bearer(request);if(!token)return unauthorized(headers);
 await env.DB.prepare("UPDATE auth_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL").bind(nowSeconds(),await sha256(token)).run();
 return response({ok:true},200,headers);
}
export async function handleAuth(request,env,headers) {
 const path=new URL(request.url).pathname;
 if(path.startsWith("/api/auth/account/"))return handleAccount(request,env,headers,{configuration,body,bearer,deliver,recordDeliveryFailure,openSeed,totp});
 const handlers={"POST /api/auth/otp/request":start,"POST /api/auth/otp/verify":verify,"GET /api/auth/me":me,"POST /api/auth/logout":logout};
 const handler=handlers[request.method+" "+path];
 if(!handler && !path.startsWith("/api/auth/staff/"))return response({error:"NOT_FOUND"},404,headers);
 // Revocation and session verification need the database, not OTP delivery
 // credentials. A provider outage must not prevent signing out.
 if (!env.DB || env.AUTH_ENABLED !== "true") return unavailable(headers);
 try {
  if(handler===me||handler===logout)return await handler(request,env,headers);
  if(path==="/api/auth/staff/logout"&&request.method==="POST")return await staffAuth(request,env,null,headers,path);
  const cfg=configuration(env);
  if(!cfg)return unavailable(headers);
  if(path.startsWith("/api/auth/staff/")||handler===start||handler===verify){
   if(await isLoginBlocked(env.DB,request))return response({error:"LOGIN_RESTRICTED"},403,headers);
   const result=path.startsWith("/api/auth/staff/")?await staffAuth(request,env,cfg,headers,path):await handler(request,env,cfg,headers);
   await recordLogin(env.DB,request,result,path.startsWith("/api/auth/staff/")?"email + authenticator":"email or phone OTP",true);
   return result;
  }
  return await handler(request,env,headers);
 } catch {return response({error:"AUTH_UNAVAILABLE",message:"Authentication is temporarily unavailable."},503,headers);}
}

// Called by the scheduled Worker after migration 0003. Keep rate-limit rows
// for the entire window; do not retain OTP destinations indefinitely.
export async function purgeExpiredAuth(env) {
 if(!env.DB)return;
 await purgeAccounts(env);
 const time=nowSeconds();
 await env.DB.batch([
  env.DB.prepare("DELETE FROM auth_challenges WHERE created_at<=?").bind(time-RATE_WINDOW),
  env.DB.prepare("DELETE FROM auth_sessions WHERE expires_at<=? OR (revoked_at IS NOT NULL AND revoked_at<=?)").bind(time,time-86400),
  env.DB.prepare("DELETE FROM auth_email_quota WHERE created_at<=?").bind(time-86400),
  env.DB.prepare("DELETE FROM audit_logs WHERE action='otp_delivery_failure' AND created_at<=datetime(?,'unixepoch')").bind(time-7*86400)
 ]);
}

async function staffUser(env,email) {
 return env.DB.prepare(`SELECT u.id,r.code role,c.seed_cipher,c.invite_hash,c.invite_expires_at,c.last_step
 FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id JOIN staff_credentials c ON c.user_id=u.id
 WHERE u.email=? AND NOT EXISTS(SELECT 1 FROM account_credentials ac WHERE ac.user_id=u.id) AND u.status='active' AND r.code IN ('admin','partner')
 AND NOT EXISTS(SELECT 1 FROM user_roles ur2 JOIN roles r2 ON r2.id=ur2.role_id WHERE ur2.user_id=u.id AND r2.code<>r.code)
 AND (r.code='admin' OR EXISTS(SELECT 1 FROM partner_profiles pp WHERE pp.user_id=u.id AND pp.approval_status='approved'))`).bind(email).first();
}
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(bytes){let out="",bits=0,value=0;for(const b of bytes){value=(value<<8)|b;bits+=8;while(bits>=5){out+=alphabet[(value>>>(bits-=5))&31];}}if(bits)out+=alphabet[(value<<(5-bits))&31];return out;}
async function seedKey(secret){return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",encoder.encode("kpm-staff-seed-v1:"+secret)),"AES-GCM",false,["encrypt","decrypt"]);}
async function seal(seed,cfg,id){const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(id)},await seedKey(cfg.secret),seed);return hex(iv)+":"+hex(new Uint8Array(cipher));}
async function openSeed(value,cfg,id){const [iv,cipher]=value.split(":");return new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:unhex(iv),additionalData:encoder.encode(id)},await seedKey(cfg.secret),unhex(cipher)));}
export async function totp(seed,step){const num=new ArrayBuffer(8);new DataView(num).setBigUint64(0,BigInt(step));const key=await crypto.subtle.importKey("raw",seed,{name:"HMAC",hash:"SHA-1"},false,["sign"]);const bytes=new Uint8Array(await crypto.subtle.sign("HMAC",key,num));const o=bytes[bytes.length-1]&15;return String((new DataView(bytes.buffer).getUint32(o)&0x7fffffff)%1000000).padStart(6,"0");}
async function staffAuth(request,env,cfg,headers,path){
 if(env.STAFF_AUTH_ENABLED!=="true")return unavailable(headers);
 if(request.method==="POST"&&path==="/api/auth/staff/request")return start(request,env,cfg,headers,true);
 if(request.method==="POST"&&path==="/api/auth/staff/logout"){
  const token=bearer(request);if(!token)return unauthorized(headers);
  await env.DB.prepare("UPDATE commerce_staff_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL").bind(nowSeconds(),await sha256(token)).run();
  return response({ok:true},200,headers);
 }
 if(request.method!=="POST"||!["/api/auth/staff/enroll","/api/auth/staff/verify"].includes(path))return response({error:"NOT_FOUND"},404,headers);
 const b=await body(request),id=b?.challengeId,code=b?.code,enroll=path.endsWith("/enroll");
 if(typeof id!=="string"||!/^[0-9a-f-]{36}$/.test(id)||typeof code!=="string"||!/^\d{6}$/.test(code))return badCode(headers);
 const row=await env.DB.prepare("UPDATE staff_challenges SET attempts=attempts+1 WHERE id=? AND status='sent' AND expires_at>? AND attempts<5 RETURNING destination,otp_mac").bind(id,nowSeconds()).first();
 if(!row||!await crypto.subtle.verify("HMAC",await hmacKey(cfg.secret),unhex(row.otp_mac),encoder.encode(otpMessage(id,code))))return badCode(headers);
 const user=await staffUser(env,row.destination);
 if(!user)return badCode(headers);
 if(enroll){
  if(user.seed_cipher||typeof b.invite!=="string"||!(/^[0-9a-f]{64}$/).test(b.invite)||user.invite_expires_at<=nowSeconds()||await sha256(b.invite)!==user.invite_hash)return badCode(headers);
  const seed=crypto.getRandomValues(new Uint8Array(20)),cipher=await seal(seed,cfg,user.id);
  const consumed=await env.DB.prepare("UPDATE staff_challenges SET status='consumed' WHERE id=? AND status='sent' AND expires_at>? RETURNING id").bind(id,nowSeconds()).first();
  if(!consumed)return badCode(headers);
  const changed=await env.DB.prepare("UPDATE staff_credentials SET seed_cipher=?,invite_hash=NULL,invite_expires_at=NULL WHERE user_id=? AND seed_cipher IS NULL AND invite_hash=? AND invite_expires_at>? RETURNING user_id").bind(cipher,user.id,user.invite_hash,nowSeconds()).first();
  if(!changed)return badCode(headers);
  return response({authenticatorSecret:base32(seed),message:"Add to your authenticator, then request a new email code to sign in."},200,headers);
 }
 if(!user.seed_cipher||typeof b.authenticatorCode!=="string"||!/^\d{6}$/.test(b.authenticatorCode))return badCode(headers);
 const step=Math.floor(nowSeconds()/30),seed=await openSeed(user.seed_cipher,cfg,user.id);let matched=-1;
 for(const n of [step-1,step,step+1])if(await totp(seed,n)===b.authenticatorCode&&n>user.last_step)matched=n;
 if(matched<0)return badCode(headers);
 const consumed=await env.DB.prepare("UPDATE staff_challenges SET status='consumed' WHERE id=? AND status='sent' AND expires_at>? RETURNING id").bind(id,nowSeconds()).first();
 if(!consumed)return badCode(headers);
 const used=await env.DB.prepare("UPDATE staff_credentials SET last_step=? WHERE user_id=? AND last_step<? AND seed_cipher=? RETURNING user_id").bind(matched,user.id,matched,user.seed_cipher).first();
 if(!used)return badCode(headers);
 const token=randomHex(32),time=nowSeconds(),lifetime=3600;
 await env.DB.prepare("INSERT INTO commerce_staff_sessions(token_hash,user_id,role,mfa_verified_at,expires_at) VALUES(?,?,?,?,?)").bind(await sha256(token),user.id,user.role,time,time+lifetime).run();
 return response({token,user:{id:user.id,role:user.role},expiresInSeconds:lifetime},200,headers);
}
export async function purgeExpiredStaff(env){
 if(!env.DB||env.STAFF_AUTH_ENABLED!=="true")return;
 const time=nowSeconds();await env.DB.batch([env.DB.prepare("DELETE FROM staff_challenges WHERE created_at<=?").bind(time-900),env.DB.prepare("DELETE FROM commerce_staff_sessions WHERE expires_at<=? OR revoked_at IS NOT NULL").bind(time)]);
}

