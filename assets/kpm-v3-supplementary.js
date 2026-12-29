/* Exact original V3 promotion, moderation and loyalty hierarchy with real rows.
 * Existing authenticated renderers and handlers remain authoritative. */
(()=>{
 'use strict';
 const d=document,$=id=>d.getElementById(id),node=(tag,text,cls)=>{const n=d.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 if(!d.body.classList.contains('ka-admin'))return;
 const user=()=>window.KPMAuth?.getUser?.();
 function svg(id){const n=d.createElementNS('http://www.w3.org/2000/svg','svg'),u=d.createElementNS(n.namespaceURI,'use');n.setAttribute('aria-hidden','true');n.setAttribute('class','kxp-icon');u.setAttribute('href','../assets/admin-icons.svg?v=49#'+id);n.append(u);return n;}
 const has=key=>user()?.role==='admin'&&user().access?.[key]!=='none';
 const write=key=>has(key)&&(!user().access||user().access[key]==='full');
 const v3=()=>d.body.classList.contains('kpm-v3-staff')&&!!d.body.dataset.kpmVisualRole;
 const top=$('kxp-promotion-create');
 function disclosure(host,label,content,btnClass=''){
   const b=node('button',label,'btn light kxp-only '+btnClass);b.type='button';b.setAttribute('aria-expanded','false');host.classList.add('kxp-disclosure');content.classList.add('kxp-extra');host.append(b,content);
   b.onclick=()=>{const show=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(show));host.classList.toggle('kxp-open',show);};return b;
 }
 const expandEditor=editor=>{editor.classList.add('kxp-expanded');editor.scrollIntoView({block:'nearest'});};
 window.KPMV3Supplementary=Object.freeze({
  campaignEditor(area,editor,edit,editable){
   editor.classList.add('kxp-promotion-editor');
   // Restore the original direct campaign toolbar. Move the existing refresh
   // control rather than creating another action or another request.
   const bar=area.querySelector('.kai-rest-filter'),live=$('tab-campaigns')?.querySelector('[data-live="campaigns"]'),refresh=[...(live?.children||[])].find(n=>n.tagName==='BUTTON'&&n.textContent.trim()==='Refresh');
   if(v3()&&bar&&refresh){refresh.classList.add('kxp-campaign-refresh');bar.append(refresh);}
   if(!top)return;
   top.hidden=!(editable&&write('offers'));
   top.onclick=()=>{if(!area.isConnected||!write('offers'))return;edit();expandEditor(editor);};
   if(!editable)return;
   const close=node('button','Close editor','btn light kxp-only kxp-editor-close');close.type='button';
   close.onclick=()=>editor.classList.remove('kxp-expanded');
   editor.before(close);
   editor.classList.remove('kxp-expanded');
  },
  campaignOpen(editor){expandEditor(editor);},
  campaignCard(card,row,readImage){
   const title=card.querySelector('.kai-campaign-title'),body=title?.nextElementSibling,tag=card.querySelector('.kai-rest-badge');
   if(!title||!body)return;
   const hero=node('div',null,'kxp-promo-hero'),copy=node('div',null,'kxp-promo-copy'),label=node('span',({offer:'Offer',banner:'Banner',announcement:'Announcement'})[row.kind]||'Promotion','kxp-promo-kind');
   label.prepend(svg('Tags'));copy.append(label,title,body);hero.append(copy);card.prepend(hero);card.classList.add('kxp-promo-card');
   if(tag){tag.classList.add('kxp-promo-status');tag.textContent=row.status==='published'?(row.scheduleStatus||row.status):(row.status||'Status unavailable');}
   if(row.hasImage&&typeof readImage==='function'){
    // Request only actual attached artwork, once the card is visible; never use
    // mock or unrelated product imagery.
    let started=false;
    const watch=new IntersectionObserver(entries=>{if(started||!entries.some(e=>e.isIntersecting))return;started=true;watch.disconnect();
      readImage().then(data=>{if(!card.isConnected||typeof data!=='string'||!/^[A-Za-z0-9+/=]+$/.test(data))return;
       const picture=node('img');picture.alt='';picture.className='kxp-promo-art';picture.src='data:image/jpeg;base64,'+data;picture.onload=()=>hero.prepend(picture);}).catch(()=>{});
    });watch.observe(card);
   }
  },
  campaignActions(card,row){
   const metadata=[...card.children].find(n=>n.tagName==='P'),edit=[...card.children].find(n=>n.tagName==='BUTTON'&&n.textContent==='Edit');
   const footer=node('div',null,'kxp-promo-footer'),info=node('div',null,'kxp-promo-info'),actions=node('div',null,'kxp-promo-actions'),extra=node('div',null,'kxp-promo-extra');
   const status=card.querySelector('.kxp-promo-status');if(status)info.append(status);
   const dates=row.startDate&&row.endDate?row.startDate+' – '+row.endDate:[row.startDate&&'From '+row.startDate,row.endDate&&'Through '+row.endDate].filter(Boolean).join(' · ');
   if(dates)info.append(node('small',dates+' IST','kxp-only kxp-date'));
   if(edit)actions.append(edit);
   if(metadata)extra.append(metadata);
   for(const b of [...card.children].filter(n=>n.tagName==='BUTTON'))extra.append(b);
   footer.append(info,actions);card.append(footer);
   if(extra.childElementCount){const more=disclosure(card,'More',extra,'kxp-promo-more');actions.append(more);}
  },
  campaignDiscounts(area){
   const heading=[...area.children].find(n=>n.tagName==='H3'&&n.textContent==='KPM product discounts');
   if(!heading)return;
   const group=node('div',null,'kxp-discount-group'),content=node('div',null,'kxp-discount-content');area.insertBefore(group,heading);
   let current=heading;while(current){const next=current.nextElementSibling;content.append(current);current=next;}
   disclosure(group,'KPM product discounts',content);
  },
  submissionDocs(area){
   const heading=[...area.children].find(n=>n.tagName==='H3'&&n.textContent==='Business document review');
   if(!heading)return;
   const group=node('div',null,'kxp-docs-group'),extra=node('div',null,'kxp-docs-content');area.insertBefore(group,heading);
   let current=heading;while(current){const next=current.nextElementSibling;extra.append(current);current=next;}disclosure(group,'Business document review',extra);
  },
  submissionCard(card,row){
   const title=card.firstElementChild,partner=title?.nextElementSibling,description=partner?.nextElementSibling,price=description?.nextElementSibling;
   if(!title||!partner||!price)return;
   const item=node('div',null,'kxp-submission-item'),tile=node('span',null,'kxp-softicon'),name=node('div',null,'kxp-submission-name'),detail=node('div',null,'kxp-submission-detail'),actions=node('div',null,'kxp-submission-actions'),status=node('span',row.status==='pending_review'?'Under review':String(row.status||'Status not recorded'),'pill pending kxp-only kxp-submission-status'),extra=node('div',null,'kxp-submission-extra');
   tile.append(svg('Package'));name.append(title,partner);item.append(tile,name);detail.append(price,node('small','Stock not recorded','kxp-only'));actions.append(status);
   if(description)extra.append(description);for(const b of [...card.children].filter(n=>n.tagName==='BUTTON'))extra.append(b);
   card.append(item,detail,actions);card.classList.add('kxp-submission-card');disclosure(card,'Review',extra,'kxp-submission-review');
   if(!write('products')){const toggle=card.querySelector('.kxp-submission-review');toggle.hidden=true;}
  },
  reviewCard(card,row){
   const title=card.querySelector('.kai-review-title'),status=card.querySelector('.kai-rest-badge'),stars=card.querySelector('.kai-review-stars');
   if(!title||!status)return;
   const head=node('div',null,'kxp-review-head'),identity=node('div',null,'kxp-review-identity'),tile=node('span',null,'kxp-softicon');tile.append(svg('Package'));identity.append(tile,title);head.append(identity,status);card.prepend(head);card.classList.add('kxp-review-card');
   const controls=card.lastElementChild,strip=card.querySelector('.review-strip'),view=[...card.children].find(n=>n.tagName==='BUTTON'&&n.textContent.startsWith('View photos'));
   if(controls&&controls.tagName==='DIV'){controls.classList.add('kxp-review-actions');if(view)controls.prepend(view);if(strip)controls.after(strip);}
   if(stars){const score=[...card.children].find(n=>n.tagName==='P'&&n.textContent.includes(' / 5 · '));const rating=node('div',null,'kxp-review-rating');if(score)rating.append(stars,score);else rating.append(stars);const reviewBody=[...card.children].find(n=>n.tagName==='P');if(reviewBody)reviewBody.after(rating);else head.after(rating);}
  },
  rewardCard(card,row,available){
   const heading=card.firstElementChild,account=heading?.nextElementSibling;
   if(!heading||!account)return;
   const id=String(row.customer_id??''),avatar=node('span',null,'kxp-softicon');avatar.append(svg('Users'));const identity=node('div',null,'kxp-reward-identity'),details=node('div',null,'kxp-reward-detail'),text=node('span',null,'kxp-reward-name');
   text.append(node('b',id||'Customer ID not recorded'),node('small','Customer account ID'));identity.append(avatar,text);
   details.append(heading,node('small',available>=20?'Coupon unlocked':'Earning points'));card.prepend(identity,details);card.classList.add('kxp-reward-card');account.classList.add('kxp-reward-legacy');
   if(has('customers')&&id){
    const action=node('button',user()?.superAdmin?'Adjust points':'Profile','btn light');action.type='button';action.classList.add('kxp-reward-open');
    action.onclick=()=>{if(!has('customers'))return;d.querySelector('button[data-tab="customers"]:not([data-denied])')?.click();if($('tab-customers')?.classList.contains('active'))window.dispatchEvent(new CustomEvent('kpm-view-customer',{detail:{id}}));};card.append(action);
   }
  }
 });
 window.addEventListener('kpm-signed-out',()=>{if(top){top.hidden=true;top.onclick=null;}});
})();
