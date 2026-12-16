const json=(data,status,headers)=>Response.json(data,{status,headers:{"cache-control":"no-store",...headers}});
const error=(code,status,headers)=>json({error:code},status,headers);
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
const now=()=>Math.floor(Date.now()/1000);
const idOK=s=>typeof s==="string" && /^[A-Za-z0-9_-]{1,100}$/.test(s);
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const limitOf=url=>{const n=Number(url.searchParams.get("limit")||30);return integer(n,1,100)?n:30};
async function body(req,maxBytes=8192){
 if(!req.headers.get("content-type")?.split(";")[0].trim().toLowerCase().match(/^application\/json$/)||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();let bytes=0,text="";
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>maxBytes){await reader.cancel();return null;}text+=decoder.decode(value,{stream:true});}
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
    sql("SELECT c.id,c.name,c.is_active active,(SELECT count(*) FROM products WHERE category_id=c.id) used FROM categories c ORDER BY c.name COLLATE NOCASE").all(),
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
 const b=m==="DELETE"?{}:await body(req,cat?8192:2100000);
 if(!b)return bad();
 try{
   let change;
   if((!key&&m==="POST")||(editing&&b.active===undefined)){
     const name=clean(b.name,cat?60:120);
     if(!name)return bad();
     if(cat){
       if(editing){
         if(!clean(b.previousName,60))return bad();
         const [updated]=await db.batch([
           sql("UPDATE categories SET name=? WHERE id=? AND name=? AND NOT EXISTS(SELECT 1 FROM categories WHERE id<>? AND name=? COLLATE NOCASE) RETURNING id",name,id,b.previousName,id,name),
           audit("category_edited",type,id)
         ]);
         return updated.results.length?ok({id,name}):error("CATEGORY_CONFLICT",409,h);
       }
       change=sql("INSERT INTO categories(id,name) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM categories WHERE name=? COLLATE NOCASE) RETURNING id",id,name,name);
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

async function monitor(db,a,url,h){
 if(a.role!=="admin")return error("FORBIDDEN",403,h);
 const param=k=>url.searchParams.get(k),from=param("from"),to=param("to"),after=param("after")||"";
 const day=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 if(!day(from)||!day(to)||from>to||after.length>160)return error("INVALID_PERIOD",400,h);
 // Order dates are stored in UTC. The end of the IST reporting period is inclusive.
 const rows=await db.prepare(`SELECT o.id,date(o.created_at,'+330 minutes') AS day,o.status,o.currency,o.total_minor AS amount,
   coalesce(nullif(trim(ac.full_name),''),ac.username,'Unavailable') customer,
   (SELECT json_group_array(json_object('tracking',s.tracking_number,'status',s.status))
      FROM shipments s WHERE s.order_id=o.id) shipments,
   (SELECT json_group_array(json_object('id',r.id,'amount',r.amount_minor,'status',r.status))
      FROM payments p JOIN refunds r ON r.payment_id=p.id WHERE p.order_id=o.id) refunds
   FROM orders o LEFT JOIN account_credentials ac ON ac.user_id=o.customer_id
   WHERE o.id>? AND datetime(o.created_at)>=datetime(?,'-330 minutes')
     AND datetime(o.created_at)<datetime(?,'+1 day','-330 minutes')
   ORDER BY o.id LIMIT 201`).bind(after,from,to).all();
 const items=rows.results.slice(0,200).map(x=>({...x,shipments:JSON.parse(x.shipments),refunds:JSON.parse(x.refunds)}));
 let catalogue;
 if(!after)catalogue=await db.prepare(`SELECT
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
 const photo=/^\/api\/commerce\/photos\/([A-Za-z0-9_-]{1,100})\/([0-5])$/.exec(new URL(req.url).pathname);
 if(photo&&req.method==="GET"){
   const img=await env.DB.prepare(`SELECT f.jpeg FROM kpm_product_photos f JOIN products p ON p.id=f.product_id JOIN categories c ON c.id=p.category_id
     WHERE p.status='published' AND p.ownership_type='kpm' AND p.partner_id IS NULL AND c.is_active=1 AND f.product_id=? AND f.position=?`).bind(photo[1],Number(photo[2])).first();
   return img?new Response(Uint8Array.from(atob(img.jpeg),c=>c.charCodeAt(0)),{headers:{...headers,"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff","Cache-Control":"no-store"}}):error("NOT_FOUND",404,headers);
 }
 const a=await actor(req,env);if(!a)return error("UNAUTHORIZED",401,headers);
 const url=new URL(req.url),p=url.pathname,m=req.method,db=env.DB;
 if(p==="/api/commerce/monitor"&&m==="GET")return await monitor(db,a,url,headers);
 if(p.startsWith("/api/commerce/catalogue"))return await catalogue(req,db,a,p.slice("/api/commerce/catalogue".length),headers);
 if(p==="/api/commerce/inventory"&&m==="GET")return await listInventory(db,a,url,headers);
 if(p==="/api/commerce/inventory"&&m==="PATCH")return await adjust(req,db,a,headers);
 if(p==="/api/commerce/orders"&&m==="GET")return await orders(db,a,url,headers);
 if(p==="/api/commerce/orders"&&m==="POST")return await requestOrder(req,db,a,headers);
 const match=/^\/api\/commerce\/orders\/([A-Za-z0-9_-]{1,100})$/.exec(p);
 if(match&&m==="PATCH")return await review(req,db,a,match[1],headers);
 return error("NOT_FOUND",404,headers);
 }catch(e){if(String(e).includes("PAYMENT_REVIEW_REQUIRED"))return error("PAYMENT_REVIEW_REQUIRED",409,headers);return error("COMMERCE_UNAVAILABLE",503,headers);}
}

