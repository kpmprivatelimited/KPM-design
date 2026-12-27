import {test} from 'node:test';
import assert from 'node:assert/strict';
import {otpEmail} from '../account-auth/otp-email.js';

test('KPM verification email is HTML and plain text with a contiguous six-digit OTP, correct lifetime and purpose',()=>{
 const purposes={login:'Sign-in verification',signup:'Verify your email address',setup:'Verify your account setup',reset:'Password reset verification',factor:'Security settings verification'};
 for(const [purpose,heading] of Object.entries(purposes)){
  const mail=otpEmail('012345',{purpose,createdAt:0,expiresInSeconds:300});
  for(const content of [mail.textContent,mail.htmlContent]){
   assert.ok(content.includes(heading));assert.ok(content.includes('012345'));assert.ok(content.includes('5 minutes'));
   assert.ok(content.includes('1970-01-01 00:00:00 UTC'));assert.ok(content.includes('Never share'));assert.ok(content.includes('KPM Private Limited'));
  }
  assert.match(mail.htmlContent,/<table role="presentation"/);
  assert.match(mail.htmlContent,/viewport/);
  assert.doesNotMatch(mail.htmlContent,/<script|<img|https?:\/\//i);
  assert.doesNotMatch(mail.subject,/012345/);
 }
});
test('OTP input must be exactly six digits; unrecognized purpose cannot inject HTML',()=>{
 assert.throws(()=>otpEmail('<img>'));
 const mail=otpEmail('012345',{purpose:'<img src=x>',createdAt:0,expiresInSeconds:61});
 assert.doesNotMatch(mail.htmlContent,/<img/);
 assert.match(mail.htmlContent,/Sign-in verification/);
 assert.match(mail.textContent,/61 seconds/);
});
