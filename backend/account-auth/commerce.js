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
 (s.role IN ('partner','admin') AND s.mfa_verified_at=0
  AND EXISTS(SELECT 1 FROM account_verified_email v WHERE v.user_id=u.id AND v.email=u.email)
  AND (s.role='partner' OR EXISTS(SELECT 1 FROM account_email_tfa t WHERE t.user_id=u.id AND t.enabled=0))
  AND NOT EXISTS(SELECT 1 FROM staff_credentials sc WHERE sc.user_id=u.id AND sc.seed_cipher IS NOT NULL) AND s.expires_at<=?
 AND EXISTS(SELECT 1 FROM account_credentials ac WHERE ac.user_id=u.id)
 AND NOT EXISTS(SELECT 1 FROM account_email_tfa t WHERE t.user_id=u.id AND t.enabled=1)))
 AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code=s.role)
 AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code<>s.role)
 AND (s.role='admin' OR (s.role='partner' AND pp.id IS NOT NULL))`).bind(digest,time,time-12*3600,time,time+3600).first();
}
async function listInventory(db,a,url,headers){
 if(a.role==="customer")return error("FORBIDDEN",403,headers);
 const where=a.role==="partner"?"WHERE p.ownership_type='partner' AND p.partner_id=?":"";
 const fields=a.role==="partner"?[a.partner_id]:[];
 const rows=await db.prepare(`SELECT v.id AS variantId,p.id AS productId,p.name AS name,v.price_minor AS priceMinor,v.currency,
 COALESCE(i.quantity,0) AS quantity,p.status AS productStatus,v.is_active AS active
 FROM product_variants v JOIN products p ON p.id=v.product_id LEFT JOIN inventory i ON i.variant_id=v.id
 ${where} ORDER BY p.name,v.id LIMIT ?`).bind(...fields,limitOf(url)).all();
 return json({data:rows.results||[]},200,headers);
}
async function adjust(req,db,a,headers){
 if(a.role==="customer")return error("FORBIDDEN",403,headers);
 const b=await body(req);
 if(!idOK(b?.variantId)||!integer(b?.expectedQuantity,0,1000000)||!integer(b?.quantity,0,1000000))return error("INVALID_INVENTORY",400,headers);
 const filter=a.role==="partner"?"AND p.partner_id=? AND p.ownership_type='partner'":"";
 try{
 const row=await db.prepare(`INSERT INTO commerce_inventory_changes(id,actor_id,variant_id,old_quantity,new_quantity)
 SELECT ?,?,v.id,?,? FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=? ${filter} RETURNING variant_id`)
 .bind(crypto.randomUUID(),a.id,b.expectedQuantity,b.quantity,b.variantId,...(a.role==="partner"?[a.partner_id]:[])).first();
 if(!row)return error("NOT_FOUND",404,headers);
 return json({variantId:b.variantId,quantity:b.quantity},200,headers);
 }catch(e){if(String(e).includes("COMMERCE_INVENTORY_CONFLICT"))return error("INVENTORY_CONFLICT",409,headers);throw e;}
}
async function orders(db,a,url,headers){
 const where=a.role==="customer"?"AND o.customer_id=?":a.role==="partner"?"AND EXISTS(SELECT 1 FROM order_items x WHERE x.order_id=o.id AND x.partner_id=?)":"";
 const bindings=a.role==="customer"?[a.id]:a.role==="partner"?[a.partner_id]:[];
 // Partner sees only its own lines and subtotal; no customer identity, other seller data or address.
 const mine=a.role==="partner"?"AND i.partner_id=?":"";
 const rows=await db.prepare(`WITH selected AS (SELECT o.id,o.status,o.created_at,o.currency FROM orders o JOIN commerce_order_requests r ON r.order_id=o.id WHERE 1=1 ${where} ORDER BY o.created_at DESC,o.id DESC LIMIT ?)
 SELECT s.id,s.status,s.created_at AS createdAt,s.currency,i.variant_id AS variantId,p.name,i.quantity,i.unit_price_minor AS unitPriceMinor
 FROM selected s JOIN order_items i ON i.order_id=s.id ${mine}
 LEFT JOIN product_variants v ON v.id=i.variant_id LEFT JOIN products p ON p.id=v.product_id ORDER BY s.created_at DESC,s.id DESC,i.id`)
 .bind(...bindings,limitOf(url),...(a.role==="partner"?[a.partner_id]:[])).all();
 const result=new Map();
 for(const x of rows.results||[]){if(!result.has(x.id))result.set(x.id,{id:x.id,status:x.status,createdAt:x.createdAt,currency:x.currency,totalMinor:0,items:[]});
 const o=result.get(x.id);o.totalMinor+=x.quantity*x.unitPriceMinor;o.items.push({variantId:x.variantId,name:x.name,quantity:x.quantity,unitPriceMinor:x.unitPriceMinor});}
 return json({data:[...result.values()]},200,headers);
}
async function requestOrder(req,db,a,headers){
 if(a.role!=="customer")return error("FORBIDDEN",403,headers);
 const b=await body(req);
 if(!idOK(b?.requestKey)||b.requestKey.length<16||!Array.isArray(b?.items)||b.items.length<1||b.items.length>20)return error("INVALID_ORDER",400,headers);
 const items=b.items.map(x=>({variantId:x?.variantId,quantity:x?.quantity}));
 if(items.some(x=>!idOK(x.variantId)||!integer(x.quantity,1,100))||new Set(items.map(x=>x.variantId)).size!==items.length)return error("INVALID_ORDER",400,headers);
 items.sort((x,y)=>x.variantId.localeCompare(y.variantId));
 const fp=await hash(JSON.stringify(items));
 const previous=()=>db.prepare("SELECT r.order_id AS id,r.request_fingerprint AS fingerprint,o.status,o.total_minor AS totalMinor FROM commerce_order_requests r JOIN orders o ON o.id=r.order_id WHERE r.customer_id=? AND r.request_key=?").bind(a.id,b.requestKey).first();
 const replay=old=>old.fingerprint===fp?json({id:old.id,status:old.status,totalMinor:old.totalMinor},200,headers):error("IDEMPOTENCY_CONFLICT",409,headers);
 const old=await previous();if(old)return replay(old);
 const id=crypto.randomUUID();
 try{
 const batch=[db.prepare("INSERT INTO orders(id,customer_id,status,total_minor,currency,delivery_mode) VALUES(?,?,'requested',0,'INR','pending_review')").bind(id,a.id),
 db.prepare("INSERT INTO commerce_order_requests(order_id,customer_id,request_key,request_fingerprint) VALUES(?,?,?,?)").bind(id,a.id,b.requestKey,fp)];
 for(const x of items)batch.push(db.prepare(`INSERT INTO order_items(id,order_id,variant_id,partner_id,quantity,unit_price_minor)
 VALUES(?,?,?,(SELECT p.partner_id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=?),?,(SELECT price_minor FROM product_variants WHERE id=?))`).bind(crypto.randomUUID(),id,x.variantId,x.variantId,x.quantity,x.variantId));
 await db.batch(batch);
 }catch(e){const retry=await previous();if(retry)return replay(retry);if(String(e).includes("COMMERCE_ORDER_LIMIT"))return error("ORDER_LIMIT",429,headers);if(/COMMERCE_STOCK_OR_PRODUCT_UNAVAILABLE|NOT NULL constraint failed|FOREIGN KEY constraint failed/.test(String(e)))return error("STOCK_UNAVAILABLE",409,headers);throw e;}
 const created=await previous();
 return json({id:created.id,status:created.status,totalMinor:created.totalMinor},201,headers);
}
async function review(req,db,a,id,headers){
 const b=await body(req);
 if(!idOK(id)||!["accepted","rejected","cancelled"].includes(b?.status))return error("INVALID_STATUS",400,headers);
 if(a.role==="partner"||(a.role==="customer"&&b.status!=="cancelled"))return error("FORBIDDEN",403,headers);
 const allowed=b.status==="cancelled"&&a.role==="admin"?"('requested','accepted')":"('requested')";
 const own=a.role==="customer"?"AND customer_id=?":"";
 const result=await db.prepare(`INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status)
 SELECT ?,id,?,status,? FROM orders WHERE id=? AND status IN ${allowed} ${own}
 AND EXISTS(SELECT 1 FROM commerce_order_requests WHERE order_id=orders.id) RETURNING order_id AS id,to_status AS status`)
 .bind(crypto.randomUUID(),a.id,b.status,id,...(a.role==="customer"?[a.id]:[])).first();
 if(!result)return error("NOT_FOUND_OR_INVALID_TRANSITION",409,headers);
 return json(result,200,headers);
}
export async function handleCommerce(req,env,headers){
 // Release gate: staging code may be deployed without enabling real requests.
 if(env.COMMERCE_ENABLED!=="true"||env.AUTH_ENABLED!=="true"||!env.DB)return error("COMMERCE_UNAVAILABLE",503,headers);
 try{
 const a=await actor(req,env);if(!a)return error("UNAUTHORIZED",401,headers);
 const url=new URL(req.url),p=url.pathname,m=req.method,db=env.DB;
 if(p==="/api/commerce/inventory"&&m==="GET")return await listInventory(db,a,url,headers);
 if(p==="/api/commerce/inventory"&&m==="PATCH")return await adjust(req,db,a,headers);
 if(p==="/api/commerce/orders"&&m==="GET")return await orders(db,a,url,headers);
 if(p==="/api/commerce/orders"&&m==="POST")return await requestOrder(req,db,a,headers);
 const match=/^\/api\/commerce\/orders\/([A-Za-z0-9_-]{1,100})$/.exec(p);
 if(match&&m==="PATCH")return await review(req,db,a,match[1],headers);
 return error("NOT_FOUND",404,headers);
 }catch(e){if(String(e).includes("PAYMENT_REVIEW_REQUIRED"))return error("PAYMENT_REVIEW_REQUIRED",409,headers);return error("COMMERCE_UNAVAILABLE",503,headers);}
}

