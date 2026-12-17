const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const src=readFileSync(__dirname+'/../assets/kpm-support.js','utf8');
const logic=src.slice(src.indexOf('    function silence('),src.indexOf('    function fallback('));
async function test(staff,incoming,expected){
 const nodes=[],call={ringing:true};
 const ctx={state:'running',currentTime:5,createBufferSource(){
   const n={connect(){},start(t){this.at=t},stop(t){this.stopAt=t},disconnect(){this.gone=true}};
   nodes.push(n);return n;
 }};
 const {ring,silence}=Function('ctx','call','staff','preload',logic+';return {ring,silence}')(ctx,call,staff,async key=>key);
 await ring(call,incoming);
 await ring(call,incoming);
 assert.deepEqual(nodes.map(n=>n.buffer),expected);
 assert.ok(nodes.every(n=>n.loop));
 if(expected.length===2){
  assert.equal(nodes[1].at-nodes[0].at,10);
  assert.equal(nodes[0].stopAt,nodes[1].at);
 }
 silence(call);
 assert.ok(nodes.every(n=>n.gone));
 assert.equal(call.ringing,false);
}
(async()=>{
 await test(false,false,['outgoing','waiting']);
 await test(true,false,['outgoing']);
 await test(true,true,['incoming']);
 await test(false,true,['incoming']);
 console.log('Ringtone direction, delay, duplicate prevention and cleanup passed');
})();
