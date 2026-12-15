# KPM Marketplace API (preview)

This Worker currently exposes read-only public catalogue endpoints. Protected write routes remain disabled until authentication, role authorization, CSRF protection, rate limiting and audit logging are implemented.

## Preview environment (configured)

- Worker: `kpm-marketplace-api-preview`
- Preview API origin: https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev
- D1: `kpm-marketplace-preview` (separate from the existing KPM database; binding configured in wrangler.toml).
- Migrations 0001 and 0002 were applied on December 15, 2026 and recorded in d1_migrations. The database has 26 application tables, 20 categories and four roles.
- Seven priced catalogue records were copied from the public KPM storefront for preview testing. Copra is a draft until a numeric price is confirmed. No real inventory, users or orders have been imported; stock is unavailable and all protected operations remain disabled.
- Live read-only health, category and product endpoints have been exercised. The public Worker contains no sensitive records. It is not a production commerce backend.

For future migrations, use the repository's migration files and verify the targeted preview database with `npx wrangler d1 migrations list kpm-marketplace-preview --remote` before applying any new migration. Do not apply migrations to production or deploy production code without a release review.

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

## Customer OTP milestone

Customer email OTP with the free-plan Brevo adapter and migrations 0003–0004 is staged but disabled until secrets, delivery testing and security review are completed. SMS is disabled in the Brevo configuration. See [customer OTP setup](../docs/customer-otp-auth.md). Admin and partner protected routes stay disabled.
