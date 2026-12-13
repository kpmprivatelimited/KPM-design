(function(){
  const source=window.KPM_SOURCE_IMAGES;
  if(!source?.products?.length)return;
  if(source.logo)document.querySelectorAll('.brand').forEach(brand=>{const img=document.createElement('img');img.src=source.logo;img.alt='KPM Private Limited';img.loading='eager';brand.replaceChildren(img);});
  const hero=document.querySelector('.hero-photo');if(hero)hero.style.backgroundImage='linear-gradient(0deg,#183c2630,transparent 45%),url("'+source.products[0].img+'")';
  const story=document.querySelector('.story-image');if(story)story.style.backgroundImage='url("'+source.products[0].img+'")';
  const category=document.querySelector('.cat-natural');if(category)category.style.backgroundImage='linear-gradient(0deg,#123f2bcc,transparent 78%),url("'+source.products[0].img+'")';
  const naturals=document.querySelector('.naturals-art');if(naturals){naturals.textContent='';const img=document.createElement('img');img.src=source.products[6].img;img.alt='KPM coconut oil product';img.loading='lazy';naturals.append(img);const label=document.createElement('span');label.textContent='ROOTED IN NATURE';naturals.append(label);}
  document.querySelectorAll('.product').forEach((card,index)=>{const i=Number(card.dataset.sourceIndex);const item=source.products[i];const art=card.querySelector('.product-art');if(!item||!art)return;art.textContent='';const img=document.createElement('img');img.src=item.img;img.alt=item.name;img.loading='lazy';art.append(img);});
})();
