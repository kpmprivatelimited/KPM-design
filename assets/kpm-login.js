(()=>{"use strict";
if(document.getElementById("kpm-login-gate"))return;
const brandBase=new URL(".",document.currentScript.src);
const role=/(^|\/)admin(\/|$)/.test(location.pathname)?"admin":/(^|\/)partner(\/|$)/.test(location.pathname)?"partner":"customer";
const style=document.createElement("style");style.textContent="#kpm-login-gate{position:fixed;inset:0;z-index:100000;background:linear-gradient(135deg,#102f22,#1c5238 58%,#d1b16e);display:grid;place-items:center;padding:20px;font-family:Arial,sans-serif;color:#243328}#kpm-login-gate *{box-sizing:border-box}.kpm-login-card{width:min(440px,100%);background:#fffdf8;border:1px solid #e8dfca;border-radius:22px;padding:30px;max-height:calc(100dvh - 40px);overflow:auto;box-shadow:0 24px 80px #061c1266}.kpm-login-brand{text-align:center;color:#123f2b;font:700 30px Georgia,serif;letter-spacing:1px}.kpm-login-brand small{display:block;font:700 9px Arial;letter-spacing:2.5px;margin-top:4px;color:#96783e}.kpm-login-card h1{text-align:center;font:600 25px Georgia,serif;color:#183d2b;margin:24px 0 7px}.kpm-login-sub{text-align:center;color:#788276;font-size:12px;line-height:1.5;margin:0 0 22px}.kpm-login-role{display:block;text-align:center;color:#8c713c;background:#f7f1e4;border:1px solid #eadfc7;border-radius:20px;padding:7px 12px;font-size:10px;font-weight:700;letter-spacing:1px;margin:0 auto 18px;width:max-content;max-width:100%}.kpm-login-field{display:block;font-size:11px;font-weight:700;color:#455448;margin:13px 0 7px}.kpm-login-input{width:100%;height:46px;border:1px solid #dce3d9;border-radius:10px;background:#fff;padding:0 13px;font:13px Arial;color:#26352b;outline:none}.kpm-login-input:focus{border-color:#9ab397;box-shadow:0 0 0 3px #174b3210}.kpm-login-help{font-size:10px;color:#8a9589;line-height:1.5;margin:8px 0 0}.kpm-login-submit{width:100%;border:0;border-radius:11px;background:#174b32;color:#fff;padding:14px;margin-top:20px;font-size:13px;font-weight:700;cursor:pointer}.kpm-login-secondary{width:100%;border:1px solid #d9dfd4;border-radius:11px;background:#fff;color:#23452f;padding:12px;margin-top:9px;font-size:12px;font-weight:700;cursor:pointer}.kpm-login-legal{text-align:center;font-size:9px;color:#929b90;line-height:1.6;margin:17px 0 0}.kpm-login-error{display:none;background:#fff0ed;color:#a13f35;padding:9px 11px;border-radius:8px;font-size:11px;margin-top:12px}.kpm-login-step{font-size:10px;color:#9b7a3d;font-weight:700;letter-spacing:1px;margin:0 0 5px}.kpm-login-choices{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:14px}.kpm-login-choices button{border:1px solid #dce3d9;background:#fff;border-radius:10px;padding:12px 8px;color:#23452f;font-size:11px;font-weight:700;cursor:pointer}.kpm-login-choices button.active{background:#eaf1e9;border-color:#174b32}.kpm-login-preview-note{text-align:center;font-size:10px;color:#8b7851;margin:12px 0 0}@media(max-width:480px){.kpm-login-card{padding:24px 19px;border-radius:18px}.kpm-login-card h1{font-size:23px}}"+"#kpm-login-gate{overflow:auto}.kpm-login-card{margin:auto}#kpm-login-gate [hidden]{display:none!important}#kpm-login-gate button:disabled{opacity:.55;cursor:wait}.kpm-header-logout{background:transparent;color:inherit;border:1px solid currentColor;border-radius:7px;padding:6px 10px;font:inherit;font-size:12px;cursor:pointer}";document.head.append(style);
const gate=document.createElement("div");gate.id="kpm-login-gate";gate.setAttribute("aria-label","KPM account");document.body.append(gate);
const origin="https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev";
const sessionKey="kpm-account-session-"+role;
// Retire the legacy browser identifier; only request the device model hint when supported.
try{localStorage.removeItem("kpm-marketplace-browser-id-v1")}catch{}
let modelPromise=null;
function readModel(){
 if(!modelPromise)modelPromise=(async()=>{
  try{
   const agent=navigator.userAgentData;
   if(typeof agent?.getHighEntropyValues!=="function")return null;
   const result=await Promise.race([agent.getHighEntropyValues(["model"]),new Promise(resolve=>setTimeout(()=>resolve(null),400))]);
   return typeof result?.model==="string"?result.model.trim().slice(0,100)||null:null;
  }catch{return null;}
 })();
 return modelPromise;
}
async function loginDetails(){return {deviceModel:await readModel()};}
let mode="login",challenge=null,busy=false,session=null,expiryTimer=null,controls=null,locked=new Map(),otpTimer=null;
if(role==="admin"&&location.hash.startsWith("#invite="))history.replaceState(null,"",location.pathname+location.search);
const field=(id,label,attrs="")=>'<label class="kpm-login-field" for="kpm-'+id+'">'+label+'</label><input class="kpm-login-input" id="kpm-'+id+'" '+attrs+'>';
const q=id=>gate.querySelector("#kpm-"+id);
function lock(){if(!gate.isConnected)document.body.append(gate);for(const child of document.body.children){if(child!==gate&&!['SCRIPT','STYLE','LINK'].includes(child.tagName)){if(!locked.has(child))locked.set(child,child.inert);child.inert=true;}}}
function unlock(){for(const [node,previous] of locked)node.inert=previous;locked.clear();gate.remove();}
function say(message,success=false){const status=q("status");if(status){status.textContent=message;status.style.display="block";status.style.background=success?"#e8f4e9":"#fff0ed";status.style.color=success?"#174b32":"#a13f35";}}
const messages={INVALID_FIELDS:"Enter a valid username, email and password.",INVALID_DETAILS:"Incorrect details or verification code. Check and try again.",APPROVAL_REQUIRED:"Your partner account is awaiting KPM approval.",TRY_LATER:"Too many requests. Please wait and try again.",FORBIDDEN:"This account action is not allowed.",ACCOUNT_CONFLICT:"The username or email is already registered.",AUTH_UNAVAILABLE:"Authentication is temporarily unavailable. No verification was completed.",NOT_FOUND_OR_REVIEWED:"This request has already been reviewed."};
async function api(path,data,method="POST",token=null){
  if(data&&method==="POST"&&/^login\/(request|verify)$/.test(path))data={...data,...await loginDetails()};
  const r=await fetch(origin+"/api/auth/account/"+path,{method,headers:{...(data!==undefined?{"Content-Type":"application/json"}:{}),...(token?{Authorization:"Bearer "+token}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{}),cache:"no-store",signal:AbortSignal.timeout(20000)});
  let result={};try{result=await r.json()}catch{}
  if(!r.ok){const e=new Error(messages[result.error]||result.message||(r.status===404?"Account authentication endpoint is unavailable.":"Unable to complete the request."));e.status=r.status;throw e;}
  return result;
}
function render(message="",success=false){
  clearInterval(otpTimer);challenge=null;lock();
  const create=mode==="signup"||mode==="setup",nonlogin=mode!=="login",setup=mode==="setup";
  gate.innerHTML='<main class="kpm-login-card"><div class="kpm-login-brand">KPM<small>PRIVATE LIMITED</small></div><h1>'+({login:"Welcome back",signup:"Create your account",reset:"Reset password",setup:"Set up your staff account"}[mode])+'</h1><p class="kpm-login-sub">'+(setup?"Use your authorized staff email.":mode==="reset"&&role==="admin"?"Use your existing authenticator. If you do not have one, contact the KPM Super Admin to set a new password.":"Continue to your KPM account.")+'</p><span class="kpm-login-role">'+role.toUpperCase()+' PORTAL</span><form><section id="kpm-credentials">'+(create?field("name","Full name",'autocomplete="name" maxlength="100" required'):"")+(nonlogin?field("email","Email address",'type="email" autocomplete="email" maxlength="254" required'):"")+field("username","Username",'autocomplete="username" minlength="3" maxlength="64" required')+field("password",mode==="reset"?"New password":"Password",'type="password" autocomplete="'+(nonlogin?"new-password":"current-password")+'" minlength="12" maxlength="128" required')+(nonlogin?field("confirm","Confirm password",'type="password" autocomplete="new-password" required maxlength="128"')+'<p class="kpm-login-help">Use at least 12 characters.</p>':"")+'</section><section id="kpm-otp-section" hidden>'+field("otp","Email verification OTP",'inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" disabled')+((setup||(mode==="reset"&&role==="admin"))?field("totp","Existing authenticator code",'inputmode="numeric" pattern="[0-9]{6}" maxlength="6" disabled'):"")+'<p id="kpm-expiry" class="kpm-login-help"></p><button class="kpm-login-secondary" type="button" id="kpm-resend">Start again to request a new OTP</button></section><div id="kpm-status" class="kpm-login-error" role="status" aria-live="polite"></div><button class="kpm-login-submit" type="submit">'+(mode==="login"?"Log in":"Send OTP")+'</button></form><button class="kpm-login-secondary" id="kpm-switch" type="button">'+(mode==="login"?"Forgot password?":"Back to login")+'</button>'+(mode==="login"&&role!=="admin"?'<button class="kpm-login-secondary" id="kpm-signup" type="button">Create account</button>':"")+(mode==="login"&&role==="partner"?'<button class="kpm-login-secondary" id="kpm-setup" type="button">First-time staff setup</button>':"")+'<p class="kpm-login-legal">Never share your password or verification code.</p></main>';
  const brand=gate.querySelector(".kpm-login-brand");
  const lockup=document.createElement("picture");lockup.className="kpm-brand-lockup";
  const reduced=document.createElement("source");reduced.media="(prefers-reduced-motion: reduce)";reduced.srcset=new URL("kpm-brand-static.svg?v=1",brandBase).href;
  const logo=document.createElement("img");logo.src=new URL("kpm-brand-animated.svg?v=1",brandBase).href;logo.alt="KPM Private Limited";logo.width=1050;logo.height=370;
  lockup.append(reduced,logo);brand.replaceChildren(lockup);
  const privacyNotice=document.createElement('p');privacyNotice.className='kpm-login-sub';privacyNotice.style.fontSize='11px';privacyNotice.textContent='For account security, KPM records login attempts, IP-based approximate location, browser, reported device model and session activity. GPS, hardware serial numbers and unique browser IDs are not collected.';gate.querySelector('main').append(privacyNotice);
  if(message)say(message,success);
  const form=gate.querySelector("form"),submit=form.querySelector("[type=submit]");
  for(const [id,next] of [["switch",mode==="login"?"reset":"login"],["signup","signup"],["setup","setup"],["resend",mode]])if(q(id))q(id).onclick=()=>{if(!busy){mode=next;render();}};
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;busy=true;
    const buttons=[...gate.querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);q("status").style.display="none";
    try{
      const verifying=!!challenge,password=q("password").value;
      if(!verifying&&q("confirm")&&q("confirm").value!==password)throw new Error("Passwords do not match.");
      const payload=verifying?{challengeId:challenge,code:q("otp").value,...(q("totp")?{authenticatorCode:q("totp").value}:{})}:{role,username:q("username").value.trim(),password,...(q("email")?{email:q("email").value.trim()}:{}),...(q("name")?{name:q("name").value.trim()}:{})};
      const data=await api(mode+"/"+(verifying?"verify":"request"),payload);
      if(!verifying&&!(mode==="login"&&data.token)){
        if(typeof data.challengeId!=="string"||!Number.isFinite(data.expiresInSeconds)||data.expiresInSeconds<=0)throw new Error("Invalid server response.");
        if(data.appRequired&&!q("totp"))q("expiry").insertAdjacentHTML("beforebegin",field("totp","Authenticator code",'inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code"'));
        challenge=data.challengeId;q("credentials").hidden=true;q("credentials").querySelectorAll("input").forEach(x=>{x.disabled=true;x.value=""});q("otp-section").hidden=false;q("otp-section").querySelectorAll("input").forEach(x=>{x.disabled=false;x.required=true;});
        if(data.emailRequired===false){q("otp").disabled=true;q("otp").hidden=true;q("otp").required=false;q("otp").previousElementSibling.hidden=true;}
        submit.textContent=({login:"Verify",signup:"Verify & Sign up",reset:"Reset password",setup:"Complete setup"})[mode];say(data.emailRequired===false?"Enter your authenticator code.":data.appRequired?"Enter both email and authenticator codes.":"Your verification email was accepted for delivery.",true);
        const end=Date.now()+data.expiresInSeconds*1000;
        const tick=()=>{const remaining=Math.max(0,Math.ceil((end-Date.now())/1000));if(q("expiry"))q("expiry").textContent=remaining?"Code expires in "+Math.floor(remaining/60)+":"+String(remaining%60).padStart(2,"0"):"OTP expired. Start again.";if(!remaining){clearInterval(otpTimer);challenge=null;q("otp").disabled=true;submit.disabled=true;}};
        tick();otpTimer=setInterval(tick,1000);(q("otp").disabled?q("totp"):q("otp")).focus();return;
      }
      if(mode!=="login"){
        const note=data.approvalRequired?"Account created. Wait for KPM admin approval before logging in.":mode==="reset"?"Password updated. Log in with your new password.":"Verification completed. Log in to continue.";
        mode="login";render(note,true);return;
      }
      if(data.user?.role!==role||! /^[a-f0-9]{64}$/.test(data.token||"")||!Number.isFinite(data.expiresInSeconds)||data.expiresInSeconds<=0)throw new Error("Invalid session or portal role.");
      session={token:data.token,role,verified:verifying,expiresAt:Date.now()+data.expiresInSeconds*1000,user:data.user};try{sessionStorage.setItem(sessionKey,JSON.stringify(session))}catch{};enter();
    }catch(err){say(err.name==="TimeoutError"?"Connection timed out. Please try again.":err.message||"Unable to connect.");}finally{busy=false;buttons.forEach(b=>b.disabled=false);if(q("otp-section")&&!q("otp-section").hidden&&!challenge)submit.disabled=true;}
  };
}
function clearLocal(){document.getElementById("kpm-action-otp")?.close();session=null;try{sessionStorage.removeItem(sessionKey)}catch{};clearTimeout(expiryTimer);controls?.remove();controls=null;document.querySelectorAll(".kpm-profile-tfa").forEach(x=>x.remove());document.getElementById("kpm-security-dialog")?.remove();window.dispatchEvent(new Event("kpm-signed-out"));}
async function logout(){const token=session?.token;clearLocal();mode="login";render("Signed out.",true);if(token)try{await api("logout",undefined,"POST",token)}catch{say("Signed out on this device. The server could not confirm revocation; the session will expire.");}}
function drawQR(uri){
const modules={"./QR8bitByte":function(module,require){
var QRMode = require('./QRMode');

function QR8bitByte(data) {
	this.mode = QRMode.MODE_8BIT_BYTE;
	this.data = data;
}

QR8bitByte.prototype = {

	getLength : function() {
		return this.data.length;
	},
	
	write : function(buffer) {
		for (var i = 0; i < this.data.length; i++) {
			// not JIS ...
			buffer.put(this.data.charCodeAt(i), 8);
		}
	}
};

module.exports = QR8bitByte;

},"./QRBitBuffer":function(module,require){
function QRBitBuffer() {
	this.buffer = [];
	this.length = 0;
}

QRBitBuffer.prototype = {

	get : function(index) {
		var bufIndex = Math.floor(index / 8);
		return ( (this.buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
	},
	
	put : function(num, length) {
		for (var i = 0; i < length; i++) {
			this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
		}
	},
	
	getLengthInBits : function() {
		return this.length;
	},
	
	putBit : function(bit) {
	
		var bufIndex = Math.floor(this.length / 8);
		if (this.buffer.length <= bufIndex) {
			this.buffer.push(0);
		}
	
		if (bit) {
			this.buffer[bufIndex] |= (0x80 >>> (this.length % 8) );
		}
	
		this.length++;
	}
};

module.exports = QRBitBuffer;

},"./QRErrorCorrectLevel":function(module,require){
module.exports = {
	L : 1,
	M : 0,
	Q : 3,
	H : 2
};


},"./QRMaskPattern":function(module,require){
module.exports = {
	PATTERN000 : 0,
	PATTERN001 : 1,
	PATTERN010 : 2,
	PATTERN011 : 3,
	PATTERN100 : 4,
	PATTERN101 : 5,
	PATTERN110 : 6,
	PATTERN111 : 7
};

},"./QRMath":function(module,require){
var QRMath = {

	glog : function(n) {
	
		if (n < 1) {
			throw new Error("glog(" + n + ")");
		}
		
		return QRMath.LOG_TABLE[n];
	},
	
	gexp : function(n) {
	
		while (n < 0) {
			n += 255;
		}
	
		while (n >= 256) {
			n -= 255;
		}
	
		return QRMath.EXP_TABLE[n];
	},
	
	EXP_TABLE : new Array(256),
	
	LOG_TABLE : new Array(256)

};
	
for (var i = 0; i < 8; i++) {
	QRMath.EXP_TABLE[i] = 1 << i;
}
for (var i = 8; i < 256; i++) {
	QRMath.EXP_TABLE[i] = QRMath.EXP_TABLE[i - 4]
		^ QRMath.EXP_TABLE[i - 5]
		^ QRMath.EXP_TABLE[i - 6]
		^ QRMath.EXP_TABLE[i - 8];
}
for (var i = 0; i < 255; i++) {
	QRMath.LOG_TABLE[QRMath.EXP_TABLE[i] ] = i;
}

module.exports = QRMath;

},"./QRMode":function(module,require){
module.exports = {
    MODE_NUMBER :       1 << 0,
    MODE_ALPHA_NUM :    1 << 1,
    MODE_8BIT_BYTE :    1 << 2,
    MODE_KANJI :        1 << 3
};

},"./QRPolynomial":function(module,require){
var QRMath = require('./QRMath');

function QRPolynomial(num, shift) {
	if (num.length === undefined) {
		throw new Error(num.length + "/" + shift);
	}

	var offset = 0;

	while (offset < num.length && num[offset] === 0) {
		offset++;
	}

	this.num = new Array(num.length - offset + shift);
	for (var i = 0; i < num.length - offset; i++) {
		this.num[i] = num[i + offset];
	}
}

QRPolynomial.prototype = {

	get : function(index) {
		return this.num[index];
	},
	
	getLength : function() {
		return this.num.length;
	},
	
	multiply : function(e) {
	
		var num = new Array(this.getLength() + e.getLength() - 1);
	
		for (var i = 0; i < this.getLength(); i++) {
			for (var j = 0; j < e.getLength(); j++) {
				num[i + j] ^= QRMath.gexp(QRMath.glog(this.get(i) ) + QRMath.glog(e.get(j) ) );
			}
		}
	
		return new QRPolynomial(num, 0);
	},
	
	mod : function(e) {
	
		if (this.getLength() - e.getLength() < 0) {
			return this;
		}
	
		var ratio = QRMath.glog(this.get(0) ) - QRMath.glog(e.get(0) );
	
		var num = new Array(this.getLength() );
		
		for (var i = 0; i < this.getLength(); i++) {
			num[i] = this.get(i);
		}
		
		for (var x = 0; x < e.getLength(); x++) {
			num[x] ^= QRMath.gexp(QRMath.glog(e.get(x) ) + ratio);
		}
	
		// recursive call
		return new QRPolynomial(num, 0).mod(e);
	}
};

module.exports = QRPolynomial;

},"./QRRSBlock":function(module,require){
var QRErrorCorrectLevel = require('./QRErrorCorrectLevel');

function QRRSBlock(totalCount, dataCount) {
	this.totalCount = totalCount;
	this.dataCount  = dataCount;
}

QRRSBlock.RS_BLOCK_TABLE = [

	// L
	// M
	// Q
	// H

	// 1
	[1, 26, 19],
	[1, 26, 16],
	[1, 26, 13],
	[1, 26, 9],
	
	// 2
	[1, 44, 34],
	[1, 44, 28],
	[1, 44, 22],
	[1, 44, 16],

	// 3
	[1, 70, 55],
	[1, 70, 44],
	[2, 35, 17],
	[2, 35, 13],

	// 4		
	[1, 100, 80],
	[2, 50, 32],
	[2, 50, 24],
	[4, 25, 9],
	
	// 5
	[1, 134, 108],
	[2, 67, 43],
	[2, 33, 15, 2, 34, 16],
	[2, 33, 11, 2, 34, 12],
	
	// 6
	[2, 86, 68],
	[4, 43, 27],
	[4, 43, 19],
	[4, 43, 15],
	
	// 7		
	[2, 98, 78],
	[4, 49, 31],
	[2, 32, 14, 4, 33, 15],
	[4, 39, 13, 1, 40, 14],
	
	// 8
	[2, 121, 97],
	[2, 60, 38, 2, 61, 39],
	[4, 40, 18, 2, 41, 19],
	[4, 40, 14, 2, 41, 15],
	
	// 9
	[2, 146, 116],
	[3, 58, 36, 2, 59, 37],
	[4, 36, 16, 4, 37, 17],
	[4, 36, 12, 4, 37, 13],
	
	// 10		
	[2, 86, 68, 2, 87, 69],
	[4, 69, 43, 1, 70, 44],
	[6, 43, 19, 2, 44, 20],
	[6, 43, 15, 2, 44, 16],

	// 11
	[4, 101, 81],
	[1, 80, 50, 4, 81, 51],
	[4, 50, 22, 4, 51, 23],
	[3, 36, 12, 8, 37, 13],

	// 12
	[2, 116, 92, 2, 117, 93],
	[6, 58, 36, 2, 59, 37],
	[4, 46, 20, 6, 47, 21],
	[7, 42, 14, 4, 43, 15],

	// 13
	[4, 133, 107],
	[8, 59, 37, 1, 60, 38],
	[8, 44, 20, 4, 45, 21],
	[12, 33, 11, 4, 34, 12],

	// 14
	[3, 145, 115, 1, 146, 116],
	[4, 64, 40, 5, 65, 41],
	[11, 36, 16, 5, 37, 17],
	[11, 36, 12, 5, 37, 13],

	// 15
	[5, 109, 87, 1, 110, 88],
	[5, 65, 41, 5, 66, 42],
	[5, 54, 24, 7, 55, 25],
	[11, 36, 12],

	// 16
	[5, 122, 98, 1, 123, 99],
	[7, 73, 45, 3, 74, 46],
	[15, 43, 19, 2, 44, 20],
	[3, 45, 15, 13, 46, 16],

	// 17
	[1, 135, 107, 5, 136, 108],
	[10, 74, 46, 1, 75, 47],
	[1, 50, 22, 15, 51, 23],
	[2, 42, 14, 17, 43, 15],

	// 18
	[5, 150, 120, 1, 151, 121],
	[9, 69, 43, 4, 70, 44],
	[17, 50, 22, 1, 51, 23],
	[2, 42, 14, 19, 43, 15],

	// 19
	[3, 141, 113, 4, 142, 114],
	[3, 70, 44, 11, 71, 45],
	[17, 47, 21, 4, 48, 22],
	[9, 39, 13, 16, 40, 14],

	// 20
	[3, 135, 107, 5, 136, 108],
	[3, 67, 41, 13, 68, 42],
	[15, 54, 24, 5, 55, 25],
	[15, 43, 15, 10, 44, 16],

	// 21
	[4, 144, 116, 4, 145, 117],
	[17, 68, 42],
	[17, 50, 22, 6, 51, 23],
	[19, 46, 16, 6, 47, 17],

	// 22
	[2, 139, 111, 7, 140, 112],
	[17, 74, 46],
	[7, 54, 24, 16, 55, 25],
	[34, 37, 13],

	// 23
	[4, 151, 121, 5, 152, 122],
	[4, 75, 47, 14, 76, 48],
	[11, 54, 24, 14, 55, 25],
	[16, 45, 15, 14, 46, 16],

	// 24
	[6, 147, 117, 4, 148, 118],
	[6, 73, 45, 14, 74, 46],
	[11, 54, 24, 16, 55, 25],
	[30, 46, 16, 2, 47, 17],

	// 25
	[8, 132, 106, 4, 133, 107],
	[8, 75, 47, 13, 76, 48],
	[7, 54, 24, 22, 55, 25],
	[22, 45, 15, 13, 46, 16],

	// 26
	[10, 142, 114, 2, 143, 115],
	[19, 74, 46, 4, 75, 47],
	[28, 50, 22, 6, 51, 23],
	[33, 46, 16, 4, 47, 17],

	// 27
	[8, 152, 122, 4, 153, 123],
	[22, 73, 45, 3, 74, 46],
	[8, 53, 23, 26, 54, 24],
	[12, 45, 15, 28, 46, 16],

	// 28
	[3, 147, 117, 10, 148, 118],
	[3, 73, 45, 23, 74, 46],
	[4, 54, 24, 31, 55, 25],
	[11, 45, 15, 31, 46, 16],

	// 29
	[7, 146, 116, 7, 147, 117],
	[21, 73, 45, 7, 74, 46],
	[1, 53, 23, 37, 54, 24],
	[19, 45, 15, 26, 46, 16],

	// 30
	[5, 145, 115, 10, 146, 116],
	[19, 75, 47, 10, 76, 48],
	[15, 54, 24, 25, 55, 25],
	[23, 45, 15, 25, 46, 16],

	// 31
	[13, 145, 115, 3, 146, 116],
	[2, 74, 46, 29, 75, 47],
	[42, 54, 24, 1, 55, 25],
	[23, 45, 15, 28, 46, 16],

	// 32
	[17, 145, 115],
	[10, 74, 46, 23, 75, 47],
	[10, 54, 24, 35, 55, 25],
	[19, 45, 15, 35, 46, 16],

	// 33
	[17, 145, 115, 1, 146, 116],
	[14, 74, 46, 21, 75, 47],
	[29, 54, 24, 19, 55, 25],
	[11, 45, 15, 46, 46, 16],

	// 34
	[13, 145, 115, 6, 146, 116],
	[14, 74, 46, 23, 75, 47],
	[44, 54, 24, 7, 55, 25],
	[59, 46, 16, 1, 47, 17],

	// 35
	[12, 151, 121, 7, 152, 122],
	[12, 75, 47, 26, 76, 48],
	[39, 54, 24, 14, 55, 25],
	[22, 45, 15, 41, 46, 16],

	// 36
	[6, 151, 121, 14, 152, 122],
	[6, 75, 47, 34, 76, 48],
	[46, 54, 24, 10, 55, 25],
	[2, 45, 15, 64, 46, 16],

	// 37
	[17, 152, 122, 4, 153, 123],
	[29, 74, 46, 14, 75, 47],
	[49, 54, 24, 10, 55, 25],
	[24, 45, 15, 46, 46, 16],

	// 38
	[4, 152, 122, 18, 153, 123],
	[13, 74, 46, 32, 75, 47],
	[48, 54, 24, 14, 55, 25],
	[42, 45, 15, 32, 46, 16],

	// 39
	[20, 147, 117, 4, 148, 118],
	[40, 75, 47, 7, 76, 48],
	[43, 54, 24, 22, 55, 25],
	[10, 45, 15, 67, 46, 16],

	// 40
	[19, 148, 118, 6, 149, 119],
	[18, 75, 47, 31, 76, 48],
	[34, 54, 24, 34, 55, 25],
	[20, 45, 15, 61, 46, 16]
];

QRRSBlock.getRSBlocks = function(typeNumber, errorCorrectLevel) {
	
	var rsBlock = QRRSBlock.getRsBlockTable(typeNumber, errorCorrectLevel);
	
	if (rsBlock === undefined) {
		throw new Error("bad rs block @ typeNumber:" + typeNumber + "/errorCorrectLevel:" + errorCorrectLevel);
	}

	var length = rsBlock.length / 3;
	
	var list = [];
	
	for (var i = 0; i < length; i++) {

		var count = rsBlock[i * 3 + 0];
		var totalCount = rsBlock[i * 3 + 1];
		var dataCount  = rsBlock[i * 3 + 2];

		for (var j = 0; j < count; j++) {
			list.push(new QRRSBlock(totalCount, dataCount) );	
		}
	}
	
	return list;
};

QRRSBlock.getRsBlockTable = function(typeNumber, errorCorrectLevel) {

	switch(errorCorrectLevel) {
	case QRErrorCorrectLevel.L :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
	case QRErrorCorrectLevel.M :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
	case QRErrorCorrectLevel.Q :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
	case QRErrorCorrectLevel.H :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
	default :
		return undefined;
	}
};

module.exports = QRRSBlock;

},"./QRUtil":function(module,require){
var QRMode = require('./QRMode');
var QRPolynomial = require('./QRPolynomial');
var QRMath = require('./QRMath');
var QRMaskPattern = require('./QRMaskPattern');

var QRUtil = {

    PATTERN_POSITION_TABLE : [
        [],
        [6, 18],
        [6, 22],
        [6, 26],
        [6, 30],
        [6, 34],
        [6, 22, 38],
        [6, 24, 42],
        [6, 26, 46],
        [6, 28, 50],
        [6, 30, 54],        
        [6, 32, 58],
        [6, 34, 62],
        [6, 26, 46, 66],
        [6, 26, 48, 70],
        [6, 26, 50, 74],
        [6, 30, 54, 78],
        [6, 30, 56, 82],
        [6, 30, 58, 86],
        [6, 34, 62, 90],
        [6, 28, 50, 72, 94],
        [6, 26, 50, 74, 98],
        [6, 30, 54, 78, 102],
        [6, 28, 54, 80, 106],
        [6, 32, 58, 84, 110],
        [6, 30, 58, 86, 114],
        [6, 34, 62, 90, 118],
        [6, 26, 50, 74, 98, 122],
        [6, 30, 54, 78, 102, 126],
        [6, 26, 52, 78, 104, 130],
        [6, 30, 56, 82, 108, 134],
        [6, 34, 60, 86, 112, 138],
        [6, 30, 58, 86, 114, 142],
        [6, 34, 62, 90, 118, 146],
        [6, 30, 54, 78, 102, 126, 150],
        [6, 24, 50, 76, 102, 128, 154],
        [6, 28, 54, 80, 106, 132, 158],
        [6, 32, 58, 84, 110, 136, 162],
        [6, 26, 54, 82, 110, 138, 166],
        [6, 30, 58, 86, 114, 142, 170]
    ],

    G15 : (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0),
    G18 : (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0),
    G15_MASK : (1 << 14) | (1 << 12) | (1 << 10)    | (1 << 4) | (1 << 1),

    getBCHTypeInfo : function(data) {
        var d = data << 10;
        while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) >= 0) {
            d ^= (QRUtil.G15 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) ) );    
        }
        return ( (data << 10) | d) ^ QRUtil.G15_MASK;
    },

    getBCHTypeNumber : function(data) {
        var d = data << 12;
        while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) >= 0) {
            d ^= (QRUtil.G18 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) ) );    
        }
        return (data << 12) | d;
    },

    getBCHDigit : function(data) {

        var digit = 0;

        while (data !== 0) {
            digit++;
            data >>>= 1;
        }

        return digit;
    },

    getPatternPosition : function(typeNumber) {
        return QRUtil.PATTERN_POSITION_TABLE[typeNumber - 1];
    },

    getMask : function(maskPattern, i, j) {
        
        switch (maskPattern) {
            
        case QRMaskPattern.PATTERN000 : return (i + j) % 2 === 0;
        case QRMaskPattern.PATTERN001 : return i % 2 === 0;
        case QRMaskPattern.PATTERN010 : return j % 3 === 0;
        case QRMaskPattern.PATTERN011 : return (i + j) % 3 === 0;
        case QRMaskPattern.PATTERN100 : return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 === 0;
        case QRMaskPattern.PATTERN101 : return (i * j) % 2 + (i * j) % 3 === 0;
        case QRMaskPattern.PATTERN110 : return ( (i * j) % 2 + (i * j) % 3) % 2 === 0;
        case QRMaskPattern.PATTERN111 : return ( (i * j) % 3 + (i + j) % 2) % 2 === 0;

        default :
            throw new Error("bad maskPattern:" + maskPattern);
        }
    },

    getErrorCorrectPolynomial : function(errorCorrectLength) {

        var a = new QRPolynomial([1], 0);

        for (var i = 0; i < errorCorrectLength; i++) {
            a = a.multiply(new QRPolynomial([1, QRMath.gexp(i)], 0) );
        }

        return a;
    },

    getLengthInBits : function(mode, type) {

        if (1 <= type && type < 10) {

            // 1 - 9

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 10;
            case QRMode.MODE_ALPHA_NUM  : return 9;
            case QRMode.MODE_8BIT_BYTE  : return 8;
            case QRMode.MODE_KANJI      : return 8;
            default :
                throw new Error("mode:" + mode);
            }

        } else if (type < 27) {

            // 10 - 26

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 12;
            case QRMode.MODE_ALPHA_NUM  : return 11;
            case QRMode.MODE_8BIT_BYTE  : return 16;
            case QRMode.MODE_KANJI      : return 10;
            default :
                throw new Error("mode:" + mode);
            }

        } else if (type < 41) {

            // 27 - 40

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 14;
            case QRMode.MODE_ALPHA_NUM  : return 13;
            case QRMode.MODE_8BIT_BYTE  : return 16;
            case QRMode.MODE_KANJI      : return 12;
            default :
                throw new Error("mode:" + mode);
            }

        } else {
            throw new Error("type:" + type);
        }
    },

    getLostPoint : function(qrCode) {
        
        var moduleCount = qrCode.getModuleCount();
        var lostPoint = 0;
        var row = 0; 
        var col = 0;

        
        // LEVEL1
        
        for (row = 0; row < moduleCount; row++) {

            for (col = 0; col < moduleCount; col++) {

                var sameCount = 0;
                var dark = qrCode.isDark(row, col);

                for (var r = -1; r <= 1; r++) {

                    if (row + r < 0 || moduleCount <= row + r) {
                        continue;
                    }

                    for (var c = -1; c <= 1; c++) {

                        if (col + c < 0 || moduleCount <= col + c) {
                            continue;
                        }

                        if (r === 0 && c === 0) {
                            continue;
                        }

                        if (dark === qrCode.isDark(row + r, col + c) ) {
                            sameCount++;
                        }
                    }
                }

                if (sameCount > 5) {
                    lostPoint += (3 + sameCount - 5);
                }
            }
        }

        // LEVEL2

        for (row = 0; row < moduleCount - 1; row++) {
            for (col = 0; col < moduleCount - 1; col++) {
                var count = 0;
                if (qrCode.isDark(row,     col    ) ) count++;
                if (qrCode.isDark(row + 1, col    ) ) count++;
                if (qrCode.isDark(row,     col + 1) ) count++;
                if (qrCode.isDark(row + 1, col + 1) ) count++;
                if (count === 0 || count === 4) {
                    lostPoint += 3;
                }
            }
        }

        // LEVEL3

        for (row = 0; row < moduleCount; row++) {
            for (col = 0; col < moduleCount - 6; col++) {
                if (qrCode.isDark(row, col) && 
                        !qrCode.isDark(row, col + 1) && 
                         qrCode.isDark(row, col + 2) && 
                         qrCode.isDark(row, col + 3) && 
                         qrCode.isDark(row, col + 4) && 
                        !qrCode.isDark(row, col + 5) && 
                         qrCode.isDark(row, col + 6) ) {
                    lostPoint += 40;
                }
            }
        }

        for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount - 6; row++) {
                if (qrCode.isDark(row, col) &&
                        !qrCode.isDark(row + 1, col) &&
                         qrCode.isDark(row + 2, col) &&
                         qrCode.isDark(row + 3, col) &&
                         qrCode.isDark(row + 4, col) &&
                        !qrCode.isDark(row + 5, col) &&
                         qrCode.isDark(row + 6, col) ) {
                    lostPoint += 40;
                }
            }
        }

        // LEVEL4
        
        var darkCount = 0;

        for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount; row++) {
                if (qrCode.isDark(row, col) ) {
                    darkCount++;
                }
            }
        }
        
        var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
        lostPoint += ratio * 10;

        return lostPoint;       
    }

};

