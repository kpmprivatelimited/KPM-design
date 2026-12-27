import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from '../fixtures/commerce.mjs';

test('published announcements, guarded edits, image lifecycle and deletion',async()=>{
 const {db,call}=await setup();
 try{
  const path='/portal/campaigns';
  const list=async()=> (await (await call('/public',null)).json()).data;
  const data={title:'Weekend special',description:'Fresh arrivals',kind:'announcement',variantId:'v3',theme:'ocean',image:'/9j/2Q=='};
  assert.equal((await call(path,'customer','POST',data)).status,403);
  assert.equal((await call(path,'admin','POST',{...data,variantId:'missing'})).status,409);
  assert.equal((await call(path,'admin','POST',{...data,image:'invalid'})).status,400);
  assert.equal((await call(path,'admin','POST',{...data,variantId:null,kind:'offer'})).status,400);
  assert.ok((await (await call('/portal/campaign-products','admin')).json()).data.some(x=>x.id==='v3'));
  const result=await call(path,'admin','POST',data);assert.equal(result.status,200);
  const [{id,theme,variantId,kind,imageRevision:revision}]=await list();
  assert.equal(theme,data.theme);assert.equal(variantId,'v3');assert.equal(kind,'announcement');
  const image=rev=>call('/campaign-images/'+id+'?v='+rev,null);
  assert.equal((await image(revision)).status,200);
  assert.equal((await call(path,'admin','POST',{id,status:'archived'})).status,200);
  assert.equal((await list()).length,0);assert.equal((await image(revision)).status,404);
  await call(path,'admin','POST',{id,status:'published'});
  const edit={...data,id,revision,kind:'offer',theme:'rose',image:undefined,variantId:'v2'};
  assert.equal((await call(path,'partner','PATCH',edit)).status,403);
  assert.equal((await call(path,'admin','PATCH',edit)).status,200);
  assert.equal((await call(path,'admin','PATCH',edit)).status,409);
  const [updated]=await list();assert.equal(updated.kind,'offer');assert.equal(updated.variantId,'v2');
  assert.equal((await image(updated.imageRevision)).status,200);
  db.exec("UPDATE products SET status='archived' WHERE id='two'");
  assert.equal((await list()).length,0);
  assert.equal((await call(path,'admin','DELETE',{id,revision:updated.imageRevision})).status,200);
  assert.equal(db.prepare('SELECT count(*) n FROM portal_campaign_designs').get().n,0);
 }finally{db.close()}
});
