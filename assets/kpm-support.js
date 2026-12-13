(()=>{if(document.getElementById('kpm-support-launcher'))return;
const style=document.createElement('style');style.textContent=`
#kpm-support-launcher,#kpm-call-launcher{position:fixed;right:20px;z-index:9998;width:58px;height:58px;border:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;box-shadow:0 8px 28px #102d1d40}
#kpm-support-launcher{bottom:20px;background:#123f2b;color:#fff}
#kpm-call-launcher{bottom:90px;background:#c5a45b;color:#173523}
#kpm-support-launcher svg,#kpm-call-launcher svg{width:26px;height:26px}
#kpm-support-launcher:focus-visible,#kpm-call-launcher:focus-visible{outline:3px solid #d9b86e;outline-offset:3px}
#kpm-support-panel{position:fixed;right:20px;bottom:90px;width:min(365px,calc(100vw - 28px));height:490px;max-height:calc(100dvh - 185px);z-index:9999;background:#fff;border:1px solid #e6e7df;border-radius:19px;box-shadow:0 18px 60px #102d1d35;display:none;overflow:hidden;font:14px Arial;color:#233329}
#kpm-support-panel.open{display:flex;flex-direction:column}
.kpm-chat-head{background:#123f2b;color:#fff;padding:17px;display:flex;justify-content:space-between;align-items:center}
.kpm-chat-head strong{display:block;font-size:15px}.kpm-chat-head small{opacity:.8}
.kpm-chat-close{border:0;background:transparent;color:white;font-size:24px;cursor:pointer}
.kpm-chat-notice{padding:8px 13px;background:#f7f4e9;color:#74643a;font-size:10px;line-height:1.4}
.kpm-chat-messages{padding:14px;display:flex;flex:1;flex-direction:column;gap:10px;overflow:auto;background:#fbfcf9}
.kpm-bubble{max-width:85%;padding:10px 12px;border-radius:13px;line-height:1.45;font-size:13px;white-space:pre-wrap}
.kpm-bot{background:#edf2ec;align-self:flex-start}.kpm-user{background:#123f2b;color:#fff;align-self:flex-end}
.kpm-chat-actions{display:flex;gap:7px;flex-wrap:wrap;padding:0 12px 10px}
.kpm-chat-actions button{border:1px solid #d6dfd4;background:#fff;color:#244a35;border-radius:30px;padding:7px 10px;font-size:11px;cursor:pointer}
.kpm-chat-form{display:flex;gap:8px;padding:11px;border-top:1px solid #eee}
.kpm-chat-form input{min-width:0;flex:1;border:1px solid #dce2da;border-radius:24px;padding:11px;font-size:13px}
.kpm-chat-form button{border:0;border-radius:50%;width:40px;background:#c5a45b;color:#142d20;font-weight:bold}
#kpm-call-preview{display:none;position:fixed;right:20px;bottom:160px;z-index:10000;width:min(320px,calc(100vw - 28px));padding:18px;border:1px solid #e6e7df;border-radius:16px;background:#fff;box-shadow:0 18px 60px #102d1d35;font:14px Arial;color:#233329}
#kpm-call-preview.open{display:block}#kpm-call-preview strong{display:block;color:#123f2b;font-size:16px;margin-bottom:8px}
#kpm-call-preview p{font-size:12px;line-height:1.5;color:#667267;margin:0 0 12px}
#kpm-call-preview button{border:0;border-radius:8px;padding:9px 12px;background:#123f2b;color:white;font-weight:600;cursor:pointer}
@media(max-width:480px){#kpm-support-launcher,#kpm-call-launcher{right:14px}#kpm-support-panel{right:10px;bottom:84px;max-height:calc(100dvh - 175px)}#kpm-call-preview{right:10px;bottom:155px}}
`;
document.head.appendChild(style);
const chatSvg='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z"/></svg>';
const callSvg='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.45 3.1a2 2 0 0 1-.57 1.7L7.1 10.4a16 16 0 0 0 6 6l1.88-1.89a2 2 0 0 1 1.7-.57l3.1.45A2 2 0 0 1 22 16.92Z"/></svg>';
const launcher=document.createElement('button');launcher.id='kpm-support-launcher';launcher.innerHTML=chatSvg;launcher.title='Chat with KPM';launcher.setAttribute('aria-label','Open KPM customer support chat');
const panel=document.createElement('section');panel.id='kpm-support-panel';panel.setAttribute('aria-label','KPM customer support');
panel.innerHTML='<div class="kpm-chat-head"><div><strong>KPM Customer Care</strong><small>AI assistant · Live agent handover preview</small></div><button class="kpm-chat-close" aria-label="Close chat">×</button></div><div class="kpm-chat-notice">Preview mode: sample automated replies only. Live AI and agent messaging are not connected yet.</div><div class="kpm-chat-messages" aria-live="polite"><div class="kpm-bubble kpm-bot">Hello! Welcome to KPM. I am your virtual assistant. How can I help with your order, delivery, payment, return or account today?</div></div><div class="kpm-chat-actions"><button data-q="I need help with an order">Order help</button><button data-q="I have a delivery question">Delivery</button><button data-q="I want to speak to a live agent">Talk to an agent</button></div><form class="kpm-chat-form"><input aria-label="Type your question" placeholder="Type your question…" required><button aria-label="Send message">➤</button></form>';
document.body.append(launcher,panel);
const messages=panel.querySelector('.kpm-chat-messages'),form=panel.querySelector('form'),input=form.querySelector('input');
function say(text,who){const el=document.createElement('div');el.className='kpm-bubble '+(who==='user'?'kpm-user':'kpm-bot');el.textContent=text;messages.appendChild(el);messages.scrollTop=messages.scrollHeight}
function answer(q){const s=q.toLowerCase();if(/agent|human|person|representative|staff/.test(s))return 'I can help arrange a live-agent handover. This preview cannot send the conversation to an agent yet. In production, your message and chat history will enter the KPM Admin Support inbox.';if(/deliver|ship|track|courier/.test(s))return 'For delivery help, please keep your order ID ready. Live shipment lookup will be available after KPM order tracking is connected. Would you like a live agent?';if(/refund|return|replace|cancel/.test(s))return 'I can guide you with returns, replacements and refunds. Eligibility depends on the product and order status. Please share your order ID without payment or password details. Would you like a live agent?';if(/pay|payment|upi|transaction/.test(s))return 'For payment issues, never share OTPs, PINs or full card details. Keep your order ID and payment reference ready. Live support routing will be enabled in the production version.';if(/order/.test(s))return 'I can help with order questions. Please have your KPM order ID ready. Live order lookup will be enabled after the secure order API is connected.';if(/product|stock|available|price/.test(s))return 'I can help with product questions. The production AI assistant will use KPM live catalogue and approved product information. Would you like a live agent?';return 'Thanks for your question. The production KPM AI assistant will understand this using the approved KPM knowledge base. This preview is not connected to the AI service yet. You can request a live agent when support routing is enabled.'}
function send(q){if(!q.trim())return;say(q,'user');input.value='';setTimeout(()=>say(answer(q),'bot'),350)}
form.addEventListener('submit',e=>{e.preventDefault();send(input.value)});panel.querySelectorAll('[data-q]').forEach(b=>b.addEventListener('click',()=>send(b.dataset.q)));launcher.addEventListener('click',()=>panel.classList.toggle('open'));panel.querySelector('.kpm-chat-close').addEventListener('click',()=>panel.classList.remove('open'));
const path=location.pathname;
if(/\/(customer|partner)\/?$/.test(path)){
 const call=document.createElement('button');call.id='kpm-call-launcher';call.innerHTML=callSvg;call.title='Call KPM Admin';call.setAttribute('aria-label','Call KPM Admin');
 const preview=document.createElement('section');preview.id='kpm-call-preview';preview.innerHTML='<strong>Call KPM Admin</strong><p>Internet voice calling will be available after the secure WebRTC service is connected. This is a frontend preview; no call will be placed yet.</p><button type="button">Close</button>';
 document.body.append(call,preview);call.addEventListener('click',()=>preview.classList.toggle('open'));preview.querySelector('button').addEventListener('click',()=>preview.classList.remove('open'));
}
})();