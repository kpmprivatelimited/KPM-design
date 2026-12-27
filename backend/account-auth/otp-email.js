// A dependency-free transactional template shared by the legacy and current Workers.
// No tracking images, remote assets, or user-supplied HTML.
const purposes = Object.freeze({
 login: ['Sign-in verification', 'A sign-in to your KPM account requires verification.'],
 signup: ['Verify your email address', 'You requested to create a KPM account. Verify your email address to continue.'],
 setup: ['Verify your account setup', 'You requested to set up your KPM account. Verify your email address to continue.'],
 reset: ['Password reset verification', 'You requested to reset the password for your KPM account.'],
 factor: ['Security settings verification', 'You requested a change to KPM account security settings.']
});
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

export function otpEmail(code, {purpose='login', createdAt=Math.floor(Date.now()/1000), expiresInSeconds=300}={}) {
 if(typeof code!=='string'||!/^\d{6}$/.test(code)) throw new Error('Invalid verification code');
 const [heading,intro] = Object.hasOwn(purposes,purpose)?purposes[purpose]:purposes.login;
 const expiry = expiresInSeconds%60===0 ? expiresInSeconds/60+' minute'+(expiresInSeconds===60?'':'s') : expiresInSeconds+' seconds';
 const time = new Date(createdAt*1000).toISOString().replace('T',' ').replace(/\.\d{3}Z$/,' UTC');
 const subject='Your KPM verification code';
 const instructions='Enter this one-time code on the KPM verification screen to continue.';
 const safety='Never share this code with anyone, including KPM staff. If you did not request it, do not use the code; you can safely ignore this email.';
 const textContent=[heading,intro,instructions,'Your verification code: '+code,'Expires in '+expiry+'.','Request details: '+heading+' | '+time,safety,'Why am I receiving this email? A verification request was made for your KPM account. This automated message helps protect your account.','KPM Private Limited','Quality • Trust • Growth'].join('\n\n');
 const htmlContent=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#eef4ef;color:#183426;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Verify your KPM account securely. This one-time code expires in ${escapeHtml(expiry)}.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#eef4ef" style="background:#eef4ef;"><tr><td align="center" style="padding:24px 12px;">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #dbe6dc;border-radius:12px;border-collapse:separate;overflow:hidden;">
<tr><td bgcolor="#246b43" style="height:6px;line-height:6px;font-size:1px;background:#246b43;">&nbsp;</td></tr>
<tr><td style="padding:28px 24px 20px;">
<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#246b43" style="background:#246b43;color:#ffffff;font-size:20px;font-weight:bold;letter-spacing:1px;padding:11px 14px;border-radius:8px;">KPM</td><td style="padding-left:12px;color:#183426;font-size:15px;font-weight:bold;line-height:20px;">PRIVATE LIMITED<br><span style="font-size:11px;font-weight:normal;color:#536759;">Quality &bull; Trust &bull; Growth</span></td></tr></table>
</td></tr>
<tr><td style="padding:0 24px 24px;">
<p style="margin:0 0 8px;color:#246b43;font-size:12px;letter-spacing:1px;font-weight:bold;">ACCOUNT SECURITY</p>
<h1 style="margin:0 0 16px;font-size:26px;line-height:33px;color:#183426;">${escapeHtml(heading)}</h1>
<p style="margin:0 0 12px;font-size:16px;line-height:24px;color:#344c3e;">${escapeHtml(intro)}</p>
<p style="margin:0 0 20px;font-size:16px;line-height:24px;color:#344c3e;">${escapeHtml(instructions)}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#eaf5ec" style="background:#eaf5ec;border:1px solid #cbe2d0;border-radius:8px;"><tr><td align="center" style="padding:20px 8px 22px;">
<p style="margin:0 0 10px;font-size:13px;font-weight:bold;color:#245d3d;">Your verification code</p>
<p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-weight:bold;font-size:36px;line-height:45px;letter-spacing:6px;color:#183426;">${escapeHtml(code)}</p>
<p style="margin:0;font-size:13px;line-height:19px;color:#344c3e;">Expires in <strong>${escapeHtml(expiry)}</strong></p>
</td></tr></table>
<h2 style="margin:24px 0 8px;font-size:17px;line-height:23px;color:#183426;">Request details</h2>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="font-size:14px;line-height:21px;color:#344c3e;">
<tr><td style="padding:4px 12px 4px 0;color:#536759;">Activity</td><td style="padding:4px 0;font-weight:bold;">${escapeHtml(heading)}</td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#536759;">Time</td><td style="padding:4px 0;">${escapeHtml(time)}</td></tr></table>
<p style="margin:20px 0 0;padding:14px;background:#f6f3e8;border-radius:6px;color:#4a4124;font-size:14px;line-height:21px;"><strong>Keep your account safe.</strong><br>${escapeHtml(safety)}</p>
<h2 style="margin:24px 0 8px;font-size:17px;line-height:23px;color:#183426;">Why am I receiving this email?</h2>
<p style="margin:0;font-size:14px;line-height:21px;color:#344c3e;">A verification request was made for your KPM account. This automated message helps protect your account.</p>
</td></tr><tr><td bgcolor="#f5f8f5" style="padding:18px 24px;border-top:1px solid #dbe6dc;background:#f5f8f5;color:#536759;font-size:12px;line-height:19px;">KPM Private Limited &bull; Account security<br>This is an automated notification.</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
 return {subject,textContent,htmlContent};
}
