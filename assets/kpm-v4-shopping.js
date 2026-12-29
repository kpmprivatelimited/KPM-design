/* Customer shopping layout: presentation only; the existing store and checkout own all state. */
(()=>{
  const root=document.getElementById('storefront');
  const enabled=root && new URLSearchParams(location.search).get('shopping')==='1';
  if(!enabled)return;
  const prefix='';
  const shop=prefix+'?shopping=1';
  const nav=document.createElement('nav');
  nav.className='kv4-shopping-nav';nav.id='kv4-shopping-navigation';
  nav.setAttribute('aria-label','Customer shopping navigation');
  const icon=(key)=>'<svg width="19" height="19" aria-hidden="true"><use href="'+(['Store','LayoutGrid','Heart','ShoppingCart','UserRound'].includes(key)?'#store-'+key:prefix+'assets/admin-icons.svg?v=49#'+key)+'"/></svg>';
  const link=(label,href,key)=>'<a href="'+href+'">'+icon(key)+label+'</a>';
  const button=(label,key,action)=>'<button type="button" data-action="'+action+'">'+icon(key)+label+'</button>';
  const browseLink=(label,key,action)=>root?button(label,key,action):link(label,shop+(action==='home'?'':'&open='+action),key);
  nav.innerHTML='<div class="kv4-shop-identity">'+icon('UserRound')+'<div><b>Customer account</b><small>Shopping and orders</small></div></div>'+
    '<span>MY ACCOUNT</span>'+link('Overview',prefix+'customer/','LayoutDashboard')+link('My orders',prefix+'customer/#orders','ShoppingBag')+
    link('Track order',prefix+'customer/#tracking','Truck')+link('KPM Rewards',prefix+'customer/#rewards','Award')+
    '<span>SHOPPING</span>'+browseLink('Marketplace','Store','home')+browseLink('Categories','LayoutGrid','categories')+'<button type="button" id="kv4-last-product" disabled title="Select a product from the catalogue">'+icon('Package')+'Product details</button>'+
    browseLink('Wishlist','Heart','wish')+browseLink('Cart','ShoppingCart','cart')+
    link('Checkout',prefix+'customer/checkout/','ShoppingBag')+'<button type="button" disabled title="Start an order through Checkout">'+icon('Wallet')+'Payment</button><button type="button" disabled title="Submit checkout to see the result">'+icon('CircleCheck')+'Order result</button>'+link('Invoices & receipts',prefix+'customer/#tab-documents','ReceiptText')+
    '<span>PREFERENCES</span>'+link('Addresses',prefix+'customer/#addresses','Package')+link('My profile',prefix+'customer/#profile','Users')+
    link('Help & support',prefix+'customer/#support','Headset')+button('Delivery PIN','Package','pin')+link('Public storefront',prefix||'./','Store');
  const host=root||document.body;
  host.classList.add('kv4-shopping');
  const header=host.querySelector('header'), main=host.querySelector('main');
  header.after(nav);
  const top=root?header.querySelector('.top'):header;
  const menu=document.createElement('button');
  menu.className='kv4-menu';menu.type='button';menu.innerHTML=icon('Menu');menu.setAttribute('aria-label','Open shopping navigation');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-controls',nav.id);
  top.prepend(menu);
  menu.onclick=()=>{const open=nav.classList.toggle('kv4-menu-open');menu.setAttribute('aria-expanded',String(open));if(open)nav.querySelector('a,button:not(:disabled)')?.focus();};
  nav.addEventListener('click',e=>{if(e.target.closest('button,a')){nav.classList.remove('kv4-menu-open');menu.setAttribute('aria-expanded','false');}});
  document.addEventListener('click',e=>{if(nav.classList.contains('kv4-menu-open')&&!nav.contains(e.target)&&!menu.contains(e.target)){nav.classList.remove('kv4-menu-open');menu.setAttribute('aria-expanded','false');}});
  matchMedia('(min-width:901px)').addEventListener('change',e=>{if(e.matches){nav.classList.remove('kv4-menu-open');menu.setAttribute('aria-expanded','false');}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('kv4-menu-open')){nav.classList.remove('kv4-menu-open');menu.setAttribute('aria-expanded','false');menu.focus();}});
  const role=document.createElement('a');role.className='kv4-role';role.href=prefix+'customer/';role.innerHTML=icon('UserRound')+'Customer';top.append(role);
  const care=document.createElement('a');care.className='kv4-care';care.href=prefix+'customer/#support';care.setAttribute('aria-label','KPM Care');care.innerHTML=icon('MessageCircle');top.append(care);
  const dock=document.createElement('nav');dock.className='kv4-shopping-dock';dock.setAttribute('aria-label','Quick account navigation');
  dock.innerHTML=link('Home',prefix+'customer/','LayoutDashboard')+link('Orders',prefix+'customer/#orders','ShoppingBag')+link('Track',prefix+'customer/#tracking','Truck')+link('Rewards',prefix+'customer/#rewards','Award')+link('KPM Care',prefix+'customer/#support','MessageCircle');
  host.append(dock);
  const title=document.createElement('div');title.className='kv4-page-heading';title.innerHTML='<div><h1>Marketplace</h1><p>Browse the current KPM catalogue.</p></div><div class="kv4-shopping-counts"><button class="kv4-outline" data-action="wish">'+icon('Heart')+'Wishlist <span class="saved">0</span></button><button class="primary" data-action="cart">'+icon('ShoppingCart')+'Cart <span class="count">0</span></button></div>';
  const continueBtn=document.createElement('button');continueBtn.className='kv4-outline kv4-continue-top';continueBtn.dataset.action='home';continueBtn.textContent='Continue shopping';continueBtn.hidden=true;title.append(continueBtn);
  main.prepend(title);
  const filters=document.createElement('section');filters.className='kv4-filter-panel';
  const listing=root.querySelector('#listing'),search=root.querySelector('.search'),sort=root.querySelector('#sort'),budget=root.querySelector('#budget'),half=root.querySelector('#half');
  const sortLabel=document.createElement('label');sortLabel.textContent='Sort by';sortLabel.append(sort);
  search.querySelector('input').placeholder='Search products, brands or SKUs';
  filters.append(search,sortLabel,budget,half);
  root.querySelector('#home').hidden=true;
  const campaigns=document.createElement('section');campaigns.className='kv4-campaigns';campaigns.hidden=true;
  const categories=document.createElement('section');categories.className='kv4-category-panel';categories.innerHTML='<div><h2>Categories</h2><button type="button" data-action="categories">All categories</button></div>';
  categories.append(root.querySelector('.departments'));
  const product=document.createElement('section');product.id='kv4-product-page';product.hidden=true;
  const failure=document.createElement('section');failure.className='kv4-failure';failure.hidden=true;failure.innerHTML='<span aria-hidden="true">!</span><h2>Temporarily unavailable</h2><p>The catalogue could not be loaded. Try again.</p><button class="primary" data-action="retry">Retry</button>';
  const clear=document.createElement('button');clear.type='button';clear.className='kv4-clear';clear.dataset.action='reset';clear.textContent='↻ Clear filters';
  listing.querySelector('.sectionHead').append(root.querySelector('#num'),clear);
  listing.before(filters,categories,campaigns,failure,product);
  const show=(page)=>{
    const inline=['product','categories','wish','cart'].includes(page),isFailure=page==='failure';
    title.querySelector('h1').textContent=({product:'Product details',categories:'Shop by category',wish:'Wishlist',cart:'Shopping cart'})[page]||'Marketplace';
    title.querySelector('p').hidden=(inline&&page!=='categories')||isFailure;
    title.querySelector('.kv4-shopping-counts').hidden=page==='cart'||isFailure;continueBtn.hidden=page!=='cart';
    filters.hidden=categories.hidden=inline||isFailure;
    product.hidden=!inline;failure.hidden=!isFailure;listing.hidden=inline||isFailure;campaigns.hidden=inline||isFailure||!campaigns.children.length;
    nav.querySelectorAll('[data-action]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.action===(page==='marketplace'||isFailure?'home':page))));
    nav.querySelector('#kv4-last-product').setAttribute('aria-current',String(page==='product'));root.dataset.v4Page=page;
  };
  const lastProduct=id=>{const button=nav.querySelector('#kv4-last-product');button.disabled=false;button.dataset.product=id;button.title='Return to selected product';};
  window.KPMV4Shopping={show,product,campaigns,lastProduct};
  show('marketplace');
})();