module.exports = QRUtil;

},"./index":function(module,require){
//---------------------------------------------------------------------
// QRCode for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//   http://www.opensource.org/licenses/mit-license.php
//
// The word "QR Code" is registered trademark of 
// DENSO WAVE INCORPORATED
//   http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------
// Modified to work in node for this project (and some refactoring)
//---------------------------------------------------------------------

var QR8bitByte = require('./QR8bitByte');
var QRUtil = require('./QRUtil');
var QRPolynomial = require('./QRPolynomial');
var QRRSBlock = require('./QRRSBlock');
var QRBitBuffer = require('./QRBitBuffer');

function QRCode(typeNumber, errorCorrectLevel) {
	this.typeNumber = typeNumber;
	this.errorCorrectLevel = errorCorrectLevel;
	this.modules = null;
	this.moduleCount = 0;
	this.dataCache = null;
	this.dataList = [];
}

QRCode.prototype = {
	
	addData : function(data) {
		var newData = new QR8bitByte(data);
		this.dataList.push(newData);
		this.dataCache = null;
	},
	
	isDark : function(row, col) {
		if (row < 0 || this.moduleCount <= row || col < 0 || this.moduleCount <= col) {
			throw new Error(row + "," + col);
		}
		return this.modules[row][col];
	},

	getModuleCount : function() {
		return this.moduleCount;
	},
	
	make : function() {
		// Calculate automatically typeNumber if provided is < 1
		if (this.typeNumber < 1 ){
			var typeNumber = 1;
			for (typeNumber = 1; typeNumber < 40; typeNumber++) {
				var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, this.errorCorrectLevel);

				var buffer = new QRBitBuffer();
				var totalDataCount = 0;
				for (var i = 0; i < rsBlocks.length; i++) {
					totalDataCount += rsBlocks[i].dataCount;
				}

				for (var x = 0; x < this.dataList.length; x++) {
					var data = this.dataList[x];
					buffer.put(data.mode, 4);
					buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber) );
					data.write(buffer);
				}
				if (buffer.getLengthInBits() <= totalDataCount * 8)
					break;
			}
			this.typeNumber = typeNumber;
		}
		this.makeImpl(false, this.getBestMaskPattern() );
	},
	
	makeImpl : function(test, maskPattern) {
		
		this.moduleCount = this.typeNumber * 4 + 17;
		this.modules = new Array(this.moduleCount);
		
		for (var row = 0; row < this.moduleCount; row++) {
			
			this.modules[row] = new Array(this.moduleCount);
			
			for (var col = 0; col < this.moduleCount; col++) {
				this.modules[row][col] = null;//(col + row) % 3;
			}
		}
	
		this.setupPositionProbePattern(0, 0);
		this.setupPositionProbePattern(this.moduleCount - 7, 0);
		this.setupPositionProbePattern(0, this.moduleCount - 7);
		this.setupPositionAdjustPattern();
		this.setupTimingPattern();
		this.setupTypeInfo(test, maskPattern);
		
		if (this.typeNumber >= 7) {
			this.setupTypeNumber(test);
		}
	
		if (this.dataCache === null) {
			this.dataCache = QRCode.createData(this.typeNumber, this.errorCorrectLevel, this.dataList);
		}
	
		this.mapData(this.dataCache, maskPattern);
	},

	setupPositionProbePattern : function(row, col)  {
		
		for (var r = -1; r <= 7; r++) {
			
			if (row + r <= -1 || this.moduleCount <= row + r) continue;
			
			for (var c = -1; c <= 7; c++) {
				
				if (col + c <= -1 || this.moduleCount <= col + c) continue;
				
				if ( (0 <= r && r <= 6 && (c === 0 || c === 6) ) || 
                     (0 <= c && c <= 6 && (r === 0 || r === 6) ) || 
                     (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
					this.modules[row + r][col + c] = true;
				} else {
					this.modules[row + r][col + c] = false;
				}
			}		
		}		
	},
	
	getBestMaskPattern : function() {
	
		var minLostPoint = 0;
		var pattern = 0;
	
		for (var i = 0; i < 8; i++) {
			
			this.makeImpl(true, i);
	
			var lostPoint = QRUtil.getLostPoint(this);
	
			if (i === 0 || minLostPoint >  lostPoint) {
				minLostPoint = lostPoint;
				pattern = i;
			}
		}
	
		return pattern;
	},
	
	createMovieClip : function(target_mc, instance_name, depth) {
	
		var qr_mc = target_mc.createEmptyMovieClip(instance_name, depth);
		var cs = 1;
	
		this.make();

		for (var row = 0; row < this.modules.length; row++) {
			
			var y = row * cs;
			
			for (var col = 0; col < this.modules[row].length; col++) {
	
				var x = col * cs;
				var dark = this.modules[row][col];
			
				if (dark) {
					qr_mc.beginFill(0, 100);
					qr_mc.moveTo(x, y);
					qr_mc.lineTo(x + cs, y);
					qr_mc.lineTo(x + cs, y + cs);
					qr_mc.lineTo(x, y + cs);
					qr_mc.endFill();
				}
			}
		}
		
		return qr_mc;
	},

	setupTimingPattern : function() {
		
		for (var r = 8; r < this.moduleCount - 8; r++) {
			if (this.modules[r][6] !== null) {
				continue;
			}
			this.modules[r][6] = (r % 2 === 0);
		}
	
		for (var c = 8; c < this.moduleCount - 8; c++) {
			if (this.modules[6][c] !== null) {
				continue;
			}
			this.modules[6][c] = (c % 2 === 0);
		}
	},
	
	setupPositionAdjustPattern : function() {
	
		var pos = QRUtil.getPatternPosition(this.typeNumber);
		
		for (var i = 0; i < pos.length; i++) {
		
			for (var j = 0; j < pos.length; j++) {
			
				var row = pos[i];
				var col = pos[j];
				
				if (this.modules[row][col] !== null) {
					continue;
				}
				
				for (var r = -2; r <= 2; r++) {
				
					for (var c = -2; c <= 2; c++) {
					
						if (Math.abs(r) === 2 || 
                            Math.abs(c) === 2 ||
                            (r === 0 && c === 0) ) {
							this.modules[row + r][col + c] = true;
						} else {
							this.modules[row + r][col + c] = false;
						}
					}
				}
			}
		}
	},
	
	setupTypeNumber : function(test) {
	
		var bits = QRUtil.getBCHTypeNumber(this.typeNumber);
        var mod;
	
		for (var i = 0; i < 18; i++) {
			mod = (!test && ( (bits >> i) & 1) === 1);
			this.modules[Math.floor(i / 3)][i % 3 + this.moduleCount - 8 - 3] = mod;
		}
	
		for (var x = 0; x < 18; x++) {
			mod = (!test && ( (bits >> x) & 1) === 1);
			this.modules[x % 3 + this.moduleCount - 8 - 3][Math.floor(x / 3)] = mod;
		}
	},
	
	setupTypeInfo : function(test, maskPattern) {
	
		var data = (this.errorCorrectLevel << 3) | maskPattern;
		var bits = QRUtil.getBCHTypeInfo(data);
        var mod;
	
		// vertical		
		for (var v = 0; v < 15; v++) {
	
			mod = (!test && ( (bits >> v) & 1) === 1);
	
			if (v < 6) {
				this.modules[v][8] = mod;
			} else if (v < 8) {
				this.modules[v + 1][8] = mod;
			} else {
				this.modules[this.moduleCount - 15 + v][8] = mod;
			}
		}
	
		// horizontal
		for (var h = 0; h < 15; h++) {
	
			mod = (!test && ( (bits >> h) & 1) === 1);
			
			if (h < 8) {
				this.modules[8][this.moduleCount - h - 1] = mod;
			} else if (h < 9) {
				this.modules[8][15 - h - 1 + 1] = mod;
			} else {
				this.modules[8][15 - h - 1] = mod;
			}
		}
	
		// fixed module
		this.modules[this.moduleCount - 8][8] = (!test);
	
	},
	
	mapData : function(data, maskPattern) {
		
		var inc = -1;
		var row = this.moduleCount - 1;
		var bitIndex = 7;
		var byteIndex = 0;
		
		for (var col = this.moduleCount - 1; col > 0; col -= 2) {
	
			if (col === 6) col--;
	
			while (true) {
	
				for (var c = 0; c < 2; c++) {
					
					if (this.modules[row][col - c] === null) {
						
						var dark = false;
	
						if (byteIndex < data.length) {
							dark = ( ( (data[byteIndex] >>> bitIndex) & 1) === 1);
						}
	
						var mask = QRUtil.getMask(maskPattern, row, col - c);
	
						if (mask) {
							dark = !dark;
						}
						
						this.modules[row][col - c] = dark;
						bitIndex--;
	
						if (bitIndex === -1) {
							byteIndex++;
							bitIndex = 7;
						}
					}
				}
								
				row += inc;
	
				if (row < 0 || this.moduleCount <= row) {
					row -= inc;
					inc = -inc;
					break;
				}
			}
		}
		
	}

};

