import {adminPlanned} from "./planned-catalogue.js";
import {gateway,checkPayment,submitUPI,expireUPI} from './gateway.js';
import {monitorAccess} from "./login-monitor.js";
const json=(data,status,headers)=>Response.json(data,{status,headers:{"cache-control":"no-store",...headers}});
const error=(code,status,headers)=>json({error:code},status,headers);
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const now=()=>Math.floor(Date.now()/1000);
const idOK=s=>typeof s==="string" && /^[A-Za-z0-9_-]{1,100}$/.test(s);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const offsetOf=url=>{const n=Number(url.searchParams.get("offset"));return integer(n,0,10000000)?n:0};
const limitOf=url=>{const n=Number(url.searchParams.get("limit")||30);return integer(n,1,100)?n:30};
async function body(req,maxBytes=8192,raw=false){
 if(!req.headers.get("content-type")?.split(";")[0].trim().toLowerCase().match(/^application\/json$/)||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();let bytes=0,text="";
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>maxBytes){await reader.cancel();return null;}text+=decoder.decode(value,{stream:true});}
 text+=decoder.decode();if(raw)return text;
 const obj=JSON.parse(text);return obj&&typeof obj==="object"&&!Array.isArray(obj)?obj:null;}catch{return null;}finally{reader.releaseLock();}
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
const originalModules=['orders','products','customers','reviews','chat','offers','settings','partners'];
const previousGroups={dashboard:'orders',payments:'orders',delivery:'orders',reports:'orders',invoices:'orders',whatsapp:'settings',integrations:'settings',loyalty:'customers'};
const modules=[...originalModules,...Object.keys(previousGroups)];
export function adminRights(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!modules.includes(k)))return null;
 const entries=modules.map(k=>[k,Object.hasOwn(input,k)?input[k]:'none']);
 return entries.every(([,v])=>['none','view','full'].includes(v))?Object.fromEntries(entries):null;
}
export async function rightsFor(db,a){
 if(a.role!=='admin')return;
 const record=await db.prepare("SELECT rights FROM admin_module_access WHERE user_id=? AND NOT EXISTS(SELECT 1 FROM account_super_admin WHERE user_id=?)").bind(a.id,a.id).first();
 if(record)return storedAccess(record.rights);
}
export function storedAccess(raw){
 const rights=JSON.parse(raw);
 // Only complete, previously saved eight-module profiles inherit grouped rights.
 if(rights&&Object.keys(rights).length===originalModules.length&&originalModules.every(k=>Object.hasOwn(rights,k))){
  for(const [key,group] of Object.entries(previousGroups))rights[key]=rights[group];
 }
 return adminRights(rights)||adminRights({});
}
export const permits=(rights,key,method)=>!rights||rights[key]==='full'||method==='GET'&&rights[key]==='view';
function commerceModule(path){
 const [,section,key]=path.slice('/api/commerce'.length).split('/');
 if(section==='portal')return ({
  'invoice-profile':'invoices',whatsapp:'whatsapp',documents:'partners',document:'partners',
  discounts:'offers',rates:'delivery',commissions:'payments',earnings:'payments',rewards:'loyalty',
  logins:'customers',settlements:'payments',campaigns:'offers','campaign-products':'offers','campaign-image':'offers',listings:'products',reviews:'reviews','review-photo':'reviews',
  'upi-receipt':'payments',payment:'payments',returns:'delivery',dispatch:'delivery'
 })[key];
 return ({orders:'orders',monitor:'dashboard',catalogue:'products',inventory:'products'})[section];
}
async function listInventory(db,a,url,headers){
 if(a.role==="customer")return error("FORBIDDEN",403,headers);
 const where=a.role==="partner"?"WHERE p.ownership_type='partner' AND p.partner_id=?":"";
 const fields=a.role==="partner"?[a.partner_id]:[];
 const rows=await db.prepare(`SELECT v.id AS variantId,p.id AS productId,p.name AS name,v.price_minor AS priceMinor,v.currency,
 COALESCE(i.quantity,0) AS quantity,p.status AS productStatus,v.is_active AS active
 FROM product_variants v JOIN products p ON p.id=v.product_id LEFT JOIN inventory i ON i.variant_id=v.id
 ${where} ORDER BY p.name,v.id LIMIT ? OFFSET ?`).bind(...fields,limitOf(url),offsetOf(url)).all();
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
async function orders(db,a,url,headers,rights){
 const customer=a.role==="admin"&&url.searchParams.get("customer");
 const where=customer?"AND o.customer_id=?":a.role==="customer"?"AND o.customer_id=?":a.role==="partner"?"AND EXISTS(SELECT 1 FROM order_items x WHERE x.order_id=o.id AND x.partner_id=?)":"";
 const bindings=customer?[customer]:a.role==="customer"?[a.id]:a.role==="partner"?[a.partner_id]:[];
 // Partner sees only its own lines and subtotal; no customer identity, other seller data or address.
 const mine=a.role==="partner"?"AND i.partner_id=?":"";
 const rows=await db.prepare(`WITH selected AS (SELECT o.id,o.status,o.created_at,o.currency,o.customer_id,o.total_minor FROM orders o WHERE o.delivery_mode NOT GLOB 'awaiting_*' ${where} ORDER BY o.created_at DESC,o.id DESC LIMIT ? OFFSET ?)
 SELECT s.id,(SELECT order_number FROM commerce_order_display_numbers WHERE order_id=s.id) orderNumber,s.status,s.created_at AS createdAt,s.currency,i.id itemId,
 (SELECT json_group_array(json_object('from',from_status,'status',to_status,'at',created_at))
   FROM (SELECT from_status,to_status,created_at FROM commerce_order_reviews WHERE order_id=s.id ORDER BY rowid)) statusHistory,
 (SELECT provider||' · '||tracking_number FROM shipments WHERE order_id=s.id ORDER BY rowid DESC LIMIT 1) tracking,
 (SELECT moderation_status FROM reviews WHERE order_item_id=i.id LIMIT 1) reviewed,
 ${a.role==="partner"?"":`(SELECT reason FROM portal_returns WHERE order_id=s.id) returnReason,
 (SELECT decision_note FROM portal_returns WHERE order_id=s.id) returnNote,
 (SELECT fee FROM portal_order_fees WHERE order_id=s.id) fee,
 (SELECT printf('KPM/%02d-%02d/%06d',fiscal_year%100,(fiscal_year+1)%100,sequence) FROM order_invoice_numbers WHERE order_id=s.id) invoiceNumber,
 (SELECT assigned_date FROM order_invoice_numbers WHERE order_id=s.id) invoiceDate,
 s.total_minor orderTotal,(SELECT discount_minor FROM loyalty_redemptions WHERE order_id=s.id) rewardDiscount,
 (SELECT details FROM portal_delivery WHERE order_id=s.id) delivery,
 CASE WHEN EXISTS(SELECT 1 FROM payments WHERE order_id=s.id AND provider='cashfree_netbanking') OR opts.bank='{"gateway":"netbanking"}' THEN 'netbanking' ELSE COALESCE(opts.method,'upi') END paymentMethod,opts.packing,opts.courier,
 (CASE WHEN (SELECT delivery_mode FROM orders WHERE id=s.id)='payment_failed' THEN 'failed' WHEN opts.method='cod' THEN (SELECT status FROM payments WHERE order_id=s.id AND provider='cod')
 ELSE (SELECT status FROM payment_claims WHERE order_id=s.id) END) payment,
 (SELECT reference FROM payment_claims WHERE order_id=s.id) reference,`}
 ${a.role==="admin"?"s.customer_id customerId,":""}i.variant_id AS variantId,p.name,c.name category,v.sku,
 CASE WHEN p.status='published' AND p.ownership_type='kpm' AND p.partner_id IS NULL AND c.is_active=1 THEN p.id END productId,
 i.quantity,i.unit_price_minor AS unitPriceMinor
 FROM selected s ${a.role==="partner"?"":"LEFT JOIN portal_order_options opts ON opts.order_id=s.id"} JOIN order_items i ON i.order_id=s.id ${mine}
 LEFT JOIN product_variants v ON v.id=i.variant_id LEFT JOIN products p ON p.id=v.product_id LEFT JOIN categories c ON c.id=p.category_id ORDER BY s.created_at DESC,s.id DESC,i.id`)
 .bind(...bindings,limitOf(url),offsetOf(url),...(a.role==="partner"?[a.partner_id]:[])).all();
 const result=new Map();
 for(const x of rows.results||[]){
  if(!result.has(x.id)){
   // Return ordered milestones without exposing staff IDs or private notes.
   const statusHistory=JSON.parse(x.statusHistory);
   const timeline=statusHistory.map(e=>e.status+' · '+e.at).join(' / ')||null;
   result.set(x.id,{id:x.id,orderNumber:x.orderNumber??undefined,status:x.status,createdAt:x.createdAt,currency:x.currency,totalMinor:x.fee??0,fee:x.fee,
    items:[],invoiceNumber:x.invoiceNumber??undefined,invoiceDate:x.invoiceDate??undefined,rewardDiscount:x.rewardDiscount,orderTotal:x.orderTotal,statusHistory,timeline,paymentMethod:x.paymentMethod,packing:x.packing,courier:x.courier,tracking:x.tracking,delivery:x.delivery?JSON.parse(x.delivery):undefined,
    customerId:x.customerId,returnReason:x.returnReason,returnNote:x.returnNote,payment:x.payment,reference:x.reference});
  }
  const o=result.get(x.id);o.totalMinor+=x.quantity*x.unitPriceMinor;o.items.push({itemId:x.itemId,reviewed:x.reviewed,variantId:x.variantId,name:x.name,category:x.category??undefined,sku:x.sku??undefined,productId:x.productId??undefined,quantity:x.quantity,unitPriceMinor:x.unitPriceMinor});}
 if(a.role!=='partner')for(const order of result.values()){order.totalMinor=order.orderTotal;delete order.orderTotal;}
 if(rights)for(const order of result.values()){
  if(rights.payments==='none')delete order.reference;
  if(rights.invoices==='none'){delete order.invoiceNumber;delete order.invoiceDate;}
  if(rights.delivery==='none'){delete order.delivery;delete order.returnReason;delete order.returnNote}
  if(rights.customers==='none')delete order.customerId;
 }
 return json({data:[...result.values()]},200,headers);
}
const manualReady=env=>upiReady(env)&&env.MERCHANT_UPI_ID.trim().toLowerCase()==='mohaneng0011@oksbi';
const upiReady=env=>!!(env.MANUAL_UPI_ENABLED==='true'&&env.MERCHANT_UPI_ID&&env.MERCHANT_UPI_NAME);
// Optional merchant adapter. The external checkout can submit a reference for
// manual review. Only the existing payment_claim_decisions workflow verifies it.
function youpiConfig(env){
 if(env.YOUPI_ENABLED!=='true'||!upiReady(env)||!env.YOUPI_MERCHANT_ID||!env.YOUPI_MERCHANT_API_KEY||!env.YOUPI_WEBHOOK_SECRET)return null;
 try{
  const api=new URL(env.YOUPI_API_URL),checkout=new URL(env.YOUPI_CHECKOUT_URL||env.YOUPI_API_URL);
  if([api,checkout].some(u=>u.protocol!=='https:'||u.href!==u.origin+'/'))return null;
  return {api:api.origin,checkout:checkout.origin};
 }catch{return null}
}
async function startYoupi(req,env,a,h){
 const cfg=youpiConfig(env);
 if(!cfg||a.role!=='customer')return error('FORBIDDEN',403,h);
 const orderId=(await body(req))?.id;
 if(!idOK(orderId))return error('INVALID_ORDER',400,h);
 const order=await env.DB.prepare(`SELECT o.total_minor AS amount FROM orders o LEFT JOIN portal_order_options opts ON o.id=opts.order_id
  WHERE o.id=? AND o.status='accepted' AND o.customer_id=? AND o.currency='INR' AND o.total_minor>0
  AND COALESCE(opts.method,'upi')='upi' AND NOT EXISTS(SELECT 1 FROM payment_claims WHERE order_id=o.id)`).bind(orderId,a.id).first();
 if(!order)return error('ORDER_UNAVAILABLE',409,h);
 const amount=(order.amount/100).toFixed(2);
 try{
  const result=await fetch(cfg.api+'/api/v1/payments',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),
   headers:{'Content-Type':'application/json','X-Merchant-Id':env.YOUPI_MERCHANT_ID,
    'X-Merchant-Key':env.YOUPI_MERCHANT_API_KEY,'Idempotency-Key':'kpm-'+orderId},
   body:JSON.stringify({orderId,amount,currency:'INR',method:'MANUAL_UPI',returnUrl:env.ALLOWED_ORIGIN+'/KPM-design/customer/#orders'})
  });
  if(!result.ok)throw Error();
  const session=await result.json();
  if(session.orderId!==orderId||session.currency!=='INR'||session.amount!==amount||!idOK(session.paymentId)||
     !['ACTIVE','INITIATED','QUEUED'].includes(session.status)||session.checkoutUrl!==cfg.checkout+'/checkout/'+session.paymentId)throw Error();
  const saved=await env.DB.prepare(`INSERT INTO portal_youpi_sessions(order_id,payment_id,amount)
   SELECT id,?,total_minor FROM orders WHERE id=? AND customer_id=? AND status='accepted' AND total_minor=?
   AND NOT EXISTS(SELECT 1 FROM payment_claims WHERE order_id=orders.id)
   ON CONFLICT(order_id) DO UPDATE SET payment_id=excluded.payment_id
   WHERE payment_id=excluded.payment_id AND delivery_id IS NULL RETURNING order_id`).bind(session.paymentId,orderId,a.id,order.amount).first();
  if(!saved)throw Error();
  return json({data:{checkoutUrl:session.checkoutUrl}},200,h);
 }catch{return error('GATEWAY_UNAVAILABLE',502,h)}
}
async function youpiWebhook(req,env,h){
 const deny=()=>error('INVALID_NOTIFICATION',403,h);
 if(req.method!=='POST'||!youpiConfig(env))return deny();
 const stamp=req.headers.get('X-Gateway-Timestamp');
 const sig=/^sha256=([a-f0-9]{64})$/i.exec(req.headers.get('X-Gateway-Signature-V2')||'');
 if(!sig||!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>300000)return deny();
 const raw=await body(req,16384,true);
 if(!raw)return deny();
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(env.YOUPI_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(sig[1].match(/../g),n=>parseInt(n,16)),enc.encode(stamp+'.'+raw)))return deny();
 let event;
 try{event=JSON.parse(raw)}catch{return deny()}
 if(!event||String(event.timestamp)!==stamp||!idOK(event.deliveryId)||!idOK(event.orderId)||!idOK(event.paymentId))return deny();
 const ack=()=>json({received:true},200,h);
 if(event.event!=='MANUAL_REVIEW'||event.method!=='MANUAL_UPI')return ack();
 if(event.currency!=='INR'||!integer(event.amountPaise,1,Number.MAX_SAFE_INTEGER)||typeof event.utr!=='string'||!/^\d{12}$/.test(event.utr))return deny();
 const db=env.DB;
 const args=[event.orderId,event.paymentId,event.amountPaise];
 const session=await db.prepare('SELECT delivery_id FROM portal_youpi_sessions WHERE order_id=? AND payment_id=? AND amount=?').bind(...args).first();
 if(!session)return deny();
 if(session.delivery_id)return ack();
 await db.batch([
  db.prepare(`INSERT OR IGNORE INTO payment_claims(id,order_id,customer_id,reference,amount_minor,status,created_at,updated_at)
   SELECT ?,o.id,o.customer_id,?,s.amount,'pending',unixepoch(),unixepoch() FROM orders o
   JOIN portal_youpi_sessions s ON o.id=s.order_id WHERE o.id=? AND s.payment_id=? AND s.amount=?
   AND s.delivery_id IS NULL AND o.total_minor=s.amount AND o.status='accepted'`).bind(crypto.randomUUID(),event.utr,...args),
  db.prepare('UPDATE portal_youpi_sessions SET delivery_id=? WHERE order_id=? AND changes()=1').bind(event.deliveryId,event.orderId)
 ]);
 return ack();
}

