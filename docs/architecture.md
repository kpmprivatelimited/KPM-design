# KPM Marketplace preview architecture

## Separate experiences
- Customer storefront at the repository root; no Admin or Business Partner links in customer navigation.
- Business Partner portal at /partner/.
- KPM Admin portal at /admin/.
- Proposed API: Cloudflare Worker; relational data: D1; private verification uploads: R2.

## Business rules
- Multi-vendor marketplace with KPM-owned and partner-owned products.
- KPM-managed and seller-managed delivery, selectable for eligible products/orders.
- Partner lifecycle: account created → documents submitted → manual KPM review → approved → selling enabled.
- Product, offer, banner and sensitive profile changes are subject to KPM review.
- Planned modules: compare, reviews, tracking, WhatsApp, loyalty and seller analytics.

## Required security before enabling API routes
- Server-side password hashing, secure expiring sessions and session rotation.
- MFA for admins and server-side role authorization on every protected route.
- Strict origin allow-list, CSRF protection, rate limiting and login abuse controls.
- Private R2 objects and short-lived access URLs for KYC documents.
- Payment webhook signature verification, idempotency and reconciliation.
- Audit logs for approvals, profile changes, refunds and settlements.
- Secrets stored as Cloudflare Worker secrets, never committed to Git.

## Current state
The repository contains a static UI preview and an API/database scaffold. Protected API routes intentionally return 503 until authentication, authorization, security middleware and provider configuration are implemented. No production data, payments or external integrations are connected.
