# KPM Marketplace API

Cloudflare Worker API for the KPM marketplace preview.

## Requirements

- Node.js 20 or newer
- npm
- A Cloudflare account on the Free plan for Worker/D1 integration and deployment

## Install

```bash
npm install
```

## Run automated tests

```bash
npm test
```

The tests use Node's built-in test runner and mock the D1 binding. They do not require production credentials or a live database.

## Run the Worker locally

The preview D1 database is already configured in `wrangler.toml`. Apply migrations to a local database for local development, or use the configured preview database for remote testing.

```bash
npm run dev
```

## Deploy

Deployment is intentionally not enabled by this change. This project is configured to use Cloudflare Workers Free and the existing D1 database only. No R2 bucket or paid add-on is required for the current API. Before deploying, set the exact storefront origin in Worker configuration and add only required credentials as Worker secrets. Never commit credentials. Check Cloudflare's current Free-plan quotas before production use; do not upgrade or enable paid services.

```bash
npm run deploy
```

## Public API

### GET /api/health

Returns service status and whether a D1 binding is available.

### GET /api/products

Returns published products with active variants. KPM-owned products must have no partner owner; partner-owned products are returned only when the partner approval status is `approved`.

Query parameters:

- `q`: optional product, description or category search (maximum 100 characters)
- `category`: optional category ID
- `page`: page number, defaults to 1
- `limit`: page size, defaults to 24 and capped at 100

Prices are returned as integer minor units (paise for INR). The storefront should display INR values by dividing `priceMinor` by 100.

All other API routes remain disabled until authentication, role authorization, CSRF protections, rate limits and provider integrations are implemented.
