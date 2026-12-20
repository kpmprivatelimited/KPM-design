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
 for(const file of ["0001_initial.sql","0002_marketplace_categories.sql","0003_customer_auth.sql","0004_email_quota.sql","0005_commerce_requests.sql","0006_staff_auth.sql","../account-auth/account-auth.sql","../account-auth/security.sql","0007_portals.sql","../account-auth/login-monitor.sql"])db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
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

cases("portal checkout, account isolation, manual payment, tracking and moderation", async()=>{
 const {env,call,db,qty}=await setup();
 Object.assign(env,{MANUAL_UPI_ENABLED:"true",MERCHANT_UPI_ID:"test@bank",MERCHANT_UPI_NAME:"Test"});
 const post=async(key,who,data,status=200)=>{
  const r=await call("/portal/"+key,who,"POST",data);
  const body=await r.json();assert.equal(r.status,status,key+JSON.stringify(body));return body.data;
 };
 const delivery={name:"Test",address:"1 Street",pin:"600001",mobile:"9000000000",state:"TN",district:"City",village:"PO",type:"Home"};
 const address=await post("addresses","customer",delivery);
 await post("addresses","other",{...delivery,id:address.id},409);
 const payload={requestKey:"request-00000001",items:[{variantId:"v1",quantity:1}],delivery};
 const stale={...payload,items:[{...payload.items[0],expectedPrice:100}]};
 assert.equal((await call("/orders","customer","POST",stale)).status,409);
 assert.equal(qty("v1"),5);
 const {id}=await(await call("/orders","customer","POST",payload)).json();
 assert.ok(id);
 assert.equal((await call("/orders","customer","POST",payload)).status,200);
 assert.equal(qty("v1"),4);
 const orders=async who=>(await(await call("/orders?customer=customer",who)).json()).data;
 assert.equal((await orders("other")).length,0);
 assert.equal((await orders("admin"))[0].delivery.pin,delivery.pin);
 assert.equal((await orders("partner"))[0].delivery,undefined);
 const reference="123456789012";
 await post("payment","customer",{id,reference},409);
 assert.equal((await call("/orders/"+id,"admin","PATCH",{status:"accepted"})).status,200);
 await post("dispatch","admin",{id,status:"packed"},409);
 await post("payment","other",{id,reference},409);
 await post("payment","customer",{id,reference});
 assert.equal((await call("/orders/"+id,"admin","PATCH",{status:"cancelled"})).status,409);
 await post("payment","admin",{id,reference,status:"verified"});
 await post("payment","admin",{id,reference,status:"verified"},409);
 for(const status of ["packed","shipped","delivered"])await post("dispatch","admin",{id,status,provider:"Test",tracking:"TRK"});
 const order=(await orders("customer"))[0];
 assert.equal(order.status,"delivered");assert.match(order.tracking,/TRK/);
 const input={id:order.items[0].itemId,body:"Review",rating:4};
 await post("reviews","other",input,409);
 const review=await post("reviews","customer",input);
 const reviews=async()=> (await(await call("/public?variant=v1")).json()).data;
 assert.equal((await reviews()).length,0);
 await post("reviews","admin",{id:review.id,status:"approved"});
 assert.equal((await reviews()).length,1);
 await post("returns","other",{id,status:"return_requested",note:"Return"},409);
 await post("returns","customer",{id,status:"return_requested",note:"Return"});
 await post("returns","admin",{id,status:"returned",note:"Received"});
 await post("returns","admin",{id,status:"refunded",note:"refund1234"},403);
 db.exec("INSERT INTO account_super_admin(user_id) VALUES('admin')");
 await post("returns","admin",{id,status:"refunded",note:"refund1234"});
 assert.equal(db.prepare("SELECT count(*) n FROM refunds").get().n,1);
 const award={id:"customer",key:"reward1",points:10,reason:"Service credit"};
 await post("rewards","admin",award);
 await post("rewards","admin",award,409);
 assert.equal(db.prepare("SELECT points_balance FROM loyalty_accounts").get().points_balance,10);
 const item=await post("listings","partner",{name:"Tea",description:"Tea leaves",price:400,quantity:3});
 assert.equal(db.prepare("SELECT status FROM products WHERE id=?").get(item.id).status,"pending_review");
 await post("listings","admin",{id:item.id,status:"published"});
});
