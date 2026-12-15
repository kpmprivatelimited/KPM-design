# KPM inventory and order requests (preview)
The approved flow is request-only: customers submit items for manual admin review. Acceptance never captures payment, creates an invoice, ships an item, or triggers dispatch.

## API (authenticated, disabled by default)
- GET /api/commerce/orders: recent requests; customers see their own, approved partners see their own lines and subtotal only, admins see all.
- POST /api/commerce/orders: customer request with requestKey and items [{variantId,quantity}]. Server calculates price and reserves available stock atomically. Same key and same items replay the existing request. Up to three open requests per customer.
- PATCH /api/commerce/orders/:id: customer may cancel requested orders; admin may accept/reject/cancel pending requests and cancel accepted requests. Rejection or cancellation restores reserved stock once. Partner cannot approve.
- GET /api/commerce/inventory: staff only, admin all variants, approved partner own products only.
- PATCH /api/commerce/inventory: staff only; variantId, expectedQuantity, quantity. Quantity means available unreserved stock. Stale edits are rejected. Adjustments and review actions are audited.
- List endpoints return up to 100 recent records, not a complete export.
- Customer app submits requests and displays/cancels real requests using an authenticated customer session. Admin and partner mobile screens provide staff commerce clients but pass no live session until a separate MFA staff issuer is implemented. Existing prototype sign-ins never confer access.

## Safe release order
1. Run API and all mobile CI checks; apply 0005 migration to isolated preview D1, never an unrelated database.
2. Keep AUTH_ENABLED and COMMERCE_ENABLED false until verified email delivery and secure staff MFA session issuance/revocation are connected. Do not manually create production staff session tokens.
3. Add verified actual variant stock from KPM/approved partners; do not invent availability.
4. Test with isolated accounts, including cross-account denial, stock reservation races, cancellation and partner ownership. Add abuse protection and review/expiry operational policy before opening reservations. Persist recovery/idempotency state across device restarts before production.
5. Website commerce checkout and staff web controls need their own client wiring. Payment provider, dispatch, invoicing and fulfilment are intentionally not enabled.
