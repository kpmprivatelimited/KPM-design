# KPM portal authentication and integration notes

## Existing sign-in contract discovered in KPM-design

The current portal login script is assets/kpm-login.js. It:
- Uses the KPM account API origin https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev.
- Calls GET /api/auth/account/me with Authorization: Bearer <session-token> to validate a restored session.
- Stores role-specific sessions in sessionStorage under kpm-account-session-customer, kpm-account-session-partner and kpm-account-session-admin.
- Exposes window.KPMAuth.getUser() and window.KPMAuth.request(), but request() deliberately restricts requests to the existing account API origin.

The support Worker therefore supports server-side token introspection against that same account API through KPM_AUTH_API_ORIGIN. It does not trust role values supplied by the browser. The worker maps the verified user ID and role into the support database.

## Browser integration contract

After the support Worker is deployed, add a single public configuration value for its HTTPS base URL. The support client must:
1. Read the active role from the current portal route, not from user-editable form data.
2. Read the existing role-specific session from sessionStorage and take its token.
3. Send Authorization: Bearer <token> to the support Worker.
4. Never store the bearer token in localStorage, URLs, logs, analytics or chat messages.
5. Treat 401 as a signed-out session and 403 as an authorization failure.
6. Render messages with textContent, not innerHTML.
7. Limit message size and attachment type/size in the browser, while enforcing the same limits server-side.

The current KPMAuth.request() cannot call a different Worker origin by design; do not weaken that origin restriction. A dedicated support client should call the configured support Worker URL directly with the existing session token.

## Portal placement plan

- Storefront: support launcher available to visitors and signed-in customers.
- Customer portal: show the customer's conversations and start/resume chat.
- Partner portal: partner-to-KPM support conversations; partners must not see customer or other partner threads.
- Admin portal: staff inbox, conversation details, assignment, status changes and ticket conversion. Super Admin controls staff assignment and support settings.

## Access-control requirements

- Customers and partners can read only conversations in which they are participants.
- Agents/admins can access the support inbox according to their role.
- Partner and customer roles cannot assign conversations or convert tickets.
- Only verified staff accounts may be assigned as agents.
- Every assignment, status change, ticket conversion and recording-consent action should be audit logged.
- Do not grant the partner portal access to admin inbox endpoints.

## Features still requiring separate implementation

The current branch is backend foundation only. Portal UI wiring, real-time chat delivery, WebRTC peer negotiation, missed-call detection, attachment upload through R2, email notifications, offline queue delivery, configurable auto-assignment, video UI, PSTN provider integration and recording infrastructure are not yet complete. Recording must remain unavailable until both participants consent and a compliant recording service is configured.
