(()=>{
"use strict";
const $=id=>document.getElementById(id);
async function api(path="",method="GET",body){
 const r=await window.KPMAuth.request("/api/commerce/catalogue"+path,{method,cache:"no-store",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 const data=await r.json();
 if(!r.ok)throw Error(({401:"Sign in again to manage the catalogue.",403:"An admin account is required.",400:"Check all product fields, prices, stock and images.",409:data.error==="SKU_IN_USE"?"This SKU is in use. Enter a different SKU.":method==="POST"?"Category already exists or is unavailable. Refresh and try again.":"This change is blocked. Check linked products, categories, orders or stock history."})[r.status]||"Catalogue unavailable. Try again later.");
 return data;
}
if($("tab-products")){
 let state={categories:[],products:[]},epoch=0,busy=false;
 const note=t=>$("cat-message").textContent=t;
 function render(){
  const term=$("cat-search").value.trim().toLowerCase(),filter=$("cat-filter").value;
  const names=new Map(state.categories.map(c=>[c.id,c.name]));
  for(const kind of ["products","categories"]){
   const cat=kind==="categories",table=$(cat?"cat-groups":"cat-items");table.replaceChildren();
   for(const item of state[kind]){
    if(!cat&&((filter&&item.status!==filter)||!(item.name+" "+(item.sku||"")).toLowerCase().includes(term)))continue;
    const row=table.insertRow(),live=cat?!!item.active:item.status==="published";
    const fields=cat?[item.name,item.used,live?"Active":"Removed"]:[item.name,names.get(item.category)||"—",item.sku||"—",item.price==null?"—":"₹"+(item.price/100).toFixed(2),item.stock,live?"Live":item.status==="archived"?"Removed":item.status];
    for(const value of fields)row.insertCell().textContent=value;
    const cell=row.insertCell();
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
   }
   if(!table.rows.length){const c=table.insertRow().insertCell();c.colSpan=cat?4:7;c.textContent=cat?"No categories yet.":term||filter?"No matching products.":"No KPM products yet. Select Add product to publish your first listing.";}
  }
 }
 async function load(message=""){
  const n=++epoch;note("Loading catalogue…");
  try{const next=await api();if(n!==epoch)return;state=next;render();note(message);}
  catch(e){if(n===epoch)note(e.message);}
 }
 async function change(path,method,body){
  if(busy)return;busy=true;note("Saving…");
  try{await api(path,method,body);$("cat-form").reset();await load(method==="DELETE"?"Deleted.":"Catalogue updated.");}
  catch(e){note(e.message);}finally{busy=false;}
 }
 $("cat-form").onsubmit=e=>{e.preventDefault();change("/categories","POST",{name:$("cat-name").value.trim()});};
 $("cat-filter").onchange=render;$("cat-search").oninput=render;$("cat-refresh").onclick=()=>load();
 document.querySelector('button[data-tab="products"]').addEventListener("click",()=>load());
 const init=()=>{if($("tab-products").classList.contains("active"))load();};
 window.addEventListener("kpm-signed-in",init);
 window.addEventListener("kpm-signed-out",()=>{epoch++;state={categories:[],products:[]};render();note("");});
 if(window.KPMAuth?.getUser())init();
 return;
}

const form=$("product-form"),save=form.querySelector('[type=submit]'),select=$("category");
let selectedImages=[],imageVersion=0,uploading=false;
function note(text){$("product-message").textContent=text;}
function updatePreview(){ $('preview-name').textContent=$('name').value||'Your product name';$('preview-category').textContent=$('category').selectedOptions[0]?.textContent||'CATEGORY';$('preview-description').textContent=$('description').value||'Your product description will appear here.';$('preview-price').textContent='₹'+(Number($('price').value||0).toFixed(2));$('preview-unit').textContent=$('unit').value||'Selling unit';if(selectedImages[0])$('preview-image').src=selectedImages[0];else $('preview-image').removeAttribute('src');}
async function categories(selected=""){
 try{
  const data=await api();select.replaceChildren(new Option("Choose category",""));
  for(const c of data.categories)if(c.active)select.add(new Option(c.name,c.id));
  select.add(new Option("＋ Add new category","__add_category__"));
  select.value=selected;$("new-category-wrap").style.display="none";updatePreview();
 }catch(e){note(e.message);}
}
window.addEventListener("kpm-signed-in",()=>categories());
if(window.KPMAuth?.getUser())categories();
select.onchange=()=>{const add=select.value==="__add_category__";$("new-category-wrap").style.display=add?"grid":"none";if(add)$("new-category").focus();};
$("add-category").onclick=async()=>{
 const name=$("new-category").value.trim();if(!name)return note("Enter a category name.");
 $("add-category").disabled=true;
 try{const c=await api("/categories","POST",{name});$("new-category").value="";note("Category added.");await categories(c.id);}
 catch(e){note(e.message);}finally{$("add-category").disabled=false;}
};
for(const id of ["name","category","description","price","unit"])$(id).addEventListener("input",updatePreview);
$("status").onchange=()=>save.textContent=$("status").value==="published"?"Publish product":"Save draft";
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
 const version=++imageVersion,files=[...e.target.files];selectedImages=[];$("image-previews").replaceChildren();updatePreview();uploading=true;
 try{
  if(files.length>6)throw Error("Choose up to six photos.");
  for(const f of files){
   const src=await compress(f);if(version!==imageVersion)return;
   selectedImages.push(src);const img=new Image();img.src=src;img.alt=f.name;$("image-previews").append(img);
  }
  updatePreview();note("");
 }catch(err){if(version===imageVersion){note(err.message);selectedImages=[];$("images").value="";$("image-previews").replaceChildren();}}
 finally{if(version===imageVersion)uploading=false;}
};
form.onsubmit=async e=>{
 e.preventDefault();if(save.disabled||uploading)return note("Wait for your photos to finish processing.");
 if(!select.value||select.value==="__add_category__")return note("Select or add a category.");
 const data=Object.fromEntries(["name","sku","category","description","brand","unit","status"].map(k=>[k,$(k).value.trim()]));
 data.price=Math.round(Number($("price").value)*100);data.mrp=Math.round(Number($("mrp").value)*100);data.stock=Number($("stock").value);
 if(data.price<1||data.price>data.mrp)return note("Enter a positive selling price up to the MRP.");
 data.photos=selectedImages.map(src=>src.split(",")[1]);save.disabled=true;note("Saving…");
 try{await api("/products","POST",data);location.replace("../../#products");}
 catch(err){note(err.message);save.disabled=false;}
};
$("reset").onclick=()=>{form.reset();imageVersion++;uploading=false;selectedImages=[];$("image-previews").replaceChildren();$("new-category-wrap").style.display="none";$("status").onchange();updatePreview();note("");};
})();