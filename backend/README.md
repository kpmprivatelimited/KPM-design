# KPM Marketplace API (preview)

This Worker currently exposes read-only public catalogue endpoints. Protected write routes remain disabled until authentication, role authorization, CSRF protection, rate limiting and audit logging are implemented.

## Preview setup

1. Confirm the D1 `database_id` in `wrangler.toml` is the intended preview database. The checked-in value is a placeholder and must be replaced before any deployment or migration.
2. Review migrations before applying them.
3. Apply pending migrations to the preview database named `kpm-marketplace-preview` with `npx wrangler d1 migrations apply kpm-marketplace-preview --remote`.
4. Set `ALLOWED_ORIGIN` to the exact storefront origin before deploying the Worker.
5. Deploy only to a preview environment until authentication and protected routes are complete.

This preview configuration uses Workers and D1 only; no R2 bucket is required for the current read-only catalogue API.

Do not apply migrations to production or deploy without an explicit release review.

## Public endpoints

- `GET /api/health` — service and database configuration status.
- `GET /api/categories` — active categories, sort order and count of currently visible products.
- `GET /api/products?page=1&limit=24` — published KPM products and products belonging to approved partners.
- `GET /api/products?category=naturals` — filter by stable category ID.
- `GET /api/products?q=coconut` — search product names, descriptions and category names.

The category count includes only published products with at least one active variant. Partner products are counted and returned only when the partner profile is approved. Category IDs are stable slugs such as `fashion`, `electronics`, and `naturals`.

## Category taxonomy

Migration `0002_marketplace_categories.sql` adds a display sort order and seeds the 20 top-level marketplace categories. The migration is intentionally not applied automatically by this repository change.

## Local tests

Requires Node.js 20 or later:

```sh
npm test
```

## Security boundary

No category create/update/delete, partner product submission, product approval, inventory write, order, payment or account endpoint is enabled yet. Do not add unauthenticated write routes. The admin and partner HTML portals remain previews until these controls are implemented and tested.
