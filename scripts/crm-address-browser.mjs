import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {DEFAULT} from '../backend/crm/worker.mjs';
import vm from 'node:vm';
const base='https://kpmprivatelimited.github.io/KPM-design/',api='https://kpm-crm.kpmprivatelimited.workers.dev',user={id:'mock-owner',username:'owner',role:'admin',superAdmin:true};
const cfg={...structuredClone(DEFAULT),revision:1,superAdmin:true,username:'owner'};
const headers={'access-control-allow-origin':new URL(base).origin,'access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS','access-control-allow-headers':'authorization,content-type'};
const oldRecord={id:'legacy-row',updated:'old',values:{name:'Legacy contact',address:'Old address, unchanged\nSecond line'}};
let writes=[],postal=[],fail=false,pairedMap;
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.href.startsWith(base)){
   const p=u.pathname.slice(new URL(base).pathname.length);
   if(p==='assets/kpm-login.js')return r.fulfill({contentType:'text/javascript',body:'window.KPMAuth={getUser:()=>('+JSON.stringify(user)+')};sessionStorage.setItem("kpm-account-session-admin",JSON.stringify({user:KPMAuth.getUser(),expiresAt:Date.now()+3600000,token:"'+'a'.repeat(64)+'"}));'});
   let file=resolve(p);if(existsSync(file)&&statSync(file).isDirectory())file=join(file,'index.html');
   if(existsSync(file)&&statSync(file).isFile())return r.fulfill({path:file,contentType:mime[extname(file)]||'application/octet-stream'});
   return r.fulfill({status:404,body:'not found'});
  }
  if(u.origin===api){
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   const path=u.pathname.slice('/api/crm'.length),json=(data,status=200)=>r.fulfill({json:data,status,headers});
   if(path==='/config')return json(cfg);
   if(path==='/staff')return json({staff:[]});
   if(path==='/overview')return json({counts:[]});
   if(path==='/records/customers/legacy-row')return req.method()==='GET'?json({record:oldRecord}):(writes.push(req.postDataJSON()),json({id:'legacy-row'}));
   if(path==='/records/customers'){
    if(req.method()==='POST'){writes.push(req.postDataJSON());return json({id:'new'},201)}
    return json({rows:[oldRecord],next:null});
   }
   if(path==='/google-forms'){if(req.method()==='POST'){pairedMap=req.postDataJSON().mapping;return json({id:'synthetic-link',key:'a'.repeat(64),expires:Date.now()+1800000,mapping:pairedMap},201)}return json({forms:[]});}
   return json({data:[]});
  }
  if(u.origin==='https://api.postalpincode.in'){
   postal.push(u.pathname);
   return fail?r.fulfill({status:503,headers}):r.fulfill({headers,json:[{Status:'Success',PostOffice:[{Pincode:u.pathname.split('/').at(-1),State:'Test State',District:'Test District'}]}]});
  }
  return r.abort();
 });
 const page=await context.newPage();
 await page.goto(base+'admin/crm/#module:customers');
 await page.getByRole('button',{name:'+ New record'}).click();
 await page.locator('#record-name').fill('Synthetic customer');
 await page.locator('#record-address').fill('123456');
 await page.locator('#record-address-state').evaluate(el=>new Promise((ok,reject)=>{const deadline=Date.now()+5000;const check=()=>el.value==='Test State'?ok():Date.now()>deadline?reject(Error('State not populated')):setTimeout(check,30);check()}));
 await page.locator('#record-address-district').evaluate(el=>{if(el.value!=='Test District')throw Error('District not populated')});
 await page.locator('#record-address-street').fill('Test Street');
 await page.locator('#record-address-city').fill('Test City');
 await page.locator('#record-save').click();
 await page.locator('#record-dialog').waitFor({state:'hidden'});
 assert.match(writes[0].values.address,/District: Test District\nState: Test State\nPIN Code: 123456/);
 assert.deepEqual(postal,['/pincode/123456']);
 await page.locator('[data-record="legacy-row"]').click();
 await page.locator('#record-dialog').waitFor({state:'visible'});
 await page.locator('#record-name').fill('Edited name only');
 await page.locator('#record-save').click();
 await page.locator('#record-dialog').waitFor({state:'hidden'});
 assert.equal(writes[1].values.address,oldRecord.values.address);
 fail=true;
 await page.getByRole('button',{name:'+ New record'}).click();
 await page.locator('#record-name').fill('Fallback');
 await page.locator('#record-address').fill('234567');
 await page.getByText('PIN lookup unavailable. Enter State and District manually.').waitFor({timeout:6000});
 await page.locator('#record-address-street').fill('Fallback Street');
 await page.locator('#record-address-city').fill('Fallback City');
 await page.locator('#record-address-state').fill('Manual State');
 await page.locator('#record-address-district').fill('Manual District');
 await page.locator('#record-save').click();
 await page.locator('#record-dialog').waitFor({state:'hidden'});
 assert.match(writes[2].values.address,/District: Manual District\nState: Manual State\nPIN Code: 234567/);
 await page.getByRole('button',{name:'Integrations',exact:false}).click();
 await page.getByRole('button',{name:'Connect form'}).click();
 await page.locator('input[name=name]').fill('Mock enquiry');
 await page.locator('input[name=url]').fill('https://docs.google.com/forms/d/testForm_1234/edit');
 await page.locator('input[data-field=name]').fill('Full Name');
 await page.locator('[data-address=address][data-part=street]').fill('Street / Address');
 await page.locator('[data-address=address][data-part=city]').fill('City');
 await page.locator('[data-address=address][data-part=pin]').fill('PIN Code');
 await page.getByRole('button',{name:'Generate setup script'}).click();
 await page.getByRole('heading',{name:'Finish in Google Apps Script'}).waitFor({timeout:5000});
 assert.deepEqual(pairedMap.address,{street:'Street / Address',city:'City',pin:'PIN Code'});
 const script=await page.locator('#gf-script').inputValue();
 assert.match(script,/function composeKPMAddress/);
 let urls=[];
 const mock={UrlFetchApp:{fetch(url){urls.push(url);return {getResponseCode:()=>200,getContentText:()=>JSON.stringify([{Status:'Success',PostOffice:[{Pincode:'123456',State:'Mock state',District:'Mock district'}]}])}}}};
 vm.createContext(mock);vm.runInContext(script,mock);
 const value=vm.runInContext('composeKPMAddress("Test street","Test city","123456")',mock);
 assert.match(value,/District: Mock district\nState: Mock state/);assert.deepEqual(urls,['https://api.postalpincode.in/pincode/123456']);
 assert.equal(vm.runInContext('composeKPMAddress("","","")',mock),'');assert.equal(urls.length,1);
 mock.UrlFetchApp.fetch=()=>{throw Error('Mock lookup failure')};
 assert.match(vm.runInContext('composeKPMAddress("Test street","Test city","123456")',mock),/District: \nState: \nPIN Code: 123456/);
 console.log('CRM browser: PIN state/district, manual fallback, unchanged legacy address, composite Google mapping/script and mocked enrichment passed.');
}finally{await browser.close();}
