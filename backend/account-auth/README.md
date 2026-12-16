# KPM portal security

The marketplace Worker serves the account routes. Apply security.sql after the existing account migrations on the marketplace database. Keep OTP_PEPPER unchanged. Deploy kpm-auth.js as the default module of the separate kpm-auth service with AUTH_ENCRYPTION_KEY, TOTP_ISSUER and Brevo sender settings. Preserve the AUTH service binding and enable nodejs_compat on the marketplace Worker. The marketplace retains its existing Brevo configuration and credential records. Keep both services and the portal script in sync.

Run node test.mjs with Node 24. schema.sql is a minimal local test fixture only. The original test-account-auth.mjs describes the older policy and requires updates.

Existing users verify email once when no verification record exists. Administrators default to email verification on every login. All roles can change email and app verification independently in their profile. For admin management or customer deletion with both factors off, sign in with the privileged verification box selected. Only the Super Admin may reset another account from the selected profile or admin row and manage that user’s email TFA. Validate the person's identity independently first. No recovery codes or self-reset endpoint. A lost Super Admin device requires independent manual identity verification by the service owner.

Rollback must preserve factor enforcement. Do not revert to a pre-enrollment login implementation after users enroll.
