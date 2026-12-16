const json=(data,status,headers)=>Response.json(data,{status,headers:{"cache-control":"no-store",...headers}});
const error=(code,status,headers)=>json({error:code},status,headers);
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const now=()=>Math.floor(Date.now()/1000);
const idOK=s=>typeof s==="string" && /^[A-Za-z0-9_-]{1,100}$/.test(s);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const limitOf=url=>{const n=Number(url.searchParams.get("limit")||30);return integer(n,1,100)?n:30};
async function body(req){
 if(!req.headers.get("content-type")?.split(";")[0].trim().toLowerCase().match(/^application\/json$/)||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();let bytes=0,text="";
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>8192){await reader.cancel();return null;}text+=decoder.decode(value,{stream:true});}
 const obj=JSON.parse(text+decoder.decode());return obj&&typeof obj==="object"&&!Array.isArray(obj)?obj:null;}catch{return null;}finally{reader.releaseLock();}
}
export async function actor(req,env){
 const token=/^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("authorization")||"")?.[1];
 if(!token)return null;
 const digest=await hash(token),time=now(),db=env.DB;
 // Staff sessions have a distinct MFA-verified issuer. Customer OTP never grants staff access.
 const user=await db.prepare(`SELECT u.id, 'customer' role, NULL partner_id FROM auth_sessions s JOIN users u ON u.id=s.user_id
 WHERE s.token_hash=? AND s.expires_at>? AND s.revoked_at IS NULL AND u.status='active'
 AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code='customer')
 AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code<>'customer')`).bind(digest,time).first();
 if(user)return user;
 if(env.STAFF_AUTH_ENABLED!=="true")return null;
 return db.prepare(`SELECT u.id,s.role,pp.id partner_id FROM commerce_staff_sessions s JOIN users u ON u.id=s.user_id
 LEFT JOIN partner_profiles pp ON pp.user_id=u.id AND pp.approval_status='approved'
 WHERE s.token_hash=? AND s.expires_at>? AND s.revoked_at IS NULL AND u.status='active'
 AND ((s.mfa_verified_at>? AND s.mfa_verified_at<=?) OR
 (s.role='partner' AND s.mfa_verified_at=0 AND s.expires_at<=?
 AND EXISTS(SELECT 1 FROM account_credentials ac WHERE ac.user_id=u.id)
 AND NOT EXISTS(SELECT 1 FROM account_email_tfa t WHERE t.user_id=u.id AND t.enabled=1)))
 AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code=s.role)
 AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code<>s.role)
 AND (s.role='admin' OR (s.role='partner' AND pp.id IS NOT NULL))`).bind(digest,time,time-12*3600,time,time+3600).first();
}
