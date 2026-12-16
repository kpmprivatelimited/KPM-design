import { WorkerEntrypoint } from 'cloudflare:workers';
const encode=s=>new TextEncoder().encode(s);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
async function key(env){
  if(!env.AUTH_ENCRYPTION_KEY || env.AUTH_ENCRYPTION_KEY.length<32)throw Error('Missing encryption secret');
  return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encode('kpm-factor-v1:'+env.AUTH_ENCRYPTION_KEY)),'AES-GCM',false,['encrypt','decrypt']);
}
export default class Factors extends WorkerEntrypoint {
  async fetch(req){
    if(req.method!=='GET'||new URL(req.url).pathname!=='/')return new Response(null,{status:404});
    await this.env.DB.prepare('SELECT 1').first();
    return Response.json({service:'KPM Authentication',database:'Connected',mode:'Private authenticator service'},{headers:{'Cache-Control':'no-store'}});
  }
  async enroll(id,username){
    const iv=random(12),seed=random(20);
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode(id)},await key(this.env),seed);
    const bits=Array.from(seed,x=>x.toString(2).padStart(8,'0')).join('');
    const secret=bits.match(/.{5}/g).map(x=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(x,2)]).join('');
    const issuer=encodeURIComponent(this.env.TOTP_ISSUER||'KPM Private Limited');
    return {cipher:'v2:'+b64(iv)+':'+b64(encrypted),secret,uri:'otpauth://totp/'+issuer+':'+encodeURIComponent(username)+'?secret='+secret+'&issuer='+issuer+'&digits=6&period=30'};
  }
  async match(id,cipher,code){
    const [,iv,ct]=cipher.split(':');
    const seed=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:encode(id)},await key(this.env),decode(ct));
    const step=Math.floor(Date.now()/30000);
    let found=-1;
    for(const n of [step-1,step,step+1])if(await totp(seed,n)===code)found=n;
    return found;
  }
  async notify(email,action){
    const change=action==='manage-on'?'turned on email TFA':action==='manage-off'?'turned off email TFA':'reset your authenticator';

    const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{'api-key':this.env.BREVO_API_KEY,'content-type':'application/json'},
      body:JSON.stringify({sender:{email:this.env.BREVO_SENDER_EMAIL,name:this.env.BREVO_SENDER_NAME},to:[{email}],subject:'KPM profile verification changed',textContent:'The KPM Super Admin '+change+' and signed out your devices. Review your TFA settings in your profile. If unexpected, contact KPM immediately.'})});
    return r.status===201;
  }
}
export async function totp(seed,step){const num=new ArrayBuffer(8);new DataView(num).setBigUint64(0,BigInt(step));const key=await crypto.subtle.importKey("raw",seed,{name:"HMAC",hash:"SHA-1"},false,["sign"]);const bytes=new Uint8Array(await crypto.subtle.sign("HMAC",key,num));const o=bytes[bytes.length-1]&15;return String((new DataView(bytes.buffer).getUint32(o)&0x7fffffff)%1000000).padStart(6,"0");}
