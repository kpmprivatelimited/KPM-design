import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function request(path, method = "GET") {
  return new Request("https://api.kpm.example" + path, { method });
}

test("GET /api/categories returns ordered active categories and visible product counts", async () => {
  const env = {
    DB: {
      prepare(sql) {
        assert.match(sql, /WHERE c\.is_active = 1/);
        assert.match(sql, /pp\.approval_status = 'approved'/);
        return {
          async all() {
            return { results: [
              { id: "fashion", name: "Fashion & Clothing", parentId: null, sortOrder: 10, productCount: 4 },
              { id: "naturals", name: "KPM Naturals", parentId: null, sortOrder: 200, productCount: 0 }
            ] };
          }
        };
      }
    }
  };

  const response = await worker.fetch(request("/api/categories"), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.length, 2);
  assert.equal(body.data[0].id, "fashion");
  assert.equal(body.data[0].productCount, 4);
  assert.equal(body.data[1].productCount, 0);
});

test("GET /api/categories returns a safe service error when D1 is unavailable", async () => {
  const response = await worker.fetch(request("/api/categories"), {});
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.error, "DATABASE_NOT_CONFIGURED");
});

test("GET /api/products keeps the public catalogue read-only and applies category filter", async () => {
  const env = {
    DB: {
      prepare(sql) {
        assert.match(sql, /p\.category_id = \?/);
        return {
          bind(...values) {
            assert.deepEqual(values, ["naturals", 24, 0]);
            return {
              async all() {
                return { results: [{
                  product_id: "p1",
                  product_name: "Fresh Coconut",
                  product_description: "Fresh coconut",
                  ownership_type: "kpm",
                  delivery_mode: "either",
                  category_id: "naturals",
                  category_name: "KPM Naturals",
                  variant_id: "v1",
                  sku: "COCO-1",
                  attributes_json: null,
                  price_minor: 3000,
                  currency: "INR",
                  stock_quantity: 10
                }] };
              }
            };
          }
        };
      }
    }
  };

  const response = await worker.fetch(request("/api/products?category=naturals"), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data[0].category.id, "naturals");
  assert.equal(body.data[0].variants[0].priceMinor, 3000);
  assert.equal(body.pagination.returned, 1);
});

test("protected API routes remain disabled", async () => {
  const response = await worker.fetch(request("/api/admin/categories", "POST"), { DB: {} });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "API_NOT_CONFIGURED");
});
