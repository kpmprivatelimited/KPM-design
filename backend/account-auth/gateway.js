// Only the merchant API can settle a reservation. Browser redirects carry an ID only.
export function gateway(env){
 if(!env.CASHFREE_APP_ID||!env.CASHFREE_SECRET_KEY||!env.ALLOWED_ORIGIN)return null;
 if(env.CASHFREE_MODE==='sandbox')return 'https://sandbox.cashfree.com/pg/orders';
 if(env.CASHFREE_MODE==='production'&&env.LIVE_PAYMENTS==='true')return 'https://api.cashfree.com/pg/orders';
 return null;
}
async function api(env,path,payload){
 const base=gateway(env);
 if(!base)throw Error('Gateway disabled');
 const response=await fetch(base+path,{
  method:payload?(path?'PATCH':'POST'):'GET',redirect:'error',signal:AbortSignal.timeout(7500),
  headers:{'x-api-version':'2025-01-01','x-client-id':env.CASHFREE_APP_ID,
   'x-client-secret':env.CASHFREE_SECRET_KEY,'Content-Type':'application/json',
   ...(payload?.order_id?{'x-idempotency-key':payload.order_id}:{})},
  body:payload?JSON.stringify(payload):undefined
 });
 if(payload?.order_id&&response.status===409)return api(env,"/"+payload.order_id);
 if(!response.ok){
  if(!payload&&response.status===404&&path.split('/').length===2){
   const failure=await response.json();
   if(failure.code==='order_not_found')return null;
  }
  throw Error('Gateway unavailable');
 }
 return response.json();
}
const match=(amount,currency,row)=>currency==='INR'&&Number(amount)===row.total_minor/100;
async function settle(db,row,ref){
 const q=(sql,...args)=>db.prepare(sql).bind(...args);
 const event=crypto.randomUUID();
 const batch=[q(`INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status)
 SELECT ?,id,customer_id,status,? FROM orders WHERE id=? AND status='requested'
 AND delivery_mode=? AND total_minor=?`,event,ref?'accepted':'cancelled',row.id,row.delivery_mode,row.total_minor)];
 if(ref){
  batch.push(q(`INSERT INTO payment_claims(id,order_id,customer_id,reference,amount_minor,status,created_at,updated_at)
   SELECT ?,order_id,actor_id,?,?,'verified',unixepoch(),unixepoch() FROM commerce_order_reviews WHERE id=?`,
   crypto.randomUUID(),'CF:'+ref,row.total_minor,event),
   q(`INSERT INTO payments(id,order_id,provider,provider_reference,amount_minor,status,verified_at)
   SELECT ?,order_id,?,?,?,'verified',CURRENT_TIMESTAMP FROM commerce_order_reviews WHERE id=?`,
   crypto.randomUUID(),'cashfree_'+row.method,ref,row.total_minor,event));
 }
 batch.push(q("UPDATE orders SET delivery_mode=? WHERE id=(SELECT order_id FROM commerce_order_reviews WHERE id=?)",
  ref?'pending_review':'payment_failed',event));
 await db.batch(batch);
}
export async function checkPayment(env,id,customer,start=false){
 const db=env.DB;
 const read=()=>db.prepare(`SELECT o.id,o.customer_id,o.status,o.total_minor,o.delivery_mode,
 unixepoch(o.created_at) created,d.details FROM orders o JOIN portal_delivery d ON d.order_id=o.id
 WHERE o.id=? AND o.customer_id=?`).bind(id,customer).first();
 await expireUPI(db);
 const row=await read();
 if(!row)return null;
 const outcome=r=>({id,state:r.delivery_mode==='payment_failed'?'failed':
  r.delivery_mode.startsWith('awaiting_')?'pending':'placed'});
 if(row.delivery_mode==='awaiting_manual'&&env.MERCHANT_UPI_ID?.trim().toLowerCase()!=='mohaneng0011@oksbi')throw Error('Merchant configuration changed');
 if(row.delivery_mode==='awaiting_manual')return {id,state:'upi',total:row.total_minor,upi:env.MERCHANT_UPI_ID.trim(),
  merchant:env.MERCHANT_UPI_NAME,seconds:Math.max(0,row.created+120-Math.floor(Date.now()/1000))};
 if(!row.delivery_mode.startsWith('awaiting_'))return outcome(row);
 const [,mode,method]=row.delivery_mode.split('_');
 if(!gateway(env)||mode!==env.CASHFREE_MODE)throw Error('Gateway configuration changed');
 row.method=method;
 const path='/'+id,age=Date.now()/1000-row.created;
 let order=start&&age<300?null:await api(env,path);
 if(!order&&start&&age<300){
  order=await api(env,'',{
   order_id:id,order_amount:row.total_minor/100,order_currency:'INR',
   order_expiry_time:new Date((row.created+1200)*1000).toISOString(),
   customer_details:{customer_id:customer.replaceAll('-',''),customer_phone:JSON.parse(row.details).mobile},
   order_meta:{payment_methods:method==='upi'?'upi':'nb',
    return_url:env.ALLOWED_ORIGIN+'/KPM-design/customer/checkout/?payment='+id}
  });
 }
 if(!order){
  if(age>1200)await settle(db,row,null);
  return outcome(await read());
 }
 if(order.order_id!==id||!match(order.order_amount,order.order_currency,row))throw Error('Order mismatch');
 if(order.order_status==='PAID'){
  const transactions=await api(env,path+'/payments');
  const paid=transactions.find(p=>p.order_id===id&&p.payment_status==='SUCCESS'&&
   match(p.payment_amount,p.payment_currency,row)&&/^\d+$/.test(String(p.cf_payment_id))&&
   (method==='upi'?p.payment_method?.upi:p.payment_method?.netbanking));
  if(!paid)throw Error('Payment mismatch');
  await settle(db,row,String(paid.cf_payment_id));
 }else if(['EXPIRED','TERMINATED'].includes(order.order_status)){
  const transactions=await api(env,path+'/payments');
  if(transactions.every(p=>['FAILED','USER_DROPPED','CANCELLED','VOID'].includes(p.payment_status)))
   await settle(db,row,null);
 }else if(!start&&order.order_status==='ACTIVE'){
  const attempts=await api(env,path+'/payments');
  if(attempts.length&&attempts.every(p=>['FAILED','USER_DROPPED','CANCELLED'].includes(p.payment_status))){
   // A failed attempt can be retried until the gateway closes the order.
   await api(env,path,{order_status:'TERMINATED'});
   const final=await api(env,path);
   if(final?.order_id===id&&final.order_status==='TERMINATED')await settle(db,row,null);
  }
 }else if(start&&order.order_status==='ACTIVE'&&order.payment_session_id){
  return {id,state:'pending',session:order.payment_session_id,mode};
 }
 return outcome(await read());
}
export async function reconcile(env){
 if(env.COMMERCE_ENABLED!=='true')return;
 await expireUPI(env.DB);
 if(!gateway(env))return;
 const rows=await env.DB.prepare("SELECT id,customer_id FROM orders WHERE status='requested' AND delivery_mode IN (?,?) ORDER BY random() LIMIT 12")
 .bind('awaiting_'+env.CASHFREE_MODE+'_upi','awaiting_'+env.CASHFREE_MODE+'_netbanking').all();
 for(const r of rows.results){
  try{await checkPayment(env,r.id,r.customer_id)}catch{console.warn('Payment verification pending',r.id)}
 }
}

