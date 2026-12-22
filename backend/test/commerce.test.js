import {createHmac} from "node:crypto";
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
 for(const file of ["0001_initial.sql","0002_marketplace_categories.sql","0003_customer_auth.sql","0004_email_quota.sql","0005_commerce_requests.sql","0006_staff_auth.sql","../account-auth/account-auth.sql","../account-auth/security.sql","0007_portals.sql","0008_operations.sql","0009_invoice_profile.sql","0010_checkout.sql","0011_youpi.sql","../account-auth/login-monitor.sql"])db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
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
 for(const role of ["customer","partner","admin"]){
  const updated=(await orders(role)).find(o=>o.id===id);
  assert.equal(updated.status,"refunded");
  assert.deepEqual(updated.statusHistory.map(e=>e.status),["accepted","packed","shipped","delivered","return_requested","returned","refunded"]);
  assert.equal(updated.statusHistory[4].from,"delivered");
  assert.equal(updated.statusHistory[6].from,"returned");
  for(const event of updated.statusHistory){
   assert.deepEqual(Object.keys(event).sort(),["at","from","status"]);
   assert.match(event.at,/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  }
  assert.match(updated.timeline,/delivered · .*return_requested · .*refunded · /);
 }
 const award={id:"customer",key:"reward1",points:10,reason:"Service credit"};
 await post("rewards","admin",award);
 await post("rewards","admin",award,409);
 assert.equal(db.prepare("SELECT points_balance FROM loyalty_accounts").get().points_balance,10);
 const item=await post("listings","partner",{name:"Tea",description:"Tea leaves",price:400,quantity:3});
 assert.equal(db.prepare("SELECT status FROM products WHERE id=?").get(item.id).status,"pending_review");
 await post("listings","admin",{id:item.id,status:"published"});
});

cases("quotes, discounts and commission snapshots stay consistent across orders, UPI and partner views",async()=>{
 const {db,env,call,qty}=await setup();
 try{
 const save=(key,b,who="admin")=>call("/portal/"+key,who,"POST",b);
 const read=async(key,who="admin")=>(await (await call(key,who)).json()).data;
 const rate={id:"600001",fee:175};
 assert.equal((await save("rates",rate)).status,403);
 db.exec("INSERT INTO account_super_admin(user_id) VALUES('admin')");
 assert.equal((await save("discounts",{id:"v3",percent:10},"customer")).status,403);
 assert.equal((await save("discounts",{id:"v3",percent:100})).status,400);
 assert.equal((await save("discounts",{id:"v1",percent:5})).status,409);
 assert.equal((await save("discounts",{id:"v3",percent:10})).status,200);
 assert.equal((await save("rates",rate)).status,200);
 assert.equal((await save("commissions",{id:"p1",percent:7})).status,200);
 const products=(await (await worker.fetch(new Request("https://kpm.test/api/products"),env)).json()).data;
 assert.equal(products.find(x=>x.id==="own").variants[0].priceMinor,810);
 assert.equal((await read("/portal/quote?pin=600001","customer")).fee,175);
 const delivery={name:"Test",address:"1 Street",pin:"600001",mobile:"9000000000",state:"TN",district:"City",village:"PO",type:"Home"};
 const items=[{variantId:"v1",quantity:2,expectedPrice:500},{variantId:"v3",quantity:1,expectedPrice:900}];
 const order=fee=>call("/orders","customer","POST",{requestKey:"price-check-00001",items,delivery,fee});
 assert.equal((await order(175)).status,409);
 items[1].expectedPrice=810;
 assert.equal((await order(1)).status,409);
 assert.equal(qty("v1"),5);
 const {id,totalMinor}=await (await order(175)).json();
 assert.equal(totalMinor,1985);
 assert.equal((await read("/orders","customer"))[0].totalMinor,1985);
 assert.equal((await read("/orders","partner"))[0].totalMinor,1000);
 await save("commissions",{id:"p1",percent:9});
 await save("rates",{...rate,fee:200});
 assert.equal((await (await order(175)).json()).totalMinor,1985);
 assert.equal(qty("v1"),3);
 db.prepare("UPDATE orders SET status='accepted' WHERE id=?").run(id);
 Object.assign(env,{MANUAL_UPI_ENABLED:"true",MERCHANT_UPI_ID:"test@bank",MERCHANT_UPI_NAME:"Test"});
 assert.equal((await read("/portal/upi?order="+id,"customer")).total,1985);
 db.prepare("UPDATE orders SET status='delivered' WHERE id=?").run(id);
 assert.equal((await read("/portal/earnings","partner")).length,0);
 db.prepare("INSERT INTO payments(id,order_id,provider,amount_minor,status) VALUES('pay',?,'manual_upi',1985,'verified')").run(id);
 assert.equal((await read("/portal/earnings","partner"))[0].commission,70);
 assert.equal((await read("/portal/earnings","second")).length,0);
 db.prepare("UPDATE orders SET status='return_requested' WHERE id=?").run(id);
 assert.equal((await read("/portal/earnings","partner")).length,0);
 }finally{db.close()}
});

