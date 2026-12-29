(()=>{
"use strict";
const $=id=>document.getElementById(id);
const form=$("planned-form"),picker=$("listing"),photo=$("photo-preview");
let current=null,imageChange,version=0,busy=false,processing=false;
const message=text=>{$("message").textContent=text};
const resetImage=src=>{photo.hidden=!src;if(src)photo.src=src;else photo.removeAttribute("src")};
async function api(path="",method="GET",body){
 const r=await KPMAuth.request("/api/commerce/catalogue"+path,{method,cache:"no-store",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(({400:"Check the listing fields and image.",401:"Sign in again.",403:"Full Products access required.",409:"Listing changed, name in use, or category unavailable. Refresh before saving.",503:"Planned catalogue is not enabled."})[r.status]||"Unable to manage the planned catalogue.");
 return r.json();
}
function populate(row=null){
 current=row;version++;processing=false;imageChange=undefined;$("image").value="";
 $("name").value=row?.name||"";$("description").value=row?.description||"";
 $("category").value=row?.category||"";$("status").value=row?.status||"draft";
 resetImage(row?.jpeg?"data:image/jpeg;base64,"+row.jpeg:null);
 message("");
}
async function choices(target=""){
 const rows=await api();$("category").replaceChildren(new Option("Choose category",""));
 for(const c of rows.categories)if(c.active)$("category").add(new Option(c.name,c.id));
 picker.replaceChildren(new Option("New planned item",""));
 for(let page=1;;page++){
  const batch=(await api("/planned?page="+page+"&limit=100")).data;
  for(const p of batch)picker.add(new Option(p.name+" · "+p.status,p.id));
  if(batch.length<100)break;
  if(page>=100)throw Error("Planned list too large to load here.");
 }
 picker.value=target;
}
async function select(){
 form.inert=true;
 try{const id=picker.value;populate(id?(await api("/planned/"+encodeURIComponent(id))).data:null);form.inert=false}
 catch(e){message(e.message)}
}
async function init(){
 const user=window.KPMAuth?.getUser();
 if(!user||user.access&&user.access.products!=="full"){form.inert=true;picker.disabled=true;return}
 try{await choices();populate();form.inert=false;picker.disabled=false}catch(e){message(e.message)}
}
picker.onchange=select;
$("new-item").onclick=()=>{picker.value="";populate()};
$("remove-image").onclick=()=>{version++;processing=false;$("image").value="";resetImage(null);imageChange=null};
$("image").onchange=async()=>{
 const file=$("image").files[0];if(!file)return;
 const request=++version;processing=true;message("Preparing image…");
 try{
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>3*1024*1024)throw Error("Choose JPG, PNG or WebP up to 3 MB.");
  const bitmap=await createImageBitmap(file);
  try{
   const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");let source;
   for(const size of [1200,900,640,480]){
    const ratio=Math.min(1,size/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);source=canvas.toDataURL("image/jpeg",.83);
    if(source.split(",")[1].length<=320000)break;
   }
   if(source.split(",")[1].length>320000)throw Error("Image remains too large; choose a smaller file.");
   if(version===request){imageChange=source.split(",")[1];resetImage(source);message("Image ready to save.")}
  }finally{bitmap.close()}
 }catch(e){if(version===request)message(e.message)}finally{if(version===request)processing=false}
};
form.onsubmit=async e=>{
 e.preventDefault();if(busy)return;if(processing)return message("Wait for the image preview.");
 const body={name:$("name").value.trim(),description:$("description").value.trim(),category:$("category").value,status:$("status").value,...(imageChange===undefined?{}:{image:imageChange}),...(current?{revision:current.revision}:{})};
 busy=true;form.inert=true;picker.disabled=true;message("Saving…");
 try{const row=await api("/planned"+(current?"/"+encodeURIComponent(current.id):""),current?"PATCH":"POST",body);await choices(row.id);populate((await api("/planned/"+encodeURIComponent(row.id))).data);message("Saved planned listing. No price, stock or orderable product was changed.");}
 catch(e){message(e.message)}finally{busy=false;form.inert=false;picker.disabled=false}
};
window.addEventListener("kpm-signed-in",init);
window.addEventListener("kpm-signed-out",()=>{populate();picker.replaceChildren(new Option("New planned item",""));picker.disabled=true;form.inert=true});
if(window.KPMAuth?.getUser())init();
})();
