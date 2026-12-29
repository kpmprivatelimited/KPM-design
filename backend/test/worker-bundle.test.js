import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,copyFileSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';

// Package exactly the paths in the upload manifest. Imports that work with a
// full source checkout may point outside the uploaded Worker module tree.
test('deployed marketplace Worker loads from just the uploaded modules',async()=>{
 const repo=new URL('../../',import.meta.url);
 const workflow=readFileSync(new URL('.github/workflows/deploy-kpm-marketplace-api.yml',repo),'utf8');
 const manifest=JSON.parse(workflow.match(/const modules = (\[[\s\S]*?\]);/)[1]);
 const folder=mkdtempSync(join(tmpdir(),'kpm-marketplace-'));
 try{
  writeFileSync(join(folder,'package.json'),'{"type":"module"}');
  for(const [name,source] of manifest){
   assert.ok(!name.includes('..')&&!name.startsWith('/')&&source.startsWith('backend/'));
   const target=join(folder,name);
   mkdirSync(dirname(target),{recursive:true});
   copyFileSync(new URL(source,repo),target);
  }
  const {default:worker}=await import(pathToFileURL(join(folder,'index.js')).href);
  const request=path=>worker.fetch(new Request('https://marketplace.test/api/'+path),{DB:{},AUTH_ENABLED:'true',COMMERCE_ENABLED:'true'});
  assert.equal((await request('health')).status,200);
  assert.equal((await request('commerce/portal/addresses')).status,401);
 }finally{rmSync(folder,{recursive:true,force:true})}
});

test('named native verifier is packaged separately; default remains the existing index handler',()=>{
 const repo=new URL('../../',import.meta.url);
 const workflow=readFileSync(new URL('.github/workflows/deploy-kpm-marketplace-api.yml',repo),'utf8');
 const manifest=JSON.parse(workflow.match(/const modules = (\[[\s\S]*?\]);/)[1]);
 assert.match(workflow,/main_module: "native-root-worker.js"/);
 assert.ok(manifest.some(([n,p])=>n==='native-root-worker.js'&&p==='backend/src/native-root-worker.js'));
 assert.ok(manifest.some(([n,p])=>n==='account-auth/central-root-enrollment.mjs'&&p==='backend/account-auth/central-root-enrollment.mjs'));
 assert.match(workflow,/name: "CENTRAL_ROOT_ENROLLMENT_ENABLED", text: "false"/);
 const wrap=readFileSync(new URL('backend/src/native-root-worker.js',repo),'utf8');
 assert.match(wrap,/import original from '\.\/index\.js'/);
 assert.match(wrap,/class CentralRootVerifier extends WorkerEntrypoint/);
 assert.match(wrap,/class CentralOwnerTransport extends WorkerEntrypoint/);
 assert.match(wrap,/pathname === '\/api\/auth\/account\/central-owner\/authorize' && request.method === 'POST'/);
 assert.match(wrap,/return original\.fetch/);
 assert.match(wrap,/return original\.scheduled/);
 assert.match(wrap,/inWindow\(this.env,'CENTRAL_OWNER_HANDOFF',now\(\)\)/);
 assert.ok(manifest.some(([n,p])=>n==='account-auth/central-owner-protocol.mjs'&&p==='backend/account-auth/central-owner-protocol.mjs'));
 assert.ok(manifest.some(([n,p])=>n==='account-auth/marketplace-owner-authority.mjs'&&p==='backend/account-auth/marketplace-owner-authority.mjs'));
});
