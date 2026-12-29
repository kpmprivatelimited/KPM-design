# Planned catalogue: local, inactive release candidate

This is an additive e-commerce catalogue implementation based on main
dd1bde89624567c9ddcd93934fadad7a6d6ea0ef. Do not push, deploy or apply it without
the appropriate release approval. It does not change the live catalogue, create
any product/variant/inventory row or assign a fake selling price.

## Status model

- Existing real product/variant catalogue, prices, stock and purchase API unchanged.
- Confirmed zero-stock real products remain "Out of stock"; real stocked variants
  remain orderable through existing checkout.
- A separate planned assortment record has neither stock count nor a price.
  A listed record displays "Not yet available" and "Price not announced" as a
  clearly differentiated discovery card. It never creates an actual orderable
  variant ID. Its price and stock fields are null on the public read API.
- Planned records are explicitly draft/listed/hidden. All imported candidates
  must begin as private drafts. Existing live items are never replaced.
  A listed planned record with the exact same current published actual product
  name in the same category is suppressed, leaving the actual item visible.
- Uploaded reference images are optional and clearly labelled illustrative, not
  represented as photographs of a currently available item. Staff with existing
  full Products access can replace or remove the reference image. They may
  convert a candidate into a real product only through the existing editor
  using independently confirmed supplier information, accurate photos, stock,
  price and applicable quality/compliance requirements, then hide the planned
  card. No automatic conversion or duplicate variants.

## Release order / guard

1. Rebase on current main, check all migration filenames and applied D1 migration
   records. This stage reserves **0021_planned_catalogue_items.sql**, deliberately
   leaving the unrelated 0020 WhatsApp/handover slot alone. If 0021 is used
   upstream, rename this migration to the next free sequence before any approval.
2. Verify current real product/variant/category IDs, counts and stock in a
   read-only preflight; do not expose customer records. Apply only the additive
   new table/index migration, after database approval and backup/recovery
   readiness. No product or inventory mutations.
3. Deploy Worker and frontend separately after approval, with the new
   COMMERCE_PLANNED_CATALOGUE_ENABLED=true deployment binding only after the new
   table exists; the feature remains globally empty until approved drafts are listed. Verify existing
   API/storefront/checkout and role permissions before enabling.
4. In isolated staging, set the flag true and import candidates as draft only.
   Verify each category ID/name; no live publish, no fictitious price/stock,
   no real orders/payments. Review selected images and draft row counts.
5. Explicitly approve which planned items may be displayed, then set their
   status to listed. Verify real product count/stock/IDs unchanged from
   the prior read-only snapshot, planned cards visible, no purchase action,
   and existing checkout unaffected. Keep all other candidate records private.
6. Rollback: redeploy the previous known-good Worker version or disable the flag
   both in deployed bindings and in the deployment workflow before a future deployment; planned endpoints return an empty list / image
   not found and storefront still renders the real catalogue. Leave planned
   data intact rather than destructive schema/data rollback.

## Files and verification

Migration and public/private APIs are isolated. Existing /api/products contract
and existing category counts intentionally remain actual-product-only for
legacy/mobile clients. Storefront opt-in reads /api/planned-products when
available and preserves actual products if the optional endpoint fails.
The admin Products tab links to the new editor gated by full Products access.

Run backend tests from backend/ with Node 24:
    node --test test/planned-catalogue.test.js test/index.test.js test/worker-bundle.test.js
    npm test
Run local mocked browser smoke:
    node scripts/planned-catalogue-browser.mjs
Set PLAYWRIGHT_MODULE (absolute installed Playwright module path) and
CHROMIUM_EXECUTABLE for provided browser if needed. The smoke intercepts all
marketplace calls with synthetic fixtures and refuses external network.
