(()=>{
"use strict";
const $=id=>document.getElementById(id);
async function api(path="",method="GET",body){
 const r=await window.KPMAuth.request("/api/commerce/catalogue"+path,{method,cache:"no-store",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 const data=await r.json();
 if(!r.ok)throw Error(({401:"Sign in again to manage the catalogue.",403:"An admin account is required.",400:"Check all product fields, prices, stock and images.",404:"This listing is no longer available.",409:data.error==="STALE_PRODUCT"?"The listing or its stock changed. Reload before saving.":data.error==="CATEGORY_CONFLICT"?"This name is already in use or the category changed. Refresh and try again.":data.error==="SKU_IN_USE"?"This SKU is in use. Enter a different SKU.":method==="POST"?"Category already exists or is unavailable. Refresh and try again.":"This change is blocked. Check linked products, categories, orders or stock history."})[r.status]||"Catalogue unavailable. Try again later.");
 return data;
}
function categoryImageURL(item){
 return "https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/commerce/category-images/"+encodeURIComponent(item.id)+"?v="+encodeURIComponent(item.imageRevision);
}
function imagePicker(item){
 const box=document.createElement("div"),label=document.createElement("label"),file=document.createElement("input");
 const preview=document.createElement("img"),clear=document.createElement("button"),hint=document.createElement("small");
 box.style.cssText="display:grid;gap:6px;max-width:100%;min-width:0;margin:6px 0;white-space:normal";
 label.textContent="Category image (optional)";
 file.type="file";file.accept="image/jpeg,image/png,image/webp";file.id=item?"edit-image-"+item.id:"category-image";
 file.style.cssText="display:block;width:230px;max-width:100%;padding:5px 0;font-size:12px";
 label.htmlFor=file.id;
 hint.textContent="JPG, PNG or WebP · up to 3 MB";
 preview.alt="Category image preview";preview.width=preview.height=72;
 preview.style.cssText="border-radius:10px;object-fit:cover";
 clear.type="button";clear.className="btn light";clear.textContent="Remove image";
 box.append(label,file,hint);
 let value,version=0,processing=false;
 function show(src){
  preview.remove();clear.remove();
  if(src){preview.src=src;box.append(preview)}
  if(src||value===undefined&&item?.imageRevision)box.append(clear);
 }
 function reset(){
  version++;processing=false;value=undefined;file.value="";
  hint.textContent="JPG, PNG or WebP · up to 3 MB";
  show(item?.imageRevision&&item.active?categoryImageURL(item):null);
 }
 clear.onclick=()=>{reset();value=item?.imageRevision?null:undefined;show(null);if(value===null)hint.textContent="Save to remove this image."};
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return reset();
  const token=++version;processing=true;hint.textContent="Preparing image…";
  try{
   const src=await compress(f);
   if(token!==version)return;
   value=src.split(",")[1];show(src);hint.textContent="Image ready";
  }catch(e){if(token===version){reset();hint.textContent="Choose a valid JPG, PNG or WebP up to 3 MB."}}
  finally{if(token===version)processing=false}
 };
 reset();
 return {box,reset,fields(){
  if(processing)throw Error("Wait for the category image preview.");
  return value===undefined?{}:{image:value,previousImage:item?.imageRevision??null};
 }};
}
if($("tab-products")){
 let state={categories:[],products:[]},epoch=0,busy=false;
 let planned=[],plannedStatus="",plannedAbort=null;
 const publicBase="https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/planned-products";
 function plannedAccess(){const u=window.KPMAuth?.getUser();return u?.role==="admin"&&(!u.access||["full","view"].includes(u.access.products));}
 function renderPlanned(){
  const panel=$("cat-planned-panel"),table=$("cat-planned-items"),filter=$("cat-filter").value,term=$("cat-search").value.trim().toLowerCase();
  table.replaceChildren();panel.hidden=!plannedAccess()||!!filter&&filter!=="planned";
  $("cat-planned-manage").hidden=!plannedAccess()||!!window.KPMAuth?.getUser()?.access&&window.KPMAuth.getUser().access.products!=="full";
  if(panel.hidden)return;
  const matches=planned.filter(p=>(p.name+" "+p.categoryName).toLowerCase().includes(term));
  $("cat-planned-message").textContent=plannedStatus||matches.length+" published planned "+(matches.length===1?"listing":"listings")+(term?" matching search":"")+".";
  for(const item of matches){
   const row=table.insertRow();
   for(const value of [item.name,item.categoryName,"—","Not announced","—","Not yet available"])row.insertCell().textContent=value;
   if(/^[a-f0-9-]{36}$/.test(item.imageRevision||"")){
    const img=document.createElement("img");img.alt="Illustrative product image";img.width=44;img.height=44;img.loading="lazy";img.style.cssText="vertical-align:middle;margin-right:10px;border-radius:8px;object-fit:cover";
    img.src=publicBase+"/"+encodeURIComponent(item.id)+"/image?v="+encodeURIComponent(item.imageRevision);img.onerror=()=>img.remove();row.cells[0].prepend(img);
   }
  }
 }
 async function loadPlanned(n){
  plannedAbort?.abort();planned=[];plannedStatus="Loading public planned listings…";renderPlanned();
  if(!plannedAccess())return;
  const controller=new AbortController();plannedAbort=controller;const timer=setTimeout(()=>controller.abort(),5000);
  try{
   const byId=new Map();let complete=false;
   for(let page=1;page<=10;page++){
    const res=await fetch(publicBase+"?limit=100&page="+page,{cache:"no-store",credentials:"omit",signal:controller.signal});
    if(!res.ok)throw Error();const data=(await res.json()).data;if(!Array.isArray(data))throw Error();
    for(const item of data)if(/^planned-[a-f0-9-]{36}$/.test(item?.id||"")&&typeof item.name==="string"&&typeof item.categoryName==="string"&&item.availability==="not_yet_available"&&item.priceMinor===null&&item.stockQuantity===null)byId.set(item.id,item);
    if(data.length<100){complete=true;break}
   }
   if(n!==epoch||!plannedAccess())return;
   planned=[...byId.values()];plannedStatus=complete?"":"Showing the first "+planned.length+" public planned listings.";
  }catch{if(n!==epoch||!plannedAccess())return;plannedStatus="Public planned listings unavailable. Select Refresh to retry.";}
  finally{clearTimeout(timer);if(plannedAbort===controller)plannedAbort=null;}
  if(n===epoch)renderPlanned();
 }
 const picker=imagePicker();$("cat-name").after(picker.box);
 const note=t=>$("cat-message").textContent=t;
 function render(){
  const term=$("cat-search").value.trim().toLowerCase(),filter=$("cat-filter").value;
  if(typeof adminSummary==="function"){
   const live=state.products.filter(p=>p.status==="published");
   window.KPMOperationalV3?.catalogueSummary(state.products.filter(p=>p.status==="draft").length);
   adminSummary("products",[live.length,state.products.filter(p=>p.status==="draft").length,
    live.filter(p=>Number(p.stock)===0).length,state.categories.filter(c=>c.active).length]);
  }
  $("cat-items").closest(".kai-product-list").hidden=filter==="planned";
  renderPlanned();
  const names=new Map(state.categories.map(c=>[c.id,c.name]));
  for(const kind of ["products","categories"]){
   const cat=kind==="categories",table=$(cat?"cat-groups":"cat-items");table.replaceChildren();
   for(const item of state[kind]){
    if(cat&&document.body.classList.contains("kpm-v3-staff")&&term&&!item.name.toLowerCase().includes(term))continue;
    if(!cat&&((filter&&item.status!==filter)||!(item.name+" "+(item.sku||"")+" "+(names.get(item.category)||"")).toLowerCase().includes(term)))continue;
    const row=table.insertRow(),live=cat?!!item.active:item.status==="published";
    const fields=cat?[item.name,item.used,live?"Active":"Removed"]:[item.name,names.get(item.category)||"—",item.sku||"—",item.price==null?"—":"₹"+(item.price/100).toFixed(2),item.stock,live?"Live":item.status==="archived"?"Removed":item.status];
    for(const value of fields)row.insertCell().textContent=value;
    if(!cat){
     // Product thumbnail comes only from this actual product's public photo.
     // Draft/removed products and missing photographs use a neutral icon.
     const name=document.createElement("span"),tile=document.createElement("span"),fallback=document.createElement("span");
     name.textContent=item.name;name.className="kai-product-name";tile.className="kai-v3-product-photo";fallback.className="kai-product-fallback";
     fallback.setAttribute("aria-label","Product photo unavailable");fallback.setAttribute("role","img");const icon=document.createElementNS("http://www.w3.org/2000/svg","svg"),symbol=document.createElementNS(icon.namespaceURI,"use");icon.setAttribute("aria-hidden","true");symbol.setAttribute("href","../assets/admin-icons.svg?v=49#Package");icon.append(symbol);fallback.append(icon);tile.append(fallback);
     if(live&&item.id){
      const img=document.createElement("img");img.alt=item.name;img.loading="lazy";img.decoding="async";
      img.src="https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api/commerce/photos/"+encodeURIComponent(item.id)+"/0";
      img.onload=()=>{fallback.hidden=true;img.classList.add("kai-product-photo-ready")};img.onerror=()=>img.remove();tile.append(img);
     }
     row.cells[0].replaceChildren(tile,name);
     const status=document.createElement("span");status.className="kai-product-status";status.dataset.state=item.status;status.textContent=fields[5];row.cells[5].replaceChildren(status);
    }
    const art=cat && (item.imageRevision?(live?{small:categoryImageURL(item)}:null):window.KPMCategoryArt?.(item.id));
    if(art){
     const img=document.createElement("img");
     img.alt="";img.width=44;img.height=44;img.loading="lazy";img.src=art.small;
     img.style.cssText="display:inline-block;vertical-align:middle;border-radius:10px;margin-right:10px;object-fit:cover";
     img.onerror=()=>img.remove();
     row.cells[0].prepend(img);
    }
    const cell=row.insertCell();
    const edit=document.createElement("button");edit.type="button";edit.className="btn light";edit.textContent="Edit";edit.style.margin="3px";
    edit.onclick=()=>{
     if(busy)return;
     if(!cat){location.assign("products/add/?edit="+encodeURIComponent(item.id));return;}
     const input=document.createElement("input");input.value=item.name;input.maxLength=60;
     input.setAttribute("aria-label","Category name");input.style.cssText="padding:9px;border:1px solid #a7bcae;border-radius:6px;max-width:220px";
     const photo=imagePicker(item);
     const submit=document.createElement("button"),cancel=document.createElement("button");
     submit.type=cancel.type="button";submit.className="btn";cancel.className="btn light";submit.textContent="Save";cancel.textContent="Cancel";
     const msg=document.createElement("div");msg.setAttribute("role","alert");msg.style.color="#933";
     submit.onclick=async()=>{
      const name=input.value.trim();
      if(!name){msg.textContent="Enter a category name.";input.focus();return;}
      let fields;
      try{fields=photo.fields()}catch(e){msg.textContent=e.message;return}
      if(name===item.name&&fields.image===undefined){render();return;}
      if(busy)return;busy=true;submit.disabled=cancel.disabled=input.disabled=true;
      try{await api("/categories/"+encodeURIComponent(item.id),"PATCH",{name,previousName:item.name,...fields});await load("Category updated.");}
      catch(e){msg.textContent=e.message;}
      finally{busy=false;submit.disabled=cancel.disabled=input.disabled=false;}
     };
     cancel.onclick=render;
     input.onkeydown=e=>{if(e.key==="Enter")submit.click();if(e.key==="Escape")cancel.click();};
     row.classList.add("kxo-editing");row.cells[0].replaceChildren(input,photo.box,msg);cell.replaceChildren(submit," ",cancel);input.select();
    };
    cell.append(edit);
    if(!cat&&item.price!=null&&window.KPMAuth?.getUser()?.access?.invoices!=='none'&&!(item.status==='archived')){
     const invoice=document.createElement('button');invoice.type='button';invoice.className='btn light';invoice.textContent='Invoice draft';
     invoice.onclick=async()=>{invoice.disabled=true;try{const details=await api("/products/"+encodeURIComponent(item.id));const photo=details.photos?.[0];KPMInvoiceDraft.open({source:'Inventory product',items:[{name:item.name,qty:1,price:item.price/100,category:names.get(item.category),sku:item.sku,image:photo?'data:image/jpeg;base64,'+photo:undefined}]})}catch(e){note(e.message)}finally{invoice.disabled=false}};
     cell.append(invoice);
    }
    function action(label,method,body){
     const btn=document.createElement("button");btn.className="btn light";btn.type="button";btn.textContent=label;
     btn.style.margin="3px";if(method==="DELETE")btn.style.color="#a33728";
     btn.onclick=()=>{if(busy)return;
      if(!confirm(label+" “"+item.name+"”?"+(method==="DELETE"?" This permanently deletes the record.":live?" You can restore it later.":"")))return;
      change("/"+kind+"/"+encodeURIComponent(item.id),method,body);
     };cell.append(btn);
    }
    if(cat||item.status!=="draft")action(live?"Remove":cat?"Restore":"Publish","PATCH",{active:!live});
    else action("Publish","PATCH",{active:true});
    action("Delete","DELETE");
    window.KPMOperationalV3?.catalogueRow(row,item,cat,names.get(item.category));
   }
   if(!table.rows.length){const c=table.insertRow().insertCell();c.colSpan=cat?4:7;c.textContent=cat?"No categories yet.":term||filter?"No matching products.":"No KPM products yet. Select Add product to publish your first listing.";}
  }
 }
 async function load(message=""){
  const n=++epoch;note("Loading catalogue…");loadPlanned(n);
  try{const next=await api();if(n!==epoch)return;state=next;render();note(message);}
  catch(e){if(n===epoch)note(e.message);}
 }
 async function change(path,method,body){
  if(busy)return;busy=true;note("Saving…");
  try{await api(path,method,body);if(method==="POST"){$("cat-form").reset();picker.reset();window.KPMOperationalV3?.categorySaved();}await load(method==="DELETE"?"Deleted.":"Catalogue updated.");}
  catch(e){note(e.message);}finally{busy=false;}
 }
 $("cat-form").onsubmit=e=>{e.preventDefault();try{change("/categories","POST",{name:$("cat-name").value.trim(),...picker.fields()})}catch(err){note(err.message)}};
 $("cat-filter").onchange=render;$("cat-search").oninput=render;$("cat-refresh").onclick=()=>load();
 document.querySelector('button[data-tab="products"]').addEventListener("click",()=>load());
 const init=()=>{if($("tab-products").classList.contains("active"))load();};
 window.addEventListener("kpm-signed-in",init);
 window.addEventListener("kpm-signed-out",()=>{epoch++;plannedAbort?.abort();planned=[];plannedStatus="";picker.reset();state={categories:[],products:[]};render();note("");});
 if(window.KPMAuth?.getUser())init();
 return;
}

const form=$("product-form"),save=form.querySelector('[type=submit]'),select=$("category");
let selectedImages=[],imageVersion=0,uploading=false,original=null,photosChanged=false;
const editId=new URLSearchParams(location.search).get("edit");
const editing=editId!==null;
if(editing){
 form.inert=true;save.disabled=true;
 document.title="Edit Product · KPM Admin";
 document.querySelector("main h1").textContent="Edit product";
 document.querySelector("main h1 + p").textContent="Update this listing’s details, pricing and inventory.";
 document.querySelector("main .notice").textContent="Live listings update immediately when saved. Choosing new photos replaces the current set.";
 $("reset").textContent="Undo changes";
 $("status").add(new Option("Keep removed","archived"));
}
function showPhotos(){
 const box=$("image-previews");box.replaceChildren();
 selectedImages.forEach((src,i)=>{
  const wrap=document.createElement("div"),img=new Image(),remove=document.createElement("button");
  img.src=src;img.alt="Product photo "+(i+1);remove.type="button";remove.className="btn light";remove.textContent="Remove";
  remove.onclick=()=>{selectedImages.splice(i,1);photosChanged=true;$("images").value="";showPhotos();};
  wrap.append(img,remove);box.append(wrap);
 });
 updatePreview();
}
function restoreListing(){
 imageVersion++;uploading=false;photosChanged=false;$("images").value="";
 for(const k of ["name","sku","brand","unit","description","stock","status","category"])$(k).value=original[k]??"";
 for(const k of ["price","mrp"])$(k).value=(original[k]/100).toFixed(2);
 selectedImages=original.photos.map(x=>"data:image/jpeg;base64,"+x);
 $("new-category-wrap").style.display="none";save.textContent="Save changes";showPhotos();note("");
}
function note(text){$("product-message").textContent=text;}
function updatePreview(){ $('preview-name').textContent=$('name').value||'Your product name';$('preview-category').textContent=$('category').selectedOptions[0]?.textContent||'CATEGORY';$('preview-description').textContent=$('description').value||'Your product description will appear here.';$('preview-price').textContent='₹'+(Number($('price').value||0).toFixed(2));$('preview-unit').textContent=$('unit').value||'Selling unit';if(selectedImages[0])$('preview-image').src=selectedImages[0];else $('preview-image').removeAttribute('src');}
async function categories(selected=""){
 try{
  const data=await api();select.replaceChildren(new Option("Choose category",""));
  for(const c of data.categories)if(c.active||original?.category===c.id)select.add(new Option(c.name+(c.active?"":" (removed)"),c.id));
  select.add(new Option("＋ Add new category","__add_category__"));
  select.value=selected;$("new-category-wrap").style.display="none";updatePreview();
 }catch(e){note(e.message);if(editing&&!original)throw e;}
}
async function initEditor(){
 if(!editing)return categories();
 try{
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(editId))throw Error("Invalid product.");
  original=await api("/products/"+encodeURIComponent(editId));
  if(!original.revision||original.id!==editId)throw Error("Listing unavailable.");
  await categories(original.category);
  if(!select.value)throw Error("Cannot load the product category. Refresh and try again.");
  restoreListing();form.inert=false;save.disabled=false;
 }catch(e){document.querySelector("main .notice").textContent=e.message;}
}
window.addEventListener("kpm-signed-in",initEditor);
if(window.KPMAuth?.getUser())initEditor();
const inlineImage=imagePicker();$("new-category-wrap").firstElementChild.before(inlineImage.box);
select.onchange=()=>{const add=select.value==="__add_category__";$("new-category-wrap").style.display=add?"grid":"none";if(add)$("new-category").focus();};
$("add-category").onclick=async()=>{
 const name=$("new-category").value.trim();if(!name)return note("Enter a category name.");
 $("add-category").disabled=true;
 try{const c=await api("/categories","POST",{name,...inlineImage.fields()});inlineImage.reset();$("new-category").value="";note("Category added.");await categories(c.id);}
 catch(e){note(e.message);}finally{$("add-category").disabled=false;}
};
for(const id of ["name","category","description","price","unit"])$(id).addEventListener("input",updatePreview);
$("status").onchange=()=>save.textContent=editing?"Save changes":$("status").value==="published"?"Publish product":"Save draft";
async function compress(f){
 if(!["image/png","image/jpeg","image/webp"].includes(f.type)||f.size>3*1024*1024)throw Error("Use PNG, JPG or WebP images up to 3 MB each.");
 const image=await createImageBitmap(f);
 try{
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
  for(const width of [1200,900,640,480]){
   const ratio=Math.min(1,width/Math.max(image.width,image.height));
   canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL("image/jpeg",0.83);
   if(data.length<=320000)return data;
  }
  throw Error("Choose a smaller image.");
 }finally{image.close();}
}
$("images").onchange=async e=>{
 const version=++imageVersion,files=[...e.target.files],next=[];if(!files.length)return;uploading=true;
 try{
  if(files.length>6)throw Error("Choose up to six photos.");
  for(const f of files){
   const src=await compress(f);if(version!==imageVersion)return;
   next.push(src);
  }
  selectedImages=next;photosChanged=true;showPhotos();note("");
 }catch(err){if(version===imageVersion){note(err.message);$("images").value="";}}
 finally{if(version===imageVersion)uploading=false;}
};
form.onsubmit=async e=>{
 e.preventDefault();if(save.disabled||uploading)return note("Wait for your photos to finish processing.");
 if(!select.value||select.value==="__add_category__")return note("Select or add a category.");
 const data=Object.fromEntries(["name","sku","category","description","brand","unit","status"].map(k=>[k,$(k).value.trim()]));
 data.price=Math.round(Number($("price").value)*100);data.mrp=Math.round(Number($("mrp").value)*100);data.stock=Number($("stock").value);
 if(data.price<1||data.price>data.mrp)return note("Enter a positive selling price up to the MRP.");
 if(editing)data.revision=original.revision;
 if(!editing||photosChanged)data.photos=selectedImages.map(src=>src.split(",")[1]);save.disabled=true;note("Saving…");
 try{await api(editing?"/products/"+encodeURIComponent(editId):"/products",editing?"PATCH":"POST",data);location.replace("../../#tab-products");}
 catch(err){note(err.message);save.disabled=false;}
};
$("reset").onclick=()=>{inlineImage.reset();if(editing)return restoreListing();form.reset();imageVersion++;uploading=false;selectedImages=[];$("image-previews").replaceChildren();$("new-category-wrap").style.display="none";$("status").onchange();updatePreview();note("");};
})();