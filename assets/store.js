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
    const seller = card.querySelector('.product-body > small')?.textContent.trim() || 'Marketplace';
    return { id: 'demo-' + index, title, price, seller, card };
  }

  const catalogue = products.map(productInfo);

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
      empty.textContent = 'No sample products match “' + query.trim() + '”. Try another search.';
    }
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
        const details = document.createElement('div');
        const name = document.createElement('b');
        name.textContent = item.title;
        const seller = document.createElement('small');
        seller.textContent = item.seller;
        const price = document.createElement('span');
        price.textContent = money(item.price) + ' each';
        details.append(name, seller, price);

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
        row.append(details, controls);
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
    note.textContent = 'Preview only — checkout and payments are not connected.';
    const checkout = document.createElement('button');
    checkout.type = 'button';
    checkout.className = 'button cart-checkout';
    checkout.textContent = 'Continue to checkout';
    checkout.disabled = cart.size === 0;
    checkout.addEventListener('click', () => toast('Checkout will be connected after the customer and payment modules are built.'));
    footer.append(total, note, checkout);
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
    const button = item.card.querySelector('.add');
    button?.addEventListener('click', () => {
      const existing = cart.get(item.id);
      if (existing) existing.qty++;
      else cart.set(item.id, { ...item, qty: 1 });
      renderCart();
      toast('Added to your preview bag');
    });
  });

  searchForm?.addEventListener('submit', event => {
    event.preventDefault();
    const query = searchInput.value.trim();
    filterProducts(query);
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
    toast(query ? 'Showing sample matches for “' + query + '”' : 'Showing all sample products');
  });

  searchInput?.addEventListener('input', () => {
    if (searchInput.value.trim() === '') filterProducts('');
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
  });
})();