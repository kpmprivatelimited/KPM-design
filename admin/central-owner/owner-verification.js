(()=>{'use strict';
 const central='https://kpm-central-super-admin-pilot.kpmprivatelimited.workers.dev/verify-owner/callback';
 const fragment=location.hash;history.replaceState(null,'',location.pathname);
 const params=new URLSearchParams(fragment.slice(1)),button=document.getElementById('verify'),status=document.getElementById('status');
 const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 let request,signature,busy=false;
 try{if(!fragment.startsWith('#')||fragment.length>4096||[...params.keys()].length!==2||params.getAll('request').length!==1||params.getAll('signature').length!==1)throw Error();request=JSON.parse(params.get('request'));signature=params.get('signature');if(!['commerce','crm'].includes(request.product)||request.redirect!==central||!hex(request.state)||!hex(request.nonce)||!hex(signature))throw Error();document.getElementById('product').textContent=request.product==='crm'?'CRM':'E-commerce';}catch{status.textContent='Invalid or expired verification. Return to the temporary verification page.';return;}
 function refresh(){const user=window.KPMAuth?.getUser();button.disabled=busy||!user||user.role!=='admin'||user.superAdmin!==true;if(user&&!button.disabled)status.textContent='Confirm only if you are the existing KPM company Super Admin.';else if(user)status.textContent='This account cannot verify company ownership.';}
 window.addEventListener('kpm-signed-in',refresh);window.addEventListener('kpm-signed-out',refresh);refresh();
 button.addEventListener('click',async()=>{if(button.disabled||busy)return;busy=true;refresh();try{
   // Use the existing native auth wrapper; no access token is read/copied.
   const r=await window.KPMAuth.request('/api/auth/account/central-owner/authorize',{method:'POST',headers:{'content-type':'application/json'},cache:'no-store',redirect:'error',body:JSON.stringify({request,signature,consent:true})});
   const x=await r.json();if(!r.ok||!hex(x.code)||x.state!==request.state||x.redirect!==central)throw Error();
   location.replace(central+'#'+new URLSearchParams({code:x.code,state:x.state}));
 }catch{status.textContent='Verification unavailable. Use your existing company Super Admin login and complete fresh MFA, then restart the handoff.';busy=false;button.disabled=true;}});
})();
