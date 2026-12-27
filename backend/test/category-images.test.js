import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from '../fixtures/commerce.mjs';
import worker from '../src/index.js';

test('category image creation, stale edits, removal and visibility',async()=>{
 const {db,call,env}=await setup();
 try{
  const path='/catalogue/categories',image='/9j/2Q==',name='Image test';
  assert.equal((await call(path,'customer','POST',{name,image})).status,403);
  assert.equal((await call(path,'admin','POST',{name,image:'invalid'})).status,400);
  const created=await call(path,'admin','POST',{name,image});
  assert.equal(created.status,201);
  const {id}=await created.json();
  const category=async()=> (await (await call('/catalogue','admin')).json()).categories.find(c=>c.id===id);
  const revision=(await category()).imageRevision;
  assert.ok(revision);
  const publicRows=await (await worker.fetch(new Request('https://test/api/categories?includeEmpty=1'),env)).json();
  assert.equal(publicRows.data.find(c=>c.id===id).imageRevision,revision);
  const read=rev=>call('/category-images/'+id+'?v='+rev,null);
  const response=await read(revision);
  assert.equal(response.headers.get('Content-Type'),'image/jpeg');
  assert.equal(Buffer.from(await response.arrayBuffer()).toString('base64'),image);
  const edit=data=>call(path+'/'+id,'admin','PATCH',data);
  assert.equal((await edit({name,previousName:name})).status,200);
  assert.equal((await category()).imageRevision,revision);
  assert.equal((await edit({name,previousName:name,image,previousImage:revision})).status,200);
  const next=(await category()).imageRevision;
  assert.notEqual(next,revision);
  assert.equal((await read(revision)).status,404);
  assert.equal((await edit({name,previousName:name,image:null,previousImage:revision})).status,409);
  assert.equal((await edit({active:false})).status,200);
  assert.equal((await read(next)).status,404);
  await edit({active:true});
  assert.equal((await edit({name,previousName:name,image:null,previousImage:next})).status,200);
  assert.equal((await read(next)).status,404);
 }finally{db.close()}
});