QRCode.PAD0 = 0xEC;
QRCode.PAD1 = 0x11;

QRCode.createData = function(typeNumber, errorCorrectLevel, dataList) {
	
	var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectLevel);
	
	var buffer = new QRBitBuffer();
	
	for (var i = 0; i < dataList.length; i++) {
		var data = dataList[i];
		buffer.put(data.mode, 4);
		buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber) );
		data.write(buffer);
	}

	// calc num max data.
	var totalDataCount = 0;
	for (var x = 0; x < rsBlocks.length; x++) {
		totalDataCount += rsBlocks[x].dataCount;
	}

	if (buffer.getLengthInBits() > totalDataCount * 8) {
		throw new Error("code length overflow. (" + 
            buffer.getLengthInBits() + 
            ">" +  
            totalDataCount * 8 + 
            ")");
	}

	// end code
	if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
		buffer.put(0, 4);
	}

	// padding
	while (buffer.getLengthInBits() % 8 !== 0) {
		buffer.putBit(false);
	}

	// padding
	while (true) {
		
		if (buffer.getLengthInBits() >= totalDataCount * 8) {
			break;
		}
		buffer.put(QRCode.PAD0, 8);
		
		if (buffer.getLengthInBits() >= totalDataCount * 8) {
			break;
		}
		buffer.put(QRCode.PAD1, 8);
	}

	return QRCode.createBytes(buffer, rsBlocks);
};

