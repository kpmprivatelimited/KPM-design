# Optional YouPI checkout for controlled testing

KPM uses manual UPI by default. Customers open My orders after acceptance, pay once and submit a reference. An administrator checks the bank credit before verifying payment. The hosted option is off by default and never marks an order paid.

[YouPI-PG's security audit](https://github.com/youpi-pg/YouPI-PG/blob/main/SECURITY_AUDIT.md) classifies the project as experimental. Keep this integration in a test environment with synthetic orders and a separate database.

## Try the online sandbox

Open [KPM YouPI sandbox](https://kpm-youpi-sandbox.kpmprivatelimited.workers.dev/) on your phone or computer. No sign-in or installation is required.

1. Select **Create ₹5 test checkout**.
2. Select **Submit test reference**. The app generates the reference and displays **Pending review**.
3. Select **Repeat notification**. **Checks passed** means one pending record remains.
4. Use **Start over** or **Clear test** to delete this test session.

This public demo uses the pinned YouPI session repository, manual UTR transition, webhook payload generator and signature helper. It delivers the notification internally to an isolated copy of KPM's webhook verifier. The web UI is KPM's own. The demo does not run YouPI's full Node server or connect to a real merchant. It cannot collect money, take an actual UTR, verify a payment or release a shipment. The full API check below exercises the Node server separately.

Only the **LAB** SQLite Durable Object is bound to the sandbox Worker. A random ID in the browser links to one synthetic order. Sessions expire after 24 hours, with hourly cleanup. A shared cap of 120 new test orders per UTC day limits writes. Cloudflare account quotas also apply.

### Maintainers

The sandbox deploys separately from the marketplace. From `backend/sandbox/online` on Linux with Node 24, prepare a private bundle as follows.

```bash
tmp=$(mktemp -d)
git init -q "$tmp/youpi"
git -C "$tmp/youpi" fetch --depth=1 https://github.com/youpi-pg/YouPI-PG.git 405327c27d78ae9d0dccdb1e2d2426cefc359477
git -C "$tmp/youpi" checkout --detach FETCH_HEAD
npm install --prefix "$tmp/tools" --no-audit --no-fund --ignore-scripts esbuild@0.28.2
node build.mjs "$tmp/youpi" "$tmp/tools" dist/worker.mjs
node check.mjs dist/worker.mjs
```

After tests pass, use the included Wrangler configuration with the authorised sandbox account and `wrangler deploy --no-bundle`. Never commit the generated bundle. Keep the production database and merchant bindings separate.

## Run the isolated test

1. Open [KPM YouPI sandbox](https://github.com/kpmprivatelimited/KPM-design/actions/workflows/youpi-sandbox.yml) in GitHub Actions.
2. Select **Run workflow**, choose **main** and select **Run workflow** again.
3. Open the run, select **sandbox**, then expand **Test YouPI checkout and signed delivery with a synthetic order**.
4. Look for **PASS 4/4** and a green check. No bank login, Gmail, SMS access, UPI PIN or API key is required. This workflow uses a standard GitHub-hosted Linux runner in a public repository.

In a Linux terminal or GitHub Codespace, open the updated KPM-design repository and run the following commands.

```bash
nvm install 24
nvm use 24
bash scripts/youpi-sandbox.sh
```

The script downloads [a pinned YouPI revision](https://github.com/youpi-pg/YouPI-PG/tree/405327c27d78ae9d0dccdb1e2d2426cefc359477), installs its locked dependencies with lifecycle scripts disabled and runs its payment API on a temporary loopback port. It creates a synthetic merchant with separate random API and webhook keys. Both databases are in memory. The KPM Worker runs locally. A test transport routes the checkout request to the local API and the signed webhook back to the Worker without public DNS or TLS. No real payment link is provided.

| Check | Expected result |
| --- | --- |
| 1 | YouPI starts and a temporary merchant is configured. |
| 2 | KPM accepts a synthetic ₹5 order. Opening checkout twice returns one session. |
| 3 | A synthetic 12-digit UTR reaches KPM through a signed webhook and goes to pending review. |
| 4 | Replaying the delivery leaves one reference. No payment is verified and dispatch is blocked. |

The script exits and removes its temporary directory. This checks the API integration only. It does not test browser login at a hosted checkout, real UPI settlement, merchant approval or public webhook delivery.

## Optional separate full Node deployment

Use a separate test storefront, API and database. The Worker named `kpm-marketplace-api-preview` serves the live storefront. Leave its hosted checkout disabled. Do not send customer data or real money through this sandbox.

1. Host the [YouPI API and checkout](https://github.com/youpi-pg/YouPI-PG/blob/main/PAYMENT_INTEGRATION_GUIDE.md) separately with persistent storage and HTTPS. Create a test merchant. Set the gateway's allowed origins and return origins to the test storefront origin. KPM returns customers to `/KPM-design/customer/#orders`.
2. Set the merchant webhook to the test KPM API origin followed by `/api/commerce/youpi/webhook`. Configure the same webhook secret on both servers. Require signed v2 deliveries.
3. Apply `backend/migrations/0011_youpi.sql` after the checkout migration. Keep manual UPI configured on the test Worker. Set `ALLOWED_ORIGIN` to the test storefront origin.
4. Set the following Worker bindings server-side. Use secret bindings for credentials. The marketplace deployment workflow preserves secret bindings. Keep keys out of Pages, repository files and browser code.

| Binding | Value |
| --- | --- |
| YOUPI_API_URL | HTTPS API origin without a path |
| YOUPI_CHECKOUT_URL | HTTPS checkout origin, defaults to API origin |
| YOUPI_MERCHANT_ID | Test merchant ID |
| YOUPI_MERCHANT_API_KEY | Merchant API key |
| YOUPI_WEBHOOK_SECRET | Shared webhook signing secret |
| YOUPI_ENABLED | Set to `true` last on the test Worker. Remove it to disable hosted checkout. |

## Verify

Run `npm test` from the backend directory with Node 24. Then create and accept a test UPI order. As its customer, select **View UPI details** and **Open YouPI checkout**. Confirm that the amount matches the accepted order and only one session is created on retries. Simulate a signed MANUAL_REVIEW event with the same order, payment, amount in paise, INR currency and 12-digit UTR. Check that one pending reference appears, duplicate events have no effect and dispatch remains blocked. Invalid signatures and mismatches must fail. An ordinary browser return or SUCCESS event never authorizes fulfillment.