async function openOrderLimit(db){
 const row=await db.prepare('SELECT max_open FROM checkout_order_limit WHERE id=1').first();
 return row?.max_open??0;
}
async function checkoutConfig(db){
 const row=await db.prepare('SELECT cod,bank,version FROM portal_checkout_config WHERE id=1').first();
 return {cod:row?!!row.cod:true,bank:row?.bank?JSON.parse(row.bank):null,version:row?.version||0};
}
async function requestOrder(req,env,a,headers){
 const db=env.DB;
 if(a.role!=="customer")return error("FORBIDDEN",403,headers);
 const b=await body(req);
 if(!idOK(b?.requestKey)||b.requestKey.length<16||!Array.isArray(b?.items)||b.items.length<1||b.items.length>20)return error("INVALID_ORDER",400,headers);
 const items=b.items.map(x=>({variantId:x?.variantId,quantity:x?.quantity,expectedPrice:x?.expectedPrice}));
 if(items.some(x=>x.expectedPrice!==undefined&&!integer(x.expectedPrice,1,1000000000)||!idOK(x.variantId)||!integer(x.quantity,1,100))||new Set(items.map(x=>x.variantId)).size!==items.length)return error("INVALID_ORDER",400,headers);
 items.sort((x,y)=>x.variantId.localeCompare(y.variantId));
 const delivery=b.delivery===undefined?null:address(b.delivery);
 if(b.delivery!==undefined&&!delivery)return error("INVALID_ADDRESS",400,headers);
 const fee=b.fee??null;
 if(fee!==null&&(!delivery||!integer(fee,0,10000000)))return error("INVALID_ORDER",400,headers);
 // Older clients can still submit manual review requests. Only v2 reserves a timed checkout.
 const modern=b.checkoutVersion===2;
 if(b.redeemRewards!==undefined&&typeof b.redeemRewards!=='boolean'||b.redeemRewards&&!modern)return error('INVALID_REWARDS',400,headers);
 const redeem=b.redeemRewards===true;
 const method=modern?b.paymentMethod:(b.paymentMethod??'upi');
 const online=modern&&['upi','netbanking'].includes(method);
 if(modern?(!delivery||(!online&&method!=='cod')):(!['upi','bank','cod'].includes(method)||(!delivery&&method!=='upi')))return error("INVALID_PAYMENT_METHOD",400,headers);
 if(online&&(!(method==="upi"?manualReady(env):gateway(env))||fee===null||items.some(i=>!i.expectedPrice)))return error('METHOD_UNAVAILABLE',409,headers);
 const fp=await hash(JSON.stringify(delivery?{items,delivery,...(modern?{method,checkoutVersion:2}:method==='upi'?{}:{method}),...(fee===null?{}:{fee}),...(redeem?{redeemRewards:true}:{})}:items));
 const open=async order=>{
  if(!online)return json(order,200,headers);
  try{return json({...await checkPayment(env,order.id,a.id,true),orderNumber:order.orderNumber},200,headers)}
  catch{return json({id:order.id,orderNumber:order.orderNumber,state:'pending'},202,headers)}
 };
 const previous=()=>db.prepare("SELECT r.order_id AS id,(SELECT order_number FROM commerce_order_display_numbers WHERE order_id=r.order_id) orderNumber,r.request_fingerprint AS fingerprint,o.status,o.total_minor AS totalMinor FROM commerce_order_requests r JOIN orders o ON o.id=r.order_id WHERE r.customer_id=? AND r.request_key=?").bind(a.id,b.requestKey).first();
 const replay=old=>old.fingerprint===fp?open({id:old.id,orderNumber:old.orderNumber,status:old.status,totalMinor:old.totalMinor}):error("IDEMPOTENCY_CONFLICT",409,headers);
 await expireUPI(db);
 const old=await previous();if(old)return replay(old);
 const id=crypto.randomUUID();
 if(delivery){
  const cfg=await checkoutConfig(db);
  if(method==='cod'&&!cfg.cod||method==='bank'&&!cfg.bank||!modern&&b.paymentMethod==='upi'&&!upiReady(env))return error('METHOD_UNAVAILABLE',409,headers);
 }
 try{
 const batch=[db.prepare("INSERT INTO orders(id,customer_id,status,total_minor,currency,delivery_mode) VALUES(?,?,'requested',0,'INR',?)").bind(id,a.id,online&&method==='upi'?'awaiting_manual':online?'awaiting_'+env.CASHFREE_MODE+'_'+method:'pending_review'),
 db.prepare("INSERT INTO commerce_order_requests(order_id,customer_id,request_key,request_fingerprint) VALUES(?,?,?,?)").bind(id,a.id,b.requestKey,fp)];
 if(delivery)batch.push(db.prepare("INSERT INTO portal_delivery(order_id,details) VALUES(?,?)").bind(id,JSON.stringify(delivery)));
 // Compare the displayed PIN quote and unit prices in the same transaction as stock reservation.
 if(delivery)batch.push(db.prepare(`INSERT INTO portal_order_fees(order_id,fee)
 VALUES(?,CASE WHEN (SELECT fee FROM portal_rates WHERE id=?) IS ? THEN ? ELSE NULL END)`)
 .bind(id,delivery.pin,fee,fee??0));
 if(delivery)batch.push(db.prepare(`INSERT INTO portal_order_options(order_id,method,packing,courier,bank)
 SELECT ?,CASE WHEN ?='cod' AND COALESCE(cfg.cod,1)=0 THEN NULL ELSE ? END,parts.packing,parts.courier,
 CASE ? WHEN 'netbanking' THEN '{"gateway":"netbanking"}' WHEN 'bank' THEN cfg.bank END FROM (SELECT 1)
 LEFT JOIN portal_rate_parts parts ON parts.pin=? LEFT JOIN portal_checkout_config cfg ON cfg.id=1`)
 .bind(id,method,method==="netbanking"?"bank":method,method,delivery.pin));
 for(const x of items)batch.push(db.prepare(`INSERT INTO order_items(id,order_id,variant_id,partner_id,quantity,unit_price_minor)
 VALUES(?,?,?,(SELECT p.partner_id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=?),?,(SELECT original FROM portal_prices WHERE id=? AND net>0 AND net=COALESCE(?,net)))`).bind(crypto.randomUUID(),id,x.variantId,x.variantId,x.quantity,x.variantId,x.expectedPrice??null));
 // Reserve with the original list price required by commerce_reserve_stock, then
 // snapshot and apply the net prices before any part of the batch becomes visible.
 batch.push(
  db.prepare(`INSERT INTO portal_line_prices(item_id,original,net,commission_percent)
   SELECT i.id,p.original,p.net,r.percent FROM order_items i JOIN portal_prices p ON p.id=i.variant_id
   LEFT JOIN portal_commission_rules r ON r.id=i.partner_id WHERE i.order_id=?`).bind(id),
  db.prepare("UPDATE order_items SET unit_price_minor=(SELECT net FROM portal_line_prices WHERE item_id=order_items.id) WHERE order_id=?").bind(id),
  db.prepare("UPDATE orders SET total_minor=?+(SELECT SUM(quantity*unit_price_minor) FROM order_items WHERE order_id=?) WHERE id=?").bind(fee??0,id,id));
 if(redeem)batch.push(db.prepare('INSERT INTO loyalty_redemptions(order_id,customer_id,points,discount_minor) VALUES(?,?,20,2000)').bind(id,a.id));
 await db.batch(batch);
 }catch(e){const retry=await previous();if(retry)return replay(retry);if(String(e).includes('LOYALTY_COUPON_UNAVAILABLE'))return error('REWARDS_UNAVAILABLE',409,headers);if(String(e).includes("COMMERCE_ORDER_LIMIT"))return json({error:"ORDER_LIMIT",openOrderLimit:await openOrderLimit(db)},429,headers);if(/COMMERCE_STOCK_OR_PRODUCT_UNAVAILABLE|NOT NULL constraint failed|FOREIGN KEY constraint failed/.test(String(e)))return error("STOCK_UNAVAILABLE",409,headers);throw e;}
 const created=await previous();
 if(online)return open(created);
 return json({id:created.id,orderNumber:created.orderNumber,status:created.status,totalMinor:created.totalMinor},201,headers);
}
async function review(req,db,a,id,headers){
 const b=await body(req);
 if(!idOK(id)||!["accepted","rejected","cancelled"].includes(b?.status))return error("INVALID_STATUS",400,headers);
 if(a.role==="partner"||(a.role==="customer"&&b.status!=="cancelled"))return error("FORBIDDEN",403,headers);
 const allowed=b.status==="cancelled"&&a.role==="admin"?"('requested','accepted')":"('requested')";
 const own=a.role==="customer"?"AND customer_id=?":"";
 const result=await db.prepare(`INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status)
 SELECT ?,id,?,status,? FROM orders WHERE id=? AND delivery_mode NOT GLOB 'awaiting_*' AND status IN ${allowed} ${own}
 AND EXISTS(SELECT 1 FROM commerce_order_requests WHERE order_id=orders.id) RETURNING order_id AS id,to_status AS status`)
 .bind(crypto.randomUUID(),a.id,b.status,id,...(a.role==="customer"?[a.id]:[])).first();
 if(!result)return error("NOT_FOUND_OR_INVALID_TRANSITION",409,headers);
 return json(result,200,headers);
}
// Only KPM-owned listings can be directly published. Partner moderation is separate.
async function catalogue(req,db,a,path,h){
 if(a.role!=="admin")return error("FORBIDDEN",403,h);
 const m=req.method,ok=(data,status=200)=>json(data,status,h);
 const bad=()=>error("INVALID_CATALOGUE_INPUT",400,h);
 const conflict=()=>error("CATALOGUE_CONFLICT",409,h);
 const sql=(q,...args)=>args.length?db.prepare(q).bind(...args):db.prepare(q);
 const clean=(s,max)=>typeof s==="string"&&s.length<=max?s.trim():"";
 const audit=(action,type,id)=>sql("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,?,?,? WHERE changes()=1",crypto.randomUUID(),a.id,action,type,id);
 const own="ownership_type='kpm' AND partner_id IS NULL";
 if(m==="GET"&&path===""){
   const [cats,items]=await Promise.all([
    sql("SELECT c.id,c.name,c.is_active active,(SELECT revision FROM kpm_category_images WHERE category_id=c.id) imageRevision,(SELECT count(*) FROM products WHERE category_id=c.id) used FROM categories c ORDER BY c.name COLLATE NOCASE").all(),
    sql(`SELECT p.id,p.name,p.status,p.category_id category,v.sku,v.price_minor price,coalesce(i.quantity,0) stock
      FROM products p LEFT JOIN product_variants v ON v.product_id=p.id LEFT JOIN inventory i ON i.variant_id=v.id
      WHERE p.ownership_type='kpm' AND p.partner_id IS NULL AND NOT (p.status='archived' AND p.id LIKE 'preview-kpm-%')
      ORDER BY p.created_at DESC,p.id`).all()]);
   return ok({categories:cats.results,products:items.results});
 }
 const match=/^\/(categories|products)(?:\/([A-Za-z0-9_-]{1,100}))?$/.exec(path);
 if(!match)return error("NOT_FOUND",404,h);
 const [,kind,key]=match,cat=kind==="categories",id=key||crypto.randomUUID(),type=cat?"category":"product";
 const editing=!!key&&m==="PATCH";
 const current=()=>sql(`SELECT p.name,p.description,p.status,p.category_id category,v.id variant,v.sku,
   v.attributes_json attrs,v.price_minor price,i.quantity stock
   FROM products p JOIN product_variants v ON v.product_id=p.id JOIN inventory i ON i.variant_id=v.id
   WHERE p.id=? AND p.ownership_type='kpm' AND p.partner_id IS NULL AND v.is_active=1
   AND (SELECT count(*) FROM product_variants WHERE product_id=p.id)=1`,id).first();
 if(!cat&&key&&m==="GET"){
   const row=await current();
   if(!row)return error("NOT_FOUND",404,h);
   const meta=JSON.parse(row.attrs||"{}");
   const photos=await sql("SELECT jpeg FROM kpm_product_photos WHERE product_id=? ORDER BY position",id).all();
   return ok({id,name:row.name,description:row.description,status:row.status,category:row.category,sku:row.sku,
     price:row.price,stock:row.stock,mrp:meta.mrpMinor??row.price,unit:meta.unit||"",brand:meta.brand||"",
     revision:await hash(JSON.stringify(row)),photos:photos.results.map(x=>x.jpeg)});
 }
 const b=m==="DELETE"?{}:await body(req,cat?325000:2100000);
 if(!b)return bad();
 try{
   let change;
   if((!key&&m==="POST")||(editing&&b.active===undefined)){
     const name=clean(b.name,cat?60:120);
     if(!name)return bad();
     if(cat){
       const attached=b.image!==undefined;
       if(attached&&b.image!==null){
         if(typeof b.image!=="string"||b.image.length>320000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b.image))return bad();
         try{if(!atob(b.image).endsWith("\xff\xd9"))return bad()}catch{return bad()}
       }
       if(editing&&(!clean(b.previousName,60)||(attached&&b.previousImage!==null&&!idOK(b.previousImage))))return bad();
       const write=editing?
         sql(`UPDATE categories SET name=? WHERE id=? AND name=?
           AND (?=0 OR (SELECT revision FROM kpm_category_images WHERE category_id=?) IS ?)
           AND NOT EXISTS(SELECT 1 FROM categories WHERE id<>? AND name=? COLLATE NOCASE) RETURNING id`,
           name,id,b.previousName,Number(attached),id,b.previousImage??null,id,name):
         sql("INSERT INTO categories(id,name) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM categories WHERE name=? COLLATE NOCASE) RETURNING id",id,name,name);
       // A stale name or image revision must leave the image and audit trail untouched.
       const batch=[write,audit(editing?"category_edited":"category_created",type,id)];
       if(attached)batch.push(b.image===null?
         sql("DELETE FROM kpm_category_images WHERE category_id=? AND changes()=1",id):
         sql(`INSERT INTO kpm_category_images(category_id,revision,jpeg) SELECT ?,?,? WHERE changes()=1
          ON CONFLICT(category_id) DO UPDATE SET revision=excluded.revision,jpeg=excluded.jpeg`,id,crypto.randomUUID(),b.image));
       const [updated]=await db.batch(batch);
       return updated.results.length?ok({id,name},editing?200:201):error("CATEGORY_CONFLICT",409,h);
     }else{
       if(!idOK(b.category)||!["draft","published",...(editing?["archived"]:[])].includes(b.status)||!integer(b.price,1,1000000000)||!integer(b.mrp,b.price,1000000000)||!integer(b.stock,0,1000000)||!clean(b.description,2000))return bad();
       const photos=b.photos||[];
       if(!Array.isArray(photos)||photos.length>6||photos.some(x=>typeof x!=="string"||x.length>320000||!/^\/9j\/[a-zA-Z0-9+/]+=*$/.test(x)))return bad();
       if(editing){
         const row=await current();
         if(!row||b.revision!==await hash(JSON.stringify(row)))return error("STALE_PRODUCT",409,h);
         const event=crypto.randomUUID(),guard="EXISTS(SELECT 1 FROM audit_logs WHERE id=?)";
         const meta=JSON.parse(row.attrs||"{}");
         const attrs=JSON.stringify({...meta,brand:clean(b.brand,100),unit:clean(b.unit,80),mrpMinor:b.mrp,
           photos:b.photos===undefined?meta.photos||0:photos.length,revision:event});
         const sku=clean(b.sku,60)||row.sku;
         // All writes depend on one snapshot check in this transaction.
         const [saved]=await db.batch([
           sql(`INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id)
             SELECT ?,?,'product_edited','product',p.id FROM products p JOIN product_variants v ON v.product_id=p.id
             JOIN inventory i ON i.variant_id=v.id WHERE p.id=? AND p.ownership_type='kpm' AND p.partner_id IS NULL
             AND p.status=? AND v.id=? AND v.attributes_json IS ? AND v.is_active=1 AND i.quantity=?
             AND EXISTS(SELECT 1 FROM categories WHERE id=? AND (is_active=1 OR (?<>'published' AND id=p.category_id)))
             RETURNING id`,event,a.id,id,row.status,row.variant,row.attrs,row.stock,b.category,b.status),
           sql("UPDATE products SET name=?,description=?,category_id=?,status=? WHERE id=? AND "+guard,name,b.description.trim(),b.category,b.status,id,event),
           sql("UPDATE product_variants SET sku=?,price_minor=?,attributes_json=? WHERE id=? AND "+guard,sku,b.price,attrs,row.variant,event),
           sql("UPDATE inventory SET quantity=?,updated_at=CURRENT_TIMESTAMP WHERE variant_id=? AND "+guard,b.stock,row.variant,event),
           ...(b.photos===undefined?[]:[
             sql("DELETE FROM kpm_product_photos WHERE product_id=? AND "+guard,id,event),
             ...photos.map((data,i)=>sql("INSERT INTO kpm_product_photos SELECT ?,?,? WHERE "+guard,id,i,data,event))
           ])
         ]);
         return saved.results.length?ok({id,sku,status:b.status}):error("STALE_PRODUCT",409,h);
       }
       const variant=crypto.randomUUID(),sku=clean(b.sku,60)||"KPM-"+variant.slice(0,12).toUpperCase();
       const attrs=JSON.stringify({brand:clean(b.brand,100),unit:clean(b.unit,80),mrpMinor:b.mrp,photos:photos.length});
       const result=await db.batch([
         sql(`INSERT INTO products(id,category_id,name,description,status,ownership_type,delivery_mode)
           SELECT ?,id,?,?,?,'kpm','kpm' FROM categories WHERE id=? AND is_active=1 RETURNING id`,id,name,b.description.trim(),b.status,b.category),
         sql("INSERT INTO product_variants(id,product_id,sku,attributes_json,price_minor) SELECT ?,id,?,?,? FROM products WHERE id=?",variant,sku,attrs,b.price,id),
         sql("INSERT INTO inventory(variant_id,quantity) SELECT id,? FROM product_variants WHERE id=?",b.stock,variant),
         audit("product_"+b.status,type,id),
         ...photos.map((data,i)=>sql("INSERT INTO kpm_product_photos SELECT id,?,? FROM products WHERE id=?",i,data,id))
       ]);
       return result[0].results.length?ok({id,sku,status:b.status},201):conflict();
     }
   }else if(key&&m==="PATCH"&&typeof b.active==="boolean"){
     change=cat?sql(`UPDATE categories SET is_active=? WHERE id=? AND (?=1 OR
       (NOT EXISTS(SELECT 1 FROM products WHERE category_id=categories.id AND status='published')
       AND NOT EXISTS(SELECT 1 FROM categories child WHERE child.parent_id=categories.id AND child.is_active=1))) RETURNING id`,+b.active,id,+b.active):
       sql(`UPDATE products SET status=? WHERE id=? AND ${own} AND
        (?=0 OR (EXISTS(SELECT 1 FROM categories c WHERE c.id=products.category_id AND c.is_active=1)
        AND EXISTS(SELECT 1 FROM product_variants v WHERE v.product_id=products.id AND v.is_active=1))) RETURNING id`,b.active?"published":"archived",id,+b.active);
   }else if(key&&m==="DELETE"){
     if(cat)change=sql("DELETE FROM categories WHERE id=? AND NOT EXISTS(SELECT 1 FROM products WHERE category_id=?) AND NOT EXISTS(SELECT 1 FROM categories WHERE parent_id=?) RETURNING id",id,id,id);
     else{
       // Foreign keys roll back the whole batch if a cart, order, offer or inventory log references it.
       const owned="SELECT id FROM products WHERE id=? AND "+own;
       const result=await db.batch([
         sql("DELETE FROM inventory WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id IN ("+owned+"))",id),
         sql("DELETE FROM product_variants WHERE product_id IN ("+owned+")",id),
         sql("DELETE FROM products WHERE id=? AND "+own+" RETURNING id",id),
         audit("product_deleted",type,id)
       ]);
       return result[2].results.length?ok({id}):conflict();
     }
   }else return bad();
   const action=m==="POST"?"created":m==="DELETE"?"deleted":b.active?"restored":"removed";
   const [result]=await db.batch([change,audit(type+"_"+action,type,id)]);
   return result.results.length?ok({id},m==="POST"?201:200):conflict();
 }catch(e){
   if(/UNIQUE constraint failed: product_variants.sku/.test(String(e)))return error("SKU_IN_USE",409,h);
   if(/constraint failed/i.test(String(e)))return conflict();
   throw e;
 }
}

