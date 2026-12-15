import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import worker from "../src/index.js";
let DatabaseSync;
try{({DatabaseSync}=await import("node:sqlite"));}catch{}
const cases=DatabaseSync?test:test.skip;
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
async function setup(){
 const db=new DatabaseSync(":memory:");
 for(const file of ["0001_initial.sql","0002_marketplace_categories.sql","0003_customer_auth.sql","0004_email_quota.sql","0005_commerce_requests.sql"])db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 const token={customer:"1".repeat(64),other:"2".repeat(64),admin:"3".repeat(64),partner:"4".repeat(64),second:"5".repeat(64),noMFA:"6".repeat(64)};
 const tm=Math.floor(Date.now()/1000);
 for(const [name,role] of Object.entries({customer:"customer",other:"customer",admin:"admin",partner:"partner",second:"partner",noMFA:"admin"})){
 db.prepare("INSERT INTO users(id,email,password_hash,status) VALUES(?,?,?,'active')").run(name,name+"@example.test","test");
 db.prepare("INSERT INTO user_roles(user_id,role_id) SELECT ?,id FROM roles WHERE code=?").run(name,role);
 if(role==="customer")db.prepare("INSERT INTO auth_sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)").run(await hash(token[name]),name,tm,tm+3600);
 else db.prepare("INSERT INTO commerce_staff_sessions(token_hash,user_id,role,mfa_verified_at,expires_at) VALUES(?,?,?,?,?)").run(await hash(token[name]),name,role,name==="noMFA"?0:tm,tm+3600);
 }
 db.exec("INSERT INTO partner_profiles(id,user_id,legal_name,display_name,approval_status) VALUES('p1','partner','One','One','approved'),('p2','second','Two','Two','approved'); INSERT INTO products(id,partner_id,name,status,ownership_type) VALUES('one','p1','One','published','partner'),('two','p2','Two','published','partner'),('own',NULL,'Own','published','kpm'); INSERT INTO product_variants(id,product_id,price_minor) VALUES('v1','one',500),('v2','two',700),('v3','own',900); INSERT INTO inventory(variant_id,quantity) VALUES('v1',5),('v2',3),('v3',4);");
 const env={COMMERCE_ENABLED:"true",AUTH_ENABLED:"true",STAFF_AUTH_ENABLED:"true",DB:{prepare(sql){const make=(args=[])=>({bind(...v){return make(v)},async first(){return db.prepare(sql).get(...args)||null},async run(){const r=db.prepare(sql).run(...args);return{success:true,meta:{changes:r.changes}}},async all(){return{results:db.prepare(sql).all(...args)}}});return make();},async batch(statements){db.exec("BEGIN");try{const output=[];for(const statement of statements)output.push(await statement.run());db.exec("COMMIT");return output;}catch(e){db.exec("ROLLBACK");throw e;}}}};
 const call=(path,who,method="GET",payload)=>worker.fetch(new Request("https://kpm.test/api/commerce"+path,{method,headers:{"content-type":"application/json",...(who?{authorization:"Bearer "+token[who]}:{})},...(payload?{body:JSON.stringify(payload)}:{})}),env);
 const request=(key,items)=>call("/orders","customer","POST",{requestKey:key,items});
 const qty=v=>db.prepare("SELECT quantity FROM inventory WHERE variant_id=?").get(v).quantity;
 return{db,env,call,request,qty};
}
cases("requests calculate server price, reserve stock, replay idempotently and release exactly once",async()=>{
 const s=await setup();try{
 const items=[{variantId:"v1",quantity:2},{variantId:"v2",quantity:1}];
 const r=await s.request("order-request-123456",items);assert.equal(r.status,201);const o=await r.json();assert.equal(o.totalMinor,1700);assert.equal(s.qty("v1"),3);assert.equal(s.qty("v2"),2);
 assert.equal((await s.request("order-request-123456",items)).status,200);assert.equal(s.qty("v1"),3);
 assert.equal((await s.request("order-request-123456",[{variantId:"v1",quantity:1}])).status,409);
 const partner=await(await s.call("/orders","partner")).json();assert.equal(partner.data[0].totalMinor,1000);assert.equal(partner.data[0].items.length,1);
 assert.equal((await(await s.call("/orders","other")).json()).data.length,0);
 assert.equal((await s.call("/orders/"+o.id,"other","PATCH",{status:"cancelled"})).status,409);
 assert.equal((await s.call("/orders/"+o.id,"partner","PATCH",{status:"accepted"})).status,403);
 assert.equal((await s.call("/orders/"+o.id,"admin","PATCH",{status:"rejected"})).status,200);
 assert.equal(s.qty("v1"),5);assert.equal(s.qty("v2"),3);
 assert.equal((await s.call("/orders/"+o.id,"admin","PATCH",{status:"rejected"})).status,409);assert.equal(s.qty("v1"),5);
 assert.equal(s.db.prepare("SELECT count(*) n FROM commerce_order_reviews").get().n,1);
 assert.equal(s.db.prepare("SELECT count(*) n FROM payments").get().n,0);
 }finally{s.db.close();}
});
cases("atomic rollback prevents partial order and oversell; disabled and role gates fail closed",async()=>{
 const s=await setup();try{
 assert.equal((await s.request("order-request-234567",[{variantId:"v1",quantity:2},{variantId:"v2",quantity:4}])).status,409);
 assert.equal(s.qty("v1"),5);assert.equal(s.db.prepare("SELECT count(*) n FROM orders").get().n,0);
 assert.equal((await s.call("/inventory",null)).status,401);
 assert.equal((await s.call("/inventory","noMFA")).status,401);
 assert.equal((await s.call("/inventory","customer")).status,403);
 const i=await(await s.call("/inventory","partner")).json();assert.deepEqual(i.data.map(x=>x.variantId),["v1"]);
 assert.equal((await s.call("/inventory","partner","PATCH",{variantId:"v2",expectedQuantity:3,quantity:123})).status,404);
 assert.equal((await s.call("/inventory","partner","PATCH",{variantId:"v1",expectedQuantity:5,quantity:7})).status,200);
 assert.equal(s.qty("v1"),7);
 assert.equal((await s.call("/inventory","partner","PATCH",{variantId:"v1",expectedQuantity:5,quantity:99})).status,409);
 assert.equal(s.qty("v1"),7);
 s.db.prepare("UPDATE partner_profiles SET approval_status='suspended' WHERE id='p1'").run();
 assert.equal((await s.call("/inventory","partner")).status,401);
 s.env.COMMERCE_ENABLED="false";assert.equal((await s.call("/orders","customer")).status,503);
 }finally{s.db.close();}
});

cases("order transitions require an exact route and valid JSON media type",async()=>{
 const s=await setup();try{
  const res=await s.request("order-request-345678",[{variantId:"v1",quantity:1}]);
  assert.equal(res.status,201);
  const {id}=await res.json();
  assert.equal((await s.call("/orders/extra/"+id,"customer","PATCH",{status:"cancelled"})).status,404);
  const malformed=new Request("https://kpm.test/api/commerce/orders/"+id,{method:"PATCH",headers:{"content-type":"application/json-malformed",authorization:"Bearer "+"1".repeat(64)},body:JSON.stringify({status:"cancelled"})});
  assert.equal((await worker.fetch(malformed,s.env)).status,400);
  assert.equal(s.qty("v1"),4);
  assert.equal((await s.call("/orders/"+id,"customer","PATCH",{status:"cancelled"})).status,200);
  assert.equal(s.qty("v1"),5);
 }finally{s.db.close();}
});
