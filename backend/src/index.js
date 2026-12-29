import { publicPlanned } from "./account-auth/planned-catalogue.js";
import {reconcile} from './account-auth/gateway.js';
import { handleCommerce } from "./commerce.js";
import { handleAuth, purgeExpiredAuth, purgeExpiredStaff } from "./auth.js";

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers
  }
});

function cors(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || !env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, authorization, x-csrf-token",
    "access-control-allow-credentials": "true",
    "vary": "Origin"
  };
}

function parsePositiveInt(value, fallback, maximum) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, maximum);
}

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** Public categories include a count of currently visible marketplace products. */
async function listPublicCategories(env, headers, includeEmpty) {
  if (!env.DB) {
    return json({ error: "DATABASE_NOT_CONFIGURED", message: "The marketplace database is not connected." }, 503, headers);
  }

  try {
    const result = await env.DB.prepare(`
      SELECT
        c.id,
        c.name,
        c.parent_id AS parentId,
        c.sort_order AS sortOrder,
        (SELECT revision FROM kpm_category_images WHERE category_id=c.id) AS imageRevision,
        COUNT(DISTINCT p.id) AS productCount
      FROM categories c
      LEFT JOIN products p
        ON p.category_id = c.id
        AND p.status = 'published'
        AND EXISTS (
          SELECT 1 FROM product_variants v
          WHERE v.product_id = p.id AND v.is_active = 1
        )
        AND (
          (p.ownership_type = 'kpm' AND p.partner_id IS NULL)
          OR (
            p.ownership_type = 'partner'
            AND EXISTS (
              SELECT 1 FROM partner_profiles pp
              WHERE pp.id = p.partner_id AND pp.approval_status = 'approved'
            )
          )
        )
      WHERE c.is_active = 1
      GROUP BY c.id, c.name, c.parent_id, c.sort_order
      ${includeEmpty ? "" : "HAVING COUNT(DISTINCT p.id) > 0"}
      ORDER BY c.sort_order ASC, c.name COLLATE NOCASE ASC
    `).all();

    return json({
      data: (result.results || []).map(row => ({
        id: row.id,
        name: row.name,
        parentId: row.parentId,
        sortOrder: row.sortOrder,
        ...(row.imageRevision ? {imageRevision:row.imageRevision} : {}),
        productCount: Number(row.productCount) || 0
      }))
    }, 200, headers);
  } catch {
    return json({ error: "CATEGORIES_UNAVAILABLE", message: "Marketplace categories are temporarily unavailable." }, 503, headers);
  }
}

/**
 * Public catalogue: only published products with active variants are returned.
 * Partner products are visible only after the partner is approved.
 */
