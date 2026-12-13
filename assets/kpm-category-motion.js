(()=>{"use strict";
const categories=[
 {icon:"🍍",name:"Fresh fruits",tag:"FRESH & NATURAL",desc:"Fruit picks for everyday goodness",tone:"fruit",href:"/KPM-design/#categories"},
 {icon:"📱",name:"Electronics",tag:"SMARTER LIVING",desc:"Everyday tech and useful gadgets",tone:"tech",href:"/KPM-design/#categories"},
 {icon:"🛒",name:"Groceries",tag:"DAILY ESSENTIALS",desc:"Pantry favourites and home staples",tone:"grocery",href:"/KPM-design/#categories"},
 {icon:"👗",name:"Fashion",tag:"STYLE EDIT",desc:"Looks and essentials for every day",tone:"fashion",href:"/KPM-design/#categories"}
];
const css=`
.kpm-motion{position:relative;isolation:isolate;overflow:hidden;margin:22px 0 28px;padding:clamp(19px,3vw,30px);border:1px solid #e7e8de;border-radius:20px;background:linear-gradient(115deg,#fffefa 0%,#f3f5ec 58%,#fbf6e9 100%);color:#20291f}
.kpm-motion:before,.kpm-motion:after{content:"";position:absolute;border-radius:50%;pointer-events:none;z-index:-1}
.kpm-motion:before{width:230px;height:230px;right:-90px;top:-125px;background:#dfe9d9;opacity:.65}
.kpm-motion:after{width:180px;height:180px;left:34%;bottom:-145px;background:#f0e4c9;opacity:.7}
.kpm-motion-head{display:flex;justify-content:space-between;align-items:end;gap:14px;margin-bottom:17px}
.kpm-motion-kicker{font:700 9px/1.4 'DM Sans',sans-serif;letter-spacing:2px;color:#98763c;margin:0 0 7px}
.kpm-motion h2{font:600 clamp(21px,3vw,29px)/1.12 'Playfair Display',serif;margin:0;color:#123f2b}
.kpm-motion h2 em{font-weight:500;color:#98763c}
.kpm-motion-note{font:11px 'DM Sans',sans-serif;color:#778075;margin:0 0 2px}
.kpm-motion-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.kpm-motion-card{position:relative;display:flex;min-height:166px;flex-direction:column;justify-content:space-between;overflow:hidden;padding:15px;border:1px solid #e6e8df;border-radius:15px;background:#fffefa;color:#20291f;text-decoration:none;transition:transform .25s ease,box-shadow .25s ease,border-color .25s ease}
.kpm-motion-card:hover,.kpm-motion-card:focus-visible{transform:translateY(-5px);border-color:#bd9650;box-shadow:0 13px 30px #193e2814;outline:none}
.kpm-motion-art{position:absolute;right:13px;top:16px;width:84px;height:84px;border-radius:50%;display:grid;place-items:center;font-size:48px;background:#edf3e9;animation:kpmFloat 4.2s ease-in-out infinite;filter:drop-shadow(0 8px 7px #243c2418)}
.kpm-motion-card:nth-child(2) .kpm-motion-art{animation-delay:-1s;background:#edf0f5}
.kpm-motion-card:nth-child(3) .kpm-motion-art{animation-delay:-2s;background:#f7f0df}
.kpm-motion-card:nth-child(4) .kpm-motion-art{animation-delay:-3s;background:#f5eaf0}
.kpm-motion-card:after{content:"";position:absolute;width:115px;height:115px;right:0;top:0;border:1px dashed #bd965055;border-radius:50%;transform:translate(22px,-25px);pointer-events:none}
.kpm-motion-tag{font:700 8px 'DM Sans',sans-serif;letter-spacing:1.3px;color:#98763c;position:relative;z-index:1}
.kpm-motion-copy{position:relative;z-index:1;max-width:72%;margin-top:auto}
.kpm-motion-copy b{display:block;font:600 18px 'Playfair Display',serif;color:#123f2b}
.kpm-motion-copy small{display:block;margin-top:5px;font:10px/1.4 'DM Sans',sans-serif;color:#778075}
.kpm-motion-arrow{position:absolute;right:13px;bottom:13px;color:#98763c;font-size:17px}
@keyframes kpmFloat{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-9px) rotate(4deg)}}
@media(max-width:760px){.kpm-motion{margin:16px 0 22px;padding:17px;border-radius:16px}.kpm-motion-head{align-items:start;flex-direction:column;gap:6px}.kpm-motion-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.kpm-motion-card{min-height:148px;padding:12px}.kpm-motion-art{width:67px;height:67px;font-size:38px;right:10px;top:12px}.kpm-motion-copy{max-width:78%}.kpm-motion-copy b{font-size:16px}}
@media(prefers-reduced-motion:reduce){.kpm-motion-art{animation:none}.kpm-motion-card{transition:none}.kpm-motion-card:hover{transform:none}}
`;
function init(){if(document.querySelector(".kpm-motion"))return;
const path=location.pathname;
let target,heading="Shop every side of life",sub="A little something for every day.";
if(path.includes("/customer/")){target=document.querySelector(".intro");heading="Discover something good";sub="Explore fresh finds, daily essentials, tech and style."}
else if(path.includes("/partner/")){target=document.querySelector("#tab-dashboard .head");heading="Explore the KPM marketplace";sub="See the categories customers come to shop."}
else if(path.includes("/admin/")){target=document.querySelector("#tab-dashboard .pagehead");heading="Marketplace category spotlight";sub="A quick look at the four core shopping departments."}
else{target=document.querySelector(".hero");heading="A world of good finds";sub="Fresh picks, useful tech, everyday groceries and style."}
if(!target)return;
const style=document.createElement("style");style.textContent=css;document.head.appendChild(style);
const section=document.createElement("section");section.className="kpm-motion";section.setAttribute("aria-label","Shop KPM categories");
section.innerHTML='<div class="kpm-motion-head"><div><p class="kpm-motion-kicker">THE KPM CATEGORY EDIT</p><h2>'+heading.replace("good finds","<em>good finds</em>")+'</h2></div><p class="kpm-motion-note">'+sub+'</p></div><div class="kpm-motion-grid">'+categories.map(c=>'<a class="kpm-motion-card" href="'+c.href+'"><span class="kpm-motion-tag">'+c.tag+'</span><span class="kpm-motion-art" aria-hidden="true">'+c.icon+'</span><span class="kpm-motion-copy"><b>'+c.name+'</b><small>'+c.desc+'</small></span><span class="kpm-motion-arrow" aria-hidden="true">↗</span></a>').join("")+'</div>';
target.insertAdjacentElement("afterend",section);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();