cases("partner document images are private and only a super admin can decide once",async()=>{
 const {call,db}=await setup();
 try{
 const type="Business registration",jpeg="/9j/2Q==";
 const upload=await call("/portal/documents","partner","POST",{type,jpeg});
 assert.equal(upload.status,200);
 const {id}=(await upload.json()).data;
 const read=who=>call("/portal/document?id="+id,who);
 assert.equal((await read("admin")).status,403);
 assert.equal((await read("customer")).status,403);
 assert.equal((await read("second")).status,403);
 db.exec("INSERT INTO account_super_admin(user_id) VALUES('admin')");
 assert.equal((await (await read("admin")).json()).data.jpeg,jpeg);
 const review=()=>call("/portal/documents","admin","POST",{id,status:"verified"});
 assert.equal((await review()).status,200);
 assert.equal((await review()).status,409);
 }finally{db.close()}
});

cases("WhatsApp webhook stays closed until configured and only updates verified, known message IDs",async()=>{
 const {db,env,call}=await setup();
 try{
 const path="/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=mock&hub.challenge=123";
 assert.equal((await call(path)).status,503);
 Object.assign(env,{WHATSAPP_APP_SECRET:"test",WHATSAPP_WEBHOOK_VERIFY_TOKEN:"mock",WHATSAPP_PHONE_ID:"1234567"});
 assert.equal((await (await call(path)).text()),"123");
 assert.equal((await call(path.replace("mock","wrong"))).status,403);
 db.exec("INSERT INTO whatsapp_events(id,template_code,provider_message_id,status) VALUES('1','test','known','sent')");
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode("test"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const event=async(status,phone="1234567",valid=true)=>{
  const body=JSON.stringify({object:"whatsapp_business_account",entry:[{changes:[{field:"messages",value:{metadata:{phone_number_id:phone},statuses:[{id:"known",status},{id:"unknown",status}]}}]}]});
  const mac=Buffer.from(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(body))).toString("hex");
  return worker.fetch(new Request("https://kpm.test/api/commerce/whatsapp/webhook",{method:"POST",body:valid?body:body+" ",headers:{"x-hub-signature-256":"sha256="+mac}}),env);
 };
 const state=()=>db.prepare("SELECT status FROM whatsapp_events").get().status;
 assert.equal((await event("read","1234567",false)).status,403);
 await event("read","other");assert.equal(state(),"sent");
 await event("read");await event("sent");assert.equal(state(),"read");
 assert.equal(db.prepare("SELECT count(*) AS n FROM whatsapp_events").get().n,1);
 }finally{db.close()}
});

cases("invoice defaults stay admin-only, survive reload, reject stale edits and only store allowed fields",async()=>{
 const {call,db}=await setup();
 try{
  const path="/portal/invoice-profile";
  const fields={seller:"KPM Test",gstin:"33abcde1234f1z5",email:"billing@example.test",tax:"0",hsn:"1000",buyer:"Ignore",password:"Ignore"};
  const save=(version,patch={},role="admin")=>call(path,role,"POST",{version,fields:{...fields,...patch}});
  const read=async()=>(await (await call(path,"admin")).json()).data;
  assert.equal((await read()).version,0);
  for(const role of ["customer","partner"]){
   assert.equal((await call(path,role)).status,403);
   assert.equal((await save(0,{},role)).status,403);
  }
  assert.equal((await call(path)).status,401);
  for(const invalid of [{email:"invalid"},{gstin:"short"},{tax:"-1"},{tax:"150"},{seller:" "},{tax:"3x"}])
   assert.equal((await save(0,invalid)).status,400);
  assert.equal((await save(0)).status,200);
  assert.equal((await save(0)).status,409);
  const first=await read();
  assert.equal(first.fields.gstin,"33ABCDE1234F1Z5");
  assert.equal(first.fields.tax,"0");
  assert.equal(first.fields.email,fields.email);
  assert.equal(first.fields.buyer,undefined);
  assert.equal(first.fields.password,undefined);
  assert.equal((await save(1,{gstin:"",tax:"5.25",email:"new@example.test"})).status,200);
  assert.equal((await save(1)).status,409);
  const latest=await read();
  assert.equal(latest.version,2);assert.equal(latest.fields.gstin,"");
  assert.equal(latest.fields.email,"new@example.test");
  assert.equal(db.prepare("SELECT count(*) n FROM audit_logs WHERE action='invoice_profile_updated'").get().n,2);
 }finally{db.close()}
});

