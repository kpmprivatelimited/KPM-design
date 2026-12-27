// Run against the private bundle with in-memory SQLite, never production.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const {default:worker,Sandbox}=await import(pathToFileURL(resolve(process.argv[2])));
const db=new DatabaseSync(':memory:');
const state={blockConcurrencyWhile:fn=>fn(),storage:{
  sql:{exec(sql,...args){
    if(sql.includes('CREATE TABLE')){db.exec(sql);return {toArray:()=>[]}}
    const result=db.prepare(sql).all(...args);
    return {toArray:()=>result};
  }},
  transactionSync(fn){
    db.exec('BEGIN');
    try{const result=fn();db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  },
  getAlarm(){return null},setAlarm(){}
}};
let box=new Sandbox(state);
const env={LAB:{get:()=>({fetch:(url,init)=>box.fetch(new Request(url,init))}),idFromName:s=>s}};
const origin='https://lab.example',token=crypto.randomUUID();
const send=(action,t=token,source=origin)=>worker.fetch(new Request(origin+'/'+action,{
  method:'POST',headers:{'X-Sandbox-Session':t,origin:source}
}),env);
async function run(action,expected,t){
  const res=await send(action,t);
  assert.equal(res.status,200);
  const data=await res.json();
  assert.equal(data.stage,expected);
  return data;
}
assert.equal((await send('create',token,'https://different.example')).status,403);
assert.equal((await send('replay','bad')).status,403);
await run('state','ready');
const a=await run('create','active');
assert.equal((await run('create','active')).order,a.order);
assert.equal((await send('replay')).status,409);
await run('state','ready',crypto.randomUUID());
const claim=await run('submit','pending');
box=new Sandbox(state);
await run('state','pending');
assert.equal((await run('replay','replayed')).reference,claim.reference);
assert.equal(db.prepare('SELECT count(*) n FROM payment_claims').get().n,1);
await run('reset','ready');
for(const table of ['orders','payment_sessions','portal_youpi_sessions','payment_claims']){
  assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
}
await run('create','active');
db.exec('UPDATE orders SET expires=0');
await box.alarm();
await run('state','ready');
console.log('PASS sandbox isolation, persistence, replay, reset and expiry');
db.close();
