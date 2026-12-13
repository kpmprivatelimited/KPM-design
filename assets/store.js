(() => {
  'use strict';

  const products = [...document.querySelectorAll('.product')];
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
    style: 'currency', currency: 'INR', maximumFractionDigits: 0
  }).format(value);

  function toast(message) {
    if (!toastNode) return;
    toastNode.textContent = message;
    toastNode.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastNode.classList.remove('show'), 2400);
  }

  function productInfo(card, index) {
    const title = card.querySelector('h3')?.textContent.trim() || 'Marketplace product';
    const priceText = card.querySelector('.product-body strong')?.textContent || '';
    const price = Number(priceText.replace(/[^0-9.]/g, '')) || 0;
    const seller = card.querySelector('.product-body > small')?.textContent.trim() || 'KPM Marketplace';
    const sourceIndex = Number(card.dataset.sourceIndex);
    return { id: 'kpm-' + index, title, price, seller, sourceIndex, card };
  }

  const catalogue = products.map(productInfo);
  function applySourceImages() {
    const source = window.KPM_SOURCE_IMAGES;
    if (!source?.products?.length) return;
    if (source.logo) document.querySelectorAll('.brand').forEach(brand => {
      const logo = document.createElement('img');
      logo.src = source.logo;
      logo.alt = 'KPM Private Limited';
      logo.loading = 'eager';
      brand.replaceChildren(logo);
    });
    const hero = document.querySelector('.hero-photo');
    if (hero) hero.style.backgroundImage = 'linear-gradient(0deg,#183c2630,transparent 45%),url("' + source.products[0].img + '")';
    const storyImage = document.querySelector('.story-image');
    if (storyImage) storyImage.style.backgroundImage = 'url("' + source.products[0].img + '")';
    const naturalCategory = document.querySelector('.cat-natural');
    if (naturalCategory) naturalCategory.style.backgroundImage = 'linear-gradient(0deg,#123f2bcc,transparent 78%),url("' + source.products[0].img + '")';
    const naturalsArt = document.querySelector('.naturals-art');
    if (naturalsArt) {
      naturalsArt.textContent = '';
      const img = document.createElement('img');
      img.src = source.products[6].img;
      img.alt = 'KPM coconut oil product';
      img.loading = 'lazy';
      naturalsArt.append(img);
      const label = document.createElement('span');
      label.textContent = 'ROOTED IN NATURE';
      naturalsArt.append(label);
    }
    const cards = [...document.querySelectorAll('.product')];
    cards.forEach((card, index) => {
      const sourceIndex = Number(card.dataset.sourceIndex);
      if (!Number.isInteger(sourceIndex) || !source.products[sourceIndex]) return;
      const art = cards[index].querySelector('.product-art');
      if (!art) return;
      art.textContent = '';
      const img = document.createElement('img');
      img.src = source.products[sourceIndex].img;
      img.alt = source.products[sourceIndex].name;
      img.loading = 'lazy';
      art.append(img);
    });
  }

  function showProductDetails(item) {
    const source = window.KPM_SOURCE_IMAGES?.products || [];
    const sourceMatch = Number.isInteger(item.sourceIndex) ? source[item.sourceIndex] : null;
    const description = sourceMatch ? (sourceMatch.name + ' from the KPM source catalogue, listed as ' + sourceMatch.unit + '. Please confirm current availability with KPM before ordering.') : 'Product information will be confirmed by the marketplace seller.';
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
    if (sourceMatch?.img) {
      const img = document.createElement('img'); img.src = sourceMatch.img; img.alt = sourceMatch.name; media.append(img);
    } else {
      media.textContent = item.title.toLowerCase().includes('honey') ? '🍯' : '✳';
    }
    const body = document.createElement('div'); body.className = 'detail-content';
    const tag = document.createElement('p'); tag.className = 'eyebrow'; tag.textContent = item.seller;
    const title = document.createElement('h2'); title.id = 'detail-title'; title.textContent = item.title;
    const price = document.createElement('strong'); price.className = 'detail-price'; price.textContent = money(item.price);
    const desc = document.createElement('p'); desc.className = 'detail-description'; desc.textContent = description;
    const rating = document.createElement('p'); rating.className = 'rating'; rating.textContent = item.card.querySelector('.rating')?.textContent || 'Customer rating not available';
    const variantLabel = document.createElement('label'); variantLabel.className = 'detail-label'; variantLabel.textContent = 'Pack / option';
    const variant = document.createElement('select'); variant.className = 'detail-select';
    const variants = sourceMatch ? [sourceMatch.unit] : ['Standard option'];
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
    const delivery = document.createElement('p'); delivery.className = 'detail-delivery'; delivery.textContent = 'Delivery estimate and serviceability will be shown after your delivery PIN code is connected.';
    const add = document.createElement('button'); add.type = 'button'; add.className = 'button detail-add'; add.textContent = 'Add to bag';
    add.addEventListener('click', () => {
      const existing = cart.get(item.id);
      if (existing) existing.qty += selectedQuantity;
      else cart.set(item.id, {...item, qty:selectedQuantity});
      overlay.remove(); renderCart(); toast(selectedQuantity + (selectedQuantity === 1 ? ' item added to your preview bag' : ' items added to your preview bag'));
    });
    const reviewTitle = document.createElement('h3'); reviewTitle.textContent = 'Customer reviews';
    const reviewText = document.createElement('p'); reviewText.className = 'detail-review-note'; reviewText.textContent = 'Reviews are not available yet. Verified customer reviews will appear when the review module is connected.';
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
      empty.textContent = 'No KPM products match “' + query.trim() + '”. Try another search.';
    }
    const count = document.getElementById('product-count');
    if (count) count.textContent = visible + (visible === 1 ? ' KPM product' : ' KPM products');
  }

  function renderCart() {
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
      empty.textContent = 'Your bag is empty. Add a product from the sample catalogue to get started.';
      items.append(empty);
    } else {
      cart.forEach(item => {
        const row = document.createElement('article');
        row.className = 'cart-item';
        const thumb = document.createElement('div');
        thumb.className = 'cart-thumb';
        const cartSource = window.KPM_SOURCE_IMAGES?.products?.[item.sourceIndex];
        if (cartSource?.img) {
          const image = document.createElement('img');
          image.src = cartSource.img;
          image.alt = '';
          image.loading = 'lazy';
          thumb.append(image);
        } else {
          thumb.textContent = '✳';
        }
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
    note.textContent = 'Preview bag only — delivery, checkout and payments are not connected.';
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
        const previewItems = [...cart.values()].map(({id,title,price,seller,qty}) => ({id,title,price,seller,qty}));
        sessionStorage.setItem('kpm-checkout-preview', JSON.stringify(previewItems));
        window.location.href = 'customer/checkout/';
      } catch (error) {
        toast('Checkout preview could not be opened in this browser.');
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

  function changeQty(id, delta) {
    const item = cart.get(id);
    if (!item) return;
    item.qty += delta;
    if (item.qty <= 0) cart.delete(id);
    renderCart();
  }

  catalogue.forEach(item => {
    const detailsButton = document.createElement('button');
    detailsButton.type = 'button';
    detailsButton.className = 'product-details-link';
    detailsButton.textContent = 'View details ↗';
    detailsButton.addEventListener('click', () => showProductDetails(item));
    item.card.querySelector('.product-body')?.append(detailsButton);
    const button = item.card.querySelector('.add');
    button?.addEventListener('click', () => {
      const existing = cart.get(item.id);
      if (existing) existing.qty++;
      else cart.set(item.id, { ...item, qty: 1 });
      renderCart();
      toast('Added to your preview bag');
    });
  });

  applySourceImages();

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
    else sorted.sort((a, b) => a.sourceIndex - b.sourceIndex);
    sorted.forEach(item => grid?.append(item.card));
    filterProducts(searchInput?.value || '');
  });

  document.querySelectorAll('.product-filter').forEach(button => {
    button.addEventListener('click', () => {
      activeCategory = button.dataset.category || 'all';
      document.querySelectorAll('.product-filter').forEach(option => {
        const selected = option === button;
        option.classList.toggle('is-active', selected);
        option.setAttribute('aria-pressed', String(selected));
      });
      filterProducts(searchInput?.value || '');
    });
  });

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