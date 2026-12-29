(()=>{if(document.getElementById('kpm-support-launcher'))return;
const assetRoot=new URL('.',document.currentScript?.src||location.origin+'/KPM-design/assets/');
const theme=/(^|\/)partner\//.test(location.pathname)?'evergreen':/(^|\/)customer\//.test(location.pathname)?'pulse':'classic';
function node(tag,cls,text){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!=null)n.textContent=text;
  return n;
}
function icon(id){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('class','kc-icon');
  const use=document.createElementNS(svg.namespaceURI,'use');
  use.setAttribute('href',new URL('kpm-care-icons.svg?v=48#'+id,assetRoot).href);
  svg.append(use);
  return svg;
}
function tool(label,id,fn,showText=false){
  const b=node('button','kc-tool');
  b.type='button';b.title=label;b.setAttribute('aria-label',label);
  b.append(icon(id));if(showText)b.append(label);b.onclick=fn;
  return b;
}
function initials(name){
  return String(name||'KPM').trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase();
}
function avatar(name){
  const a=node('span','kc-avatar',initials(name));
  a.setAttribute('aria-hidden','true');
  a.dataset.tone=String((name||'K').charCodeAt(0)%5);
  return a;
}
function stamp(value,full=false){
  if(!value)return '';
  const date=new Date(String(value).replace(' ','T').replace(/(\d{2}:\d{2}:\d{2})$/,'$1Z'));
  if(!Number.isFinite(+date))return '';
  const today=date.toDateString()===new Date().toDateString();
  return date.toLocaleString('en-IN',{...(!today||full?{day:'numeric',month:'short'}:{}),...(today||full?{hour:'numeric',minute:'2-digit'}:{})});
}
const css=document.createElement('style');css.textContent=`
.kpm-file-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;white-space:normal}
.kpm-file-actions button,.kpm-file-preview button{font:600 13px/1.2 Arial,sans-serif;border:1px solid #cbded1;border-radius:9px;color:#123f2b;background:white;min-height:39px;padding:8px 14px;cursor:pointer}
.kpm-file-actions button:first-child,.kpm-file-preview .kpm-file-save{background:#e7c880;color:#173523;border-color:#e7c880}
.kpm-file-preview{box-sizing:border-box;width:min(94vw,960px);height:min(88dvh,900px);max-width:96vw;max-height:94dvh;border:0;border-radius:18px;padding:0;background:#f4f6f3;color:#173523;font:14px/1.5 system-ui,sans-serif;margin:auto;box-shadow:0 22px 80px #08190f55}
.kpm-file-preview[open]{display:flex;flex-direction:column}
.kpm-file-preview::backdrop{background:#071c17b8}
.kpm-file-preview header,.kpm-file-preview footer,.kpm-file-preview nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 16px;margin:0;background:white;color:#143e2a;text-align:left}
.kpm-file-preview header{background:#123f2b;color:white;flex-wrap:nowrap}
.kpm-file-preview strong{flex:1;overflow-wrap:anywhere;max-height:5em;overflow:auto}
.kpm-file-preview footer{justify-content:space-between}
.kpm-file-preview button:disabled{opacity:.55;cursor:default}
.kpm-file-preview nav{justify-content:center;padding:8px}
.kpm-file-preview nav:empty{display:none}
.kpm-file-body{flex:1;min-height:0;overflow:auto;padding:12px;overscroll-behavior:contain;color:#182e21}
.kpm-file-body pre{background:white;white-space:pre-wrap;overflow-wrap:anywhere;padding:16px;font:14px/1.6 monospace;margin:0}
.kpm-file-body img,.kpm-file-body canvas{display:block;margin:auto;max-width:100%;height:auto;object-fit:contain}
.kpm-file-body img{max-height:100%;cursor:zoom-in}
.kpm-file-body img.kpm-full{max-width:none;max-height:none;cursor:zoom-out}
.kpm-file-body table{background:white;border-collapse:collapse;width:max-content;min-width:100%}
.kpm-file-body td,.kpm-file-body th{padding:5px 9px;border:1px solid #d2ded4;white-space:pre-wrap;max-width:350px;overflow-wrap:anywhere;text-align:left}
.kpm-file-body th{background:#e4efe7}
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
#kpm-support-panel [hidden],.care-call[hidden],.care-call [hidden]{display:none!important}
#kpm-support-panel{overflow:auto}.kpm-footnote{color:#365643;font-size:12px}.kpm-bubble{overflow-wrap:anywhere}
.care-call,.care-history{box-sizing:border-box;position:fixed;z-index:2147483646;max-height:85dvh;overflow:auto;width:min(365px,94vw);border:1px solid #bca362;border-radius:24px;box-shadow:0 18px 60px #08241755;padding:24px;background:#103c2e;color:white;font:14px/1.5 system-ui;text-align:center}
.care-call{top:6vh;left:50%;transform:translateX(-50%)}
.care-call small,.care-clock{letter-spacing:2px;color:#efd795}
.care-call h2{font:600 24px Georgia;color:white;margin:12px 0}
.care-actions button,.care-history button{background:#e0f2dd!important;color:#133e2b!important}
.care-actions button:last-child{background:#ba3939!important;color:white!important}
.care-call.ringing{animation:careRing 1.5s infinite}
@keyframes careRing{50%{box-shadow:0 0 0 10px #b9994f66,0 16px 55px #08241745}}
@media(prefers-reduced-motion:reduce){.care-call.ringing{animation:none}}
.care-history::backdrop{background:#081c1866}.care-history p{padding:10px;border-top:1px solid #ffffff33}
#kpm-call-launcher{bottom:22px;right:91px;background:#e8c779;color:#123d30;z-index:10001}
#kpm-call-launcher[hidden]{display:none!important}
.care-call{inset:0;margin:auto;width:min(408px,96vw);height:min(560px,96dvh);max-height:96dvh;padding:32px 20px;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;background:radial-gradient(ellipse at top,#206650,#082d25 74%);border:1px solid #ffffff40;box-shadow:0 0 0 120vmax #061b19b8,0 22px 60px #04191466;animation:none!important;transform:none}
.care-call[data-direction=outgoing]{background:radial-gradient(ellipse at top,#24546a,#102636 74%)}
.care-call small{letter-spacing:3px;font:600 12px system-ui;color:#f6d995}
.care-call h2{font:500 30px Georgia,serif;margin:12px 0 0}
.care-call p{color:#e0efe8;font:14px/1.5 system-ui;margin:6px 0}
.care-call .care-avatar{width:100px;min-height:100px;border:1px solid #efd59788;border-radius:50%;display:grid;place-items:center;background:#ffffff12;color:#ffe3a2;font:26px Georgia,serif;margin:20px 0}
.care-call.ringing .care-avatar{animation:carePulse 2s infinite}
@keyframes carePulse{0%{box-shadow:0 0 0 0 #efd59766}100%{box-shadow:0 0 0 26px #efd59700}}
.care-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.care-actions button,.care-call .sound-key{border-radius:30px!important;padding:13px 19px!important;font:600 14px system-ui;min-height:46px}
.care-actions button:first-child{background:#67e6a1!important}
.care-actions button:last-child{background:#c53743!important}
.care-call .sound-key{background:#f6d995!important;color:#103c2e!important}
@media(max-width:480px){#kpm-call-launcher{bottom:14px;right:78px}.care-call{width:100vw;height:100dvh;max-height:100dvh;border-radius:0;padding:32px 16px}}
@media(max-height:490px){.care-call{justify-content:flex-start;padding:10px}.care-call .care-avatar{display:none}}
@media(prefers-reduced-motion:reduce){.care-call.ringing .care-avatar{animation:none}}
.care-call{background:linear-gradient(165deg,#f5f9ee,#e2f2e9);color:#143f33;border:0;border-radius:32px;width:min(420px,96vw);height:min(605px,96dvh);padding:24px 18px;gap:10px}
.care-call[data-direction=outgoing]{background:linear-gradient(160deg,#fff9ec,#f5edd9)}
.care-call small{color:#336250;font:700 11px system-ui;letter-spacing:2px;border:1px solid #38644a38;padding:7px 15px;border-radius:90px}
.care-call h2{color:#123f32;font:600 28px Georgia;margin:0;max-width:100%;overflow-wrap:anywhere}
.care-call .care-avatar{background:#174d3f;border:4px solid #ffffffbd;box-shadow:0 6px 24px #15473226;min-height:98px;width:98px;margin:12px 0}
.care-call[data-direction=outgoing] .care-avatar{background:#23465a}
.care-call p,.care-call .care-output,.care-call .care-notice{color:#365646;margin:0;font:14px/1.4 system-ui}
.care-call .care-notice,.care-call .care-output{font-size:12px}
.care-call .care-output:empty,.care-call .care-clock:empty{display:none}
.care-call.recording p{color:#a11a25;font-weight:bold}
.care-clock{color:#103f32;font:600 23px monospace}
.care-call .care-actions{width:100%;justify-content:center;gap:10px}
.care-call .care-actions button{margin:0!important;min-width:28%;padding:12px 14px!important;background:#fff!important;box-shadow:0 3px 10px #173f2f15}
.care-call .care-actions button[aria-pressed=true]{background:#174d3f!important;color:white!important}
.care-call .care-actions button:first-child{background:#187345!important;color:white!important;min-width:42%}
.care-call .care-actions button:last-child{background:#ba3138!important;color:white!important;min-width:42%}
.care-call:not(.ringing) .care-actions button:last-child{width:76%;margin-top:8px!important}
@media(max-width:480px){.care-call{width:100vw;height:100dvh;max-height:100dvh;border-radius:0}}
@media(max-height:540px){.care-call{justify-content:flex-start}.care-call .care-avatar{display:none}}
/* KPM Care professional gradient call theme */
.care-call,.care-call[data-direction=outgoing]{background:radial-gradient(ellipse at 50% 12%,#344e85 0%,#142039 62%,#101a30 100%);color:#fff;border:1px solid #526b9a;box-shadow:0 0 0 120vmax #101827b8,0 24px 65px #080f2580}
.care-call small{color:#b6c8ed;border-color:#526b9a}
.care-call h2{color:#fff;font:600 28px system-ui}
.care-call .care-avatar,.care-call[data-direction=outgoing] .care-avatar{background:linear-gradient(145deg,#5579bb,#263c69);color:#e0eaff;border:2px solid #6486c3;box-shadow:0 0 0 12px #344e8580,0 0 0 24px #344e8540;margin:32px 0}
.care-call p,.care-call .care-output,.care-call .care-notice,.care-call .care-clock{color:#b6c8ed}
.care-call.recording p{color:#ff9393}
.care-call .care-actions{background:#243653;border-radius:22px;padding:16px;box-sizing:border-box}
.care-call .care-actions button{background:#354c70!important;color:#fff!important;box-shadow:none}
.care-call .care-actions button[aria-pressed=true]{background:#5274ad!important}
.care-call .care-actions button:first-child{background:#20ad68!important}
.care-call .care-actions button:last-child{background:#e5484d!important}
.care-call .sound-key{background:#354c70!important;color:#fff!important}

/* Responsive Care workspace */
#kpm-support-panel{box-sizing:border-box;overflow:hidden}
#kpm-support-panel:not(.kpm-staff){width:min(520px,calc(100vw - 32px));height: min(740px,calc(100dvh - 110px))}
#kpm-support-panel .kpm-top,#kpm-support-panel .kpm-chat-form,#kpm-support-panel .kpm-footnote{flex-shrink:0}
#kpm-support-panel .kpm-chat-messages{min-height:0;overscroll-behavior:contain;font-size:15px}
#kpm-support-panel .kpm-bubble{font-size:14px}
#kpm-support-panel .kpm-chat-form input{font-size:16px}
#kpm-support-panel .kpm-chat-form button{flex-shrink:0}
#kpm-support-panel .kpm-personal-nav{display:flex;gap:6px;padding:8px;background:#fff;flex-shrink:0}
#kpm-support-panel .kpm-personal-nav button{flex:1;min-height:44px;border:1px solid #d8e2d7;border-radius:10px;background:white;color:#17452f;font-weight:600}
#kpm-support-panel .kpm-personal-nav button[aria-pressed=true]{background:#174b32;color:white}
#kpm-support-panel.kpm-history-mode .kpm-chat-messages,#kpm-support-panel.kpm-history-mode .kpm-chat-form{display:none}
#kpm-support-panel.kpm-history-mode .kpm-personal-box{flex:1;min-height:0;max-height:none!important;overflow:auto}
#kpm-support-panel:not(.kpm-history-mode) .kpm-personal-box{flex-shrink:0;max-height:70px!important}
@media(max-width:700px),(pointer:coarse) and (max-device-width:700px){
#kpm-support-panel:not(.kpm-staff){inset:0!important;width:100%!important;height:100dvh!important;max-height:none!important;border-radius:0;z-index:10002}
#kpm-support-panel .kpm-chat-form{padding:8px 10px max(8px,env(safe-area-inset-bottom))}
#kpm-support-panel .kpm-top{padding:12px}
#kpm-support-panel .kpm-status{margin-top:6px}
}
`;document.head.appendChild(css);
const chatSvg='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z"/></svg>';
const callSvg='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.45 3.1a2 2 0 0 1-.57 1.7L7.1 10.4a16 16 0 0 0 6 6l1.88-1.89a2 2 0 0 1 1.7-.57l3.1.45A2 2 0 0 1 22 16.92Z"/></svg>';
const launcher=document.createElement('button');launcher.id='kpm-support-launcher';launcher.innerHTML=chatSvg;launcher.title='Chat with KPM';launcher.setAttribute('aria-label','Open KPM customer support chat');
const panel=document.createElement('section');panel.id='kpm-support-panel';panel.setAttribute('aria-label','KPM customer support');
panel.innerHTML='<div class="kpm-top"><div class="kpm-topline"><div class="kpm-brandline"><div class="kpm-mark">K</div><div><strong>KPM Care</strong><small>Chat &amp; calls</small></div></div><button class="kpm-header-call" type="button" aria-label="Call KPM Support" title="Call KPM Support"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72l.45 3.1a2 2 0 0 1-.57 1.7L7.1 10.4a16 16 0 0 0 6 6l1.88-1.89a2 2 0 0 1 1.7-.57l3.1.45A2 2 0 0 1 22 16.92Z"/></svg></button><button class="kpm-chat-close" aria-label="Close chat">×</button></div><div class="kpm-status"><i></i> KPM Care</div></div><div class="kpm-welcome"><div class="eyebrow">WELCOME TO KPM</div><h3>How can we help today?</h3><p>Choose a topic below or send us a message. We are here to make your experience simple.</p></div><div class="kpm-chat-messages" aria-live="polite"></div><div class="kpm-quick"><div class="kpm-quick-title">QUICK HELP</div><div class="kpm-chat-actions"><button data-q="I need help with an order"><span>▣</span> Order support</button><button data-q="I have a delivery question"><span>⌁</span> Delivery & tracking</button><button data-q="I need help with a payment"><span>₹</span> Payment help</button><button data-q="I want to speak to a live agent"><span>♧</span> Talk to our team</button></div></div><form class="kpm-chat-form"><input aria-label="Type your question" placeholder="Write your message…" required><button aria-label="Send message">➤</button></form><div class="kpm-footnote">Sign in to contact KPM</div>';
document.body.append(launcher,panel);
launcher.dataset.care=panel.dataset.care=theme;
const brand=panel.querySelector('.kpm-brandline strong'),mark=panel.querySelector('.kpm-mark');
mark.replaceChildren(icon('Headset'));
const messages=panel.querySelector('.kpm-chat-messages'),form=panel.querySelector('form'),input=form.querySelector('input');
function say(t,who){const el=document.createElement('div');el.className='kpm-bubble '+(who==='user'?'kpm-user':'kpm-bot');el.textContent=t;messages.appendChild(el);messages.scrollTop=messages.scrollHeight}
const staging='https://kpm-support-staging.kpmprivatelimited.workers.dev';
const live='https://kpmprivatelimited.github.io';
const supportOrigin=location.origin===staging?staging:
  location.origin===live && location.pathname.startsWith('/KPM-design/')?'https://kpm-support-api.kpmprivatelimited.workers.dev':null;
const workspace=document.getElementById('support-workspace');
const connectionLabel=document.getElementById('support-connection');
const status=panel.querySelector('.kpm-status');
const callButton=panel.querySelector('.kpm-header-call');
callButton.classList.add('kpm-visible');
callButton.hidden=true;
const closeButton=panel.querySelector('.kpm-chat-close');
panel.querySelector('.kpm-quick').remove();
panel.querySelector('.kpm-welcome').remove();
messages.replaceChildren();
status.textContent='Sign in to use support';
input.disabled=true;
input.maxLength=5000;
const emojiButton=document.createElement('button');
emojiButton.type='button';emojiButton.textContent='☺';emojiButton.title='Insert emoji';emojiButton.setAttribute('aria-label','Insert emoji');
emojiButton.style.cssText='flex:0 0 38px;width:38px;font-size:23px;background:#edf4eb;color:#174b32;border:0;border-radius:50%;cursor:pointer';
const emojiPicker=document.createElement('div');
emojiPicker.className='kc-emoji';emojiPicker.hidden=true;emojiPicker.setAttribute('aria-label','Emoji picker');
emojiPicker.style.cssText='padding:8px;background:#fff;border:1px solid #dfe7dc;border-radius:10px;flex-wrap:wrap;gap:4px';
for(const emoji of ['😀','😊','😂','😍','👍','🙏','❤️','🎉','😢','😡','🤔','👋','✅','📦','🥥','🙌','🙂','😅','🤝','✨']){
  const b=document.createElement('button');b.type='button';b.textContent=emoji;b.setAttribute('aria-label',emoji);
  b.style.cssText='font-size:22px;background:none;border:0;padding:5px;cursor:pointer';
  b.addEventListener('click',()=>{if(input.disabled)return;const start=input.selectionStart??input.value.length,end=input.selectionEnd??start;if(input.value.length-(end-start)+emoji.length>input.maxLength)return;input.setRangeText(emoji,start,end,'end');input.dispatchEvent(new Event('input',{bubbles:true}));emojiPicker.hidden=true;emojiButton.setAttribute('aria-expanded','false');input.focus()});
  emojiPicker.append(b);
}
emojiButton.setAttribute('aria-expanded','false');
emojiButton.addEventListener('click',()=>{if(input.disabled)return;emojiPicker.hidden=!emojiPicker.hidden;emojiButton.setAttribute('aria-expanded',String(!emojiPicker.hidden))});

const attachmentButton=document.createElement('button');
attachmentButton.type='button';
attachmentButton.textContent='📎';
attachmentButton.title='Attach file';
attachmentButton.setAttribute('aria-label','Attach file');
attachmentButton.style.cssText='flex:0 0 38px;width:38px;background:#edf4eb;color:#174b32;border:0;border-radius:50%;cursor:pointer';

const attachmentInput=document.createElement('input');
attachmentInput.type='file';
attachmentInput.accept='.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.docx,.xlsx';
attachmentInput.hidden=true;

form.append(attachmentInput);
form.insertBefore(attachmentButton,input);

attachmentButton.addEventListener('click',()=>{
  if(input.disabled)return;
  attachmentInput.click();
});

form.insertBefore(emojiButton,input);form.parentNode.insertBefore(emojiPicker,form);

emojiButton.replaceChildren(icon('Smile'));
  attachmentButton.replaceChildren(icon('Paperclip'));
  const sendButton=form.querySelector('[aria-label="Send message"]');
  sendButton.replaceChildren(icon('Send'));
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
      if(!panel.closest('.kc-layout'))workspace.append(panel);
      panel.style.cssText='position:relative;inset:auto;width:100%;height:600px;max-height:75vh;z-index:auto';
      if(connectionLabel)connectionLabel.hidden=true;
    }
    if(supportOrigin)start();
    else foot.textContent='Support is unavailable on this host.';
  }else{
    if(workspace&&connectionLabel)connectionLabel.hidden=false;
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
// The inbox loads directly; there is no separate Open inbox button.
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
  let active=null,primedAudio=null;
  // Capture a user gesture on the login page before asynchronous authentication completes.
  document.addEventListener('click',()=>{
    if(active||primedAudio)return;
    try{
      primedAudio=new (window.AudioContext||window.webkitAudioContext)();
      primedAudio.resume().catch(()=>{});
    }catch{}
  },true);
  function reset(){
    if(!active)return;
    active.controller.abort();
    clearInterval(active.timer);
    active=null;
    box.hidden=true;
    box.classList.remove('kc-utility');
    box.replaceChildren();
    panel.querySelector('.kpm-personal-nav')?.remove();
    panel.classList.remove('kpm-history-mode','kc-desk','kpm-staff');
    panel.dataset.care=theme;
    brand.textContent='KPM Care';mark.replaceChildren(icon('Headset'));
    sendButton.replaceChildren(icon('Send'));callButton.replaceChildren(icon('Phone'));
    box.classList.remove('kpm-personal-box');
    messages.replaceChildren(...original);
    input.value='';
    input.disabled=true;
    status.textContent='Sign in to use support';
    callButton.hidden=true;
    note.textContent=previewNote;
    show(false);
  }
  window.addEventListener('kpm-signed-out',reset);
  function start(){
    try{
    const user=window.KPMAuth?.getUser();
    if(!user||active)return;
    const session=JSON.parse(sessionStorage.getItem('kpm-account-session-'+user.role)||'null');
    if(!session||session.user.id!==user.id||session.expiresAt<=Date.now())return;
    const staff=user.role==='admin'||user.role==='super_admin'||user.superAdmin===true;
    if(staff&&user.access?.chat==='none')return;
    const readOnly=staff&&user.access?.chat==='view';
    panel.classList.toggle('kc-readonly',readOnly);
    if(readOnly)form.setAttribute('inert','');else form.removeAttribute('inert');
    const desk=!!(staff&&workspace);
    panel.classList.toggle('kpm-staff',staff);
    panel.dataset.care=staff?'admin':user.role==='partner'?'evergreen':theme;
    if(desk){
      panel.classList.add('open','kc-desk');
      if(connectionLabel)connectionLabel.hidden=true;
      sendButton.append('Send');
    }
    // The sign-in prompt is only for unauthenticated visitors. Once any portal
    // session is verified, clear it so it cannot remain visible in Admin Care.
    loginLink.remove();
    messages.replaceChildren();
    status.textContent=staff?'Loading Admin support…':'Connecting…';
    const state=active={controller:new AbortController(),cid:null};
    const customerDetails=document.createElement('div');
    customerDetails.setAttribute('aria-label','Customer details');
    customerDetails.style.cssText='display:none;margin:12px 0;padding:16px;border:1px solid #dfe7dc;border-radius:14px;background:#fbfcf9;color:#173e2d';
    const detailTitle=document.createElement('h3');detailTitle.textContent='Customer details';detailTitle.style.cssText='margin:0 0 12px;font-size:17px';
    const detailGrid=document.createElement('div');detailGrid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px';
    const detailStatus=document.createElement('select');detailStatus.setAttribute('aria-label','Conversation status');detailStatus.style.cssText='padding:9px;border:1px solid #cfd9cc;border-radius:8px;background:white;color:#173e2d';
    for(const value of ['open','in_progress','resolved']){const opt=document.createElement('option');opt.value=value;opt.textContent=value==='in_progress'?'In Progress':value[0].toUpperCase()+value.slice(1);detailStatus.append(opt)}
    const detailStatusWrap=document.createElement('label');detailStatusWrap.textContent='Conversation status';detailStatusWrap.style.cssText='display:grid;gap:5px;font-size:12px;font-weight:700;color:#66766a';
    detailStatusWrap.append(detailStatus);
    customerDetails.append(detailTitle,detailGrid,detailStatusWrap);
    const viewCustomerButton=document.createElement('button');
    viewCustomerButton.type='button';
    viewCustomerButton.textContent='View full customer profile';
    viewCustomerButton.style.cssText='margin-top:12px;padding:10px 14px;border:0;border-radius:9px;background:#174b32;color:#fff;font-weight:700;cursor:pointer';
    viewCustomerButton.hidden=true;
    viewCustomerButton.addEventListener('click',()=>{
      const customerId=inboxConversations.find(c=>c.id===state.cid)?.created_by;
      if(!customerId)return;
      document.querySelector('button[data-tab="customers"]')?.click();
      window.dispatchEvent(new CustomEvent('kpm-view-customer',{detail:{id:customerId}}));
    });
    customerDetails.append(viewCustomerButton);
    if(workspace){workspace.insertBefore(customerDetails,workspace.firstChild);state.controller.signal.addEventListener('abort',()=>customerDetails.remove(),{once:true});}
    const current=()=>active===state && window.KPMAuth.getUser()?.id===user.id;
    async function api(path,method='GET',body){
      if(!current())throw Error('Session changed');
      if(readOnly&&method!=='GET')throw Error('View-only access.');
      const requestSignal=AbortSignal.any([state.controller.signal,AbortSignal.timeout(12000)]);
      const r=await fetch(supportOrigin+'/api/support/'+path,{
        method,redirect:'error',signal:requestSignal,
        headers:{Authorization:'Bearer '+session.token,'Content-Type':'application/json'},
        body:JSON.stringify(body)
      });
      const raw=await r.text();
      let data={};
      try{data=raw?JSON.parse(raw):{}}catch{throw Error('Support API returned an invalid response (HTTP '+r.status+'). Please retry.')}
      if(!current())throw Error('Session changed');
      if(r.status===401||(r.status===403&&!path.startsWith('calls/'))){
        reset();
        note.textContent=r.status===401?'Please sign in again.':'Request inbox access from a Super Admin.';
        if(connectionLabel)connectionLabel.textContent=note.textContent;
      if(layout&&!panel.getClientRects().length){
        const warning=node('div','kc-warning',note.textContent);
        warning.setAttribute('role','alert');
        layout.querySelector('.kc-warning')?.remove();
        layout.append(warning);
        setTimeout(()=>warning.remove(),7000);
      }
        throw Error('Access unavailable');
      }
      if(!r.ok)throw Error(data.error||'Support request failed (HTTP '+r.status+').');
      return data;
    }
    function report(e){
      if(!current())return;
      status.textContent='Support connection failed';
      note.textContent=e.name==='TimeoutError'?'Support service did not respond within 12 seconds. Check the support API connection.':e.name==='AbortError'?'Support request was cancelled. Please reopen Support.':e.name==='TypeError'?'Cannot reach support API. Check the service and network connection.':e.message;
      if(connectionLabel)connectionLabel.textContent=note.textContent;
      if(layout&&!panel.getClientRects().length){
        const warning=node('div','kc-warning',note.textContent);
        warning.setAttribute('role','alert');
        layout.querySelector('.kc-warning')?.remove();
        layout.append(warning);
        setTimeout(()=>warning.remove(),7000);
      }
    }
    let layout,callDetail,detailPane,identity,subject,activity,assignWrap,profileTicket,callFilter='all';
    let historyCalls=[],activeCallId=null,activityKey='',runActivity=0;
    let nearBottom=true;
    messages.addEventListener('scroll',()=>{nearBottom=messages.scrollHeight-messages.scrollTop-messages.clientHeight<42},{signal:state.controller.signal});
    const resize=new ResizeObserver(()=>{if(nearBottom&&messages.clientHeight)messages.scrollTop=messages.scrollHeight});
    resize.observe(messages);
    state.controller.signal.addEventListener('abort',()=>resize.disconnect(),{once:true});
    const narrow=matchMedia('(max-width: 760px)');
    function pane(view){
      if(!layout)return;
      layout.dataset.pane=view;
      layout.classList.remove('kc-menu-open');
      if(view==='thread')messages.scrollTop=messages.scrollHeight;
      if(view!=='log')for(const a of callDetail.querySelectorAll('audio'))a.pause();
    }
    function revealChat(cid){
      const c=inboxConversations.find(row=>row.id===cid);
      inboxFilter=['closed','resolved'].includes(conversationStatus(c))?'closed':'active';
      filterState();switchInboxPage('chats');selectThread(cid);pane('thread');refresh().catch(report);
    }
    const list=document.createElement('div');
    list.setAttribute('aria-label','Customer conversations');
    list.style.cssText='display:grid;gap:8px;max-height:250px;overflow:auto;padding:4px 2px';
    list.value='';
    list.textContent='Loading customer conversations…';
    list.addEventListener('click',e=>{const item=e.target.closest('[data-conversation-id]');if(!item||list.disabled)return;selectThread(item.dataset.conversationId,!state.cid);pane('thread');if(!staff)switchInboxPage('chats');refresh().catch(report)});
    let inboxFilter='active',inboxConversations=[],closeChatButton=null,reopenChatButton=null;
    function conversationStatus(c){const values=[c?.ticket_status,c?.status].map(v=>String(v||'').toLowerCase());if(values.includes('closed'))return 'closed';if(values.includes('resolved'))return 'resolved';if(values.includes('pending'))return 'in_progress';return values.find(Boolean)||'open'}
    function updateChatActions(){const selected=inboxConversations.find(c=>c.id===state.cid);const isClosed=['closed','resolved'].includes(conversationStatus(selected));if(closeChatButton)closeChatButton.hidden=readOnly||!selected||isClosed;if(reopenChatButton)reopenChatButton.hidden=readOnly||!selected||!isClosed}
    const filterBar=document.createElement('div');
    filterBar.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:4px 0 10px';
    function makeFilter(label,value){
      const el=document.createElement('button');el.type='button';el.textContent=label;
      el.style.cssText='border:1px solid #d8e2d7;border-radius:18px;padding:7px 14px;background:#fff;color:#17452f;font-weight:600;cursor:pointer';
      el.addEventListener('click',()=>{if(inboxFilter===value)return;inboxFilter=value;selectThread(null);state.lastThread=null;filterState();refresh().catch(report)});
      filterBar.append(el);return el;
    }
    const activeFilter=makeFilter('Active chats','active');
    const unreadFilter=makeFilter('Unread','unread');
    const closedFilter=makeFilter('Closed chats','closed');
    function filterState(){for(const [el,value] of [[activeFilter,'active'],[unreadFilter,'unread'],[closedFilter,'closed']]){el.style.background=inboxFilter===value?'#174b32':'#fff';el.style.color=inboxFilter===value?'#fff':'#17452f';el.setAttribute('aria-pressed',String(inboxFilter===value))}}
    filterState();
    note.textContent='Loading support inbox…';
    list.setAttribute('aria-label','Support conversations');
    list.style.maxWidth='100%';
    box.replaceChildren();
    let chatView=null,callView=null,chatPageButton=null,callPageButton=null,callRows=null,actionBar=null,ticketPageButton=null,ticketMode=false,queueHeading=null;
    function switchInboxPage(page){
      if(!chatView||!callView)return;
      const calls=page==='calls';
      if(!staff){
        const history=page==='history';
        panel.classList.toggle('kpm-history-mode',calls||history);
        chatView.hidden=!history;callView.hidden=!calls;
        for(const tab of panel.querySelectorAll('.kpm-personal-nav button'))tab.setAttribute('aria-pressed',String(tab.dataset.page===page));
        if(calls)loadCallInbox().catch(report);
        if(!calls&&!history)messages.scrollTop=messages.scrollHeight;
        return;
      }
      const wasTickets=ticketMode;ticketMode=desk&&page==='tickets';
      chatView.hidden=calls;callView.hidden=!calls;
      if(queueHeading)queueHeading.textContent=ticketMode?'Support tickets':'Conversations';
      chatPageButton.style.background=calls?'#fff':'#174b32';
      chatPageButton.style.color=calls?'#17452f':'#fff';
      callPageButton.style.background=calls?'#174b32':'#fff';
      callPageButton.style.color=calls?'#fff':'#17452f';
      if(desk){
        layout.dataset.mode=calls?'calls':'chats';
        pane('queue');
        chatPageButton.setAttribute('aria-pressed',String(!calls&&!ticketMode));
        callPageButton.setAttribute('aria-pressed',String(calls));
        ticketPageButton?.setAttribute('aria-pressed',String(ticketMode));
        if(!calls&&(state.cid||ticketMode||wasTickets))refresh().catch(report);
      }else if(actionBar)(calls?callView:chatView).append(actionBar);
      if(calls)loadCallInbox().catch(report);
    }
    if(staff){
      const pageTabs=document.createElement('div');
      pageTabs.style.cssText='display:flex;gap:8px;margin:4px 0 12px;flex-wrap:wrap';
      const pageButton=(label)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='border:1px solid #d8e2d7;border-radius:18px;padding:9px 16px;font-weight:700;cursor:pointer';pageTabs.append(b);return b};
      chatPageButton=pageButton('Customer Chat Inbox');
      callPageButton=pageButton('Call Inbox');
      chatView=document.createElement('section');
      callView=document.createElement('section');callView.hidden=true;
      actionBar=document.createElement('div');
      actionBar.setAttribute('aria-label','Inbox actions');
      actionBar.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:12px 0;padding:10px;border:1px solid #dfe7dc;border-radius:14px;background:#f8faf6';
      const inboxSearch=document.createElement('input');
      inboxSearch.type='search';
      inboxSearch.placeholder='Search conversations';
      inboxSearch.setAttribute('aria-label','Search conversations');
      inboxSearch.style.cssText='width:100%;box-sizing:border-box;padding:12px 15px;margin:8px 0;border:1px solid #dce6df;border-radius:12px;background:#fff;color:#173e2d;font-size:14px';

      function filterInboxSearch(){
        const query=inboxSearch.value.trim().toLowerCase();
        for(const item of list.querySelectorAll('[data-conversation-id]')){
          item.hidden=!(item.textContent+' '+(item.dataset.ticket||'')).toLowerCase().includes(query);
          if(!desk)item.style.display=item.hidden?'none':'block';
        }
      }

      inboxSearch.addEventListener('input',filterInboxSearch);

      const searchObserver=new MutationObserver(filterInboxSearch);
      state.controller.signal.addEventListener('abort',()=>searchObserver.disconnect(),{once:true});
      searchObserver.observe(list,{childList:true});
      state.controller.signal.addEventListener('abort',()=>searchObserver.disconnect(),{once:true});

      chatView.append(inboxSearch,filterBar,list,actionBar);
      callRows=document.createElement('div');callRows.style.cssText='display:grid;gap:8px;max-height:420px;overflow:auto';
      const callRefresh=document.createElement('button');callRefresh.type='button';callRefresh.textContent='Refresh calls';callRefresh.style.cssText='margin:0 0 10px;padding:8px 13px;border:1px solid #d8e2d7;border-radius:9px;background:#fff;color:#17452f;cursor:pointer';
      callRefresh.addEventListener('click',()=>loadCallInbox().catch(report));
      callView.append(callRefresh,callRows);
      chatPageButton.addEventListener('click',()=>switchInboxPage('history'));
      callPageButton.addEventListener('click',()=>switchInboxPage('calls'));
      // Staff inbox navigation and inbox content belong to the Admin workspace,
      // not inside the customer-facing KPM Care chat panel.
      if(workspace){
        const inboxHost=document.createElement('div');
        inboxHost.setAttribute('aria-label','Support inbox workspace');
        layout=node('div','kc-layout');
        box.classList.add('kc-utility');
        const bar=node('div','kc-bar'),rail=node('div','kc-rail');
        const menu=()=>layout.classList.toggle('kc-menu-open');
        const menuButton=()=>tool('Admin menu','Menu',menu);
        rail.append(menuButton());
        for(const [tab,label,id] of [['dashboard','Dashboard','LayoutDashboard'],['customers','Customers','Users'],['products','Products','Package'],['orders','Orders','ShoppingBag'],['support','Support inbox','Headset'],['settings','Settings','Settings']]){
          const dest=document.querySelector('.nav [data-tab="'+tab+'"]');
          if(!dest)continue;
          const go=tool(label,id,()=>dest.click());
          if(tab==='support')go.classList.add('kc-current');
          rail.append(go);
        }
        const nav=document.querySelector('.shell>.nav,.shell>aside .nav');
        nav?.addEventListener('click',()=>layout.classList.remove('kc-menu-open'),{signal:state.controller.signal});
        document.addEventListener('keydown',e=>{if(e.key==='Escape')layout.classList.remove('kc-menu-open')},{signal:state.controller.signal});
        const account=node('div','kc-agent');
        const agentName=user.display_name||user.name||user.username||'Admin';
        account.append(avatar(agentName),node('strong','',agentName));
        account.append(tool('Sign out','LogOut',()=>document.querySelector('.top .kpm-header-logout')?.click()));
        chatPageButton.replaceChildren(icon('MessageCircle'),'Chats');
        callPageButton.replaceChildren(icon('Phone'),'Calls');
        pageTabs.className='kc-tabs';pageTabs.removeAttribute('style');
        ticketPageButton=pageButton('Tickets');ticketPageButton.replaceChildren(icon('MessageCircle'),'Tickets');ticketPageButton.addEventListener('click',()=>switchInboxPage('tickets'));pageTabs.append(ticketPageButton);
        const expand=tool('Expand inbox','Menu',()=>{const open=layout.classList.toggle('kc-expanded');expand.setAttribute('aria-pressed',String(open));expand.setAttribute('aria-label',open?'Return to portal layout':'Expand inbox');expand.title=open?'Return to portal layout':'Expand inbox';expand.replaceChildren(icon('Menu'),open?'Return to portal':'Expand inbox')},true);expand.classList.add('kc-expand');expand.setAttribute('aria-pressed','false');
        bar.append(menuButton(),node('strong','kc-wordmark','KPM Care'),node('span','kc-caption','Support inbox'),pageTabs,expand,account);
        inboxHost.className='kc-queue';
        list.className='kc-items';list.removeAttribute('style');
        filterBar.className='kc-filters';filterBar.removeAttribute('style');
        activeFilter.textContent='Active';closedFilter.textContent='Closed';
        inboxSearch.placeholder='Search name or ticket';
        queueHeading=node('h2','','Conversations');chatView.prepend(queueHeading);
        const callSearch=node('input');callSearch.type='search';callSearch.placeholder='Search calls';callSearch.setAttribute('aria-label','Search calls');
        const filters=node('div','kc-filters');
        callSearch.oninput=()=>filterCalls();
        function filterCalls(){
          const q=callSearch.value.trim().toLowerCase();
          for(const row of callRows.querySelectorAll('[data-kind]')){
            row.hidden=!(row.textContent.toLowerCase().includes(q)&&(callFilter==='all'||row.dataset.kind===callFilter||callFilter==='recorded'&&row.dataset.saved==='true'));
          }
          for(const b of filters.children)b.setAttribute('aria-pressed',String(callFilter===b.dataset.type));
        }
        for(const [key,label] of [['all','All calls'],['missed','Missed'],['recorded','Recorded']]){
          const b=node('button','',label);b.type='button';b.dataset.type=key;b.onclick=()=>{callFilter=key;filterCalls()};filters.append(b);
        }
        state.filterCalls=filterCalls;
        callRows.className='kc-items';callRows.removeAttribute('style');
        const callTitle=node('div','kc-row');callTitle.append(node('h2','','Call history'),callRefresh);
        callRefresh.removeAttribute('style');callRefresh.setAttribute('aria-label','Refresh calls');callRefresh.title='Refresh calls';callRefresh.replaceChildren(icon('RefreshCw'));
        callView.replaceChildren(callTitle,callSearch,filters,callRows);
        inboxHost.append(chatView,callView);
        const back=tool('Back to inbox','ChevronLeft',()=>pane('queue'));
        const details=tool('Customer details','PanelRightOpen',()=>pane('details'));
        back.classList.add('kc-back');details.classList.add('kc-details-key');
        panel.querySelector('.kpm-topline').prepend(back);
        panel.querySelector('.kpm-topline').append(details);
        callButton.replaceChildren(icon('Phone'),'Call');
        callDetail=node('div','kc-log');
        detailPane=node('div','kc-details');
        const detailHead=node('div','kc-row');
        detailHead.append(detailTitle,tool('Back to conversation','X',()=>pane(layout.dataset.mode==='calls'?'log':'thread')));
        identity=node('div','kc-identity');subject=node('div','kc-subject');
        profileTicket=node('strong','kc-ticket');
        assignWrap=node('label','kc-assign','Assigned to');
        activity=node('div','kc-activity');
        const extra=node('details','kc-extra');
        extra.append(node('summary','','Conversation details'),detailGrid);
        customerDetails.removeAttribute('style');detailTitle.removeAttribute('style');detailStatusWrap.removeAttribute('style');
        detailStatus.removeAttribute('style');viewCustomerButton.removeAttribute('style');
        viewCustomerButton.textContent='View full profile';viewCustomerButton.prepend(icon('ArrowUpRight'));
        customerDetails.replaceChildren(identity,viewCustomerButton,profileTicket,subject,detailStatusWrap,assignWrap,extra);
        actionBar.className='kc-actions';actionBar.removeAttribute('style');
        detailPane.append(detailHead,customerDetails,actionBar,activity);
        workspace.prepend(layout);
        layout.append(rail,bar,inboxHost,panel,callDetail,detailPane);
        state.controller.signal.addEventListener('abort',()=>{
          back.remove();details.remove();workspace.append(panel);layout.remove();
        },{once:true});
      }else{
        panel.insertBefore(pageTabs,box);
        box.append(chatView,callView);
      }
      switchInboxPage('chats');
    }else{
      const personalTabs=document.createElement('div');
      personalTabs.style.cssText='display:flex;gap:8px;padding:8px;flex-wrap:wrap';

      chatPageButton=document.createElement('button');
      chatPageButton.type='button';
      chatPageButton.textContent='My Chats';

      callPageButton=document.createElement('button');
      callPageButton.type='button';
      callPageButton.textContent='My Calls';

      for(const tab of [chatPageButton,callPageButton]){
        tab.style.cssText='flex:1;padding:9px;border:1px solid #d8e2d7;border-radius:12px;background:#fff;color:#17452f;cursor:pointer';
      }

      chatView=document.createElement('section');
      callView=document.createElement('section');
      callView.hidden=true;

      callRows=document.createElement('div');
      callRows.style.cssText='display:grid;gap:8px;max-height:260px;overflow:auto';

      const reloadCalls=document.createElement('button');
      reloadCalls.type='button';
      reloadCalls.textContent='Refresh calls';
      reloadCalls.addEventListener('click',()=>loadCallInbox().catch(report));

      chatView.append(list);
      callView.append(reloadCalls,callRows);
      const activeTab=document.createElement('button');activeTab.type='button';activeTab.textContent='Chat';activeTab.dataset.page='chats';
      chatPageButton.textContent='History';chatPageButton.dataset.page='history';
      callPageButton.textContent='Calls';callPageButton.dataset.page='calls';
      personalTabs.className='kpm-personal-nav';
      personalTabs.append(activeTab,chatPageButton,callPageButton);
      panel.insertBefore(personalTabs,messages);
      box.classList.add('kpm-personal-box');
      box.append(chatView,callView);
      activeTab.addEventListener('click',()=>switchInboxPage('chats'));

      chatPageButton.addEventListener('click',()=>switchInboxPage('history'));
      callPageButton.addEventListener('click',()=>switchInboxPage('calls'));

      box.style.maxHeight='340px';
      switchInboxPage('chats');
    }
    box.hidden=false;
    if(!staff)customerDetails.style.display='none';
    messages.replaceChildren();
    input.disabled=false;
    input.placeholder=staff?'Draft a reply…':'Write your message…';
    const drafts=new Map();
    let callLoadPromise=null;
    async function loadCallInbox(){
      if(!callRows)return;
      if(callLoadPromise)return callLoadPromise;
      callRows.textContent='Loading recent call records…';
      if(desk)callDetail.replaceChildren();
      callLoadPromise=(async()=>{
        const conversations=inboxConversations.length?inboxConversations:(await api('conversations')).conversations;
        // Keep the call inbox responsive: inspect only the 20 most recent conversations
        // and limit concurrent history requests instead of flooding the support API.
        const recent=conversations.slice(0,20),calls=[],failures=[];
        let cursor=0;
        const workers=Array.from({length:Math.min(5,recent.length)},async()=>{
          while(cursor<recent.length){
            const conversation=recent[cursor++];
            try{
              const data=await api('conversations/'+conversation.id+'/history');
              for(const call of data.calls||[])calls.push({...call,conversation_id:conversation.id,customer_name:conversation.customer_name,subject:conversation.subject});
            }catch(error){failures.push(error)}
          }
        });
        await Promise.all(workers);
        calls.sort((a,b)=>String(b.started_at||'').localeCompare(String(a.started_at||'')));
        callRows.replaceChildren();
        if(!calls.length){
          callRows.textContent=failures.length
            ?'Call history could not be loaded. Check your connection and tap Refresh calls.'
            :'No call records found in the 20 most recent conversations.';
          return;
        }
        if(failures.length){
          const warning=document.createElement('p');
          warning.textContent='Some call histories could not be loaded. Tap Refresh calls to retry.';
          warning.style.cssText='margin:0;color:#8a5b16;font-size:13px';
          callRows.append(warning);
        }
        if(desk){
          historyCalls=calls;
          for(const c of calls){
            const row=node('button','kc-entry');row.type='button';
            const kind=c.status==='missed'?'missed':c.outgoing?'outgoing':'incoming';
            row.dataset.kind=kind;row.dataset.saved=String(!!c.recording_id);
            row.dataset.call=c.id;
            const caption=node('span','kc-label');
            const desc=node('small','',kind==='missed'?'Missed call':c.outgoing?'Outgoing':'Incoming');
            desc.prepend(icon(kind==='missed'?'PhoneMissed':c.outgoing?'PhoneOutgoing':'PhoneIncoming'));
            caption.append(node('strong','',c.customer_name||'Customer'),desc);
            const when=node('span','kc-when',stamp(c.started_at));
            if(c.recording_id)when.append(icon('AudioLines'));
            row.append(avatar(c.customer_name),caption,when);
            row.onclick=()=>showCall(c,true);
            callRows.append(row);
          }
          state.filterCalls();
          if(layout.dataset.mode==='calls')showCall(calls.find(c=>c.id===activeCallId)||calls[0],false);
          return;
        }
        for(const c of calls){
        const row=document.createElement('article');row.style.cssText='padding:12px;border:1px solid #e2e9df;border-radius:12px;background:#fff;color:#173e2d';
        const title=document.createElement('strong');title.textContent=(c.customer_name||'Customer')+' · '+(c.subject||'Support conversation');
        const detail=document.createElement('small');detail.style.cssText='display:block;margin:5px 0 9px;color:#718075';
        const date=c.started_at?new Date(String(c.started_at).replace(' ','T')+'Z').toLocaleString():'Time unavailable';
        detail.textContent=(c.outgoing?'Outgoing':'Incoming')+' · '+String(c.status||'unknown').toUpperCase()+' · '+date;
        const openChat=document.createElement('button');openChat.type='button';openChat.textContent='View conversation';openChat.style.cssText='padding:7px 11px;border:0;border-radius:8px;background:#174b32;color:white;cursor:pointer';
        openChat.addEventListener('click',()=>{revealChat(c.conversation_id)});
        row.append(title,detail,openChat);
        recordingControls(row,c.conversation_id,c.recording_id);
        callRows.append(row);
      }
      })();
      try{await callLoadPromise}finally{callLoadPromise=null}
    }
    function showCall(c,open){
      if(!current()||!c||list.disabled)return;
      activeCallId=c.id;
      const cid=c.conversation_id;
      for(const row of callRows.querySelectorAll('[data-call]'))row.setAttribute('aria-current',String(row.dataset.call===c.id));
      if(state.cid!==cid){
        selectThread(cid);
        const item=inboxConversations.find(v=>v.id===cid);
        state.assigned=item?.assigned_to===user.id;
        refresh().catch(report);
      }
      if(open)pane('log');
      const head=node('div','kc-row kc-log-head');
      const profile=node('strong','',c.customer_name||'Customer');
      const back=tool('Back to calls','ChevronLeft',()=>pane('queue'));back.classList.add('kc-back');
      const more=tool('Customer details','PanelRightOpen',()=>pane('details'));more.classList.add('kc-details-key');
      head.append(back,avatar(c.customer_name),profile,tool('Chat','MessageCircle',()=>revealChat(cid),true),more);
      const caption=node('div','kc-row');
      const callback=tool('Call back','Phone',()=>{
        if(state.cid!==cid||state.dialing)return;
        if(!state.assigned){pane('details');assignmentSelect.focus();return}
        dial().catch(report);
      },true);
      callback.classList.add('kc-callback');
      if(!state.assigned)callback.replaceChildren(icon('UserRoundCheck'),'Assign agent');
      callback.setAttribute('aria-label',state.assigned?'Call back':'Assign agent');
      caption.append(node('h2','','Call history'),callback);
      const body=node('div','kc-log-body');
      body.append(caption);
      for(const item of [c,...historyCalls.filter(other=>other.conversation_id===cid&&other.id!==c.id)]){
        const row=node('article','kc-record');
        const missed=item.status==='missed';
        const title=node('strong','',missed?'Missed call':item.outgoing?'Outgoing call':'Incoming call');
        title.prepend(icon(missed?'PhoneMissed':item.outgoing?'PhoneOutgoing':'PhoneIncoming'));
        const date=node('small','',stamp(item.started_at,true)+' · '+(item.status||''));
        row.append(title,date);
        if(item.ended_at){
          const elapsed=Math.floor((Date.parse(item.ended_at)-Date.parse(item.started_at))/1000);
          if(elapsed>=0)row.append(node('small','','Elapsed incl. ringing · '+Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0')));
        }
        recordingControls(row,cid,item.recording_id);
        body.append(row);
      }
      callDetail.replaceChildren(head,body);
    }
    function showDetails(selected){
      const name=selected?.customer_name||'KPM Care';
      brand.textContent=name;mark.textContent=initials(name);
      panel.querySelector('.kpm-brandline small').textContent=selected?.subject||'Support inbox';
      identity.replaceChildren(avatar(name),node('strong','',name));
      profileTicket.textContent=selected?.ticket_id?'Ticket #'+selected.ticket_id.slice(0,12):'No ticket yet';
      subject.textContent=selected?.subject||'';
      if(state.createTicket)state.createTicket.hidden=readOnly||!selected||!!selected.ticket_id;
      if(state.claim)state.claim.hidden=readOnly||!selected||selected.assigned_to===user.id;
      const key=selected?[selected.id,selected.last_message_at,selected.updated_at,selected.assigned_to,selected.ticket_status].join('|'):'';
      if(key===activityKey)return;
      activityKey=key;
      const run=++runActivity;
      activity.replaceChildren();
      if(!selected)return;
      const title=node('h3','','Recent activity');activity.append(title);
      api(thread()+'activity').then(({rows=[]})=>{
        if(!current()||run!==runActivity)return;
        for(const a of rows.slice(0,4)){
          const line=node('div','kc-event');
          line.append(icon(a.kind?.startsWith('call')?'Phone':a.attachment?'FileText':'History'),
            node('strong','',a.attachment||String(a.kind||'Update').replace(/[._]/g,' ')),
            node('small','',[a.actor,stamp(a.time,true)].filter(Boolean).join(' · ')));
          activity.append(line);
        }
        if(!rows.length)activity.append('No activity yet.');
      }).catch(()=>{if(current()&&run===runActivity)activity.append('Activity unavailable.')});
    }
    function selectThread(next,carry=false){
      if(next===state.cid)return;
      if(!preview?.historyRow)closePreview();
      drafts.set(state.cid,input.value);
      state.cid=next;
      state.assigned=false;
      state.read=null;
      messages.replaceChildren();
      if(!carry)input.value=drafts.get(next)||'';
    }
    const thread=()=> 'conversations/'+state.cid+'/';
    detailStatus.addEventListener('change',async()=>{
      if(!staff||!state.cid)return;
      detailStatus.disabled=true;
      try{await api(thread()+'status','PATCH',{status:detailStatus.value});await refresh()}
      catch(e){report(e);detailStatus.value=conversationStatus(inboxConversations.find(c=>c.id===state.cid))}
      finally{detailStatus.disabled=false}
    });
    function button(label,fn){
      const el=document.createElement('button');
      el.type='button';
      el.style.cssText='margin:4px;padding:7px 10px;border:0;border-radius:7px;background:#123f2b;color:white;cursor:pointer';
      el.textContent=label;
      el.onclick=async()=>{
        el.disabled=true;
        try{await fn()}catch(e){report(e)}finally{el.disabled=false}
      };
      (actionBar||box).append(el);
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
    const ticket=node('div','kc-ticket-line');
    ticket.style.cssText='font-size:12px;color:#23543c;padding:4px';
    box.prepend(ticket);
    async function loadSavedRecording(cid,id){
      if(!staff)throw Error('Access denied');

      const path='conversations/'+encodeURIComponent(cid)+
        '/files?id='+encodeURIComponent(id)+'&part=';

      const first=await api(path+'0');
      const chunks=[];

      for(let i=0;i<first.parts;i++){
        const part=i===0?first:await api(path+i);
        chunks.push(Uint8Array.from(
          atob(part.data),c=>c.charCodeAt(0)
        ));
      }

      const blob=new Blob(chunks,{type:first.mime});

      if(blob.size!==first.bytes)
        throw Error('Recording incomplete');

      return {blob,name:first.name};
    }

    // Always retrieve content through the authenticated conversation route.
    // The message list is rebuilt on each poll, so the dialog lives outside it.
    let preview=null;
    function closePreview(){
      if(!preview)return;
      const {dialog,controller}=preview;
      preview=null;
      controller.abort();
      dialog.close();
      dialog.remove();
    }
    state.controller.signal.addEventListener('abort',closePreview,{once:true});
    window.addEventListener('pagehide',closePreview,{signal:state.controller.signal});
    function attachmentActions(host,path,id,name,historyRow=false){
      const actions=document.createElement('div');
      actions.className='kpm-file-actions';
      const valid=()=>current()&&(historyRow?host.isConnected:path===thread());
      const makeButton=(label,fn)=>{
        const button=document.createElement('button');
        button.type='button';button.textContent=label;button.onclick=fn;
        return button;
      };
      async function receive(signal){
        const response=await fetch(supportOrigin+'/api/support/'+path+'attachments?messageId='+encodeURIComponent(id),{
          headers:{Authorization:'Bearer '+session.token},cache:'no-store',redirect:'error',
          signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])
        });
        if(!response.ok)throw Error([401,403,404].includes(response.status)?'This attachment is unavailable or you no longer have access.':'Could not retrieve this attachment. Try again.');
        const blob=await response.blob();
        if(!blob.size||blob.size>10*1024*1024)throw Error('Attachment is empty or exceeds 10 MB.');
        return blob;
      }
      function save(blob){
        if(!valid())return;
        const link=document.createElement('a');
        link.download=name;link.href=URL.createObjectURL(blob);
        document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }
      const download=makeButton('Download',async()=>{
        if(!valid())return;
        download.disabled=true;download.textContent='Downloading…';
        try{save(await receive(state.controller.signal));download.textContent='Download'}
        catch{download.textContent='Retry download'}
        finally{download.disabled=false}
      });
      const view=makeButton('View',async()=>{
        if(!valid())return;
        closePreview();
        const dialog=document.createElement('dialog'),controller=new AbortController();
        preview={dialog,controller,historyRow};
        const {signal}=controller;
        const header=document.createElement('header'),title=document.createElement('strong');
        const content=document.createElement('div'),tools=document.createElement('nav'),footer=document.createElement('footer');
        const hint=document.createElement('span'),copy=makeButton('Download',()=>{});
        const message=text=>{const p=document.createElement('p');p.textContent=text;p.setAttribute('role','status');content.replaceChildren(p)};
        dialog.className='kpm-file-preview';dialog.dataset.care=panel.dataset.care;dialog.setAttribute('aria-label','Attachment preview');
        title.textContent=name;
        header.append(title,makeButton('Close',closePreview));
        content.className='kpm-file-body';content.tabIndex=0;
        tools.setAttribute('aria-label','Preview controls');
        copy.disabled=true;copy.className='kpm-file-save';
        hint.textContent='KPM Care';footer.append(hint,copy);
        dialog.append(header,tools,content,footer);
        dialog.onclose=()=>{if(preview?.dialog===dialog)closePreview()};
        dialog.oncancel=e=>{e.preventDefault();closePreview()};
        document.body.append(dialog);dialog.showModal();message('Opening attachment…');
        let blob;
        try{
          blob=await receive(signal);
          if(signal.aborted)return;
          if(!valid()){closePreview();return}
          copy.disabled=false;copy.onclick=()=>save(blob);
          hint.textContent=Math.ceil(blob.size/1024)+' KB';
          const viewer=await import(new URL('kpm-attachment-viewer.mjs?v=1',assetRoot).href);
          if(!signal.aborted)await viewer.show({blob,name,content,tools,hint,signal});
        }catch(error){
          if(signal.aborted)return;
          tools.replaceChildren();
          message(blob?'Preview unavailable for this file. You can still download it.':
            error.message?.startsWith('This attachment')?error.message:'Could not open the attachment. Close and try again.');
        }
      });
      actions.append(view,download);host.append(actions);
    }

    // Load only the selected customer's records. Opening history never marks messages read.
    if(staff)window.addEventListener('kpm-customer',async event=>{
      if(preview?.historyRow)closePreview();
      const host=document.getElementById('customer-care-history');
      if(!host)return;
      host.querySelectorAll('audio').forEach(player=>player.pause());
      host.replaceChildren();
      if(!event.detail||!current())return;
      const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
      const box=node('div','Loading support history…');host.append(box);
      const stamp=s=>s?new Date(s.replace(' ','T')+'Z').toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'';
      async function pages(path,field='rows'){
        const rows=[];
        while(box.isConnected&&current()){
          const batch=(await api(path+(path.includes('?')?'&':'?')+'offset='+rows.length))[field];
          rows.push(...batch);
          if(batch.length<100)break;
        }
        return rows;
      }
      async function details(thread,slot){
        const base='conversations/'+encodeURIComponent(thread.id)+'/';
        slot.textContent='Loading activity…';
        try{
          const [activity,calls]=await Promise.all([pages(base+'activity'),pages(base+'history','calls')]);
          if(!slot.isConnected||!current())return;
          slot.replaceChildren(node('p','Conversation created · '+stamp(thread.created_at)));
          if(thread.ticket)slot.append(node('p','Ticket opened · '+stamp(thread.opened)+' · Last updated '+stamp(thread.updated)));
          const search=node('input','');search.type='search';search.placeholder='Search messages or agents';slot.append(search);
          for(const x of activity){
            const row=node('div','');row.className='record';
            row.append(node('strong',[stamp(x.time),x.actor,x.kind.replaceAll('_',' ')].filter(Boolean).join(' · ')),node('p',x.detail||''));
            if(x.attachment){
              if(x.detail!==x.attachment)row.append(node('p',x.attachment));
              attachmentActions(row,base,x.id,x.attachment,true);
            }
            const call=calls.find(c=>c.id===x.id);
            if(call?.ended_at)row.append(node('p','Elapsed time including ringing · '+Math.max(0,(Date.parse(call.ended_at+'Z')-Date.parse(call.started_at+'Z'))/1000)+' seconds'));
            if(call?.recording_id)recordingControls(row,thread.id,call.recording_id);
            slot.append(row);
          }
          search.oninput=()=>{for(const n of slot.querySelectorAll('.record'))n.hidden=!n.textContent.toLowerCase().includes(search.value.trim().toLowerCase())};
        }catch(e){slot.textContent='Unable to load activity. Close and reopen to retry. '+e.message;slot.dataset.loaded=''}
      }
      try{
        const rows=await pages('customer-history?customer='+encodeURIComponent(event.detail));
        if(!current()||!box.isConnected)return;
        const tickets=rows.filter(t=>t.ticket);
        box.replaceChildren(node('h3','Support history · '+tickets.length+(tickets.length===1?' ticket':' tickets')));
        const summary=node('div','');summary.className='metrics';
        const filter=node('select','');filter.add(new Option('All statuses',''));filter.setAttribute('aria-label','Ticket status');
        for(const key of ['open','in_progress','waiting','resolved','closed']){
          const label=key[0].toUpperCase()+key.slice(1).replace('_',' ');
          filter.add(new Option(label,key));
          const count=node('div',label);count.append(node('strong',tickets.filter(x=>x.ticketStatus===key).length));summary.append(count);
        }
        const q=node('input','');q.type='search';q.placeholder='Ticket, subject or handler';
        const controls=node('div','');controls.className='filters';
        const from=node('input',''),to=node('input','');from.type=to.type='date';
        from.setAttribute('aria-label','Created from');to.setAttribute('aria-label','Created through');
        controls.append(q,filter,from,to);box.append(summary,controls);
        const list=node('div','');box.append(list);
        function render(){
          list.querySelectorAll('audio').forEach(player=>player.pause());
          list.replaceChildren();
          for(const t of rows){
            const day=new Date(Date.parse((t.opened||t.created_at).replace(' ','T')+'Z')+19800000).toISOString().slice(0,10);
            if((filter.value&&t.ticketStatus!==filter.value)||(from.value&&day<from.value)||(to.value&&day>to.value)||!JSON.stringify(t).toLowerCase().includes(q.value.trim().toLowerCase()))continue;
            const fold=node('details',''),slot=node('div','');
            fold.append(node('summary',[t.subject,t.ticket||'No ticket',t.ticketStatus||t.status,t.assigned||t.assigned_to||'Unassigned',stamp(t.created_at)].join(' · ')),slot);
            fold.ontoggle=()=>{
              if(fold.open&&!slot.dataset.loaded){slot.dataset.loaded='yes';details(t,slot)}
              if(!fold.open)slot.querySelectorAll('audio').forEach(player=>player.pause());
            };
            list.append(fold);
          }
          if(!list.children.length)list.append(node('p','No matching support records in your inbox.'));
        }
        controls.oninput=render;render();
      }catch(e){box.textContent='Support history unavailable. '+e.message}
    },{signal:state.controller.signal});
    function recordingControls(container,cid,id){
      if(!id || (!staff && user.role!=='partner'))return;

      const play=document.createElement('button');
      play.type='button';
      play.textContent='Play recording';
      container.append(play);

      play.onclick=async()=>{
        play.disabled=true;
        play.textContent='Loading recording...';

        try{
          const {blob,name}=await loadSavedRecording(cid,id);
          if(!current()||!container.isConnected)return;
          const url=URL.createObjectURL(blob);

          const player=document.createElement('audio');
          player.controls=true;
          player.src=url;
          player.style.width='100%';

          player.setAttribute('controlsList','nodownload');
          player.setAttribute('aria-label','Call recording playback');
          const speed=document.createElement('select');
          speed.setAttribute('aria-label','Playback speed');
          for(const rate of [0.75,1,1.25,1.5,2])speed.append(new Option(rate+'×',String(rate),false,rate===1));
          speed.onchange=()=>{player.playbackRate=Number(speed.value)};
          const download=document.createElement('a');
          download.href=url;
          download.download=name;
          download.textContent='Download recording';
          download.style.cssText='display:block;margin:8px 0;color:#174b32;font-weight:600';
          container.append(player,speed,download);
          player.play().catch(()=>{});
          play.remove();

          state.controller.signal.addEventListener(
            'abort',()=>URL.revokeObjectURL(url),{once:true}
          );
        }catch(e){
          play.disabled=false;
          play.textContent='Retry recording';
          report(e);
        }
      };
    }

    const history=document.createElement('dialog');
    history.className='care-history';history.dataset.care=panel.dataset.care;
    document.body.append(history);
    const rows=document.createElement('div');
    const closeHistory=button('Close',()=>history.close());
    history.append(closeHistory,rows);
    const historyButton=button('Call history',async()=>{
      rows.textContent='Select a conversation to view its calls.';
      history.showModal();
      if(!state.cid)return;
      const cid=state.cid;
      rows.textContent='Loading calls…';
      try{
        const {calls}=await api(thread()+'history');
        if(cid!==state.cid){history.close();return}
        rows.textContent=calls.length?'':'No calls yet.';
        for(const row of calls){
          const item=document.createElement('p');
          item.textContent=(row.outgoing?'Outgoing':'Incoming')+' · '+row.status+' · '+new Date(row.started_at.replace(' ','T')+'Z').toLocaleString();
          rows.append(item);
          recordingControls(item,cid,row.recording_id);
        }
      }catch(e){rows.textContent='Could not load calls. Please retry.'}
    });
    if(!staff)callView.prepend(historyButton);
    const card=document.createElement('section');
    card.className='care-call';card.dataset.care=panel.dataset.care;
    card.hidden=true;
    card.setAttribute('aria-label','KPM voice call');
    card.innerHTML='<small>KPM CARE</small><div class="care-avatar">KPM</div><h2 aria-live="polite"></h2><div class="care-clock"></div><p role="status"></p><div class="care-output" role="status"></div><div class="care-notice" role="status" aria-live="polite"></div><div class="care-actions"></div>';
    document.body.append(card);
    const actions=card.lastChild,info=card.querySelector('p'),heading=card.querySelector('h2');
    const visual=node('div','kc-signal');
    visual.setAttribute('aria-hidden','true');
    for(let j=0;j<31;j++){
      const bar=node('i');bar.style.setProperty('--bar',String(5+Math.round(36*Math.abs(Math.sin(j*.58)*Math.sin(j*.11)))));
      bar.style.animationDelay=(-j*.13)+'s';visual.append(bar);
    }
    card.querySelector('.care-clock').after(visual);
    const mute=button('Mute',()=>{
      const track=call?.stream?.getAudioTracks()[0];
      if(track&&!call.onHold){call.muted=!call.muted;track.enabled=!call.muted;mute.textContent=track.enabled?'Mute':'Unmute'}
    });
    const output=card.querySelector('.care-output');
    const speaker=button('Speaker',async()=>{
      const c=call;
      if(!c)return;
      try{
        const devices=navigator.mediaDevices;
        if(!audio.setSinkId)throw Error();
        if(audio.sinkId){
          await audio.setSinkId('');
          output.textContent='Default audio output';
        }else{
          let device;
          if(devices.selectAudioOutput)device=await devices.selectAudioOutput();
          else device=(await devices.enumerateDevices()).find(x=>x.kind==='audiooutput'&&/speaker|loudspeaker/i.test(x.label)&&x.deviceId!=='default');
          if(!device||!device.deviceId)throw Error();
          if(call!==c)return;
          await audio.setSinkId(device.deviceId);
          output.textContent=device.label||'Selected audio output';
        }
        speaker.setAttribute('aria-pressed',String(!!audio.sinkId));
      }catch(e){output.textContent=e.name==='AbortError'?'Output unchanged':'Use your device’s audio output menu to select the speaker.'}
    });
    const record=button('Start Recording',()=>recording('start'));
    const stop=button('Stop Recording',()=>recording('stop'));
    const hold=button('Hold',async()=>{
      const c=call;
      if(!c||!staff||!c.pc||c.pc.connectionState!=='connected'||c.holdPending)return;
      c.holdPending=true;renderCall();
      try{
        const next=!c.onHold;
        await api(endpoint()+'signal','POST',{type:next?'hold':'resume',data:{}});
        if(call===c){c.onHold=next;applyHold(c,next)}
      }catch(e){report(e)}
      finally{if(call===c){c.holdPending=false;renderCall()}}
    });
    function applyHold(c,held){
      if(!c)return;
      for(const track of c.stream?.getAudioTracks()||[])track.enabled=!held&&!c.muted;
      for(const track of audio.srcObject?.getAudioTracks()||[])track.enabled=!held;
      if(!staff){
        if(held){
          const announce=()=>{
            if(call!==c||!c.onHold||!('speechSynthesis' in window))return;
            window.speechSynthesis.cancel();
            const utterance=new SpeechSynthesisUtterance('Please be on hold. Our support agent will connect you shortly.');
            utterance.rate=0.92;utterance.pitch=1;utterance.volume=1;
            const started=Date.now();
            utterance.onend=()=>{if(call===c&&c.onHold)c.holdTimer=setTimeout(announce,Math.max(300,10000-(Date.now()-started)))};
            utterance.onerror=()=>{if(call===c&&c.onHold)c.holdTimer=setTimeout(announce,1800)};
            window.speechSynthesis.speak(utterance);
          };
          clearTimeout(c.holdTimer);announce();
        }else{
          clearTimeout(c.holdTimer);c.holdTimer=null;
          if('speechSynthesis' in window)window.speechSynthesis.cancel();
        }
      }
    }
    // Meter only the remote WebRTC stream. No additional capture or playback.
    function meter(c,stream){
      if(!ctx||!stream||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      try{
        c.stopMeter?.();
        const source=ctx.createMediaStreamSource(stream),analyser=ctx.createAnalyser();
        analyser.fftSize=512;
        const bins=new Uint8Array(analyser.frequencyBinCount);
        source.connect(analyser);
        visual.classList.add('kc-meter');
        const timer=setInterval(()=>{
          if(c!==call||document.hidden||c.onHold)return;
          analyser.getByteFrequencyData(bins);
          for(let j=0;j<visual.children.length;j++){
            const level=bins[1+Math.abs(15-j)*2];
            visual.children[j].style.height=(4+level/6)+'px';
          }
        },90);
        c.stopMeter=()=>{
          clearInterval(timer);source.disconnect();analyser.disconnect();
          visual.classList.remove('kc-meter');
          for(const bar of visual.children)bar.style.removeProperty('height');
        };
      }catch{/* Calls can still connect without Web Audio visualisation. */}
    }
    function notifyTone(c){
      if(c.notifiedTone||ctx?.state!=='running')return;
      c.notifiedTone=true;
      const tone=ctx.createOscillator(),volume=ctx.createGain();
      tone.frequency.value=880;volume.gain.value=.18;
      volume.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.45);
      tone.connect(volume).connect(ctx.destination);tone.start();tone.stop(ctx.currentTime+.5);
    }
    let ctx=primedAudio;primedAudio=null;
    const tracks=new Map();
    const soundURL=name=>new URL('kpm-'+(name==='waiting'?'waiting17':name)+'.mp3',assetRoot).href;
    function preload(name){
      if(!tracks.has(name))tracks.set(name,fetch(soundURL(name)).then(r=>{
        if(!r.ok)throw Error('Audio unavailable');
        return r.arrayBuffer();
      }).then(buf=>ctx.decodeAudioData(buf)).catch(()=>{tracks.delete(name);return null}));
      return tracks.get(name);
    }
    function sound(){
      if(!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)();
      const ready=ctx.state==='running'?Promise.resolve():ctx.resume();
      preload('incoming');preload('outgoing');
      if(!staff)preload('waiting');
      return ready;
    }
    function prime(){
      if(ctx?.state!=='running')sound().catch(()=>{});
    }
    for(const event of ['pointerdown','keydown','click'])
      document.addEventListener(event,prime,{capture:true,signal:state.controller.signal});
    function silence(c){
      if(!c)return;
      c.ringing=false;
      clearTimeout(c.voiceTimer);
      for(const source of c.ringers||[]){try{source.stop()}catch{}source.disconnect()}
      c.ringers=null;
      if(c.player){c.player.pause();c.player=null}
    }
    async function ring(c,incoming){
      if(c.ringers||c.loading||c.player||ctx?.state!=='running')return;
      c.loading=true;
      const name=incoming?'incoming':'outgoing';
      const announce=!staff&&!incoming;
      const [tone,voice]=await Promise.all([preload(name),announce?preload('waiting'):null]);
      c.loading=false;
      if(call!==c||!c.ringing||ctx.state!=='running')return;
      if(!tone||announce&&!voice){
        c.soundFailed=true;
        fallback(c,name,announce);
        return;
      }
      c.ringers=[];
      const start=ctx.currentTime+.03;
      function loop(buffer,when){
        const source=ctx.createBufferSource();
        source.buffer=buffer;source.loop=true;
        source.connect(ctx.destination);source.start(when);c.ringers.push(source);
        return source;
      }
      const first=loop(tone,start);
      if(announce){first.stop(start+10);loop(voice,start+10)}
    }
    function fallback(c,name,announce){
      if(c.player)return;
      const player=c.player=new Audio(soundURL(name));
      player.loop=true;
      player.onplaying=()=>{c.soundFailed=false};
      const failed=()=>{if(c.player===player){player.pause();c.soundFailed=true}};
      player.onerror=failed;
      player.play().catch(failed);
      if(announce)c.voiceTimer=setTimeout(()=>{
        if(c===call&&c.ringing&&player===c.player){
          player.src=soundURL('waiting');player.play().catch(failed);
        }
      },10000);
    }
    const unlock=button('Tap for sound',async()=>{
      const c=call;
      if(!c)return;
      if(audio.srcObject)audio.play().then(()=>{c.blocked=false}).catch(()=>{c.blocked=true});
      if(c.player){c.player.play().catch(()=>{c.soundFailed=true});return}
      try{await sound()}catch{if(call===c&&c.ringing)fallback(c,c.caller_id===user.id?'outgoing':'incoming',!staff&&c.caller_id===user.id)}
    });
    unlock.className='sound-key';
    card.insertBefore(unlock,actions);
    const downloads=document.createElement('div');
    box.append(downloads);
    function endRecording(c){
      if(c?.recorder?.state==='recording')c.recorder.stop();
      c?.sources?.forEach(x=>x.disconnect());
      c?.mix?.stream.getTracks().forEach(t=>t.stop());
    }
    function capture(c){
      if(c.recorder||!audio.srcObject||ctx?.state!=='running'||!c.stream)return;
      const mix=c.mix=ctx.createMediaStreamDestination();
      c.sources=[c.stream,audio.srcObject].map(stream=>ctx.createMediaStreamSource(stream));
      c.sources.forEach(x=>x.connect(mix));
      const recordingCid=c.conversation_id;
      const rec=c.recorder=new MediaRecorder(mix.stream),parts=[];
      rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      rec.onstop=async()=>{
        if(!current()||!parts.length||c.revoked)return;
        if(user.role==='partner'){
          try{
            const permission=await api('recording-permission');
            if(!permission.enabled||c.revoked)return;
          }catch(e){
            console.error('Recording permission verification failed',e);
            return;
          }
        }
        if(!current()||c.revoked)return;
        const link=document.createElement('a');
        const blob=new Blob(parts,{type:rec.mimeType});
        link.href=URL.createObjectURL(blob);
        link.download='KPM-'+c.id+(rec.mimeType.includes('mp4')?'.m4a':'.webm');
        link.textContent='Download recording · '+new Date().toLocaleTimeString();
        link.style.display='block';
        if(user.role!=='partner'){
          downloads.prepend(link);
        }else{
          URL.revokeObjectURL(link.href);
          link.removeAttribute('href');
        }
        downloads.scrollIntoView({block:'nearest'});
        show(true);

        try{
          if(!recordingCid||c.recordingOwner!==user.id)return;

          if(blob.size>32*1024*1024)
            throw Error('Recording exceeds 32 MB');

          link.textContent='Saving recording online...';

          const response=await fetch(
            supportOrigin+'/api/support/conversations/'+
            encodeURIComponent(recordingCid)+
            '/files?call='+encodeURIComponent(c.id),
            {
              method:'POST',
              redirect:'error',
              signal:AbortSignal.timeout(120000),
              headers:{
                Authorization:'Bearer '+session.token,
                'Content-Type':blob.type.split(';')[0]
              },
              body:blob
            }
          );

          if(!response.ok)
            throw Error('Recording upload failed: '+response.status);

          link.textContent='Recording saved online - Download';
          if(user.role==='partner'&&!c.revoked){
            output.textContent='Recording saved. Open My Calls to access it.';
          }
        }catch(e){
          if(user.role==='partner'){
            URL.revokeObjectURL(link.href);
            link.remove();
          }else{
            link.textContent='Online save failed - Download local recording';
          }
          console.error(e);
        }
      };
      rec.onerror=()=>{if(call===c)recording('stop').catch(report)};
      rec.start(1000);
    }
    async function recording(action){
      const c=call;
      if(!c||c.pendingAction)return;
      c.pendingAction=true;
      c.actionId=(c.actionId||0)+1;
      try{
        if(action==='start'){
          await sound();
          if(c!==call)return;
          output.textContent='';
        }
        if(action==='stop'){c.stopped=true;endRecording(c)}
        const data=await api(endpoint()+'recording','POST',{action});
        if(c!==call)return;
        c.recording=data.recordingStatus;
        if(action==='start'){
          c.recordingOwner=user.id;
          c.notifyTime=Date.now();
        }
      }catch(e){
        if(c!==call)return;
        if(action==='stop')await finish('ended');
        else if(action==='start')output.textContent='Could not start recording: '+(e?.message||'Please retry.');
      }finally{
        c.pendingAction=false;
        if(c===call)renderCall();
      }
    }
    function renderCall(){
      const c=call;
      card.hidden=!c;
      if(!c)return;
      const incoming=c.caller_id!==user.id;
      const live=c.pc?.connectionState==='connected';
      if(live&&!c.since)c.since=Date.now();
      const ringing=!live&&!c.answered&&!c.since;
      if(history.open)history.close();
      card.dataset.direction=incoming?'incoming':'outgoing';
      card.querySelector('small').textContent=incoming?'INCOMING CALL':'OUTGOING CALL';
      card.classList.toggle('ringing',ringing);
      const caller=inboxConversations.find(v=>v.id===c.conversation_id)?.customer_name||'KPM customer';
      heading.textContent=staff?caller:'KPM Care';
      const badge=card.querySelector('.care-avatar');
      if(staff)badge.textContent=initials(caller);
      else if(!badge.querySelector('svg'))badge.replaceChildren(icon('Headset'));
      card.classList.toggle('kc-held',!!c.onHold);
      card.classList.toggle('kc-connected',live);
      hold.setAttribute('aria-pressed',String(!!c.onHold));
      mute.setAttribute('aria-pressed',String(!!c.muted));
      if(live)card.querySelector('small').textContent=c.onHold?'ON HOLD':'CONNECTED';
      else if(!ringing)card.querySelector('small').textContent='CONNECTING…';
      const secs=Math.floor((Date.now()-c.since)/1000);
      card.querySelector('.care-clock').textContent=c.since?Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'):'';
      accept.hidden=!incoming||!!c.connecting||live;
      hangup.textContent=accept.hidden?'End call':'Decline';
      mute.hidden=!live;
      mute.disabled=!!c.onHold;mute.textContent=c.muted?'Unmute':'Mute';
      speaker.hidden=!live;
      const r=c.stopped?'stopped':c.recording||'not_requested';
      const pending=r==='notifying',running=r==='recording';
      record.hidden=!staff||!c.recordingPermission||!live||!['not_requested','consent_pending','consented'].includes(r)||!window.MediaRecorder;
      record.disabled=!!c.pendingAction;
      stop.hidden=c.recordingOwner!==user.id||!live||!(pending||running);
      stop.disabled=!!c.pendingAction;
      hold.hidden=!staff||!live;
      hold.textContent=c.onHold?'Resume':'Hold';
      hold.dataset.icon=c.onHold?'Play':'Pause';
      mute.dataset.icon=c.muted?'Mic':'MicOff';
      hold.disabled=!!c.holdPending;
      card.classList.toggle('recording',running||pending);
      info.textContent=c.onHold?(running?'On hold · Recording active':'Support agent is on hold'):
        pending?'Recording is starting — this call is being recorded':
        running?(staff?'● Recording both voices':'● This call is being recorded'):
        r==='stopped'?'Recording stopped':
        live?'Voice connected':incoming?'Tap Answer to connect':'Waiting for an answer';
      if(pending||running)notifyTone(c);
      if(pending&&c.recordingOwner&&c.recordingOwner!==user.id&&live&&!c.pendingAction&&Date.now()>(c.nextNotice||0)){
        c.nextNotice=Date.now()+2500;
        requestAnimationFrame(()=>{if(call===c&&c.recording==='notifying'&&!c.stopped)recording('notified')});
      }
      if(pending&&c.recordingOwner===user.id&&Date.now()-c.notifyTime>15000&&!c.pendingAction){
        output.textContent='Recording unavailable. Both participants need the latest portal.';
        recording('stop');
      }
      if(user.role==='partner' &&
         c.recordingOwner===user.id &&
         c.recordingPermission===false){
        c.revoked=true;
        c.stopped=true;
        output.textContent='Recording permission revoked by Super Admin.';
        endRecording(c);
        stop.hidden=true;
      }

      if(live&&c.recordingOwner===user.id&&running&&!c.stopped){
        try{capture(c);if(!c.recorder)info.textContent='Waiting for audio…'}
        catch{output.textContent='Recording unavailable';recording('stop')}
      }else if(r==='stopped')endRecording(c);
      unlock.hidden=!(c.blocked||ringing&&(c.soundFailed||!c.player&&ctx?.state!=='running'));
      if(!ringing){if(c.ringing)silence(c);return}
      c.ringing=true;
      ring(c,incoming).catch(()=>{c.soundFailed=true});
    }
    const clock=setInterval(renderCall,500);
    state.controller.signal.addEventListener('abort',()=>{
      clearInterval(clock);ctx?.close();card.remove();history.remove();
      downloads.querySelectorAll('a').forEach(a=>URL.revokeObjectURL(a.href));
    });
    const endpoint=()=> 'calls/'+call.id+'/';
    async function dial(){
      sound().catch(()=>{});
      if(call)return;
      if(!state.assigned){
        if(workspace&&!document.getElementById('tab-support').classList.contains('active'))document.querySelector('[data-tab="support"]')?.click();
        show(true);
        note.textContent=staff?'Select a conversation and choose Assign to me first.':'Send a message first. You can call once an agent accepts your request.';
        if(desk&&state.cid){pane('details');assignmentSelect.focus()}
        else input.focus();
        return;
      }
      const cid=state.cid;
      if(state.dialing)return;
      state.dialing=true;
      list.disabled=true;
      let result;
      try{result=await api('calls','POST',{conversationId:cid,type:'voice'})}
      finally{state.dialing=false;list.disabled=false}
      if(!current())return;
      call={id:result.id,caller_id:user.id,conversation_id:cid};
      controls();await connect(true);
    }
    const accept=button('Answer',()=>{sound().catch(()=>{});return connect(false)});
    const hangup=button('End call',()=>finish(accept.hidden?'ended':'declined'));
    actions.append(accept,mute,speaker,hold,record,stop,hangup);
    for(const [btn,id] of [[accept,'Phone'],[mute,'MicOff'],[speaker,'Volume2'],[hold,'Pause'],[record,'CircleDot'],[stop,'Square'],[hangup,'PhoneOff']]){
      btn.dataset.icon=id;
    }
    function controls(){

      // Keep the call launcher visible; while a call is active its handler safely ignores extra taps.
      callButton.hidden=readOnly;
      callButton.title=staff?'Call selected customer or partner':'Call KPM Care';
      callButton.setAttribute('aria-label',callButton.title);
      accept.hidden=!call||call.caller_id===user.id||!!call.pc;
      hangup.hidden=!call;
      list.disabled=!!call||!!state.dialing;renderCall();
    }
    function cleanup(){
      const old=call;
      old?.stopMeter?.();
      silence(old);
      if(old){clearTimeout(old.holdTimer);old.holdTimer=null}
      if('speechSynthesis' in window)window.speechSynthesis.cancel();
      endRecording(old);
      call=null;
      clearInterval(old?.monitor);
      if(relayCheck&&old?.monitor&&/^(Checking TURN|TURN verified)/.test(diagnostics.textContent))diagnostics.textContent='Last call · '+diagnostics.textContent;
      old?.pc?.close();
      old?.stream?.getTracks().forEach(t=>t.stop());
      audio.srcObject=null;
      if(audio.sinkId)audio.setSinkId('').catch(()=>{});
      speaker.setAttribute('aria-pressed','false');
      output.textContent='';
      controls();
    }
    state.controller.signal.addEventListener('abort',cleanup);
    async function finish(status){
      if(!call)return;
      const path=endpoint();
      cleanup();
      await api(path+'status','POST',{status});
    }
    async function connect(outgoing){
      const currentCall=call;
      if(!call || call.pc || call.connecting)return;
      call.connecting=true;if(!outgoing)call.answered=true;controls();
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
        pc.ontrack=e=>{if(call===currentCall){audio.srcObject=e.streams[0];meter(currentCall,audio.srcObject);if(currentCall.onHold)applyHold(currentCall,true);audio.play().catch(()=>{currentCall.blocked=true})}};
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
      if(readOnly)return;
      if(busy||!current())return;
      busy=true;
      try{
        if(!call){
          const result=await api('incoming');
          if(!call && !state.dialing && result.call?.callee_id===user.id && result.call.status==='ringing'){
            call=result.call;
            selectThread(call.conversation_id);
            if(desk){switchInboxPage('chats');pane('thread')}
            if(workspace&&!document.getElementById('tab-support').classList.contains('active'))document.querySelector('[data-tab="support"]')?.click();
            show(true);
            controls();
            status.textContent='Incoming voice call';
            await refresh();
          }
          return;
        }
        const c=call,path=endpoint(),actionId=c.actionId;
        const result=await api(path+'signal?after='+(c.seq||0)).catch(e=>{
          if(e.message==='Call ended')return {status:'ended'};
          throw e;
        });
        if(call!==c)return;
        if(['ended','missed','failed','declined','rejected'].includes(result.status)){cleanup();return;}
        c.answered=c.answered||result.status==='accepted';
        if(!c.holdPending&&typeof result.holdStatus==='string'){
          const held=result.holdStatus==='hold';
          if(c.onHold!==held){c.onHold=held;applyHold(c,held)}
        }
        if(!c.pendingAction&&actionId===c.actionId){
          c.recording=result.recording;
          c.recordingOwner=result.recordingOwner||null;
          c.recordingPermission=result.recordingPermission===true;
        }
        renderCall();
        if(!c.ready)return;
        for(const event of result.events){
          if(call!==c)return;
          const data=JSON.parse(event.details_json);
          if(event.event_type==='hold'||event.event_type==='resume'){
            // The latest server state above supersedes older events in this batch.
          }else if(event.event_type==='ice')c.pending.push(data);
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
        if(call&&current()){note.textContent='Call connection interrupted; retrying…';console.warn('Support call polling failed',e.message);}
      }finally{busy=false}
    }
    controls();
    const timer=setInterval(pollCall,1000);
    state.controller.signal.addEventListener('abort',()=>clearInterval(timer));
    window.addEventListener('pagehide',()=>{
      if(call)fetch(supportOrigin+'/api/support/'+endpoint()+'status',{method:'POST',keepalive:true,redirect:'error',
        headers:{Authorization:'Bearer '+session.token,'Content-Type':'application/json'},body:JSON.stringify({status:'ended'})}).catch(()=>{});
      cleanup();
    },{once:true,signal:state.controller.signal});
    callButton.addEventListener('click',e=>{
      e.stopImmediatePropagation();
      if(!call&&!state.dialing)dial().catch(e=>{show(true);report(e)});
    },{capture:true,signal:state.controller.signal});
    async function refresh(){
      const request=state.request=(state.request||0)+1;
      const {conversations,agents}=await api('conversations');
      if(request!==state.request)return;
      inboxConversations=conversations;
      // Call lifecycle is governed by the call signalling endpoint, not inbox filtering.
      const viewingCalls=desk&&layout.dataset.mode==='calls';
      const visibleConversations=staff?conversations.filter(c=>{
        if(ticketMode&&!c.ticket_id)return false;
        const closed=['closed','resolved'].includes(conversationStatus(c));
        if(inboxFilter==='unread')return !!c.unread;
        return inboxFilter==='closed'?closed:!closed;
      }):conversations;
      // Preserve the open thread after marking an unread message read.
      const keepCurrent=(viewingCalls||inboxFilter==='unread'||!!call)&&conversations.some(c=>c.id===state.cid);
      if(!keepCurrent&&!visibleConversations.some(c=>c.id===state.cid)){
        const next=desk&&inboxFilter==='unread'?null:visibleConversations[0]?.id||null;
        if(!(staff&&input.value&&!state.cid))selectThread(next,!state.cid);
        if(desk&&narrow.matches&&!viewingCalls)pane('queue');
      }
      list.replaceChildren(...visibleConversations.map(c=>{
        const item=document.createElement('button');item.type='button';item.dataset.conversationId=c.id;
        if(desk){
          item.className='kc-entry';
          item.dataset.ticket=c.ticket_id||'';
          item.setAttribute('aria-current',String(c.id===state.cid));
          const caption=node('span','kc-label'),when=node('span','kc-when',stamp(c.last_message_at||c.created_at));
          caption.append(node('strong','',c.customer_name||'Customer'),node('small','',ticketMode&&c.ticket_id?c.ticket_id+' · '+(c.subject||'Support request'):(c.subject||'Support request')));
          if(c.unread){const count=node('b','',c.unread);count.setAttribute('aria-label',c.unread+' unread');when.append(count)}
          item.append(avatar(c.customer_name),caption,when);
          return item;
        }
        item.style.cssText='display:block;width:100%;text-align:left;padding:12px;border:1px solid '+(c.id===state.cid?'#b99a55':'#e2e9df')+';border-radius:12px;background:'+(c.id===state.cid?'#f7f2e5':'#fff')+';color:#173e2d;cursor:pointer';
        const name=document.createElement('strong');name.textContent=(staff?c.customer_name+' · ':'')+(c.subject||'Support request');
        const meta=document.createElement('small');meta.style.cssText='display:block;margin-top:5px;color:#718075';meta.textContent=conversationStatus(c).replace('_',' ').toUpperCase()+' · '+ (c.last_message_at||c.created_at||'')+(c.unread?' · '+c.unread+' unread':'');
        item.append(name,meta);return item;
      }));
      if(desk&&!visibleConversations.length)list.append(node('p','kc-empty',ticketMode?'No tickets in this view.':inboxFilter==='unread'?'No unread messages.':'No conversations here yet.'));
      list.value=state.cid||'';
      const selected=conversations.find(c=>c.id===state.cid);
      if(assignmentSelect){
        if(document.activeElement!==assignmentSelect)assignmentSelect.replaceChildren(new Option('Assign agent',''),...(agents||[]).map(a=>new Option(a.display_name,a.id)));
        if(document.activeElement!==assignmentSelect)assignmentSelect.value=selected?.assigned_to||'';
        assignmentSelect.disabled=readOnly||!selected||!(agents||[]).length;
      }
      if(staff){
        customerDetails.style.display=selected?'block':'none';
        detailGrid.replaceChildren();
        const fields=[
          ['Customer name',selected?.customer_name||'Not available'],
          ['Customer ID',selected?.created_by||'Not available'],
          ['Portal',selected?.portal_role||'Not available'],
          ['Conversation ID',selected?.id||'Not selected'],
          ['Subject',selected?.subject||'Not available'],
          ['Created',selected?.created_at||'Not available'],
          ['Last message',selected?.last_message_at||'Not available'],
          ['Assigned agent',agents?.find(a=>a.id===selected?.assigned_to)?.display_name||selected?.assigned_to||'Not assigned'],
          ['Ticket',selected?.ticket_id?selected.ticket_id.slice(0,12):'Not created']
        ];
        for(const [label,value] of fields){
          const cell=document.createElement('div');cell.style.cssText='min-width:0;padding:9px;border-radius:9px;background:#fff;border:1px solid #edf0ea';
          const caption=document.createElement('small');caption.textContent=label;caption.style.cssText='display:block;color:#758176;margin-bottom:4px';
          const val=document.createElement('strong');val.textContent=String(value);val.style.cssText='display:block;overflow-wrap:anywhere;font-size:13px';
          cell.append(caption,val);detailGrid.append(cell);
        }
        detailStatus.disabled=readOnly||!selected;
        detailStatus.value=selected?(conversationStatus(selected)==='closed'?'resolved':conversationStatus(selected)):'open';
        viewCustomerButton.hidden=user.access?.customers==='none'||!selected?.created_by;
      }
      if(desk)showDetails(selected);
      ticket.textContent=selected?.ticket_id?'Ticket #'+selected.ticket_id.slice(0,8)+' · '+conversationStatus(selected).replaceAll('_',' '):'';
      state.assigned=!!selected?.assigned_to&&(!staff||selected.assigned_to===user.id);
      controls();
      status.textContent=call?(call.pc?.connectionState==='connected'?'Voice connected':call.caller_id===user.id?'Calling…':'Incoming call'):state.assigned?'Agent assigned':staff?'Support inbox':'KPM Care';
      input.placeholder=staff&&!state.cid?'Draft a reply…':'Write your message…';
      updateChatActions();
      if(viewingCalls){
        const callback=callDetail.querySelector('.kc-callback');
        const action=state.assigned?'Call back':'Assign agent';
        if(callback&&callback.textContent!==action){
          callback.replaceChildren(icon(state.assigned?'Phone':'UserRoundCheck'),action);
          callback.setAttribute('aria-label',action);
        }
        return;
      }
      if(!state.cid){
        messages.replaceChildren();
        note.textContent=staff?(conversations.length?'Select a conversation before sending.':'No requests yet. You can draft a reply.'):'Send a message to start a conversation.';
        return;
      }
      const path=thread();
      const data=await api(path+'messages');
      if(request!==state.request||path!==thread())return;
      const distance=messages.scrollHeight-messages.scrollTop-messages.clientHeight;
      const before=messages.scrollTop;
      messages.replaceChildren();
      let day='';
      for(const m of data.messages){
        const who=m.message_type!=='system'&&m.sender_id===user.id?'user':'bot';

        const date=m.created_at?new Date(m.created_at.replace(' ','T')+'Z'):null;
        if(date&&Number.isFinite(+date)&&day!==date.toDateString()){
          day=date.toDateString();
          messages.append(node('div','kc-day',day===new Date().toDateString()?'Today':date.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})));
        }
        if(m.message_type!=='system'){
          const author=who==='user'?'You':staff?selected.customer_name||'Customer':'KPM Care';
          const by=node('div','kc-by kc-'+who);
          by.append(node('strong','',author),node('time','',stamp(m.created_at)));
          messages.append(by);
        }
        if(m.message_type!=='attachment'){
          say(m.body,who);
          continue;
        }

        const bubble=document.createElement('div');
        bubble.className='kpm-bubble '+(who==='user'?'kpm-user':'kpm-bot');

        const name=document.createElement('strong');
        bubble.classList.add('kc-file');
        name.append(icon('FileText'),m.attachment_name||'Attachment');
        name.style.cssText='display:block;overflow-wrap:anywhere';

        const size=document.createElement('small');
        size.textContent=Math.ceil((m.attachment_size||0)/1024)+' KB';
        size.style.display='block';

        bubble.append(name,size);
        attachmentActions(bubble,path,m.id,m.attachment_name||'attachment');
        messages.append(bubble);
      }
      messages.scrollTop=state.lastThread===state.cid&&distance>40?before:messages.scrollHeight;
      state.lastThread=state.cid;
      note.textContent=readOnly?'View-only access':state.assigned?'Messages saved · Voice available':staff?'Assign this request to take a call.':'Waiting for an agent to accept.';
      const seq=data.messages.at(-1)?.seq;
      if(!readOnly && seq && panel.classList.contains('open') && messages.getClientRects().length && !document.hidden && state.read!==seq){
        await api(path+'read','POST',{seq});
        state.read=seq;
      }
      updateChatActions();
    }
    let assignmentSelect=null;
    list.onchange=null;
    if(!staff){
      const newRequest=button('New request',async()=>{
        if(call||state.dialing)return;
        selectThread((await api('conversations','POST',{})).id,true);
        switchInboxPage('chats');
        input.focus();
        await refresh();
      });
      chatView.prepend(newRequest);
    }else {
      const agentSelect=assignmentSelect=document.createElement('select');
      agentSelect.setAttribute('aria-label','Assign support agent');
      agentSelect.style.cssText='padding:10px;border:1px solid #ccd8cc;border-radius:8px;max-width:100%';
      agentSelect.append(new Option('Select agent',''));

      agentSelect.hidden=false;
      agentSelect.disabled=true;
      (assignWrap||actionBar)?.append(agentSelect);
      agentSelect.onchange=async()=>{
        if(!state.cid||!agentSelect.value)return;
        const target=agentSelect.value;
        agentSelect.disabled=true;
        try{
          await api(thread()+'assign','PATCH',{assignedTo:target});
          await refresh();
        }catch(e){report(e)}
        finally{agentSelect.disabled=!state.cid}
      };
      state.claim=button('Assign to me',async()=>{if(state.cid){await api(thread()+'assign','PATCH',{});await refresh()}});
      closeChatButton=button('Close chat',async()=>{if(state.cid){await api(thread()+'close','PATCH',{});state.cid=null;state.lastThread=null;await refresh()}});
      reopenChatButton=button('Reopen chat',async()=>{if(state.cid){await api(thread()+'reopen','PATCH',{});state.cid=null;state.lastThread=null;await refresh()}});
      state.createTicket=button('Create ticket',async()=>{if(state.cid){await api(thread()+'ticket','POST',{});await refresh()}});
      if(user.superAdmin===true){
        if(desk){
          const config=node('details','kc-extra');
          config.append(node('summary','','Support settings'));
          detailPane.append(config);
          actionBar=config;
        }
        button('Check Drive access',async()=>{
          const check=await api('drive-status');
          const labels={
            ready:'The attachment folder is writable.',
            reauthorize:'Google rejected the refresh token. Reconnect using the same OAuth client.',
            invalid_client:'Google rejected the OAuth client ID or client secret. Check the pair in Cloudflare.',
            client_denied:'Google denied this app access. Check the OAuth app audience and permissions.',
            invalid_request:'Google rejected the OAuth request. Check the configured credentials.',
            invalid_scope:'Check the Drive permissions granted to the app.',
            token_endpoint_unreachable:'Could not reach Google. Retry in a minute.',
            google_unavailable:'Google is temporarily unavailable. Retry later.',
            token_missing:'Google did not return an access token.',
            configuration_missing:'Drive settings are incomplete.',
            folder_denied:'Check the Drive API and the app’s folder permissions.',
            folder_not_found:'The connected account cannot find this folder. Check the folder ID and sharing.',
            folder_not_writable:'The folder does not allow uploads.',
            checking:'Check in progress. Try again shortly.',
            folder_unavailable:'Check Drive folder access.',
            authorization_failed:'Check Google authorization.'
          };
          note.textContent=(labels[check.status]||'Check unavailable.')+' Checked '+new Date(check.checked_at*1000).toLocaleString('en-IN');
        });
        const partnerGrants=document.createElement('div');

        button('Partner recording permissions',async()=>{
          if(partnerGrants.childElementCount){
            partnerGrants.replaceChildren();
            return;
          }

          partnerGrants.replaceChildren();

          try{
            const {users}=await api('recording-access');

            const heading=document.createElement('strong');
            heading.textContent='Partner recording access';
            partnerGrants.append(heading);

            for(const u of users||[]){
              const row=document.createElement('div');
              const name=document.createElement('span');
              const toggle=document.createElement('button');

              name.textContent=u.display_name+' ';
              toggle.type='button';

              function label(){
                toggle.textContent=u.enabled?'ON':'OFF';
                toggle.style.background=u.enabled?'#15803d':'#64748b';
                toggle.style.color='#fff';
                toggle.setAttribute('aria-pressed',String(!!u.enabled));
              }

              toggle.onclick=async()=>{
                toggle.disabled=true;
                try{
                  const result=await api('recording-access','PATCH',{
                    userId:u.id,
                    enabled:!u.enabled
                  });
                  u.enabled=result.enabled;
                  label();
                }catch(e){report(e)}
                finally{toggle.disabled=false}
              };

              label();
              row.append(name,toggle);
              partnerGrants.append(row);
            }

            if(!users?.length){
              const empty=document.createElement('p');
              empty.textContent='No Partners have signed into support yet.';
              partnerGrants.append(empty);
            }

            actionBar?.append(partnerGrants);
          }catch(e){report(e)}
        });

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
          actionBar?.append(grants);
          if(!users.length)grants.textContent='No other admins have signed into support yet. Super Admin already has access.';
        });
      }
    }

    attachmentInput.addEventListener('change',async()=>{
      const file=attachmentInput.files?.[0];
      attachmentInput.value='';

      if(!file||!current()||state.sending)return;

      if(file.size>10*1024*1024||!file.size){
        note.textContent='Select a file up to 10 MB.';
        return;
      }

      if(staff&&!state.cid){
        note.textContent='Select a conversation first.';
        return;
      }

      state.sending=true;
      attachmentButton.disabled=true;

      try{
        if(!state.cid){
          const created=await api('conversations','POST',{});
          if(!current()||state.cid)return;
          selectThread(created.id,true);
        }

        const path=thread();
        const data=new FormData();
        data.append('file',file);

        note.textContent='Uploading attachment...';

        const response=await fetch(
          supportOrigin+'/api/support/'+path+'attachments',
          {
            method:'POST',
            redirect:'error',
            signal:AbortSignal.any([
              state.controller.signal,
              AbortSignal.timeout(60000)
            ]),
            headers:{
              Authorization:'Bearer '+session.token
            },
            body:data
          }
        );

        const result=await response.json();

        if(!response.ok)
          throw Error(result.error||'Upload failed');

        if(current())await refresh();

      }catch(e){
        report(e);
      }finally{
        state.sending=false;
        attachmentButton.disabled=false;
      }
    },{signal:state.controller.signal});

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
    state.timer=setInterval(()=>{if(!document.hidden&&(staff||panel.classList.contains('open')))refresh().catch(report)},5000);
    refresh().catch(report);
    }catch(e){
      console.error('KPM Care initialization failed',e);
      if(active?.controller){active.controller.abort();clearInterval(active.timer);active=null;}
      status.textContent='Support initialization failed';
      note.textContent=String(e?.message||'Unable to initialise the support inbox. Please reload and try again.');
      if(connectionLabel)connectionLabel.textContent=note.textContent;
      if(layout&&!panel.getClientRects().length){
        const warning=node('div','kc-warning',note.textContent);
        warning.setAttribute('role','alert');
        layout.querySelector('.kc-warning')?.remove();
        layout.append(warning);
        setTimeout(()=>warning.remove(),7000);
      }
    }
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
