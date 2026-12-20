import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import worker from "./src/index.js";

const db = new DatabaseSync(":memory:");
db.exec(readFileSync(
  new URL("./schema.sql", import.meta.url), "utf8"
));

const DB = {
  prepare(query) {
    const s = db.prepare(query);
    let args = [];
    return {
      bind(...a) { args = a; return this; },
      first: () => s.get(...args),
      all: () => ({ results: s.all(...args) }),
      run: () => ({ meta: s.run(...args) })
    };
  },
  batch: statements => statements.map(s => s.run())
};

const origin = "https://portal.example";
const env = {
  DB,
  ALLOWED_ORIGINS: origin,
  KPM_AUTH_API_ORIGIN: "https://auth.example",
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_CLIENT_SECRET: "test",
  GOOGLE_REFRESH_TOKEN: "test",
  GOOGLE_DRIVE_FOLDER_ID: "test-folder"
};

const users = {
  a: "customer",
  b: "partner",
  c: "admin",
  d: "admin",
  e: "customer"
};

let uploads = 0;

globalThis.fetch = async (url, options = {}) => {
  url = String(url);

  if (url.startsWith("https://auth.example/")) {
    const id = new Headers(options.headers)
      .get("authorization").at(-1);
    return Response.json({
      user: {
        id,
        role: users[id],
        superAdmin: id === "d"
      }
    });
  }

  if (url.startsWith("https://oauth2.googleapis.com/"))
    return Response.json({ access_token: "test-token" });

  if (url.startsWith("https://www.googleapis.com/upload/")) {
    uploads++;
    return Response.json({
      id: "private-drive-" + uploads,
      name: "test.txt",
      size: "8"
    });
  }

  if (url.includes("alt=media"))
    return new Response("KPM test");

  throw Error("Unexpected external request");
};

async function call(user, path, method = "GET", body) {
  const headers = new Headers({
    Origin: origin,
    Authorization: "Bearer " + user.repeat(64)
  });

  if (body instanceof FormData) {
    const encoded = new Response(body);
    body = await encoded.arrayBuffer();
    headers.set("Content-Type",
      encoded.headers.get("Content-Type"));
    headers.set("Content-Length", String(body.byteLength));
  } else if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }

  return worker.fetch(new Request(
    "https://support.example/api/support/" + path,
    { method, headers, body }
  ), env);
}

function attachment(name, content = "KPM test") {
  const form = new FormData();
  form.append("file", new File([content], name));
  return form;
}

const a = (await (await call(
  "a", "conversations", "POST", {}
)).json()).id;

const b = (await (await call(
  "b", "conversations", "POST", {}
)).json()).id;

const path = "conversations/" + a + "/";
const partnerPath = "conversations/" + b + "/";

const upload = await call(
  "a", path + "attachments", "POST",
  attachment("test.txt")
);

assert.equal(upload.status, 201);
const { id } = await upload.json();
console.log("Customer upload: PASS");

const download = path + "attachments?messageId=" + id;

const own = await call("a", download);
assert.equal(own.status, 200);
assert.equal(await own.text(), "KPM test");
assert.equal(own.headers.get("Cache-Control"),
  "private, no-store");
console.log("Customer download: PASS");

for (const actor of ["b", "e", "c"]) {
  assert.equal((await call(actor, download)).status, 403);
}
console.log("Unauthorized downloads blocked: PASS");

assert.equal((await call(
  "b", path + "attachments", "POST",
  attachment("test.txt")
)).status, 403);

assert.equal((await call(
  "b", partnerPath + "attachments", "POST",
  attachment("partner.txt")
)).status, 201);

console.log("Partner isolation and upload: PASS");

assert.equal((await call("d", download)).status, 200);

assert.equal((await call(
  "d", "access", "PATCH",
  { userId: "c", enabled: true }
)).status, 200);

assert.equal((await call("c", download)).status, 200);
console.log("Admin and Super Admin access: PASS");

assert.equal((await call(
  "a", path + "attachments", "POST",
  attachment("unsafe.exe")
)).status, 415);

assert.equal((await call(
  "a", path + "attachments", "POST",
  attachment("empty.txt", "")
)).status, 400);

