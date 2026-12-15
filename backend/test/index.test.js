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
        assert.match(sql, /HAVING COUNT\(DISTINCT p\.id\) > 0/);
        assert.match(sql, /pp\.approval_status = 'approved'/);
        return {
          async all() {
            return { results: [
              { id: "fashion", name: "Fashion & Clothing", parentId: null, sortOrder: 10, productCount: 4 }
            ] };
          }
        };
      }
    }
  };

  const response = await worker.fetch(request("/api/categories"), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.length, 1);
  assert.equal(body.data[0].id, "fashion");
  assert.equal(body.data[0].productCount, 4);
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


test("public catalogue SQL stays aligned with the checked-in D1 schema", async () => {
  const { readFile } = await import("node:fs/promises");
  const initial = await readFile(new URL("../migrations/0001_initial.sql", import.meta.url), "utf8");
  const categories = await readFile(new URL("../migrations/0002_marketplace_categories.sql", import.meta.url), "utf8");
  const workerSource = await readFile(new URL("../src/index.js", import.meta.url), "utf8");

  for (const [table, columns] of Object.entries({
    categories: ["id", "name", "parent_id", "is_active"],
    products: ["id", "partner_id", "category_id", "name", "description", "status", "ownership_type", "delivery_mode", "created_at"],
    product_variants: ["id", "product_id", "sku", "attributes_json", "price_minor", "currency", "is_active"],
    inventory: ["variant_id", "quantity"],
    partner_profiles: ["id", "approval_status"]
  })) {
    const tableSql = initial.match(new RegExp("CREATE TABLE IF NOT EXISTS " + table + "\\(([\\s\\S]*?)\\);", "i"));
    assert.ok(tableSql, "Missing table in initial migration: " + table);
    for (const column of columns) {
      assert.match(tableSql[1], new RegExp("\\b" + column + "\\b"), "Missing " + table + "." + column);
    }
  }

  assert.match(categories, /ALTER TABLE categories ADD COLUMN sort_order INTEGER/);
  assert.ok(workerSource.includes('c.sort_order'));
  assert.ok(workerSource.includes('v.price_minor'));
  assert.ok(workerSource.includes("pp.approval_status = 'approved'"));
});

test("public API sends credentialed CORS headers only to the configured storefront", async () => {
  const env = { ALLOWED_ORIGIN: "https://kpm.example" };
  const allowed = await worker.fetch(new Request("https://api.kpm.example/api/health", {
    headers: { Origin: "https://kpm.example" }
  }), env);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://kpm.example");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");

  const denied = await worker.fetch(new Request("https://api.kpm.example/api/health", {
    headers: { Origin: "https://attacker.example" }
  }), env);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});

test("protected routes reject foreign browser origins, with allowed and native clients unchanged", async () => {
  const env={ALLOWED_ORIGIN:"https://kpm.example"};
  for(const path of ["/api/auth/otp/request","/api/commerce/orders"]){
    for(const method of ["POST","OPTIONS"]){
      const denied=await worker.fetch(new Request("https://api.kpm.example"+path,{method,headers:{Origin:"https://other.example"}}),env);
      assert.equal(denied.status,403);
      assert.equal(denied.headers.get("access-control-allow-origin"),null);
    }
    for(const headers of [{Origin:"https://kpm.example"},{}]){
      const allowed=await worker.fetch(new Request("https://api.kpm.example"+path,{method:"POST",headers}),env);
      assert.equal(allowed.status,503); // release gates remain closed
    }
  }
});
