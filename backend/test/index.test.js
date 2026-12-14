import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function makeDb(rows = []) {
  const calls = { sql: "", bindings: [] };
  return {
    calls,
    prepare(sql) {
      calls.sql = sql;
      return {
        bind(...bindings) {
          calls.bindings = bindings;
          return {
            async all() {
              return { results: rows };
            }
          };
        }
      };
    }
  };
}

const sampleRows = [
  {
    product_id: "product-1",
    product_name: "Fresh Coconut",
    product_description: "Fresh farm coconut",
    ownership_type: "kpm",
    delivery_mode: "kpm",
    category_id: "category-1",
    category_name: "Fresh Produce",
    variant_id: "variant-1",
    sku: "KPM-COC-1",
    attributes_json: '{"size":"1 piece"}',
    price_minor: 3000,
    currency: "INR",
    stock_quantity: 12
  },
  {
    product_id: "product-1",
    product_name: "Fresh Coconut",
    product_description: "Fresh farm coconut",
    ownership_type: "kpm",
    delivery_mode: "kpm",
    category_id: "category-1",
    category_name: "Fresh Produce",
    variant_id: "variant-2",
    sku: "KPM-COC-10",
    attributes_json: '{"size":"10 pieces"}',
    price_minor: 28000,
    currency: "INR",
    stock_quantity: 5
  }
];

test("health endpoint remains available without a database", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/health"), {});
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.databaseConfigured, false);
});

test("public catalogue groups multiple variants under one product", async () => {
  const DB = makeDb(sampleRows);
  const response = await worker.fetch(new Request("https://api.example.test/api/products"), { DB });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.length, 1);
  assert.equal(body.data[0].id, "product-1");
  assert.equal(body.data[0].variants.length, 2);
  assert.equal(body.data[0].variants[0].attributes.size, "1 piece");
  assert.equal(body.data[0].variants[0].priceMinor, 3000);
  assert.equal(body.data[0].variants[0].stockQuantity, 12);
  assert.deepEqual(body.pagination, { page: 1, limit: 24, returned: 1 });
  assert.match(DB.calls.sql, /p.status = 'published'/);
  assert.match(DB.calls.sql, /pp.approval_status = 'approved'/);
  assert.match(DB.calls.sql, /p.partner_id IS NULL/);
  assert.match(DB.calls.sql, /EXISTS \(SELECT 1 FROM product_variants active_variant/);
});

test("catalogue search, category and pagination use bound parameters", async () => {
  const DB = makeDb([]);
  const request = new Request("https://api.example.test/api/products?q=coconut&category=category-1&page=2&limit=10");
  const response = await worker.fetch(request, { DB });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(DB.calls.bindings, [
    "%coconut%",
    "%coconut%",
    "%coconut%",
    "category-1",
    10,
    10
  ]);
  assert.deepEqual(body.pagination, { page: 2, limit: 10, returned: 0 });
});

test("invalid pagination values fall back to safe defaults", async () => {
  const DB = makeDb([]);
  const request = new Request("https://api.example.test/api/products?page=1.5&limit=0");
  const response = await worker.fetch(request, { DB });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(DB.calls.bindings, [24, 0]);
  assert.deepEqual(body.pagination, { page: 1, limit: 24, returned: 0 });
});

test("catalogue endpoint reports missing database clearly", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/products"), {});
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.error, "DATABASE_NOT_CONFIGURED");
});

test("protected API routes remain disabled", async () => {
  const response = await worker.fetch(new Request("https://api.example.test/api/orders"), {});
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.error, "API_NOT_CONFIGURED");
});

test("CORS only reflects the configured storefront origin", async () => {
  const request = new Request("https://api.example.test/api/health", {
    headers: { Origin: "https://shop.example.test" }
  });
  const response = await worker.fetch(request, { ALLOWED_ORIGIN: "https://shop.example.test" });

  assert.equal(response.headers.get("access-control-allow-origin"), "https://shop.example.test");
});
