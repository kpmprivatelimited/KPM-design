# Optional YouPI checkout for controlled testing

KPM uses manual UPI by default. Customers open My orders after acceptance, pay once and submit a reference. An administrator checks the bank credit before verifying payment. The hosted option is off by default and never marks an order paid.

[YouPI-PG's security audit](https://github.com/youpi-pg/YouPI-PG/blob/main/SECURITY_AUDIT.md) classifies the project as experimental. Keep this integration in a test environment with synthetic orders and a separate database.

## Configure a test deployment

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
