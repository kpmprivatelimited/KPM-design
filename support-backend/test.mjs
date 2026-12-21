import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import worker from "./src/index.js";
const db=new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
const DB={
  prepare(query){
    const s=db.prepare(query);
    let args=[];
    return {
      bind(...a){args=a;return this},
      first:()=>s.get(...args),
      all:()=>({results:s.all(...args)}),
      run:()=>({meta:s.run(...args)})
    };
  },
  batch:statements=>statements.map(s=>s.run())
};
const origin="https://portal.example";
const env={DB,ALLOWED_ORIGINS:origin,KPM_AUTH_API_ORIGIN:"https://auth.example"};
let chatAccess;
const users={a:"customer",b:"partner",c:"admin",d:"admin",e:"customer",f:"super_admin"};
globalThis.fetch=async(url,{headers})=>{
  assert.equal(url,"https://auth.example/api/auth/account/me");
  const id=headers.authorization.at(-1);
  return Response.json({user:{id,role:users[id],access:id==="c"&&chatAccess?{chat:chatAccess}:undefined,superAdmin:id==="d"}});
};
async function call(user,path,method="GET",body,status=200){
  const req=new Request("https://support.example/api/support/"+path,{method,headers:{origin,authorization:"Bearer "+user.repeat(64),"Content-Type":"application/json"},body:JSON.stringify(body)});
  const r=await worker.fetch(req,env);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"),origin);
  assert.equal(r.status,status,user+path+" "+r.status);
  return r.json();
}
const url="https://support.example/health";
assert.equal((await worker.fetch(new Request(url,{headers:{origin:origin+".evil.example"}}),env)).status,403);
assert.equal((await worker.fetch(new Request(url,{method:"OPTIONS",headers:{origin}}),env)).status,204);
const list="conversations";
await call("",list,"GET",undefined,401);
const a=(await call("a",list,"POST",{},201)).id;
const b=(await call("b",list,"POST",{},201)).id;
assert.equal(db.prepare("SELECT count(*) n FROM support_tickets").get().n,2);
const path=list+"/"+a+"/";
await call("b",path+"messages","GET",undefined,403);
await call("e",path+"messages","POST",{body:"wrong account"},403);
await call("c",list,"GET",undefined,403);
await call("c","access","PATCH",{userId:"c",enabled:true},403);
await call("d","access","PATCH",{userId:"c",enabled:true});
assert.equal((await call("c",list)).conversations.length,2);
chatAccess="none";
await call("c",list,"GET",undefined,403);
chatAccess="view";
assert.equal((await call("c",list)).conversations.length,2);
await call("c",list,"POST",{},403);
await call("c","calls","POST",{},403);
chatAccess="full";
assert.equal((await call("c",list)).conversations.length,2);
chatAccess=undefined;
// The explicit super_admin role must receive the same full inbox access as
// the legacy admin + superAdmin flag representation.
assert.equal((await call("f",list)).conversations.length,2);
assert.equal((await call("b",list)).conversations[0].id,b);

await call("a",path+"assign","PATCH",{assignedTo:"c"},403);
await call("b",list+"/"+b+"/assign","PATCH",{assignedTo:"c"},403);
console.log("Agent assignment permission: PASS");
await call("c",path+"assign","PATCH",{});
await call("c",path+"status","PATCH",{status:"in_progress"});
await call("a","customer-history?customer=a","GET",undefined,403);
await call("a",path+"activity","GET",undefined,403);
assert.equal((await call("c","customer-history?customer=a")).rows[0].ticketStatus,"in_progress");
assert.equal((await call("d","customer-history?customer=e")).rows.length,0);
assert.equal((await call("c","customer-history?customer=a&offset=1")).rows.length,0);
assert.ok((await call("d",path+"activity")).rows.some(x=>x.kind==="conversation.assigned"&&x.actor));
assert.equal((await call("c",list)).conversations.find(x=>x.id===a).status,"in_progress");
await call("c",path+"status","PATCH",{status:"resolved"});
assert.equal((await call("c",list)).conversations.find(x=>x.id===a).status,"resolved");
await call("c",path+"status","PATCH",{status:"open"});

