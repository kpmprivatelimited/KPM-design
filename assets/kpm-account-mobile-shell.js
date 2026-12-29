/* Mobile original V3 shell for the real authenticated Customer/Partner.
   Move the existing nav/identity into a native modal drawer; never duplicate
   routes, credentials, role switches, notifications or support handlers. */
(()=>{
 "use strict";
 const d=document,b=d.body;if(!b.matches(".kpm-v3-account"))return;
 const aside=b.querySelector(".layout>.side,.shell>aside"),buttons=[...b.querySelectorAll("[data-kvm-menu]")];
 if(!aside||!buttons.length||typeof HTMLDialogElement==="undefined"||typeof HTMLDialogElement.prototype.showModal!=="function")return;
 const mq=matchMedia("(max-width:850px)"),auth=()=>window.KPMAuth?.getUser?.(),eligible=()=>mq.matches&&["customer","partner"].includes(auth()?.role);
 const placeholder=d.createComment("Account navigation home");aside.before(placeholder);
 const dialog=d.createElement("dialog"),head=d.createElement("header"),title=d.createElement("h2"),close=d.createElement("button"),slot=d.createElement("div");
 dialog.id="kvm-account-menu";dialog.className="kvm-account-drawer";dialog.setAttribute("aria-labelledby","kvm-drawer-title");
 title.id="kvm-drawer-title";title.textContent="Account menu";close.type="button";close.setAttribute("aria-label","Close account menu");close.textContent="×";close.autofocus=true;head.append(title,close);slot.className="kvm-drawer-slot";dialog.append(head,slot);b.append(dialog);
 let opener=null;
 function mark(open){for(const btn of buttons){btn.setAttribute("aria-expanded",String(open));btn.setAttribute("aria-controls",dialog.id);}}
 function restore(){if(aside.parentNode===slot)placeholder.after(aside);b.classList.remove("kvm-drawer-open");mark(false);const target=opener;opener=null;if(eligible()&&target?.isConnected)target.focus({preventScroll:true});}
 function dismiss(){if(dialog.open)dialog.close();else restore();}
 function show(e){if(!eligible()||dialog.open)return;opener=e.currentTarget;slot.append(aside);b.classList.add("kvm-drawer-open");mark(true);try{dialog.showModal();close.focus({preventScroll:true});}catch{restore();}}
 for(const btn of buttons)btn.addEventListener("click",show);
 // The existing Support navigation button owns the Care drawer open handler.
 // Route both real mobile shortcuts through it instead of imitating that action.
 for(const shortcut of b.querySelectorAll(".kv3-quicknav [data-go='support'],.kvm-support-update")){
  shortcut.addEventListener("click",e=>{if(!eligible())return;e.preventDefault();e.stopImmediatePropagation();const target=aside.querySelector("button[data-tab='support']");if(target&&!target.hidden&&!target.hasAttribute("data-denied")&&target.style.display!=="none")target.click();},true);
 }

 close.addEventListener("click",dismiss);dialog.addEventListener("close",restore);
 dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();}});
 // Preserve all existing nav listeners and hash restoration; close only after
 // a real existing navigation action has received its ordinary click.
 aside.addEventListener("click",e=>{if(dialog.open&&e.target.closest("[data-tab],a,[data-kv3-logout]"))queueMicrotask(dismiss);});
 mq.addEventListener?.("change",()=>{if(!eligible())dismiss();});
 window.addEventListener("kpm-signed-out",dismiss);
 mark(false);b.classList.add("kvm-mobile-ready");
})();
