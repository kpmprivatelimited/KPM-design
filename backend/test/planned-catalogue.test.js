import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import worker from "../src/index.js";
import {setup} from "../fixtures/commerce.mjs";

async function fixture(){
 const f=await setup();
 f.db.exec(readFileSync(new URL("../migrations/0021_planned_catalogue_items.sql",import.meta.url),"utf8"));
 f.db.exec("INSERT INTO categories(id,name,is_active) VALUES('test-category','Synthetic category',1),('inactive-category','Inactive category',0)");
 f.db.exec("UPDATE products SET category_id='test-category' WHERE id='own'");
 const get=path=>worker.fetch(new Request("https://kpm.test/api/"+path),f.env);
 return {...f,get};
}
const path="/catalogue/planned";
const details={name:"Synthetic rice type",category:"test-category",description:"Illustrative example",status:"draft"};
const testImage="/9j/2Q==";
test("planned catalogue is off by default; enabled discovery data contains no stock, price or variant and cannot order",async()=>{
 const s=await fixture();
 try{
  const original=await (await s.get("products?category=test-category")).json();
  assert.equal(original.data.length,1);
  assert.deepEqual((await (await s.get("planned-products")).json()).data,[]);
  assert.equal((await s.call(path,"admin","POST",details)).status,503);
  s.env.COMMERCE_PLANNED_CATALOGUE_ENABLED="true";
  for(const who of [null,"customer","partner","noMFA"]){
   assert.ok([401,403].includes((await s.call(path,who,"POST",details)).status));
  }
  assert.equal((await s.call(path,"admin","POST",{...details,price:1})).status,400);
  assert.equal((await s.call(path,"admin","POST",{...details,stock:0})).status,400);
  assert.equal((await s.call(path,"admin","POST",{...details,category:"inactive-category"})).status,409);
  const result=await s.call(path,"admin","POST",details);
  assert.equal(result.status,201);
  const row=await result.json();
  assert.match(row.id,/^planned-/);
  assert.deepEqual((await (await s.get("planned-products")).json()).data,[]);
  assert.equal((await s.call(path+"/"+row.id,"admin","PATCH",{...details,status:"listed",revision:row.revision})).status,200);
  const pub=await(await s.get("planned-products")).json();
  assert.equal(pub.data.length,1);
  const planned=pub.data[0];
  assert.equal(planned.priceMinor,null);
  assert.equal(planned.stockQuantity,null);
  assert.equal(planned.availability,"not_yet_available");
  assert.equal(planned.variantId,undefined);
  assert.equal(planned.jpeg,undefined);
  assert.equal(s.db.prepare("SELECT count(*) n FROM product_variants WHERE id=?").get(row.id).n,0);
  assert.equal((await s.request("request-planned-unique",[{variantId:row.id,quantity:1}])).status,409);
  assert.equal((await s.request("request-planned-mixed-unique",[{variantId:"v3",quantity:1},{variantId:row.id,quantity:1}])).status,409);
  assert.equal(s.qty("v3"),4);
  assert.equal(s.db.prepare("SELECT count(*) n FROM orders").get().n,0);
  assert.deepEqual(await(await s.get("products?category=test-category")).json(),original);
  s.env.COMMERCE_PLANNED_CATALOGUE_ENABLED="false";
  assert.deepEqual((await(await s.get("planned-products")).json()).data,[]);
 }finally{s.db.close()}
});
test("reference image replacement, stale update, visibility, category and actual-live matching protections",async()=>{
 const s=await fixture();s.env.COMMERCE_PLANNED_CATALOGUE_ENABLED="true";
 try{
  const body={...details,status:"listed",image:testImage};
  const bad=await s.call(path,"admin","POST",{...body,image:"not-image"});
  assert.equal(bad.status,400);
  const result=await s.call(path,"admin","POST",body);
  assert.equal(result.status,201);const {id,revision}=await result.json();
  const photo=rev=>s.get("planned-products/"+id+"/image?v="+rev);
  const first=await photo(revision);assert.equal(first.status,200);assert.equal(first.headers.get("content-type"),"image/jpeg");
  assert.equal(Buffer.from(await first.arrayBuffer()).toString("base64"),testImage);
  assert.equal((await s.call(path,"admin","POST",body)).status,409);
  const edit={...details,status:"listed",image:testImage,revision};
  const replacement=await s.call(path+"/"+id,"admin","PATCH",edit);
  assert.equal(replacement.status,200);const next=(await replacement.json()).revision;
  assert.notEqual(next,revision);assert.equal((await photo(revision)).status,404);
  assert.equal((await photo(next)).status,200);
  assert.equal((await s.call(path+"/"+id,"admin","PATCH",edit)).status,409);
  s.db.prepare("UPDATE categories SET is_active=0 WHERE id=?").run(details.category);
  assert.deepEqual((await(await s.get("planned-products")).json()).data,[]);
  assert.equal((await photo(next)).status,404);
  s.db.prepare("UPDATE categories SET is_active=1 WHERE id=?").run(details.category);
  const match=await s.call(path+"/"+id,"admin","PATCH",{...details,name:"Own",status:"listed",revision:next});
  assert.equal(match.status,200);
  assert.equal((await(await s.get("products?category=test-category")).json()).data.length,1);
  assert.deepEqual((await(await s.get("planned-products")).json()).data,[]);
  const hide=await s.call(path+"/"+id,"admin","PATCH",{...details,status:"hidden",image:null,revision:(await match.json()).revision});
  assert.equal(hide.status,200);
  const row=(await(await s.call(path+"/"+id,"admin")).json()).data;
  assert.equal(row.jpeg,null);assert.equal(row.status,"hidden");
  assert.ok(s.db.prepare("SELECT count(*) n FROM audit_logs WHERE entity_type='planned_catalogue_item'").get().n>=3);
 }finally{s.db.close()}
});
test("view-only and denied Products administrators cannot edit planned assortment",async()=>{
 const s=await fixture();s.env.COMMERCE_PLANNED_CATALOGUE_ENABLED="true";
 try{
  for(const access of ["view","none"]){
   s.db.prepare("INSERT INTO admin_module_access(user_id,rights) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET rights=excluded.rights").run("admin",JSON.stringify({products:access}));
   assert.equal((await s.call(path,"admin","POST",details)).status,403);
   assert.equal((await s.call(path,"admin")).status,403);
  }
  assert.equal(s.db.prepare("SELECT count(*) n FROM planned_catalogue_items").get().n,0);
 }finally{s.db.close()}
});
