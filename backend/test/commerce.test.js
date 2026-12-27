import {createHmac} from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {setup} from "../fixtures/commerce.mjs";
import worker from "../src/index.js";
let DatabaseSync;
try{({DatabaseSync}=await import("node:sqlite"));}catch{}
const cases=DatabaseSync?test:test.skip;
cases("requests calculate server price, reserve stock, replay idempotently and release exactly once",async()=>{
 const s=await setup();try{
 const items=[{variantId:"v1",quantity:2},{variantId:"v2",quantity:1}];
 const r=await s.request("order-request-123456",items);assert.equal(r.status,201);const o=await r.json();assert.equal(o.totalMinor,1700);assert.match(o.orderNumber,/^\d{6}00001$/);assert.equal(s.qty("v1"),3);assert.equal(s.qty("v2"),2);
 const replay=await s.request("order-request-123456",items);assert.equal(replay.status,200);assert.equal((await replay.json()).orderNumber,o.orderNumber);assert.equal(s.qty("v1"),3);
 assert.equal((await s.request("order-request-123456",[{variantId:"v1",quantity:1}])).status,409);
 const partner=await(await s.call("/orders","partner")).json();assert.equal(partner.data[0].totalMinor,1000);assert.equal(partner.data[0].orderNumber,o.orderNumber);assert.equal(partner.data[0].items.length,1);
 assert.equal((await(await s.call("/orders","other")).json()).data.length,0);assert.equal((await(await s.call("/orders","admin")).json()).data[0].orderNumber,o.orderNumber);assert.throws(()=>s.db.prepare("UPDATE commerce_order_numbers SET sequence=2 WHERE order_id=?").run(o.id),/IMMUTABLE/);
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
 assert.equal(s.qty("v1"),5);assert.equal(s.db.prepare("SELECT count(*) n FROM orders").get().n,0);assert.equal(s.db.prepare("SELECT count(*) n FROM commerce_order_numbers").get().n,0);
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
 assert.match((await orders("customer"))[0].orderNumber,/^\d{11}$/);
 assert.equal((await orders("admin"))[0].orderNumber,(await orders("customer"))[0].orderNumber);
 const reference="123456789012";
 await post("payment","customer",{id,reference},409);
 assert.equal((await call("/orders/"+id,"admin","PATCH",{status:"accepted"})).status,200);
 await post("dispatch","admin",{id,status:"packed"},409);
 await post("payment","other",{id,reference},409);
 await post("payment","customer",{id,reference});
 assert.equal((await call("/orders/"+id,"admin","PATCH",{status:"cancelled"})).status,409);
 await post("payment","admin",{id,reference,status:"verified"});
 await post("payment","admin",{id,reference,status:"verified"},409);
 const requests=async who=>(await(await call('/portal/review-requests',who)).json()).data;
 assert.deepEqual(await requests('customer'),[]);
 assert.equal((await orders("customer"))[0].invoiceNumber,undefined);
 await post('reviews','customer',{id:(await orders('customer'))[0].items[0].itemId,rating:5,body:'Too early'},409);
 for(const status of ["packed","shipped","delivered"])await post("dispatch","admin",{id,status,provider:"Test",tracking:"TRK"});
 const order=(await orders("customer"))[0];
 assert.equal(order.status,"delivered");assert.match(order.tracking,/TRK/);
 assert.match(order.invoiceNumber,/^KPM\/\d{2}-\d{2}\/000001$/);
 assert.match(order.invoiceDate,/^\d{4}-\d{2}-\d{2}$/);
 assert.equal((await orders("admin"))[0].invoiceNumber,order.invoiceNumber);
 assert.equal((await orders("partner"))[0].invoiceNumber,undefined);
 await post("dispatch","admin",{id,status:"delivered"},409);
 assert.equal((await orders("customer"))[0].invoiceNumber,order.invoiceNumber);
 assert.throws(()=>db.prepare("UPDATE order_invoice_numbers SET sequence=100 WHERE order_id=?").run(id),/IMMUTABLE/);
 const input={id:order.items[0].itemId,body:"Review",rating:4};
 assert.equal((await requests('customer'))[0].itemId,input.id);
 assert.deepEqual(await requests('other'),[]);
 await post("reviews","other",input,409);
 const review=await post("reviews","customer",input);
 assert.deepEqual(await requests('customer'),[]);
 await post('reviews','customer',input,409);
 const reviews=async()=> (await(await call("/public?variant=v1")).json()).data;
 assert.equal((await reviews()).length,0);
 const queue=(await(await call('/portal/reviews','admin')).json()).data;
 assert.equal(queue[0].moderation_status,'pending');
 assert.equal(queue[0].orderId,id);
 await post("reviews","admin",{id:review.id,status:"rejected"});
 assert.equal((await reviews()).length,0);
 await post("reviews","admin",{id:review.id,status:"approved",previous:"pending"},409);
 await post("reviews","admin",{id:review.id,status:"approved",previous:"rejected"});
 assert.deepEqual((await(await call("/public?variant=v2")).json()).data,[]);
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
  assert.equal(updated.invoiceNumber,role==="partner"?undefined:order.invoiceNumber);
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

cases("timed UPI checkout reserves once and requires manual verification",async()=>{
 const {db,env,call,qty}=await setup();
 try{
  Object.assign(env,{MANUAL_UPI_ENABLED:'true',MERCHANT_UPI_ID:'mohaneng0011@oksbi',MERCHANT_UPI_NAME:'KPM Private Limited'});
  db.exec("INSERT INTO portal_rates(id,fee,actor) VALUES('635207',500,'admin')");
  const delivery={name:'Test',address:'1 Street',pin:'635207',mobile:'9000000000',state:'TN',district:'City',village:'PO',type:'Home'};
  const payload={checkoutVersion:2,delivery,requestKey:crypto.randomUUID(),items:[{variantId:'v1',quantity:2,expectedPrice:500}],fee:500,paymentMethod:'upi'};
  const create=async()=> (await call('/orders','customer','POST',payload)).json();
  const {id,state,total}=await create();
  assert.equal(state,'upi');assert.equal(total,1500);
  assert.equal((await create()).id,id);assert.equal(qty('v1'),3);
  assert.equal((await (await call('/orders','customer')).json()).data.length,0);
  const proof={id,reference:'123456789000',receipt:''};
  assert.equal((await call('/portal/upi-proof','other','POST',proof)).status,403);
  for(let i=0;i<2;i++)assert.equal((await (await call('/portal/upi-proof','customer','POST',proof)).json()).data.state,'placed');
  assert.equal(db.prepare('SELECT status FROM payment_claims').get().status,'pending');
  assert.equal(db.prepare('SELECT count(*) n FROM payments').get().n,0);
  payload.requestKey=crypto.randomUUID();
  const second=await create();
  db.prepare("UPDATE orders SET created_at=datetime('now','-121 seconds') WHERE id=?").run(second.id);
  const failed=await call('/portal/payment-status','customer','POST',{id:second.id});
  assert.equal((await failed.json()).data.state,'failed');assert.equal(qty('v1'),3);
 }finally{db.close()}
});

cases('only Super Admin can change the per-customer cap, unlimited by default',async()=>{
 const {db,call,request,qty}=await setup();
 try{
  const path='/portal/checkout-config',items=[{variantId:'v1',quantity:1}];
  const save=(openOrderLimit,version=0)=>call(path,'admin','POST',{cod:true,bank:null,version,openOrderLimit});
  const get=async()=> (await (await call(path,'admin')).json()).data.openOrderLimit;
  assert.equal((await save(1)).status,403);
  db.exec("INSERT INTO account_super_admin(user_id) VALUES('admin')");
  assert.equal(await get(),0);
  for(let i=0;i<4;i++)assert.equal((await request('open-order-number-'+i,items)).status,201);
  for(const bad of [-1,1.5,'2',null])assert.equal((await save(bad)).status,400);
  assert.equal((await save(4)).status,200);
  assert.equal((await save(0)).status,409);
  assert.equal(await get(),4);
  const blocked=await request('open-order-number-4',items);
  assert.equal(blocked.status,429);assert.equal((await blocked.json()).openOrderLimit,4);
  assert.equal(qty('v1'),1);
  assert.equal((await request('open-order-number-0',items)).status,200);
  assert.equal((await call('/orders','other','POST',{requestKey:'open-order-number-4',items:[{variantId:'v2',quantity:1}]})).status,201);
  assert.equal((await save(0,1)).status,200);
  assert.equal((await request('open-order-number-4',items)).status,201);
 }finally{db.close()}
});

cases("KPM rewards earn at each two deliveries, redeem atomically and reverse exactly once",async()=>{
 const {db,call,env}=await setup();
 try{
  db.exec("UPDATE inventory SET quantity=100; INSERT INTO account_super_admin(user_id) VALUES('admin')");
  const delivery={name:"Test",address:"1 Street",pin:"600001",mobile:"9000000000",state:"TN",district:"City",village:"PO",type:"Home"};
  const post=(key,data,who='admin')=>call('/portal/'+key,who,'POST',data);
  const reward=async(who='customer')=>(await (await call('/portal/rewards',who)).json()).data[0];
  const payload=(n,redeemRewards=false)=>({requestKey:'loyalty-order-'+String(n).padStart(8,'0'),checkoutVersion:2,items:[{variantId:'v3',quantity:3,expectedPrice:900}],delivery,fee:null,paymentMethod:'cod',redeemRewards});
  const create=(n,redeem=false,who='customer')=>call('/orders',who,'POST',payload(n,redeem));
  const deliver=async id=>{
   assert.equal((await call('/orders/'+id,'admin','PATCH',{status:'accepted'})).status,200);
   for(const status of ['packed','shipped','delivered'])assert.equal((await post('dispatch',{id,status,provider:'Test',tracking:'TRACK',collected:true})).status,200);
  };
  assert.equal((await reward()).available_points,0);
  const insufficient=await create(0,true);
  assert.equal(insufficient.status,409);assert.equal((await insufficient.json()).error,'REWARDS_UNAVAILABLE');
  assert.equal(db.prepare('SELECT quantity FROM inventory WHERE variant_id=?').get('v3').quantity,100);
  const completed=[];
  for(let n=1;n<=8;n++){
   const r=await create(n);assert.equal(r.status,201);
   const {id}=await r.json();await deliver(id);completed.push(id);
   assert.equal((await reward()).available_points,5*Math.floor(n/2));
  }
  assert.equal((await reward('other')).available_points,0);
  assert.equal((await create(20,true,'other')).status,409);
  const tooSmall=await call('/orders','customer','POST',{...payload(21,true),items:[{variantId:'v3',quantity:1,expectedPrice:900}]});
  assert.equal((await tooSmall.json()).error,'REWARDS_UNAVAILABLE');
  assert.equal((await reward()).points_balance,20);
  const claimed=await create(9,true);assert.equal(claimed.status,201);
  const {id,totalMinor}=await claimed.json();assert.equal(totalMinor,700);
  assert.equal((await reward()).available_points,0);
  const replay=await create(9,true);assert.equal(replay.status,200);assert.equal((await replay.json()).id,id);
  assert.equal((await create(9,false)).status,409);
  assert.equal((await create(10,true)).status,409);
  const records=(await (await call('/orders','customer')).json()).data;
  assert.equal(records.find(o=>o.id===id).totalMinor,700);
  assert.equal(records.find(o=>o.id===id).rewardDiscount,2000);
  // Return request alone is not a completed return; accepting it reverses
  // the milestone even if the customer already spent the points.
  assert.equal((await post('returns',{id:completed[0],status:'return_requested',note:'Return'},'customer')).status,200);
  assert.equal((await reward()).points_balance,0);
  assert.equal((await post('returns',{id:completed[0],status:'returned',note:'Received'})).status,200);
  assert.equal((await reward()).points_balance,-5);assert.equal((await reward()).available_points,0);
  assert.equal((await post('returns',{id:completed[0],status:'returned',note:'Again'})).status,409);
  assert.equal((await reward()).points_balance,-5);
  assert.equal((await call('/orders/'+id,'customer','PATCH',{status:'cancelled'})).status,200);
  assert.equal((await reward()).points_balance,15);
  assert.equal((await call('/orders/'+id,'customer','PATCH',{status:'cancelled'})).status,409);
  assert.equal((await reward()).points_balance,15);
  assert.equal((await post('rewards',{id:'customer',key:'manual-credit',points:5,reason:'Goodwill'})).status,200);
  assert.equal((await reward()).points_balance,20);
  const next=await create(11,true);assert.equal(next.status,201);const other=(await next.json()).id;
  await deliver(other);
  assert.equal((await reward()).points_balance,5);
  assert.equal((await post('returns',{id:other,status:'return_requested',note:'Return'},'customer')).status,200);
  assert.equal((await post('returns',{id:other,status:'returned',note:'Received'})).status,200);
  assert.equal((await reward()).points_balance,20);
  assert.equal(db.prepare("SELECT count(*) n FROM loyalty_redemptions WHERE released=1").get().n,2);
  const allocated=db.prepare("SELECT sequence,order_id FROM order_invoice_numbers ORDER BY sequence").all();
  assert.deepEqual(allocated.map(x=>x.sequence),[1,2,3,4,5,6,7,8,9]);
  assert.equal(new Set(allocated.map(x=>x.order_id)).size,9);
  const orderNumbers=db.prepare("SELECT sequence FROM commerce_order_numbers ORDER BY sequence").all();
  assert.deepEqual(orderNumbers.map(x=>x.sequence),Array.from({length:orderNumbers.length},(_,i)=>i+1));
  assert.equal(db.prepare("SELECT sum(points_delta) n FROM loyalty_transactions WHERE customer_id='customer'").get().n,20);
  Object.assign(env,{MANUAL_UPI_ENABLED:'true',MERCHANT_UPI_ID:'mohaneng0011@oksbi',MERCHANT_UPI_NAME:'KPM'});
  db.exec("INSERT INTO portal_rates(id,fee,actor) VALUES('600001',100,'admin')");
  const pending=await call('/orders','customer','POST',{...payload(12,true),fee:100,paymentMethod:'upi'});
  assert.equal(pending.status,200);const pendingOrder=await pending.json();
  assert.equal(pendingOrder.total,800);assert.equal((await reward()).points_balance,0);
  db.prepare("UPDATE orders SET created_at=datetime('now','-3 minutes') WHERE id=?").run(pendingOrder.id);
  const expired=await post('payment-status',{id:pendingOrder.id},'customer');
  assert.equal((await expired.json()).data.state,'failed');assert.equal((await reward()).points_balance,20);
  await post('payment-status',{id:pendingOrder.id},'customer');
  assert.equal((await reward()).points_balance,20);
 }finally{db.close()}
});