async function monitor(db,a,url,h,rights){
 if(a.role!=="admin")return error("FORBIDDEN",403,h);
 const param=k=>url.searchParams.get(k),from=param("from"),to=param("to"),after=param("after")||"";
 const day=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 if(!day(from)||!day(to)||from>to||after.length>160)return error("INVALID_PERIOD",400,h);
 // Order dates are stored in UTC. The end of the IST reporting period is inclusive.
 const rows=await db.prepare(`SELECT o.id,(SELECT order_number FROM commerce_order_display_numbers WHERE order_id=o.id) orderNumber,date(o.created_at,'+330 minutes') AS day,o.status,o.currency,o.total_minor AS amount,
   coalesce(nullif(trim(ac.full_name),''),ac.username,'Unavailable') customer,
   (SELECT json_group_array(json_object('tracking',s.tracking_number,'status',s.status))
      FROM shipments s WHERE s.order_id=o.id) shipments,
   (SELECT json_group_array(json_object('id',r.id,'amount',r.amount_minor,'status',r.status))
      FROM payments p JOIN refunds r ON r.payment_id=p.id WHERE p.order_id=o.id) refunds
   FROM orders o LEFT JOIN account_credentials ac ON ac.user_id=o.customer_id
   WHERE o.delivery_mode NOT GLOB 'awaiting_*' AND o.id>? AND datetime(o.created_at)>=datetime(?,'-330 minutes')
     AND datetime(o.created_at)<datetime(?,'+1 day','-330 minutes')
   ORDER BY o.id LIMIT 201`).bind(after,from,to).all();
 const items=rows.results.slice(0,200).map(x=>({...x,shipments:JSON.parse(x.shipments),refunds:JSON.parse(x.refunds)}));
 let catalogue;
 if(!after&&permits(rights,'products','GET'))catalogue=await db.prepare(`SELECT
  (SELECT count(*) FROM categories WHERE is_active=1) categories,
  (SELECT count(*) FROM products WHERE ownership_type='kpm' AND partner_id IS NULL AND status='draft') drafts,
  (SELECT count(*) FROM products p LEFT JOIN categories c ON c.id=p.category_id
   WHERE p.status='published' AND (p.category_id IS NULL OR c.is_active=1)
   AND EXISTS(SELECT 1 FROM product_variants v WHERE v.product_id=p.id AND v.is_active=1)
   AND ((p.ownership_type='kpm' AND p.partner_id IS NULL) OR (p.ownership_type='partner'
    AND EXISTS(SELECT 1 FROM partner_profiles pp WHERE pp.id=p.partner_id AND pp.approval_status='approved')))) live`).first();
 return json({items,catalogue,next:rows.results.length>200?items.at(-1).id:null},200,h);
}
export async function handleCommerce(req,env,headers){
 // Release gate: staging code may be deployed without enabling real requests.
 if(env.COMMERCE_ENABLED!=="true"||env.AUTH_ENABLED!=="true"||!env.DB)return error("COMMERCE_UNAVAILABLE",503,headers);
 try{
 const route=new URL(req.url);
 if(route.pathname==="/api/commerce/youpi/webhook")return await youpiWebhook(req,env,headers);
 if(route.pathname==="/api/commerce/whatsapp/webhook")return await whatsappWebhook(req,env,route);
 if(req.method==="GET"&&route.pathname==="/api/commerce/public"){
   const variant=route.searchParams.get("variant");
   const query=variant?env.DB.prepare(`SELECT r.id,r.rating,r.body,
     (SELECT COUNT(*) FROM review_photos f WHERE f.review_id=r.id) photoCount,
     ROUND(AVG(r.rating) OVER (),1) averageRating,COUNT(*) OVER () reviewCount
     FROM reviews r JOIN order_items i ON i.id=r.order_item_id JOIN product_variants v ON v.id=i.variant_id
     WHERE v.product_id=(SELECT product_id FROM product_variants WHERE id=?) AND r.moderation_status='approved'
     ORDER BY r.rowid DESC LIMIT 50`).bind(variant)
    :env.DB.prepare("SELECT id,title,description,kind,theme,variantId,imageRevision,startDate,endDate FROM scheduled_marketplace_campaigns ORDER BY position DESC");
   return json({data:(await query.all()).results},200,headers);
 }
 const reviewPhoto=/^\/api\/commerce\/review-photos\/([A-Za-z0-9_-]{1,100})\/([0-2])$/.exec(route.pathname);
 if(reviewPhoto&&req.method==="GET"){
  const row=await env.DB.prepare(`SELECT f.jpeg FROM review_photos f JOIN reviews r ON r.id=f.review_id
   WHERE f.review_id=? AND f.position=? AND r.moderation_status='approved'`).bind(reviewPhoto[1],Number(reviewPhoto[2])).first();
  return row?new Response(Uint8Array.from(atob(row.jpeg),c=>c.charCodeAt(0)),{headers:{...headers,
   "Content-Type":"image/jpeg","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}}):error("NOT_FOUND",404,headers);
 }
 const campaignImage=/^\/api\/commerce\/campaign-images\/([A-Za-z0-9_-]{1,100})$/.exec(route.pathname);
 if(campaignImage&&req.method==="GET"){
  const row=await env.DB.prepare("SELECT d.jpeg FROM scheduled_marketplace_campaigns m JOIN portal_campaign_designs d ON m.id=d.id WHERE m.id=? AND m.imageRevision=?").bind(campaignImage[1],route.searchParams.get('v')||'').first();
  return row?new Response(Uint8Array.from(atob(row.jpeg),c=>c.charCodeAt(0)),{headers:{...headers,"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff","Cache-Control":"no-store"}}):error("NOT_FOUND",404,headers);
 }
 const image=/^\/api\/commerce\/category-images\/([A-Za-z0-9_-]{1,100})$/.exec(route.pathname);
 if(image&&req.method==="GET"){
  const row=await env.DB.prepare(`SELECT i.jpeg FROM kpm_category_images i JOIN categories c ON c.id=i.category_id
   WHERE c.is_active=1 AND c.id=? AND i.revision=?`).bind(image[1],route.searchParams.get('v')||'').first();
  if(!row)return error("NOT_FOUND",404,headers);
  return new Response(Uint8Array.from(atob(row.jpeg),c=>c.charCodeAt(0)),{headers:{...headers,
   "Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff","Cache-Control":"public,max-age=300"}});
 }
 const photo=/^\/api\/commerce\/photos\/([A-Za-z0-9_-]{1,100})\/([0-5])$/.exec(new URL(req.url).pathname);
 if(photo&&req.method==="GET"){
   const img=await env.DB.prepare(`SELECT f.jpeg FROM kpm_product_photos f JOIN products p ON p.id=f.product_id JOIN categories c ON c.id=p.category_id
     WHERE p.status='published' AND p.ownership_type='kpm' AND p.partner_id IS NULL AND c.is_active=1 AND f.product_id=? AND f.position=?`).bind(photo[1],Number(photo[2])).first();
   return img?new Response(Uint8Array.from(atob(img.jpeg),c=>c.charCodeAt(0)),{headers:{...headers,"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff","Cache-Control":"no-store"}}):error("NOT_FOUND",404,headers);
 }
 const a=await actor(req,env);if(!a)return error("UNAUTHORIZED",401,headers);
 const url=new URL(req.url),p=url.pathname,m=req.method,db=env.DB;
 const rights=await rightsFor(db,a);
 if(p==='/api/commerce/portal/invoice-profile'&&m!=='GET'&&!permits(rights,'settings',m))return error("FORBIDDEN",403,headers);
 const section=url.searchParams.get('view');
 const orderView=p==='/api/commerce/orders'&&m==='GET'&&['delivery','payments','reports'].includes(section);
 if(!permits(rights,orderView?section:commerceModule(p),m))return error("FORBIDDEN",403,headers);
 if(p.startsWith("/api/commerce/portal/"))return await portal(req,env,a,url,headers);
 if(p==="/api/commerce/monitor"&&m==="GET")return await monitor(db,a,url,headers,rights);
 if(p==="/api/commerce/catalogue/planned"||p.startsWith("/api/commerce/catalogue/planned/"))return await adminPlanned(req,env,a,p.slice("/api/commerce/catalogue".length),headers,rights);
 if(p.startsWith("/api/commerce/catalogue"))return await catalogue(req,db,a,p.slice("/api/commerce/catalogue".length),headers);
 if(p==="/api/commerce/inventory"&&m==="GET")return await listInventory(db,a,url,headers);
 if(p==="/api/commerce/inventory"&&m==="PATCH")return await adjust(req,db,a,headers);
 if(p==="/api/commerce/orders"&&m==="GET")return await orders(db,a,url,headers,rights);
 if(p==="/api/commerce/orders"&&m==="POST")return await requestOrder(req,env,a,headers);
 const match=/^\/api\/commerce\/orders\/([A-Za-z0-9_-]{1,100})$/.exec(p);
 if(match&&m==="PATCH")return await review(req,db,a,match[1],headers);
 return error("NOT_FOUND",404,headers);
 }catch(e){if(/UNIQUE constraint|PAYMENT_CONFLICT|COMMERCE_REVIEW_CONFLICT/.test(String(e)))return error("CONFLICT",409,headers);if(String(e).includes("PAYMENT_REVIEW_REQUIRED"))return error("PAYMENT_REVIEW_REQUIRED",409,headers);return error("COMMERCE_UNAVAILABLE",503,headers);}
}


function address(input){
 const out={};
 for(const key of ["name","mobile","pin","address","state","district","village","city","type"]){
  const v=input?.[key]??"";
  if(typeof v!=="string"||v.length>180||(!v.trim()&&key!=="city"))return null;
  out[key]=v.trim();
 }
 return /^[6-9]\d{9}$/.test(out.mobile)&&/^[1-9]\d{5}$/.test(out.pin)?out:null;
}

// Store only the fields used by Invoice Studio. Never accept mail credentials or buyer data.
function billingFields(input){
 const result={};
 for(const [key,max] of Object.entries({seller:160,selleraddr:500,email:254,phone:25,gstin:15,pan:10,hsn:8,tax:6,payment:500,terms:1000})){
  const value=input?.[key]??"";
  if(typeof value!=="string"||value.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))return null;
  result[key]=value.trim();
 }
 result.gstin=result.gstin.toUpperCase();
 result.pan=result.pan.toUpperCase();
 if(!result.seller||/[\r\n]/.test(result.seller))return null;
 if(result.email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(result.email))return null;
 if(result.phone&&!/^\+?[\d ()-]{6,24}$/.test(result.phone))return null;
 if(result.gstin&&!/^[0-9A-Z]{15}$/.test(result.gstin))return null;
 if(result.pan&&!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(result.pan))return null;
 if(result.hsn&&!/^\d{4,8}$/.test(result.hsn))return null;
 if(result.tax&&(!/^\d{1,3}(\.\d{1,2})?$/.test(result.tax)||Number(result.tax)>100))return null;
 return result;
}

async function portal(req,env,a,url,h){
 const db=env.DB,admin=a.role==="admin",buyer=a.role==="customer",seller=a.role==="partner";
 const key=url.pathname.slice("/api/commerce/portal/".length);
 if(key==="campaigns"&&(buyer||seller&&!["GET","POST"].includes(req.method)))return error("FORBIDDEN",403,h);
 const query=(sql,...values)=>values.length?db.prepare(sql).bind(...values):db.prepare(sql);
 const ok=data=>json({data},200,h),bad=()=>error("INVALID_REQUEST",400,h);
 const list=async(sql,...values)=>ok((await query(sql+" LIMIT 100 OFFSET ?",...values,offsetOf(url)).all()).results);
 const change=async(sql,...values)=>{
  const result=await query(sql+" RETURNING id",...values).first();
  return result?ok(result):error("CONFLICT",409,h);
 };
 const denied=()=>error("FORBIDDEN",403,h);
 const uuid=()=>crypto.randomUUID();
 const payReady=upiReady(env);
 if(key==='upi-proof'&&buyer&&req.method==='POST'){
  const data=await body(req,701000);
  if(!idOK(data?.id)||typeof data.reference!=='string'||!await submitUPI(db,a.id,data))return bad();
  const status=await checkPayment(env,data.id,a.id);
  return status?ok({...status,orderNumber:(await query("SELECT order_number FROM commerce_order_display_numbers WHERE order_id=?",status.id).first())?.order_number}):denied();
 }
 if(key==='upi-receipt'&&admin&&req.method==='GET'){
  const row=await query('SELECT r.jpeg FROM checkout_receipts r JOIN payment_claims c ON c.order_id=r.order_id AND c.reference=r.reference WHERE r.order_id=?',url.searchParams.get('id')).first();
  if(!row)return error('NO_RECEIPT',404,h);
  return new Response(new Uint8Array(row.jpeg),{headers:{...h,'Cache-Control':'no-store','Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff'}});
 }
 if(key==='payment-status'&&buyer&&req.method==='POST'){
  const id=(await body(req))?.id;
  if(!idOK(id))return bad();
  const status=await checkPayment(env,id,a.id);
  return status?ok({...status,orderNumber:(await query("SELECT order_number FROM commerce_order_display_numbers WHERE order_id=?",status.id).first())?.order_number}):denied();
 }
 if(key==='youpi'&&buyer&&req.method==='POST')return startYoupi(req,env,a,h);
 if(key==='checkout-config'){
  if(!admin||!await query('SELECT 1 FROM account_super_admin WHERE user_id=?',a.id).first())return denied();
  if(req.method==='GET')return ok({...await checkoutConfig(db),openOrderLimit:await openOrderLimit(db),gateway:gateway(env)?env.CASHFREE_MODE:null,upi:payReady?env.MERCHANT_UPI_ID:null,youpi:!!youpiConfig(env)});
  if(req.method!=='POST')return bad();
  const b=await body(req);
  if(!integer(b?.version,0,2147483646)||typeof b.cod!=='boolean')return bad();
  if(b.openOrderLimit!==undefined&&!integer(b.openOrderLimit,0,2147483647))return bad();
  let bank=null;
  if(b.bank!==null){
   const {name,account,ifsc}=b.bank||{};
   if(typeof name!=='string'||!name.trim()||name.length>100||typeof account!=='string'||!/^\d{6,24}$/.test(account)||typeof ifsc!=='string'||!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))return bad();
   bank=JSON.stringify({name:name.trim(),account,ifsc});
  }
  if(!payReady&&!gateway(env)&&!bank&&!b.cod)return bad();
  const [saved]=await db.batch([
   query(`INSERT INTO portal_checkout_config(id,cod,bank,version,actor)
    SELECT 1,?,?,?+1,? WHERE COALESCE((SELECT version FROM portal_checkout_config WHERE id=1),0)=?
    ON CONFLICT(id) DO UPDATE SET cod=excluded.cod,bank=excluded.bank,version=excluded.version,actor=excluded.actor`,
    Number(b.cod),bank,b.version,a.id,b.version),
   query("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,'checkout_updated','checkout','1' WHERE changes()=1",uuid(),a.id),
   // Only write after the version-checked update and its audit record both succeeded.
   query(`INSERT INTO checkout_order_limit(id,max_open)
    SELECT 1,? WHERE changes()=1 AND ? IS NOT NULL
    ON CONFLICT(id) DO UPDATE SET max_open=excluded.max_open`,b.openOrderLimit??null,b.openOrderLimit??null)]);
  return saved.meta.changes?ok({saved:true}):error("CONFLICT",409,h);
 }
 if(req.method==="GET"){
  if(key==="invoice-profile"&&admin){
   const row=await query("SELECT details,version,updated_at FROM portal_invoice_profile WHERE singleton=1").first();
   return ok(row?{fields:JSON.parse(row.details),version:row.version,updatedAt:row.updated_at}:{fields:{},version:0});
  }
  if(key==="whatsapp"&&admin){
   if(!await query("SELECT 1 FROM account_super_admin WHERE user_id=?",a.id).first())return denied();
   const phone=env.WHATSAPP_PHONE_ID,version=env.WHATSAPP_GRAPH_VERSION;
   const webhook=!!(env.WHATSAPP_APP_SECRET&&env.WHATSAPP_WEBHOOK_VERIFY_TOKEN&&phone);
   let api=false;
   if(env.WHATSAPP_ACCESS_TOKEN&&/^\d{5,30}$/.test(phone)&&/^v\d{1,3}\.0$/.test(version)){
    try{
     const response=await fetch("https://graph.facebook.com/"+version+"/"+phone+"?fields=id",{
      headers:{Authorization:"Bearer "+env.WHATSAPP_ACCESS_TOKEN},redirect:"error",signal:AbortSignal.timeout(6000)});
     api=response.ok&&(await response.json()).id===phone;
    }catch{}
   }
   return ok({api,webhook});
  }
  if(key==="documents"||key==="document"){
   if(!seller&&!(admin&&await query("SELECT 1 FROM account_super_admin WHERE user_id=?",a.id).first()))return denied();
   if(key==="documents")return list(`SELECT d.id,d.document_type,d.review_status,d.uploaded_at,p.display_name
    FROM partner_documents d JOIN portal_partner_images f ON f.id=d.id JOIN partner_profiles p ON p.id=d.partner_id
    ${seller?"WHERE d.partner_id=?":""} ORDER BY d.rowid DESC`,...(seller?[a.partner_id]:[]));
   const image=await query("SELECT f.jpeg FROM portal_partner_images f JOIN partner_documents d ON d.id=f.id WHERE f.id=?"+(seller?" AND d.partner_id=?":""),url.searchParams.get("id"),...(seller?[a.partner_id]:[])).first();
   return image?ok(image):denied();
  }
  if(key==="quote"&&buyer){
   const pin=url.searchParams.get("pin");
   if(!/^[1-9]\d{5}$/.test(pin))return bad();
   const rate=await query("SELECT fee,packing,courier FROM portal_rates LEFT JOIN portal_rate_parts ON pin=id WHERE id=?",pin).first();
   const cfg=await checkoutConfig(db);
   return ok({fee:rate?.fee??null,packing:rate?.packing,courier:rate?.courier,manualUPI:manualReady(env),methods:{upi:manualReady(env)&&!!rate,cod:cfg.cod,bank:!!cfg.bank,netbanking:!!gateway(env)&&!!rate},gateway:gateway(env)?env.CASHFREE_MODE:null});
  }
  if(key==="discounts"&&admin)return list("SELECT v.id,p.name,v.price_minor,d.percent,prices.net FROM product_variants v JOIN products p ON p.id=v.product_id LEFT JOIN portal_discounts d ON d.id=v.id JOIN portal_prices prices ON prices.id=v.id WHERE p.ownership_type='kpm' AND v.is_active=1 ORDER BY p.name,v.id");
  if(key==="rates"&&admin)return list("SELECT id,fee,packing,courier FROM portal_rates LEFT JOIN portal_rate_parts ON pin=id ORDER BY id");
  if(key==="commissions"&&admin)return list("SELECT p.id,p.display_name,r.percent FROM partner_profiles p LEFT JOIN portal_commission_rules r ON r.id=p.id WHERE approval_status='approved' ORDER BY p.id");
  if(key==="earnings"&&!buyer)return list(`SELECT i.order_id,i.partner_id,lp.commission_percent,
     i.quantity*i.unit_price_minor AS gross,
     (i.quantity*i.unit_price_minor*lp.commission_percent+50)/100 AS commission
     FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN portal_line_prices lp ON lp.item_id=i.id
     WHERE i.partner_id IS NOT NULL AND o.status='delivered'
     AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.status='verified')
     AND NOT EXISTS(SELECT 1 FROM refunds f JOIN payments p ON p.id=f.payment_id WHERE p.order_id=o.id)
     ${seller?"AND i.partner_id=?":""} ORDER BY o.created_at DESC,i.id`,...(seller?[a.partner_id]:[]));
  if(key==="addresses"&&buyer)return list("SELECT id,details FROM portal_addresses WHERE user_id=? ORDER BY updated_at DESC,id",a.id);
  if((key==='upi'||key==='bank')&&buyer){
   const order=await query(`SELECT total_minor,bank,COALESCE(method,'upi') method FROM orders LEFT JOIN portal_order_options ON order_id=id
    WHERE id=? AND customer_id=? AND status='accepted'`,url.searchParams.get("order"),a.id).first();
   if(order?.method!==key)return denied();
   if(key==='bank')return ok({...JSON.parse(order.bank),total:order.total_minor});
   return payReady?ok({upi:env.MERCHANT_UPI_ID,merchant:env.MERCHANT_UPI_NAME,total:order.total_minor,youpi:!!youpiConfig(env)}):denied();
  }
  if(key==="rewards"&&!seller){
   return list(`SELECT u.id customer_id,COALESCE(l.points_balance,0) points_balance,MAX(0,COALESCE(l.points_balance,0)) available_points,
    COALESCE(e.earned_points,0) earned_points,
    (SELECT COUNT(*) FROM orders o JOIN commerce_order_requests r ON r.order_id=o.id WHERE o.customer_id=u.id AND o.status IN ('delivered','return_requested')) delivered_orders
    FROM users u LEFT JOIN loyalty_accounts l ON l.customer_id=u.id LEFT JOIN loyalty_order_earnings e ON e.customer_id=u.id
    WHERE ${buyer?"u.id=?":"EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id=r.id WHERE ur.user_id=u.id AND r.code='customer')"} ORDER BY u.id`,...(buyer?[a.id]:[]));
  }
  if(key==="audit"&&admin&&await query("SELECT 1 FROM account_super_admin WHERE user_id=?",a.id).first())
   return list("SELECT action,entity_type,entity_id,actor_user_id,created_at FROM audit_logs ORDER BY created_at DESC,id");
  if(key==="logins"&&admin){
   const {permissions}=await monitorAccess(db,a);
   if(!permissions.includes("history"))return denied();
   const fields=[permissions.includes("ip")?"e.ip":"",permissions.includes("device")?"e.agent,d.device_model":"",permissions.includes("location")?"e.city,e.region,e.country":""].filter(Boolean);
   return list("SELECT e.event,datetime(e.created_at,'unixepoch') time"+(fields.length?","+fields.join(","):"")+" FROM login_monitor_events e LEFT JOIN login_monitor_event_details d ON d.event_id=e.id WHERE e.user_id=? ORDER BY e.created_at DESC,e.id",url.searchParams.get("customer"));
  }
  if(key==="business"&&seller)return ok(await query("SELECT display_name,legal_name,business_type,approval_status FROM partner_profiles WHERE id=?",a.partner_id).first());
  if(key==="settlements"&&!buyer)return list("SELECT id,partner_id,amount_minor,status,period_start,period_end FROM settlements "+(seller?"WHERE partner_id=? ":"")+"ORDER BY rowid DESC",...(seller?[a.partner_id]:[]));
  if(key==="campaign-products"&&admin)return list("SELECT id,name,sku,price_minor,json_extract(attributes_json,'$.unit') unit FROM campaign_products ORDER BY name,id");
  if(key==="campaign-image"&&admin){
   const row=await query("SELECT jpeg FROM portal_campaign_designs WHERE id=? AND revision=?",url.searchParams.get("id"),url.searchParams.get("v")).first();
   return row?ok(row.jpeg):bad();
  }
  if(key==="campaigns"&&admin)return list(`SELECT c.id,c.title,c.description,c.status,c.created_at,
    COALESCE(d.display_kind,c.kind) kind,d.theme,d.variant_id variantId,d.revision,d.jpeg IS NOT NULL hasImage,
    s.start_date startDate,s.end_date endDate,
    CASE WHEN s.end_date<date('now','+330 minutes') THEN 'expired'
      WHEN s.start_date>date('now','+330 minutes') THEN 'scheduled' ELSE 'published' END scheduleStatus
    FROM portal_campaigns c LEFT JOIN portal_campaign_designs d ON d.id=c.id
    LEFT JOIN portal_campaign_schedule s ON s.id=c.id ORDER BY c.rowid DESC`);
  if(key==="campaigns"&&!buyer)return list("SELECT id,title,description,kind,status,created_at FROM portal_campaigns "+(seller?"WHERE partner_id=? ":"")+"ORDER BY rowid DESC",...(seller?[a.partner_id]:[]));
  if(key==="listings"&&admin)return list("SELECT p.id,p.name,p.description,p.status,pp.display_name,v.price_minor FROM products p JOIN partner_profiles pp ON pp.id=p.partner_id JOIN product_variants v ON p.id=v.product_id WHERE p.ownership_type='partner' AND p.status='pending_review' ORDER BY p.rowid");
  if(key==="review-photo"&&admin){
   const id=url.searchParams.get('id'),pos=url.searchParams.get('position');
   if(!idOK(id)||!(/^[0-2]$/).test(pos))return bad();
   const row=await query("SELECT jpeg FROM review_photos WHERE review_id=? AND position=?",id,Number(pos)).first();
   return row?ok(row.jpeg):error("NOT_FOUND",404,h);
  }
  if(key==="review-requests"&&buyer)return list(`SELECT i.id itemId,o.id orderId,(SELECT order_number FROM commerce_order_display_numbers WHERE order_id=o.id) orderNumber,i.variant_id variantId,p.name
   FROM orders o JOIN order_items i ON i.order_id=o.id JOIN product_variants v ON v.id=i.variant_id
   JOIN products p ON p.id=v.product_id
   WHERE o.customer_id=? AND o.status='delivered' AND NOT EXISTS(SELECT 1 FROM reviews r WHERE r.order_item_id=i.id)
   ORDER BY (SELECT MAX(rowid) FROM commerce_order_reviews WHERE order_id=o.id AND to_status='delivered') DESC,i.rowid`,a.id);
  if(key==="reviews"&&!buyer)return list(`SELECT r.id,p.name,r.rating,r.body,r.moderation_status,(SELECT COUNT(*) FROM review_photos WHERE review_id=r.id) photoCount ${admin?",i.order_id orderId,(SELECT order_number FROM commerce_order_display_numbers WHERE order_id=i.order_id) orderNumber":""} FROM reviews r JOIN order_items i ON i.id=r.order_item_id JOIN product_variants v ON v.id=i.variant_id JOIN products p ON p.id=v.product_id
   ${seller?"WHERE i.partner_id=? AND r.moderation_status='approved'":""} ORDER BY (r.moderation_status='pending') DESC,r.rowid DESC`,...(seller?[a.partner_id]:[]));
  return denied();
 }
 if(key==="invoice-profile"){
  if(!admin)return denied();
  if(req.method!=="POST")return bad();
  const b=await body(req,16384);
  const fields=billingFields(b?.fields);
  if(!fields||!integer(b?.version,0,2147483646))return bad();
  const record=JSON.stringify(fields);
  // Reject an outdated edit and audit successful saves without copying account data into logs.
  const write=b.version===0
   ?query("INSERT OR IGNORE INTO portal_invoice_profile(singleton,version,details,updated_by) VALUES(1,1,?,?)",record,a.id)
   :query("UPDATE portal_invoice_profile SET version=version+1,details=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE singleton=1 AND version=?",record,a.id,b.version);
  const [saved]=await db.batch([write,
   query("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,'invoice_profile_updated','invoice_profile','1' WHERE changes()=1",uuid(),a.id)]);
  return saved.meta.changes===1?ok({fields,version:b.version+1}):error("CONFLICT",409,h);
 }
 const b=await body(req,key==="documents"&&seller?850000:key==="campaigns"&&admin?425000:key==="reviews"&&buyer?970000:8192);
 if(!b)return bad();
 if(req.method==="POST"&&key==="documents"){
  if(seller){
   if(!["Business registration","GST registration","Trading licence"].includes(b.type)||
    typeof b.jpeg!=="string"||b.jpeg.length>820000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b.jpeg))return bad();
   try{if(!atob(b.jpeg).endsWith("\xff\xd9"))return bad()}catch{return bad()}
   const id=uuid();
   await db.batch([
    query(`INSERT INTO partner_documents(id,partner_id,document_type,private_object_key)
      SELECT ?,?,?,? WHERE (SELECT count(*) FROM partner_documents WHERE partner_id=? AND review_status='pending')<5`,
      id,a.partner_id,b.type,"private:"+id,a.partner_id),
    query("INSERT INTO portal_partner_images(id,jpeg) VALUES(?,?)",id,b.jpeg)
   ]);
   return ok({id});
  }
  if(!admin||!await query("SELECT 1 FROM account_super_admin WHERE user_id=?",a.id).first())return denied();
  if(!idOK(b.id)||!["verified","rejected"].includes(b.status))return bad();
  return change("UPDATE partner_documents SET review_status=?,reviewed_by=? WHERE id=? AND review_status='pending' AND EXISTS(SELECT 1 FROM portal_partner_images WHERE id=?)",b.status,a.id,b.id,b.id);
 }
 const valid=(v,n)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
 if(key==="campaigns"&&admin&&req.method==="DELETE"&&idOK(b.id))
  return change("DELETE FROM portal_campaigns WHERE id=? AND (SELECT revision FROM portal_campaign_designs WHERE id=?) IS ?",b.id,b.id,b.revision??null);
 if(key==="campaigns"&&admin&&b.theme!==undefined&&["POST","PATCH"].includes(req.method)){
  const editing=req.method==="PATCH",id=editing?b.id:uuid(),variant=b.variantId||null;
  if(!idOK(id)||!valid(b.title,90)||!valid(b.description,350)||!["offer","banner","announcement"].includes(b.kind)
    ||!["grove","sunrise","ocean","rose"].includes(b.theme)||(!variant&&b.kind==="offer")||variant&&!idOK(variant))return bad();
  if(b.image!=null){
   if(typeof b.image!=="string"||b.image.length>420000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b.image))return bad();
   try{if(!atob(b.image).endsWith("\xff\xd9"))return bad()}catch{return bad()}
  }
  const dateOK=v=>v==null||(typeof v==='string'&&/^[1-9]\d{3}-\d\d-\d\d$/.test(v)&&
    Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
  if(!dateOK(b.startDate)||!dateOK(b.endDate)||b.startDate&&b.endDate&&b.startDate>b.endDate)return bad();
  const kind=b.kind==="announcement"?"banner":b.kind;
  const available="(? IS NULL OR EXISTS(SELECT 1 FROM campaign_products WHERE id=?))";
  const write=editing?
   query(`UPDATE portal_campaigns SET kind=?,title=?,description=? WHERE id=? AND
    (SELECT revision FROM portal_campaign_designs WHERE id=?) IS ? AND ${available}`,
    kind,b.title.trim(),b.description.trim(),id,id,b.revision??null,variant,variant):
   query(`INSERT INTO portal_campaigns(id,owner,kind,title,description,status)
    SELECT ?,?,?,?,?,'published' WHERE ${available}`,id,a.id,kind,b.title.trim(),b.description.trim(),variant,variant);
  const [result]=await db.batch([write,query(`INSERT INTO portal_campaign_designs(id,display_kind,theme,variant_id,revision,jpeg)
    SELECT ?,?,?,?,?,? WHERE changes()=1 ON CONFLICT(id) DO UPDATE SET display_kind=excluded.display_kind,
    theme=excluded.theme,variant_id=excluded.variant_id,revision=excluded.revision,
    jpeg=CASE WHEN ? THEN excluded.jpeg ELSE portal_campaign_designs.jpeg END`,
    id,b.kind,b.theme,variant,uuid(),b.image??null,Number(b.image!==undefined)),
   query(`INSERT INTO portal_campaign_schedule(id,start_date,end_date)
     SELECT ?,?,? WHERE changes()=1 AND ?=1 ON CONFLICT(id) DO UPDATE SET
     start_date=excluded.start_date,end_date=excluded.end_date`,
     id,b.startDate??null,b.endDate??null,Number(b.startDate!==undefined||b.endDate!==undefined))]);
  return result.meta.changes?ok({id}):error("CAMPAIGN_CONFLICT",409,h);
 }
 if(req.method==="DELETE"&&key==="addresses"&&buyer&&idOK(b.id))
  return change("DELETE FROM portal_addresses WHERE id=? AND user_id=?",b.id,a.id);
 if(admin&&["rates","discounts","commissions"].includes(key)){
  if(!idOK(b.id))return bad();
  if(key!=="discounts"&&!await query("SELECT 1 FROM account_super_admin WHERE user_id=?",a.id).first())return denied();
  const table={rates:"portal_rates",discounts:"portal_discounts",commissions:"portal_commission_rules"}[key];
  if(req.method==="DELETE")return change("DELETE FROM "+table+" WHERE id=?",b.id);
  if(req.method!=="POST")return bad();
  if(key==="rates"){
   if(!/^[1-9]\d{5}$/.test(b.id))return bad();
   const split=b.packing!==undefined||b.courier!==undefined;
   if(split&&(!integer(b.packing,0,10000000)||!integer(b.courier,0,10000000)))return bad();
   const fee=split?b.packing+b.courier:b.fee;
   if(!integer(fee,0,10000000))return bad();
   await db.batch([
    query("INSERT INTO portal_rates VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET fee=excluded.fee,actor=excluded.actor",b.id,fee,a.id),
    split?query("INSERT INTO portal_rate_parts VALUES(?,?,?) ON CONFLICT(pin) DO UPDATE SET packing=excluded.packing,courier=excluded.courier",b.id,b.packing,b.courier)
         :query("DELETE FROM portal_rate_parts WHERE pin=?",b.id)
   ]);
   return ok({id:b.id,fee});
  }
  if(key==="discounts"&&integer(b.percent,1,99))
   return change(`INSERT INTO portal_discounts SELECT v.id,?,? FROM product_variants v JOIN products p ON p.id=v.product_id
     WHERE v.id=? AND p.ownership_type='kpm' AND v.is_active=1 AND v.price_minor>0
     ON CONFLICT(id) DO UPDATE SET percent=excluded.percent,actor=excluded.actor`,b.percent,a.id,b.id);
  if(key==="commissions"&&integer(b.percent,0,100))
   return change("INSERT INTO portal_commission_rules SELECT id,?,? FROM partner_profiles WHERE id=? AND approval_status='approved' ON CONFLICT(id) DO UPDATE SET percent=excluded.percent,actor=excluded.actor",b.percent,a.id,b.id);
  return bad();
 }
 if(req.method!=="POST")return bad();
 if(key==="addresses"&&buyer){
  const details=address(b);if(!details)return bad();
  if(b.id)return change("UPDATE portal_addresses SET details=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?",JSON.stringify(details),b.id,a.id);
  return change("INSERT INTO portal_addresses(id,user_id,details) SELECT ?,?,? WHERE (SELECT count(*) FROM portal_addresses WHERE user_id=?)<20",uuid(),a.id,JSON.stringify(details),a.id);
 }
 if(key==="business"&&seller&&valid(b.type,80))
  return change("UPDATE partner_profiles SET business_type=? WHERE id=?",b.type,a.partner_id);
 if(key==="listings"&&seller){
  if(!valid(b.name,100)||!valid(b.description,1500)||!integer(b.price,1,1000000000)||!integer(b.quantity,0,1000000))return bad();
  const product=uuid(),variant=uuid();
  await db.batch([
   query("INSERT INTO products(id,partner_id,name,description,status,ownership_type) VALUES(?,?,?,?,'pending_review','partner')",product,a.partner_id,b.name,b.description),
   query("INSERT INTO product_variants(id,product_id,price_minor) VALUES(?,?,?)",variant,product,b.price),
   query("INSERT INTO inventory(variant_id,quantity) VALUES(?,?)",variant,b.quantity)
  ]);
  return ok({id:product});
 }
 if(key==="campaigns"&&!buyer&&!b.id){
  if(!valid(b.title,90)||!valid(b.description,350)||!["offer","banner"].includes(b.kind))return bad();
  return change("INSERT INTO portal_campaigns(id,owner,partner_id,kind,title,description,status) VALUES(?,?,?,?,?,?,?)",uuid(),a.id,a.partner_id||null,b.kind,b.title,b.description,admin?"published":"pending");
 }
 if(!idOK(b.id))return bad();
 if(key==="campaigns"&&admin&&["published","archived"].includes(b.status))
  return change("UPDATE portal_campaigns SET status=? WHERE id=?",b.status,b.id);
 if(key==="listings"&&admin&&["published","rejected"].includes(b.status))
  return change("UPDATE products SET status=? WHERE id=? AND ownership_type='partner' AND status='pending_review'",b.status,b.id);
 if(key==="reviews"&&admin&&["approved","rejected"].includes(b.status))
  return change("UPDATE reviews SET moderation_status=? WHERE id=? AND moderation_status=?",b.status,b.id,b.previous??'pending');
 if(key==="reviews"&&buyer&&integer(b.rating,1,5)&&valid(b.body,1000)){
  const photos=b.photos===undefined?[]:b.photos;
  if(!Array.isArray(photos)||photos.length>3)return bad();
  for(const data of photos){
   if(typeof data!=='string'||data.length>320000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(data))return bad();
   try{
    const raw=atob(data);
    if(raw.length<100||!raw.endsWith("\xff\xd9")||!raw.includes("\xff\xda"))return bad();
   }catch{return bad()}
  }
  const id=uuid();
  const [created]=await db.batch([
   query(`INSERT INTO reviews(id,order_item_id,customer_id,rating,body,moderation_status)
    SELECT ?,i.id,?,?,?,'pending' FROM order_items i JOIN orders o ON o.id=i.order_id
    WHERE i.id=? AND o.customer_id=? AND o.status='delivered'
    AND NOT EXISTS(SELECT 1 FROM reviews WHERE order_item_id=i.id)`,id,a.id,b.rating,b.body.trim(),b.id,a.id),
   ...photos.map((data,index)=>query("INSERT INTO review_photos SELECT id,?,? FROM reviews WHERE id=?",index,data,id))
  ]);
  return created.meta.changes?ok({id}):error("CONFLICT",409,h);
 }
 if(key==="payment"&&buyer&&valid(b.reference,32)&&/^[A-Za-z0-9]{8,32}$/.test(b.reference)){
  const choice=await query("SELECT method FROM portal_order_options WHERE order_id=?",b.id).first();
  if(choice?.method==='cod'||choice?.method!=='bank'&&!payReady)return denied();
  return change(`INSERT INTO payment_claims(id,order_id,customer_id,reference,amount_minor,status,created_at,updated_at)
   SELECT ?,id,customer_id,?,total_minor,'pending',unixepoch(),unixepoch() FROM orders WHERE id=? AND status='accepted' AND customer_id=? AND total_minor>0
   ON CONFLICT(order_id) DO UPDATE SET reference=excluded.reference,status='pending',verified_by=NULL,note=NULL,updated_at=unixepoch()
   WHERE payment_claims.status='rejected'`,uuid(),b.reference.toUpperCase(),b.id,a.id);
 }
 if(key==="payment"&&admin&&["verified","rejected"].includes(b.status)&&valid(b.reference,32)){
  const decision=uuid();
  const [written]=await db.batch([
   query(`INSERT INTO payment_claim_decisions(id,claim_id,admin_id,decision,note,created_at)
   SELECT ?,id,?,?,?,unixepoch() FROM payment_claims WHERE order_id=? AND status='pending' AND reference=?`,decision,a.id,b.status,b.reference,b.id,b.reference),
   query("UPDATE payments SET provider='bank_transfer' WHERE id=? AND EXISTS(SELECT 1 FROM portal_order_options WHERE order_id=payments.order_id AND method='bank')",decision),
   query(`INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status)
    SELECT ?,c.order_id,d.admin_id,'accepted','cancelled' FROM payment_claim_decisions d
    JOIN payment_claims c ON c.id=d.claim_id WHERE d.id=? AND d.decision='rejected'
    AND EXISTS(SELECT 1 FROM portal_order_options WHERE order_id=c.order_id AND method='upi')
    AND EXISTS(SELECT 1 FROM commerce_order_reviews WHERE order_id=c.order_id AND actor_id=c.customer_id AND to_status='accepted')`,uuid(),decision)
  ]);
  return written.meta.changes?ok({id:decision}):error("CONFLICT",409,h);
 }
 // Each workflow decision is checked against the current order state and
 // recorded in the same transaction as its supporting evidence.
 if(key==="returns"&&(buyer||admin)){
  const before={return_requested:"delivered",returned:"return_requested",delivered:"return_requested",refunded:"returned"}[b.status];
  if(typeof before!=="string"||!valid(b.note,500)||(b.status==="return_requested")!==buyer)return bad();
  const refund=b.status==="refunded";
  if(refund&&(!/^[A-Za-z0-9_-]{8,48}$/.test(b.note)||!await query("SELECT 1 FROM account_super_admin WHERE user_id=?",a.id).first()))return denied();
  const event=uuid();
  const writes=[query(`INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status)
   SELECT ?,id,?,status,? FROM orders WHERE id=? AND status=?
    ${buyer?"AND customer_id=? AND NOT EXISTS(SELECT 1 FROM portal_returns WHERE order_id=orders.id)":""}
    ${refund?`AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id=orders.id AND p.status='verified' AND p.amount_minor=orders.total_minor
      AND NOT EXISTS(SELECT 1 FROM refunds r WHERE r.payment_id=p.id))
      AND NOT EXISTS(SELECT 1 FROM refunds WHERE provider_reference=?)`:""}`,event,a.id,b.status,b.id,before,...(buyer?[a.id]:refund?[b.note]:[]))];
  if(buyer)writes.push(query("INSERT INTO portal_returns(order_id,reason) SELECT order_id,? FROM commerce_order_reviews WHERE id=?",b.note,event));
  else if(refund)writes.push(query(`INSERT INTO refunds(id,payment_id,amount_minor,status,provider_reference)
   SELECT ?,p.id,p.amount_minor,'refunded',? FROM payments p JOIN commerce_order_reviews r ON r.order_id=p.order_id JOIN orders o ON o.id=p.order_id
   WHERE r.id=? AND p.status='verified' AND p.amount_minor=o.total_minor AND NOT EXISTS(SELECT 1 FROM refunds WHERE payment_id=p.id) LIMIT 1`,uuid(),b.note,event));
  else writes.push(query("UPDATE portal_returns SET decision_note=? WHERE order_id=(SELECT order_id FROM commerce_order_reviews WHERE id=?)",b.note,event));
  const result=await db.batch(writes);
  return result[0].meta.changes?ok({id:b.id}):error("CONFLICT",409,h);
 }
 if(key==="rewards"&&admin&&integer(b.points,-100000,100000)&&b.points&&valid(b.reason,160)&&idOK(b.key)){
  if(!await query("SELECT 1 FROM account_super_admin WHERE user_id=?",a.id).first())return denied();
  const event=uuid();
  const writes=[
   query(`INSERT INTO loyalty_transactions(id,customer_id,points_delta,reason,reference_id)
    SELECT ?,u.id,?,?,? FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON ur.role_id=r.id
    WHERE u.id=? AND u.status='active' AND r.code='customer'
    AND NOT EXISTS(SELECT 1 FROM loyalty_transactions WHERE reference_id=?)
    AND (? > 0 OR coalesce((SELECT points_balance FROM loyalty_accounts WHERE customer_id=u.id),0)+?>=0)`,event,b.points,b.reason,b.key,b.id,b.key,b.points,b.points),
   query(`INSERT INTO loyalty_accounts(customer_id,points_balance) SELECT customer_id,points_delta FROM loyalty_transactions WHERE id=?
    ON CONFLICT(customer_id) DO UPDATE SET points_balance=points_balance+excluded.points_balance`,event),
   query("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,'points_adjusted','customer',customer_id FROM loyalty_transactions WHERE id=?",uuid(),a.id,event)
  ];
  const result=await db.batch(writes);
  return result[0].meta.changes?ok({id:b.id}):error("CONFLICT",409,h);
 }
 if(key==="dispatch"&&admin){
  const from={packed:"accepted",shipped:"packed",delivered:"shipped"}[b.status];
  if(typeof from!=="string"||b.status==="shipped"&&(!valid(b.provider,80)||!valid(b.tracking,100)))return bad();
  const event=uuid(),writes=[query(`INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status)
   SELECT ?,o.id,?,o.status,? FROM orders o LEFT JOIN payment_claims c ON c.order_id=o.id
   LEFT JOIN portal_order_options opts ON opts.order_id=o.id WHERE o.id=? AND o.status=? AND
   CASE WHEN opts.method='cod' THEN o.status!='shipped' OR ?=1 ELSE c.status='verified' AND c.amount_minor=o.total_minor END`,event,a.id,b.status,b.id,from,Number(b.collected===true))];
  if(b.status==='delivered')writes.push(query(`INSERT INTO payments(id,order_id,provider,provider_reference,amount_minor,status,verified_at)
   SELECT r.id,o.id,'cod',r.id,o.total_minor,'verified',CURRENT_TIMESTAMP FROM commerce_order_reviews r
   JOIN orders o ON o.id=r.order_id JOIN portal_order_options opts ON opts.order_id=o.id WHERE r.id=? AND opts.method='cod'`,event));
  if(b.status==="shipped")writes.push(query("INSERT INTO shipments(id,order_id,provider,tracking_number,status,delivery_mode) SELECT ?,order_id,?,?,'shipped','kpm' FROM commerce_order_reviews WHERE id=?",uuid(),b.provider,b.tracking,event));
  if(b.status==="delivered")writes.push(query("UPDATE shipments SET status='delivered' WHERE order_id=(SELECT order_id FROM commerce_order_reviews WHERE id=?)",event));
  const result=await db.batch(writes);
  return result[0].meta.changes?ok({id:b.id}):error("CONFLICT",409,h);
 }
 return denied();
}

