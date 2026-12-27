// The admin preview and marketplace use the same public catalogue and prices.
window.KPMFeaturedOffers=(()=>{
 const api='https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api';
 async function products(){
  const rows=new Map();
  for(let page=1;;page++){
   const response=await fetch(api+'/products?limit=100&page='+page,{cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error('Catalogue unavailable');
   const {data}=await response.json();
   if(!Array.isArray(data))throw Error('Invalid catalogue');
   const size=rows.size;
   for(const product of data)rows.set(product.id,product);
   if(data.length<100)return [...rows.values()];
   if(size===rows.size)throw Error('Pagination did not advance');
  }
 }
 function variant(p,v){
  if(!v.id||!Number.isSafeInteger(v.priceMinor)||v.priceMinor<=0)return null;
  const attr=v.attributes||{},price=v.priceMinor;
  const mrp=Math.max(price,...[attr.mrpMinor,v.originalMinor].filter(Number.isSafeInteger));
  return {id:v.id,title:[p.name,attr.unit].filter(Boolean).join(' · '),price,mrp,
   off:Math.floor(100*(mrp-price)/mrp),
   stock:Math.max(0,Math.min(100,Math.floor(Number(v.stockQuantity)||0))),
   photos:Array.from({length:Math.min(6,Number(attr.photos)||0)},(_,i)=>api+'/commerce/photos/'+encodeURIComponent(p.id)+'/'+i)};
 }
 const deal=p=>p.stock>0&&p.mrp>p.price;
 const ranked=items=>items.filter(deal).sort((a,b)=>b.off-a.off);
 const heading=p=>p.off?'Up to '+p.off+'% off':'Top deals';
 return {products,variant,deal,ranked,heading};
})();