QRCode.createBytes = function(buffer, rsBlocks) {

	var offset = 0;
	
	var maxDcCount = 0;
	var maxEcCount = 0;
	
	var dcdata = new Array(rsBlocks.length);
	var ecdata = new Array(rsBlocks.length);
	
	for (var r = 0; r < rsBlocks.length; r++) {

		var dcCount = rsBlocks[r].dataCount;
		var ecCount = rsBlocks[r].totalCount - dcCount;

		maxDcCount = Math.max(maxDcCount, dcCount);
		maxEcCount = Math.max(maxEcCount, ecCount);
		
		dcdata[r] = new Array(dcCount);
		
		for (var i = 0; i < dcdata[r].length; i++) {
			dcdata[r][i] = 0xff & buffer.buffer[i + offset];
		}
		offset += dcCount;
		
		var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
		var rawPoly = new QRPolynomial(dcdata[r], rsPoly.getLength() - 1);

		var modPoly = rawPoly.mod(rsPoly);
		ecdata[r] = new Array(rsPoly.getLength() - 1);
		for (var x = 0; x < ecdata[r].length; x++) {
            var modIndex = x + modPoly.getLength() - ecdata[r].length;
			ecdata[r][x] = (modIndex >= 0)? modPoly.get(modIndex) : 0;
		}

	}
	
	var totalCodeCount = 0;
	for (var y = 0; y < rsBlocks.length; y++) {
		totalCodeCount += rsBlocks[y].totalCount;
	}

	var data = new Array(totalCodeCount);
	var index = 0;

	for (var z = 0; z < maxDcCount; z++) {
		for (var s = 0; s < rsBlocks.length; s++) {
			if (z < dcdata[s].length) {
				data[index++] = dcdata[s][z];
			}
		}
	}

	for (var xx = 0; xx < maxEcCount; xx++) {
		for (var t = 0; t < rsBlocks.length; t++) {
			if (xx < ecdata[t].length) {
				data[index++] = ecdata[t][xx];
			}
		}
	}

	return data;

};

