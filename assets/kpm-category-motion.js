(()=>{"use strict";
const categories=[
{icon:"🍍",name:"Fresh Fruits",href:"#products"},
{icon:"🎧",name:"Electronics",href:"#products"},
{icon:"🛒",name:"Groceries",href:"#products"},
{icon:"👗",name:"Women's Fashion",href:"#products"},
{icon:"👔",name:"Men's Fashion",href:"#products"},
{icon:"👟",name:"Kids' Fashion",href:"#products"},
{icon:"💄",name:"Cosmetics",href:"#products"},
{icon:"🥥",name:"KPM Naturals",href:"#naturals"}
];
function init(){if(document.querySelector(".kpm-motion"))return;const target=document.querySelector(".hero-commerce");if(!target)return;
const section=document.createElement("section");section.className="kpm-motion";section.id="categories";section.setAttribute("aria-label","Shop all KPM categories");
section.innerHTML='<div class="kpm-motion-head"><div><p class="kpm-motion-kicker">SHOP SMART · LIVE BETTER</p><h2>Shop by <em>category</em></h2></div><p class="kpm-motion-note">Everything you need, all in one place.</p></div><div class="kpm-motion-stage">'+categories.map((c,i)=>'<a class="kpm-motion-slide" href="'+c.href+'" style="--tile-index:'+i+'"><div class="kpm-motion-copy"><h3>'+c.name+'</h3></div><div class="kpm-motion-art" aria-hidden="true">'+c.icon+'</div></a>').join("")+'</div>';
target.insertAdjacentElement("afterend",section);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();