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
panel.innerHTML='<div class="kpm-top"><div class="kpm-topline"><div class="kpm-brandline"><div class="kpm-mark">K</div><div><strong>KPM Care</strong><small>Customer support centre</small></div></div><button class="kpm-header-call" type="button" aria-label="Call KPM Support" title="Call KPM Support"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.45 3.1a2 2 0 0 1-.57 1.7L7.1 10.4a16 16 0 0 0 6 6l1.88-1.89a2 2 0 0 1 1.7-.57l3.1.45A2 2 0 0 1 22 16.92Z"/></svg></button><button class="kpm-chat-close" aria-label="Close chat">×</button></div><div class="kpm-status"><i></i> KPM Care</div></div><div class="kpm-welcome"><div class="eyebrow">WELCOME TO KPM</div><h3>How can we help today?</h3><p>Choose a topic below or send us a message. We are here to make your experience simple.</p></div><div class="kpm-chat-messages" aria-live="polite"></div><div class="kpm-quick"><div class="kpm-quick-title">QUICK HELP</div><div class="kpm-chat-actions"><button data-q="I need help with an order"><span>▣</span> Order support</button><button data-q="I have a delivery question"><span>⌁</span> Delivery & tracking</button><button data-q="I need help with a payment"><span>₹</span> Payment help</button><button data-q="I want to speak to a live agent"><span>♧</span> Talk to our team</button></div></div><form class="kpm-chat-form"><input aria-label="Type your question" placeholder="Write your message…" required><button aria-label="Send message">➤</button></form><div class="kpm-footnote">Sign in to contact KPM</div>';
document.body.append(launcher,panel);
const messages=panel.querySelector('.kpm-chat-messages'),form=panel.querySelector('form'),input=form.querySelector('input');
function say(t,who){const el=document.createElement('div');el.className='kpm-bubble '+(who==='user'?'kpm-user':'kpm-bot');el.textContent=t;messages.appendChild(el);messages.scrollTop=messages.scrollHeight}
const staging='https://kpm-support-staging.kpmprivatelimited.workers.dev';
const live='https://kpmprivatelimited.github.io';
const supportOrigin=location.origin===staging?staging:
  location.origin===live && location.pathname.startsWith('/KPM-design/')?'https://kpm-support-api.kpmprivatelimited.workers.dev':null;
