(()=>{if(document.getElementById('kpm-support-launcher'))return;
const css=document.createElement('style');css.textContent=`
#kpm-support-launcher,#kpm-call-launcher{position:fixed;right:22px;z-index:9998;width:58px;height:58px;border:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;box-shadow:0 9px 28px #102d1d35;transition:transform .2s}
#kpm-support-launcher{bottom:22px;background:#123f2b;color:#fff}#kpm-call-launcher{bottom:92px;background:#c5a45b;color:#173523}
#kpm-support-launcher svg,#kpm-call-launcher svg{width:25px;height:25px}
#kpm-support-panel{position:fixed;right:22px;bottom:94px;width:min(390px,calc(100vw - 28px));height:570px;max-height:calc(100dvh - 120px);z-index:9999;background:#fff;border:1px solid #e7e8df;border-radius:22px;box-shadow:0 22px 70px #102d1d35;display:none;overflow:hidden;color:#26352b;font:14px Arial,sans-serif}
#kpm-support-panel.open{display:flex;flex-direction:column}
.kpm-top{background:linear-gradient(135deg,#103b29,#1e5a3b);color:#fff;padding:20px 19px 18px}
.kpm-topline{display:flex;align-items:center;justify-content:space-between}.kpm-brandline{display:flex;align-items:center;gap:11px}
.kpm-mark{width:42px;height:42px;border-radius:14px;background:#ffffff18;border:1px solid #ffffff35;display:grid;place-items:center;color:#e5c783;font:bold 17px Georgia}
.kpm-brandline strong{display:block;font:600 16px Georgia,serif}.kpm-brandline small{display:block;margin-top:4px;color:#dce8dc;font-size:10px}
.kpm-chat-close{border:0;background:#ffffff18;color:#fff;border-radius:50%;width:32px;height:32px;font-size:21px;cursor:pointer}.kpm-header-call{border:0;background:#c5a45b;color:#173523;border-radius:50%;width:34px;height:34px;display:none;place-items:center;cursor:pointer;margin-left:auto;margin-right:8px}.kpm-header-call.kpm-visible{display:grid}.kpm-header-call svg{width:17px;height:17px}
.kpm-status{display:flex;align-items:center;gap:6px;margin:15px 0 0 53px;color:#e7f0e7;font-size:10px}.kpm-status i{width:7px;height:7px;border-radius:50%;background:#c9dca8}
.kpm-welcome{padding:18px 17px 12px;background:#fff}.kpm-welcome .eyebrow{font-size:9px;letter-spacing:1.8px;color:#a17e3c;font-weight:700}.kpm-welcome h3{font:22px Georgia,serif;color:#183d2b;margin:7px 0}.kpm-welcome p{font-size:12px;line-height:1.55;color:#718075;margin:0}
.kpm-chat-messages{padding:8px 16px 12px;display:flex;flex:1;min-height:65px;flex-direction:column;gap:10px;overflow:auto;background:#fafbf8}
.kpm-bubble{max-width:88%;padding:11px 13px;border-radius:15px;line-height:1.5;font-size:12px;white-space:pre-wrap}.kpm-bot{background:#fff;border:1px solid #e8ece5;align-self:flex-start;border-bottom-left-radius:5px}.kpm-user{background:#174b32;color:#fff;align-self:flex-end;border-bottom-right-radius:5px}
.kpm-quick{padding:12px 15px 13px;background:#fff;border-top:1px solid #edf0e9}.kpm-quick-title{font-size:10px;color:#8a9589;font-weight:700;letter-spacing:.7px;margin-bottom:9px}
.kpm-chat-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}.kpm-chat-actions button{display:flex;align-items:center;gap:8px;text-align:left;border:1px solid #e3e9df;background:#fbfcf9;color:#234a34;border-radius:11px;padding:10px 9px;font-size:11px;font-weight:600;cursor:pointer}.kpm-chat-actions button:hover{border-color:#c5a45b;background:#fbf7ec}.kpm-chat-actions span{font-size:16px;color:#ad8948}
.kpm-chat-form{display:flex;gap:8px;padding:12px 14px;border-top:1px solid #edf0e9;background:#fff}.kpm-chat-form input{min-width:0;flex:1;border:1px solid #dfe5dc;border-radius:24px;padding:12px 14px;font-size:12px;outline:none}.kpm-chat-form input:focus{border-color:#9db69f}.kpm-chat-form button{border:0;border-radius:50%;width:42px;height:42px;background:#c5a45b;color:#173523;font-size:17px;cursor:pointer}
.kpm-footnote{text-align:center;background:#fff;color:#9aa398;font-size:9px;padding:0 8px 10px}
#kpm-call-preview{display:none;position:fixed;right:22px;bottom:164px;z-index:10000;width:min(320px,calc(100vw - 28px));padding:19px;border:1px solid #e6e7df;border-radius:17px;background:#fff;box-shadow:0 18px 60px #102d1d35;font:14px Arial;color:#233329}
#kpm-call-preview.open{display:block}#kpm-call-preview strong{display:block;color:#123f2b;font:600 18px Georgia,serif;margin-bottom:8px}#kpm-call-preview p{font-size:12px;line-height:1.55;color:#667267;margin:0 0 13px}#kpm-call-preview button{border:0;border-radius:9px;padding:10px 14px;background:#123f2b;color:white;font-weight:600;cursor:pointer}
@media(max-width:480px){#kpm-support-launcher,#kpm-call-launcher{right:14px;width:54px;height:54px}#kpm-support-launcher{bottom:14px}#kpm-call-launcher{bottom:78px}#kpm-support-panel{right:10px;bottom:78px;height:min(570px,calc(100dvh - 96px));max-height:calc(100dvh - 96px)}#kpm-call-preview{right:10px;bottom:142px}}
`;document.head.appendChild(css);
const chatSvg='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z"/></svg>';
const callSvg='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.45 3.1a2 2 0 0 1-.57 1.7L7.1 10.4a16 16 0 0 0 6 6l1.88-1.89a2 2 0 0 1 1.7-.57l3.1.45A2 2 0 0 1 22 16.92Z"/></svg>';
const launcher=document.createElement('button');launcher.id='kpm-support-launcher';launcher.innerHTML=chatSvg;launcher.title='Chat with KPM';launcher.setAttribute('aria-label','Open KPM customer support chat');
const panel=document.createElement('section');panel.id='kpm-support-panel';panel.setAttribute('aria-label','KPM customer support');
panel.innerHTML='<div class="kpm-top"><div class="kpm-topline"><div class="kpm-brandline"><div class="kpm-mark">K</div><div><strong>KPM Care</strong><small>Customer support centre</small></div></div><button class="kpm-header-call" type="button" aria-label="Call KPM Support" title="Call KPM Support"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.45 3.1a2 2 0 0 1-.57 1.7L7.1 10.4a16 16 0 0 0 6 6l1.88-1.89a2 2 0 0 1 1.7-.57l3.1.45A2 2 0 0 1 22 16.92Z"/></svg></button><button class="kpm-chat-close" aria-label="Close chat">×</button></div><div class="kpm-status"><i></i> KPM support assistant · Preview</div></div><div class="kpm-welcome"><div class="eyebrow">WELCOME TO KPM</div><h3>How can we help today?</h3><p>Choose a topic below or send us a message. We are here to make your experience simple.</p></div><div class="kpm-chat-messages" aria-live="polite"><div class="kpm-bubble kpm-bot">Hello! Welcome to KPM. I can guide you with orders, delivery, payments, returns and account questions.</div></div><div class="kpm-quick"><div class="kpm-quick-title">QUICK HELP</div><div class="kpm-chat-actions"><button data-q="I need help with an order"><span>▣</span> Order support</button><button data-q="I have a delivery question"><span>⌁</span> Delivery & tracking</button><button data-q="I need help with a payment"><span>₹</span> Payment help</button><button data-q="I want to speak to a live agent"><span>♧</span> Talk to our team</button></div></div><form class="kpm-chat-form"><input aria-label="Type your question" placeholder="Write your message…" required><button aria-label="Send message">➤</button></form><div class="kpm-footnote">Preview mode · Live agent messaging will be connected later</div>';
document.body.append(launcher,panel);
const messages=panel.querySelector('.kpm-chat-messages'),form=panel.querySelector('form'),input=form.querySelector('input');
function say(t,who){const el=document.createElement('div');el.className='kpm-bubble '+(who==='user'?'kpm-user':'kpm-bot');el.textContent=t;messages.appendChild(el);messages.scrollTop=messages.scrollHeight}
function answer(q){const s=q.toLowerCase();if(/agent|human|person|representative|staff|team/.test(s))return 'I can help arrange a live-agent handover. This frontend preview cannot send the conversation to an agent yet. In production, your message will reach the KPM Admin Support inbox.';if(/deliver|ship|track|courier/.test(s))return 'For delivery help, please keep your order ID ready. Live shipment lookup will be available after KPM order tracking is connected.';if(/refund|return|replace|cancel/.test(s))return 'I can guide you with returns, replacements and refunds. Eligibility depends on the product and order status. Please do not share payment passwords or OTPs.';if(/pay|payment|upi|transaction/.test(s))return 'For payment issues, keep your order ID and payment reference ready. Never share OTPs, UPI PINs or full card details.';if(/order/.test(s))return 'I can help with order questions. Please have your KPM order ID ready. Live order lookup will be enabled after the secure order API is connected.';if(/product|stock|available|price/.test(s))return 'I can help with product questions. Live catalogue information will be available when the KPM product service is connected.';return 'Thank you for contacting KPM. This preview is not connected to the live support service yet. You can choose Talk to our team for the planned agent handover.'}
function send(q){if(!q.trim())return;say(q,'user');input.value='';setTimeout(()=>say(answer(q),'bot'),300)}
form.addEventListener('submit',e=>{e.preventDefault();send(input.value)});panel.querySelectorAll('[data-q]').forEach(b=>b.addEventListener('click',()=>send(b.dataset.q)));launcher.addEventListener('click',()=>panel.classList.toggle('open'));panel.querySelector('.kpm-chat-close').addEventListener('click',()=>panel.classList.remove('open'));
if(/(^|\/)(customer|partner|admin)(\/index\.html)?\/?$/.test(location.pathname)){panel.querySelector('.kpm-header-call').classList.add('kpm-visible');const isAdmin=/(^|\/)admin(\/index\.html)?\/?$/.test(location.pathname);const callPreview=document.createElement('section');callPreview.id='kpm-call-preview';callPreview.innerHTML=isAdmin?'<strong>Connect with customer or partner</strong><p>Admin voice calling will let you contact a customer or business partner from their support conversation. Incoming and outgoing calls will be enabled after secure WebRTC and call routing are connected. This is a frontend preview; no call is placed.</p><button type="button">Close</button>':'<strong>Call KPM Support</strong><p>Internet voice calling will be available after KPM secure WebRTC calling is connected. This preview does not place a call yet.</p><button type="button">Close</button>';document.body.appendChild(callPreview);panel.querySelector('.kpm-header-call').addEventListener('click',()=>{panel.classList.remove('open');callPreview.classList.add('open')});callPreview.querySelector('button').addEventListener('click',()=>callPreview.classList.remove('open'))}

// Only enable the authenticated inbox on the explicitly configured staging host.
const supportOrigin = 'https://kpm-support-staging.kpmprivatelimited.workers.dev';
if(location.origin===supportOrigin){
  const original=[...messages.childNodes];
  const note=panel.querySelector('.kpm-footnote');
  const previewNote=note.textContent;
  const box=document.createElement('div');
  box.hidden=true;
  box.style.cssText='padding:8px;max-height:140px;overflow:auto';
  panel.insertBefore(box,form);
  let active=null;
  function reset(){
    if(!active)return;
    active.controller.abort();
    clearInterval(active.timer);
    active=null;
    box.hidden=true;
    box.replaceChildren();
    messages.replaceChildren(...original);
    input.value='';
    input.disabled=false;
    note.textContent=previewNote;
    panel.classList.remove('open');
  }
  window.addEventListener('kpm-signed-out',reset);
  function start(){
    const user=window.KPMAuth?.getUser();
    if(!user||active)return;
    const session=JSON.parse(sessionStorage.getItem('kpm-account-session-'+user.role)||'null');
    if(!session||session.user.id!==user.id||session.expiresAt<=Date.now())return;
    const staff=user.role==='admin';
    const state=active={controller:new AbortController(),cid:null};
    const current=()=>active===state && window.KPMAuth.getUser()?.id===user.id;
    async function api(path,method='GET',body){
      if(!current())throw Error('Session changed');
      const r=await fetch(supportOrigin+'/api/support/'+path,{
        method,redirect:'error',signal:state.controller.signal,
        headers:{Authorization:'Bearer '+session.token,'Content-Type':'application/json'},
        body:JSON.stringify(body)
      });
      const data=await r.json();
      if(!current())throw Error('Session changed');
      if(r.status===401||r.status===403){
        reset();
        note.textContent='Sign in or request support access from a Super Admin';
        throw Error('Access unavailable');
      }
      if(!r.ok)throw Error(data.error||'Support unavailable');
      return data;
    }
    function report(e){
      if(!current())return;
      messages.replaceChildren();
      note.textContent=e.message;
    }
    const list=document.createElement('select');
    note.textContent='Loading support inbox…';
    list.setAttribute('aria-label','Support conversations');
    list.style.maxWidth='100%';
    box.replaceChildren(list);
    box.hidden=false;
    messages.replaceChildren();
    input.disabled=true;
    const thread=()=> 'conversations/'+state.cid+'/';
    function button(label,fn){
      const el=document.createElement('button');
      el.type='button';
      el.textContent=label;
      el.onclick=async()=>{
        el.disabled=true;
        try{await fn()}catch(e){report(e)}finally{el.disabled=false}
      };
      box.append(el);
      return el;
    }
    const audio=document.createElement('audio');
    audio.autoplay=true;
    box.append(audio);
    let call=null, busy=false;
    const endpoint=()=> 'calls/'+call.id+'/';
    const dial=button('Voice call',async()=>{
      if(!state.cid || call)return;
      const result=await api('calls','POST',{conversationId:state.cid,type:'voice'});
      call={id:result.id,caller_id:user.id};
      await connect(true);
    });
    const accept=button('Answer',()=>connect(false));
    const hangup=button('End call',()=>finish('ended'));
    function controls(){
      dial.hidden=!!call;
      accept.hidden=!call||call.caller_id===user.id||!!call.pc;
      hangup.hidden=!call;
      list.disabled=!!call;
    }
    function cleanup(){
      const old=call;
      call=null;
      old?.pc?.close();
      old?.stream?.getTracks().forEach(t=>t.stop());
      audio.srcObject=null;
      controls();
    }
    state.controller.signal.addEventListener('abort',cleanup);
    panel.querySelector('.kpm-chat-close').addEventListener('click',()=>{if(call)finish('ended').catch(report)},{signal:state.controller.signal});
    launcher.addEventListener('click',()=>{if(call&&!panel.classList.contains('open'))finish('ended').catch(report)},{signal:state.controller.signal});
    async function finish(status){
      if(!call)return;
      const path=endpoint();
      cleanup();
      await api(path+'status','POST',{status});
    }
    async function connect(outgoing){
      const currentCall=call;
      if(!call || call.pc)return;
      try{
        const pc=call.pc=new RTCPeerConnection();
        controls();
        const stream=await navigator.mediaDevices.getUserMedia({audio:true});
        if(call!==currentCall){stream.getTracks().forEach(t=>t.stop());return}
        call.stream=stream;
        stream.getTracks().forEach(t=>pc.addTrack(t,stream));
        const path=endpoint();
        pc.ontrack=e=>{if(call===currentCall){audio.srcObject=e.streams[0];audio.play().catch(()=>{audio.controls=true})}};
        pc.onicecandidate=e=>{if(e.candidate&&call===currentCall)api(path+'signal','POST',{type:'ice',data:e.candidate.toJSON()}).catch(report)};
        pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed'&&call===currentCall)finish('failed').catch(report)};
        if(outgoing){
          await pc.setLocalDescription(await pc.createOffer());
          await api(path+'signal','POST',{type:'offer',data:pc.localDescription});
        }else await api(path+'status','POST',{status:'accepted'});
        currentCall.ready=true;
        currentCall.pending=[];
      }catch(e){
        if(call===currentCall)await finish('failed').catch(()=>{});
        throw e;
      }
    }
    async function pollCall(){
      if(busy||!state.cid||!current())return;
      busy=true;
      try{
        if(!call){
          if(!panel.classList.contains('open'))return;
          const cid=state.cid;
          const result=await api('calls?conversationId='+encodeURIComponent(cid));
          if(!call&&state.cid===cid&&result.call?.callee_id===user.id&&result.call.status==='ringing'){
            call=result.call;
            controls();
          }
          return;
        }
        const c=call,path=endpoint();
        const result=await api(path+'signal?after='+(c.seq||0));
        if(call!==c||!c.ready)return;
        for(const event of result.events){
          if(call!==c)return;
          const data=JSON.parse(event.details_json);
          if(event.event_type==='ice')c.pending.push(data);
          else{
            await c.pc.setRemoteDescription(data);
            if(event.event_type==='offer'){
              await c.pc.setLocalDescription(await c.pc.createAnswer());
              await api(path+'signal','POST',{type:'answer',data:c.pc.localDescription});
            }
          }
          c.seq=event.seq;
          while(c.pc.remoteDescription && c.pending.length)await c.pc.addIceCandidate(c.pending.shift());
        }
      }catch(e){
        if(call){cleanup();note.textContent='Call ended or connection lost'}
      }finally{busy=false}
    }
    controls();
    const timer=setInterval(pollCall,2500);
    state.controller.signal.addEventListener('abort',()=>clearInterval(timer));
    window.addEventListener('pagehide',cleanup,{once:true,signal:state.controller.signal});
    panel.querySelector('.kpm-header-call').addEventListener('click',e=>{
      e.stopImmediatePropagation();
      if(call)note.textContent='Use the call controls below';
      else dial.click();
    },{capture:true,signal:state.controller.signal});
    async function refresh(){
      const request=state.request=(state.request||0)+1;
      const {conversations}=await api('conversations');
      if(request!==state.request)return;
      if(call&&!conversations.some(c=>c.id===state.cid))cleanup();
      list.replaceChildren(...conversations.map(c=>new Option(
        (staff?c.customer_name+' · ':'')+c.subject+' · '+c.created_at+(c.unread?' ('+c.unread+')':''),c.id)));
      if(!conversations.some(c=>c.id===state.cid))state.cid=conversations[0]?.id;
      list.value=state.cid||'';
      input.disabled=!state.cid;
      if(!state.cid){
        messages.replaceChildren();
        note.textContent=staff?'No support requests':'Choose New request to contact support';
        return;
      }
      const path=thread();
      const data=await api(path+'messages');
      if(request!==state.request||path!==thread())return;
      messages.replaceChildren();
      for(const m of data.messages)say(m.body,m.message_type!=='system'&&m.sender_id===user.id?'user':'bot');
      note.textContent='Staging · Messages saved in the support inbox';
      const seq=data.messages.at(-1)?.seq;
      if(seq && panel.classList.contains('open') && !document.hidden && state.read!==seq){
        await api(path+'read','POST',{seq});
        state.read=seq;
      }
    }
    list.onchange=()=>{state.cid=list.value;input.value='';refresh().catch(report)};
    if(!staff)button('New request',async()=>{
      if(call)return;
      state.cid=(await api('conversations','POST',{})).id;
      input.value='';
      await refresh();
    });
    else {
      button('Assign to me',async()=>{if(state.cid){await api(thread()+'assign','PATCH',{});await refresh()}});
      button('Create ticket',async()=>{if(state.cid)note.textContent='Ticket '+(await api(thread()+'ticket','POST',{})).ticket.id});
      if(user.superAdmin===true){
        const grants=document.createElement('div');
        button('Admin permissions',async()=>{
          if(grants.childElementCount){grants.replaceChildren();return}
          const {users}=await api('access');
          for(const u of users){
            const toggle=button('',async()=>{
              const result=await api('access','PATCH',{userId:u.id,enabled:!u.enabled});
              u.enabled=result.enabled;
              label();
            });
            function label(){toggle.textContent=(u.enabled?'Revoke ':'Grant ')+u.display_name+' · '+u.id}
            label();
            grants.append(toggle);
          }
          box.append(grants);
          if(!users.length)note.textContent='No administrators have requested support access';
        });
      }
    }
    state.send=async()=>{
      const body=input.value.trim(),cid=state.cid;
      if(!body||!cid||state.sending)return;
      state.sending=true;
      try{
        await api(thread()+'messages','POST',{body});
        if(current()&&state.cid===cid&&input.value.trim()===body)input.value='';
        await refresh();
      }catch(e){report(e)}finally{state.sending=false}
    };
    state.timer=setInterval(()=>{if(!document.hidden&&panel.classList.contains('open'))refresh().catch(report)},5000);
    refresh().catch(report);
  }
  launcher.addEventListener('click',()=>{if(panel.classList.contains('open'))start()});
  form.addEventListener('submit',e=>{
    if(!active)return;
    e.preventDefault();
    e.stopImmediatePropagation();
    active.send();
  },true);
}
})();
