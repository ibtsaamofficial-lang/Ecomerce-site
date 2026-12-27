/**
 * Skylo — Shared Multi-Page Storefront Runtime
 * Handles:
 *  - Consistent Header, Mobile Drawer & Deep Navy Footer rendering
 *  - Cart & Wishlist persistence in localStorage
 *  - Loading published products from Supabase (`public.products`) merged with local catalog
 *  - Shared product card rendering, search navigation, and toast notifications
 *  - Safe checkout submission via existing `public.create_skylo_order` RPC
 */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://hflokdmvuokaghipijcu.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_SA6TvAo1Cktm2mYmpOljag_bTYYTx44';
  const CART_KEY = 'skylo_cart_v1';
  const WISHLIST_KEY = 'skylo_wishlist';

  const CATEGORIES = [
    { key: 'men',         label: "Men's Collection",  short: 'Men',         icon: '👕', desc: 'Sweatshirts, linen shirts & tailored chinos.' },
    { key: 'women',       label: "Women's Collection", short: 'Women',      icon: '👗', desc: 'Cotton dresses, knitwear & everyday staples.' },
    { key: 'footwear',    label: 'Footwear',          short: 'Footwear',    icon: '👟', desc: 'Leather sneakers & cushioned recovery slides.' },
    { key: 'accessories', label: 'Accessories',       short: 'Accessories', icon: '🎒', desc: 'Commuter backpacks & heavy canvas totes.' },
  ];

  // Fallback/core Skylo catalog (matches existing products)
  const STATIC_PRODUCTS = [
    { id: '1', slug: 'classic-cotton-crewneck-sweatshirt', title: 'Classic Cotton Crewneck Sweatshirt', category_key: 'men', category_name: "Men's Collection", brand: 'Skylo', sku: 'SKY-001', selling_price: 68.00, compare_at_price: 85.00, description: 'Heavyweight 100% organic combed cotton with ribbed collar, cuffs, and hem. Pre-shrunk to maintain its shape wash after wash.', images: [], emoji: '👕', sizes: ['S','M','L','XL'], colors: ['Sky Blue','Pure White','Midnight Navy'], in_stock: true, is_featured: true, badge: 'Bestseller', source: 'manual' },
    { id: '2', slug: 'relaxed-fit-linen-button-down-shirt', title: 'Relaxed Fit Linen Button-Down Shirt', category_key: 'men', category_name: "Men's Collection", brand: 'Skylo', sku: 'SKY-002', selling_price: 58.00, compare_at_price: 72.00, description: 'Breathable European flax linen with a modern spread collar and curved hem. Garment-washed for an ultra-soft feel.', images: [], emoji: '👔', sizes: ['S','M','L','XL'], colors: ['Sky Blue','Pure White'], in_stock: true, is_featured: false, badge: 'New Arrival', source: 'manual' },
    { id: '3', slug: 'tailored-slim-fit-stretch-chinos', title: 'Tailored Slim-Fit Stretch Chinos', category_key: 'men', category_name: "Men's Collection", brand: 'Skylo', sku: 'SKY-003', selling_price: 64.00, compare_at_price: null, description: 'Mid-weight cotton twill infused with 3% elastane for comfortable 4-way stretch with angled front pockets.', images: [], emoji: '👖', sizes: ['30','32','34','36'], colors: ['Khaki Grey','Navy'], in_stock: true, is_featured: false, badge: 'Trending', source: 'manual' },
    { id: '4', slug: 'a-line-tiered-cotton-midi-dress', title: 'A-Line Tiered Cotton Midi Dress', category_key: 'women', category_name: "Women's Collection", brand: 'Skylo', sku: 'SKY-004', selling_price: 89.00, compare_at_price: 110.00, description: 'Effortless flowing silhouette cut from airy organic cotton poplin with discreet side pockets and adjustable waist sash.', images: [], emoji: '👗', sizes: ['XS','S','M','L'], colors: ['Sky Blue','Pure White'], in_stock: true, is_featured: true, badge: 'New Arrival', source: 'manual' },
    { id: '5', slug: 'ribbed-knit-lightweight-cardigan', title: 'Ribbed Knit Lightweight Cardigan', category_key: 'women', category_name: "Women's Collection", brand: 'Skylo', sku: 'SKY-005', selling_price: 74.00, compare_at_price: null, description: 'Fine-gauge merino wool blend with classic V-neckline. Lightweight enough for layering year-round.', images: [], emoji: '🧥', sizes: ['S','M','L'], colors: ['Light Azure','Cream White'], in_stock: true, is_featured: true, badge: 'Trending', source: 'manual' },
    { id: '6', slug: 'minimalist-everyday-leather-sneakers', title: 'Minimalist Everyday Leather Sneakers', category_key: 'footwear', category_name: 'Footwear', brand: 'Skylo', sku: 'SKY-006', selling_price: 110.00, compare_at_price: 135.00, description: 'Clean low-top profile crafted from soft Nappa leather with cushioned memory foam footbed and vulcanized rubber sole.', images: [], emoji: '👟', sizes: ['40','41','42','43','44'], colors: ['White','White / Navy'], in_stock: true, is_featured: true, badge: 'Bestseller', source: 'manual' },
    { id: '7', slug: 'cushioned-casual-recovery-slides', title: 'Cushioned Casual Recovery Slides', category_key: 'footwear', category_name: 'Footwear', brand: 'Skylo', sku: 'SKY-007', selling_price: 45.00, compare_at_price: 55.00, description: 'Dual-density molded EVA foam contoured to support the arch with a waterproof non-slip tread.', images: [], emoji: '🩴', sizes: ['39','40','41','42','43'], colors: ['Sky Blue','Jet Black'], in_stock: true, is_featured: false, badge: 'Trending', source: 'manual' },
    { id: '8', slug: 'water-resistant-commuter-backpack', title: 'Water-Resistant Commuter Backpack', category_key: 'accessories', category_name: 'Accessories', brand: 'Skylo', sku: 'SKY-008', selling_price: 79.00, compare_at_price: 95.00, description: 'Equipped with a padded 15-inch laptop compartment, weather-sealed zippers, ballistic nylon, and breathable mesh back panel.', images: [], emoji: '🎒', sizes: ['20L'], colors: ['Navy Blue','Matte Black'], in_stock: true, is_featured: true, badge: 'Bestseller', source: 'manual' },
    { id: '9', slug: 'everyday-heavy-canvas-tote-bag', title: 'Everyday Heavy Canvas Tote Bag', category_key: 'accessories', category_name: 'Accessories', brand: 'Skylo', sku: 'SKY-009', selling_price: 38.00, compare_at_price: null, description: 'Built from 18oz heavy-duty organic cotton canvas with reinforced dual straps and an interior zip pocket.', images: [], emoji: '👜', sizes: ['One Size'], colors: ['Sky Blue','Natural Ecru'], in_stock: true, is_featured: false, badge: 'New Arrival', source: 'manual' },
  ];

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function money(n) {
    return '$' + parseFloat(n || 0).toFixed(2);
  }

  function slugify(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function categoryLabel(key) {
    const found = CATEGORIES.find(c => c.key === key);
    return found ? found.label : 'Collection';
  }

  // ── Cart & Wishlist ────────────────────────────────────────────────────
  function getCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }

  function saveCart(items) {
    try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch (_) {}
    updateBadges();
  }

  function addToCart(item) {
    const cart = getCart();
    const key = String(item.id) + '|' + String(item.variant_name || '') + '|' + String(item.size || '');
    const existing = cart.find(i => i._key === key);
    const qty = Math.max(1, parseInt(item.qty || 1, 10));
    if (existing) {
      existing.qty += qty;
    } else {
      cart.push({
        _key: key,
        id: item.id,
        product_db_id: item.product_db_id || null,
        cj_pid: item.cj_pid || null,
        cj_vid: item.cj_vid || null,
        title: item.title,
        price: parseFloat(item.price || 0),
        qty,
        img: item.img || '🛍️',
        slug: item.slug || '',
        variant_name: item.variant_name || null,
        size: item.size || null,
      });
    }
    saveCart(cart);
    toast(`Added "${item.title}" to your cart`, 'success');
  }

  function getWishlist() {
    try {
      const raw = localStorage.getItem(WISHLIST_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch (_) { return []; }
  }

  function toggleWishlist(id) {
    const sid = String(id);
    let list = getWishlist();
    const added = !list.includes(sid);
    list = added ? [...list, sid] : list.filter(x => x !== sid);
    try { localStorage.setItem(WISHLIST_KEY, JSON.stringify(list)); } catch (_) {}
    updateBadges();
    toast(added ? 'Saved to favourites' : 'Removed from favourites');
    return added;
  }

  function updateBadges() {
    const cartCount = getCart().reduce((s, i) => s + (i.qty || 1), 0);
    document.querySelectorAll('[data-cart-badge]').forEach(el => {
      el.textContent = cartCount;
      el.style.display = cartCount > 0 ? 'inline-flex' : 'none';
    });
  }

  // ── Toast ──────────────────────────────────────────────────────────────
  let toastTimer = null;
  function toast(msg, type = 'info') {
    let el = document.getElementById('skyloToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'skyloToast';
      el.className = 'skylo-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.className = `skylo-toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  // ── Load Real Published Products from Supabase + Merge ─────────────────
  let cachedCatalog = null;
  async function loadCatalog() {
    if (cachedCatalog) return cachedCatalog;
    let dbProducts = [];
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/products?status=eq.published&select=id,source,cj_pid,sku,slug,title,description,category_key,category_name,brand,images,thumbnail_url,selling_price,in_stock,created_at,product_variants(id,cj_vid,cj_sku,name,image_url,selling_price,in_stock)&order=created_at.desc`,
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          dbProducts = rows.map(r => {
            const imgs = Array.isArray(r.images) ? r.images.filter(Boolean) : [];
            if (r.thumbnail_url && !imgs.includes(r.thumbnail_url)) imgs.unshift(r.thumbnail_url);
            return {
              id: r.id,
              product_db_id: r.id,
              source: r.source || 'cjdropshipping',
              cj_pid: r.cj_pid || null,
              sku: r.sku || '',
              slug: r.slug || slugify(r.title),
              title: r.title,
              description: r.description || '',
              category_key: r.category_key || 'accessories',
              category_name: categoryLabel(r.category_key),
              brand: r.brand || 'Skylo',
              images: imgs,
              thumbnail_url: imgs[0] || '',
              selling_price: parseFloat(r.selling_price || 0),
              compare_at_price: null,
              in_stock: r.in_stock !== false,
              is_featured: true,
              badge: r.source === 'manual' ? 'Featured' : 'New Arrival',
              variants: Array.isArray(r.product_variants) ? r.product_variants : [],
              created_at: r.created_at,
            };
          });
        }
      }
    } catch (_) {}

    // Put real Supabase products first, followed by built-in Skylo collection
    const dbSlugs = new Set(dbProducts.map(p => p.slug));
    cachedCatalog = [
      ...dbProducts,
      ...STATIC_PRODUCTS.filter(p => !dbSlugs.has(p.slug)),
    ];
    return cachedCatalog;
  }

  // ── Shared Product Card HTML ───────────────────────────────────────────
  function renderProductCard(p) {
    const imgUrl = (Array.isArray(p.images) && p.images[0]) || p.thumbnail_url || '';
    const isUrl = /^https?:\/\//i.test(imgUrl);
    const wishActive = getWishlist().includes(String(p.id));
    const hasCompare = p.compare_at_price && parseFloat(p.compare_at_price) > parseFloat(p.selling_price);
    const href = `/product/${encodeURIComponent(p.slug)}`;

    return `
      <article class="skylo-card" data-product-slug="${esc(p.slug)}">
        <a href="${href}" class="skylo-card-media">
          ${isUrl
            ? `<img src="${esc(imgUrl)}" alt="${esc(p.title)}" loading="lazy" decoding="async">`
            : `<span class="skylo-card-emoji" aria-hidden="true">${esc(p.emoji || '🛍️')}</span>`}
          ${p.badge ? `<span class="skylo-card-tag">${esc(p.badge)}</span>` : ''}
          <button type="button" class="skylo-wish-btn ${wishActive ? 'active' : ''}" data-wish-id="${esc(p.id)}" aria-label="Save ${esc(p.title)} to favourites">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="${wishActive ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
          </button>
        </a>
        <div class="skylo-card-body">
          <span class="skylo-card-cat">${esc(categoryLabel(p.category_key))}</span>
          <a href="${href}" class="skylo-card-title">${esc(p.title)}</a>
          <div class="skylo-card-price-row">
            <span class="skylo-price">${money(p.selling_price)}</span>
            ${hasCompare ? `<span class="skylo-compare">${money(p.compare_at_price)}</span>` : ''}
          </div>
          <button type="button" class="skylo-card-btn" data-quick-add="${esc(p.slug)}">Add to Cart</button>
        </div>
      </article>`;
  }

  function bindProductGridEvents(container, catalog) {
    if (!container) return;
    container.querySelectorAll('[data-wish-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const added = toggleWishlist(btn.dataset.wishId);
        btn.classList.toggle('active', added);
        const svg = btn.querySelector('svg');
        if (svg) svg.setAttribute('fill', added ? 'currentColor' : 'none');
      });
    });

    container.querySelectorAll('[data-quick-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = catalog.find(x => x.slug === btn.dataset.quickAdd);
        if (!p) return;
        const firstVar = Array.isArray(p.variants) && p.variants[0] ? p.variants[0] : null;
        addToCart({
          id: p.id,
          product_db_id: p.product_db_id || null,
          cj_pid: p.cj_pid || null,
          cj_vid: firstVar?.cj_vid || null,
          variant_name: firstVar?.name || null,
          title: p.title,
          price: p.selling_price,
          qty: 1,
          img: (Array.isArray(p.images) && p.images[0]) || p.emoji || '🛍️',
          slug: p.slug,
        });
      });
    });
  }

  // ── Shared Shell (Header, Mobile Drawer, Footer) ───────────────────────
  function renderShell(activePath = '/') {
    const headerSlot = document.getElementById('skyloHeader');
    const footerSlot = document.getElementById('skyloFooter');

    const navItems = [
      { href: '/', label: 'Home' },
      { href: '/shop', label: 'Shop All' },
      { href: '/new-arrivals', label: 'New Arrivals' },
      { href: '/category/men', label: 'Men' },
      { href: '/category/women', label: 'Women' },
      { href: '/category/footwear', label: 'Footwear' },
      { href: '/category/accessories', label: 'Accessories' },
      { href: '/track-order', label: 'Track Order' },
    ];

    if (headerSlot) {
      headerSlot.innerHTML = `
        <div class="skylo-topbar">
          <div class="skylo-topbar-inner">
            <span>Free standard shipping on orders over $50</span>
            <span>·</span>
            <a href="tel:+9203367657232">Support: +92 03367657232</a>
          </div>
        </div>
        <header class="skylo-header">
          <div class="skylo-header-inner">
            <a href="/" class="skylo-logo">
              <img src="/logo.png" alt="Skylo">
              <span>Skylo</span>
            </a>
            <nav class="skylo-nav" aria-label="Primary Navigation">
              ${navItems.map(n => `<a href="${n.href}" class="${activePath === n.href ? 'active' : ''}">${n.label}</a>`).join('')}
            </nav>
            <div class="skylo-header-actions">
              <form class="skylo-search-wrap" action="/search" method="GET" role="search">
                <button type="submit" aria-label="Search">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                </button>
                <input type="search" name="q" placeholder="Search products..." aria-label="Search products">
              </form>
              <a href="/search" class="skylo-icon-btn" aria-label="Search products" style="display:inline-flex" id="mobileSearchLink">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              </a>
              <a href="/cart" class="skylo-icon-btn" aria-label="Shopping cart">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
                <span class="skylo-badge" data-cart-badge style="display:none">0</span>
              </a>
              <button type="button" class="skylo-icon-btn skylo-menu-btn" id="skyloMenuBtn" aria-label="Open menu">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
              </button>
            </div>
          </div>
        </header>
        <div class="skylo-drawer-backdrop" id="skyloDrawerBackdrop"></div>
        <aside class="skylo-mobile-drawer" id="skyloMobileDrawer" aria-label="Mobile Navigation">
          <div class="skylo-drawer-head">
            <a href="/" class="skylo-logo"><img src="/logo.png" alt="Skylo"><span>Skylo</span></a>
            <button type="button" class="skylo-icon-btn" id="skyloDrawerClose" aria-label="Close menu">&times;</button>
          </div>
          <div class="skylo-drawer-body">
            <form class="skylo-drawer-search" action="/search" method="GET">
              <input type="search" name="q" placeholder="Search products..." aria-label="Search products">
              <button type="submit" class="btn-skylo btn-skylo-primary">Go</button>
            </form>
            <div class="skylo-drawer-label">Shop</div>
            ${navItems.map(n => `<a href="${n.href}" class="${activePath === n.href ? 'active' : ''}">${n.label}</a>`).join('')}
            <div class="skylo-drawer-label">Support &amp; Info</div>
            <a href="/about">About Us</a>
            <a href="/contact">Contact Us</a>
            <a href="/shipping-policy">Shipping Policy</a>
            <a href="/return-policy">Return Policy</a>
            <a href="/privacy-policy">Privacy Policy</a>
            <a href="/terms">Terms &amp; Conditions</a>
          </div>
        </aside>
      `;

      // Only show mobile search icon on small screens
      const mobileSearchLink = document.getElementById('mobileSearchLink');
      const syncSearchVis = () => {
        if (mobileSearchLink) mobileSearchLink.style.display = window.innerWidth <= 768 ? 'inline-flex' : 'none';
      };
      syncSearchVis();
      window.addEventListener('resize', syncSearchVis);

      const menuBtn = document.getElementById('skyloMenuBtn');
      const drawer = document.getElementById('skyloMobileDrawer');
      const backdrop = document.getElementById('skyloDrawerBackdrop');
      const closeBtn = document.getElementById('skyloDrawerClose');

      function setDrawer(open) {
        drawer?.classList.toggle('open', open);
        backdrop?.classList.toggle('open', open);
        document.body.style.overflow = open ? 'hidden' : '';
      }
      menuBtn?.addEventListener('click', () => setDrawer(true));
      closeBtn?.addEventListener('click', () => setDrawer(false));
      backdrop?.addEventListener('click', () => setDrawer(false));
      drawer?.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setDrawer(false)));
    }

    if (footerSlot) {
      footerSlot.innerHTML = `
        <footer class="skylo-footer">
          <div class="skylo-footer-grid">
            <div class="skylo-footer-brand">
              <a href="/" class="skylo-logo"><img src="/logo.png" alt="Skylo"><span>Skylo</span></a>
              <p>Thoughtfully curated everyday apparel, footwear, and accessories designed for modern living and effortless comfort.</p>
              <a href="mailto:skylosupport@gmail.com" style="color:#fff;font-size:14px;font-weight:600;text-decoration:none">skylosupport@gmail.com</a>
            </div>
            <div class="skylo-footer-col">
              <h4>Shop</h4>
              <a href="/shop">Shop All</a>
              <a href="/new-arrivals">New Arrivals</a>
              <a href="/category/men">Men's Collection</a>
              <a href="/category/women">Women's Collection</a>
              <a href="/category/footwear">Footwear</a>
              <a href="/category/accessories">Accessories</a>
            </div>
            <div class="skylo-footer-col">
              <h4>Customer Care</h4>
              <a href="/track-order">Track Order</a>
              <a href="/contact">Contact Us</a>
              <a href="/shipping-policy">Shipping Policy</a>
              <a href="/return-policy">Return Policy</a>
              <a href="/about">About Us</a>
            </div>
            <div class="skylo-footer-col">
              <h4>Legal &amp; Support</h4>
              <a href="/privacy-policy">Privacy Policy</a>
              <a href="/terms">Terms &amp; Conditions</a>
              <a href="tel:+9203367657232">+92 03367657232</a>
              <a href="/cart">Shopping Cart</a>
            </div>
          </div>
          <div class="skylo-footer-bottom">
            <span>&copy; 2026 Skylo. All rights reserved.</span>
            <div class="skylo-footer-pills">
              <span class="skylo-pay-tag">Cash on Delivery</span>
              <a href="/admin/index.html" class="skylo-admin-link">🔒 Admin Panel</a>
            </div>
          </div>
        </footer>
      `;
    }

    updateBadges();
  }

  // ── Submit Order via Verified `create_skylo_order` RPC ─────────────────
  async function submitOrder(payload) {
    const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/create_skylo_order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY },
      body: JSON.stringify({
        p_customer_name:    payload.customer_name,
        p_customer_email:   payload.customer_email,
        p_customer_phone:   payload.customer_phone,
        p_shipping_address: payload.shipping_address,
        p_notes:            payload.notes,
        p_items:            payload.items,
        p_subtotal:         payload.subtotal,
      }),
    });
    if (!rpcRes.ok) {
      const errBody = await rpcRes.json().catch(() => ({ message: rpcRes.statusText }));
      throw new Error(errBody.message || errBody.hint || 'Order submission failed.');
    }
    const id = await rpcRes.json();
    return typeof id === 'string' ? id : (id?.id || null);
  }

  // ── CMS: Load Dynamic Categories, Featured Products & Page Sections ───
  let cachedCategories = null;
  async function loadCategories() {
    if (cachedCategories) return cachedCategories;
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/categories?is_active=eq.true&select=*&order=sort_order.asc,created_at.asc`,
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          cachedCategories = rows.map(c => ({
            id: c.id,
            key: c.slug,
            slug: c.slug,
            label: c.name,
            short: c.name.replace(/'s Collection$/i, ''),
            icon: c.icon || '🛍️',
            desc: c.description || '',
            image_url: c.image_url || '',
            show_on_home: c.show_on_home !== false,
            sort_order: c.sort_order ?? 0,
          }));
          return cachedCategories;
        }
      }
    } catch (_) {}
    cachedCategories = CATEGORIES.map((c, i) => ({ ...c, id: null, slug: c.key, image_url: '', show_on_home: true, sort_order: i }));
    return cachedCategories;
  }

  let cachedProductCats = null;
  async function loadProductCategoriesMap() {
    if (cachedProductCats) return cachedProductCats;
    const map = {};
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/product_categories?select=product_id,categories(slug)`,
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          rows.forEach(r => {
            const slug = r.categories?.slug;
            if (!slug || !r.product_id) return;
            if (!map[r.product_id]) map[r.product_id] = [];
            map[r.product_id].push(slug);
          });
        }
      }
    } catch (_) {}
    cachedProductCats = map;
    return map;
  }

  async function loadFeaturedProducts(collectionKey, catalog) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/featured_products?collection_key=eq.${encodeURIComponent(collectionKey)}&select=product_id,sort_order&order=sort_order.asc`,
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0) {
          const byId = new Map(catalog.map(p => [String(p.product_db_id || p.id), p]));
          const picked = rows.map(r => byId.get(String(r.product_id))).filter(Boolean);
          if (picked.length > 0) return picked;
        }
      }
    } catch (_) {}
    return [];
  }

  async function loadPageSections(pageKey) {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/page_sections?page_key=eq.${encodeURIComponent(pageKey)}&status=eq.published&is_visible=eq.true&select=*&order=sort_order.asc,created_at.asc`,
        { headers: { apikey: SUPABASE_KEY } }
      );
      if (res.ok) {
        const rows = await res.json();
        return Array.isArray(rows) ? rows : [];
      }
    } catch (_) {}
    return [];
  }

  async function renderPageSections(mountEl, pageKey, catalog) {
    if (!mountEl) return;
    const sections = await loadPageSections(pageKey);
    if (!sections.length) { mountEl.innerHTML = ''; return; }
    const isMobile = window.innerWidth <= 768;
    const cats = await loadCategories();
    const listCatalog = catalog || await loadCatalog();

    const htmlParts = [];
    for (const s of sections) {
      const img = (isMobile && s.mobile_image_url) ? s.mobile_image_url : (s.image_url || '');
      const bg = s.bg_color || '#FFFFFF';
      const align = s.text_align || 'left';
      const pos = s.image_position || 'right';
      const btn = (s.button_text && s.button_url)
        ? `<a href="${esc(s.button_url)}" class="btn-skylo btn-skylo-primary" style="margin-top:12px">${esc(s.button_text)}</a>`
        : '';

      if (s.section_type === 'full_width_image' || s.section_type === 'promotional_image') {
        if (!img) continue;
        const inner = `<img src="${esc(img)}" alt="${esc(s.title || 'Skylo banner')}" loading="lazy" style="width:100%;max-height:520px;object-fit:contain;background:${esc(bg)};border-radius:14px;display:block">`;
        htmlParts.push(`<section class="skylo-section" style="background:${esc(bg)};padding:28px 0"><div class="container">${s.button_url ? `<a href="${esc(s.button_url)}" style="display:block">${inner}</a>` : inner}</div></section>`);
      } else if (s.section_type === 'custom_heading') {
        htmlParts.push(`
          <section class="skylo-section" style="background:${esc(bg)};padding:36px 0">
            <div class="container" style="text-align:${esc(align)};max-width:780px">
              ${s.subtitle ? `<span class="skylo-eyebrow">${esc(s.subtitle)}</span>` : ''}
              ${s.title ? `<h2 style="font-size:clamp(22px,3vw,32px);font-weight:800;color:var(--skylo-navy);margin-bottom:8px">${esc(s.title)}</h2>` : ''}
              ${s.description ? `<p style="font-size:15px;color:var(--skylo-muted);line-height:1.65">${esc(s.description)}</p>` : ''}
              ${btn}
            </div>
          </section>`);
      } else if (s.section_type === 'featured_collections' || s.section_type === 'category_grid') {
        const homeCats = cats.filter(c => c.is_active !== false);
        htmlParts.push(`
          <section class="skylo-section" style="background:${esc(bg)}">
            <div class="container">
              <div class="skylo-section-head">
                <div>
                  ${s.title ? `<h2>${esc(s.title)}</h2>` : '<h2>Collections</h2>'}
                  ${s.description ? `<p>${esc(s.description)}</p>` : ''}
                </div>
                ${btn}
              </div>
              <div class="skylo-cat-grid">
                ${homeCats.map(c => renderCategoryCard(c)).join('')}
              </div>
            </div>
          </section>`);
      } else if (s.section_type === 'featured_product_grid' || s.section_type === 'product_carousel') {
        const colKey = s.config?.collection_key || 'featured';
        let prods = await loadFeaturedProducts(colKey, listCatalog);
        if (!prods.length) prods = listCatalog.slice(0, 4);
        htmlParts.push(`
          <section class="skylo-section" style="background:${esc(bg)}">
            <div class="container">
              <div class="skylo-section-head">
                <div>
                  ${s.title ? `<h2>${esc(s.title)}</h2>` : '<h2>Featured Products</h2>'}
                  ${s.description ? `<p>${esc(s.description)}</p>` : ''}
                </div>
                ${btn}
              </div>
              <div class="${s.section_type === 'product_carousel' ? 'skylo-cms-carousel' : 'skylo-grid'}" data-cms-prod-grid>
                ${prods.map(renderProductCard).join('')}
              </div>
            </div>
          </section>`);
      } else {
        // image_banner, image_with_text, two_column_image_text
        const media = img ? `<div><img src="${esc(img)}" alt="${esc(s.title || '')}" loading="lazy" style="width:100%;max-height:420px;object-fit:contain;border-radius:14px;background:#fff"></div>` : '';
        const text = `
          <div style="text-align:${esc(align)}">
            ${s.subtitle ? `<span class="skylo-eyebrow">${esc(s.subtitle)}</span>` : ''}
            ${s.title ? `<h2 style="font-size:clamp(22px,3vw,34px);font-weight:800;color:var(--skylo-navy);line-height:1.2;margin-bottom:10px">${esc(s.title)}</h2>` : ''}
            ${s.description ? `<p style="font-size:15px;color:var(--skylo-muted);line-height:1.65">${esc(s.description)}</p>` : ''}
            ${btn}
          </div>`;
        const gridStyle = (img && pos !== 'top' && pos !== 'background') ? 'grid-template-columns:repeat(auto-fit,minmax(280px,1fr))' : 'grid-template-columns:1fr';
        if (pos === 'background' && img) {
          htmlParts.push(`
            <section class="skylo-section" style="background:linear-gradient(rgba(255,255,255,.86),rgba(255,255,255,.86)),url('${esc(img)}') center/cover no-repeat">
              <div class="container" style="max-width:860px">${text}</div>
            </section>`);
        } else {
          htmlParts.push(`
            <section class="skylo-section" style="background:${esc(bg)}">
              <div class="container">
                <div style="display:grid;${gridStyle};gap:28px;align-items:center">
                  ${pos === 'left' || pos === 'top' ? media + text : text + media}
                </div>
              </div>
            </section>`);
        }
      }
    }

    mountEl.innerHTML = htmlParts.join('');
    mountEl.querySelectorAll('[data-cms-prod-grid]').forEach(g => bindProductGridEvents(g, listCatalog));
  }

  function renderCategoryCard(c) {
    const slug = c.slug || c.key;
    const img = c.image_url || '';
    return `
      <a href="/category/${encodeURIComponent(slug)}" class="skylo-cat-card">
        ${img
          ? `<div class="skylo-cat-photo"><img src="${esc(img)}" alt="${esc(c.label)}" loading="lazy" decoding="async"></div>`
          : `<div class="icon" aria-hidden="true">${esc(c.icon || '🛍️')}</div>`}
        <h3>${esc(c.label)}</h3>
        <span>${esc(c.desc || '')}</span>
      </a>`;
  }

  global.SkyloStore = {
    SUPABASE_URL,
    SUPABASE_KEY,
    CATEGORIES,
    esc,
    money,
    slugify,
    categoryLabel,
    getCart,
    saveCart,
    addToCart,
    getWishlist,
    toggleWishlist,
    updateBadges,
    toast,
    loadCatalog,
    loadCategories,
    loadProductCategoriesMap,
    loadFeaturedProducts,
    loadPageSections,
    renderPageSections,
    renderCategoryCard,
    renderProductCard,
    bindProductGridEvents,
    renderShell,
    submitOrder,
  };
})(window);
