(()=>{'use strict';
window.renderCRMPartnerAccess=async({api,esc,page,current})=>{
 const $=id=>document.getElementById(id),content=$('content'),endpoint='/partner-access';let offset=0,query='',next=null,sequence=0;
 const time=v=>v?new Date(v).toLocaleString():'—';
 content.innerHTML=page('Partner CRM Access','Explicitly enable each approved partner account. Their CRM records stay in a separate private workspace.')+'<section class="panel"><div class="panel-head"><h2>Partner access requests</h2><button type="button" class="btn light" id="pca-refresh">Refresh</button></div><p class="muted">A partner first signs in to the existing Partner portal, opens Partner CRM and requests access. Only the verified account ID is bound to the request. No historical leads, customers or deals are automatically shared. Enabling and revoking access do not change marketplace login, orders or partner approval.</p><div class="toolbar"><input id="pca-search" aria-label="Search partner requests" maxlength="100" placeholder="Search by partner name or username"><button class="btn light" type="button" id="pca-search-button">Search</button></div><div id="pca-list"></div><div class="toolbar"><button class="btn light" type="button" id="pca-prev" disabled>Previous</button><span id="pca-page"></span><button class="btn light" type="button" id="pca-next" disabled>Next</button></div><p id="pca-status" role="status" aria-live="polite"></p></section>';
 const status=(message,error=false)=>{if(current()&&$('pca-status')){$('pca-status').textContent=message;$('pca-status').classList.toggle('pca-error',error);}};
 async function load(){
  const n=++sequence,host=$('pca-list');if(!current()||!host)return;
  host.innerHTML='<p class="muted">Loading verified account requests…</p>';$('pca-prev').disabled=true;$('pca-next').disabled=true;status('');
  try{const data=await api(endpoint+'?q='+encodeURIComponent(query)+'&offset='+offset);if(!current()||n!==sequence)return;next=data.next;
   host.innerHTML='<div class="pca-grid">'+data.rows.map(r=>'<article class="pca-card"><div class="panel-head"><div><b>'+esc(r.label)+'</b><small>'+esc(r.username)+' · Account '+esc(r.partner_id.slice(0,12))+'</small></div><span class="badge">'+esc(r.state)+'</span></div><small>Requested '+esc(time(r.requested))+' · Updated '+esc(time(r.updated))+'</small>'+(r.reviewed_by?'<small>Reviewed by '+esc(r.reviewed_by)+'</small>':'')+'<div class="toolbar">'+(r.state==='enabled'?'<button type="button" class="btn danger" data-pca-toggle="'+esc(r.partner_id)+'" data-enable="false" data-revision="'+esc(r.revision)+'">Revoke access</button>':'<button type="button" class="btn" data-pca-toggle="'+esc(r.partner_id)+'" data-enable="true" data-revision="'+esc(r.revision)+'">Enable CRM access</button>'+ (r.state==='pending'?'<button type="button" class="btn light" data-pca-toggle="'+esc(r.partner_id)+'" data-enable="false" data-revision="'+esc(r.revision)+'">Decline request</button>':''))+'</div></article>').join('')+'</div>'+(!data.rows.length?'<p class="empty">No requests found. Ask the partner to open Partner CRM in their existing portal and request access.</p>':'');
   host.querySelectorAll('[data-pca-toggle]').forEach(b=>b.onclick=async()=>{
    const enabled=b.dataset.enable==='true',r=data.rows.find(x=>x.partner_id===b.dataset.pcaToggle);if(!r||!confirm((enabled?'Enable Partner CRM for ':'Disable Partner CRM for ')+r.label+' ('+r.username+')? Existing CRM records and marketplace access are unchanged.'))return;
    b.disabled=true;try{await api(endpoint+'/'+r.partner_id,'PUT',{revision:Number(b.dataset.revision),enabled});if(current()&&n===sequence){await load();status(enabled?'Partner CRM enabled.':'Partner CRM access disabled.');}}
    catch(e){if(current()&&n===sequence){status(e.message,true);b.disabled=false;}}
   });
   $('pca-prev').disabled=offset===0;$('pca-next').disabled=next===null;$('pca-page').textContent='Page '+(offset/50+1);
  }catch(e){if(current()&&n===sequence){host.replaceChildren();status(e.message,true);}}
 }
 $('pca-refresh').onclick=load;
 $('pca-search-button').onclick=()=>{query=$('pca-search').value.trim();offset=0;load();};
 $('pca-search').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('pca-search-button').click();}};
 $('pca-prev').onclick=()=>{offset=Math.max(0,offset-50);load();};
 $('pca-next').onclick=()=>{if(next!==null){offset=next;load();}};
 await load();
};
})();