module.exports = QRCode;

}},cache={};
function load(id){if(!cache[id]){const m=cache[id]={exports:{}};modules[id](m,load);}return cache[id].exports;}
const QR=load('./index'),qr=new QR(-1,0);qr.addData(uri);qr.make();
const n=qr.getModuleCount(),c=document.createElement('canvas');c.width=c.height=(n+8)*6;
c.style.cssText='display:block;width:240px;max-width:100%;margin:10px auto';c.setAttribute('aria-label','Authenticator setup QR code');
const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';
for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*6,(y+4)*6,6,6);
return c;
}
async function profileTFA(host,target=null){
  if(!host)return;
  host.replaceChildren();
  const token=session?.token;
  if(!token||(target&&(!session.user.superAdmin||!target.username)))return;
  const box=document.createElement("div");
  box.className="kpm-profile-tfa";
  box.style.cssText="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:12px 0;font-size:13px";
  host.append(box);
  const status=document.createElement("span");
  status.setAttribute("role","status");status.textContent="Checking TFA…";box.append(status);
  try{
    const c=await api(target?"tfa/profile":"tfa",target||undefined,target?"POST":"GET",token);
    if(session?.token!==token||!box.isConnected)return;
    if(typeof c.app!=="boolean"||(target&&!c.targetId))throw Error("TFA unavailable");
    status.textContent="Email TFA "+(c.enabled?"on":"off")+" · Authenticator "+(c.app?"on":"off");
    function add(label,action,disabled=false){
      const b=document.createElement("button");b.type="button";b.textContent=label;b.disabled=disabled;
      b.style.cssText="border:1px solid #b6d0c2;background:#eff8f2;color:#174b32;font:600 13px Arial;border-radius:8px;padding:10px 12px;cursor:pointer";
      if(disabled){b.style.opacity=".55";b.style.cursor="default";b.title="No authenticator enrolled";}
      b.onclick=()=>security(action,label,target?{...target,targetId:c.targetId}:null,()=>profileTFA(host,target));
      box.append(b);
    }
    add(c.enabled?"Turn off email TFA":"Turn on email TFA",(target?"manage-":"email-")+(c.enabled?"off":"on"));
    if(target)add("TFA reset","reset",!c.app);
    else add(c.app?"Turn off authenticator":"Set up authenticator",c.app?"disable":"enroll");
  }catch(e){status.textContent="TFA settings unavailable.";const retry=document.createElement("button");retry.type="button";retry.textContent="Retry";retry.onclick=()=>profileTFA(host,target);box.append(retry);}
}
async function security(action,label,target,refresh){

  const token=session?.token;if(!token)return;
  const dialog=document.createElement("dialog");dialog.id="kpm-security-dialog";dialog.className="kpm-login-card";dialog.style.cssText="color:#183d2b;max-height:90vh;overflow:auto;box-sizing:border-box;margin:auto;font:14px Arial";
  dialog.innerHTML='<h2>Account security</h2><p role="status">Checking settings…</p><form hidden><div></div><button class="kpm-login-submit" type="submit">Send confirmation email</button></form><button type="button" class="kpm-login-secondary">Close</button>';
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.querySelector(".kpm-login-secondary").onclick=()=>dialog.close();dialog.showModal();
  dialog.querySelector("h2").textContent=label+(target?" · "+target.username:"");
  const status=dialog.querySelector("[role=status]"),form=dialog.querySelector("form"),fields=form.querySelector("div"),submit=form.querySelector("button");
  const numeric='inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required';
  try{
    const c=await api("tfa",undefined,"GET",token);
    if(typeof c.app!=="boolean")throw Error("Security update in progress. Try again shortly.");
    if(target&&!c.superAdmin)throw Error("Super Admin access required.");
    status.textContent=target?"Confirm this person’s identity first. "+(action==="reset"?"This removes their authenticator. ":"This changes email verification only. ")+"They will be signed out on every device.":"Confirm this change with your password and the code sent to your email. You will be signed out.";
    let pending;
    fields.innerHTML=field("confirm-pass","Your current password",'type="password" autocomplete="current-password" required')+(c.app?field("current-app","Your current authenticator code",numeric):"");
    form.hidden=false;
    form.onsubmit=async e=>{
      e.preventDefault();if(submit.disabled)return;submit.disabled=true;
      const value=id=>fields.querySelector("#kpm-"+id)?.value;
      try{
        if(!pending){

          pending=await api("tfa/request",{action,password:value("confirm-pass"),authenticatorCode:value("current-app"),...target},"POST",token);
          status.textContent=(pending.target?label+" for "+pending.target+"? ":"")+"Enter the code sent to your email within 5 minutes.";
          fields.innerHTML=field("confirm-mail","Email code",numeric);
          if(pending.uri){
            const label=document.createElement("p");label.textContent="Scan in your authenticator or enter this key manually. Keep it private.";
            const key=document.createElement("code");key.textContent=pending.secret;key.style.overflowWrap="anywhere";
            fields.append(label,key);
            fields.insertAdjacentHTML("beforeend",field("new-app","New authenticator code",numeric));
            try{key.before(drawQR(pending.uri));}catch{}
          }
          submit.textContent=action==="reset"?"Confirm reset":"Verify and save";
        }else{
          const result=await api("tfa/verify",{challengeId:pending.challengeId,code:value("confirm-mail"),authenticatorCode:value("new-app")},"POST",token);
          if(session?.token!==token)return;
          if(pending.target){form.hidden=true;refresh();status.textContent=(action==="reset"?"Authenticator reset. ":"Email TFA updated. ")+(result.notified?"Notification accepted for delivery.":"Notification failed. Contact the user directly.");return;}
          dialog.close();clearLocal();mode="login";render("Security updated. Log in again.",true);
        }
      }catch(err){status.textContent=err.message;}finally{submit.disabled=false;}
    };
  }catch(err){status.textContent=err.message;}
}
let heartbeatTimer=null,heartbeatBusy=false;
async function loginHeartbeat(){
  if(!session||document.hidden||heartbeatBusy)return;
  const current=session;heartbeatBusy=true;
  try{
    const r=await fetch(origin+'/api/auth/account/login-monitor/heartbeat',{method:'POST',headers:{Authorization:'Bearer '+current.token,'Content-Type':'application/json'},body:JSON.stringify(await loginDetails()),cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(r.status===401&&session===current){clearLocal();mode='login';render('Your session has ended. Sign in again.');}
  }catch{}finally{heartbeatBusy=false;}
}
window.addEventListener('kpm-signed-out',()=>{clearInterval(heartbeatTimer);heartbeatTimer=null;});
document.addEventListener('visibilitychange',loginHeartbeat);
window.addEventListener('online',loginHeartbeat);
function enter(){
  const access=session.user.access;
  if(role==='admin'&&access){
    const path=location.pathname.split('/admin/')[1]?.replace(/index[.]html$/,'');
    if(['products/add/','products/planned/'].includes(path)&&access.products!=='full'){location.replace('../../#products');return}
    if(path==='invoices/'&&access.invoices==='none'||path==='integrations/'&&access.integrations==='none'){
      location.replace('../');return;
    }
  }
  const child=location.pathname.match(/\/admin\/(invoices|integrations)\//)?.[1];
  if(child){
    const readOnly=access?.[child]==='view';
    document.querySelectorAll('main input,main textarea,main select,main button').forEach(n=>n.toggleAttribute('inert',readOnly));
  }
  clearInterval(heartbeatTimer);heartbeatTimer=setInterval(loginHeartbeat,25000);loginHeartbeat();
  clearInterval(otpTimer);unlock();controls?.remove();controls=document.createElement("button");controls.type="button";controls.className="kpm-header-logout";controls.textContent="Logout";controls.onclick=logout;
  const header=document.querySelector("header.top .top-right")||document.querySelector("header.top > div");
  if(header){const link=header.querySelector('a[href="login/"]');if(link)link.hidden=true;{
    header.style.flexWrap="wrap";header.style.justifyContent="flex-end";header.style.gap="8px";

  }header.append(controls);}
  profileTFA(document.getElementById("my-tfa"));
  window.dispatchEvent(new Event("kpm-signed-in"));clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>{clearLocal();mode="login";render("Session expired. Log in again.");},Math.max(0,session.expiresAt-Date.now()));
}
async function verifyAdminAction(password){
  const current=session;
  const challenge=await api("login/request",{role,username:current.user.username,password,requireEmail:true});
  if(session!==current||!challenge.challengeId||!challenge.emailRequired||challenge.appRequired)
    throw Error("Please sign in again to verify this change.");
  const dialog=document.createElement("dialog");
  dialog.id="kpm-action-otp";dialog.className="kpm-login-card";
  dialog.style.cssText="margin:auto;color:#183d2b;max-height:90vh;overflow:auto";
  dialog.innerHTML='<form><h2>Confirm this change</h2><p>Enter the six-digit code sent to your email within five minutes.</p>'+
    field("action-code","Email code",'inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required')+
    '<p role="alert"></p><button class="kpm-login-submit" type="submit">Verify and continue</button><button class="kpm-login-secondary" type="button">Cancel</button></form>';
  document.body.append(dialog);
  try{
    const verified=await new Promise((resolve,reject)=>{
      const form=dialog.querySelector("form"),input=form.querySelector("input"),submit=form.querySelector("button");
      dialog.onclose=()=>reject(Error("Verification cancelled. No changes made."));
      form.querySelector('[type=button]').onclick=()=>dialog.close();
      form.onsubmit=async e=>{
        e.preventDefault();if(submit.disabled)return;submit.disabled=true;
        try{
          const data=await api("login/verify",{challengeId:challenge.challengeId,code:input.value});
          if(!dialog.open||session!==current||data.user?.id!==current.user.id||!data.user.superAdmin||data.user.role!=="admin"||!/^[a-f0-9]{64}$/.test(data.token)){
            if(data.token)api("logout",undefined,"POST",data.token).catch(()=>{});
            reject(Error("Please sign in again."));return;
          }
          resolve(data);
        }catch(err){form.querySelector('[role=alert]').textContent=err.message;input.select();submit.disabled=false;}
      };
      dialog.showModal();input.focus();
    });
    // Keep the original local session deadline and replace the password-only token.
    session={...current,token:verified.token,verified:true,user:verified.user};
    try{sessionStorage.setItem(sessionKey,JSON.stringify(session));}catch{}
    api("logout",undefined,"POST",current.token).catch(()=>{});
  }finally{dialog.close();dialog.remove();}
}
window.KPMAuth=Object.freeze({drawQR,profileTFA,getUser:()=>session?.user||null,request:async(path,options={})=>{if(!session)throw new Error("Sign in first.");if(typeof path!=="string"||!path.startsWith("/api/")||path.includes("\\")||new URL(origin+path).origin!==origin)throw new Error("Invalid API path.");if(role==="admin"&&session.user.superAdmin&&session.verified!==true&&["POST","PATCH","DELETE"].includes(options.method)&&/^\/api\/auth\/account\/(admins|customers)(\/|$)/.test(path)){
  await verifyAdminAction(JSON.parse(options.body).password);
}
return fetch(origin+path,{...options,headers:{...options.headers,Authorization:"Bearer "+session.token}})},logout});
(async()=>{lock();try{const raw=sessionStorage.getItem(sessionKey);const saved=raw&&JSON.parse(raw);if(saved?.role===role&&saved.expiresAt>Date.now()&&/^[a-f0-9]{64}$/.test(saved.token)){gate.innerHTML='<main class="kpm-login-card">Checking your session…</main>';const data=await api("me",undefined,"GET",saved.token);if(data.user?.role===role){session={...saved,user:data.user};delete session.hostname;try{sessionStorage.setItem(sessionKey,JSON.stringify(session))}catch{};enter();return;}}}catch{}clearLocal();render();})();
})();