cases("module access blocks direct writes and limits readable admin endpoints",async()=>{
 const {db,call}=await setup();
 try{
  db.prepare("INSERT INTO admin_module_access VALUES('admin',?)").run(JSON.stringify({orders:'view',products:'none',offers:'full'}));
  assert.equal((await call('/orders','admin')).status,200);
  assert.equal((await call('/orders/any','admin','PATCH',{status:'accepted'})).status,403);
  assert.equal((await call('/inventory','admin')).status,403);
  assert.equal((await call('/catalogue','admin')).status,403);
  assert.equal((await call('/portal/reviews','admin')).status,403);
  assert.equal((await call('/portal/dispatch','admin','POST',{})).status,403);
  assert.equal((await call('/portal/invoice-profile','admin','POST',{})).status,403);
  assert.equal((await call('/portal/checkout-config','admin')).status,403);
  assert.equal((await call('/portal/discounts','admin','POST',{id:'v3',percent:10})).status,200);
 }finally{db.close()}
});

cases("split PIN fees, COD collection and verified bank transfers are order-specific",async()=>{
 const {db,call,env}=await setup();
 try{
  db.exec("INSERT INTO account_super_admin(user_id) VALUES('admin')");
  const check=async(path,role,method,data,expected=200)=>{
   const r=await call(path,role,method,data),out=await r.json();
   assert.equal(r.status,expected,path+' '+JSON.stringify(out));return out.data??out;
  };
  const set=(key,data,status)=>check('/portal/'+key,'admin','POST',data,status);
  const delivery={name:'Test',address:'1 Street',pin:'600001',mobile:'9000000000',state:'TN',district:'City',village:'PO',type:'Home'};
  const addr=await check('/portal/addresses','customer','POST',delivery);
  await check('/portal/addresses','customer','POST',{...delivery,type:'Work'});
  assert.equal((await check('/portal/addresses','customer')).length,2);
  await check('/portal/addresses','other','DELETE',{id:addr.id},409);
  await check('/portal/addresses','customer','DELETE',{id:addr.id});
  await set('rates',{id:delivery.pin,packing:-1,courier:50},400);
  await set('rates',{id:delivery.pin,packing:225,courier:1000});
  const quote=()=>check('/portal/quote?pin=600001','customer');
  const parts=await quote();assert.equal(parts.fee,1225);assert.equal(parts.packing,225);assert.equal(parts.courier,1000);
  const order=(paymentMethod,status=201,fee=1225)=>check('/orders','customer','POST',{requestKey:'checkout-method-'+paymentMethod,delivery,fee,paymentMethod,items:[{variantId:'v1',quantity:1}]},status);
  await order('card',400);await order('bank',409);await order('cod',409,0);
  const bank={name:'Test Company',account:'00123456789',ifsc:'BANK0001234'};
  await set('checkout-config',{cod:false,bank,version:0});
  await order('cod',409);
  await set('checkout-config',{cod:true,bank,version:0},409);
  await set('checkout-config',{cod:true,bank,version:1});
  assert.equal((await quote()).methods.bank,true);
  const cod=await order('cod'),transfer=await order('bank');
  await order('cod',200);
  assert.equal(cod.totalMinor,1725);
  await set('rates',{id:delivery.pin,packing:0,courier:1000});
  assert.equal((await quote()).fee,1000);
  await check('/portal/rates','admin','DELETE',{id:delivery.pin});
  assert.equal((await quote()).fee,null);
  await set('checkout-config',{cod:false,bank:null,version:2},400);
  Object.assign(env,{MANUAL_UPI_ENABLED:'true',MERCHANT_UPI_ID:'test@bank',MERCHANT_UPI_NAME:'Test'});
  await set('checkout-config',{cod:false,bank:null,version:2});
  for(const {id} of [cod,transfer])await check('/orders/'+id,'admin','PATCH',{status:'accepted'});
  const id=cod.id,reference='TEST01234567';
  await check('/portal/payment','customer','POST',{id,reference},403);
  await set('dispatch',{id,status:'packed'});
  await set('dispatch',{id,status:'shipped',provider:'Local',tracking:'T1'});
  await set('dispatch',{id,status:'delivered'},409);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM payments').get().n,0);
  await set('dispatch',{id,status:'delivered',collected:true});
  await set('dispatch',{id,status:'delivered',collected:true},409);
  await check('/portal/bank?order='+transfer.id,'other','GET',undefined,403);
  assert.equal((await check('/portal/bank?order='+transfer.id,'customer')).account,bank.account);
  await set('dispatch',{id:transfer.id,status:'packed',collected:true},409);
  await check('/portal/payment','customer','POST',{id:transfer.id,reference});
  await set('payment',{id:transfer.id,status:'verified',reference});
  await set('dispatch',{id:transfer.id,status:'packed'});
  assert.deepEqual(db.prepare('SELECT provider FROM payments ORDER BY provider').all().map(p=>p.provider),['bank_transfer','cod']);
  for(const order of await check('/orders','customer')){
   assert.equal(order.payment,'verified');assert.equal(order.packing,225);assert.equal(order.courier,1000);
   assert.equal(order.totalMinor,1725);assert.equal(order.paymentMethod,order.id===id?'cod':'bank');
  }
  for(const order of await check('/orders','partner'))assert.equal(order.paymentMethod,undefined);
 }finally{db.close()}
});

