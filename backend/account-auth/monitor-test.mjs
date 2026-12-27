import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const file=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(file('schema.sql')+file('security.sql')+file('catalogue-fixture.sql')+file('catalogue.sql')+`
CREATE TABLE orders(id TEXT PRIMARY KEY,customer_id TEXT NOT NULL REFERENCES users(id),status TEXT NOT NULL,total_minor INTEGER NOT NULL CHECK(total_minor>=0),currency TEXT NOT NULL DEFAULT 'INR',delivery_mode TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE commerce_order_requests(order_id TEXT PRIMARY KEY REFERENCES orders(id),customer_id TEXT NOT NULL REFERENCES users(id),request_key TEXT NOT NULL,request_fingerprint TEXT NOT NULL,UNIQUE(customer_id,request_key));
CREATE TABLE payments(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),provider TEXT NOT NULL,provider_reference TEXT,amount_minor INTEGER NOT NULL,status TEXT NOT NULL,verified_at TEXT);
CREATE TABLE refunds(id TEXT PRIMARY KEY,payment_id TEXT NOT NULL REFERENCES payments(id),amount_minor INTEGER NOT NULL,status TEXT NOT NULL,provider_reference TEXT);
CREATE TABLE shipments(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),provider TEXT,tracking_number TEXT,status TEXT NOT NULL,delivery_mode TEXT NOT NULL);
`);
sqlite.exec(file('../migrations/0019_order_display_numbers.sql'));
class Stmt{
 constructor(q,args=[]){this.q=q;this.args=args;}
 bind(...args){return new Stmt(this.q,args)}
 async first(){return sqlite.prepare(this.q).get(...this.args)||null}
 async all(){return {results:sqlite.prepare(this.q).all(...this.args)}}
 async run(){return {success:true,meta:sqlite.prepare(this.q).run(...this.args)}}
}
const DB={prepare:q=>new Stmt(q),batch:async list=>{
 sqlite.exec('BEGIN');try{const out=[];for(const s of list){if(/RETURNING/i.test(s.q))out.push(await s.all());else out.push(await s.run());}sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}
}};
import {handleCommerce} from './commerce.js';
import {createHash} from 'node:crypto';
const env={DB,COMMERCE_ENABLED:'true',AUTH_ENABLED:'true',STAFF_AUTH_ENABLED:'true'};
const now=Math.floor(Date.now()/1000);
sqlite.exec("PRAGMA foreign_keys=ON;INSERT INTO roles(code) VALUES('admin'),('customer'),('partner')");
for(const [i,user] of ['super','admin','customer','partner'].entries()){
 const token=String(i).repeat(64),hash=createHash('sha256').update(token).digest('hex'),role=i<2?'admin':user;
 sqlite.prepare("INSERT INTO users(id,password_hash,status) VALUES(?,'fake','active')").run(user);
 sqlite.prepare("INSERT INTO user_roles SELECT ?,id FROM roles WHERE code=?").run(user,role);
 if(!i)sqlite.exec("INSERT INTO account_super_admin VALUES(1,'super')");
 if(role==='partner')sqlite.exec("INSERT INTO partner_profiles(id,user_id,legal_name,display_name,approval_status) VALUES('test','partner','Partner','Partner','approved')");
 if(role==='customer')sqlite.prepare("INSERT INTO auth_sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)").run(hash,user,now,now+900);
 else sqlite.prepare("INSERT INTO commerce_staff_sessions VALUES(?,?,?,?,?,NULL)").run(hash,user,role,now,now+900);
 const monitor=async(q='from=2026-12-16&to=2026-12-16')=>handleCommerce(new Request('https://test.invalid/api/commerce/monitor?'+q,{headers:{Authorization:'Bearer '+token}}),env,{});
 if(i>1){assert.equal((await monitor()).status,403);continue;}
 assert.equal((await monitor('from=2026-02-30&to=2026-03-01')).status,400);
 if(!i){
   const empty=await (await monitor()).json();assert.equal(empty.items.length,0);
   const add=sqlite.prepare("INSERT INTO orders VALUES(?,'super','accepted',1500,'INR','kpm',?)");
   add.run("a","2026-12-15 18:30:00");add.run("b","2026-12-16 18:30:00");
   for(let k=0;k<200;k++)add.run("z"+k,"2026-12-16 01:15:00");
   sqlite.exec("INSERT INTO payments(id,order_id,provider,amount_minor,status) VALUES('p','a','test',1500,'paid');INSERT INTO refunds(id,payment_id,amount_minor,status) VALUES('r','p',350,'processed');INSERT INTO shipments(id,order_id,status,delivery_mode) VALUES('s','a','delivered','kpm');INSERT INTO categories(id,name) VALUES('c','Example')");
 }
 const first=await (await monitor()).json();assert.equal(first.items.length,200);assert.equal(first.catalogue.categories,1);
 assert.equal(first.items[0].day,'2026-12-16');assert.equal(first.items[0].refunds[0].amount,350);
 assert.equal(first.items[0].shipments[0].status,'delivered');
 const next=await (await monitor('from=2026-12-16&to=2026-12-16&after='+first.next)).json();
 assert.equal(next.items.length,1);assert.equal(next.next,null);
}
console.log('Dashboard dates, pagination, shipments, refunds and permissions passed');
