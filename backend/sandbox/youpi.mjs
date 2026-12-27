// Isolated test process only. No KPM production bindings or external payments.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {setup} from '../fixtures/commerce.mjs';
import worker from '../src/index.js';

if (!process.argv[2] || process.env.NODE_ENV !== 'test') throw Error('Run bash scripts/youpi-sandbox.sh');
const root = pathToFileURL(resolve(process.argv[2])+'/');
const key = () => randomBytes(32).toString('hex');
const api = 'https://gateway.example';
const checkout = 'https://checkout.example';
const store = 'https://shop.example';
const callback = 'https://kpm.example/api/commerce/youpi/webhook';
const upi = 'sandbox@invalid';
Object.assign(process.env, {
  BASE_CHECKOUT_URL:checkout, CHECKOUT_PUBLIC_URL:checkout,
  YOUPI_ALLOWED_ORIGINS:store, YOUPI_ALLOWED_RETURN_ORIGINS:store,
  ADMIN_API_TOKEN:key(), OBSERVER_API_TOKEN:key()
});
const nativeFetch = globalThis.fetch;
const {db,env,request,call} = await setup();
let app, gatewayDb, endpoint, received, startStatus;
const local = (path,opts) => nativeFetch(endpoint+path,{...opts,redirect:'error',signal:AbortSignal.timeout(5000)});
// Route only the two test destinations. The real merchant and webhook headers,
// signature, body, routing and order checks are preserved on both sides.
globalThis.fetch = async (url,opts) => {
  if(String(url)===api+'/api/v1/payments'){
    const response=await local('/api/v1/payments',opts);
    startStatus=response.status;
    return response;
  }
  if(String(url)===callback){
    const response=await worker.fetch(new Request(callback,opts),env);
    received={opts,status:response.status};
    return response;
  }
  throw Error('Unexpected network destination in sandbox');
};

try {
  const {Database}=await import(new URL('packages/db/src/index.js',root));
  const {createPaymentApp}=await import(new URL('apps/payment-api/src/index.js',root));
  gatewayDb=new Database({inMemory:true});
  app=createPaymentApp(gatewayDb);
  app.rawServer.listen(0,'127.0.0.1');
  await once(app.rawServer,'listening');
  endpoint='http://127.0.0.1:'+app.rawServer.address().port;
  assert.equal((await local('/health')).status,200);
  const {merchantRepo,accountRepo,customerRepo,customerSessionRepo}=app.context;
  const apiKey=key(), webhookSecret=key();
  const merchant=merchantRepo.create({businessName:'KPM Sandbox',slug:'kpm-test',
    contactEmail:'test@example.invalid',contactPhone:'0000000000',
    webhookUrl:callback,apiKey,webhookSecret});
  const merchantId=merchant.id;
  accountRepo.create({merchantId,upiId:upi,payeeName:'KPM Sandbox'});
  Object.assign(env,{MANUAL_UPI_ENABLED:'true',MERCHANT_UPI_ID:upi,MERCHANT_UPI_NAME:'KPM Sandbox',
    ALLOWED_ORIGIN:store,YOUPI_API_URL:api,YOUPI_CHECKOUT_URL:checkout,YOUPI_MERCHANT_ID:merchantId,
    YOUPI_MERCHANT_API_KEY:apiKey,YOUPI_WEBHOOK_SECRET:webhookSecret,YOUPI_ENABLED:'true'});
  console.log('PASS 1/4  YouPI API and temporary merchant ready');
  const order=await request('youpi-sandbox-request-01',[{variantId:'v1',quantity:1}]);
  assert.equal(order.status,201);
  const {id}=await order.json();
  assert.equal((await call('/orders/'+id,'admin','PATCH',{status:'accepted'})).status,200);
  async function open(){
    const res=await call('/portal/youpi','customer','POST',{id});
    assert.equal(res.status,200,'KPM rejected the checkout. Gateway HTTP status '+startStatus);
    return (await res.json()).data.checkoutUrl;
  }
  const url=await open();
  assert.equal(await open(),url,'Retry returned a second checkout');
  const paymentId=url.split('/').pop();
  const session=app.context.sessionRepo.findById(paymentId);
  assert.equal(session.orderId,id);
  assert.equal(Number(session.amountPaise),500);
  assert.equal(session.method,'MANUAL_UPI');
  assert.equal(session.returnUrl,store+'/KPM-design/customer/#orders');
  console.log('PASS 2/4  KPM order accepted, INR 5.00 test checkout created and reused');
  const customer=customerRepo.create({merchantId,name:'Test customer',email:'buyer@example.invalid',mobileNumber:'9000000000'});
  const {token}=customerSessionRepo.create({customerId:customer.id});
  async function post(action,data){
    const res=await local('/api/v1/checkout/'+paymentId+'/'+action,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    assert.equal(res.status,200,'Checkout '+action+' HTTP '+res.status);
    return res.json();
  }
  await post('bind-customer',{customerId:customer.id,token});
  const utr='123456789012';
  assert.equal((await post('manual-utr',{utr})).status,'PENDING_VERIFICATION');
  for(let i=0;i<100&&!received;i++)await sleep(50);
  assert.equal(received?.status,200,'KPM did not acknowledge the signed webhook');
  const claims=()=>db.prepare('SELECT order_id,reference,amount_minor,status FROM payment_claims').all();
  assert.deepEqual(claims().map(r=>[r.order_id,r.reference,r.amount_minor,r.status]),[[id,utr,500,'pending']]);
  console.log('PASS 3/4  Signed YouPI webhook created one pending KPM reference');
  const replay=await worker.fetch(new Request(callback,received.opts),env);
  assert.equal(replay.status,200);
  assert.equal(claims().length,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM payments').get().n,0);
  assert.equal((await call('/portal/dispatch','admin','POST',{id,status:'packed'})).status,409);
  console.log('PASS 4/4  Replay ignored, payment unverified and dispatch blocked');
} finally {
  globalThis.fetch=nativeFetch;
  if(app){
    app.destroy();
    app.rawServer.closeAllConnections();
    app.rawServer.close();
  }
  gatewayDb?.close();
  db.close();
}
