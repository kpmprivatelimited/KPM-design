import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const file=n=>readFileSync(new URL(n,import.meta.url),'utf8');
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(file('schema.sql')+file('security.sql')+file('catalogue-fixture.sql')+file('catalogue.sql')+file('../migrations/0013_category_images.sql'));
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
 async function call(method,path,data,status=200){
  const r=await handleCommerce(new Request('https://test.invalid/api/commerce/catalogue'+path,{method,headers:{Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(data)}),env,{});
  const result=await r.json();assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(result));return result;
 }
 if(i>1){await call('PATCH','/products/item',{name:'blocked'},403);await call('GET','/products/item',undefined,403);await call('POST','/categories',{name:'denied'},403);await call('DELETE','/products/abc',undefined,403);continue;}
 const c=(await call('POST','/categories',{name:'Test'},201)).id;
 await call('POST','/categories',{name:'TEST'},409);
 const record={category:c,name:'Example',description:'Listing',status:'published',price:1200,mrp:1400,stock:8,sku:'UNIQUE',photos:['/9j/2Q==']};
 const p=(await call('POST','/products',record,201)).id;
 await call('POST','/products',record,409);
 const data=await call('GET','');assert.equal(data.products.length,1);assert.equal(data.products[0].status,'published');
 const item='/products/'+p,group='/categories/'+c;
 await call('PATCH',group,{name:'Updated',previousName:'Test'});
 await call('PATCH',group,{name:'Overwritten',previousName:'Test'},409);
 assert.equal((await call('GET','')).categories[0].name,'Updated');
 const before=await call('GET',item);
 const edit={...before,name:'Updated listing',price:1300,unit:'500 g',photos:undefined};
 await call('PATCH',item,edit);
 await call('PATCH',item,edit,409);
 const after=await call('GET',item);
 assert.equal(after.name,edit.name);assert.equal(after.price,1300);assert.equal(after.unit,'500 g');
 assert.deepEqual(after.photos,record.photos);assert.equal(after.status,'published');
 await call('PATCH',item,{...after,photos:[],status:'draft'});
 const draft=await call('GET',item);assert.equal(draft.photos.length,0);assert.equal(draft.status,'draft');
 await call('PATCH',item,{...draft,status:'published',photos:record.photos});
 await call('PATCH','/categories/'+c,{active:false},409);
 await call('DELETE','/categories/'+c,undefined,409);
 await call('PATCH','/products/'+p,{active:false});
 await call('PATCH','/categories/'+c,{active:false});
 await call('PATCH','/products/'+p,{active:true},409);
 await call('PATCH','/categories/'+c,{active:true});await call('PATCH','/products/'+p,{active:true});
 sqlite.exec("INSERT INTO carts(id,customer_id) VALUES('cart','super');INSERT INTO cart_items SELECT 'item','cart',id,1 FROM product_variants");
 await call('DELETE','/products/'+p,undefined,409);
 assert.equal((await call('GET','')).products[0].stock,8);
 sqlite.exec("DELETE FROM cart_items;DELETE FROM carts");
 await call('DELETE','/products/'+p);await call('DELETE','/categories/'+c);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM kpm_product_photos').get().n,0);
}
console.log('Catalogue permissions, publication, conflicts, removal and deletion passed');