export async function expireUPI(db){
 // The existing cancellation trigger releases each reserved line atomically.
 await db.batch([
  db.prepare(`INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status)
   SELECT lower(hex(randomblob(16))),id,customer_id,status,'cancelled' FROM orders
   WHERE delivery_mode='awaiting_manual' AND status='requested' AND unixepoch(created_at)+120<=unixepoch()`),
  db.prepare("UPDATE orders SET delivery_mode='payment_failed' WHERE delivery_mode='awaiting_manual' AND status='cancelled'")
 ]);
}

export async function submitUPI(db,customer,{id,reference,receipt}){
 if(!/^[A-Za-z0-9]{8,32}$/.test(reference)||typeof receipt!=='string'||receipt.length>699052)return false;
 let bytes;
 if(receipt){
  try{bytes=Uint8Array.from(atob(receipt),c=>c.charCodeAt(0))}catch{return false}
  if(bytes.length>524288||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)return false;
 }
 const event=crypto.randomUUID(),ref=reference.toUpperCase();
 const q=(sql,...args)=>db.prepare(sql).bind(...args);
 const batch=[
  q(`INSERT INTO commerce_order_reviews(id,order_id,actor_id,from_status,to_status)
   SELECT ?,id,customer_id,status,'accepted' FROM orders WHERE id=? AND customer_id=?
   AND status='requested' AND delivery_mode='awaiting_manual' AND unixepoch(created_at)+120>unixepoch()`,event,id,customer),
  q(`INSERT INTO payment_claims(id,order_id,customer_id,reference,amount_minor,status,created_at,updated_at)
   SELECT ?,id,customer_id,?,total_minor,'pending',unixepoch(),unixepoch() FROM orders
   WHERE id=(SELECT order_id FROM commerce_order_reviews WHERE id=?)`,crypto.randomUUID(),ref,event),
  q("UPDATE orders SET delivery_mode='pending_review' WHERE id=(SELECT order_id FROM commerce_order_reviews WHERE id=?)",event)
 ];
 if(bytes)batch.push(q('INSERT INTO checkout_receipts(order_id,reference,jpeg) SELECT order_id,?,? FROM commerce_order_reviews WHERE id=?',ref,bytes.buffer,event));
 await db.batch(batch);
 return true;
}
