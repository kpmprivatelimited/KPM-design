import {opaque,rand,sha,pkce,verifyMac,mac,exact,validRequest,validRedeem,now,readJson,json,callback,inWindow} from './central-owner-protocol.mjs';
export const ROOT_BY_HASH=`SELECT u.id AS subject,s.mfa_verified_at AS mfaAt,s.expires_at AS expiresAt
FROM commerce_staff_sessions s JOIN users u ON u.id=s.user_id
JOIN account_super_admin sa ON sa.user_id=u.id AND sa.singleton=1
JOIN account_credentials ac ON ac.user_id=u.id
WHERE s.token_hash=? AND u.status='active' AND s.role='admin'
AND s.revoked_at IS NULL AND s.expires_at>?
AND s.mfa_verified_at>? AND s.mfa_verified_at<=?
AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code='admin')
AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code<>'admin')`;
const denied=()=>json({error:'VERIFICATION_UNAVAILABLE'},403);
const ready=(e,t)=>inWindow(e,'CENTRAL_OWNER_HANDOFF',t)&&e?.CENTRAL_ROOT_ENROLLMENT_ENABLED==='true'&&e.AUTH_ENABLED==='true'&&e.STAFF_AUTH_ENABLED==='true'&&e.DB&&opaque(e.CENTRAL_OWNER_REQUEST_KEY)&&opaque(e.CENTRAL_OWNER_REDEEM_KEY);
const root=async (db,hash,t)=>{const p=await db.prepare(ROOT_BY_HASH).bind(hash,t,t-300,t).first();return typeof p?.subject==='string'&&p.subject&&Number.isSafeInteger(p.mfaAt)&&p.mfaAt>t-300&&p.mfaAt<=t&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt>t?p:null};
const cleanup=async(db,t)=>db.batch([db.prepare('DELETE FROM central_owner_native_code WHERE expires_at<=?').bind(t),db.prepare('DELETE FROM central_owner_used_state WHERE expires_at<=?').bind(t)]);
// Native portal action: existing native bearer goes only to its already trusted
// native account API, never to the central host. No other origins permitted.
export async function authorizeMarketplace(req,env,clock=now){
 if(!ready(env,clock()))return json({error:'VERIFICATION_UNAVAILABLE'},503);
 const origin=req.headers.get('origin');
 if(!env.ALLOWED_ORIGIN||origin!==env.ALLOWED_ORIGIN||req.method!=='POST'||new URL(req.url).pathname!=='/api/auth/account/central-owner/authorize')return denied();
 const cors={'access-control-allow-origin':origin,'vary':'Origin'};
 try{
  const bearer=/^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization')||'')?.[1];
  if(!bearer)return denied();
  const b=await readJson(req),t=clock();
  if(!exact(b,['consent','request','signature'])||b.consent!==true||!['commerce','crm'].includes(b.request?.product)||!validRequest(b.request,t,b.request.product)||!await verifyMac(env.CENTRAL_OWNER_REQUEST_KEY,'native-request-v1',b.request,b.signature))return denied();
  const p=b.request,sessionHash=await sha(bearer),proof=await root(env.DB,sessionHash,t);
  if(!proof)return denied();
  await cleanup(env.DB,t);
  const code=rand(),stateHash=await sha(p.state),codeHash=await sha(code),expiry=Math.min(t+30,p.expires,proof.expiresAt);
  // Batch atomic: state replay marker remains until original request expiry.
  await env.DB.batch([env.DB.prepare('INSERT INTO central_owner_used_state(state_hash,expires_at) VALUES(?,?)').bind(stateHash,p.expires),env.DB.prepare('INSERT INTO central_owner_native_code(code_hash,state_hash,nonce_hash,challenge,product,subject,native_session_hash,expires_at) VALUES(?,?,?,?,?,?,?,?)').bind(codeHash,stateHash,await sha(p.nonce),p.challenge,p.product,proof.subject,sessionHash,expiry)]);
  return json({code,state:p.state,redirect:callback},200,cors);
 }catch{return denied()}
}
// Named service-binding only; no public redemption route. Extra server MAC
// protects against another Worker attaching a binding without the secret.
export async function redeemMarketplace(envelope,env,clock=now){
 if(!ready(env,clock()))return null;
 try{
  const t=clock(),p=envelope?.payload;
  if(!exact(envelope,['payload','signature'])||!['commerce','crm'].includes(p?.product)||!validRedeem(p,t,p.product)||!await verifyMac(env.CENTRAL_OWNER_REDEEM_KEY,'native-redeem-v1',p,envelope.signature))return null;
  const challenge=await pkce(p.verifier);
  const item=await env.DB.prepare('DELETE FROM central_owner_native_code WHERE code_hash=? AND state_hash=? AND nonce_hash=? AND challenge=? AND product=? AND expires_at>? RETURNING subject,native_session_hash,expires_at').bind(await sha(p.code),await sha(p.state),await sha(p.nonce),challenge,p.product,t).first();
  if(!item)return null;
  const at=clock(),proof=await root(env.DB,item.native_session_hash,at);
  if(!proof||item.expires_at<=at||proof.subject!==item.subject)return null;
  const receipt={product:p.product,subject:proof.subject,issuer:'kpm-marketplace-native',companyRoot:true,active:true,mfaAt:proof.mfaAt,expiresAt:proof.expiresAt,state:p.state,nonce:p.nonce,requestId:p.requestId};
  return {payload:receipt,signature:await mac(env.CENTRAL_OWNER_REDEEM_KEY,'native-proof-v1',receipt)};
 }catch{return null}
}
