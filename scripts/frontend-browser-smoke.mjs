import { chromium } from "playwright";

const base = "http://127.0.0.1:4173";
const routes = [
  "/", "/customer/", "/customer/login/", "/customer/checkout/",
  "/partner/", "/partner/invoices/", "/admin/", "/admin/audit-logs/",
  "/admin/crm/", "/admin/integrations/", "/admin/invoices/",
  "/admin/payments/gateway/", "/admin/products/add/",
  "/about/", "/contact/", "/faq/", "/privacy/", "/terms/", "/shipping/"
];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
const errors = [];
page.on("pageerror", error => errors.push(error.stack || error.message));
  await page.addInitScript(() => {
    sessionStorage.setItem("kpm-checkout-preview", JSON.stringify([{ id: "TEST-1", title: "Fresh Coconut", price: 30, seller: "KPM Naturals", qty: 1 }]));
  });

try {
  for (const route of routes) {
    const response = await page.goto(base + route, { waitUntil: "domcontentloaded" });
    if (!response || response.status() >= 400) throw new Error("Page failed: " + route + " (" + (response?.status() ?? "no response") + ")");
    await page.waitForTimeout(100);
    const title = await page.title();
    if (!title) throw new Error("Missing page title: " + route);
    if (errors.length) throw new Error("Browser JavaScript error on " + route + ": " + errors.join(" | "));
  }

  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  if (await page.locator("#bogo").count() !== 0) throw new Error("Removed BOGO campaign section is still visible.");
  const categoryButtons = page.locator(".category-button");
  if (await categoryButtons.count() !== 7) throw new Error("Expected seven homepage category buttons.");
  const categoryImages = page.locator(".category-button img");
  if (await categoryImages.count() !== 7) throw new Error("Expected seven photographic category images.");
  for (const image of await categoryImages.all()) {
    const loaded = await image.evaluate(img => img.complete && img.naturalWidth > 0);
    if (!loaded) throw new Error("A homepage category photograph failed to load.");
  }
  if (await page.locator(".product").count() !== 8) throw new Error("Expected eight KPM catalogue products on the storefront.");
  if (await page.locator(".product-filter").count() < 1) throw new Error("Product category filters are missing.");
  await page.locator(".add").first().click();
  if ((await page.locator("#cart-count").innerText()).trim() !== "1") throw new Error("Add-to-bag did not update cart count.");
  await page.locator(".cart-drawer").waitFor({ state: "visible" });
  if (!(await page.locator(".cart-drawer").innerText()).includes("Fresh Coconut")) throw new Error("Added product is missing from the cart drawer.");
  await page.locator(".cart-continue").click();
  await page.locator(".cart-drawer").waitFor({ state: "detached" });

  await page.goto(base + "/admin/#whatsapp", { waitUntil: "domcontentloaded" });
  await page.locator("#tab-whatsapp.active").waitFor({ state: "attached" });

  // Exercise the existing partner/admin navigation, not just their page loads.
  await page.goto(base + "/partner/", { waitUntil: "domcontentloaded" });
  await page.locator('button[data-tab="onboarding"]').click();
  await page.locator("#tab-onboarding.active").waitFor({ state: "attached" });
  await page.locator('button[data-tab="products"]').click();
  await page.locator("#tab-products.active").waitFor({ state: "attached" });
  if (!(await page.locator("#tab-products").innerText()).includes("Add product")) {
    throw new Error("Partner product workspace is not reachable.");
  }

  await page.goto(base + "/admin/", { waitUntil: "domcontentloaded" });
  await page.locator('button[data-tab="products"]').click();
  await page.locator("#tab-products.active").waitFor({ state: "attached" });
  if (!(await page.locator("#tab-products").innerText()).toLowerCase().includes("categor")) {
    throw new Error("Admin products and categories workspace is not reachable.");
  }

  await page.route("https://api.postalpincode.in/pincode/600001", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([{ Status: "Success", PostOffice: [{ Name: "Chennai GPO", District: "Chennai", State: "Tamil Nadu" }] }])
  }));
  await page.evaluate(() => sessionStorage.setItem("kpm-checkout-preview", JSON.stringify([{ id: "TEST-1", title: "Fresh Coconut", price: 30, seller: "KPM Naturals", qty: 1 }])));
  const checkoutResponse = await page.goto(base + "/customer/checkout/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("domcontentloaded");
  const pinCount = await page.locator("#delivery-pin").count();
  if (!checkoutResponse || checkoutResponse.status() >= 400 || pinCount !== 1) {
    const diagnostic = await page.locator("body").innerText().catch(() => "body unavailable");
    throw new Error("Checkout PIN field missing. URL=" + page.url() + "; title=" + await page.title() + "; status=" + checkoutResponse?.status() + "; matching fields=" + pinCount + "; body=" + diagnostic.slice(0, 1200));
  }
  await page.locator("#delivery-pin").waitFor({ state: "visible", timeout: 5000 });
  await page.locator("#delivery-pin").fill("600001");
  await page.getByText("PIN code found", { exact: false }).waitFor({ state: "visible", timeout: 5000 });
  if (await page.locator("#delivery-state").inputValue() !== "Tamil Nadu") throw new Error("PIN lookup did not populate State.");
  if (await page.locator("#delivery-district").inputValue() !== "Chennai") throw new Error("PIN lookup did not populate District.");
  await page.locator("#delivery-village").selectOption("__manual__");
  if (!(await page.locator("#delivery-village-manual").isVisible())) throw new Error("Manual post-office entry fallback did not open.");

  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/", "/customer/login/", "/customer/checkout/", "/partner/", "/admin/"]) {
    await page.goto(base + route, { waitUntil: "domcontentloaded" });
    if (errors.length) throw new Error("Mobile browser JavaScript error on " + route + ": " + errors.join(" | "));
  }
  console.log("Browser smoke tests passed: " + routes.length + " routes, homepage catalogue/cart, WhatsApp deep link, PIN lookup/manual fallback, and mobile page loads.");
} finally {
  await browser.close();
}