// This callback never creates an order, sends a message or stores inbound content.
async function whatsappWebhook(req,env,url){
 const reject=status=>new Response(null,{status});
 const secret=env.WHATSAPP_APP_SECRET,token=env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,phone=env.WHATSAPP_PHONE_ID;
 if(!secret||!token||!phone)return reject(503);
 if(req.method==="GET"){
  const q=url.searchParams,challenge=q.get("hub.challenge");
  if(q.get("hub.mode")!=="subscribe"||q.get("hub.verify_token")!==token||!challenge||challenge.length>256)return reject(403);
  return new Response(challenge,{headers:{"content-type":"text/plain","cache-control":"no-store","x-content-type-options":"nosniff"}});
 }
 if(req.method!=="POST"||!req.body)return reject(405);
 const signature=/^sha256=([a-f0-9]{64})$/i.exec(req.headers.get("x-hub-signature-256")||"");
 if(!signature)return reject(403);
 const reader=req.body.getReader(),bytes=new Uint8Array(1024*1024);
 let size=0;
 for(;;){
  const {done,value}=await reader.read();if(done)break;
  if(size+value.length>bytes.length){await reader.cancel();return reject(413)}
  bytes.set(value,size);size+=value.length;
 }
 const raw=bytes.subarray(0,size);
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const mac=Uint8Array.from(signature[1].match(/../g),v=>parseInt(v,16));
 if(!await crypto.subtle.verify("HMAC",key,mac,raw))return reject(403);
 let payload;
 try{payload=JSON.parse(new TextDecoder().decode(raw))}catch{return reject(400)}
 if(payload?.object!=="whatsapp_business_account"||!Array.isArray(payload.entry))return reject(400);
 const updates=[];
 for(const entry of payload.entry)for(const change of entry.changes||[]){
  if(change.field!=="messages"||change.value?.metadata?.phone_number_id!==phone)continue;
  for(const event of change.value.statuses||[]){
   if(typeof event.id!=="string"||!["sent","delivered","read","failed"].includes(event.status))continue;
   updates.push(env.DB.prepare(`UPDATE whatsapp_events SET status=? WHERE provider_message_id=? AND
    (status IN ('pending','queued','accepted') OR (status='sent' AND ? IN ('delivered','failed','read')) OR
    (status='delivered' AND ?='read'))`).bind(event.status,event.id,event.status,event.status));
  }
 }
 if(updates.length)await env.DB.batch(updates);
 return new Response("OK");
}
