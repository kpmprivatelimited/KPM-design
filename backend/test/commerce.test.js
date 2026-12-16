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
 for(const file of ["0001_initial.sql","0002_marketplace_categories.sql","0003_customer_auth.sql","0004_email_quota.sql","0005_commerce_requests.sql","0006_staff_auth.sql","0007_services.sql"])db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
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
 const service=(path,who,method="GET",payload)=>worker.fetch(new Request("https://kpm.test/api/services"+path,{method,headers:{"content-type":"application/json",...(who?{authorization:"Bearer "+token[who]}:{})},...(payload?{body:JSON.stringify(payload)}:{})}),env);
 const request=(key,items)=>call("/orders","customer","POST",{requestKey:key,items});
 const qty=v=>db.prepare("SELECT quantity FROM inventory WHERE variant_id=?").get(v).quantity;
 return{db,env,call,service,request,qty};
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

cases("moderated product offers affect server-computed order prices, and only verified delivered orders receive reviews",async()=>{
 const s=await setup();try{
 assert.equal((await s.service("/offers","admin")).status,503);
 s.env.SERVICES_ENABLED="true";
 const dates={startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+3600000).toISOString()};
 const offer={productId:"one",title:"Test offer",discountPercent:10,...dates};
 assert.equal((await s.service("/offers","second","POST",offer)).status,404);
 const o=await s.service("/offers","partner","POST",offer);assert.equal(o.status,201);const {id:oid}=await o.json();
 assert.equal((await s.service("/offers/"+oid,"partner","PATCH",{decision:"approved"})).status,403);
 assert.equal((await (await s.service("/public/offers",null)).json()).data.length,0);
 assert.equal((await s.service("/offers/"+oid,"admin","PATCH",{decision:"approved"})).status,200);
 assert.equal((await (await s.service("/public/offers",null)).json()).data[0].discountPercent,10);
 const order=await s.request("request-service-0001",[{variantId:"v1",quantity:2},{variantId:"v2",quantity:1}]);assert.equal(order.status,201);const {id:orderId,totalMinor}=await order.json();assert.equal(totalMinor,1600);
 const item=s.db.prepare("SELECT id FROM order_items WHERE order_id=? AND variant_id='v1'").get(orderId).id;
 assert.equal((await s.service("/reviews","customer","POST",{orderItemId:item,rating:5,body:"Great"})).status,409);
 s.db.prepare("UPDATE orders SET status='delivered' WHERE id=?").run(orderId);
 assert.equal((await s.service("/reviews","other","POST",{orderItemId:item,rating:5,body:"Fake"})).status,409);
 const review=await s.service("/reviews","customer","POST",{orderItemId:item,rating:5,body:"Great"});assert.equal(review.status,201);
 const {id:rid}=await review.json();
 assert.equal((await s.service("/reviews","customer","POST",{orderItemId:item,rating:4,body:"Duplicate"})).status,409);
 assert.equal((await (await s.service("/public/reviews?productId=one",null)).json()).data.length,0);
 assert.equal((await s.service("/reviews/"+rid,"admin","PATCH",{decision:"approved"})).status,200);
 assert.deepEqual((await (await s.service("/public/reviews?productId=one",null)).json()).data,[{rating:5,body:"Great"}]);
 }finally{s.db.close();}
});

