# KPM mobile integration – shared read-only API milestone

Each of the three independent Expo build roots includes the same typed client in api.ts. The EAS preview profiles now use the isolated HTTPS API origin https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev in EXPO_PUBLIC_KPM_API_URL. Production profiles do not use the preview URL. For local testing, set EXPO_PUBLIC_KPM_API_URL in the app-specific .env.local file to the same origin. Do not place secrets, tokens, private keys or provider credentials in Expo public variables.

The customer app loads validated public catalogue products and categories and does not fall back to sample products if the configured API fails. It maps product variants to cart items and checks displayed stock locally for preview cart behavior. Server-side pricing, stock reservations, orders, checkout and payment remain disabled. Admin and partner apps check health and the real categories endpoint, but keep their existing demo data clearly identified; no protected requests are enabled.

Current API support: GET /api/health, GET /api/categories and GET /api/products. The client requires HTTPS and checks the schema-backed categories response. A live API connection must be validated on Android and iOS builds before release.

Release blockers: run real Android and iOS preview builds against the now-deployed public preview API; confirm product prices and real inventory, implement identity provider/OTP and role-authorized account, inventory and order routes, configure sandbox payment and courier providers, verify mobile builds. Never enable production payments, KYC uploads or admin access with demo authentication.

The customer app includes a passwordless email/mobile sign-in flow; provider delivery remains disabled. See [authentication readiness](customer-otp-auth.md). The admin and partner apps cannot use customer OTP sessions for privileged access.