const large = await call(
  "a", path + "attachments", "POST",
  attachment("large.txt", new Uint8Array(11 * 1024 * 1024))
);

assert.equal(large.status, 413);
assert.equal(uploads, 2);
console.log("File restrictions: PASS");

const messages = await (await call(
  "a", path + "messages"
)).json();

assert(!JSON.stringify(messages).includes("private-drive-"));
console.log("Private storage ID protection: PASS");


const legacyMessage = (await (await call(
  "a", path + "messages"
)).json()).messages[0];

assert(legacyMessage);
assert.equal((await call(
  "b", path + "attachments?messageId=" + legacyMessage.id
)).status, 403);

console.log("Additional attachment isolation: PASS");

console.log("ALL ATTACHMENT SECURITY TESTS PASSED");

db.exec(readFileSync(new URL("./migrations/003-drive-check.sql",import.meta.url),"utf8"));
const probe=async()=>{
 const work=[];
 const health=await worker.fetch(new Request("https://support.test/health"),{...env,SUPPORT_ENV:"production"},{waitUntil:p=>work.push(p)});
 assert.equal((await health.text()).includes("drive"),false);
 await Promise.all(work);
 return db.prepare("SELECT status FROM support_provider_health").get().status;
};
let folderChecks=0;
globalThis.fetch=async(url)=>{
 if(url.includes("oauth2.googleapis.com"))return Response.json({access_token:"dummy"});
 assert.ok(url.includes("drive/v3/files/test-folder?"));
 folderChecks++;
 return Response.json({mimeType:"application/vnd.google-apps.folder",trashed:false,capabilities:{canAddChildren:folderChecks===1}});
};
assert.equal(await probe(),"ready");
assert.equal(await probe(),"ready");
assert.equal(folderChecks,1);
db.exec("UPDATE support_provider_health SET checked_at=0");
assert.equal(await probe(),"folder_not_writable");
console.log("Private, throttled Drive readiness check: PASS");

const {getDriveToken,checkDriveAccess}=await import("./src/google-drive.js");
globalThis.fetch=async(url,options)=>{
 assert.equal(url,"https://oauth2.googleapis.com/token");
 assert.equal(options.redirect,"manual");
 assert.equal(typeof options.body,"string");
 assert.deepEqual(Object.fromEntries(new URLSearchParams(options.body)), {
   client_id:"client",client_secret:"a+b=c",refresh_token:"1//a&b",grant_type:"refresh_token"
 });
 return Response.json({access_token:"dummy"});
};
assert.equal(await getDriveToken({
 GOOGLE_CLIENT_ID:'  "client"\r\n',GOOGLE_CLIENT_SECRET:"GOOGLE_CLIENT_SECRET='a+b=c'",
 GOOGLE_REFRESH_TOKEN:" 1//a&b\n"
}),"dummy");
for(const [reason,status] of [["invalid_client","invalid_client"],["invalid_grant","reauthorize"],
 ["unauthorized_client","client_denied"],["unknown_private_value","token_http_400"]]){
 db.exec("UPDATE support_provider_health SET checked_at=unixepoch()-301");
 globalThis.fetch=async()=>Response.json({error:reason},{status:400});
 assert.equal(await probe(),status);
 await assert.rejects(getDriveToken(env),e=>e.message==="Google Drive authorization failed");
}
db.exec("UPDATE support_provider_health SET checked_at=unixepoch()-45");
globalThis.fetch=async()=>{throw Error("not public")};
assert.equal(await probe(),"token_http_400");
await checkDriveAccess(env,true);
assert.equal(db.prepare("SELECT status FROM support_provider_health").get().status,"token_endpoint_unreachable");
console.log("OAuth refresh formatting, private diagnostics and retry limits: PASS");

let attempts=0;
globalThis.fetch=async(url,options)=>{
 assert.equal(options.redirect,"manual");
 attempts++;
 return new Response(null,{status:307,headers:{Location:"https://redirect.example.test/"}});
};
await assert.rejects(getDriveToken(env),e=>e.status==="token_redirect");
assert.equal(attempts,1);
console.log("Worker-compatible request rejects redirects without replay: PASS");
