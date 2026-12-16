import { PREVIEW_ASSETS } from "./preview-assets.js";

export function previewUIEnabled(env, url) {
  return env.ENVIRONMENT === "preview" && env.PREVIEW_UI_ENABLED === "true" &&
    typeof env.PREVIEW_UI_ORIGIN === "string" && url.origin === env.PREVIEW_UI_ORIGIN;
}

export function handlePreviewUI(request, env, url) {
  if (!previewUIEnabled(env, url) || !["GET","HEAD"].includes(request.method)) return null;
  if (url.pathname === "/preview" || url.pathname === "/preview/" || url.pathname === "/preview/commerce") {
    return new Response(null, {status:302,headers:{location:"/preview/commerce/"+url.search,"cache-control":"no-store"}});
  }
  const asset = Object.hasOwn(PREVIEW_ASSETS,url.pathname) ? PREVIEW_ASSETS[url.pathname] : null;
  if (!asset) return null;
  return new Response(request.method==="HEAD"?null:asset.body, {headers:{
    "content-type":asset.type, "cache-control":"no-store",
    "x-content-type-options":"nosniff", "x-frame-options":"DENY",
    "referrer-policy":"no-referrer",
    "permissions-policy":"microphone=(self), camera=(), geolocation=()",
    "content-security-policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
  }});
}
