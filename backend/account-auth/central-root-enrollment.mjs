// ADDITIVE private RPC proof; deploy only after separately authorized native release.
// This mints no grants, sessions, tokens or accounts.
export const ENROLL_ROOT_SQL=`SELECT u.id AS subject, s.mfa_verified_at AS mfaAt, s.expires_at AS expiresAt
FROM commerce_staff_sessions s JOIN users u ON u.id=s.user_id
JOIN account_super_admin sa ON sa.user_id=u.id AND sa.singleton=1
JOIN account_credentials ac ON ac.user_id=u.id
WHERE s.token_hash=? AND u.status='active' AND s.role='admin'
AND s.revoked_at IS NULL AND s.expires_at>?
AND s.mfa_verified_at>? AND s.mfa_verified_at<=?
AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code='admin')
AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code<>'admin')`;
export async function enrollmentNativeRoot(env,input,now=Math.floor(Date.now()/1000)){
 if(env.CENTRAL_ROOT_ENROLLMENT_ENABLED!=='true'||env.AUTH_ENABLED!=='true'||env.STAFF_AUTH_ENABLED!=='true'||!env.DB)return null;
 const {token,nonce,audience}=input||{};
 if(!['commerce','crm'].includes(audience)||typeof nonce!=='string'||typeof token!=='string'||!/^([0-9a-f]{64})$/.test(nonce)||!/^([0-9a-f]{64})$/.test(token))return null;
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');
 const row=await env.DB.prepare(ENROLL_ROOT_SQL).bind(digest,now,now-300,now).first();
 if(typeof row?.subject!=='string'||!row.subject||!Number.isSafeInteger(row.expiresAt)||!Number.isSafeInteger(row.mfaAt)||row.expiresAt<=now||row.mfaAt<=now-300||row.mfaAt>now)return null;
 return {subject:row.subject,issuer:'kpm-marketplace-native',audience,nonce,companyRoot:true,active:true,mfaAt:row.mfaAt,expiresAt:row.expiresAt};
}
