/* Admin-only interior presentation. Actual data, access and actions remain owned
 * by kpm-monitor, kpm-catalogue and portals. No demo data or requests. */
(()=>{
 "use strict";
 const doc=document,root=doc.getElementById('tab-products');
 if(!root||!doc.body.classList.contains('ka-admin'))return;
 const buttons=[...root.querySelectorAll('[data-kai-catalogue]')],panes=[...root.querySelectorAll('[data-kai-pane]')];
 let selected='products';
 function apply(){
  const enabled=doc.body.classList.contains('kpm-v3-staff')&&!!doc.body.dataset.kpmVisualRole;
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.kaiCatalogue===selected));
  for(const p of panes)p.hidden=enabled&&p.dataset.kaiPane!==selected;
 }
 for(const b of buttons)b.addEventListener('click',()=>{selected=b.dataset.kaiCatalogue;apply();});
 new MutationObserver(apply).observe(doc.body,{attributes:true,attributeFilter:['class','data-kpm-visual-role','data-kpm-staff-theme']});
 window.addEventListener('kpm-signed-out',()=>{selected='products';apply()});
 apply();
 // Dynamic order summaries are rendered by the existing authorized orderList.
 // Only the Orders tab receives the richer preview-aligned presentation.
 function node(tag,text,cls){const n=doc.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
 const labels=['Product','Customer','Payment'];
 const paymentNames={upi:'UPI',netbanking:'NetBanking',bank:'Bank transfer (legacy)',cod:'Cash on delivery'};
 const paymentStates={pending:'Under review',verified:'Verified',rejected:'Rejected'};
 window.KPMAdminInterior=Object.freeze({
  controls(host,state){
   const bar=node("div",null,"kai-v3-only kai-order-shortcuts kai-segment");bar.setAttribute("role","group");bar.setAttribute("aria-label","Quick order status filters");
   const choices=[["","All orders"],["requested","Requested"],["packed","Packed"],["shipped","Shipped"],["delivered","Delivered"]];
   const refresh=()=>{for(const b of bar.querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.status===state.value));};
   for(const [value,label] of choices){const b=node("button",label);b.type="button";b.dataset.status=value;b.disabled=value!==""&&![...state.options].some(o=>o.value===value);b.addEventListener("click",()=>{state.value=value;state.dispatchEvent(new Event("input",{bubbles:true}));refresh()});bar.append(b);}
   state.addEventListener("input",refresh);refresh();host.prepend(bar);
   if(window.KPMAdminExact)window.KPMAdminExact.orderToolbar(host,state);
  },
  labels(host){
   host.classList.add('kai-order-columns');
   const children=[...host.children];
   // Existing 4 columns preserved for Classic theme.
   children[0].classList.add('kai-order-ref-cell');children[1].classList.add('kai-order-date-cell');
   children[2].classList.add('kai-order-amount');children[3].classList.add('kai-order-status');
   for(const [i,txt] of labels.entries())host.append(node('span',txt,'kai-v3-only kai-order-'+['product','customer','payment'][i]));
  },
  summary(summary,order,ref){
   summary.classList.add('kai-order-row');summary.dataset.kaxStatus=order.status;
   const children=[...summary.children];
   children[0].classList.add('kai-order-ref-cell');children[1].classList.add('kai-order-date-cell');
   children[2].classList.add('kai-order-amount');children[3].classList.add('kai-order-status');
   const date=children[1].cloneNode(true);date.classList.remove("kai-order-date-cell");date.classList.add('kai-v3-only','kai-order-date-inline');ref.append(date);
   const first=order.items?.[0],item=node('span',null,'kai-v3-only kai-order-product');
   item.append(node('b',first?.name||first?.variantId||'Product unavailable'));
   if(first?.quantity!=null)item.append(node('small','× '+first.quantity+(order.items.length>1?' · +'+(order.items.length-1)+' more':'')));
   // The delivery name is the only actual customer name in this order payload;
   // never infer it from username or display private phone/address on the summary.
   const buyer=node('span',order.delivery?.name||'Not recorded','kai-v3-only kai-order-customer');
   const payment=node('span',null,'kai-v3-only kai-order-payment');payment.append(node('b',paymentNames[order.paymentMethod]||'Not recorded'),node('small',paymentStates[order.payment]||(order.payment||'Not recorded')));
   summary.append(item,buyer,payment);
  }
 });
})();
