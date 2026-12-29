(() => {
  "use strict";
  const root = document.getElementById("storefront");
  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];
  const api = "https://kpm-marketplace-api-preview.kpmprivatelimited.workers.dev/api";
  const dialog = $("dialog"),
    inside = $("#inside");
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const icon = (name, size = 19) =>
    `<svg width="${size}" height="${size}" aria-hidden="true"><use href="#store-${name}"/></svg>`;
  const inr = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  const money = (minor) => inr.format(minor / 100);
  const cart = new Map(),
    saved = new Set(),
    pendingSaved = new Set(),
    items = new Map(),
    categories = new Map();
  let loaded = false,
    loading = false,
    lastSync = 0,
    catalogueGeneration = 0,
    plannedPending = false,
    plannedUnavailable = false,
    pendingMerge = null,
    group = "all",
    query = "",
    budget = false,
    discount = false,
    slide = 0,
    slides = [],
    current,
    qty,
    photo;
  const read = (key, fallback) => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? "null") ?? fallback;
    } catch {
      return fallback;
    }
  };
  let timer;
  function feedback(message) {
    $("#feedback").textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => ($("#feedback").textContent = ""), 3500);
  }
  function openBox(label, html, cartView = false) {
    $("#title").textContent = label;
    inside.classList.toggle("cart-drawer", cartView);
    inside.innerHTML = html;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function close() {
    dialog.close();
    inside.classList.remove("cart-drawer");
    inside.replaceChildren();
    applyPendingPlanned();
  }
  $("#close").onclick = close;
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener("click", (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom) close();
  });

  // Category names and ordering always come from the public admin catalogue.
  // New categories can use a published product photo or a fallback icon.
  const art = [
    [/coconut/i, "TreePalm"],
    [/naturals/i, "Leaf"],
    [/fashion|cloth/i, "Shirt"],
    [/beauty|cosmetic/i, "Sparkles"],
    [/mobile|phone/i, "Smartphone"],
    [/electronic|audio/i, "Headphones"],
    [/home.*kitchen|appliance/i, "CookingPot"],
    [/food|grocer/i, "ShoppingBasket"],
    [/furniture|decor/i, "Sofa"],
    [/accessor/i, "Watch"],
    [/sport|fitness/i, "Dumbbell"],
    [/baby|kids/i, "Baby"],
    [/toy|game/i, "Puzzle"],
    [/book|stationery/i, "BookOpen"],
    [/auto/i, "Car"],
    [/hardware|electrical/i, "Plug"],
    [/clean/i, "Brush"],
    [/jewel/i, "Gem"],
    [/health/i, "HeartPulse"],
    [/pet/i, "PawPrint"],
    [/garden/i, "Flower2"],
    [/gift/i, "Gift"],
    [/shoe|footwear/i, "Footprints"],
  ];
  const glyph = (name) => art.find(([re]) => re.test(name))?.[1] || "Package";
  async function get(path, timeout = 15000) {
    const r = await fetch(api + path, { cache: "no-store", signal: AbortSignal.timeout(timeout) });
    if (!r.ok) throw Error("Catalogue unavailable");
    const { data } = await r.json();
    if (!Array.isArray(data)) throw Error("Invalid catalogue");
    return data;
  }
  async function products(path = "/products", timeout = 15000) {
    const rows = new Map();
    for (let page = 1; ; page++) {
      const batch = await get(path + "?limit=100&page=" + page, timeout);
      const size = rows.size;
      for (const product of batch) rows.set(product.id, product);
      if (batch.length < 100) break;
      if (rows.size === size) throw Error("Pagination did not advance");
    }
    return [...rows.values()];
  }
  function setCatalogue(groups, rows, plannedRows = []) {
    items.clear();
    categories.clear();
    for (const c of groups) categories.set(c.id, { id: c.id, name: c.name, items: [],
      image:c.imageRevision ? api+"/commerce/category-images/"+encodeURIComponent(c.id)+"?v="+encodeURIComponent(c.imageRevision) : null });
    for (const p of rows) {
      const c = p.category;
      if (c && !categories.has(c.id)) categories.set(c.id, { ...c, items: [] });
      for (const v of p.variants || []) {
        if (!v.id || !Number.isSafeInteger(v.priceMinor) || v.priceMinor <= 0) continue;
        const attr = v.attributes || {};
        const mrp = Math.max(v.priceMinor, ...[attr.mrpMinor, v.originalMinor].filter(Number.isSafeInteger));
        const title = [p.name, attr.unit].filter(Boolean).join(" · ");
        const item = {
          id: v.id,
          name: p.name,
          productId:p.id,averageRating:p.averageRating,reviewCount:p.reviewCount,
          title,
          brand: attr.brand || "",
          unit: attr.unit || "",
          description: p.description || "",
          category: categories.get(c?.id)?.name || "",
          seller: p.ownershipType === "kpm" ? "KPM" : "Marketplace partner",
          sku: v.sku,
          price: v.priceMinor,
          mrp,
          stock: Math.max(0, Math.min(100, Math.floor(Number(v.stockQuantity) || 0))),
          photos: Array.from(
            { length: Math.min(6, Number(attr.photos) || 0) },
            (_, i) => api + "/commerce/photos/" + encodeURIComponent(p.id) + "/" + i,
          ),
        };
        item.off = Math.floor((100 * (mrp - item.price)) / mrp);
        items.set(item.id, item);
        categories.get(c?.id)?.items.push(item);
      }
    }
    addPlanned(plannedRows);
    for (const c of categories.values()) c.photo = c.image || c.items.find((p) => !p.planned && p.photos.length)?.photos[0];
  }
  function addPlanned(plannedRows) {
    // Discovery-only records have no actual variant, inventory or price.
    for (const p of plannedRows) {
      if (!p || !plannedId(p.id) || typeof p.name!=="string" || !p.name.trim() || p.availability !== "not_yet_available" ||
          p.priceMinor !== null || p.stockQuantity !== null || !categories.has(p.categoryId) || items.has(p.id)) continue;
      const item = {id:p.id, name:p.name, title:p.name, description:p.description||"",
        category:categories.get(p.categoryId).name, seller:"Planned assortment", sku:"",
        price:null,mrp:null,off:0,stock:0,planned:true,photos:p.imageRevision?
          [api+"/planned-products/"+encodeURIComponent(p.id)+"/image?v="+encodeURIComponent(p.imageRevision)]:[]};
      items.set(item.id,item);
      categories.get(p.categoryId).items.push(item);
    }
  }
  const plannedId = id => typeof id === "string" && /^planned-[a-f0-9-]{36}$/.test(id);
  function persistWishlist() {
    try { sessionStorage.setItem("kpm-wishlist", JSON.stringify([...new Set([...saved, ...pendingSaved])])); } catch {}
  }
  function restore() {
    cart.clear();
    saved.clear();
    pendingSaved.clear();
    const lines = read("kpm-bag", []),
      ids = read("kpm-wishlist", []);
    if (Array.isArray(lines))
      for (const l of lines) {
        const p = items.get(l?.id);
        if (p?.stock && Number.isInteger(l.qty) && l.qty > 0 && cart.size < 20)
          cart.set(p.id, Math.min(l.qty, p.stock));
      }
    if (Array.isArray(ids)) for (const id of ids) {if (items.has(id)) saved.add(id); else if(plannedId(id)) pendingSaved.add(id)}
    badges();
  }
  function persist() {
    try {
      const lines = [...cart].map(([id, qty]) => {
        const p = items.get(id);
        return { id, title: p.title, price: p.price / 100, seller: p.seller, qty };
      });
      sessionStorage.setItem("kpm-bag", JSON.stringify(lines));
      return true;
    } catch {
      return false;
    }
  }
  function badges() {
    for (const el of $$(".count")) {
      const n = [...cart.values()].reduce((a, b) => a + b, 0);
      el.textContent = n;
      el.hidden = !n;
    }
    for (const el of $$(".saved")) {
      el.textContent = saved.size;
      el.hidden = !saved.size;
    }
    for (const el of $$("[data-fav]")) el.setAttribute("aria-pressed", String(saved.has(el.dataset.fav)));
  }
  function visual(url, label) {
    return url
      ? `<img src="${escape(url)}" alt="${escape(label)}" loading="lazy" decoding="async">`
      : icon(glyph(label), 36);
  }
  root.addEventListener(
    "error",
    (e) => {
      if (e.target.matches("img[loading]")) {
        const holder = document.createElement("span");
        holder.innerHTML = icon("Package", 36);
        e.target.replaceWith(holder);
      }
    },
    true,
  );
  function category(c, compact = false) {
    const art = !c.image && window.KPMCategoryArt?.(c.id);
    const picture = art
      ? `<img alt="" width="216" height="216" loading="lazy" decoding="async" src="${escape(art.small)}" srcset="${escape(art.small)} 216w, ${escape(art.large)} 640w" sizes="80px">`
      : visual(c.photo, c.name);
    return `<button class="${compact ? "product-filter" : "category-button"}" data-group="cat:${escape(c.id)}"><span class="${compact ? "catpic" : "tile"}" aria-hidden="true">${picture}</span><b>${escape(c.name)}</b></button>`;
  }
  const directory = () => [...categories.values()].map((c) => category(c)).join("");
  function price(p) {
    if (p.planned) return '<div class="price"><b>Price not announced</b></div>';
    return `<div class="price"><b>${money(p.price)}</b>${p.mrp > p.price ? `<s>${money(p.mrp)}</s><em>${p.off ? p.off + "% off" : "Save " + money(p.mrp - p.price)}</em>` : ""}</div>`;
  }
  const heart = (p) =>
    `<button class="heart" data-fav="${escape(p.id)}" aria-label="Save ${escape(p.title)}" aria-pressed="${saved.has(p.id)}">${icon("Heart")}</button>`;
  const addLabel = (p) => p.planned ? "Not yet available" : p.stock ? "Add to cart" : "Out of stock";
  function score(p){
    if(!p.reviewCount||!Number.isFinite(p.averageRating))return "";
    const value=p.averageRating.toFixed(1);
    return `<span class="rating-point" aria-label="${value} out of 5 from ${Number(p.reviewCount)} reviews">${value}<span aria-hidden="true">★</span></span>`;
  }
  function card(p, wide = false) {
    const name = escape(p.title);
    return `<article class="product${wide ? " wide" : ""}"><button class="open" data-product="${escape(p.id)}">
      <span class="art">${visual(p.photos[0], p.name)}${score(p)}</span><div class="meta">
      ${wide ? `<small>${escape(p.brand || p.seller)}</small>` : ""}<h3>${name}</h3>${price(p)}${p.planned&&p.photos.length?'<small>Reference image (illustrative)</small>':""}
      ${wide ? `<p>${escape(p.description)}</p><strong>View details ${icon("ArrowRight", 16)}</strong>` : ""}</div>
      </button>${heart(p)}<button class="add" data-add="${escape(p.id)}" ${p.stock ? "" : "disabled"} aria-label="${addLabel(p)} — ${name}">${icon("ShoppingCart", 16)} ${addLabel(p)}</button></article>`;
  }
  const deal = (p) => p.stock > 0 && p.mrp > p.price;
  const natural = (p) => /coconut|copra|kpm naturals/i.test(p.category + " " + p.name);
  let promotions = [], standardSlides = [], lastCampaigns = [], campaignRequest = 0;
  const indiaDay=()=>new Date(Date.now()+330*60000).toISOString().slice(0,10);
  let displayedDay=indiaDay();
  function refreshPromotions(){
    const request=++campaignRequest;
    get("/commerce/public").then(rows=>{
      if(request===campaignRequest)renderPromotions(rows);
    }).catch(()=>{if(request===campaignRequest)renderPromotions(lastCampaigns)});
  }
  function checkPromotionDate(){
    if(displayedDay===indiaDay())return;
    renderPromotions(lastCampaigns);
    refreshPromotions();
  }
  function scheduleMidnight(){
    const tomorrow=86400000-(Date.now()+330*60000)%86400000;
    setTimeout(()=>{checkPromotionDate();scheduleMidnight()},tomorrow+100);
  }
  scheduleMidnight();
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkPromotionDate()});
  window.addEventListener("pageshow",checkPromotionDate);
  function promotionCard(s) {
    const target = s.product ? 'data-product="'+escape(s.product)+'"' : 'data-group="all"';
    return `<article class="promo-card" data-theme="${escape(s.theme)}">
      <div><small>${escape(s.label)}</small><strong>${escape(s.heading)}</strong><p>${escape(s.sub)}</p>
      <button class="promo-cta" ${target}>Shop now ${icon("ArrowRight",16)}</button></div>
      ${s.photo?visual(s.photo,s.heading):""}</article>`;
  }
  function renderPromotions(campaigns) {
    displayedDay=indiaDay();
    lastCampaigns=campaigns;
    promotions=campaigns.filter(c=>(!c.startDate||c.startDate<=displayedDay)&&
      (!c.endDate||c.endDate>=displayedDay)&&(!c.variantId||items.has(c.variantId))).map(c=>({
      label:({offer:'New offer',announcement:'Announcement',banner:'Featured'})[c.kind]||'Featured',
      heading:c.title,sub:c.description,theme:c.theme||'grove',product:c.variantId,group:'all',
      photo:c.imageRevision ? api+'/commerce/campaign-images/'+encodeURIComponent(c.id)+'?v='+encodeURIComponent(c.imageRevision)
        : items.get(c.variantId)?.photos[0]
    }));
    slides=[...promotions.slice(0,4),...standardSlides];
    showSlide(0);
    if(location.hash==='#offers')openOffers(false);
  }
  function leaveOffers(){
    $("#offers").hidden=true;
    $(".promo-products").replaceChildren();
    $("#offers .promo-grid").replaceChildren();
    if(location.hash==='#offers')history.replaceState(null,'',location.pathname+location.search);
  }
  function openOffers(push=true){
    if(push)close();
    if(push&&location.hash!=='#offers')history.pushState(null,'','#offers');
    $("#home").hidden=$("#listing").hidden=true;
    $("#offers").hidden=false;
    const deals=[...items.values()].filter(deal).sort((a,b)=>b.off-a.off);
    $("#offers .promo-grid").innerHTML=promotions.map(promotionCard).join("")||
      (deals.length?'':'<p>No offers right now. <button class="outline" data-group="all">Shop all products</button></p>');
    $("#offerDeals").hidden=!deals.length;
    $(".promo-products").innerHTML=deals.map(p=>card(p)).join("");
    if(push)window.scrollTo(0,0);
  }
  window.addEventListener("hashchange",()=>{
    if(location.hash==="#offers")openOffers(false);
    else if(!$("#offers").hidden)home();
  });
  function paintHome(preserveHero=false) {
    const groups = [...categories.values()],
      data = [...items.values()];
    const offers = data.filter(deal).sort((a, b) => b.off - a.off);
    const top = (offers.length ? offers : data).slice(0, 6);
    const rest = data.filter((p) => !top.includes(p)).slice(0, 6);
    $(".departments").hidden = !groups.length;
    $(".departments").innerHTML =
      `<button data-action="categories"><span class="catpic">${icon("Grid2X2", 27)}</span><b>All</b></button>` +
      groups
        .slice(0, 10)
        .map((c) => category(c, true))
        .join("");
    $("#deals").hidden = !top.length;
    $("#deals h2").innerHTML = offers.length ? icon("Zap", 26) + " Top deals" : "Featured products";
    $("#deals .sectionHead button").dataset.group = offers.length ? "deals" : "all";
    $("#featured").innerHTML = top.map((p) => card(p, top.length === 1)).join("");
    $("#newest").hidden = !rest.length;
    $("#picks").innerHTML = rest.map((p) => card(p, rest.length === 1)).join("");
    const hasNatural = data.some(natural);
    $("#naturals").hidden = !hasNatural;
    $$("[data-jump]").forEach((b) => {
      const id = b.dataset.jump;
      b.hidden = document.getElementById(id).hidden;
      if (id === "deals") b.textContent = offers.length ? "Featured offers" : "Products";
    });
    const sections = groups.filter((c) => c.items.some((p) => p.stock)).slice(0, 3);
    $(".promos").hidden = sections.length < 2;
    $(".promos").innerHTML = sections
      .map((c) => {
        const list = c.items.filter((p) => p.stock),
          min = Math.min(...list.map((p) => p.price));
        return `<button data-group="cat:${escape(c.id)}"><div><small>Shop</small><h3>${escape(c.name)}</h3><span>From ${money(min)}</span><i>${icon("ArrowRight", 17)}</i></div><div class="bundle">${visual(c.photo, c.name)}</div></button>`;
      })
      .join("");
    if(preserveHero)return;
    slides = [
      {
        label: "KPM Marketplace",
        heading: "Shop with KPM",
        sub: groups.length
          ? "Explore " + groups.length + (groups.length === 1 ? " category" : " categories") + " in one place"
          : "Discover our latest collections",
        group: "all",
      },
    ];
    if (offers.length)
      slides.push({
        label: "Featured offers",
        heading: offers[0].off ? "Up to " + offers[0].off + "% off" : "Top deals",
        sub: "On selected in-stock products",
        group: "deals",
        product:offers[0].id,
        photo: offers[0].photos[0],
      });
    for (const c of sections)
      if (slides.length < 3 && c.photo && !slides.some((s) => s.photo === c.photo)) {
        slides.push({
          label: "Featured collection",
          heading: "New arrivals",
          sub: c.name,
          group: "cat:" + c.id,
          photo: c.photo,
        });
      }
    standardSlides=slides;
    showSlide(0);
  }
  function showSlide(i) {
    if (!slides.length) return;
    slide = (i + slides.length) % slides.length;
    const s = slides[slide];
    $(".hero").dataset.page = s.photo ? slide : 0;
    if(s.theme)$(".hero").dataset.theme=s.theme;
    else delete $(".hero").dataset.theme;
    $(".campaignImage").hidden = !!s.photo;
    $(".campaign .arrange")?.remove();
    if (s.photo)
      $(".campaign").insertAdjacentHTML(
        "beforeend",
        '<div class="arrange">' + visual(s.photo, s.sub) + "</div>",
      );
    $(".kicker strong").textContent = s.label;
    $("h1").textContent = s.heading;
    $(".heroText p").textContent = s.sub;
    const action=$("#shopNow").dataset;
    delete action.group;delete action.product;
    if(s.product)action.product=s.product;else action.group=s.group;
    $$(".navarrow,.pages").forEach((el) => (el.hidden = slides.length < 2));
    $(".pages").innerHTML = slides
      .map(
        (s, k) =>
          `<button data-slide="${k}" aria-label="${escape(s.label)}" aria-pressed="${k === slide}"><i></i></button>`,
      )
      .join("");
  }
  $(".prev").onclick = () => showSlide(slide - 1);
  $(".next").onclick = () => showSlide(slide + 1);
  let touch = 0;
  $(".hero").addEventListener("touchstart", (e) => (touch = e.touches[0].clientX), { passive: true });
  $(".hero").addEventListener(
    "touchend",
    (e) => {
      const dx = e.changedTouches[0].clientX - touch;
      if (Math.abs(dx) > 50) showSlide(slide + (dx > 0 ? -1 : 1));
    },
    { passive: true },
  );

  function results() {
    const c = group.startsWith("cat:") ? categories.get(group.slice(4)) : null;
    $("#listTitle").textContent = query
      ? "Results for “" + query + "”"
      : c?.name ||
        { deals: "Top deals", naturals: "KPM Naturals", all: "All products" }[group] ||
        "Category unavailable";
    $("#budget").setAttribute("aria-pressed", String(budget));
    $("#half").setAttribute("aria-pressed", String(discount));
    const words = query.toLowerCase().split(/\s+/);
    const rows = (c ? c.items : group.startsWith("cat:") ? [] : [...items.values()]).filter((p) => {
      if ((group === "deals" || discount) && !deal(p)) return false;
      if (group === "naturals" && !natural(p)) return false;
      if (budget && (p.planned || p.price >= 100000)) return false;
      const haystack = [p.title, p.brand, p.category, p.seller, p.sku].join(" ").toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
    const sort = {
      low: (a, b) => Number(!!a.planned)-Number(!!b.planned) || a.price - b.price,
      high: (a, b) => Number(!!a.planned)-Number(!!b.planned) || b.price - a.price,
      az: (a, b) => a.title.localeCompare(b.title),
      discount: (a, b) => b.off - a.off,
    }[$("#sort").value];
    if (sort) rows.sort(sort);
    $("#num").textContent = rows.length + (rows.length === 1 ? " item" : " items") + (plannedPending ? " · loading additional listings…" : "");
    const message =
      plannedPending ? "Loading additional catalogue listings…" : plannedUnavailable ? "Some additional listings could not be loaded. Try again." :
      budget || discount || query
        ? "No products match your selection."
        : group === "all"
          ? "No products are available yet."
          : "No products in this collection yet.";
    $("#items").innerHTML =
      rows.map((p) => card(p)).join("") ||
      `<div class="empty" role="status"><p>${message}</p>${plannedPending?'':`<button class="outline" ${plannedUnavailable?'data-action="retry">Try again':budget || discount ? 'data-action="reset">Clear filters' : group === "all" && !query ? 'data-action="home">Return home' : 'data-group="all">Browse all products'}</button>`}</div>`;
  }
  function browse(key, term = "") {
    close();
    leaveOffers();
    group = key;
    query = term;
    $("#query").value = term;
    budget = discount = false;
    $("#sort").value = "featured";
    $("#home").hidden = true;
    $("#listing").hidden = false;
    results();
    $("#listTitle").focus({ preventScroll: true });
    $("#listing").scrollIntoView();
  }
  function home(section) {
    leaveOffers();
    close();
    $("#home").hidden = false;
    $("#listing").hidden = true;
    $("#items").replaceChildren();
    $("#query").value = "";
    if (section) $("#" + section).scrollIntoView();
    else window.scrollTo(0, 0);
  }
  $("#budget").onclick = () => {
    budget = !budget;
    results();
  };
  $("#half").onclick = () => {
    discount = !discount;
    results();
  };
  $("#sort").onchange = results;
  $(".search").onsubmit = (e) => {
    e.preventDefault();
    if (ready()) browse("all", $("#query").value.trim());
  };

  function step(n, max, id) {
    const ref = id ? `data-ref="${escape(id)}"` : "";
    return `<div class="step"><button aria-label="Decrease quantity" data-step="-1" ${ref} ${n <= 1 ? "disabled" : ""}>${icon("Minus", 15)}</button><b>${n}</b><button aria-label="Increase quantity" data-step="1" ${ref} ${n >= max ? "disabled" : ""}>${icon("Plus", 15)}</button></div>`;
  }
  function mini(p, inCart) {
    const id = escape(p.id),
      label = escape(p.title);
    return `<div class="mini"><button data-product="${id}" aria-label="View ${label}">${visual(p.photos[0], p.name)}</button><div><h3>${label}</h3><strong>${p.planned?"Price not announced":money(p.price)}</strong>${inCart ? step(cart.get(p.id), p.stock, p.id) : `<button class="outline" data-product="${id}">View product</button>`}</div><button class="remove" aria-label="Remove ${label}" data-remove="${id}" data-bag="${inCart}">${icon("Trash2", 18)}</button></div>`;
  }
  const remaining = (p) => p.stock - (cart.get(p.id) || 0);
  function detail(id) {
    current = id;
    qty = 1;
    photo = 0;
    const p = items.get(id);
    if (!p) return;
    if (p.planned) {
      openBox(p.category || "Product details",`<div class="detailArt">${visual(p.photos[0],p.name)}${heart(p)}</div>
        <h2>${escape(p.title)}</h2>${price(p)}
        ${p.photos.length?"<small>Reference image (illustrative)</small>":""}
        ${p.description?"<p>"+escape(p.description)+"</p>":""}
        <p>Not yet available. Price and availability will be announced when confirmed.</p>
        <button class="primary" disabled>Not yet available</button>`);
      return;
    }
    const max = remaining(p);
    openBox(
      p.category || "Product details",
      `<div class="detailArt">${visual(p.photos[0], p.name)}${score(p)}${heart(p)}</div>
    ${p.photos.length > 1 ? '<div class="gallery">' + p.photos.map((url, i) => `<button data-photo="${i}" aria-label="Photo ${i + 1}" aria-pressed="${i === 0}">${visual(url, p.name)}</button>`).join("") + "</div>" : ""}
    <div><small>${escape(p.brand || p.seller)}</small><h2>${escape(p.title)}</h2>${price(p)}</div>
    ${p.description ? "<p>" + escape(p.description) + "</p>" : ""}
    ${max ? `<div class="row"><strong>Quantity</strong>${step(qty, max)}</div><button class="primary" data-action="add">${icon("ShoppingCart")} Add to cart · <span class="lineTotal">${money(p.price)}</span></button>` : p.stock ? '<button class="primary" data-action="cart">View cart · limit reached</button>' : "<p>Out of stock</p>"}
    <small>Delivery availability is confirmed at checkout.</small>
    <section class="reviews"><h3>Customer reviews</h3><div role="status">Loading reviews…</div></section>`,
    );
    const reviews = $(".reviews div");
    get("/commerce/public?variant=" + encodeURIComponent(id))
      .then((rows) => {
        if(!reviews.isConnected)return;
        const count=Number(rows[0]?.reviewCount??rows.length);
        const average=Number(rows[0]?.averageRating??(rows.reduce((sum,r)=>sum+r.rating,0)/count));
        for(const item of items.values()){
          if(item.productId===p.productId){item.reviewCount=count;item.averageRating=average}
        }
        const updateBadge=holder=>{
          if(!holder)return;
          holder.querySelector('.rating-point')?.remove();
          holder.insertAdjacentHTML('beforeend',score(p));
        };
        updateBadge($(".detailArt"));
        for(const button of $$(".product .open")){
          if(items.get(button.dataset.product)?.productId===p.productId)updateBadge(button.querySelector('.art'));
        }
        $(".reviews h3").textContent=count?"Customer reviews · "+average.toFixed(1)+" / 5 ("+count+")":"Customer reviews";
        reviews.textContent = rows.length ? "" : "No published reviews yet.";
        for (const review of rows) {
          const entry = document.createElement("p");
          const stars=document.createElement("strong");
          stars.textContent="★".repeat(review.rating)+"☆".repeat(5-review.rating)+" · Verified purchase";
          stars.setAttribute("aria-label",review.rating+" out of 5 · Verified purchase");
          entry.style.overflowWrap="anywhere";
          entry.append(stars,document.createElement("br"),document.createTextNode(review.body));
          reviews.append(entry);
          if(review.photoCount){
            const strip=document.createElement('div');strip.className='review-strip';
            for(let n=0;n<review.photoCount;n++){
              const btn=document.createElement('button'),img=document.createElement('img');
              btn.type='button';btn.setAttribute('aria-expanded','false');
              img.alt='Customer photo '+(n+1);img.loading='lazy';
              img.src=api+'/commerce/review-photos/'+encodeURIComponent(review.id)+'/'+n;
              btn.onclick=()=>btn.setAttribute('aria-expanded',String(btn.getAttribute('aria-expanded')!=='true'));
              btn.append(img);strip.append(btn);
            }
            reviews.append(strip);
          }
        }
      })
      .catch(() => {
        reviews.textContent = "Reviews could not load.";
      });
  }
  function updateCart() {
    badges();
    persist();
    actions.cart();
  }
  function add(id, count) {
    const p = items.get(id);
    if (!p || p.planned || !p.stock) { feedback(p ? addLabel(p) : "Product unavailable"); return; }
    if (!cart.has(id) && cart.size >= 20) {
      actions.cart();
      $("#cartError").textContent = "You can check out with up to 20 different items.";
      return;
    }
    const n = Math.min(count, remaining(p));
    if (n > 0) cart.set(id, (cart.get(id) || 0) + n);
    updateCart();
    if (n < count) $("#cartError").textContent = "The maximum available quantity is already in your cart.";
  }
  function favourite(id) {
    if (saved.has(id)) saved.delete(id);
    else saved.add(id);
    persistWishlist();
    badges();
  }
  const actions = {
    home: () => home(),
    promotions: () => openOffers(),
    reset() {
      budget = discount = false;
      results();
    },
    categories() {
      openBox(
        "All categories",
        `<button class="primary" data-group="all">Browse all products ${icon("ArrowRight")}</button><div class="directory allcats">${directory()}</div>`,
      );
    },
    account() {
      location.assign("customer/");
    },
    care() {
      const launcher = document.getElementById("kpm-support-launcher");
      if (launcher) launcher.click();
      else location.assign("contact/");
    },
    pin() {
      openBox(
        "Delivery PIN code",
        `<form id="postcode"><label for="pinValue">Enter your six-digit PIN code</label><input id="pinValue" inputmode="numeric" autocomplete="postal-code" pattern="[1-9][0-9]{5}" maxlength="6" required autofocus><small>We’ll check delivery availability at checkout.</small><button class="primary">Save PIN code</button></form>`,
      );
      const input = $("#pinValue");
      if (/^[1-9]\d{5}$/.test($("#pin").textContent)) input.value = $("#pin").textContent;
      const status=$("#postcode small");
      status.setAttribute('role','status');
      const address=KPMAddress.attach(input,status,()=>{});
      input.before(address.tools);
      if(input.value)address.lookup();
      $("#postcode").onsubmit = (e) => {
        e.preventDefault();
        try {
          sessionStorage.setItem("kpm-store-pin", input.value);
          $("#pin").textContent = input.value;
          close();
        } catch {
          $("#postcode small").textContent = "Please enable browser storage to save a PIN code.";
        }
      };
    },
    wish() {
      openBox(
        "Wishlist",
        saved.size
          ? [...saved].map((id) => mini(items.get(id), false)).join("")
          : '<p>Tap a heart to save a product here.</p><button class="primary" data-group="all">Explore products</button>',
      );
    },
    add() {
      add(current, qty);
    },
    cart() {
      let was = 0,
        total = 0;
      for (const [id, n] of cart) {
        const p = items.get(id);
        was += p.mrp * n;
        total += p.price * n;
      }
      openBox(
        "Your cart",
        (cart.size
          ? [...cart.keys()].map((id) => mini(items.get(id), true)).join("") +
            (was > total
              ? `<div class="row"><span>Items at MRP</span><b>${money(was)}</b></div><div class="row discount"><span>Discount</span><b>−${money(was - total)}</b></div>`
              : "") +
            `<div class="row total"><b>Subtotal</b><b>${money(total)}</b></div><small>Sign in at checkout to confirm delivery and final prices.</small><div id="cartError" role="alert"></div><button class="primary cart-checkout" data-action="checkout">Checkout ${icon("ArrowRight")}</button>`
          : "<p>Your cart is empty.</p>") +
          '<button class="outline cart-continue" data-action="continue">Continue shopping</button>',
        true,
      );
    },
    continue: close,
    checkout() {
      if (cart.size && persist()) location.assign("customer/checkout/");
      else $("#cartError").textContent = "Please enable browser storage to continue to checkout.";
    },
    retry() {
      load();
    },
  };

  root.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button || button.disabled) return;
    const d = button.dataset;
    if (d.slide !== undefined) return showSlide(+d.slide);
    if (d.jump) return home(d.jump);
    if (d.group && ready()) return browse(d.group);
    if (d.product) return detail(d.product);
    if (d.add) return add(d.add, 1);
    if (d.fav) return favourite(d.fav);
    if (d.photo !== undefined) {
      photo = Number(d.photo);
      const p = items.get(current);
      $(".detailArt").innerHTML = visual(p.photos[photo], p.name) + score(p) + heart(p);
      $$("[data-photo]").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    }
    if (d.step) {
      if (d.ref) {
        const n = cart.get(d.ref) + Number(d.step);
        if (n > 0 && n <= items.get(d.ref).stock) {
          cart.set(d.ref, n);
          updateCart();
        }
      } else {
        qty += Number(d.step);
        $(".lineTotal").textContent = money(qty * items.get(current).price);
        $(".step").outerHTML = step(qty, remaining(items.get(current)));
      }
    }
    if (d.remove) {
      if (d.bag === "true") {
        cart.delete(d.remove);
        updateCart();
      } else {
        favourite(d.remove);
        actions.wish();
      }
    }
    if (d.action && Object.hasOwn(actions, d.action)) {
      if (["categories", "cart", "wish"].includes(d.action) && !ready()) return;
      actions[d.action]();
    }
  });
  function ready() {
    if (loaded) return true;
    if (loading) feedback("Loading the catalogue…");
    else {
      home("products");
      load();
    }
    return false;
  }
  function catalogueMessage() {
    const message=$(".loadMessage");message.hidden=items.size>0;
    if(plannedPending)message.textContent="Loading additional catalogue listings…";
    else if(plannedUnavailable)message.innerHTML='Some additional listings could not be loaded. <button class="outline" data-action="retry">Try again</button>';
    else message.textContent="No products are available yet.";
  }
  function applyPendingPlanned() {
    if(!pendingMerge||dialog.open)return;
    const {generation,result}=pendingMerge;pendingMerge=null;
    if(generation!==catalogueGeneration)return;
    if(result.ok){
      addPlanned(result.rows);
      for(const id of pendingSaved)if(items.has(id))saved.add(id);
      pendingSaved.clear();persistWishlist();
    }
    plannedPending=false;plannedUnavailable=!result.ok;
    // Only update discovery cards/category views. Do not restore cart/qty,
    // change filters, reset hero/offer rotation or rebuild an open dialog.
    paintHome(true);
    if(!$("#listing").hidden)results();
    badges();catalogueMessage();
  }
  async function load() {
    if (loading || dialog.open) return;
    loading = true;
    const generation=++catalogueGeneration;
    pendingMerge=null;plannedPending=true;plannedUnavailable=false;
    if (!loaded) $(".loadMessage").textContent = "Loading the catalogue…";
    // Start each request once. Optional discovery listings never block core catalogue.
    const optional=products("/planned-products",3000).then(rows=>({ok:true,rows}),()=>({ok:false,rows:[]}));
    try {
      const [groups, rows] = await Promise.all([get("/categories?includeEmpty=1"), products()]);
      if (generation!==catalogueGeneration || dialog.open) {plannedPending=false;return;}
      setCatalogue(groups, rows, []);
      restore();
      paintHome();
      if (!$("#listing").hidden) results();
      catalogueMessage();
      if (!loaded && location.hash === "#products") $("#products").scrollIntoView();
      refreshPromotions();
      loaded = true;
      lastSync = Date.now();
      optional.then(result=>{
        if(generation!==catalogueGeneration)return;
        pendingMerge={generation,result};applyPendingPlanned();
      });
    } catch {
      if(generation!==catalogueGeneration)return;
      plannedPending=false;pendingMerge=null;
      if (loaded) {
        feedback("Could not refresh the catalogue. Please reload to retry.");
        return;
      }
      $(".loadMessage").innerHTML =
        'Unable to load the catalogue. <button class="outline" data-action="retry">Try again</button>';
    } finally {
      loading = false;
    }
  }
  function preferredPin() {
    try {
      const pin = sessionStorage.getItem("kpm-store-pin");
      if (/^[1-9]\d{5}$/.test(pin)) $("#pin").textContent = pin;
    } catch {}
  }
  preferredPin();
  load();
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) {
      close();
      preferredPin();
      if (loaded) restore();
      load();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastSync > 30000) load();
  });
})();
