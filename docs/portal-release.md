# KPM portal release

## Release order

1. Confirm the marketplace target. The website uses the Worker and database named `kpm-marketplace-api-preview` and `kpm-marketplace-preview`. The support Worker uses a separate database. Keep each database separate.
2. The portal schema was added and checked on `kpm-marketplace-preview` on 20 December 2026. On another marketplace database, run `backend/migrations/0007_portals.sql` before merging. Existing manual UPI claim tables and triggers are preserved. Confirm the two payment tables, the decision trigger, the cancellation guard and the four portal tables are present. The migration contains no sample records or row deletions.
3. Review the existing terms, privacy and shipping drafts and choose charges, tax treatment, return eligibility, record retention, recording notices and settlement rules before accepting customer orders.
4. After the pull request checks pass, merge and check GitHub Pages, Deploy KPM Marketplace API and Deploy KPM Support API individually. The two Worker workflows require the GitHub Cloudflare deployment secret. Check the Pages origin and the Worker service bindings. Do not commit Wrangler production files or credentials.
5. Run a controlled acceptance test with dedicated accounts. Confirm Brevo delivery, that an approved partner sees only its own inventory, and that customer details are scoped to the correct administrator. Verify upload and retrieval in the restricted Google Drive folder and make a relay call across separate networks. Test reference verification against the bank statement before marking receipts verified. Do not submit a test payment to a live merchant.

## Operating limits

- Checkout sends a request, reserves available stock and uses server prices. The amount covers products only. Delivery and packaging fees, tax calculation, coupons and courier booking are not automated.
- Manual UPI references are reviewed by an administrator. A refund entry records a full refund already paid separately. KPM never transfers funds from this form. Invoice templates are manual print/export tools. No automatic tax invoice or invoice email is issued.
- Approved partners can update stock, submit products and text announcements, and read their own statements. Document collection, commission calculation and payouts are separate. Campaign announcements do not adjust prices.
- KPM Care displays available records. Historical call times include ringing. The hold announcement uses speech synthesis on the caller's device. Older missing audit events cannot be reconstructed.
- Loyalty balances use manual Super Admin adjustments. Authenticated account and login monitor permissions are separate from support permissions. Meta messaging and third-party integration screens still require provider setup and server-side delivery work.
- The release does not purge stored identities, existing archived products, conversations, payments or test fixtures. Test fixtures are restricted to the automated test suite.
