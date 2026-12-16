# KPM Support backend package

This is a deployment foundation, not a live service. It does not change the storefront or any portal.

## Contents
- schema.sql: D1 schema for users, conversations, participants, messages, tickets, calls, recording-consent state, notification outbox, settings and audit logs.
- src/index.js: Worker API with bearer-token validation, role checks, conversation creation, message history/send, staff assignment, ticket conversion and call-session creation.
- wrangler.toml: Worker and D1 binding template.

## Deployment
1. Create a Cloudflare D1 database named kpm-support.
2. Replace the placeholder database_id in wrangler.toml with its real ID.
3. Apply the schema: wrangler d1 execute kpm-support --remote --file=./schema.sql
4. The Worker is configured to verify existing KPM portal sessions by calling the current account API endpoint /api/auth/account/me. Confirm that endpoint is available from the Worker and returns user.id, user.role and user details. The configured origin is the one currently used by assets/kpm-login.js; change it if KPM authentication is moved to another host.
5. Deploy from this directory using wrangler deploy and verify /health.
6. The current foundation permits cross-origin requests using bearer tokens (not cookies). Before public production, narrow CORS to the exact KPM storefront, customer, partner and admin portal origins. Never enable wildcard credentialed requests.
7. Connect the portal UI to this API using the existing role-specific session token from sessionStorage (kpm-account-session-customer, kpm-account-session-partner or kpm-account-session-admin). Never trust a role sent in request JSON. If account API introspection is unavailable, configure SUPPORT_JWT_SECRET and issue short-lived HS256 tokens containing sub, role and exp.

## Endpoints
- GET /health
- POST and GET /api/support/conversations
- GET and POST /api/support/conversations/:id/messages
- PATCH /api/support/conversations/:id/assign (staff)
- POST /api/support/conversations/:id/ticket (staff)
- POST /api/support/calls
- POST /api/support/calls/:id/recording-consent

## Still required before public launch
The current frontend preview is not yet connected. Portal UI integration, WebSocket/WebRTC offer-answer and ICE exchange, ringing/answer/decline/missed-call handling, TURN configuration, attachment storage (R2), email delivery, offline message delivery, welcome-message UI, and automated assignment remain to be implemented and tested. This Worker creates call records but does not itself establish a peer-to-peer call.

Recording is not implemented. Consent state can be stored, but recording must remain disabled until all participants explicitly consent and a compliant media-recording service, disclosure, retention and access policy are configured. Incoming/outgoing telephone/PSTN calling requires a separate telephony provider and is not included. Do not describe these features as operational yet.

Before production: add rate limiting, abuse protection, file scanning, retention controls, security review and cross-role access tests.
