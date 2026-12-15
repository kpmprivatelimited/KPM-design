(()=>{if(document.getElementById('kpm-login-gate'))return;
const portal = /\/(admin|partner|customer)(?:\/index\.html|\/)?$/.exec(location.pathname)?.[1] || 'customer';
const role = portal === 'admin' ? 'Admin' : portal === 'partner' ? 'Business Partner' : 'Customer';
const css='#kpm-login-gate{position:fixed;inset:0;z-index:100000;background:linear-gradient(135deg,#102f22,#1c5238 58%,#d1b16e);display:grid;place-items:center;padding:20px;overflow:auto;font-family:Arial,sans-serif;color:#243328}#kpm-login-gate *{box-sizing:border-box}.kpm-login-card{width:min(440px,100%);background:#fffdf8;border:1px solid #e8dfca;border-radius:22px;padding:30px;box-shadow:0 24px 80px #061c1266}.kpm-login-brand{text-align:center;color:#123f2b;font:700 30px Georgia,serif;letter-spacing:1px}.kpm-login-brand small{display:block;font:700 9px Arial;letter-spacing:2.5px;margin-top:4px;color:#96783e}.kpm-login-card h1{text-align:center;font:600 25px Georgia,serif;color:#183d2b;margin:24px 0 7px}.kpm-login-sub{text-align:center;color:#788276;font-size:12px;line-height:1.5;margin:0 0 22px}.kpm-login-role{display:block;text-align:center;color:#8c713c;background:#f7f1e4;border:1px solid #eadfc7;border-radius:20px;padding:7px 12px;font-size:10px;font-weight:700;letter-spacing:1px;margin:0 auto 18px;width:max-content;max-width:100%}.kpm-login-field{display:block;font-size:11px;font-weight:700;color:#455448;margin:13px 0 7px}.kpm-login-input{width:100%;height:46px;border:1px solid #dce3d9;border-radius:10px;background:#fff;padding:0 13px;font:13px Arial;color:#26352b;outline:none}.kpm-login-input:focus{border-color:#9ab397;box-shadow:0 0 0 3px #174b3210}.kpm-login-help{font-size:10px;color:#8a9589;line-height:1.5;margin:8px 0 0}.kpm-login-submit{width:100%;border:0;border-radius:11px;background:#174b32;color:#fff;padding:14px;margin-top:20px;font-size:13px;font-weight:700;cursor:pointer}.kpm-login-secondary{width:100%;border:1px solid #d9dfd4;border-radius:11px;background:#fff;color:#23452f;padding:12px;margin-top:9px;font-size:12px;font-weight:700;cursor:pointer}.kpm-login-legal{text-align:center;font-size:9px;color:#929b90;line-height:1.6;margin:17px 0 0}.kpm-login-error{display:none;background:#fff0ed;color:#a13f35;padding:9px 11px;border-radius:8px;font-size:11px;margin-top:12px}.kpm-login-step{font-size:10px;color:#9b7a3d;font-weight:700;letter-spacing:1px;margin:0 0 5px}.kpm-login-choices{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:14px}.kpm-login-choices button{border:1px solid #dce3d9;background:#fff;border-radius:10px;padding:12px 8px;color:#23452f;font-size:11px;font-weight:700;cursor:pointer}.kpm-login-choices button.active{background:#eaf1e9;border-color:#174b32}.kpm-login-preview-note{text-align:center;font-size:10px;color:#8b7851;margin:12px 0 0}@media(max-width:480px){.kpm-login-card{padding:24px 19px;border-radius:18px}.kpm-login-card h1{font-size:23px}}';
const style=document.createElement('style');style.textContent=css;document.head.appendChild(style);

const gate=document.createElement('div');
gate.id='kpm-login-gate';
gate.setAttribute('role','dialog');
gate.setAttribute('aria-modal','true');
gate.setAttribute('aria-labelledby','kpm-preview-heading');
gate.innerHTML='<main class="kpm-login-card"><div class="kpm-login-brand">KPM<small>PRIVATE LIMITED</small></div><h1 id="kpm-preview-heading">'+role+' portal</h1><p class="kpm-login-sub">This dashboard is a demonstration. Do not enter real credentials, customer details or financial information here.</p><span class="kpm-login-role">PREVIEW MODE</span><a class="kpm-login-submit" id="kpm-live-open" style="display:block;text-align:center;text-decoration:none">Open secure order &amp; inventory workspace</a><button class="kpm-login-secondary" id="kpm-preview-open" type="button">Open portal preview during configuration</button><p class="kpm-login-legal">Live access requires email verification and, for staff, an authenticator. The preview does not grant any account privileges.</p></main>';
const live=gate.querySelector('#kpm-live-open');
// Resolve from the script URL so both project-site and local/custom-domain deployments work.
const script=document.currentScript;
live.href=new URL('../commerce/?role='+portal,script?.src || document.baseURI).href;
const siblings=[...document.body.children].filter(node=>!['SCRIPT','STYLE'].includes(node.tagName));
const prior=siblings.map(node=>[node,node.inert]);
siblings.forEach(node=>node.inert=true);
document.body.appendChild(gate);
live.focus();
gate.querySelector('#kpm-preview-open').addEventListener('click',()=>{
  gate.remove();
  prior.forEach(([node,value])=>node.inert=value);
  document.querySelector('main h1, main button, main a')?.focus();
});
gate.addEventListener('keydown',event=>{
  if(event.key==='Tab'){
    const stops=[live,gate.querySelector('#kpm-preview-open')];
    if(event.shiftKey&&document.activeElement===stops[0]){event.preventDefault();stops[1].focus();}
    else if(!event.shiftKey&&document.activeElement===stops[1]){event.preventDefault();stops[0].focus();}
  }
});
})();
