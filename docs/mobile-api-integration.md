# KPM mobile integration – shared read-only API milestone

Each of the three independent Expo build roots includes the same typed client in api.ts. Use an approved HTTPS Worker origin in EXPO_PUBLIC_KPM_API_URL in the corresponding build environment. Do not place secrets, tokens, private keys or provider credentials in Expo public variables.

The customer app loads validated public catalogue products and categories and does not fall back to sample products if the configured API fails. It maps product variants to cart items and checks displayed stock locally for preview cart behavior. Server-side pricing, stock reservations, orders, checkout and payment remain disabled. Admin and partner apps check health and the real categories endpoint, but keep their existing demo data clearly identified; no protected requests are enabled.

Current API support: GET /api/health, GET /api/categories and GET /api/products. The client requires HTTPS and checks the schema-backed categories response. A live API connection must be validated on Android and iOS builds before release.

Release blockers: choose the intended D1 preview database, apply reviewed migrations, deploy a separate Worker, verify database contents and public API, set the Expo public origin, implement identity provider/OTP and role-authorized account, inventory and order routes, configure sandbox payment and courier providers, verify mobile builds. Never enable production payments, KYC uploads or admin access with demo authentication.