async function listPublicProducts(url, env, headers) {
  if (!env.DB) {
    return json({ error: "DATABASE_NOT_CONFIGURED", message: "The product catalogue database is not connected." }, 503, headers);
  }

  const query = (url.searchParams.get("q") || "").trim().slice(0, 100);
  const categoryId = (url.searchParams.get("category") || "").trim().slice(0, 100);
  const page = parsePositiveInt(url.searchParams.get("page"), 1, 100000);
  const limit = parsePositiveInt(url.searchParams.get("limit"), 24, 100);
  const offset = (page - 1) * limit;
  const conditions = [
    "p.status = 'published'",
    "(p.category_id IS NULL OR c.is_active = 1)",
    "EXISTS (SELECT 1 FROM product_variants active_variant WHERE active_variant.product_id = p.id AND active_variant.is_active = 1)",
    "((p.ownership_type = 'kpm' AND p.partner_id IS NULL) OR (p.ownership_type = 'partner' AND pp.approval_status = 'approved'))"
  ];
  const bindings = [];

  if (query) {
    conditions.push("(p.name LIKE ? OR COALESCE(p.description, '') LIKE ? OR COALESCE(c.name, '') LIKE ?)");
    const search = `%${query}%`;
    bindings.push(search, search, search);
  }

  if (categoryId) {
    conditions.push("p.category_id = ?");
    bindings.push(categoryId);
  }

  try {
    const result = await env.DB.prepare(`
      WITH selected_products AS (
        SELECT p.id
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        LEFT JOIN partner_profiles pp ON pp.id = p.partner_id
        WHERE ${conditions.join(" AND ")}
        ORDER BY p.created_at DESC, p.name ASC, p.id ASC
        LIMIT ? OFFSET ?
      ), scores AS (
        SELECT rv.product_id,ROUND(AVG(r.rating),1) average_rating,COUNT(*) review_count
        FROM reviews r JOIN order_items oi ON oi.id=r.order_item_id
        JOIN product_variants rv ON rv.id=oi.variant_id
        JOIN selected_products sp ON sp.id=rv.product_id
        WHERE r.moderation_status='approved' GROUP BY rv.product_id
      )
      SELECT
        p.id AS product_id,scores.average_rating,scores.review_count,
        p.name AS product_name,
        p.description AS product_description,
        p.ownership_type,
        p.delivery_mode,
        p.category_id,
        c.name AS category_name,
        v.id AS variant_id,
        v.sku,
        v.attributes_json,
        v.price_minor AS original_minor, prices.net AS price_minor,
        v.currency,
        COALESCE(i.quantity, 0) AS stock_quantity
      FROM selected_products selected
      LEFT JOIN scores ON scores.product_id=selected.id
      INNER JOIN products p ON p.id = selected.id
      INNER JOIN product_variants v ON v.product_id = p.id AND v.is_active = 1
      INNER JOIN portal_prices prices ON prices.id=v.id
      LEFT JOIN inventory i ON i.variant_id = v.id
      LEFT JOIN categories c ON c.id = p.category_id
      ORDER BY p.created_at DESC, p.name ASC, p.id ASC, v.id ASC
    `).bind(...bindings, limit, offset).all();

    const products = new Map();
    for (const row of result.results || []) {
      if (!products.has(row.product_id)) {
        products.set(row.product_id, {
          id: row.product_id,
          name: row.product_name,
          ...(row.review_count ? {averageRating:row.average_rating,reviewCount:row.review_count} : {}),
          description: row.product_description,
          ownershipType: row.ownership_type,
          deliveryMode: row.delivery_mode,
          category: row.category_id ? { id: row.category_id, name: row.category_name } : null,
          variants: []
        });
      }
      products.get(row.product_id).variants.push({
        id: row.variant_id,
        sku: row.sku,
        attributes: row.attributes_json ? safeJson(row.attributes_json) : null,
        priceMinor: row.price_minor,
        originalMinor: row.original_minor,
        currency: row.currency,
        stockQuantity: row.stock_quantity
      });
    }

    return json({
      data: Array.from(products.values()),
      pagination: { page, limit, returned: products.size }
    }, 200, headers);
  } catch {
    return json({ error: "CATALOGUE_UNAVAILABLE", message: "The product catalogue is temporarily unavailable." }, 503, headers);
  }
}

export default {
  async scheduled(_controller, env) { if(_controller?.cron==="*/5 * * * *")return reconcile(env); await purgeExpiredAuth(env); await purgeExpiredStaff(env); },
  async fetch(request, env) {
    const headers = cors(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({
        ok: true,
        service: "kpm-marketplace-api",
        environment: env.ENVIRONMENT || "unset",
        databaseConfigured: Boolean(env.DB)
      }, 200, headers);
    }

    if (url.pathname === "/api/categories" && request.method === "GET") {
      return listPublicCategories(env, headers, url.searchParams.get("includeEmpty") === "1");
    }

    if (url.pathname === "/api/products" && request.method === "GET") {
      return listPublicProducts(url, env, headers);
    }

    if (request.method === "GET" && (url.pathname === "/api/planned-products" || url.pathname.startsWith("/api/planned-products/"))) {
      return publicPlanned(request, env, headers);
    }

    if (url.pathname.startsWith("/api/auth/")) {
      return handleAuth(request, env, headers);
    }

    if (url.pathname.startsWith("/api/commerce/")) {
      return handleCommerce(request, env, headers);
    }

    if (url.pathname.startsWith("/api/")) {
      return json({
        error: "API_NOT_CONFIGURED",
        message: "Protected routes remain disabled until authentication, role authorization, rate limiting and provider configuration are implemented."
      }, 503, headers);
    }

    return new Response("Not found", { status: 404, headers });
  }
};
