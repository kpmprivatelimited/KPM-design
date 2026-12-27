// Test-only. A SQLite Durable Object is the only binding. No live accounts,
// merchant keys, arbitrary orders, outbound requests or payment approvals.
import page from './page.html.txt';
import {PaymentSessionRepository} from '@youpi/db';
import {WebhookEngine} from '@youpi/core';
import {generateHmac} from '@youpi/common';
import {youpiWebhook} from '../../account-auth/commerce.js';
import mapping from '../../migrations/0011_youpi.sql';

const json = (value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}});
const tokenPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const id=()=>crypto.randomUUID();

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/' && ['GET','HEAD'].includes(request.method)){
      const nonce=id();
      return new Response(page.replaceAll('NONCE',nonce),{headers:{
        'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex'
      }});
    }
    if(url.pathname==='/health' && request.method==='GET')return json({sandbox:true,livePayments:false});
    if(!['/state','/create','/submit','/replay','/reset'].includes(url.pathname))return json({error:'Unknown action'},404);
    const token=request.headers.get('X-Sandbox-Session');
    if(request.method!=='POST'||(request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin)||request.headers.get('Sec-Fetch-Site')==='cross-site'||!tokenPattern.test(token)||Number(request.headers.get('Content-Length'))>0)
      return json({error:'Use the sandbox page.'},403);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
    const owner=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
    try{
      return await env.LAB.get(env.LAB.idFromName('kpm-synthetic')).fetch('https://lab.invalid'+url.pathname,{headers:{owner}});
    }catch{
      return json({error:'Sandbox unavailable. Refresh and try again.'},503);
    }
  }
};

// Only the repository operations used by the YouPI session and KPM webhook.
function storageAdapter(storage){
  const run=(sql,values=[])=>storage.sql.exec(sql,...values).toArray();
  const first=(sql,values)=>run(sql,values)[0]||null;
  const transaction=fn=>storage.transactionSync(fn);
  return {execute:run,queryOne:first,transaction,
    prepare:sql=>({bind:(...args)=>({first:()=>first(sql,args),exec:()=>run(sql,args)})}),
    batch:statements=>transaction(()=>statements.forEach(s=>s.exec()))};
}

