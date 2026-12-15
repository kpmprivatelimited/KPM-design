import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = path => readFileSync(resolve(root, path), "utf8");

// Preserve the authored design; exclude demo scripts, sample rows and local-storage mutations.
function adminDesign(loginHtml) {
  const source=read("admin/index.html");
  const styles=[...source.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join("\n");
  const header=source.match(/<header class="top">[\s\S]*?<\/header>/)[0]
    .replace('href="../"','href="https://kpmprivatelimited.github.io/KPM-design/"')
    .replace('href="../"','href="https://kpmprivatelimited.github.io/KPM-design/"')
    .replace('<small>','<small id="portal-brand">').replace("Admin preview","Secure admin preview");
  const nav=source.match(/<aside>[\s\S]*?<\/aside>/)[0]
    .replace('<nav class="nav"','<nav id="portal-menu" class="nav"')
    .replace(/onclick="location.href='([^']+)'"/g,(_,path)=>'data-tab="'+path.replace("/","")+'"');
  const dashboard=source.slice(source.indexOf('<section id="tab-dashboard"'),source.indexOf('<section id="tab-partners"'))
    .replace('id="tab-dashboard" class="tab active"','id="overview" class="tab active"')
    .replace('<h1>Order monitoring dashboard','<h1 id="heading">Order monitoring dashboard')
    .replace("FRONTEND PREVIEW · SAMPLE DATA","SECURE PREVIEW · DATABASE RECORDS")
    .replace("Illustrative INR value","Order request value")
    .replace("Search order ID or customer","Search order ID")
    .replace("Customer</th>","Items</th>")
    .replace("Illustrative amount","Not connected")
    .replace("Track sales, order progress, returns and refunds across selected dates.","Track authenticated order requests across selected dates.")
    .replace("Date filters use the order creation date. Choose Custom range to enter your own dates.","Date filters use India time and the latest 100 available order records. Choose Custom range to enter your own dates.")
    .replace("Verify payment status and issue refunds through the configured payment provider.","Refund processing is not connected; manual UPI verification is available in Payments.")
    .replace("No return or refund cases in this period.","Return and refund records are not connected.")
    .replace(/<div class="notice" style="margin-top:14px">[\s\S]*?<\/div>/,'<div class="notice" style="margin-top:14px">Isolated preview. Database records may be test data. No real payments or dispatch should be initiated. Unconnected metrics are marked unavailable.</div>');
  const login=loginHtml.match(/<section id="login">[\s\S]*?<\/section>/)[0].replace('<h2>Secure sign in</h2>','<h2>Secure admin sign in</h2><p>Isolated preview. Sign in with your registered administrator email and authenticator. Do not transfer real money for testing.</p>');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KPM Admin Portal</title><style>'+styles+`[hidden]{display:none!important}body{font-family:"DM Sans",system-ui,sans-serif}.brand,.pagehead h1,.panel h2,.stat strong{font-family:"Playfair Display",Georgia,serif}#login{margin:45px auto;max-width:550px;background:white;border:1px solid var(--line);border-radius:12px;padding:24px}#login label{display:block;margin:12px 0 5px;font-weight:700}#login input,#inventory input,#services input,#services select{padding:9px;border:1px solid var(--line);border-radius:7px;max-width:100%}#login button,#inventory button,#orders button,#services button,.session-actions button{background:var(--g);border:0;border-radius:7px;color:white;padding:10px 12px;font-weight:600;cursor:pointer;margin:6px}button:disabled{opacity:.5;cursor:not-allowed}#message{margin:14px auto;max-width:1100px;color:var(--red);white-space:pre-wrap}#message:empty{display:none}.session-actions{display:flex;justify-content:flex-end;gap:8px;margin-bottom:8px}.line{border-bottom:1px solid var(--line);padding:14px 0;overflow-wrap:anywhere}#services section{background:#fff;border:1px solid var(--line);border-radius:9px;padding:14px}#services a{color:var(--g);overflow-wrap:anywhere}.secret{overflow-wrap:anywhere}#portal-menu{white-space:nowrap}</style></head><body data-admin-design="true">`+header+'<p id="message" role="status" aria-live="polite"></p>'+login+'<div id="workspace" class="shell" hidden>'+nav+'<main><div class="session-actions"><button id="refresh">Refresh records</button><button id="logout">Sign out</button></div>'+dashboard+'<section id="inventory" class="panel" hidden></section><section id="orders" class="panel" hidden></section><section id="services" class="panel" hidden></section><section id="unavailable" class="panel" hidden><h2 id="unavailable-title"></h2><p>This module is not connected to the authenticated backend yet. No sample records or local-only mutations are shown.</p></section></main></div><script src="../assets/kpm-services.js" defer></script><script src="../assets/live-admin-ui.js" defer></script><script src="../assets/live-commerce.js" defer></script></body></html>';
}

export function previewAssets() {
  const source = read("commerce/index.html");
  const html = source
    .replaceAll('href="../"', 'href="https://kpmprivatelimited.github.io/KPM-design/"')
    .replace("Request-only marketplace. Orders require admin review; no payment or dispatch is initiated.",
      "Isolated preview. Orders require admin review. Manual UPI is available only for approved orders; no automatic payment or dispatch occurs. Do not transfer real money for testing.");
  const client = read("assets/live-commerce.js").replace(
    'const origin="https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev";',
    "const origin=location.origin;"
  );
  if (html === source || !client.includes("const origin=location.origin;")) throw new Error("Preview source transformation failed.");
  return {
    ...Object.fromEntries(["commerce","customer","partner"].map(role=>["/preview/"+role+"/",{type:"text/html; charset=utf-8",body:html}])) ,
    "/preview/admin/": {type:"text/html; charset=utf-8",body:adminDesign(html)},
    "/preview/assets/live-admin-ui.js": {type:"text/javascript; charset=utf-8",body:read("assets/live-admin-ui.js")},
    "/preview/assets/live-commerce.js": { type: "text/javascript; charset=utf-8", body: client },
    "/preview/assets/kpm-services.js": { type: "text/javascript; charset=utf-8", body: read("assets/kpm-services.js") }
  };
}
export function renderPreviewAssets() {
  return "// Generated by scripts/build-preview-ui.mjs. Edit the original workspace sources and regenerate.\nexport const PREVIEW_ASSETS = " + JSON.stringify(previewAssets(), null, 2) + ";\n";
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = resolve(root, "backend/src/preview-assets.js");
  const content = renderPreviewAssets();
  if (process.argv.includes("--check")) {
    if (readFileSync(output, "utf8") !== content) throw new Error("Preview UI is stale; regenerate it.");
    console.log("Preview UI assets match source.");
  } else writeFileSync(output, content);
}
