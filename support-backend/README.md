# KPM support staging

The Worker and D1 database use the name kpm-support-staging. Public Worker routes and preview URLs are disabled. The workflow validates changes without deploying or migrating production. Keep the production kpm-support database separate.

## Validation

Use Node 24 at the repository root.

```sh
node support-backend/test.mjs
node --check assets/kpm-support.js
npm install --no-save --no-package-lock playwright
npx playwright install --with-deps chromium
node support-backend/browser-test.cjs
```

The backend tests use an in-memory SQLite adapter and simulated KPM identities. The Chromium checks use mocked responses on the staging origin. Neither uses real credentials or a production database.

## Release gates

- Serve the three portal builds on an access-controlled staging origin. The Worker currently serves API routes only. Confirm the KPM account service permits this exact origin and use separate test identities.
- Exercise the Super Admin grant and revoke flow with real sessions. Check conversation isolation, network retries, agent reassignment and logout during active calls.
- Verify voice in both directions on two devices. Configure TURN before testing across networks. Recording is unavailable. Consent state alone does not record audio.
- Add upload scanning, storage limits and deletion, external notification delivery, abuse limits and a scheduled purge of expired signalling data. Signalling is currently cleaned on subsequent call requests and call termination.
- Reconcile PR 27 and PR 40 edits to assets/kpm-support.js before merging. PR 27 marketplace service records and PR 40 support records have separate schemas. Do not assume they are interchangeable.
- Review production authentication, CORS, secrets, data retention, backups and rollback before enabling any production route.
