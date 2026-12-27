// Run from this directory. Arguments are the pinned upstream checkout,
// the directory containing an esbuild installation and the private output file.
import {execFileSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const [source,tools,outfile]=process.argv.slice(2);
const rev=execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(rev!=='405327c27d78ae9d0dccdb1e2d2426cefc359477')throw Error('Unexpected YouPI revision');
const upstream=resolve(source,'packages');
const {build}=createRequire(resolve(tools,'package.json'))('esbuild');
await build({
  entryPoints:['worker.mjs'],outfile,bundle:true,minify:true,platform:'node',format:'esm',target:'es2022',
  loader:{'.txt':'text','.sql':'text'},
  alias:{'@youpi/core':resolve(upstream,'core/src/webhook-engine.js'),
         '@youpi/db':resolve(upstream,'db/src/repositories/payment-session.repository.js')},
  plugins:[{name:'sandbox',setup(b){
    b.onResolve({filter:/^@youpi\/common$/},()=>({path:'common',namespace:'lab'}));
    b.onLoad({filter:/.*/,namespace:'lab'},()=>({resolveDir:resolve(upstream,'common/src'),
      contents:["export const validateOutboundWebhookUrl=()=>({valid:false});",
        ...['crypto','enums','state-transitions','money'].map(n=>"export * from './"+n+".js';")].join('\n')}));
    // Expose only the existing verifier to this build. No change to production exports.
    b.onLoad({filter:/account-auth\/commerce\.js$/},({path})=>({
      contents:readFileSync(path,'utf8')+'\nexport {youpiWebhook};',resolveDir:dirname(path)
    }));
  }}]
});