const previous=(await call("a",path+"messages")).messages.at(-1);
await call("a",path+"read","POST",{seq:previous.seq});
assert.equal((await call("a",list)).conversations[0].unread,0);
await call("a",path+"messages","POST",{body:"hello"},201);
await call("c",path+"messages","POST",{body:"reply"},201);
assert.equal((await call("a",list)).conversations[0].unread,1);
const last=(await call("a",path+"messages")).messages.at(-1);
assert.equal(last.body,"reply");
await call("a",path+"read","POST",{seq:last.seq});
assert.equal((await call("a",list)).conversations[0].unread,0);
await call("a",path+"ticket","POST",{},403);
assert.equal((await call("c",path+"ticket","POST",{})).ticket.conversation_id,a);
await call("d","access","PATCH",{userId:"c",enabled:false});
await call("c",path+"messages","GET",undefined,403);
console.log("Support access, isolation, assignment, ticket and unread checks passed");
await call("d","access","PATCH",{userId:"c",enabled:true});
await call("b","calls","POST",{conversationId:a},403);
await call("a","calls","POST",{conversationId:a,calleeId:"b"},403);
const voice=await call("a","calls","POST",{conversationId:a},201);
const cp="calls/"+voice.id+"/";
await call("b",cp+"signal","GET",undefined,403);
await call("d",cp+"recording-consent","POST",{consent:true},403);
env.TURN_CONFIG=JSON.stringify({id:"test-key",token:"server-only"});
const accountFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 if(!url.startsWith("https://rtc.live.cloudflare.com/"))return accountFetch(url,options);
 assert.equal(options.redirect,"manual");
 assert.equal(options.headers.Authorization,"Bearer server-only");
 assert.equal(JSON.parse(options.body).ttl,7500);
 return Response.json({iceServers:[{urls:["turn:turn.cloudflare.com:3478?transport=udp","turns:turn.cloudflare.com:443?transport=tcp","turn:other.example:3478"],username:"limited",credential:"short-lived"}]});
};
await call("b",cp+"ice-servers","POST",{},403);
await call("d",cp+"ice-servers","POST",{},403);
for(const actor of ["a","c"]){
 const ice=await call(actor,cp+"ice-servers","POST",{});
 assert.equal(ice.iceServers[0].urls.length,2);
 assert(!JSON.stringify(ice).includes("server-only"));
 await call(actor,cp+"ice-servers","POST",{},429);
}
await call("a",cp+"signal","POST",{type:"offer",data:{sdp:"test"}},201);
assert.equal((await call("c",cp+"signal")).events.length,1);
await call("c",cp+"status","POST",{status:"accepted"});
await call("c",cp+"signal","POST",{type:"answer",data:{sdp:"test"}},201);
await call("a",cp+"recording-consent","POST",{consent:true},403);
assert.equal((await call("c",cp+"recording-consent","POST",{consent:true})).recordingStatus,"consent_pending");
assert.equal((await call("a",cp+"signal")).recording,"consent_pending");
await call("a",cp+"recording-consent","POST",{consent:true});
assert.equal((await call("c",cp+"recording-consent","POST",{consent:true})).recordingStatus,"consented");
await call("a",cp+"recording-consent","POST",{consent:false});
assert.equal((await call("c",cp+"signal")).recording,"rejected");
await call("a",cp+"status","POST",{status:"ended"});
await call("b",path+"history","GET",undefined,403);
assert.equal((await call("a",path+"history")).calls[0].status,"ended");
await call("c",cp+"signal","GET",undefined,409);
console.log("Call authorization and signalling checks passed");

// Recording storage and access-control tests
const savedCall=(await call(
  "a","calls","POST",{conversationId:a},201
)).id;

const savedPath="calls/"+savedCall+"/";

await call("c",savedPath+"status","POST",{status:"accepted"});


assert.equal(
  (await call("c",savedPath+"recording","POST",{action:"start"})).recordingStatus,
  "notifying"
);
assert.equal(
  (await call("a",savedPath+"signal")).recording,
  "notifying"
);
await call("a",savedPath+"recording","POST",{action:"notified"});
assert.equal((await call("c",savedPath+"signal")).recording,"recording");
await call("c",savedPath+"recording","POST",{action:"stop"});

const audioBytes=new Uint8Array([
  0x1a,0x45,0xdf,0xa3,1,2,3,4
]);

async function uploadRecording(actor,expected,thread=path,voice=savedCall){
  const response=await worker.fetch(new Request(
    "https://support.example/api/support/"+
    thread+"files?call="+voice,{
      method:"POST",
      headers:{
        origin,
        authorization:"Bearer "+actor.repeat(64),
        "Content-Type":"audio/webm",
        "Content-Length":String(audioBytes.length)
      },
      body:audioBytes
    }
  ),env);

  assert.equal(response.status,expected);
  return response.json();
}

