import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.js";
import { renderPreviewAssets } from "../../scripts/build-preview-ui.mjs";

const origin="https://preview.example.test";
const env={ENVIRONMENT:"preview",PREVIEW_UI_ENABLED:"true",PREVIEW_UI_ORIGIN:origin,ALLOWED_ORIGIN:"https://store.example.test"};
test("preview UI matches the maintained source",()=>{
  assert.equal(readFileSync(new URL("../src/preview-assets.js",import.meta.url),"utf8"),renderPreviewAssets());
});
test("preview UI renders on only the expressly configured preview hostname",async()=>{
  const response=await worker.fetch(new Request(origin+"/preview/commerce/?role=admin"),env);
  assert.equal(response.status,200);
  assert.match(await response.text(),/Isolated preview\./);
  assert.match(response.headers.get("content-security-policy"),/frame-ancestors 'none'/);
  assert.equal(response.headers.get("x-content-type-options"),"nosniff");
  assert.match(response.headers.get("permissions-policy"),/microphone=\(self\)/);
  for(const role of ["admin","customer","partner"]){const r=await worker.fetch(new Request(origin+"/preview/"+role+"/"),env);assert.equal(r.status,200);assert.match(await r.text(),/id="portal-menu"/);}
  const admin=await (await worker.fetch(new Request(origin+"/preview/admin/"),env)).text();
  assert.match(admin,/id="order-kpis"/);assert.match(admin,/Business partners/);assert.doesNotMatch(admin,/Sample Partner One|FRONTEND PREVIEW · SAMPLE DATA|onclick=/);
  for(const file of ["live-commerce.js","kpm-services.js","live-admin-ui.js"]){
    const r=await worker.fetch(new Request(origin+"/preview/assets/"+file),env);
    assert.equal(r.status,200);
    assert.match(r.headers.get("content-type"),/text\/javascript/);
  }
  for(const cfg of [{...env,ENVIRONMENT:"production"},{...env,PREVIEW_UI_ENABLED:"false"}])
    assert.equal((await worker.fetch(new Request(origin+"/preview/commerce/"),cfg)).status,404);
  assert.equal((await worker.fetch(new Request("https://other.example.test/preview/commerce/"),env)).status,404);
  assert.equal((await worker.fetch(new Request(origin+"/preview/assets/unknown.js"),env)).status,404);
  assert.equal((await worker.fetch(new Request(origin+"/preview/commerce/",{method:"POST"}),env)).status,404);
});
test("same-origin preview requests pass the origin gate but foreign origins do not",async()=>{
  for(const allowedOrigin of [origin,env.ALLOWED_ORIGIN]){
    const response=await worker.fetch(new Request(origin+"/api/auth/me",{headers:{Origin:allowedOrigin}}),env);
    assert.equal(response.status,503); // actual authentication remains gated by configured auth and DB
  }
  for(const other of ["https://attacker.example.test","null"]){
    const response=await worker.fetch(new Request(origin+"/api/auth/me",{headers:{Origin:other}}),env);
    assert.equal(response.status,403);
  }
  const denied=await worker.fetch(new Request("https://other.example.test/api/auth/me",{headers:{Origin:origin}}),env);
  assert.equal(denied.status,403);
});
