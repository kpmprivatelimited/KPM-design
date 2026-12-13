(()=>{"use strict";
const categories=[
 {icon:"🍍",name:"Fresh fruits",tag:"FRESH & NATURAL",desc:"Fresh picks for everyday goodness"},
 {icon:"📱",name:"Electronics",tag:"SMARTER LIVING",desc:"Everyday tech and useful gadgets"},
 {icon:"🛒",name:"Groceries",tag:"DAILY ESSENTIALS",desc:"Pantry favourites and home staples"},
 {icon:"👗",name:"Women's Fashion",tag:"WOMEN'S STYLE",desc:"Style and essentials for every occasion"},
 {icon:"👔",name:"Men's Fashion",tag:"MEN'S STYLE",desc:"Everyday looks, smart and casual"},
 {icon:"🧸",name:"Kids' Fashion",tag:"LITTLE STYLES",desc:"Comfortable finds for growing families"},
 {icon:"💄",name:"Cosmetics",tag:"BEAUTY & CARE",desc:"Beauty favourites and personal care"}
];
const css=`
.kpm-motion{position:relative;isolation:isolate;overflow:hidden;margin:22px 0 28px;padding:clamp(19px,3vw,30px);border:1px solid #e7e8de;border-radius:20px;background:linear-gradient(115deg,#fffefa 0%,#f3f5ec 58%,#fbf6e9 100%);color:#20291f}
.kpm-motion:before,.kpm-motion:after{content:"";position:absolute;border-radius:50%;pointer-events:none;z-index:-1}
.kpm-motion:before{width:230px;height:230px;right:-90px;top:-125px;background:#dfe9d9;opacity:.65}
.kpm-motion:after{width:180px;height:180px;left:34%;bottom:-145px;background:#f0e4c9;opacity:.7}
.kpm-motion-head{display:flex;justify-content:space-between;align-items:end;gap:14px;margin-bottom:17px}
.kpm-motion-kicker{font:700 9px/1.4 'DM Sans',sans-serif;letter-spacing:2px;color:#98763c;margin:0 0 7px}
.kpm-motion h2{font:600 clamp(24px,3vw,32px)/1.12 'Playfair Display',serif;margin:0;color:#123f2b}
.kpm-motion-note{font:11px 'DM Sans',sans-serif;color:#778075;margin:0 0 2px}
.kpm-slide-window{overflow:hidden;border-radius:16px}
.kpm-slide-track{display:flex;transition:transform .65s cubic-bezier(.22,.75,.25,1);will-change:transform}
.kpm-motion-card{position:relative;box-sizing:border-box;flex:0 0 100%;min-height:220px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;padding:clamp(22px,5vw,42px);border:1px solid #e6e8df;border-radius:16px;background:linear-gradient(110deg,#fffefa,#f4f3e8);color:#20291f;text-decoration:none}
.kpm-motion-card:before{content:"";position:absolute;width:220px;height:220px;right:8%;top:50%;transform:translateY(-50%);border:1px dashed #bd965066;border-radius:50%}
.kpm-motion-art{position:absolute;right:13%;top:50%;transform:translateY(-50%);width:clamp(115px,20vw,170px);height:clamp(115px,20vw,170px);border-radius:50%;display:grid;place-items:center;font-size:clamp(66px,10vw,100px);background:#edf3e9;animation:kpmFloat 4s ease-in-out infinite;filter:drop-shadow(0 12px 10px #243c2420)}
.kpm-motion-card:nth-child(2n) .kpm-motion-art{background:#edf0f5}
.kpm-motion-card:nth-child(3n) .kpm-motion-art{background:#f7f0df}
.kpm-motion-tag{font:700 9px 'DM Sans',sans-serif;letter-spacing:1.5px;color:#98763c;position:relative;z-index:1}
.kpm-motion-copy{position:relative;z-index:1;max-width:55%;margin-top:auto}
.kpm-motion-copy b{display:block;font:600 clamp(25px,4vw,38px) 'Playfair Display',serif;color:#123f2b}
.kpm-motion-copy small{display:block;margin-top:8px;font:12px/1.5 'DM Sans',sans-serif;color:#778075}
.kpm-motion-arrow{display:inline-block;margin-top:15px;color:#98763c;font-size:19px}
.kpm-slide-controls{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:13px}
.kpm-slide-dots{display:flex;align-items:center;gap:7px}
.kpm-slide-dot{width:7px;height:7px;border:0;border-radius:99px;background:#c9cec3;padding:0;cursor:pointer;transition:width .25s,background .25s}
.kpm-slide-dot[aria-current=true]{width:23px;background:#98763c}
.kpm-slide-arrows{display:flex;gap:7px}
.kpm-slide-arrows button{width:34px;height:34px;border:1px solid #dce1d7;border-radius:50%;background:#fffefa;color:#123f2b;font-size:17px;cursor:pointer}
.kpm-slide-arrows button:hover{background:#123f2b;color:white}
@keyframes kpmFloat{0%,100%{margin-top:0;rotate:-4deg}50%{margin-top:-11px;rotate:4deg}}
@media(max-width:600px){.kpm-motion{margin:16px 0 22px;padding:16px;border-radius:16px}.kpm-motion-head{align-items:start;flex-direction:column;gap:6px}.kpm-motion-card{min-height:190px;padding:20px}.kpm-motion-card:before{width:145px;height:145px;right:4%}.kpm-motion-art{width:112px;height:112px;right:5%;font-size:65px}.kpm-motion-copy{max-width:63%}.kpm-motion-copy b{font-size:24px}.kpm-motion-copy small{font-size:10px}}
@media(prefers-reduced-motion:reduce){.kpm-motion-art{animation:none}.kpm-slide-track{transition:none}}
`;
function init(){
 if(document.querySelector(".kpm-motion"))return;
 const path=location.pathname;let target,sub="Swipe through the KPM marketplace categories.";
 if(path.includes("/customer/"))target=document.querySelector(".intro");
 else if(path.includes("/partner/"))target=document.querySelector("#tab-dashboard .head");
 else if(path.includes("/admin/"))target=document.querySelector("#tab-dashboard .pagehead");
 else target=document.querySelector(".hero");
 if(!target)return;
 const style=document.createElement("style");style.textContent=css;document.head.appendChild(style);
 const section=document.createElement("section");section.className="kpm-motion";section.setAttribute("aria-label","Shop smart category slider");
 section.innerHTML='<div class="kpm-motion-head"><div><p class="kpm-motion-kicker">THE KPM MARKETPLACE</p><h2>Shop smart.</h2></div><p class="kpm-motion-note">'+sub+'</p></div><div class="kpm-slide-window"><div class="kpm-slide-track">'+categories.map((c,i)=>'<a class="kpm-motion-card" href="/KPM-design/#categories" aria-label="Shop '+c.name+'"><span class="kpm-motion-tag">'+c.tag+'</span><span class="kpm-motion-art" aria-hidden="true">'+c.icon+'</span><span class="kpm-motion-copy"><b>'+c.name+'</b><small>'+c.desc+'</small><span class="kpm-motion-arrow">Explore collection ↗</span></span></a>').join("")+'</div></div><div class="kpm-slide-controls"><div class="kpm-slide-dots" aria-label="Choose category slide">'+categories.map((c,i)=>'<button class="kpm-slide-dot" type="button" aria-label="Slide '+(i+1)+'" aria-current="'+(i===0?'true':'false')+'"></button>').join("")+'</div><div class="kpm-slide-arrows"><button type="button" class="kpm-prev" aria-label="Previous category">‹</button><button type="button" class="kpm-next" aria-label="Next category">›</button></div></div>';
 target.insertAdjacentElement("afterend",section);
 const track=section.querySelector(".kpm-slide-track"),dots=[...section.querySelectorAll(".kpm-slide-dot")];let index=0,timer;
 function show(n){index=(n+categories.length)%categories.length;track.style.transform="translateX(-"+(index*100)+"%)";dots.forEach((d,i)=>d.setAttribute("aria-current",i===index?"true":"false"))}
 function restart(){clearInterval(timer);if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&!section.matches(":hover"))timer=setInterval(()=>show(index+1),4800)}
 dots.forEach((d,i)=>d.addEventListener("click",()=>{show(i);restart()}));
 section.querySelector(".kpm-prev").addEventListener("click",()=>{show(index-1);restart()});
 section.querySelector(".kpm-next").addEventListener("click",()=>{show(index+1);restart()});
 section.addEventListener("mouseenter",()=>clearInterval(timer));section.addEventListener("mouseleave",restart);section.addEventListener("focusin",()=>clearInterval(timer));section.addEventListener("focusout",restart);
 restart();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();