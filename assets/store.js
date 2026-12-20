(() => {
  'use strict';

  const apiRoot='https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api';
  const searchForm = document.getElementById('search');
  const searchInput = document.getElementById('q');
  const cartCount = document.getElementById('cart-count');
  const cartLink = document.getElementById('cart-link');
  const cartRoot = document.getElementById('cart-root');
  const toastNode = document.getElementById('toast');
  const menuButton = document.getElementById('mobile-menu');
  const nav = document.getElementById('primary-nav');
  const cart = new Map();
  let toastTimer;
  let activeCategory = 'all';

  const money = value => new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2
  }).format(value);

  function toast(message) {
    if (!toastNode) return;
    toastNode.textContent = message;
    toastNode.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastNode.classList.remove('show'), 2400);
  }

  const catalogue=[];
  async function loadProducts(){
    const grid=document.querySelector('.product-grid');
    if(!grid)return;
    try{
      const categories=new Map(),items=[];
      for(let page=1;;page++){
        const r=await fetch(apiRoot+'/products?limit=100&page='+page,{cache:'no-store',signal:AbortSignal.timeout(15000)});
        if(!r.ok)throw Error();
        const {data}=await r.json();
        for(const product of data){
          if(product.category)categories.set(product.category.id,product.category.name);
          for(const variant of product.variants){
            const attr=variant.attributes||{},price=variant.priceMinor/100;
            const card=document.createElement('article');card.className='product';
            card.dataset.category=product.category?.id||'other';card.dataset.sourceIndex=String(items.length);
            const seller=product.ownershipType==='kpm'?'KPM':'Marketplace partner';
            const art=document.createElement('div');art.className='product-art art-coconut';
            const photos=Array.from({length:Math.min(6,Number(attr.photos)||0)},(_,i)=>apiRoot+'/commerce/photos/'+encodeURIComponent(product.id)+'/'+i);
            if(photos.length){const img=new Image();img.className='product-photo';img.alt=product.name;img.loading='lazy';img.src=photos[0];art.append(img);}
            else art.textContent=product.category?.name||seller;
            const body=document.createElement('div');body.className='product-body';
            const title=product.name+(attr.unit?' · '+attr.unit:'');
            function tag(name,value,style=''){const el=document.createElement(name);el.textContent=value;el.className=style;body.append(el);return el;}
            tag('small',[seller,attr.brand,product.category?.name].filter(Boolean).join(' · '));tag('h3',title);
            tag('p',variant.stockQuantity>0?'In stock':'Out of stock','rating');
            if(variant.originalMinor>variant.priceMinor)tag('del',money(variant.originalMinor/100));
            tag('strong',money(price));const btn=tag('button',variant.stockQuantity>0?'Add to bag +':'Out of stock','add');
            btn.type='button';btn.disabled=variant.stockQuantity<1;
            card.append(art,body);
            items.push({id:variant.id,title,price,seller,card,photos,description:product.description,stock:variant.stockQuantity,unit:attr.unit});
          }
        }
        if(data.length<100)break;
      }
      const strip=document.querySelector('.category-buttons');
      strip.closest('section').hidden=!categories.size;
      for(const [id,name] of categories){
        const b=document.createElement('button');b.type='button';b.dataset.category=id;b.className='product-filter';b.textContent=name;b.setAttribute('aria-pressed','false');
        document.querySelector('.product-filters')?.append(b);
        const card=document.createElement('button');card.type='button';card.className='category-button';card.dataset.category=id;
        const visual=document.createElement('span');visual.className='category-visual';
        const photo=items.find(i=>i.card.dataset.category===id&&i.photos.length)?.photos[0];
        if(photo){const img=new Image();img.alt='';img.src=photo;visual.append(img)}else visual.textContent=name.slice(0,1);
        const label=document.createElement('span');label.textContent=name;
        card.append(visual,label);card.onclick=()=>{b.click();document.getElementById('products').scrollIntoView()};strip.append(card);
      }
      catalogue.push(...items);grid.replaceChildren(...items.map(x=>x.card));
      try{
        for(const line of JSON.parse(sessionStorage.getItem('kpm-bag')||'[]')){
          const item=items.find(x=>x.id===line.id);
          if(item?.stock>0&&Number.isInteger(line.qty)&&line.qty>0)cart.set(item.id,{...item,qty:Math.min(100,item.stock,line.qty)});
        }
        cartCount.textContent=String([...cart.values()].reduce((n,x)=>n+x.qty,0));
      }catch{}
      catalogue.forEach(bindProduct);filterProducts(searchInput?.value||'');
    }catch{
      const count=document.getElementById('product-count');if(count)count.textContent='Products could not load. Refresh to retry.';
    }
  }
  function showProductDetails(item) {
    const description = item.description || 'Product information and availability will be confirmed by the marketplace seller.';
    const overlay = document.createElement('div');
    overlay.className = 'detail-overlay';
    overlay.addEventListener('click', event => { if (event.target === overlay) overlay.remove(); });
    const panel = document.createElement('section');
    panel.className = 'detail-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'detail-title');
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'detail-close'; close.textContent = '×';
    close.setAttribute('aria-label', 'Close product details');
    close.addEventListener('click', () => overlay.remove());
    const media = document.createElement('div'); media.className = 'detail-media';
    media.textContent = item.seller;
    if(item.photos.length){
      const img=new Image();img.src=item.photos[0];img.alt=item.title;img.style.cssText='width:100%;max-height:320px;object-fit:contain';
      media.replaceChildren(img);
      if(item.photos.length>1){let i=0;const next=document.createElement('button');next.type='button';next.textContent='Next photo';next.onclick=()=>{i=(i+1)%item.photos.length;img.src=item.photos[i]};media.append(next);}
    }
    const body = document.createElement('div'); body.className = 'detail-content';
    const tag = document.createElement('p'); tag.className = 'eyebrow'; tag.textContent = item.seller;
    const title = document.createElement('h2'); title.id = 'detail-title'; title.textContent = item.title;
    const price = document.createElement('strong'); price.className = 'detail-price'; price.textContent = money(item.price);
    const desc = document.createElement('p'); desc.className = 'detail-description'; desc.textContent = description;
    const rating = document.createElement('p'); rating.className = 'rating'; rating.textContent = item.card.querySelector('.rating')?.textContent || 'Customer rating not available';
    const variantLabel = document.createElement('label'); variantLabel.className = 'detail-label'; variantLabel.textContent = 'Pack / option';
    const variant = document.createElement('select'); variant.className = 'detail-select';
    const variants = [item.unit||'Standard option'];
    variants.forEach(value => { const option = document.createElement('option'); option.value = value; option.textContent = value; variant.append(option); });
    const quantityLabel = document.createElement('label'); quantityLabel.className = 'detail-label'; quantityLabel.textContent = 'Quantity';
    const quantity = document.createElement('div'); quantity.className = 'detail-quantity';
    const decrease = document.createElement('button'); decrease.type = 'button'; decrease.textContent = '−'; decrease.setAttribute('aria-label', 'Decrease quantity');
    const quantityValue = document.createElement('output'); quantityValue.value = '1'; quantityValue.textContent = '1'; quantityValue.setAttribute('aria-live', 'polite');
    const increase = document.createElement('button'); increase.type = 'button'; increase.textContent = '+'; increase.setAttribute('aria-label', 'Increase quantity');
    const quantityTotal = document.createElement('p'); quantityTotal.className = 'detail-total';
    const updateQuantity = value => {
      quantityValue.value = String(value);
      quantityValue.textContent = String(value);
      quantityTotal.textContent = 'Bag addition total · ' + money(item.price * value);
      decrease.disabled = value <= 1;
    };
    let selectedQuantity = 1;
    decrease.addEventListener('click', () => { selectedQuantity = Math.max(1, selectedQuantity - 1); updateQuantity(selectedQuantity); });
    increase.addEventListener('click', () => { selectedQuantity = Math.min(99, selectedQuantity + 1); updateQuantity(selectedQuantity); });
    quantity.append(decrease, quantityValue, increase);
    updateQuantity(selectedQuantity);
    const delivery = document.createElement('p'); delivery.className = 'detail-delivery'; delivery.textContent = 'KPM will confirm delivery availability before payment.';
    const add = document.createElement('button'); add.type = 'button'; add.className = 'button detail-add'; add.textContent = 'Add to bag';
    if(item.stock<1){add.disabled=true;add.textContent="Out of stock";}
    add.addEventListener('click', () => {
      const existing = cart.get(item.id);
      if(!canAdd(item,selectedQuantity))return;
      if (existing) existing.qty += selectedQuantity;
      else cart.set(item.id, {...item, qty:selectedQuantity});
      overlay.remove(); renderCart(); toast(selectedQuantity + (selectedQuantity === 1 ? ' item added to your bag' : ' items added to your bag'));
    });
    const reviewTitle = document.createElement('h3'); reviewTitle.textContent = 'Customer reviews';
    const reviewText = document.createElement('p'); reviewText.className = 'detail-review-note'; reviewText.textContent='Loading reviews…';
    fetch(apiRoot+'/commerce/public?variant='+encodeURIComponent(item.id)).then(r=>r.json()).then(({data})=>{
      reviewText.textContent=data.length?'':'No published reviews yet.';
      for(const r of data){const text=document.createElement('span');text.style.display='block';text.textContent=r.rating+' / 5 · '+r.body;reviewText.append(text)}
    }).catch(()=>reviewText.textContent='Reviews could not load.');
    body.append(tag,title,price,desc,rating,variantLabel,variant,quantityLabel,quantity,quantityTotal,delivery,add,reviewTitle,reviewText);
    panel.append(close,media,body); overlay.append(panel); document.body.append(overlay); close.focus();
  }


  function filterProducts(query) {
    const term = query.trim().toLocaleLowerCase();
    let visible = 0;
    catalogue.forEach(item => {
      const text = (item.title + ' ' + item.seller).toLocaleLowerCase();
      const matches = (!term || text.includes(term)) && (activeCategory === 'all' || item.card.dataset.category === activeCategory);
      item.card.hidden = !matches;
      if (matches) visible++;
    });
    let empty = document.getElementById('no-search-results');
    if (!empty) {
      empty = document.createElement('p');
      empty.id = 'no-search-results';
      empty.className = 'no-results';
      empty.setAttribute('role', 'status');
      document.querySelector('.product-grid')?.after(empty);
    }
    if (empty) {
      empty.hidden = visible > 0;
      if (activeCategory !== 'all' && !term) {
        const selected = [...document.querySelectorAll('.product-filter')].find(b=>b.dataset.category===activeCategory);
        const categoryName = selected?.textContent.trim() || activeCategory;
        empty.textContent = 'No published products are available in ' + categoryName + ' yet. Check back as KPM and its partners add listings.';
      } else {
        empty.textContent = term
          ? 'No marketplace products match “' + query.trim() + '”. Try another search.'
          : 'No products are available in this view yet.';
      }
    }
    const count = document.getElementById('product-count');
    if (count) count.textContent = visible + (visible === 1 ? ' product' : ' products');
  }

  function renderCart() {
    try{sessionStorage.setItem('kpm-bag',JSON.stringify([...cart.values()].map(({id,title,price,seller,qty})=>({id,title,price,seller,qty}))))}catch{}
    const count = [...cart.values()].reduce((sum, item) => sum + item.qty, 0);
    if (cartCount) cartCount.textContent = String(count);
    const subtotal = [...cart.values()].reduce((sum, item) => sum + item.price * item.qty, 0);

    cartRoot.replaceChildren();
    const backdrop = document.createElement('div');
    backdrop.className = 'cart-backdrop';
    backdrop.addEventListener('click', closeCart);

    const drawer = document.createElement('section');
    drawer.className = 'cart-drawer';
    drawer.id = 'cart-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-labelledby', 'cart-title');

    const header = document.createElement('div');
    header.className = 'cart-drawer-head';
    const heading = document.createElement('h2');
    heading.id = 'cart-title';
    heading.textContent = 'Your bag';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'cart-close';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close bag');
    close.addEventListener('click', closeCart);
    header.append(heading, close);

    const items = document.createElement('div');
    items.className = 'cart-items';
    if (cart.size === 0) {
      const empty = document.createElement('p');
      empty.className = 'cart-empty';
      empty.textContent = 'Your bag is empty. Add a product from the catalogue to get started.';
      items.append(empty);
    } else {
      cart.forEach(item => {
        const row = document.createElement('article');
        row.className = 'cart-item';
        const thumb = document.createElement('div');
        thumb.className = 'cart-thumb';
        thumb.textContent = '✳';
        const details = document.createElement('div');
        details.className = 'cart-item-details';
        const name = document.createElement('b');
        name.textContent = item.title;
        const seller = document.createElement('small');
        seller.textContent = item.seller;
        const price = document.createElement('span');
        price.textContent = money(item.price) + ' each';
        const lineTotal = document.createElement('strong');
        lineTotal.className = 'cart-line-total';
        lineTotal.textContent = money(item.price * item.qty);
        details.append(name, seller, price, lineTotal);

        const controls = document.createElement('div');
        controls.className = 'cart-controls';
        const minus = document.createElement('button');
        minus.type = 'button';
        minus.textContent = '−';
        minus.setAttribute('aria-label', 'Decrease quantity');
        minus.addEventListener('click', () => changeQty(item.id, -1));
        const qty = document.createElement('span');
        qty.textContent = String(item.qty);
        const plus = document.createElement('button');
        plus.type = 'button';
        plus.textContent = '+';
        plus.setAttribute('aria-label', 'Increase quantity');
        plus.addEventListener('click', () => changeQty(item.id, 1));
        controls.append(minus, qty, plus);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'cart-remove';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove ' + item.title + ' from bag');
        remove.addEventListener('click', () => { cart.delete(item.id); renderCart(); toast('Item removed from your bag'); });
        const itemActions = document.createElement('div');
        itemActions.className = 'cart-item-actions';
        itemActions.append(controls, remove);
        row.append(thumb, details, itemActions);
        items.append(row);
      });
    }

    const footer = document.createElement('div');
    footer.className = 'cart-drawer-foot';
    const total = document.createElement('div');
    total.className = 'cart-subtotal';
    const label = document.createElement('span');
    label.textContent = 'Subtotal';
    const amount = document.createElement('b');
    amount.textContent = money(subtotal);
    total.append(label, amount);
    const note = document.createElement('p');
    note.textContent = 'Sign in at checkout to submit an order request.';
    const continueShopping = document.createElement('button');
    continueShopping.type = 'button';
    continueShopping.className = 'cart-continue';
    continueShopping.textContent = 'Continue shopping';
    continueShopping.addEventListener('click', closeCart);
    const checkout = document.createElement('button');
    checkout.type = 'button';
    checkout.className = 'button cart-checkout';
    checkout.textContent = 'Continue to checkout';
    checkout.disabled = cart.size === 0;
    checkout.addEventListener('click', () => {
      try {
        const bagItems = [...cart.values()].map(({id,title,price,seller,qty}) => ({id,title,price,seller,qty}));
        sessionStorage.setItem('kpm-bag', JSON.stringify(bagItems));
        window.location.href = 'customer/checkout/';
      } catch (error) {
        toast('Checkout could not be opened in this browser.');
      }
    });
    footer.append(total, note, continueShopping, checkout);
    drawer.append(header, items, footer);
    cartRoot.append(backdrop, drawer);
    document.body.classList.add('cart-open');
    close.focus();
  }

  function closeCart() {
    cartRoot.replaceChildren();
    document.body.classList.remove('cart-open');
    cartLink?.focus();
  }

  function canAdd(item,amount){
    if(!cart.has(item.id)&&cart.size>=20){toast('Up to 20 different items per order.');return false}
    if((cart.get(item.id)?.qty||0)+amount>Math.min(100,item.stock)){toast('Quantity exceeds the available stock or order limit.');return false}
    return true;
  }
  function changeQty(id, delta) {
    const item = cart.get(id);
    if (!item) return;
    if(delta>0&&!canAdd(item,delta))return;
    item.qty += delta;
    if (item.qty <= 0) cart.delete(id);
    renderCart();
  }

  function bindProduct(item) {
    const detailsButton = document.createElement('button');
    detailsButton.type = 'button';
    detailsButton.className = 'product-details-link';
    detailsButton.textContent = 'View details ↗';
    detailsButton.addEventListener('click', () => showProductDetails(item));
    item.card.querySelector('.product-body')?.append(detailsButton);
    const button = item.card.querySelector('.add');
    button?.addEventListener('click', () => {
      const existing = cart.get(item.id);
      if(!canAdd(item,1))return;
      if (existing) existing.qty++;
      else cart.set(item.id, { ...item, qty: 1 });
      renderCart();
      toast('Added to your bag');
    });
  }
  loadProducts();

  searchForm?.addEventListener('submit', event => {
    event.preventDefault();
    const query = searchInput.value.trim();
    filterProducts(query);
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
    toast(query ? 'Showing matches for “' + query + '”' : 'Showing all KPM products');
  });

  searchInput?.addEventListener('input', () => filterProducts(searchInput.value));

  document.getElementById('product-sort')?.addEventListener('change', event => {
    const grid = document.querySelector('.product-grid');
    const mode = event.target.value;
    const sorted = [...catalogue];
    if (mode === 'price-low') sorted.sort((a, b) => a.price - b.price);
    else if (mode === 'price-high') sorted.sort((a, b) => b.price - a.price);
    else if (mode === 'name') sorted.sort((a, b) => a.title.localeCompare(b.title));
    else sorted.sort((a, b) => a.title.localeCompare(b.title));
    sorted.forEach(item => grid?.append(item.card));
    filterProducts(searchInput?.value || '');
  });


  document.querySelector('.product-filters')?.addEventListener('click', event => {
      const button=event.target.closest('.product-filter');if(!button)return;
      activeCategory = button.dataset.category || 'all';
      document.querySelectorAll('.product-filter').forEach(option => {
        const selected = option === button;
        option.classList.toggle('is-active', selected);
        option.setAttribute('aria-pressed', String(selected));
      });
      filterProducts(searchInput?.value || '');
    });
  fetch(apiRoot+'/commerce/public').then(r=>r.json()).then(({data})=>{
    const campaigns=document.getElementById('campaigns');
    for(const x of data){
      const item=document.createElement('article'),title=document.createElement('h3'),text=document.createElement('p');
      title.textContent=x.title;text.textContent=x.description;item.append(title,text);campaigns.append(item);
    }
    campaigns.hidden=!data.length;
  }).catch(()=>{});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});

  cartLink?.addEventListener('click', event => {
    event.preventDefault();
    renderCart();
  });

  menuButton?.addEventListener('click', () => {
    const expanded = menuButton.getAttribute('aria-expanded') === 'true';
    menuButton.setAttribute('aria-expanded', String(!expanded));
    menuButton.setAttribute('aria-label', expanded ? 'Open navigation' : 'Close navigation');
    nav?.classList.toggle('nav-open', !expanded);
  });

  nav?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    nav.classList.remove('nav-open');
    menuButton?.setAttribute('aria-expanded', 'false');
    menuButton?.setAttribute('aria-label', 'Open navigation');
  }));

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && cartRoot.firstChild) closeCart();
    if (event.key === 'Escape') document.querySelector('.detail-overlay')?.remove();
  });
})();