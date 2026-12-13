import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const errors = [];
const htmlFiles = [];
const jsFiles = [];
const dynamicAnchors = new Set(["cart", "cart-drawer", "categories"]);

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", ".wrangler"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith(".html")) htmlFiles.push(full);
    else if (entry.isFile() && /\.(?:js|mjs|cjs)$/.test(entry.name)) jsFiles.push(full);
  }
}
walk(root);
const rel = p => path.relative(root, p).split(path.sep).join("/");
const pages = new Map();

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  const markup = html.replace(/<script\b(?![^>]*\bsrc=)[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "");
  let scriptIndex = 0;
  for (const scriptMatch of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    scriptIndex += 1;
    if (!scriptMatch[2].trim()) continue;
    try {
      new vm.Script(scriptMatch[2], { filename: rel(file) + ":inline-" + scriptIndex });
    } catch (error) {
      errors.push("Inline JavaScript syntax in " + rel(file) + " script " + scriptIndex + ": " + error.stack);
    }
  }
  const ids = new Set();
  for (const match of markup.matchAll(/\bid=["']([^"']+)["']/gi)) {
    if (ids.has(match[1])) errors.push('Duplicate id "' + match[1] + '" in ' + rel(file));
    ids.add(match[1]);
  }
  pages.set(rel(file), { html, ids });
}

function resolveLocal(sourceFile, raw) {
  const value = raw.trim().replace(/&amp;/g, "&");
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)) return null;
  const clean = decodeURIComponent(value.split("#")[0].split("?")[0]);
  const fragment = value.includes("#") ? decodeURIComponent(value.split("#")[1]) : "";
  if (!clean) return { target: rel(sourceFile), fragment };
  if (clean.startsWith("/")) {
    if (!clean.startsWith("/KPM-design/")) {
      errors.push("Project-site absolute path may break GitHub Pages: " + rel(sourceFile) + " -> " + value);
      return null;
    }
    return { target: clean.slice("/KPM-design/".length), fragment };
  }
  return { target: path.posix.normalize(path.posix.join(path.posix.dirname(rel(sourceFile)), clean)), fragment };
}

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  const markup = html.replace(/<script\b(?![^>]*\bsrc=)[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "");
  for (const match of markup.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) {
    const resolved = resolveLocal(file, match[1]);
    if (!resolved) continue;
    let target = resolved.target;
    if (target.endsWith("/")) target += "index.html";
    else if (!path.posix.extname(target) && pages.has(target + "/index.html")) target += "/index.html";
    if (!fs.existsSync(path.join(root, target))) {
      errors.push("Missing local asset/page: " + rel(file) + " -> " + match[1] + " (resolved " + target + ")");
      continue;
    }
    if (resolved.fragment && !dynamicAnchors.has(resolved.fragment)) {
      const targetPage = pages.get(target);
      if (targetPage && !targetPage.ids.has(resolved.fragment)) errors.push("Missing anchor #" + resolved.fragment + ": " + rel(file) + " -> " + target);
    }
  }
}

const publicHtml = pages.get("index.html")?.html || "";
if (/href=["'][^"']*(?:^|\/)admin(?:\/|["'])/i.test(publicHtml) || /href=["'][^"']*(?:^|\/)partner(?:\/|["'])/i.test(publicHtml)) {
  errors.push("Public storefront must not expose Admin or Business Partner portal links.");
}
console.log("Scanned " + htmlFiles.length + " HTML pages and " + jsFiles.length + " JavaScript files.");
if (errors.length) {
  console.error(errors.map((e, i) => (i + 1) + ". " + e).join("\n"));
  process.exit(1);
}
console.log("Frontend static smoke checks passed.");
