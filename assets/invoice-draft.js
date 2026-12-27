(()=>{'use strict';
const key='kpm-invoice-draft-v1';
window.KPMInvoiceDraft=Object.freeze({
 open(draft,path='invoices/'){
  const user=window.KPMAuth?.getUser();
  if(!user||user.role!=='admin'||user.access?.invoices==='none')throw Error('Invoice access is not available.');
  sessionStorage.setItem(key,JSON.stringify({owner:user.id,at:Date.now(),draft}));
  location.assign(path);
 },
 take(){
  const user=window.KPMAuth?.getUser();
  let saved=null;try{saved=JSON.parse(sessionStorage.getItem(key)||'null');sessionStorage.removeItem(key)}catch{}
  if(!user||user.role!=='admin'||user.access?.invoices==='none'||saved?.owner!==user.id||Date.now()-saved.at>600000)return null;
  return saved.draft;
 }
});
window.addEventListener('kpm-signed-out',()=>sessionStorage.removeItem(key));
})();