cases("manual payment claim is not payment until staff reconciles exact amount; cancellation and delivery are guarded",async()=>{
 const s=await setup();try{
 s.env.SERVICES_ENABLED="true";s.env.MANUAL_UPI_ENABLED="true";
 assert.equal((await s.service("/payments","customer")).status,503);s.env.MERCHANT_UPI_ID="test@bank";
 const o=await(await s.request("payment-request-0001",[{variantId:"v1",quantity:1}])).json();const oid=o.id;
 assert.equal((await s.service("/payments","customer","POST",{orderId:oid,reference:"UTR12345678"})).status,409);
 assert.equal((await s.call("/orders/"+oid,"admin","PATCH",{status:"accepted"})).status,200);
 assert.equal((await s.service("/payments","other","POST",{orderId:oid,reference:"UTR12345678"})).status,409);
 const r=await s.service("/payments","customer","POST",{orderId:oid,reference:"UTR12345678",amountMinor:1});assert.equal(r.status,201);
 const claim=await r.json();assert.equal(claim.amountMinor,500);assert.equal(s.db.prepare("SELECT COUNT(*) n FROM payments").get().n,0);
 assert.equal((await s.call("/orders/"+oid,"admin","PATCH",{status:"cancelled"})).status,409);
 assert.equal((await s.service("/payments/"+claim.id,"customer","PATCH",{decision:"verified",note:"fake",bankStatementChecked:true})).status,403);
 assert.equal((await s.service("/payments/"+claim.id,"admin","PATCH",{decision:"verified",note:"checked"})).status,400);
 assert.equal((await s.service("/orders/"+oid+"/delivered","admin","POST",{deliveryConfirmed:true})).status,409);
 assert.equal((await s.service("/payments/"+claim.id,"admin","PATCH",{decision:"verified",note:"Matched reference and amount",bankStatementChecked:true})).status,200);
 assert.equal(s.db.prepare("SELECT amount_minor FROM payments").get().amount_minor,500);
 assert.equal((await s.service("/payments/"+claim.id,"admin","PATCH",{decision:"verified",note:"again",bankStatementChecked:true})).status,409);
 assert.equal((await s.service("/orders/"+oid+"/delivered","customer","POST",{deliveryConfirmed:true})).status,403);
 assert.equal((await s.service("/orders/"+oid+"/delivered","admin","POST",{deliveryConfirmed:true})).status,200);
 assert.equal(s.db.prepare("SELECT status FROM orders WHERE id=?").get(oid).status,"delivered");
 }finally{s.db.close();}
});

cases("support message and attachment ownership, file validation, call ringing and authenticated signaling",async()=>{
 const s=await setup();try{
 s.env.SERVICES_ENABLED="true";
 const thread=(await (await s.service("/support/threads","customer","POST",{})).json()).data[0].id;
 const other=(await (await s.service("/support/threads","other","POST",{})).json()).data[0].id;
 assert.notEqual(thread,other);
 assert.equal((await s.service("/support/threads","partner")).status,403);
 const path="/support/threads/"+thread;
 const png=btoa("\x89PNG\r\n\x1a\n"+"fake-test-content");
 const message=await s.service(path+"/messages","customer","POST",{text:"Help",attachment:{name:"test.png",type:"image/png",data:png}});assert.equal(message.status,201);
 const mid=(await message.json()).id;
 assert.equal((await s.service(path+"/messages","other")).status,404);
 assert.equal((await s.service("/support/attachments/"+mid,"other")).status,404);
 assert.equal((await (await s.service("/support/attachments/"+mid,"admin")).json()).data,png);
 assert.equal((await s.service(path+"/messages","admin","POST",{text:"Hi",attachment:{name:"fake.pdf",type:"application/pdf",data:png}})).status,400);
 assert.equal((await s.service(path+"/messages","admin","POST",{text:"Hi"})).status,200+1);
 assert.equal((await (await s.service(path+"/messages","customer")).json()).data.length,2);
 const c=await s.service(path+"/calls","customer","POST",{});assert.equal(c.status,201);const cid=(await c.json()).id;
 assert.equal((await s.service(path+"/calls","customer","POST",{})).status,409);
 const cp="/support/calls/"+cid;
 assert.equal((await s.service(cp,"other","PATCH",{status:"accepted"})).status,404);
 assert.equal((await s.service(cp,"customer","PATCH",{status:"accepted"})).status,409);
 assert.equal((await s.service(cp+"/signals","customer","POST",{kind:"offer",payload:{type:"offer",sdp:"test"}})).status,409);
 assert.equal((await s.service(cp,"admin","PATCH",{status:"accepted"})).status,200);
 assert.equal((await s.service(cp+"/signals","customer","POST",{kind:"offer",payload:{type:"offer",sdp:"test"}})).status,201);
 assert.equal((await (await s.service(cp+"/signals","admin")).json()).data[0].kind,"offer");
 assert.equal((await (await s.service(cp+"/signals","customer")).json()).data.length,0);
 assert.equal((await s.service(cp+"/signals","other")).status,404);
 assert.equal((await s.service(cp,"admin","PATCH",{status:"ended"})).status,200);
 assert.equal((await s.service(cp+"/signals","customer")).status,409);
 assert.equal(s.db.prepare("SELECT COUNT(*) n FROM support_signals").get().n,0);
 }finally{s.db.close();}
});