await uploadRecording("a",403);
await uploadRecording("b",403);

const saved=await uploadRecording("c",201);
assert(saved.id);

const filePath=path+"files?id="+saved.id+"&part=0";

const recordingFile=await call("c",filePath);

assert.deepEqual(
  Uint8Array.from(atob(recordingFile.data),x=>x.charCodeAt(0)),
  audioBytes
);

await call("d",filePath);
await call("a",filePath,"GET",undefined,403);
await call("b",filePath,"GET",undefined,403);

const staffHistory=await call("c",path+"history");

assert.equal(
  staffHistory.calls.find(x=>x.id===savedCall).recording_id,
  saved.id
);

const customerHistory=await call("a",path+"history");

assert.equal(
  customerHistory.calls.find(x=>x.id===savedCall).recording_id,
  null
);

await call("a",savedPath+"status","POST",{status:"ended"});

console.log("Recording storage and retrieval: PASS");
console.log("Recording access restrictions: PASS");
console.log("Recording history integration: PASS");


// Verify existing D1 attachments remain accessible.
const legacyBytes = Buffer.from("KPM legacy attachment");

db.prepare(
  "INSERT INTO support_files(id,conversation_id,actor_id,name,mime,bytes,parts) VALUES(?,?,?,?,?,?,?)"
).run(
  "legacy-file",a,"a","legacy.txt",
  "text/plain",legacyBytes.length,1
);

db.prepare(
  "INSERT INTO support_file_parts(file_id,part,data) VALUES(?,?,?)"
).run("legacy-file",0,legacyBytes.toString("base64"));

db.prepare(
  "INSERT INTO support_messages(id,conversation_id,sender_id,body,message_type,attachment_key,attachment_name,attachment_type,attachment_size) VALUES(?,?,?,?,?,?,?,?,?)"
).run(
  "legacy-message",a,"a","legacy.txt",
  "attachment","legacy-file","legacy.txt",
  "text/plain",legacyBytes.length
);

for(const actor of ["a","c","d","b","e"]){
  const response=await worker.fetch(new Request(
    "https://support.example/api/support/"+
    path+"attachments?messageId=legacy-message",{
      headers:{
        origin,
        authorization:"Bearer "+actor.repeat(64)
      }
    }
  ),env);

  const allowed=["a","c","d"].includes(actor);
  assert.equal(response.status,allowed?200:403);

  if(allowed){
    assert.equal(await response.text(),"KPM legacy attachment");
  }
}

console.log("Legacy D1 attachment compatibility: PASS");

env.SUPPORT_ENV="production";
assert.equal((await worker.fetch(new Request("https://support.example/api/support/conversations"),env)).status,503);
env.ACCOUNTS={async fetch(req){
 assert.equal(this,env.ACCOUNTS);
 assert(req instanceof Request);
 assert.equal(req.url,"https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/auth/account/me");
 assert.equal(req.redirect,"manual");
 return globalThis.fetch("https://auth.example/api/auth/account/me",{headers:{authorization:req.headers.get("authorization")}});
}};
const rc="calls/"+(await call("c","calls","POST",{conversationId:a},201)).id+"/";
await call("c",rc+"recording","POST",{action:"start"},409);
await call("a",rc+"status","POST",{status:"accepted"});
await call("a",rc+"recording","POST",{action:"start"},403);

assert.equal(
  (await call("c",rc+"recording","POST",{action:"start"})).recordingStatus,
  "notifying"
);
assert.equal((await call("a",rc+"signal")).recording,"notifying");
await call("a",rc+"recording","POST",{action:"notified"});
assert.equal((await call("c",rc+"signal")).recording,"recording");
await call("a",rc+"recording","POST",{action:"stop"},403);
await call("c",rc+"recording","POST",{action:"stop"});
assert.equal((await call("c",rc+"signal")).recording,"stopped");
await call("c",rc+"recording","POST",{action:"start"},403);
await call("c",rc+"status","POST",{status:"ended"});
const back=await call("c","calls","POST",{conversationId:a},201);
assert.equal((await call("a","incoming")).call.id,back.id);
assert.equal((await call("b","incoming")).call,null);
await call("a","calls/"+back.id+"/status","POST",{status:"declined"});
assert.equal((await call("a","incoming")).call,null);

