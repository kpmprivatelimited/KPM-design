# KPM Marketplace API

Cloudflare Worker API for the KPM marketplace preview.

## Requirements

- Node.js 20 or newer
- npm
- A Cloudflare account for local D1/Worker integration and deployment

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

Before running Wrangler, configure a real D1 database ID in `wrangler.toml` and apply the SQL migrations to a local or preview database.

```bash
npm run dev
```

## Deploy

Deployment is intentionally not enabled by this change. Before deploying, replace the D1 placeholder ID, create the configured R2 bucket, set the exact storefront origin in Worker configuration, and add secrets through Wrangler/Cloudflare. Never commit credentials.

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
