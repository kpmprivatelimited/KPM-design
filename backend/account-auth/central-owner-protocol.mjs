// Runtime-neutral Web Crypto. Secrets are supplied by server bindings only.
const enc=new TextEncoder(),dec=new TextDecoder();
export const opaque=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export const rand=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const bytes=s=>Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16));
export const sha=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const b64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64url=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
export const pkce=async v=>b64url(await crypto.subtle.digest('SHA-256',enc.encode(v)));
export const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0};
export const canonical=(kind,payload)=>JSON.stringify([kind,...Object.keys(payload).sort().map(k=>[k,payload[k]])]);
export async function mac(key,kind,payload){
 if(!opaque(key))throw Error('Unavailable');
 const k=await crypto.subtle.importKey('raw',bytes(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',k,enc.encode(canonical(kind,payload))));
}
export async function verifyMac(key,kind,payload,sig){
 if(!opaque(key)||!opaque(sig))return false;
 const k=await crypto.subtle.importKey('raw',bytes(key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 return crypto.subtle.verify('HMAC',k,bytes(sig),enc.encode(canonical(kind,payload)));
}
export async function seal(key,data,aad){
 if(!opaque(key))throw Error('Unavailable');
 const k=await crypto.subtle.importKey('raw',bytes(key),'AES-GCM',false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const c=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(aad)},k,enc.encode(JSON.stringify(data)));
 return b64url(iv)+'.'+b64url(c);
}
export async function unseal(key,sealed,aad){
 if(!opaque(key)||typeof sealed!=='string'||sealed.length>32768)throw Error('Unavailable');
 const [iv,c,...rest]=sealed.split('.');if(rest.length||!iv||!c)throw Error('Unavailable');
 const k=await crypto.subtle.importKey('raw',bytes(key),'AES-GCM',false,['decrypt']);
 return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64url(iv),additionalData:enc.encode(aad)},k,unb64url(c))));
}
export const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export const centralHost='https://kpm-central-super-admin-pilot.kpmprivatelimited.workers.dev';
export const callback=centralHost+'/verify-owner/callback';
export const client='kpm-central-owner-verification-v1';
export const products=['commerce','crm','healthcare'];
export function validRequest(a,now,product){
 return exact(a,['client','product','state','nonce','challenge','method','redirect','issued','expires'])&&a.client===client&&a.product===product&&products.includes(product)&&opaque(a.state)&&opaque(a.nonce)&&typeof a.challenge==='string'&&/^[A-Za-z0-9_-]{43}$/.test(a.challenge)&&a.method==='S256'&&a.redirect===callback&&Number.isSafeInteger(a.issued)&&Number.isSafeInteger(a.expires)&&a.issued<=now+5&&a.expires>now&&a.expires-a.issued===120&&now-a.issued<=120;
}
export function validRedeem(p,now,product){
 return exact(p,['product','code','state','nonce','verifier','redirect','client','issued','requestId'])&&p.product===product&&opaque(p.code)&&opaque(p.state)&&opaque(p.nonce)&&opaque(p.verifier)&&p.redirect===callback&&p.client===client&&Number.isSafeInteger(p.issued)&&Math.abs(now-p.issued)<=15&&opaque(p.requestId);
}
export const now=()=>Math.floor(Date.now()/1000);
export async function readJson(req,max=8192){
 const reader=req.body?.getReader();if(!reader)throw Error('Unavailable');
 let n=0,out='';const d=new TextDecoder();while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw Error('Unavailable')}out+=d.decode(value,{stream:true})}out+=d.decode();return JSON.parse(out);
}
export const json=(o,status=200,h={})=>Response.json(o,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',...h}});

// Explicit bounded window, no future auto-enable or indefinite handoff.
export function inWindow(env,prefix,t){const a=env?.[prefix+'_OPENED_AT'],b=env?.[prefix+'_EXPIRES_AT'];if(typeof a!=='string'||typeof b!=='string'||!/^\d{1,12}$/.test(a)||!/^\d{1,12}$/.test(b))return false;const start=Number(a),end=Number(b);return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start<=t&&end>t&&end-start<=900;}