await call("d","conversations");
await call("b","conversations");
const validAccountsBinding=env.ACCOUNTS;
env.ACCOUNTS={fetch:async()=>new Response("maintenance",{status:503})};
await call("a","conversations","GET",undefined,503);
env.ACCOUNTS={fetch:async()=>new Response("",{status:401})};
await call("a","conversations","GET",undefined,401);
env.ACCOUNTS={fetch:async()=>new Response("invalid")};
await call("d","conversations","GET",undefined,503);
env.ACCOUNTS={fetch:async()=>Response.redirect("https://example.invalid",302)};
await call("a","conversations","GET",undefined,503);


// Restore authentication after failure simulations.
env.ACCOUNTS=validAccountsBinding;

// KPM Care Partner recording security tests

const partnerThread=list+"/"+b+"/";

await call("c",partnerThread+"assign","PATCH",{});

assert.equal(
  (await call("b","recording-permission")).enabled,
  false
);

await call("b","recording-access","GET",undefined,403);
await call("c","recording-access","GET",undefined,403);

await call("c","recording-access","PATCH",{
  userId:"b",enabled:true
},403);

await call("d","recording-access","PATCH",{
  userId:"a",enabled:true
},400);

await call("d","recording-access","PATCH",{
  userId:"b",enabled:true
});

assert.equal(
  (await call("b","recording-permission")).enabled,
  true
);

console.log("Partner permission management: PASS");

const partnerVoice=(await call(
  "b","calls","POST",{conversationId:b},201
)).id;

const partnerCall="calls/"+partnerVoice+"/";

await call("c",partnerCall+"status","POST",{
  status:"accepted"
});

assert.equal(
  (await call("b",partnerCall+"recording","POST",{
    action:"start"
  })).recordingStatus,
  "notifying"
);

await call("c",partnerCall+"recording","POST",{
  action:"notified"
});

const activePartnerRecording=await call(
  "b",partnerCall+"signal"
);

assert.equal(activePartnerRecording.recording,"recording");
assert.equal(activePartnerRecording.recordingOwner,"b");
assert.equal(activePartnerRecording.recordingPermission,true);

await call("c",partnerCall+"recording","POST",{
  action:"stop"
},403);

console.log("Partner recording ownership: PASS");

await call("d","recording-access","PATCH",{
  userId:"b",enabled:false
});

const revokedPartnerRecording=await call(
  "b",partnerCall+"signal"
);

assert.equal(revokedPartnerRecording.recording,"stopped");
assert.equal(revokedPartnerRecording.recordingPermission,false);

await call("b",partnerCall+"recording","POST",{
  action:"start"
},403);

await call("b",partnerCall+"status","POST",{
  status:"ended"
});

console.log("Partner recording revocation: PASS");


await uploadRecording("b",403,partnerThread,partnerVoice);

await call("d","recording-access","PATCH",{
  userId:"b",enabled:true
});

const newPartnerVoice=(await call(
  "b","calls","POST",{conversationId:b},201
)).id;

const newPartnerCall="calls/"+newPartnerVoice+"/";

await call("c",newPartnerCall+"status","POST",{
  status:"accepted"
});

await call("b",newPartnerCall+"recording-consent","POST",{
  consent:true
});

await call("c",newPartnerCall+"recording-consent","POST",{
  consent:true
});

await call("b",newPartnerCall+"recording","POST",{
  action:"start"
});

await call("c",newPartnerCall+"recording","POST",{
  action:"notified"
});

await call("b",newPartnerCall+"recording","POST",{
  action:"stop"
});

await uploadRecording("a",403,partnerThread,newPartnerVoice);
await uploadRecording("c",403,partnerThread,newPartnerVoice);

const partnerSaved=await uploadRecording(
  "b",201,partnerThread,newPartnerVoice
);

assert(partnerSaved.id);

const partnerFile=partnerThread+
  "files?id="+partnerSaved.id+"&part=0";

const partnerAudio=await call("b",partnerFile);

assert.deepEqual(
  Uint8Array.from(atob(partnerAudio.data),x=>x.charCodeAt(0)),
  audioBytes
);

await call("c",partnerFile);
await call("d",partnerFile);
await call("a",partnerFile,"GET",undefined,403);

console.log("Partner recording upload and playback: PASS");

await call("d","recording-access","PATCH",{
  userId:"b",enabled:false
});

await call("b",partnerFile,"GET",undefined,403);

await call("c",partnerFile);
await call("d",partnerFile);

await call("b",newPartnerCall+"status","POST",{
  status:"ended"
});

console.log("Partner recording access after revocation: PASS");
