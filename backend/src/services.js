import {actor} from "./commerce.js";
const json=(x,status,h)=>Response.json(x,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff",...h}});
const err=(error,status,h)=>json({error},status,h);
const t=()=>Math.floor(Date.now()/1000);
const id=()=>crypto.randomUUID();
const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const trimmed=(x,n)=>typeof x==="string"&&x.trim().length>0&&x.trim().length<=n?x.trim():null;
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const read=async(req,max=8192)=>{
 if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json"||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();let n=0,s="";
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();return null;}s+=decoder.decode(value,{stream:true});}const b=JSON.parse(s+decoder.decode());return b&&typeof b==="object"&&!Array.isArray(b)?b:null;}catch{return null;}finally{reader.releaseLock();}
};
const rows=async stmt=>(await stmt.all()).results||[];
const upi=env=>env.MANUAL_UPI_ENABLED==="true"&&typeof env.MERCHANT_UPI_ID==="string"&&/^[a-zA-Z0-9._-]{2,100}@[a-zA-Z0-9.-]{2,50}$/.test(env.MERCHANT_UPI_ID)?env.MERCHANT_UPI_ID:null;
const role=(a,...roles)=>roles.includes(a.role);
const ownThread=(db,a,thread)=>db.prepare("SELECT id,customer_id FROM support_threads WHERE id=? AND (?='admin' OR customer_id=?)").bind(thread,a.role,a.id).first();
const callParticipant=(a,c)=>a.role==="customer"?a.id===c.customer_id:a.role==="admin"&&(c.admin_id===a.id||(!c.admin_id&&c.caller_role==="customer"&&c.status==="ringing"));
const getCall=(db,cid)=>db.prepare("SELECT c.*,s.customer_id FROM support_calls c JOIN support_threads s ON s.id=c.thread_id WHERE c.id=?").bind(cid).first();
const cleanCall=c=>({id:c.id,threadId:c.thread_id,callerRole:c.caller_role,status:c.expires_at<=t()?"expired":c.status,expiresAt:c.expires_at});
async function limit(db,a,max=40){
 return db.prepare("INSERT INTO service_rate(id,user_id,created_at) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM service_rate WHERE user_id=? AND created_at>?)<? RETURNING id").bind(id(),a.id,t(),a.id,t()-60,max).first();
}
async function payment(req,env,a,url,h){
 const db=env.DB,merchant=upi(env),m=req.method,p=url.pathname;
 if(!merchant||env.COMMERCE_ENABLED!=="true")return err("PAYMENT_NOT_CONFIGURED",503,h);
 if(!role(a,"admin","customer"))return err("FORBIDDEN",403,h);
 if(p==="/api/services/payments"&&m==="GET"){
  if(a.role==="customer"){const data=await rows(db.prepare(`SELECT o.id orderId,o.total_minor amountMinor,o.status orderStatus,c.id claimId,c.status,c.reference,c.note
   FROM orders o JOIN commerce_order_requests r ON r.order_id=o.id LEFT JOIN payment_claims c ON c.order_id=o.id
   WHERE o.customer_id=? AND (o.status='accepted' OR c.id IS NOT NULL) ORDER BY o.created_at DESC LIMIT 50`).bind(a.id));
   return json({merchantUpi:merchant,merchantName:env.MERCHANT_UPI_NAME||"KPM Private Limited",data},200,h);}
  return json({data:await rows(db.prepare("SELECT c.id claimId,c.order_id orderId,c.reference,c.amount_minor amountMinor,c.status,c.note,o.status orderStatus FROM payment_claims c JOIN orders o ON o.id=c.order_id ORDER BY c.created_at DESC LIMIT 100"))},200,h);
 }
 if(p==="/api/services/payments"&&m==="POST"&&a.role==="customer"){
  const b=await read(req),ref=typeof b?.reference==="string"?b.reference.trim().toUpperCase():"";
  if(!validId(b?.orderId)||!(/^[A-Z0-9]{8,40}$/).test(ref))return err("INVALID_PAYMENT_REFERENCE",400,h);
  // Reference is evidence, not payment confirmation. Price and ownership are checked in SQL.
  const cid=id();
  const row=await db.prepare(`INSERT INTO payment_claims(id,order_id,customer_id,reference,amount_minor,status,created_at,updated_at)
   SELECT ?,o.id,o.customer_id,?,o.total_minor,'pending',?,? FROM orders o JOIN commerce_order_requests r ON r.order_id=o.id
   WHERE o.id=? AND o.customer_id=? AND o.status='accepted' AND o.currency='INR' AND o.total_minor>0
   ON CONFLICT(order_id) DO UPDATE SET reference=excluded.reference,status='pending',verified_by=NULL,note=NULL,updated_at=excluded.updated_at
   WHERE payment_claims.status='rejected' RETURNING id,status,amount_minor amountMinor`).bind(cid,ref,t(),t(),b.orderId,a.id).first();
  return row?json(row,201,h):err("PAYMENT_CONFLICT",409,h);
 }
 const match=/^\/api\/services\/payments\/([A-Za-z0-9_-]{1,100})$/.exec(p);
 if(match&&m==="PATCH"&&a.role==="admin"){
  const b=await read(req),note=trimmed(b?.note,300);
  if(!["verified","rejected"].includes(b?.decision)||!note|| (b.decision==="verified"&&b.bankStatementChecked!==true))return err("BANK_VERIFICATION_REQUIRED",400,h);
  const decision=await db.prepare("INSERT INTO payment_claim_decisions(id,claim_id,admin_id,decision,note,created_at) SELECT ?,id,?,?,?,? FROM payment_claims WHERE id=? AND status='pending' RETURNING id").bind(id(),a.id,b.decision,note,t(),match[1]).first();
  return decision?json({ok:true,status:b.decision},200,h):err("PAYMENT_CONFLICT",409,h);
 }
 return err("FORBIDDEN_OR_NOT_FOUND",403,h);
}
async function offers(req,env,a,url,h){
 const db=env.DB,m=req.method,p=url.pathname;
 if(m==="GET"&&p==="/api/services/offers"){
  if(a.role==="customer")return json({data:await rows(db.prepare("SELECT id,title,product_id productId,discount_percent discountPercent,starts_at startsAt,ends_at endsAt FROM active_offers ORDER BY ends_at,id LIMIT 100"))},200,h);
  const mine=a.role==="partner"?"WHERE o.partner_id=?":"";
  return json({data:await rows(db.prepare(`SELECT o.id,o.title,o.status,d.product_id productId,d.discount_percent discountPercent,o.starts_at startsAt,o.ends_at endsAt FROM offers o JOIN offer_details d ON d.offer_id=o.id ${mine} ORDER BY o.ends_at DESC LIMIT 100`).bind(...(a.role==="partner"?[a.partner_id]:[])))},200,h);
 }
 if(m==="POST"&&p==="/api/services/offers"&&role(a,"admin","partner")){
  const b=await read(req),title=trimmed(b?.title,100),start=Date.parse(b?.startsAt),end=Date.parse(b?.endsAt);
  if(!title||!validId(b.productId)||!integer(b.discountPercent,1,90)||!Number.isFinite(start)||!Number.isFinite(end)||end<=Math.max(start,Date.now())||end-start>90*86400000)return err("INVALID_OFFER",400,h);
  const o=await db.prepare("SELECT partner_id,ownership_type FROM products WHERE id=? AND status='published'").bind(b.productId).first();
  if(!o||a.role==="partner"&&(o.ownership_type!=="partner"||o.partner_id!==a.partner_id))return err("NOT_FOUND",404,h);
  const oid=id();
  await db.batch([db.prepare("INSERT INTO offers(id,partner_id,title,status,starts_at,ends_at) VALUES(?,?,?,'pending_review',?,?)").bind(oid,o.partner_id,title,new Date(start).toISOString(),new Date(end).toISOString()),db.prepare("INSERT INTO offer_details(offer_id,product_id,discount_percent,created_by) VALUES(?,?,?,?)").bind(oid,b.productId,b.discountPercent,a.id)]);
  return json({id:oid,status:"pending_review"},201,h);
 }
 return moderate(req,db,a,/^\/api\/services\/offers\/([A-Za-z0-9_-]{1,100})$/.exec(p),"offer",h);
}
async function moderate(req,db,a,match,kind,h){
 if(!match||a.role!=="admin"||req.method!=="PATCH")return err("FORBIDDEN_OR_NOT_FOUND",403,h);
 const b=await read(req);if(!["approved","rejected"].includes(b?.decision))return err("INVALID_DECISION",400,h);
 const table=kind==="offer"?"offers":"reviews",status=kind==="offer"?"status='pending_review'":"moderation_status='pending'";
 const result=await db.prepare(`INSERT INTO service_moderation(id,actor_id,kind,target_id,decision,created_at) SELECT ?,?,?,id,?,? FROM ${table} WHERE id=? AND ${status} RETURNING id`).bind(id(),a.id,kind,b.decision,t(),match[1]).first();
 return result?json({status:b.decision},200,h):err("MODERATION_CONFLICT",409,h);
}
async function reviews(req,db,a,url,h){
 const p=url.pathname,m=req.method;
 if(p==="/api/services/reviews"&&m==="GET"){
  if(a.role==="customer")return json({data:await rows(db.prepare(`SELECT i.id orderItemId,p.name productName,r.id reviewId,r.rating,r.body,r.moderation_status status
  FROM order_items i JOIN orders o ON o.id=i.order_id JOIN product_variants v ON v.id=i.variant_id JOIN products p ON p.id=v.product_id
  LEFT JOIN reviews r ON r.order_item_id=i.id AND r.customer_id=o.customer_id
  WHERE o.customer_id=? AND (o.status='delivered' OR EXISTS(SELECT 1 FROM shipments s WHERE s.order_id=o.id AND s.status='delivered')) ORDER BY o.created_at DESC LIMIT 100`).bind(a.id))},200,h);
  if(a.role==="admin")return json({data:await rows(db.prepare("SELECT r.id reviewId,r.rating,r.body,r.moderation_status status,p.name productName FROM reviews r JOIN order_items i ON i.id=r.order_item_id JOIN product_variants v ON v.id=i.variant_id JOIN products p ON p.id=v.product_id ORDER BY r.rowid DESC LIMIT 100"))},200,h);
  return err("FORBIDDEN",403,h);
 }
 if(p==="/api/services/reviews"&&m==="POST"&&a.role==="customer"){
  const b=await read(req),body=trimmed(b?.body,1000);if(!validId(b?.orderItemId)||!integer(b.rating,1,5)||!body)return err("INVALID_REVIEW",400,h);
  const row=await db.prepare(`INSERT INTO reviews(id,order_item_id,customer_id,rating,body,moderation_status) SELECT ?,i.id,?,?,?,'pending' FROM order_items i JOIN orders o ON o.id=i.order_id
   WHERE i.id=? AND o.customer_id=? AND (o.status='delivered' OR EXISTS(SELECT 1 FROM shipments s WHERE s.order_id=o.id AND s.status='delivered'))
   AND NOT EXISTS(SELECT 1 FROM reviews WHERE order_item_id=i.id AND customer_id=?) RETURNING id`).bind(id(),a.id,b.rating,body,b.orderItemId,a.id,a.id).first();
  return row?json({id:row.id,status:"pending"},201,h):err("REVIEW_NOT_ELIGIBLE",409,h);
 }
 return moderate(req,db,a,/^\/api\/services\/reviews\/([A-Za-z0-9_-]{1,100})$/.exec(p),"review",h);
}
function attachment(b){
 if(!b)return null;
 const name=trimmed(b.name,100),type=b.type,data=b.data;
 if(!name||!["image/png","image/jpeg","image/webp","application/pdf"].includes(type)||typeof data!=="string"||data.length>349528||!(/^[A-Za-z0-9+/]+={0,2}$/).test(data))return false;
 try{const raw=atob(data);if(raw.length>262144||raw.length<8)return false;
  if(type==="image/png"&&!raw.startsWith("\x89PNG\r\n\x1a\n"))return false;
  if(type==="image/jpeg"&&!raw.startsWith("\xff\xd8\xff"))return false;
  if(type==="image/webp"&&!(raw.startsWith("RIFF")&&raw.slice(8,12)==="WEBP"))return false;
  if(type==="application/pdf"&&!raw.startsWith("%PDF-"))return false;
  return {name:name.replace(/[^\w. -]/g,"_"),type,data};
 }catch{return false;}
}
async function support(req,db,a,url,h){
 if(!role(a,"customer","admin"))return err("FORBIDDEN",403,h);
 const p=url.pathname,m=req.method;
 if(p==="/api/services/support/threads"){
  if(m==="POST"&&a.role==="customer"){await db.prepare("INSERT OR IGNORE INTO support_threads(id,customer_id,created_at) VALUES(?,?,?)").bind(id(),a.id,t()).run();}
  else if(m!=="GET")return err("FORBIDDEN",403,h);
  const where=a.role==="customer"?"WHERE customer_id=?":"";
  return json({data:await rows(db.prepare(`SELECT id,customer_id customerId,created_at createdAt FROM support_threads ${where} ORDER BY created_at DESC LIMIT 100`).bind(...(a.role==="customer"?[a.id]:[])))},200,h);
 }
 const mt=/^\/api\/services\/support\/threads\/([A-Za-z0-9_-]{1,100})\/(messages|calls)$/.exec(p);
 if(mt){
  const thread=await ownThread(db,a,mt[1]);if(!thread)return err("NOT_FOUND",404,h);
  if(mt[2]==="calls"){
   if(m==="GET"){const c=await db.prepare("SELECT c.*,s.customer_id FROM support_calls c JOIN support_threads s ON s.id=c.thread_id WHERE c.thread_id=? AND c.status IN('ringing','accepted') AND c.expires_at>? ORDER BY c.created_at DESC LIMIT 1").bind(thread.id,t()).first();return json({call:c&&callParticipant(a,c)?cleanCall(c):null},200,h);}
   if(m==="POST"){await db.prepare("UPDATE support_calls SET status='expired' WHERE thread_id=? AND expires_at<=? AND status IN('ringing','accepted')").bind(thread.id,t()).run();const cid=id();
    const c=await db.prepare("INSERT INTO support_calls(id,thread_id,caller_id,caller_role,admin_id,status,created_at,expires_at) VALUES(?,?,?,?,?,'ringing',?,?) RETURNING id").bind(cid,thread.id,a.id,a.role,a.role==="admin"?a.id:null,t(),t()+120).first();
    return json({id:c.id,status:"ringing"},201,h);}
  }else{
   if(m==="GET"){const after=Number(url.searchParams.get("after")||0);if(!integer(after,0,Number.MAX_SAFE_INTEGER))return err("INVALID_CURSOR",400,h);
    return json({data:await rows(db.prepare("SELECT seq,id,sender_role senderRole,text,attachment_name attachmentName,attachment_type attachmentType,created_at createdAt FROM support_messages WHERE thread_id=? AND seq>? ORDER BY seq LIMIT 100").bind(thread.id,after))},200,h);}
   if(m==="POST"){const b=await read(req,365000),text=trimmed(b?.text,2000)||"",file=attachment(b?.attachment);if(!b||file===false||(!text&&!file))return err("INVALID_MESSAGE",400,h);
    const result=await db.prepare(`INSERT INTO support_messages(id,thread_id,sender_id,sender_role,text,attachment_name,attachment_type,attachment_base64,created_at)
     SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM support_messages WHERE thread_id=?)<1000
     AND (? IS NULL OR ((SELECT COUNT(*) FROM support_messages WHERE sender_id=? AND attachment_base64 IS NOT NULL AND created_at>?)<10 AND (SELECT COUNT(*) FROM support_messages WHERE attachment_base64 IS NOT NULL)<2000)) RETURNING id`).bind(id(),thread.id,a.id,a.role,text,file?.name||null,file?.type||null,file?.data||null,t(),thread.id,file?.data?1:null,a.id,t()-86400).first();
    return result?json(result,201,h):err("SUPPORT_QUOTA",429,h);}
  }
 }
 const upload=/^\/api\/services\/support\/attachments\/([A-Za-z0-9_-]{1,100})$/.exec(p);
 if(upload&&m==="GET"){
  const item=await db.prepare("SELECT m.attachment_name name,m.attachment_type type,m.attachment_base64 data FROM support_messages m JOIN support_threads s ON s.id=m.thread_id WHERE m.id=? AND (?='admin' OR s.customer_id=?) AND m.attachment_base64 IS NOT NULL").bind(upload[1],a.role,a.id).first();
  return item?json(item,200,h):err("NOT_FOUND",404,h);
 }
 const cm=/^\/api\/services\/support\/calls\/([A-Za-z0-9_-]{1,100})(\/signals)?$/.exec(p);
 if(cm){
  const c=await getCall(db,cm[1]);if(!c||!callParticipant(a,c))return err("NOT_FOUND",404,h);
  if(c.expires_at<=t()||!["ringing","accepted"].includes(c.status))return err("CALL_ENDED",409,h);
  if(!cm[2]&&m==="PATCH"){
   const b=await read(req),next=b?.status;
   if(!["accepted","declined","ended"].includes(next))return err("INVALID_CALL_STATUS",400,h);
   const receiving=a.role!==c.caller_role;
   if(next==="accepted"&&(!receiving||c.status!=="ringing")||next==="declined"&&(!receiving||c.status!=="ringing"))return err("INVALID_CALL_TRANSITION",409,h);
   const admin=a.role==="admin"?a.id:c.admin_id;
   const changed=await db.prepare("UPDATE support_calls SET status=?,admin_id=?,expires_at=? WHERE id=? AND status=? AND expires_at>? AND (admin_id IS NULL OR admin_id IS ?) RETURNING id").bind(next,admin,next==="accepted"?t()+600:t(),c.id,c.status,t(),admin).first();
   if(changed&&next!=="accepted")await db.prepare("DELETE FROM support_signals WHERE call_id=?").bind(c.id).run();
   return changed?json({status:next},200,h):err("CALL_CONFLICT",409,h);
  }
  if(cm[2]&&m==="GET"){
   if(c.status!=="accepted")return json({data:[]},200,h);
   const after=Number(url.searchParams.get("after")||0);if(!integer(after,0,Number.MAX_SAFE_INTEGER))return err("INVALID_CURSOR",400,h);
   return json({data:await rows(db.prepare("SELECT seq,kind,payload FROM support_signals WHERE call_id=? AND sender_id<>? AND seq>? ORDER BY seq LIMIT 100").bind(c.id,a.id,after))},200,h);
  }
  if(cm[2]&&m==="POST"){
   if(c.status!=="accepted")return err("CALL_NOT_ACCEPTED",409,h);
   const b=await read(req,40000),payload=JSON.stringify(b?.payload||null);
   if(!["offer","answer","ice"].includes(b?.kind)||payload.length>30000||!b.payload||typeof b.payload!=="object"||(b.kind==="offer"&&a.id!==c.caller_id)||(b.kind==="answer"&&a.id===c.caller_id))return err("INVALID_SIGNAL",400,h);
   if(b.kind==="ice"&&(typeof b.payload.candidate!=="string"||b.payload.candidate.length>4096)||b.kind!=="ice"&&(b.payload.type!==b.kind||typeof b.payload.sdp!=="string"))return err("INVALID_SIGNAL",400,h);
   const signal=await db.prepare("INSERT INTO support_signals(call_id,sender_id,kind,payload,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM support_signals WHERE call_id=?)<300 AND EXISTS(SELECT 1 FROM support_calls WHERE id=? AND status='accepted' AND expires_at>?) RETURNING seq").bind(c.id,a.id,b.kind,payload,t(),c.id,c.id,t()).first();
   return signal?json(signal,201,h):err("SIGNAL_LIMIT",429,h);
  }
 }
 return err("NOT_FOUND",404,h);
}
export async function handleServices(req,env,h){
 if(env.SERVICES_ENABLED!=="true"||env.AUTH_ENABLED!=="true"||!env.DB)return err("SERVICES_DISABLED",503,h);
 const url=new URL(req.url),p=url.pathname,db=env.DB;
 try{
  if(req.method==="GET"&&p==="/api/services/public/offers")return json({data:await rows(db.prepare("SELECT id,title,product_id productId,discount_percent discountPercent,ends_at endsAt FROM active_offers ORDER BY ends_at LIMIT 100"))},200,h);
  if(req.method==="GET"&&p==="/api/services/public/reviews"){
   const product=url.searchParams.get("productId");if(!validId(product))return err("INVALID_PRODUCT",400,h);
   return json({data:await rows(db.prepare("SELECT r.rating,r.body FROM reviews r JOIN order_items i ON i.id=r.order_item_id JOIN product_variants v ON v.id=i.variant_id WHERE v.product_id=? AND r.moderation_status='approved' ORDER BY r.rowid DESC LIMIT 100").bind(product))},200,h);
  }
  const a=await actor(req,env);if(!a)return err("UNAUTHORIZED",401,h);
  if(req.method!=="GET"&&!await limit(db,a,p.endsWith("/signals")?160:40))return err("RATE_LIMIT",429,h);
  if(p==="/api/services/status"&&req.method==="GET")return json({manualUpi:!!upi(env)&&env.COMMERCE_ENABLED==="true",support:true,offers:true,reviews:true},200,h);
  if(p.startsWith("/api/services/payments"))return await payment(req,env,a,url,h);
  const delivered=/^\/api\/services\/orders\/([A-Za-z0-9_-]{1,100})\/delivered$/.exec(p);
  if(delivered&&req.method==="POST"){
   if(a.role!=="admin")return err("FORBIDDEN",403,h);
   const b=await read(req);if(b?.deliveryConfirmed!==true)return err("DELIVERY_CONFIRMATION_REQUIRED",400,h);
   const result=await db.prepare("INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status) SELECT ?,o.id,?,'accepted','delivered' FROM orders o JOIN payment_claims c ON c.order_id=o.id WHERE o.id=? AND o.status='accepted' AND c.status='verified' RETURNING id").bind(id(),a.id,delivered[1]).first();
   return result?json({status:"delivered"},200,h):err("DELIVERY_CONFLICT",409,h);
  }
  if(p.startsWith("/api/services/offers"))return await offers(req,env,a,url,h);
  if(p.startsWith("/api/services/reviews"))return await reviews(req,db,a,url,h);
  if(p.startsWith("/api/services/support/"))return await support(req,db,a,url,h);
  return err("NOT_FOUND",404,h);
 }catch(e){if(/UNIQUE constraint failed|PAYMENT_CONFLICT/.test(String(e)))return err("CONFLICT",409,h);return err("SERVICE_UNAVAILABLE",503,h);}
}
export async function purgeServices(env){
 const db=env.DB,now=t();await db.batch([
 db.prepare("DELETE FROM service_rate WHERE created_at<?").bind(now-120),
 db.prepare("DELETE FROM support_signals WHERE call_id IN(SELECT id FROM support_calls WHERE expires_at<=? OR status IN('ended','declined','expired'))").bind(now),
 db.prepare("UPDATE support_calls SET status='expired' WHERE expires_at<=? AND status IN('ringing','accepted')").bind(now),
 db.prepare("DELETE FROM support_calls WHERE expires_at<? AND status IN('ended','declined','expired')").bind(now-86400)
 ]);
}
