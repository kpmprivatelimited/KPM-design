/* Authenticated extension of the existing secure workspace. No token is persisted. */
window.KPMServices=(()=>{
"use strict";
const n=(tag,value)=>{const x=document.createElement(tag);if(value!==undefined)x.textContent=value;return x};
const money=x=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(x/100);
const field=(label,type="text")=>{const l=n("label",label),i=n("input");i.type=type;l.append(document.createElement("br"),i);return {l,i}};
const action=(label,fn)=>{const b=n("button",label);b.type="button";b.addEventListener("click",async()=>{if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){document.querySelector("#services [data-service-error]")?.replaceChildren(e.message||"Request failed.");}finally{b.disabled=false;}});return b};
function mount(root,api,role){
 let alive=true,thread=null,threadTimer=null,callTimer=null,call=null,pc=null,stream=null,remote=null,signalCursor=0,signalQueue=[],icePending=[],offerSent=false,busyCall=false,refreshBusy=false;
 let disposal=()=>{};root.replaceChildren();
 const notice=n("p");notice.setAttribute("role","status");notice.dataset.serviceError="";root.append(n("h2","Marketplace services"),notice);
 const tabs=n("div"),content=n("div");root.append(tabs,content);
 const msg=x=>{if(alive)notice.textContent=x};
 const request=(path,method="GET",body)=>api("services/"+path,method,body);
 function dropCall(){
  clearInterval(callTimer);callTimer=null;pc?.close();stream?.getTracks().forEach(t=>t.stop());if(remote)remote.srcObject=null;
  call=null;pc=null;stream=null;remote=null;signalCursor=0;signalQueue=[];icePending=[];offerSent=false;busyCall=false;
 }
 function stop(){disposal();disposal=()=>{};}
 let switching=false;const tab=(label,fn)=>action(label,async()=>{if(switching)return;switching=true;try{stop();content.replaceChildren();msg("");await fn();}finally{switching=false;}});
 async function payments(){
  const r=await request("payments");if(!alive)return;content.append(n("h3","Manual UPI payment verification"));
  if(role==="customer")content.append(n("p","Pay only the verified business UPI ID for an approved order. A submitted UTR is not payment confirmation."));
  for(const q of r.data){
   const row=n("section");row.style.margin="12px 0";row.append(n("strong",q.orderId),n("p",money(q.amountMinor)+" · "+(q.status||"Awaiting payment")));
   if(role==="customer"&&q.orderStatus==="accepted"&&(!q.status||q.status==="rejected")){
    const a=n("a","Open UPI payment app"),params=new URLSearchParams({pa:r.merchantUpi,pn:r.merchantName,am:(q.amountMinor/100).toFixed(2),cu:"INR",tn:q.orderId});
    a.href="upi://pay?"+params.toString();row.append(n("p","UPI ID: "+r.merchantUpi),a);
    const ref=field("Transaction reference / UTR");ref.i.maxLength=40;
    row.append(ref.l,action("Submit payment for verification",async()=>{await request("payments","POST",{orderId:q.orderId,reference:ref.i.value});await reload(payments);}));
   }
   if(role==="admin"&&q.status==="pending"){
    row.append(n("p","Reference: "+q.reference));
    const note=field("Bank statement reconciliation note");note.i.maxLength=300;
    const l=n("label","I independently checked the bank statement and exact amount"),check=n("input");check.type="checkbox";l.prepend(check);
    row.append(note.l,l,action("Verify received payment",async()=>{if(!check.checked)throw Error("Check the bank statement first.");await request("payments/"+q.claimId,"PATCH",{decision:"verified",note:note.i.value,bankStatementChecked:true});await reload(payments);}),action("Reject claim",async()=>{await request("payments/"+q.claimId,"PATCH",{decision:"rejected",note:note.i.value});await reload(payments);}));
   }
   if(role==="admin"&&q.status==="verified"&&q.orderStatus==="accepted"){
    row.append(action("Confirm order delivered",async()=>{if(!window.confirm("Confirm only after actual delivery has been verified."))return;await request("orders/"+q.orderId+"/delivered","POST",{deliveryConfirmed:true});msg("Delivery confirmed; verified purchase review is now available.");}));
   }
   if(q.note)row.append(n("p",q.note));content.append(row);
  }
  if(!r.data.length)content.append(n("p","No eligible payment records."));
 }
 async function reload(fn){content.replaceChildren();await fn();}
 async function offers(){
  const r=await request("offers");if(!alive)return;content.append(n("h3","Offers & discounts"));
  if(role!=="customer"){
   const variants=(await api("commerce/inventory?limit=100")).data;
   const products=new Map(variants.map(x=>[x.productId,x.name]));
   const select=n("select");for(const [pid,name] of products){const o=n("option",name+" · "+pid);o.value=pid;select.append(o)}
   const title=field("Offer title"),discount=field("Discount (%)","number"),start=field("Starts (local date/time)","datetime-local"),end=field("Ends (local date/time)","datetime-local");
   discount.i.min=1;discount.i.max=90;const form=n("section");form.append(n("label","Product"),select,title.l,discount.l,start.l,end.l,action("Submit offer for approval",async()=>{if(!select.value||!start.i.value||!end.i.value)throw Error("Select a product and dates.");await request("offers","POST",{productId:select.value,title:title.i.value,discountPercent:Number(discount.i.value),startsAt:new Date(start.i.value).toISOString(),endsAt:new Date(end.i.value).toISOString()});await reload(offers);}));
   content.append(form);
  }
  for(const o of r.data){const row=n("section");row.append(n("strong",o.title),n("p",o.discountPercent+"% off · "+o.productId+" · "+(o.status||"Active")),n("p","Valid until "+new Date(o.endsAt).toLocaleString()));
   if(role==="admin"&&o.status==="pending_review")for(const decision of ["approved","rejected"])row.append(action(decision==="approved"?"Approve":"Reject",async()=>{await request("offers/"+o.id,"PATCH",{decision});await reload(offers);}));
   content.append(row);}
  if(!r.data.length)content.append(n("p","No offers available."));
  if(role==="customer")content.append(n("p","Highest approved active discount is applied to eligible products by the server when you submit an order request."));
 }
 async function reviews(){
  const r=await request("reviews");if(!alive)return;content.append(n("h3","Verified purchase reviews"));
  for(const item of r.data){const row=n("section");row.append(n("strong",item.productName));
   if(item.reviewId){row.append(n("p",item.rating+"/5 · "+item.status),n("p",item.body));
    if(role==="admin"&&item.status==="pending")for(const decision of ["approved","rejected"])row.append(action(decision==="approved"?"Publish review":"Reject review",async()=>{await request("reviews/"+item.reviewId,"PATCH",{decision});await reload(reviews);}));
   }else if(role==="customer"){
    const score=field("Rating from 1 to 5","number");score.i.min=1;score.i.max=5;score.i.value=5;
    const text=n("textarea");text.maxLength=1000;text.placeholder="Write your review";text.setAttribute("aria-label","Review");
    row.append(score.l,text,action("Submit review",async()=>{await request("reviews","POST",{orderItemId:item.orderItemId,rating:Number(score.i.value),body:text.value});await reload(reviews);}));
   }content.append(row);}
  if(!r.data.length)content.append(n("p","No eligible reviews. Customers can review verified delivered orders."));
 }
 async function fileData(file){
  if(!file)return null;if(file.size>262144)throw Error("Attachment limit is 256 KB.");
  if(!["image/png","image/jpeg","image/webp","application/pdf"].includes(file.type))throw Error("Choose PNG, JPEG, WebP or PDF.");
  const bytes=new Uint8Array(await file.arrayBuffer());let text="";for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return {name:file.name,type:file.type,data:btoa(text)};
 }
 async function download(mid){const item=await request("support/attachments/"+mid),raw=atob(item.data),bytes=Uint8Array.from(raw,x=>x.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:"application/octet-stream"}));const a=n("a");a.href=url;a.download=item.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);}
 async function chat(){
  content.append(n("h3","Support messages & voice calls"));
  if(role==="customer")await request("support/threads","POST",{});if(!alive)return;
  const list=n("select"),threads=(await request("support/threads")).data;if(!alive)return;
  for(const th of threads){const opt=n("option",role==="customer"?"KPM Care":"Customer "+th.customerId);opt.value=th.id;list.append(opt);}
  if(!threads.length){content.append(n("p","No support conversations."));return;}
  const messages=n("div");messages.setAttribute("aria-live","polite");messages.style.cssText="max-height:22rem;overflow:auto;overflow-wrap:anywhere";
  const text=n("textarea");text.maxLength=2000;text.placeholder="Message KPM support";text.setAttribute("aria-label","Support message");
  const file=field("Optional attachment (up to 256 KB; do not send sensitive documents)","file");file.i.accept="image/png,image/jpeg,image/webp,application/pdf";
  const controls=n("div"),callStatus=n("p");callStatus.setAttribute("role","status");
  let cursor=0,active=true;
  const showMessage=m=>{const item=n("div");item.className="line";item.append(n("b",m.senderRole==="admin"?"KPM Care":"Customer"),n("p",m.text));if(m.attachmentName)item.append(action("Download "+m.attachmentName,()=>{if(!window.confirm("Attachments have not been malware-scanned. Download only if you trust the sender."))return;return download(m.id);}));messages.append(item);};
  async function getMessages(){if(refreshBusy||!active)return;refreshBusy=true;const current=thread;try{const r=await request("support/threads/"+current+"/messages?after="+cursor);if(!active||current!==thread)return;for(const m of r.data){cursor=Math.max(cursor,m.seq);showMessage(m);}if(r.data.length)messages.scrollTop=messages.scrollHeight;}catch(e){msg(e.message);}finally{refreshBusy=false;}}
  async function signal(kind,payload){if(!call||!active)return;await request("support/calls/"+call.id+"/signals","POST",{kind,payload});}
  async function setupMedia(current){
   if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error("Voice calls need HTTPS and browser microphone access.");
   const local=await navigator.mediaDevices.getUserMedia({audio:true,video:false});if(!active||call?.id!==current.id){local.getTracks().forEach(t=>t.stop());throw Error("Call was closed.");}
   stream=local;pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.cloudflare.com:3478"}]});
   remote=n("audio");remote.autoplay=true;remote.controls=true;controls.append(remote);
   for(const track of stream.getAudioTracks())pc.addTrack(track,stream);
   pc.ontrack=e=>{remote.srcObject=e.streams[0]||new MediaStream([e.track]);remote.play().catch(()=>{callStatus.textContent="Press Play on the audio control to listen.";});};
   pc.onicecandidate=e=>{if(e.candidate&&call?.id===current.id)signalQueue.push(e.candidate.toJSON());};
   pc.onconnectionstatechange=()=>{if(!pc)return;callStatus.textContent=pc.connectionState==="connected"?"Connected":pc.connectionState==="failed"?"Connection failed; a configured TURN relay may be needed.":pc.connectionState;};
  }
  async function pollCall(){
   if(!active||busyCall||!thread)return;busyCall=true;const currentThread=thread;
   try{
    const r=await request("support/threads/"+currentThread+"/calls");if(!active||currentThread!==thread)return;
    const incoming=r.call;
    if(!incoming){if(call){dropCall();controls.replaceChildren();callStatus.textContent="Call ended.";showStart();}return;}
    if(!call){call=incoming;controls.replaceChildren();callStatus.textContent=incoming.callerRole===role?"Calling…":"Incoming voice call";if(incoming.callerRole!==role&&incoming.status==="ringing"){controls.append(action("Answer",async()=>{if(!call)return;await setupMedia(call);try{await request("support/calls/"+call.id,"PATCH",{status:"accepted"});call.status="accepted";controls.replaceChildren(remote,action("Hang up",()=>hangup()));callStatus.textContent="Connecting…";}catch(e){dropCall();throw e;}}),action("Decline",async()=>{await hangup("declined");}));}}
    if(!call||call.id!==incoming.id)return;
    call.status=incoming.status;if(incoming.status!=="accepted"||!pc)return;
    if(incoming.callerRole===role&&!offerSent){const offer=await pc.createOffer();await pc.setLocalDescription(offer);await signal("offer",pc.localDescription.toJSON());offerSent=true;}
    if(pc.localDescription)while(signalQueue.length){await signal("ice",signalQueue[0]);signalQueue.shift();}
    const data=await request("support/calls/"+call.id+"/signals?after="+signalCursor);
    for(const s of data.data){if(!active||!pc||call?.id!==incoming.id)return;const payload=JSON.parse(s.payload);if(s.kind==="offer"||s.kind==="answer"){await pc.setRemoteDescription(payload);for(const candidate of icePending)await pc.addIceCandidate(candidate);icePending=[];if(s.kind==="offer"){await pc.setLocalDescription(await pc.createAnswer());await signal("answer",pc.localDescription.toJSON());}}else if(s.kind==="ice"){if(pc.remoteDescription)await pc.addIceCandidate(payload);else icePending.push(payload);}signalCursor=Math.max(signalCursor,s.seq);}
   }catch(e){if(active)msg(e.message);}finally{busyCall=false;}
  }
  async function hangup(status="ended"){const c=call;if(c){try{await request("support/calls/"+c.id,"PATCH",{status});}finally{dropCall();controls.replaceChildren();showStart();callStatus.textContent="Call ended.";}}}
  function showStart(){controls.append(action("Start voice call",async()=>{if(call)return;const c=await request("support/threads/"+thread+"/calls","POST",{});call={...c,callerRole:role};try{await setupMedia(call);}catch(e){await hangup();throw e;}controls.replaceChildren(remote,action("Hang up",()=>hangup()));callStatus.textContent="Ringing — waiting for the other party.";}));}
  async function changeThread(){if(call)await hangup();thread=list.value;cursor=0;messages.replaceChildren();controls.replaceChildren();showStart();await getMessages();await pollCall();}
  list.addEventListener("change",()=>changeThread().catch(e=>msg(e.message)));
  const send=action("Send message",async()=>{const attachment=await fileData(file.i.files[0]);await request("support/threads/"+thread+"/messages","POST",{text:text.value,attachment});text.value="";file.i.value="";await getMessages();});
  content.append(list,messages,text,file.l,send,callStatus,controls,n("p","Call media is direct WebRTC using free STUN. Some networks require TURN relay; connection cannot be guaranteed without configured TURN."));
  await changeThread();if(!alive){active=false;dropCall();return;}
  threadTimer=setInterval(()=>{if(document.hidden&&!call)return;void getMessages();void pollCall();},2500);
  disposal=()=>{active=false;clearInterval(threadTimer);threadTimer=null;if(call)void request("support/calls/"+call.id,"PATCH",{status:"ended"}).catch(()=>{});dropCall();};
 }
 (async()=>{try{const status=await request("status");if(!alive)return;if(status.manualUpi&&role!=="partner")tabs.append(tab("Payments",payments));tabs.append(tab("Offers",offers));if(role!=="partner")tabs.append(tab("Reviews",reviews),tab("Support",chat));msg("Choose a service.");}catch{if(alive)notice.textContent="Marketplace services are not enabled in this environment.";}})();
 return ()=>{alive=false;stop();root.replaceChildren();};
}
return {mount};
})();