const workspace=document.getElementById('support-workspace');
const connect=document.getElementById('support-connection');
const openInbox=document.getElementById('support-open-inbox');
const status=panel.querySelector('.kpm-status');
const callButton=panel.querySelector('.kpm-header-call');
const closeButton=panel.querySelector('.kpm-chat-close');
panel.querySelector('.kpm-quick').remove();
panel.querySelector('.kpm-welcome').remove();
messages.replaceChildren();
status.textContent='Sign in to use support';
input.disabled=true;
input.maxLength=5000;
const foot=panel.querySelector('.kpm-footnote');
foot.setAttribute('role','status');
foot.textContent='Please sign in through your portal.';
const loginLink=document.createElement('a');
loginLink.textContent='Customer sign in';
loginLink.href='/KPM-design/customer/';
loginLink.style.cssText='align-self:center;margin:16px;color:#123f2b';
messages.append(loginLink);
function show(open){
  panel.classList.toggle('open',open);
  launcher.setAttribute('aria-expanded',String(open));
  if(open){
    if(workspace){
      workspace.append(panel);
      panel.style.cssText='position:relative;inset:auto;width:100%;height:600px;max-height:75vh;z-index:auto';
      connect.hidden=true;
      openInbox.hidden=true;
    }
    if(supportOrigin)start();
    else foot.textContent='Support is unavailable on this host.';
  }else{
    if(workspace){connect.hidden=false;openInbox.hidden=false}
    launcher.focus();
  }
}
launcher.addEventListener('click',()=>{
  if(workspace && !document.getElementById('tab-support').classList.contains('active')){
    document.querySelector('[data-tab="support"]').click();
    return;
  }
  show(!panel.classList.contains('open'));
});
openInbox?.addEventListener('click',()=>show(true));
document.querySelector('[data-tab="support"]')?.addEventListener('click',()=>show(true));
closeButton.addEventListener('click',()=>show(false));
panel.addEventListener('keydown',e=>{if(e.key==='Escape')closeButton.click()});
window.addEventListener('kpm-signed-in',()=>{if(panel.classList.contains('open'))show(true)});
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
    input.disabled=true;
    status.textContent='Sign in to use support';
    callButton.classList.remove('kpm-visible');
    note.textContent=previewNote;
    show(false);
  }
  window.addEventListener('kpm-signed-out',reset);
  function start(){
    const user=window.KPMAuth?.getUser();
    if(!user||active)return;
    const session=JSON.parse(sessionStorage.getItem('kpm-account-session-'+user.role)||'null');
    if(!session||session.user.id!==user.id||session.expiresAt<=Date.now())return;
    const staff=user.role==='admin';
    status.textContent='Connecting…';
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
      if(r.status===401||(r.status===403&&!path.startsWith('calls/'))){
        reset();
        note.textContent=r.status===401?'Please sign in again.':'Request inbox access from a Super Admin.';
        if(connect)connect.textContent=note.textContent;
        throw Error('Access unavailable');
      }
      if(!r.ok)throw Error(data.error||'Support unavailable');
      return data;
    }
    function report(e){
      if(!current())return;
      status.textContent='Support request failed';
      note.textContent=e.name==='TypeError'?'Cannot reach support. Check your connection and retry.':e.message;
    }
    const list=document.createElement('select');
    note.textContent='Loading support inbox…';
    list.setAttribute('aria-label','Support conversations');
    list.style.maxWidth='100%';
    box.replaceChildren(list);
    box.hidden=false;
    messages.replaceChildren();
    input.disabled=false;
    input.placeholder=staff?'Draft a reply…':'Write your message…';
    const drafts=new Map();
    function selectThread(next,carry=false){
      if(next===state.cid)return;
      drafts.set(state.cid,input.value);
      state.cid=next;
      if(!carry)input.value=drafts.get(next)||'';
    }
    const thread=()=> 'conversations/'+state.cid+'/';
    function button(label,fn){
      const el=document.createElement('button');
      el.type='button';
      el.style.cssText='margin:4px;padding:7px 10px;border:0;border-radius:7px;background:#123f2b;color:white;cursor:pointer';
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
    const relayCheck=new URLSearchParams(location.search).get('relay')==='verify';
    const diagnostics=document.createElement('div');
    if(relayCheck){
      diagnostics.style.cssText='padding:8px 14px;background:#edf4eb;color:#123f2b;font-size:13px';
      diagnostics.setAttribute('role','status');
      diagnostics.textContent='TURN test · Direct connections disabled';
      panel.insertBefore(diagnostics,box);
      state.controller.signal.addEventListener('abort',()=>diagnostics.remove());
    }
    function monitorRelay(c){
      let previous;
      c.monitor=setInterval(async()=>{
        if(call!==c || !c.pc)return;
        try{
          const stats=await c.pc.getStats();
          if(call!==c)return;
          const rows=Array.from(stats.values());
          const transport=rows.find(r=>r.type==='transport'&&r.selectedCandidatePairId);
          const pair=transport?stats.get(transport.selectedCandidatePairId):rows.find(r=>r.type==='candidate-pair'&&r.nominated&&r.state==='succeeded');
          const local=pair&&stats.get(pair.localCandidateId);
          const count=(type,key)=>rows.filter(r=>r.type===type&&(r.kind||r.mediaType)==='audio').reduce((total,r)=>total+(r[key]||0),0);
          const sent=count('outbound-rtp','packetsSent'),received=count('inbound-rtp','packetsReceived');
          const passing=local?.candidateType==='relay'&&pair.state==='succeeded'&&previous&&sent>previous.sent&&received>previous.received;
          previous={sent,received};
          diagnostics.textContent=(passing?'TURN verified':'Checking TURN')+' · Audio packets sent '+sent+' · Received '+received;
        }catch{if(call===c)diagnostics.textContent='TURN statistics unavailable'}
      },1500);
    }
    let call=null, busy=false;
    const endpoint=()=> 'calls/'+call.id+'/';
    const dial=button('Voice call',async()=>{
      if(!state.cid || call || !state.assigned){note.textContent='An agent must accept the conversation before calling.';return}
      const result=await api('calls','POST',{conversationId:state.cid,type:'voice'});
      call={id:result.id,caller_id:user.id};
      await connect(true);
    });
    const accept=button('Answer',()=>connect(false));
    const hangup=button('End call',()=>finish('ended'));
    function controls(){
      dial.hidden=!!call||!state.assigned;
      callButton.classList.toggle('kpm-visible',!!state.assigned);
      accept.hidden=!call||call.caller_id===user.id||!!call.pc;
      hangup.hidden=!call;
      list.disabled=!!call;
    }
    function cleanup(){
      const old=call;
      call=null;
      clearInterval(old?.monitor);
      if(relayCheck&&old?.monitor&&/^(Checking TURN|TURN verified)/.test(diagnostics.textContent))diagnostics.textContent='Last call · '+diagnostics.textContent;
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
      if(!call || call.pc || call.connecting)return;
      call.connecting=true;
      try{
        if(relayCheck)diagnostics.textContent='Requesting TURN credentials…';
        const iceServers=[{urls:'stun:stun.cloudflare.com:3478'}];
        try{
          const config=await api(endpoint()+'ice-servers','POST',{});
          iceServers.push(...config.iceServers);
        }catch{
          if(call!==currentCall)return;
          if(relayCheck)throw Error('TURN credentials unavailable');
          note.textContent='Relay unavailable. Trying a direct call.';
        }
        if(call!==currentCall)return;
        const pc=call.pc=new RTCPeerConnection({iceServers,iceTransportPolicy:relayCheck?'relay':'all'});
        if(relayCheck)monitorRelay(currentCall);
        controls();
        const stream=await navigator.mediaDevices.getUserMedia({audio:true});
        if(call!==currentCall){stream.getTracks().forEach(t=>t.stop());return}
        call.stream=stream;
        stream.getTracks().forEach(t=>pc.addTrack(t,stream));
        const path=endpoint();
        pc.ontrack=e=>{if(call===currentCall){audio.srcObject=e.streams[0];audio.play().catch(()=>{audio.controls=true})}};
        pc.onicecandidate=e=>{if(e.candidate&&call===currentCall)api(path+'signal','POST',{type:'ice',data:e.candidate.toJSON()}).catch(report)};
        pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed'&&call===currentCall){if(relayCheck)diagnostics.textContent='TURN connection failed';finish('failed').catch(report)}};
        if(outgoing){
          await pc.setLocalDescription(await pc.createOffer());
          await api(path+'signal','POST',{type:'offer',data:pc.localDescription});
        }else await api(path+'status','POST',{status:'accepted'});
        currentCall.ready=true;
        currentCall.pending=[];
      }catch(e){
        if(call===currentCall){if(relayCheck)diagnostics.textContent=e.message;await finish('failed').catch(()=>{})}
        throw e;
      }
    }
    async function pollCall(){
      if(busy||!current())return;
      busy=true;
      try{
        if(!call){
          const result=await api('incoming');
          if(!call && result.call?.callee_id===user.id && result.call.status==='ringing'){
            call=result.call;
            selectThread(call.conversation_id);
            if(workspace&&!document.getElementById('tab-support').classList.contains('active'))document.querySelector('[data-tab="support"]')?.click();
            show(true);
            controls();
            status.textContent='Incoming voice call';
            await refresh();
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
      if(!conversations.some(c=>c.id===state.cid)){
        if(staff&&input.value&&!state.cid&&conversations.length){
          list.prepend(new Option('Select a conversation',''));
        }else selectThread(conversations[0]?.id||null,!state.cid);
      }
      list.value=state.cid||'';
      const selected=conversations.find(c=>c.id===state.cid);
      state.assigned=!!selected?.assigned_to&&(!staff||selected.assigned_to===user.id);
      controls();
      status.textContent=call?(call.pc?.connectionState==='connected'?'Voice connected':call.caller_id===user.id?'Calling…':'Incoming call'):state.assigned?'Agent assigned':staff?'Support inbox':'KPM Care';
      input.placeholder=staff&&!state.cid?'Draft a reply…':'Write your message…';
      if(!state.cid){
        messages.replaceChildren();
        note.textContent=staff?(conversations.length?'Select a conversation before sending.':'No requests yet. You can draft a reply.'):'Send a message to start a conversation.';
        return;
      }
      const path=thread();
      const data=await api(path+'messages');
      if(request!==state.request||path!==thread())return;
      messages.replaceChildren();
      for(const m of data.messages)say(m.body,m.message_type!=='system'&&m.sender_id===user.id?'user':'bot');
      note.textContent=state.assigned?'Messages saved · Voice available':staff?'Assign this request to take a call.':'Waiting for an agent to accept.';
      const seq=data.messages.at(-1)?.seq;
      if(seq && panel.classList.contains('open') && !document.hidden && state.read!==seq){
        await api(path+'read','POST',{seq});
        state.read=seq;
      }
    }
    list.onchange=()=>{selectThread(list.value||null,!state.cid);refresh().catch(report)};
    if(!staff)button('New request',async()=>{
      if(call)return;
      selectThread((await api('conversations','POST',{})).id,true);
      input.focus();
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
      const body=input.value.trim();
      if(!body||state.sending)return;
      if(!state.cid&&staff){note.textContent='Select a customer or partner conversation to send this reply.';return}
      state.sending=true;
      try{
        if(!state.cid){
          const created=await api('conversations','POST',{});
          if(!current()||state.cid)return;
          selectThread(created.id,true);
        }
        const cid=state.cid;
        await api(thread()+'messages','POST',{body});
        if(current()&&state.cid===cid&&input.value.trim()===body)input.value='';
        if(drafts.get(cid)?.trim()===body)drafts.delete(cid);
        await refresh();
      }catch(e){report(e)}finally{state.sending=false}
    };
    state.timer=setInterval(()=>{if(!document.hidden&&panel.classList.contains('open'))refresh().catch(report)},5000);
    refresh().catch(report);
  }

  if(supportOrigin){
    window.addEventListener('kpm-signed-in',start);
    if(window.KPMAuth?.getUser())start();
  }
  form.addEventListener('submit',e=>{
    e.preventDefault();
    if(!active)return;
    e.stopImmediatePropagation();
    active.send();
  },true);
})();
