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
const relay=process.env.TEST_RELAY;
if(relay)env.TURN_CONFIG=JSON.stringify({id:"test",token:"fixture"});
const users={a:"customer",b:"partner",c:"admin",d:"admin",e:"customer"};
globalThis.fetch=async(url,{headers})=>{
  if(relay && url.startsWith("https://rtc.live.cloudflare.com/")){
    return Response.json({iceServers:[{urls:["turn:turn.cloudflare.com:3478?transport=udp"],username:"runner",credential:process.env.TEST_PASSWORD}]});
  }
  assert.equal(url,"https://auth.example/api/auth/account/me");
  const id=headers.authorization.at(-1);
  return Response.json({user:{id,role:users[id],superAdmin:id==="d"}});
};
import {chromium} from 'playwright';
const portal='https://kpmprivatelimited.github.io';
env.ALLOWED_ORIGINS=portal;
const browser=await chromium.launch({args:['--allow-loopback-in-peer-connection','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
try{
async function open(id){
  const role=users[id];
  const page=await browser.newPage({permissions:['microphone']});
  page.setDefaultTimeout(35000);
  page.on("pageerror",e=>console.error(e.message));
  if(relay)await page.addInitScript(ip=>{
    const Peer=window.RTCPeerConnection;
    window.RTCPeerConnection=class extends Peer{
      constructor(config){
        const servers=config.iceServers.filter(s=>s.username).map(s=>({...s,urls:s.urls.map(url=>url.replace('turn.cloudflare.com',ip))}));
        if(!servers.length)throw Error('TURN credentials missing');
        if(config.iceTransportPolicy!=='relay')throw Error('Expected forced relay');
        super({...config,iceServers:servers});
        window.testPeer=this;
      }
    };
  },relay);
  await page.route('**/*',async route=>{
    const request=route.request();
    if(request.isNavigationRequest()){
      const html=readFileSync('admin/index.html','utf8');
      const section=html.slice(html.indexOf('<section id="tab-support"'),html.indexOf('<div class="toast" id="toast"'));
      assert(!/Priya S\.|DEMO DATA|Illustrative count/.test(section));
      return route.fulfill({contentType:'text/html',body:role==='admin'?'<button data-tab="support">Inbox</button>'+section:'<body></body>'});
    }
    if(!request.url().startsWith('https://kpm-support-api.kpmprivatelimited.workers.dev/api/support/'))return route.abort();
    const body=request.postDataBuffer()||undefined;
    const headers={...request.headers(),origin:portal};
    if(body)headers['content-length']=String(body.length);
    const r=await worker.fetch(new Request(request.url(),{
      method:request.method(),headers,body
    }),env);
    if(request.url().includes('/files?call=')){
      console.log('Recording upload HTTP:',r.status);
      if(!r.ok)console.log(await r.clone().text());
    }
    await route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()});
  });
  await page.goto(portal+'/KPM-design/'+role+'/'+(relay?'?relay=verify':''));
  await page.evaluate(({id,role})=>{
    const user={id,role,superAdmin:role==='admin'};
    window.KPMAuth={getUser:()=>user};
    sessionStorage.setItem('kpm-account-session-'+role,JSON.stringify({user,token:id.repeat(64),expiresAt:Date.now()+90000}));
  },{id,role});
  await page.addScriptTag({path:'assets/kpm-support.js'});
  await page.addStyleTag({path:"assets/kpm-care.css"});
  await page.locator(role==='admin'?'[data-tab="support"]':'#kpm-support-launcher').click();
  return page;
}
const customer=await open('a');
await customer.locator('.kpm-chat-form input[aria-label="Type your question"]').fill('Order question');
await customer.locator('.kpm-chat-form button[aria-label^=Send]').click();
await customer.getByText('Order question',{exact:true}).waitFor();
const admin=await open('d');
await admin.getByText('Order question',{exact:true}).waitFor();
await admin.getByText('Assign to me',{exact:true}).click();
await admin.locator('.kpm-chat-form input[aria-label="Type your question"]').fill('Support reply');
await admin.locator('.kpm-chat-form button[aria-label^=Send]').click();
await customer.getByText('Support reply',{exact:true}).waitFor();
await customer.getByRole('button',{name:'Call KPM Care',exact:true}).click();
await admin.getByText('Answer',{exact:true}).click();
for(const page of [customer,admin]){
 await page.waitForFunction(()=>{const a=document.querySelector('audio');return a.currentTime>0 && a.srcObject?.getAudioTracks()[0]?.readyState==='live'});
 if(relay)await page.getByText(/^TURN verified/).waitFor();
 if(relay)await page.waitForFunction(async()=>{
   const stats=await window.testPeer.getStats();
   const pair=Array.from(stats.values()).find(s=>s.type==='candidate-pair'&&s.nominated&&s.state==='succeeded'&&s.bytesReceived>0&&s.bytesSent>0);
   return pair && stats.get(pair.localCandidateId)?.candidateType==='relay';
 });
}

await admin.getByRole('button',{name:'Mute',exact:true}).click();
// Verify the admin Hold/Resume controls reach the customer call UI.
await admin.getByRole('button',{name:'Hold',exact:true}).click();
await customer.getByText('Support agent is on hold',{exact:true}).waitFor();
await admin.getByRole('button',{name:'Resume',exact:true}).click();
await customer.locator('.care-call').getByText('Voice connected',{exact:true}).waitFor();
await admin.getByRole('button',{name:'Unmute',exact:true}).click();
console.log('Customer call Hold/Resume synchronization: PASS');

await admin.getByRole('button',{name:'Start Recording',exact:true}).click();
await customer.getByText('● This call is being recorded',{exact:true}).waitFor();
assert.equal(await customer.getByRole('button',{name:/^(Allow|Decline|Start|Stop) recording$/i}).count(),0);
await admin.getByRole('button',{name:'Stop Recording',exact:true}).waitFor();

await admin.getByText(
  '● Recording both voices',
  {exact:true}
).waitFor();

await admin.waitForTimeout(5000);

await admin.getByRole('button',{
  name:'Stop Recording',exact:true
}).click();

await admin.getByText(
  'Recording saved online - Download',
  {exact:true}
).waitFor();

console.log('Browser recording and online storage: PASS');

await admin.getByText('End call',{exact:true}).click();
await customer.waitForFunction(()=>!document.querySelector('audio').srcObject);

await admin.getByRole('button',{
  name:'Call history',exact:true
}).click();

const history=admin.locator('dialog[open]');

await history.getByRole('button',{
  name:'Play recording',exact:true
}).first().click();

const playback=history.locator('audio[controls]').first();

await playback.waitFor();
await history.getByRole('link',{name:'Download recording',exact:true}).first().waitFor();
await history.getByLabel('Playback speed',{exact:true}).first().selectOption('1.5');
await admin.waitForFunction(()=>document.querySelector('dialog[open] audio[controls]')?.playbackRate===1.5);

await playback.evaluate(async audio=>{
  await audio.play();
});

await admin.waitForFunction(()=>{
  const audio=document.querySelector('dialog[open] audio[controls]');
  return audio && audio.currentTime>0 && !audio.error;
});

await history.evaluate(dialog=>dialog.close());

console.log('Saved recording playback: PASS');

await customer.locator('.kpm-chat-close').click();
await admin.getByRole('button',{name:'Call selected customer or partner',exact:true}).click();
await customer.getByText('Answer',{exact:true}).click();
for(const page of [customer,admin]){
 await page.waitForFunction(()=>{const a=document.querySelector('audio');return a.currentTime>0 && a.srcObject?.getAudioTracks()[0]?.readyState==='live'});
 if(relay)await page.getByText(/^TURN verified/).waitFor();
 if(relay)await page.waitForFunction(async()=>{
   const stats=await window.testPeer.getStats();
   const pair=Array.from(stats.values()).find(s=>s.type==='candidate-pair'&&s.nominated&&s.state==='succeeded'&&s.bytesReceived>0&&s.bytesSent>0);
   return pair && stats.get(pair.localCandidateId)?.candidateType==='relay';
 });
}
await customer.getByText('End call',{exact:true}).click();
await admin.waitForFunction(()=>!document.querySelector('audio').srcObject);
if(relay)console.log('Relay-only audio verified in both dialing directions using selected ICE pair statistics');
console.log('Two browser sessions exchanged messages and received simulated microphone audio');
}finally{await browser.close()}
