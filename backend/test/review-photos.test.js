import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from '../fixtures/commerce.mjs';
import worker from '../src/index.js';

test('review photos and product averages share the same approval gate',async()=>{
 const {db,env,call,request}=await setup();
 try{
  const jpeg='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAAFAAUBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';
  const path='/portal/reviews',submit=data=>call(path,'customer','POST',data);
  const score=async()=>{
   const res=await worker.fetch(new Request('https://test/api/products'),env);
   const products=(await res.json()).data;
   return products.find(p=>p.id==='own');
  };
  const list=async()=> (await(await call('/public?variant=v3',null)).json()).data;
  const item=async()=>{
   const order=await (await request(crypto.randomUUID(),[{variantId:'v3',quantity:1}])).json();
   db.prepare("UPDATE orders SET status='delivered' WHERE id=?").run(order.id);
   return db.prepare("SELECT id FROM order_items WHERE order_id=?").get(order.id).id;
  };
  const input={id:await item(),body:'Great',rating:4,photos:[jpeg,jpeg]};
  for(const photos of [['malformed'],[jpeg,jpeg,jpeg,jpeg],['/9j/2Q==']])assert.equal((await submit({...input,photos})).status,400);
  const {id}=(await (await submit(input)).json()).data;
  const preview='/portal/review-photo?id='+id+'&position=0';
  const photo=()=>call('/review-photos/'+id+'/0',null);
  assert.equal((await photo()).status,404);
  assert.equal((await call(preview,'customer')).status,403);
  assert.equal((await call(preview,'partner')).status,403);
  assert.equal((await (await call(preview,'admin')).json()).data,jpeg);
  assert.equal((await score()).averageRating,undefined);
  assert.deepEqual(await list(),[]);
  assert.equal((await submit(input)).status,409);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM review_photos").get().n,2);
  const moderate=(id,status,previous='pending')=>call(path,'admin','POST',{id,status,previous});
  await moderate(id,'approved');
  assert.equal(Buffer.from(await (await photo()).arrayBuffer()).toString('base64'),jpeg);
  assert.equal((await list())[0].photoCount,2);
  for(const rating of [3,4]){
   const next=(await (await submit({id:await item(),body:'Good',rating})).json()).data;
   await moderate(next.id,'approved');
  }
  assert.equal((await score()).averageRating,3.7);
  assert.equal((await score()).reviewCount,3);
  assert.equal((await list())[0].averageRating,3.7);
  await moderate(id,'rejected','approved');
  assert.equal((await photo()).status,404);
  assert.equal((await score()).averageRating,3.5);
  assert.equal((await list()).length,2);
 }finally{db.close()}
});