export class Sandbox {
  constructor(state){
    this.state=state;
    this.db=storageAdapter(state.storage);
    this.repo=new PaymentSessionRepository(this.db);
    this.engine=new WebhookEngine({db:this.db,sessionRepo:this.repo});
    this.db.execute(`
      CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, customer_id TEXT UNIQUE,
        status TEXT, total_minor INTEGER, expires INTEGER, replay INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS payment_sessions(id TEXT PRIMARY KEY,merchant_id TEXT,customer_id TEXT,
        receiving_account_id TEXT,order_id TEXT UNIQUE REFERENCES orders(id) ON DELETE CASCADE,attempt_id TEXT,
        amount_paise INTEGER,currency TEXT,method TEXT,status TEXT,queue_position INTEGER,return_url TEXT,
        idempotency_key TEXT,device_id TEXT,verification_level INTEGER,verification_sources TEXT,
        verification_tag TEXT,metadata TEXT,created_at TEXT,updated_at TEXT,customer_utr TEXT,
        utr_submitted_at TEXT,completed_at TEXT);
      CREATE TABLE IF NOT EXISTS payment_claims(id TEXT PRIMARY KEY,
        order_id TEXT UNIQUE REFERENCES orders(id) ON DELETE CASCADE,customer_id TEXT,
        reference TEXT,amount_minor INTEGER,status TEXT CHECK(status='pending'),created_at INTEGER,updated_at INTEGER);
      CREATE TABLE IF NOT EXISTS config(slot INTEGER PRIMARY KEY,secret TEXT);
      CREATE TABLE IF NOT EXISTS quota(day INTEGER PRIMARY KEY,created INTEGER DEFAULT 0);
    `+mapping.replace('REFERENCES orders(id)','REFERENCES orders(id) ON DELETE CASCADE'));
  }
  async alarm(){
    this.db.execute('DELETE FROM orders WHERE expires<=unixepoch()');
    if(this.db.queryOne('SELECT 1 FROM orders LIMIT 1'))await this.state.storage.setAlarm(Date.now()+3600000);
  }
  async fetch(req){
    return this.state.blockConcurrencyWhile(async()=>{
      const who=req.headers.get('owner'),action=new URL(req.url).pathname;
      const {execute,queryOne,transaction}=this.db;
      const now=Math.floor(Date.now()/1000),day=Math.floor(now/86400);
      execute('DELETE FROM orders WHERE customer_id=? AND (expires<=? OR ?=1)',[who,now,Number(action==='/reset')]);
      const order=()=>queryOne('SELECT * FROM orders WHERE customer_id=?',[who]);
      let current=order();
      if(!current && action==='/create'){
        if((queryOne('SELECT created FROM quota WHERE day=?',[day])?.created||0)>=120)
          return json({error:'Daily sandbox limit reached. Try again tomorrow.'},429);
        if(await this.state.storage.getAlarm()===null)await this.state.storage.setAlarm(Date.now()+3600000);
        transaction(()=>{
          execute('DELETE FROM quota WHERE day<>?',[day]);
          execute('INSERT INTO quota VALUES(?,1) ON CONFLICT(day) DO UPDATE SET created=created+1',[day]);
          const orderId=id();
          execute("INSERT INTO orders(id,customer_id,status,total_minor,expires) VALUES(?,?,'accepted',500,?)",[orderId,who,now+86400]);
          const session=this.repo.create({merchantId:'kpm-test',orderId,amountPaise:500,currency:'INR',
            method:'MANUAL_UPI',status:'ACTIVE',idempotencyKey:'test-'+orderId});
          execute('INSERT INTO portal_youpi_sessions(order_id,payment_id,amount) VALUES(?,?,500)',[orderId,session.id]);
        });
        current=order();
      }
      if(!current)return json({stage:'ready'});
      const oid=current.id;
      const mappingRow=()=>queryOne('SELECT * FROM portal_youpi_sessions WHERE order_id=?',[oid]);
      const sessionId=mappingRow().payment_id;
      let session=this.repo.findById(sessionId);
      if(action==='/replay'&&!mappingRow().delivery_id)return json({error:'Submit the test reference first.'},409);
      if(action==='/submit'||action==='/replay'){
        if(session.status==='ACTIVE'){
          const utr='0000'+String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
          session=this.repo.submitManualUtr(sessionId,utr);
        }
        const stamp=Date.now(),delivery=mappingRow().delivery_id||id();
        const payload=this.engine._buildPayload('MANUAL_REVIEW',session,delivery,stamp);
        execute('INSERT OR IGNORE INTO config VALUES(1,?)',[id()+id()]);
        const body=JSON.stringify(payload),secret=queryOne('SELECT secret FROM config WHERE slot=1').secret;
        const signed=generateHmac(stamp+'.'+body,secret);
        const config={DB:this.db,YOUPI_ENABLED:'true',MANUAL_UPI_ENABLED:'true',
          MERCHANT_UPI_ID:'sandbox@invalid',MERCHANT_UPI_NAME:'Test',YOUPI_API_URL:'https://sandbox.invalid',
          YOUPI_MERCHANT_ID:'kpm-test',YOUPI_MERCHANT_API_KEY:id(),YOUPI_WEBHOOK_SECRET:secret};
        const r=await youpiWebhook(new Request('https://sandbox.invalid/api/commerce/youpi/webhook',{
          method:'POST',body,headers:{'Content-Type':'application/json','X-Gateway-Timestamp':String(stamp),
          'X-Gateway-Signature-V2':'sha256='+signed}}),config,{});
        if(!r.ok||mappingRow().delivery_id!==delivery)throw Error('Delivery failed');
        if(action==='/replay'&&!current.replay)execute('UPDATE orders SET replay=1 WHERE id=?',[oid]);
      }
      const claim=queryOne('SELECT reference FROM payment_claims WHERE order_id=? AND status=\'pending\' AND amount_minor=500',[oid]);
      return json({stage:claim?(order().replay?'replayed':'pending'):'active',
        order:oid.slice(0,8).toUpperCase(),reference:claim?.reference,expires:current.expires});
    });
  }
}
