/** Read-only KPM API client. Public URL only; never put API keys in the Expo bundle. */
declare const process: { env: { EXPO_PUBLIC_KPM_API_URL?: string } };
const raw = process.env.EXPO_PUBLIC_KPM_API_URL?.trim() || "";
export const apiConfigured = raw.length > 0;
function baseUrl(): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("Configure an HTTPS API origin without a path or credentials.");
  }
  return url.origin;
}
async function read(path: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", stop);
  const timeout = setTimeout(stop, 12000);
  try {
    const response = await fetch(baseUrl() + path, {
      headers: { Accept: "application/json" }, signal: controller.signal
    });
    if (!response.ok) throw new Error("KPM API unavailable (" + response.status + ")");
    return await response.json();
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", stop);
  }
}
type ObjectRecord = Record<string, unknown>;
const record = (value: unknown): ObjectRecord => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid KPM response.");
  return value as ObjectRecord;
};
const string = (value: unknown): string => {
  if (typeof value !== "string") throw new Error("Invalid KPM response text.");
  return value;
};
const integer = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid KPM response number.");
  return value;
};
const rows = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw new Error("Invalid KPM catalogue response.");
  return value;
};
export type ApiCategory = {id:string;name:string;productCount:number};
export type CatalogueItem = {id:string;categoryId:string;icon:string;name:string;detail:string;price:number;old:number;tag:string;description:string;stock:number};
export async function getCategories(signal?: AbortSignal): Promise<ApiCategory[]> {
  const data = rows(record(await read("/api/categories", signal)).data);
  return data.map(entry => {
    const c = record(entry);
    return {id:string(c.id), name:string(c.name), productCount:integer(c.productCount)};
  });
}
export async function checkCatalogueConnection(signal?: AbortSignal): Promise<void> {
  const h = record(await read("/api/health", signal));
  if (h.ok !== true || h.databaseConfigured !== true) throw new Error("KPM database unavailable.");
  // A successful health response alone does not prove that the database schema is ready.
  await getCategories(signal);
}
export async function getCatalogue(signal?: AbortSignal): Promise<CatalogueItem[]> {
  const products: CatalogueItem[] = [];
  for (let page = 1; page <= 10; page++) {
    const response = record(await read("/api/products?page=" + page + "&limit=100", signal));
    const items = rows(response.data);
    for (const entry of items) {
      const p = record(entry);
      const cat = p.category === null ? null : record(p.category);
      const ownership = string(p.ownershipType);
      const description = p.description === null ? "" : string(p.description);
      for (const item of rows(p.variants)) {
        const v = record(item);
        if (v.currency !== "INR") continue;
        const price = integer(v.priceMinor) / 100;
        const attributes = v.attributes && typeof v.attributes === "object" && !Array.isArray(v.attributes)
          ? Object.values(v.attributes).filter(x => typeof x === "string" || typeof x === "number").join(" · ") : "";
        products.push({
          id: string(v.id), categoryId: cat ? string(cat.id) : "", icon: "▦",
          name:string(p.name), detail: [attributes, cat ? string(cat.name) : "", ownership === "kpm" ? "KPM owned" : "Marketplace partner"].filter(Boolean).join(" · "),
          price, old: price, stock: integer(v.stockQuantity), tag: ownership === "kpm" ? "KPM OWNED" : "MARKETPLACE", description
        });
      }
    }
    if (items.length < 100) return products;
  }
  // Avoid silently presenting a partial catalogue as complete.
  throw new Error("Catalogue exceeds the current mobile browsing limit.");
}

type CustomerSession={token:string;expiresInSeconds:number;user:{id:string;role:"customer"}};
async function authCall(path:string, payload:Record<string,unknown>, token?:string):Promise<unknown>{
 if(!apiConfigured)throw new Error("KPM authentication is not configured.");
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
 try{
  const reply=await fetch(baseUrl()+path,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(payload),signal:controller.signal});
  if(!reply.ok){
   if(reply.status===503)throw new Error("OTP service is not available yet.");
   if(reply.status===429)throw new Error("Too many requests. Please try again later.");
   if(reply.status===401)throw new Error("Invalid or expired code. Request a new code if needed.");
   if(reply.status===400)throw new Error("Enter valid contact details.");
   throw new Error("Authentication could not be completed.");
  }
  return await reply.json();
 } finally {clearTimeout(timeout);}
}
export async function requestCustomerOtp(channel:"email"|"sms",destination:string):Promise<string>{
 const result=record(await authCall("/api/auth/otp/request",{channel,destination}));
 const challenge=string(result.challengeId);
 if(!/^[0-9a-f-]{36}$/.test(challenge))throw new Error("Invalid KPM verification response.");
 return challenge;
}
export async function verifyCustomerOtp(challengeId:string,code:string):Promise<CustomerSession>{
 const result=record(await authCall("/api/auth/otp/verify",{challengeId,code}));
 const user=record(result.user),token=string(result.token),expiresInSeconds=integer(result.expiresInSeconds);
 if(user.role!=="customer"||!/^[0-9a-f]{64}$/.test(token)||expiresInSeconds<1)throw new Error("Invalid KPM session response.");
 return {token,expiresInSeconds,user:{id:string(user.id),role:"customer"}};
}
export async function logoutCustomer(token:string):Promise<void>{await authCall("/api/auth/logout",{},token);}

export type OrderRequest = {id:string;status:string;totalMinor:number;items:{variantId:string;name:string;quantity:number;unitPriceMinor:number}[]};
async function commerceCall(path:string,token:string,method="GET",payload?:Record<string,unknown>):Promise<ObjectRecord>{
 if(!apiConfigured)throw new Error("Order service is not configured.");
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
 try{
  const response=await fetch(baseUrl()+"/api/commerce/"+path,{method,headers:{Accept:"application/json",Authorization:"Bearer "+token,...(payload?{"Content-Type":"application/json"}:{})},body:payload?JSON.stringify(payload):undefined,signal:controller.signal});
  if(!response.ok){
   if(response.status===503)throw new Error("Order requests are not enabled yet.");
   if(response.status===401)throw new Error("Session expired. Sign in again.");
   if(response.status===409)throw new Error("Stock or order status changed. Refresh before retrying.");
   if(response.status===429)throw new Error("Too many open requests. Please wait for review.");
   throw new Error("Order operation could not be completed.");
  }
  return record(await response.json());
 }finally{clearTimeout(timeout);}
}
export async function submitOrderRequest(token:string,requestKey:string,items:{variantId:string;quantity:number}[]){
 const r=await commerceCall("orders",token,"POST",{requestKey,items});
 return {id:string(r.id),status:string(r.status),totalMinor:integer(r.totalMinor)};
}
export async function listOrderRequests(token:string):Promise<OrderRequest[]>{
 const r=await commerceCall("orders?limit=100",token);
 return rows(r.data).map(x=>{const o=record(x);return {id:string(o.id),status:string(o.status),totalMinor:integer(o.totalMinor),items:rows(o.items).map(y=>{const i=record(y);return {variantId:string(i.variantId),name:typeof i.name==="string"?i.name:"Product",quantity:integer(i.quantity),unitPriceMinor:integer(i.unitPriceMinor)};})};});
}
export async function cancelOrderRequest(token:string,id:string){
 await commerceCall("orders/"+encodeURIComponent(id),token,"PATCH",{status:"cancelled"});
}
