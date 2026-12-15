# KPM passwordless customer authentication (preview, disabled)

KPM selected its own Cloudflare backend with email and mobile OTP; the free-plan Brevo email adapter is staged; SMS is unavailable in this configuration. The new endpoints authenticate customers only. Admin, support and business partner privileges cannot be obtained by self-registration or by using a customer session. Those apps retain their labelled preview screens until a separate invite/approval and stronger verification flow is implemented.

## API
- POST /api/auth/otp/request: JSON {channel: "email"|"sms", destination: normalized email or E.164 mobile}. Returns a challenge ID only after the configured delivery adapter accepts the request.
- POST /api/auth/otp/verify: JSON {challengeId, code}. A valid challenge may register a new customer or sign in an existing active customer. Returns an opaque 12-hour session token. Do not log or persist the token insecurely.
- GET /api/auth/me: Authorization: Bearer <token>. Rechecks the current account and customer-only role.
- POST /api/auth/logout: Authorization: Bearer <token>. Revokes the session.

OTP codes are six random digits, expire after five minutes, allow five verification attempts, and are consumed with one guarded database update. Requests are limited to three per verified contact-key and twenty per IP-key within fifteen minutes. OTP MACs use a server-held secret; session tokens are generated from 32 random bytes and stored as SHA-256 digests. The app holds its session in memory, clears it after expiry, and requests server revocation on sign out. Scheduled cleanup removes expired authentication records.

Email and phone are independently verified, not automatically linked. Account linking must verify both contacts and must not merge accounts by unverified claims. Existing privileged and suspended users are denied customer sessions. No password is requested for the customer flow; a reserved marker satisfies the legacy password_hash column without granting password login.

## Before enabling
1. Run tests using Node.js 22.13+; CI runs on Node 22 and uses a temporary SQLite database with a mock delivery adapter. The existing Cloudflare preview Worker has not yet been updated for these routes.
2. Apply migrations 0003 and 0004 only to the reviewed isolated preview D1 database, deploy the Worker with AUTH_ENABLED=false, and verify no protected operations are enabled.
3. Verify the Brevo sender and free plan. Set OTP_PROVIDER=brevo and BREVO_FROM_EMAIL to the verified address; configure BREVO_API_KEY and a cryptographically generated OTP_PEPPER as Worker secrets, never in Expo, Git or chat. The Brevo adapter accepts only email and reserves at most 250 attempts per rolling 24 hours. Use a dedicated free account for OTP to avoid sharing this quota with marketing. SMS remains unavailable with this provider. Legacy HTTPS adapter configuration remains supported for future approved providers.
4. Validate actual email delivery with approved test contacts; review rate limiting, account linking, privacy/retention, revocation and penetration test results. Enable AUTH_ENABLED only in the isolated preview after review.
5. Complete separate admin invite-only authentication with stronger verification and access checks, partner onboarding/approval, secure device credential storage if persistent sessions are needed, and server-side authorization for every sensitive route. Production remains disabled until independently reviewed.
