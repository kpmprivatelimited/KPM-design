import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname,resolve,sep} from "node:path";
import {pathToFileURL} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".json":"application/json"};
const root=resolve(new URL("..",import.meta.url).pathname);
const server=createServer(async(req,res)=>{
 try{
  let path=decodeURIComponent(new URL(req.url,"http://127.0.0.1/").pathname);
  if(path.endsWith("/"))path+="index.html";const file=resolve(root,"."+path);
  if(!file.startsWith(root+sep))throw Error();
  res.writeHead(200,{"Content-Type":types[extname(file)]||"application/octet-stream"});
  res.end(await readFile(file));
 }catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});
  let fail=false,orderAttempts=0,plannedRequests=0,coreRequests=0,planMode="normal",emptyCore=false;
  let releaseStale,releaseEmpty;const staleWait=new Promise(r=>{releaseStale=r}),emptyWait=new Promise(r=>{releaseEmpty=r});
  let releasePlanned;const plannedWait=new Promise(r=>{releasePlanned=r});
  const plannedId="planned-12345678-1234-1234-1234-123456789abc";
  const cat={id:"test-category",name:"Synthetic category"};
  const existing={id:"existing",name:"Existing coconut",category:cat,ownershipType:"kpm",variants:[{id:"real",priceMinor:4000,stockQuantity:2}]};
  const empty={id:"soldout",name:"Verified zero-stock product",category:cat,ownershipType:"kpm",variants:[{id:"zero",priceMinor:2300,stockQuantity:0}]};
  await page.route("**/*",async route=>{
   const url=new URL(route.request().url());
   if(url.origin===base)return route.continue();
   if(url.hostname!=="kpm-marketplace-api-preview.kpmprivatelimited.workers.dev")return route.abort();
   const headers={"Access-Control-Allow-Origin":base};
   const respond=(status,data)=>route.fulfill({status,headers,json:{data}});
   if(url.pathname==="/api/categories")return respond(200,[cat]);
   if(url.pathname==="/api/products"){coreRequests++;return respond(200,emptyCore?[]:[existing,empty])}
   if(url.pathname==="/api/planned-products"){
    plannedRequests++;
    const row=name=>({id:plannedId,name,categoryId:cat.id,availability:"not_yet_available",priceMinor:null,stockQuantity:null});
    if(planMode==='stale-first'){planMode='stale-second';await staleWait;return respond(200,[row('Stale planned row')])}
    if(planMode==='stale-second')return respond(200,[row('Fresh planned row')]);
    if(planMode==='timeout'){await new Promise(r=>setTimeout(r,3400));try{return respond(200,[row('Too late row')])}catch{return}}
    if(planMode==='empty-core'){await emptyWait;return respond(200,[row('Only optional row')])}
    if(!fail)await plannedWait;
    return fail?respond(503,[]):respond(200,[{id:plannedId,name:"Illustrative rice",description:"Reference example",categoryId:cat.id,availability:"not_yet_available",priceMinor:null,stockQuantity:null},{id:"planned-00000000-0000-0000-0000-000000000001",name:"Invalid priced draft",categoryId:cat.id,availability:"not_yet_available",priceMinor:1,stockQuantity:null}]);
   }
   if(url.pathname==="/api/commerce/orders"){orderAttempts++;return respond(409,[])}
   return respond(200,[]);
  });
  await page.goto(base,{waitUntil:"domcontentloaded"});
  await page.locator('button[data-group="cat:test-category"]').first().waitFor();
  await page.locator('button[data-group="cat:test-category"]').first().click();
  const all=page.locator("#items article.product");
  await all.first().waitFor();
  // Core catalogue renders before a deliberately held optional request.
  assert.equal(await all.count(),2);
  assert.equal(plannedRequests,1);assert.equal(coreRequests,1);
  assert.match(await page.locator('#num').innerText(),/loading additional listings/);
  await page.locator('#sort').selectOption('high');
  // A late result must not rebuild open product detail or quantity controls.
  const actual=all.filter({hasText:'Existing coconut'});
  await actual.locator('button.open').click();
  await page.getByRole('button',{name:'Increase quantity'}).click();
  releasePlanned();
  await page.waitForTimeout(250);
  assert.equal(await all.count(),2);
  assert.equal(await page.locator('dialog .step b').textContent(),'2');
  await page.locator('#close').click();
  await all.filter({hasText:'Illustrative rice'}).waitFor();
  assert.equal(await all.count(),3);assert.equal(plannedRequests,1);assert.equal(coreRequests,1);
  assert.equal(await page.locator('#sort').inputValue(),'high');
  assert.match(await page.locator('#listTitle').innerText(),/Synthetic category/);
  assert.equal(await all.filter({hasText:'Invalid priced draft'}).count(),0);
  const planned=all.filter({hasText:"Illustrative rice"});
  assert.match(await planned.innerText(),/Price not announced/);
  assert.match(await planned.innerText(),/Not yet available/);
  assert.equal(await planned.locator("button.add").isDisabled(),true);
  assert.match(await all.filter({hasText:"Verified zero-stock product"}).innerText(),/Out of stock/);
  assert.equal(await all.filter({hasText:"Existing coconut"}).locator("button.add").isDisabled(),false);
  await planned.locator("button.open").click();
  await page.locator("dialog").waitFor({state:"visible"});
  assert.match(await page.locator("dialog").innerText(),/Price and availability will be announced/);
  assert.equal(await page.locator("dialog button.primary").isDisabled(),true);
  assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage.getItem("kpm-bag")||"[]").length),0);
  assert.equal(orderAttempts,0);
  await page.locator('#close').click();
  await planned.locator('button[data-fav]').click();
  assert.equal(await page.evaluate(id=>JSON.parse(sessionStorage.getItem('kpm-wishlist')||'[]').includes(id),plannedId),true);
  fail=true;await page.reload({waitUntil:"domcontentloaded"});
  await page.locator('button[data-group="cat:test-category"]').first().waitFor();
  await page.locator('button[data-group="cat:test-category"]').first().click();
  await all.first().waitFor();
  assert.equal(await all.count(),2);
  assert.match(await all.first().innerText(),/Existing coconut/);
  assert.equal(await page.evaluate(id=>JSON.parse(sessionStorage.getItem('kpm-wishlist')||'[]').includes(id),plannedId),true);
  fail=false;await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('button[data-group="cat:test-category"]').first().waitFor();
  await page.locator('button[data-group="cat:test-category"]').first().click();
  await all.filter({hasText:'Illustrative rice'}).waitFor();
  assert.equal(await all.filter({hasText:'Illustrative rice'}).locator('button[data-fav]').getAttribute('aria-pressed'),'true');
  // Simulate BFCache-style refresh while the optional response is held, then
  // start a second generation. A stale later response must not overwrite it.
  await all.filter({hasText:'Existing coconut'}).locator('button.add').click();
  await page.locator('#close').click();
  const bag=await page.evaluate(()=>sessionStorage.getItem('kpm-bag'));
  assert.equal(JSON.parse(bag)[0].qty,1);
  planMode='stale-first';const initial=plannedRequests;
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await page.waitForFunction(()=>document.querySelector('#num').textContent.includes('loading additional listings'));
  assert.equal(plannedRequests,initial+1);
  await page.locator('#query').fill('Fresh');await page.locator('#query').press('Enter');
  assert.match(await page.locator('#listTitle').innerText(),/Fresh/);
  await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await all.filter({hasText:'Fresh planned row'}).waitFor();releaseStale();await page.waitForTimeout(200);
  assert.equal(await all.filter({hasText:'Stale planned row'}).count(),0);assert.equal(await all.filter({hasText:'Fresh planned row'}).count(),1);
  assert.match(await page.locator('#listTitle').innerText(),/Fresh/);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('kpm-bag')),bag);
  await page.locator('#query').fill('');await page.locator('#query').press('Enter');
  // Optional timeout leaves actual cards usable and does not imply fake stock.
  planMode='timeout';await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await page.waitForFunction(()=>document.querySelector('#num').textContent.includes('loading additional listings'));
  await page.waitForFunction(()=>!document.querySelector('#num').textContent.includes('loading additional listings'),null,{timeout:5000});
  assert.equal(await all.filter({hasText:'Too late row'}).count(),0);assert.equal(await all.filter({hasText:'Existing coconut'}).count(),1);
  // If the core catalogue is genuinely empty, don't claim a final empty result while waiting.
  planMode='empty-core';emptyCore=true;await page.evaluate(()=>dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await page.getByText('Loading additional catalogue listings…',{exact:true}).last().waitFor();
  releaseEmpty();await all.filter({hasText:'Only optional row'}).waitFor();
  assert.equal(await all.filter({hasText:'Only optional row'}).locator('button.add').isDisabled(),true);
  await page.close();
  console.log("Planned catalogue browser",width,"PASS");
 }
 const page=await browser.newPage({viewport:{width:1000,height:900}});
 let rows=[],lastBody;
 await page.route("**/*",async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==base)return route.abort();
  if(url.pathname==="/assets/kpm-login.js"){
   // Synthetic session stub: permission checks use the real API in backend tests.
   return route.fulfill({contentType:"text/javascript",body:"window.KPMAuth={getUser:()=>({access:{products:'full'}}),request:(path,opts)=>fetch(path,opts)};"});
  }
  if(url.pathname.startsWith("/api/commerce/catalogue")){
   const req=route.request(),method=req.method(),path=url.pathname;
   if(path==="/api/commerce/catalogue")return route.fulfill({json:{categories:[{id:"test-category",name:"Synthetic category",active:1}],products:[]}});
   if(path.endsWith("/planned")&&method==="GET")return route.fulfill({json:{data:rows}});
   if(path.endsWith("/planned")&&method==="POST"){
    lastBody=req.postDataJSON();assert.equal(lastBody.status,"draft");assert.equal(lastBody.price,undefined);assert.equal(lastBody.stock,undefined);
    rows=[{...lastBody,id:"planned-12345678-1234-1234-1234-123456789abc",revision:"rev1",jpeg:lastBody.image}];
    return route.fulfill({status:201,json:{id:rows[0].id,revision:rows[0].revision,status:"draft"}});
   }
   if(method==="GET")return route.fulfill({json:{data:rows[0]}});
   if(method==="PATCH"){
    lastBody=req.postDataJSON();assert.equal(lastBody.revision,rows[0].revision);
    rows[0]={...rows[0],...lastBody,revision:"rev-next",jpeg:lastBody.image===undefined?rows[0].jpeg:lastBody.image};
    return route.fulfill({json:{id:rows[0].id,revision:rows[0].revision,status:rows[0].status}});
   }
  }
  return route.continue();
 });
 await page.goto(base+"/admin/products/planned/",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>!document.querySelector("#planned-form").inert);
 await page.locator("#category").selectOption("test-category");
 await page.locator("#name").fill("Synthetic planned item");
 // Generate only a tiny synthetic image fixture locally in the browser, no external media.
 const raw=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=c.height=8;const x=c.getContext("2d");x.fillStyle="#446633";x.fillRect(0,0,8,8);return c.toDataURL("image/png").split(",")[1]});
 await page.locator("#image").setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:Buffer.from(raw,"base64")});
 await page.waitForFunction(()=>document.querySelector("#message").textContent.includes("Image ready"));
 await page.locator("#save").click();
 await page.waitForFunction(()=>document.querySelector("#message").textContent.includes("Saved planned listing"));
 assert.ok(lastBody.image?.startsWith("/9j/"));
 await page.locator("#remove-image").click();
 await page.locator("#save").click();
 await page.waitForFunction(()=>document.querySelector("#message").textContent.includes("Saved planned listing"));
 assert.equal(lastBody.image,null);
 await page.close();
 console.log("Planned catalogue admin create, image save and removal browser PASS");
}finally{await browser.close();await new Promise(r=>server.close(r))}
