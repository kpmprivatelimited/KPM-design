import {readFileSync} from "node:fs";
import worker from "../src/index.js";
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,"0")).join("");
export async function setup(){
 const {DatabaseSync}=await import("node:sqlite");
 const db=new DatabaseSync(":memory:");
 for(const file of ["0001_initial.sql","0002_marketplace_categories.sql","0003_customer_auth.sql","0004_email_quota.sql","0005_commerce_requests.sql","0006_staff_auth.sql","../account-auth/account-auth.sql","../account-auth/security.sql","0007_portals.sql","0008_operations.sql","0009_invoice_profile.sql","0010_checkout.sql","0011_youpi.sql","0012_open_order_limit.sql","0013_category_images.sql","0014_campaign_designs.sql","0015_campaign_schedule.sql","0016_review_photos.sql","0017_loyalty_rewards.sql","0018_order_invoice_numbers.sql","0019_order_display_numbers.sql","../account-auth/login-monitor.sql"])db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 const token={customer:"1".repeat(64),other:"2".repeat(64),admin:"3".repeat(64),partner:"4".repeat(64),second:"5".repeat(64),noMFA:"6".repeat(64)};
 const tm=Math.floor(Date.now()/1000);
 for(const [name,role] of Object.entries({customer:"customer",other:"customer",admin:"admin",partner:"partner",second:"partner",noMFA:"admin"})){
 db.prepare("INSERT INTO users(id,email,password_hash,status) VALUES(?,?,?,'active')").run(name,name+"@example.test","test");
 db.prepare("INSERT INTO user_roles(user_id,role_id) SELECT ?,id FROM roles WHERE code=?").run(name,role);
 if(role==="customer")db.prepare("INSERT INTO auth_sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)").run(await hash(token[name]),name,tm,tm+3600);
 else db.prepare("INSERT INTO commerce_staff_sessions(token_hash,user_id,role,mfa_verified_at,expires_at) VALUES(?,?,?,?,?)").run(await hash(token[name]),name,role,name==="noMFA"?0:tm,tm+3600);
 }
 db.exec("INSERT INTO partner_profiles(id,user_id,legal_name,display_name,approval_status) VALUES('p1','partner','One','One','approved'),('p2','second','Two','Two','approved'); INSERT INTO products(id,partner_id,name,status,ownership_type) VALUES('one','p1','One','published','partner'),('two','p2','Two','published','partner'),('own',NULL,'Own','published','kpm'); INSERT INTO product_variants(id,product_id,price_minor) VALUES('v1','one',500),('v2','two',700),('v3','own',900); INSERT INTO inventory(variant_id,quantity) VALUES('v1',5),('v2',3),('v3',4);");
 const env={COMMERCE_ENABLED:"true",AUTH_ENABLED:"true",STAFF_AUTH_ENABLED:"true",DB:{prepare(sql){const make=(args=[])=>({bind(...v){return make(v)},async first(){return db.prepare(sql).get(...args)||null},async run(){if(/\bRETURNING\b/i.test(sql)){const results=db.prepare(sql).all(...args);return {success:true,results,meta:{changes:results.length}}}const r=db.prepare(sql).run(...args);return{success:true,meta:{changes:r.changes}}},async all(){return{results:db.prepare(sql).all(...args)}}});return make();},async batch(statements){db.exec("BEGIN");try{const output=[];for(const statement of statements)output.push(await statement.run());db.exec("COMMIT");return output;}catch(e){db.exec("ROLLBACK");throw e;}}}};
 const call=(path,who,method="GET",payload)=>worker.fetch(new Request("https://kpm.test/api/commerce"+path,{method,headers:{"content-type":"application/json",...(who?{authorization:"Bearer "+token[who]}:{})},...(payload?{body:JSON.stringify(payload)}:{})}),env);
 const request=(key,items)=>call("/orders","customer","POST",{requestKey:key,items});
 const qty=v=>db.prepare("SELECT quantity FROM inventory WHERE variant_id=?").get(v).quantity;
 return{db,env,call,request,qty};
}
