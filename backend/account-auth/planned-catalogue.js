// Isolated, discovery-only listings. They never have prices, inventory or variant IDs.
const json=(value,status,headers)=>Response.json(value,{status,headers:{...headers,"cache-control":"no-store"}});
const error=(name,status,headers)=>json({error:name},status,headers);
const enabled=env=>env.COMMERCE_PLANNED_CATALOGUE_ENABLED==="true";
const idOK=id=>typeof id==="string"&&/^planned-[a-f0-9-]{36}$/.test(id);
const categoryOK=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id);
const revisionOK=id=>typeof id==="string"&&/^[a-f0-9-]{36}$/.test(id);
const limit=url=>Math.min(100,Math.max(1,Math.floor(Number(url.searchParams.get('limit'))||100)));
const offset=url=>Math.min(100000,Math.max(0,Math.floor(Number(url.searchParams.get('page'))||1)-1))*limit(url);
const visible="p.status='listed' AND c.is_active=1 AND NOT EXISTS (SELECT 1 FROM products x WHERE x.category_id=p.category_id AND x.name=p.name COLLATE NOCASE AND x.status='published' AND EXISTS(SELECT 1 FROM product_variants v WHERE v.product_id=x.id AND v.is_active=1) AND ((x.ownership_type='kpm' AND x.partner_id IS NULL) OR (x.ownership_type='partner' AND EXISTS(SELECT 1 FROM partner_profiles s WHERE s.id=x.partner_id AND s.approval_status='approved'))))";
export async function publicPlanned(req,env,h){
 const url=new URL(req.url),db=env.DB;
 if(!enabled(env))return url.pathname==="/api/planned-products"?json({data:[]},200,h):error("NOT_FOUND",404,h);
 if(!db)return error("PLANNED_UNAVAILABLE",503,h);
 try{
  const image=/^\/api\/planned-products\/(planned-[a-f0-9-]{36})\/image$/.exec(url.pathname);
  if(image){
   const rev=url.searchParams.get("v");
   if(!revisionOK(rev))return error("NOT_FOUND",404,h);
   const row=await db.prepare("SELECT p.jpeg FROM planned_catalogue_items p JOIN categories c ON c.id=p.category_id WHERE "+visible+" AND p.id=? AND p.revision=? AND p.jpeg IS NOT NULL").bind(image[1],rev).first();
   return row?new Response(Uint8Array.from(atob(row.jpeg),c=>c.charCodeAt(0)),{headers:{...h,"Content-Type":"image/jpeg","X-Content-Type-Options":"nosniff","Cache-Control":"no-store"}}):error("NOT_FOUND",404,h);
  }
  if(url.pathname!=="/api/planned-products")return error("NOT_FOUND",404,h);
  const rows=await db.prepare("SELECT p.id,p.name,p.description,p.category_id categoryId,c.name categoryName,CASE WHEN p.jpeg IS NOT NULL THEN p.revision END imageRevision FROM planned_catalogue_items p JOIN categories c ON c.id=p.category_id WHERE "+visible+" ORDER BY p.name COLLATE NOCASE,p.id LIMIT ? OFFSET ?").bind(limit(url),offset(url)).all();
  return json({data:rows.results.map(row=>({...row,availability:"not_yet_available",priceMinor:null,stockQuantity:null}))},200,h);
 }catch{return error("PLANNED_UNAVAILABLE",503,h)}
}
function clean(s,max,required=false){
 return typeof s==="string"&&s.length<=max&&(!required||s.trim())?s.trim():null;
}
function imageOK(s){
 if(s===null)return true;
 if(typeof s!=="string"||s.length>320000||!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(s))return false;
 try{return atob(s).endsWith("\xff\xd9")}catch{return false}
}
async function readBody(req){
 if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json"||!req.body)return null;
 const reader=req.body.getReader(),decoder=new TextDecoder();let size=0,data="";
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>325000){await reader.cancel();return null}data+=decoder.decode(value,{stream:true})}data+=decoder.decode();const obj=JSON.parse(data);return obj&&typeof obj==="object"&&!Array.isArray(obj)?obj:null}catch{return null}finally{reader.releaseLock()}
}
export async function adminPlanned(req,env,a,path,h,rights){
 // Caller has passed existing Products module permissions; enforce role here too.
 if(a.role!=="admin"||(rights&&rights.products!=="full"))return error("FORBIDDEN",403,h);
 if(!enabled(env))return error("PLANNED_DISABLED",503,h);
 const db=env.DB,m=req.method,url=new URL(req.url);
 const match=/^\/planned(?:\/(planned-[a-f0-9-]{36}))?$/.exec(path);
 if(!match)return error("NOT_FOUND",404,h);
 const id=match[1];
 if(m==="GET"&&!id){
  const rows=await db.prepare("SELECT p.id,p.category_id category,p.name,p.description,p.status,p.revision,CASE WHEN p.jpeg IS NOT NULL THEN 1 ELSE 0 END hasImage FROM planned_catalogue_items p ORDER BY p.name COLLATE NOCASE,p.id LIMIT ? OFFSET ?").bind(limit(url),offset(url)).all();
  return json({data:rows.results},200,h);
 }
 if(m==="GET"&&id){
  const row=await db.prepare("SELECT id,category_id category,name,description,status,jpeg,revision FROM planned_catalogue_items WHERE id=?").bind(id).first();
  return row?json({data:row},200,h):error("NOT_FOUND",404,h);
 }
 if(!(m==="POST"&&!id||m==="PATCH"&&idOK(id)))return error("METHOD_NOT_ALLOWED",405,h);
 const b=await readBody(req);
 if(!b||Object.keys(b).some(k=>!["category","name","description","status","image","revision"].includes(k)))return error("INVALID_PLANNED_INPUT",400,h);
 const name=clean(b.name,120,true),description=clean(b.description,2000);
 if(!name||description===null||!categoryOK(b.category)||!["draft","listed","hidden"].includes(b.status)||("image" in b&&!imageOK(b.image))||(id&&!revisionOK(b.revision)))return error("INVALID_PLANNED_INPUT",400,h);
 const next=id||"planned-"+crypto.randomUUID(),rev=crypto.randomUUID(),event=crypto.randomUUID();
 const audit=db.prepare("INSERT INTO audit_logs(id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,?,?,? WHERE changes()=1").bind(event,a.id,id?"planned_listing_edited":"planned_listing_created","planned_catalogue_item",next);
 try{
  // Drafts/listings are intentionally isolated. Never modify a product, variant or inventory row.
  const write=id?
   db.prepare("UPDATE planned_catalogue_items SET category_id=?,name=?,description=?,status=?,jpeg=CASE WHEN ?=1 THEN ? ELSE jpeg END,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND revision=? AND EXISTS (SELECT 1 FROM categories WHERE id=? AND is_active=1) RETURNING id").bind(b.category,name,description,b.status,Number("image" in b),b.image??null,rev,id,b.revision,b.category):
   db.prepare("INSERT INTO planned_catalogue_items(id,category_id,name,description,status,jpeg,revision) SELECT ?,id,?,?,?,?,? FROM categories WHERE id=? AND is_active=1 RETURNING id").bind(next,name,description,b.status,b.image??null,rev,b.category);
  const [result]=await db.batch([write,audit]);
  return result.results.length?json({id:next,revision:rev,status:b.status},id?200:201,h):error("PLANNED_CONFLICT",409,h);
 }catch(e){if(/constraint failed/i.test(String(e)))return error("PLANNED_CONFLICT",409,h);throw e}
}
