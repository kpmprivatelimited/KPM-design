(()=>{"use strict";
if(document.getElementById("kpm-login-gate"))return;
const role=/(^|\/)admin(\/|$)/.test(location.pathname)?"admin":/(^|\/)partner(\/|$)/.test(location.pathname)?"partner":"customer";
const style=document.createElement("style");style.textContent="#kpm-login-gate{position:fixed;inset:0;z-index:100000;background:linear-gradient(135deg,#102f22,#1c5238 58%,#d1b16e);display:grid;place-items:center;padding:20px;font-family:Arial,sans-serif;color:#243328}#kpm-login-gate *{box-sizing:border-box}.kpm-login-card{width:min(440px,100%);background:#fffdf8;border:1px solid #e8dfca;border-radius:22px;padding:30px;box-shadow:0 24px 80px #061c1266}.kpm-login-brand{text-align:center;color:#123f2b;font:700 30px Georgia,serif;letter-spacing:1px}.kpm-login-brand small{display:block;font:700 9px Arial;letter-spacing:2.5px;margin-top:4px;color:#96783e}.kpm-login-card h1{text-align:center;font:600 25px Georgia,serif;color:#183d2b;margin:24px 0 7px}.kpm-login-sub{text-align:center;color:#788276;font-size:12px;line-height:1.5;margin:0 0 22px}.kpm-login-role{display:block;text-align:center;color:#8c713c;background:#f7f1e4;border:1px solid #eadfc7;border-radius:20px;padding:7px 12px;font-size:10px;font-weight:700;letter-spacing:1px;margin:0 auto 18px;width:max-content;max-width:100%}.kpm-login-field{display:block;font-size:11px;font-weight:700;color:#455448;margin:13px 0 7px}.kpm-login-input{width:100%;height:46px;border:1px solid #dce3d9;border-radius:10px;background:#fff;padding:0 13px;font:13px Arial;color:#26352b;outline:none}.kpm-login-input:focus{border-color:#9ab397;box-shadow:0 0 0 3px #174b3210}.kpm-login-help{font-size:10px;color:#8a9589;line-height:1.5;margin:8px 0 0}.kpm-login-submit{width:100%;border:0;border-radius:11px;background:#174b32;color:#fff;padding:14px;margin-top:20px;font-size:13px;font-weight:700;cursor:pointer}.kpm-login-secondary{width:100%;border:1px solid #d9dfd4;border-radius:11px;background:#fff;color:#23452f;padding:12px;margin-top:9px;font-size:12px;font-weight:700;cursor:pointer}.kpm-login-legal{text-align:center;font-size:9px;color:#929b90;line-height:1.6;margin:17px 0 0}.kpm-login-error{display:none;background:#fff0ed;color:#a13f35;padding:9px 11px;border-radius:8px;font-size:11px;margin-top:12px}.kpm-login-step{font-size:10px;color:#9b7a3d;font-weight:700;letter-spacing:1px;margin:0 0 5px}.kpm-login-choices{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:14px}.kpm-login-choices button{border:1px solid #dce3d9;background:#fff;border-radius:10px;padding:12px 8px;color:#23452f;font-size:11px;font-weight:700;cursor:pointer}.kpm-login-choices button.active{background:#eaf1e9;border-color:#174b32}.kpm-login-preview-note{text-align:center;font-size:10px;color:#8b7851;margin:12px 0 0}@media(max-width:480px){.kpm-login-card{padding:24px 19px;border-radius:18px}.kpm-login-card h1{font-size:23px}}"+"#kpm-login-gate{overflow:auto}.kpm-login-card{margin:auto}#kpm-login-gate [hidden]{display:none!important}#kpm-login-gate button:disabled{opacity:.55;cursor:wait}.kpm-header-logout{background:transparent;color:inherit;border:1px solid currentColor;border-radius:7px;padding:6px 10px;font:inherit;font-size:12px;cursor:pointer}";document.head.append(style);
const gate=document.createElement("div");gate.id="kpm-login-gate";gate.setAttribute("aria-label","KPM account");document.body.append(gate);
const origin="https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev";
const sessionKey="kpm-account-session-"+role;
let mode="login",challenge=null,busy=false,session=null,expiryTimer=null,controls=null,locked=new Map(),otpTimer=null;
let invite=role==="admin"&&/^#invite=[0-9a-f]{64}$/.test(location.hash)?location.hash.slice(8):null;
if(invite){history.replaceState(null,"",location.pathname+location.search);mode="reset";}
const field=(id,label,attrs="")=>'<label class="kpm-login-field" for="kpm-'+id+'">'+label+'</label><input class="kpm-login-input" id="kpm-'+id+'" '+attrs+'>';
const q=id=>gate.querySelector("#kpm-"+id);
function lock(){if(!gate.isConnected)document.body.append(gate);for(const child of document.body.children){if(child!==gate&&!['SCRIPT','STYLE','LINK'].includes(child.tagName)){if(!locked.has(child))locked.set(child,child.inert);child.inert=true;}}}
function unlock(){for(const [node,previous] of locked)node.inert=previous;locked.clear();gate.remove();}
function say(message,success=false){const status=q("status");if(status){status.textContent=message;status.style.display="block";status.style.background=success?"#e8f4e9":"#fff0ed";status.style.color=success?"#174b32":"#a13f35";}}
const messages={INVALID_FIELDS:"Enter a valid username, email and password.",INVALID_DETAILS:"Incorrect details or verification code. Check and try again.",APPROVAL_REQUIRED:"Your partner account is awaiting KPM approval.",TRY_LATER:"Too many requests. Please wait and try again.",FORBIDDEN:"This account action is not allowed.",ACCOUNT_CONFLICT:"The username or email is already registered.",AUTH_UNAVAILABLE:"Authentication is temporarily unavailable. No verification was completed.",NOT_FOUND_OR_REVIEWED:"This request has already been reviewed."};
async function api(path,data,method="POST",token=null){
  const r=await fetch(origin+"/api/auth/account/"+path,{method,headers:{...(data!==undefined?{"Content-Type":"application/json"}:{}),...(token?{Authorization:"Bearer "+token}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{}),cache:"no-store",signal:AbortSignal.timeout(20000)});
  let result={};try{result=await r.json()}catch{}
  if(!r.ok){const e=new Error(messages[result.error]||result.message||(r.status===404?"Account authentication endpoint is unavailable.":"Unable to complete the request."));e.status=r.status;throw e;}
  return result;
}
function render(message="",success=false){
  clearInterval(otpTimer);challenge=null;lock();
  const create=mode==="signup"||mode==="setup",nonlogin=mode!=="login",setup=mode==="setup";
  gate.innerHTML='<main class="kpm-login-card"><div class="kpm-login-brand">KPM<small>PRIVATE LIMITED</small></div><h1>'+({login:"Welcome back",signup:"Create your account",reset:invite?"Choose your admin password":"Reset password",setup:"Set up your staff account"}[mode])+'</h1><p class="kpm-login-sub">'+(invite?"Enter the username and email assigned by your administrator.":setup?"Use your authorized staff email.":mode==="reset"&&role==="admin"?"Use your existing authenticator. If you were invited without one, ask another admin for a private reset link.":"Continue to your KPM account.")+'</p><span class="kpm-login-role">'+role.toUpperCase()+' PORTAL</span><form><section id="kpm-credentials">'+(create?field("name","Full name",'autocomplete="name" maxlength="100" required'):"")+(nonlogin?field("email","Email address",'type="email" autocomplete="email" maxlength="254" required'):"")+field("username","Username",'autocomplete="username" minlength="3" maxlength="64" required')+field("password",mode==="reset"?"New password":"Password",'type="password" autocomplete="'+(nonlogin?"new-password":"current-password")+'" minlength="12" maxlength="128" required')+(nonlogin?field("confirm","Confirm password",'type="password" autocomplete="new-password" required maxlength="128"')+'<p class="kpm-login-help">Use at least 12 characters.</p>':"")+'</section><section id="kpm-otp-section" hidden>'+field("otp","Email verification OTP",'inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" disabled')+((setup||(mode==="reset"&&role==="admin"&&!invite))?field("totp","Existing authenticator code",'inputmode="numeric" pattern="[0-9]{6}" maxlength="6" disabled'):"")+'<p id="kpm-expiry" class="kpm-login-help"></p><button class="kpm-login-secondary" type="button" id="kpm-resend">Start again to request a new OTP</button></section><div id="kpm-status" class="kpm-login-error" role="status" aria-live="polite"></div><button class="kpm-login-submit" type="submit">'+(mode==="login"&&role!=="admin"?"Log in":"Send OTP")+'</button></form><button class="kpm-login-secondary" id="kpm-switch" type="button">'+(mode==="login"?"Forgot password?":"Back to login")+'</button>'+(mode==="login"&&role!=="admin"?'<button class="kpm-login-secondary" id="kpm-signup" type="button">Create account</button>':"")+(mode==="login"&&role==="partner"?'<button class="kpm-login-secondary" id="kpm-setup" type="button">First-time staff setup</button>':"")+'<p class="kpm-login-legal">Never share your password or verification code.</p></main>';
  if(message)say(message,success);
  const form=gate.querySelector("form"),submit=form.querySelector("[type=submit]");
  for(const [id,next] of [["switch",mode==="login"?"reset":"login"],["signup","signup"],["setup","setup"],["resend",mode]])if(q(id))q(id).onclick=()=>{if(!busy){mode=next;if(next==="login")invite=null;render();}};
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;busy=true;
    const buttons=[...gate.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);q("status").style.display="none";
    try{
      const verifying=!!challenge,password=q("password").value;
      if(!verifying&&q("confirm")&&q("confirm").value!==password)throw new Error("Passwords do not match.");
      const payload=verifying?{challengeId:challenge,code:q("otp").value,...(q("totp")?{authenticatorCode:q("totp").value}:{})}:{role,...(invite?{invite}:{}),username:q("username").value.trim(),password,...(q("email")?{email:q("email").value.trim()}:{}),...(q("name")?{name:q("name").value.trim()}:{})};
      const data=await api(mode+"/"+(verifying?"verify":"request"),payload);
      if(!verifying&&!(mode==="login"&&role!=="admin"&&data.token)){
        if(typeof data.challengeId!=="string"||!Number.isFinite(data.expiresInSeconds)||data.expiresInSeconds<=0)throw new Error("Invalid server response.");
        challenge=data.challengeId;q("credentials").hidden=true;q("credentials").querySelectorAll("input").forEach(x=>{x.disabled=true;x.value=""});q("otp-section").hidden=false;q("otp-section").querySelectorAll("input").forEach(x=>{x.disabled=false;x.required=true;});
        submit.textContent=({login:"Login",signup:"Verify & Sign up",reset:"Reset password",setup:"Complete setup"})[mode];say("Your verification email was accepted for delivery.",true);
        const end=Date.now()+data.expiresInSeconds*1000;
        const tick=()=>{const remaining=Math.max(0,Math.ceil((end-Date.now())/1000));if(q("expiry"))q("expiry").textContent=remaining?"Code expires in "+Math.floor(remaining/60)+":"+String(remaining%60).padStart(2,"0"):"OTP expired. Start again.";if(!remaining){clearInterval(otpTimer);challenge=null;q("otp").disabled=true;submit.disabled=true;}};
        tick();otpTimer=setInterval(tick,1000);q("otp").focus();return;
      }
      if(mode!=="login"){
        const note=data.approvalRequired?"Account created. Wait for KPM admin approval before logging in.":mode==="reset"?"Password updated. Log in with your new password.":"Verification completed. Log in to continue.";
        invite=null;mode="login";render(note,true);return;
      }
      if(data.user?.role!==role||! /^[a-f0-9]{64}$/.test(data.token||"")||!Number.isFinite(data.expiresInSeconds)||data.expiresInSeconds<=0)throw new Error("Invalid session or portal role.");
      session={token:data.token,role,expiresAt:Date.now()+data.expiresInSeconds*1000,user:data.user};try{sessionStorage.setItem(sessionKey,JSON.stringify(session))}catch{};enter();
    }catch(err){say(err.name==="TimeoutError"?"Connection timed out. Please try again.":err.message||"Unable to connect.");}finally{busy=false;buttons.forEach(b=>b.disabled=false);if(q("otp-section")&&!q("otp-section").hidden&&!challenge)submit.disabled=true;}
  };
}
function clearLocal(){session=null;try{sessionStorage.removeItem(sessionKey)}catch{};clearTimeout(expiryTimer);controls?.remove();controls=null;document.getElementById("kpm-security")?.remove();document.getElementById("kpm-security-dialog")?.remove();window.dispatchEvent(new Event("kpm-signed-out"));}
async function logout(){const token=session?.token;clearLocal();mode="login";render("Signed out.",true);if(token)try{await api("logout",undefined,"POST",token)}catch{say("Signed out on this device. The server could not confirm revocation; the session will expire.");}}
async function security(){
  const token=session?.token;if(!token||role==="admin")return;
  const dialog=document.createElement("dialog");dialog.id="kpm-security-dialog";dialog.className="kpm-login-card";dialog.style.cssText="color:#183d2b;max-height:90vh;overflow:auto;box-sizing:border-box;margin:auto;font:14px Arial";
  dialog.innerHTML='<h2 style="font-size:20px">Two-factor authentication</h2><p role="status">Checking settings…</p><form hidden><p class="description"></p><div class="fields"></div><button class="kpm-login-submit" type="submit"></button></form><button type="button" class="kpm-login-secondary">Cancel</button>';
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.querySelector(".kpm-login-secondary").onclick=()=>dialog.close();dialog.showModal();
  const status=dialog.querySelector("[role=status]"),form=dialog.querySelector("form"),fields=form.querySelector(".fields"),submit=form.querySelector("button");
  try{
    const current=await api("tfa",undefined,"GET",token);
    if(typeof current.enabled!=="boolean")throw Error("Unable to load security settings.");
    const enabled=!current.enabled;let id;
    status.textContent="Email 2FA is "+(enabled?"off.":"on.");
    form.hidden=false;
    form.querySelector(".description").textContent=(enabled?"Require an email code after your password at each login.":"Use your password alone for future logins.")+" Confirm this change with your password and an email code. All sessions will be signed out.";
    fields.innerHTML=field("security-password","Current password",'type="password" autocomplete="current-password" required maxlength="128"');
    submit.textContent=enabled?"Send code to enable 2FA":"Send code to disable 2FA";
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled||session?.token!==token)return;submit.disabled=true;
      try{
        if(!id){
          const result=await api("tfa/request",{enabled,password:fields.querySelector("input").value},"POST",token);
          if(!result.challengeId)throw Error("No verification code requested.");
          id=result.challengeId;fields.innerHTML=field("security-code","Email code",'inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" maxlength="6" required');
          status.textContent="Check your email. The code expires in 5 minutes.";submit.textContent=enabled?"Enable 2FA":"Disable 2FA";fields.querySelector("input").focus();
        }else{
          const result=await api("tfa/verify",{challengeId:id,code:fields.querySelector("input").value},"POST",token);
          if(result.enabled!==enabled)throw Error("Could not confirm change.");
          if(session?.token!==token)return;
          dialog.close();clearLocal();mode="login";render("Email 2FA "+(enabled?"enabled":"disabled")+". Log in again.",true);
        }
      }catch(err){status.textContent=err.message;}finally{submit.disabled=false;}
    };
  }catch(err){status.textContent=err.message;}
}
function enter(){
  clearInterval(otpTimer);unlock();controls?.remove();controls=document.createElement("button");controls.type="button";controls.className="kpm-header-logout";controls.textContent="Logout";controls.onclick=logout;
  const header=document.querySelector("header.top .top-right")||document.querySelector("header.top > div");
  if(header){const link=header.querySelector('a[href="login/"]');if(link)link.hidden=true;if(role!=="admin"){
    header.style.flexWrap="wrap";header.style.justifyContent="flex-end";header.style.gap="8px";
    const button=document.createElement("button");button.type="button";button.id="kpm-security";button.className="kpm-header-logout";button.textContent="Security";button.onclick=security;header.append(button);
  }header.append(controls);}
  window.dispatchEvent(new Event("kpm-signed-in"));clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>{clearLocal();mode="login";render("Session expired. Log in again.");},Math.max(0,session.expiresAt-Date.now()));
}
window.KPMAuth=Object.freeze({getUser:()=>session?.user||null,request:(path,options={})=>{if(!session)throw new Error("Sign in first.");if(typeof path!=="string"||!path.startsWith("/api/")||path.includes("\\")||new URL(origin+path).origin!==origin)throw new Error("Invalid API path.");return fetch(origin+path,{...options,headers:{...options.headers,Authorization:"Bearer "+session.token}})},logout});
(async()=>{lock();if(invite){render();return;}try{const raw=sessionStorage.getItem(sessionKey);const saved=raw&&JSON.parse(raw);if(saved?.role===role&&saved.expiresAt>Date.now()&&/^[a-f0-9]{64}$/.test(saved.token)){gate.innerHTML='<main class="kpm-login-card">Checking your session…</main>';const data=await api("me",undefined,"GET",saved.token);if(data.user?.role===role){session={...saved,user:data.user};enter();return;}}}catch{}clearLocal();render();})();
})();