cases("custom access separates order, payments, reports and delivery views",async()=>{
 const {db,call}=await setup();
 try{
  db.prepare("INSERT INTO admin_module_access VALUES('admin',?)").run(JSON.stringify({orders:'none',delivery:'view',payments:'none',reports:'view',dashboard:'none'}));
  for(const view of ['', '?view=payments','?view=invalid'])assert.equal((await call('/orders'+view,'admin')).status,403);
  for(const view of ['delivery','reports'])assert.equal((await call('/orders?view='+view,'admin')).status,200);
  assert.equal((await call('/portal/dispatch','admin','POST',{})).status,403);
 }finally{db.close()}
});

cases("YouPI checks order ownership, amount, redirect and signature and only records one pending claim",async()=>{
 const {db,env,call,request}=await setup(),original=globalThis.fetch;
 try{
  Object.assign(env,{MANUAL_UPI_ENABLED:'true',MERCHANT_UPI_ID:'test@bank',MERCHANT_UPI_NAME:'Test',ALLOWED_ORIGIN:'https://merchant.example'});
  const {id}=await(await request('youpi-order-request-01',[{variantId:'v1',quantity:1}])).json();
  const start=(who='customer')=>call('/portal/youpi',who,'POST',{id});
  assert.equal((await start()).status,403);
  Object.assign(env,{YOUPI_ENABLED:'true',YOUPI_API_URL:'https://api.example',YOUPI_CHECKOUT_URL:'https://checkout.example',YOUPI_MERCHANT_ID:'test',YOUPI_MERCHANT_API_KEY:'test-only',YOUPI_WEBHOOK_SECRET:'local test secret'});
  assert.equal((await start()).status,409);
  assert.equal((await call('/orders/'+id,'admin','PATCH',{status:'accepted'})).status,200);
  assert.equal((await start('other')).status,409);
  const session={orderId:id,paymentId:'payment-1',status:'ACTIVE',amount:'5.00',currency:'INR',checkoutUrl:'https://checkout.example/checkout/payment-1'};
  globalThis.fetch=async()=>Response.json({...session,checkoutUrl:'https://elsewhere.example/'});
  assert.equal((await start()).status,502);
  globalThis.fetch=async(url,options)=>{
   assert.equal(url,'https://api.example/api/v1/payments');
   assert.equal(options.headers['Idempotency-Key'],'kpm-'+id);
   assert.equal(JSON.parse(options.body).amount,'5.00');
   return Response.json(session);
  };
  const result=await start();
  assert.equal(result.status,200);
  assert.equal((await result.json()).data.checkoutUrl,session.checkoutUrl);
  async function hook(props={},bad=false){
   const timestamp=Date.now(),raw=JSON.stringify({timestamp,orderId:id,paymentId:'payment-1',deliveryId:'delivery-1',amountPaise:500,currency:'INR',method:'MANUAL_UPI',event:'MANUAL_REVIEW',utr:'123456789012',...props});
   const signature=createHmac('sha256',env.YOUPI_WEBHOOK_SECRET).update(timestamp+'.'+raw).digest('hex');
   return worker.fetch(new Request('https://kpm.test/api/commerce/youpi/webhook',{method:'POST',headers:{'content-type':'application/json','x-gateway-timestamp':String(timestamp),'x-gateway-signature-v2':'sha256='+(bad?'0'.repeat(64):signature)},body:raw}),env);
  }
  assert.equal((await hook({},true)).status,403);
  assert.equal((await hook({amountPaise:501})).status,403);
  assert.equal((await hook({event:'SUCCESS'})).status,200);
  assert.equal(db.prepare('SELECT count(*) n FROM payment_claims').get().n,0);
  for(let i=0;i<2;i++)assert.equal((await hook()).status,200);
  assert.deepEqual(db.prepare('SELECT status FROM payment_claims').all().map(x=>x.status),['pending']);
  assert.equal(db.prepare('SELECT count(*) n FROM payments').get().n,0);
  assert.equal((await call('/portal/dispatch','admin','POST',{id,status:'packed'})).status,409);
 }finally{globalThis.fetch=original;db.close()}
});
