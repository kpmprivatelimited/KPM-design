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

/**
 * Public catalogue endpoint.
 * Only published products with active variants are returned.
 * Partner-owned products are visible only after the partner is approved.
 */
async function listPublicProducts(url, env, headers) {
  if (!env.DB) {
    return json({ error: "DATABASE_NOT_CONFIGURED", message: "The product catalogue database is not connected yet." }, 503, headers);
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

  const sql = `
    WITH selected_products AS (
      SELECT p.id
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN partner_profiles pp ON pp.id = p.partner_id
      WHERE ${conditions.join(" AND ")}
      ORDER BY p.created_at DESC, p.name ASC
      LIMIT ? OFFSET ?
    )
    SELECT
      p.id AS product_id,
      p.name AS product_name,
      p.description AS product_description,
      p.ownership_type,
      p.delivery_mode,
      p.category_id,
      c.name AS category_name,
      v.id AS variant_id,
      v.sku,
      v.attributes_json,
      v.price_minor,
      v.currency,
      COALESCE(i.quantity, 0) AS stock_quantity
    FROM selected_products selected
    INNER JOIN products p ON p.id = selected.id
    INNER JOIN product_variants v ON v.product_id = p.id AND v.is_active = 1
    LEFT JOIN inventory i ON i.variant_id = v.id
    LEFT JOIN categories c ON c.id = p.category_id
    ORDER BY p.created_at DESC, p.name ASC, v.id ASC
  `;

  try {
    const result = await env.DB.prepare(sql).bind(...bindings, limit, offset).all();
    const products = new Map();

    for (const row of result.results || []) {
      if (!products.has(row.product_id)) {
        products.set(row.product_id, {
          id: row.product_id,
          name: row.product_name,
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

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export default {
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

    if (url.pathname === "/api/products" && request.method === "GET") {
      return listPublicProducts(url, env, headers);
    }

    if (url.pathname.startsWith("/api/")) {
      return json({
        error: "API_NOT_CONFIGURED",
        message: "This protected route remains disabled until authentication, role authorization, rate limiting and provider configuration are implemented."
      }, 503, headers);
    }

    return new Response("Not found", { status: 404, headers });
  }
};
