/**
 * Skylo — E-Commerce Interactivity, Clickable Categories, Product Modals & Customer Care
 */

(function () {
  'use strict';

  // =========================================================================
  // 1. Natural Parallax Cloud Motion on Scroll (Sky-Blue Theme)
  // =========================================================================
  const layerBack = document.getElementById('layerBack');
  const layerMid = document.getElementById('layerMid');
  const layerFront = document.getElementById('layerFront');
  const skyBg = document.getElementById('skyBg');

  let targetScrollY = 0;
  let currentScrollY = 0;
  const EASE = 0.08;

  const PARALLAX_FACTORS = {
    back: { y: -0.12, x: 0.04 },
    mid: { y: -0.26, x: -0.08 },
    front: { y: -0.42, x: 0.12 }
  };

  function onScroll() {
    targetScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
  }

  function renderParallax() {
    const diff = targetScrollY - currentScrollY;
    currentScrollY += diff * EASE;

    if (layerBack) {
      const by = currentScrollY * PARALLAX_FACTORS.back.y;
      const bx = currentScrollY * PARALLAX_FACTORS.back.x;
      layerBack.style.transform = `translate3d(${bx.toFixed(2)}px, ${by.toFixed(2)}px, 0)`;
    }

    if (layerMid) {
      const my = currentScrollY * PARALLAX_FACTORS.mid.y;
      const mx = currentScrollY * PARALLAX_FACTORS.mid.x;
      layerMid.style.transform = `translate3d(${mx.toFixed(2)}px, ${my.toFixed(2)}px, 0)`;
    }

    if (layerFront) {
      const fy = currentScrollY * PARALLAX_FACTORS.front.y;
      const fx = currentScrollY * PARALLAX_FACTORS.front.x;
      layerFront.style.transform = `translate3d(${fx.toFixed(2)}px, ${fy.toFixed(2)}px, 0)`;
    }

    if (skyBg) {
      skyBg.style.filter = `brightness(${(1 + currentScrollY * 0.00006).toFixed(3)})`;
    }

    requestAnimationFrame(renderParallax);
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  renderParallax();

  // =========================================================================
  // 2. Product Catalog Data for Individual Detail View
  // =========================================================================
  const PRODUCTS_DATA = {
    1: {
      id: 1,
      category: "Men's Clothing",
      title: "Classic Cotton Crewneck Sweatshirt",
      price: 68.00,
      oldPrice: 85.00,
      rating: "★ 4.9 (312 reviews)",
      img: "👕",
      badge: "Bestseller",
      desc: "Heavyweight 100% organic combed cotton with ribbed collar, cuffs, and hem. Pre-shrunk to maintain its shape wash after wash. An essential staple for everyday minimalist layering.",
      colors: [
        { name: "Sky Blue", hex: "#3b82f6" },
        { name: "Pure White", hex: "#ffffff" },
        { name: "Midnight Navy", hex: "#1e293b" }
      ],
      sizes: ["S", "M", "L", "XL"]
    },
    2: {
      id: 2,
      category: "Men's Clothing",
      title: "Relaxed Fit Linen Button-Down Shirt",
      price: 58.00,
      oldPrice: 72.00,
      rating: "★ 4.8 (148 reviews)",
      img: "👔",
      badge: "Featured",
      desc: "Breathable European flax linen with a modern spread collar and curved hem. Garment-washed for ultra-soft hand feel right out of the package.",
      colors: [
        { name: "Sky Blue", hex: "#e0f2fe" },
        { name: "Pure White", hex: "#ffffff" }
      ],
      sizes: ["S", "M", "L", "XL"]
    },
    3: {
      id: 3,
      category: "Men's Clothing",
      title: "Tailored Slim-Fit Stretch Chinos",
      price: 64.00,
      oldPrice: null,
      rating: "★ 4.7 (92 reviews)",
      img: "👖",
      badge: "Popular",
      desc: "Mid-weight cotton twill infused with 3% elastane for comfortable 4-way stretch. Features angled front pockets and welt back pockets.",
      colors: [
        { name: "Khaki Grey", hex: "#cbd5e1" },
        { name: "Navy", hex: "#1e293b" }
      ],
      sizes: ["30", "32", "34", "36"]
    },
    4: {
      id: 4,
      category: "Women's Clothing",
      title: "A-Line Tiered Cotton Midi Dress",
      price: 89.00,
      oldPrice: 110.00,
      rating: "★ 4.9 (204 reviews)",
      img: "👗",
      badge: "New",
      desc: "Effortless flowing silhouette cut from airy organic cotton poplin. Features tiered ruffle hemline, discreet side pockets, and an adjustable waist sash.",
      colors: [
        { name: "Sky Blue", hex: "#38bdf8" },
        { name: "Pure White", hex: "#ffffff" }
      ],
      sizes: ["XS", "S", "M", "L"]
    },
    5: {
      id: 5,
      category: "Women's Clothing",
      title: "Ribbed Knit Lightweight Cardigan",
      price: 74.00,
      oldPrice: null,
      rating: "★ 4.8 (165 reviews)",
      img: "🧥",
      badge: "Staff Pick",
      desc: "Fine-gauge merino wool blend with tortoiseshell buttons and classic V-neckline. Lightweight enough to pack for cool summer evenings and climate-controlled spaces.",
      colors: [
        { name: "Light Azure", hex: "#bae6fd" },
        { name: "Cream White", hex: "#f1f5f9" }
      ],
      sizes: ["S", "M", "L"]
    },
    6: {
      id: 6,
      category: "Footwear",
      title: "Minimalist Everyday Leather Sneakers",
      price: 110.00,
      oldPrice: 135.00,
      rating: "★ 4.9 (418 reviews)",
      img: "👟",
      badge: "Bestseller",
      desc: "Clean low-top profile crafted from butter-soft Italian Nappa leather. Cushioned memory foam footbed and natural vulcanized rubber sole for day-long walking comfort.",
      colors: [
        { name: "White Monochrome", hex: "#ffffff" },
        { name: "White / Sky Accent", hex: "#0284c7" }
      ],
      sizes: ["40", "41", "42", "43", "44"]
    },
    7: {
      id: 7,
      category: "Footwear",
      title: "Cushioned Casual Recovery Slides",
      price: 45.00,
      oldPrice: 55.00,
      rating: "★ 4.8 (176 reviews)",
      img: "🩴",
      badge: "Trending",
      desc: "Dual-density molded EVA foam contoured to cradle the arch. Non-slip tread and waterproof design make it the perfect everyday slide.",
      colors: [
        { name: "Sky Blue", hex: "#bae6fd" },
        { name: "Jet Black", hex: "#0f172a" }
      ],
      sizes: ["39", "40", "41", "42", "43"]
    },
    8: {
      id: 8,
      category: "Accessories",
      title: "Water-Resistant Commuter Backpack",
      price: 79.00,
      oldPrice: 95.00,
      rating: "★ 4.9 (294 reviews)",
      img: "🎒",
      badge: "Popular",
      desc: "Equipped with a padded 15-inch laptop compartment, weather-sealed YKK zippers, durable waterproof ballistic nylon, and breathable mesh back panel.",
      colors: [
        { name: "Navy Blue", hex: "#0284c7" },
        { name: "Matte Black", hex: "#0f172a" }
      ],
      sizes: ["20L"]
    },
    9: {
      id: 9,
      category: "Accessories",
      title: "Everyday Heavy Canvas Tote Bag",
      price: 38.00,
      oldPrice: null,
      rating: "★ 4.8 (115 reviews)",
      img: "👜",
      badge: "Essential",
      desc: "Built from 18oz heavy-duty organic cotton canvas with reinforced dual straps, brass rivets, an interior zipper pocket, and brass key hook.",
      colors: [
        { name: "Sky Blue", hex: "#e0f2fe" },
        { name: "Natural Ecru", hex: "#ffffff" }
      ],
      sizes: ["One Size"]
    }
  };

  // =========================================================================
  // 3. Category Filter & Clickable Featured Categories
  // =========================================================================
  const filterButtons = document.querySelectorAll('.filter-btn');
  const productCards = document.querySelectorAll('.product-card');
  const categoryCards = document.querySelectorAll('.cat-card.clickable-cat');
  const catalogHeading = document.getElementById('catalogHeading');
  const catalogSubtitle = document.getElementById('catalogSubtitle');
  const footerCatLinks = document.querySelectorAll('.footer-cat-link');

  const CATEGORY_NAMES = {
    all: "All Products",
    men: "Men's Clothing",
    women: "Women's Clothing",
    footwear: "Shoes & Footwear",
    accessories: "Bags & Accessories"
  };

  function applyCategoryFilter(catKey, scrollToCatalog = false) {
    // 1. Sync filter buttons in product section
    filterButtons.forEach(btn => {
      if (btn.dataset.category === catKey) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // 2. Sync category cards in featured categories section
    categoryCards.forEach(card => {
      if (card.dataset.filter === catKey) {
        card.classList.add('active-cat');
      } else {
        card.classList.remove('active-cat');
      }
    });

    // 3. Filter product cards with smooth transition
    let visibleCount = 0;
    productCards.forEach(card => {
      const match = (catKey === 'all' || card.dataset.category === catKey);
      if (match) {
        card.style.display = 'flex';
        visibleCount++;
        setTimeout(() => { card.style.opacity = '1'; }, 30);
      } else {
        card.style.display = 'none';
        card.style.opacity = '0';
      }
    });

    // 4. Update catalog heading & subtitle
    if (catalogHeading) {
      catalogHeading.textContent = catKey === 'all'
        ? "All Products"
        : `${CATEGORY_NAMES[catKey]} (${visibleCount} Items)`;
    }
    if (catalogSubtitle) {
      catalogSubtitle.textContent = catKey === 'all'
        ? "Click on any product card to view its full details and individual specifications."
        : `Showing our curated collection for ${CATEGORY_NAMES[catKey]}. Click any piece to view details.`;
    }

    // 5. Smooth scroll to products section if requested
    if (scrollToCatalog) {
      const productsSection = document.getElementById('products');
      if (productsSection) {
        const topOffset = productsSection.getBoundingClientRect().top + window.pageYOffset - 80;
        window.scrollTo({ top: topOffset, behavior: 'smooth' });
      }
    }
  }

  // Click on Featured Category Card
  categoryCards.forEach(card => {
    card.addEventListener('click', () => {
      const cat = card.dataset.filter;
      applyCategoryFilter(cat, true);
      showToast(`Showing ${CATEGORY_NAMES[cat]} collection 🛍️`);
    });
    // Keyboard accessibility
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        card.click();
      }
    });
  });

  // Filter Pills Click
  filterButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const cat = btn.dataset.category;
      applyCategoryFilter(cat, false);
    });
  });

  // Footer Category Links Click
  footerCatLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      const cat = link.dataset.cat;
      if (cat) {
        applyCategoryFilter(cat, true);
      }
    });
  });

  // =========================================================================
  // 4. Individual Product Detail Modal
  // =========================================================================
  const productModal = document.getElementById('productModal');
  const productModalOverlay = document.getElementById('productModalOverlay');
  const modalCloseBtn = document.getElementById('modalCloseBtn');

  // Modal elements
  const modalMainVisual = document.getElementById('modalMainVisual');
  const modalBadge = document.getElementById('modalBadge');
  const modalCategory = document.getElementById('modalCategory');
  const modalTitle = document.getElementById('modalTitle');
  const modalRatingText = document.getElementById('modalRatingText');
  const modalPrice = document.getElementById('modalPrice');
  const modalOldPrice = document.getElementById('modalOldPrice');
  const modalDiscountTag = document.getElementById('modalDiscountTag');
  const modalDesc = document.getElementById('modalDesc');
  const modalSizePills = document.getElementById('modalSizePills');
  const selectedSizeLabel = document.getElementById('selectedSizeLabel');
  const selectedColorLabel = document.getElementById('selectedColorLabel');
  const modalColorRow = document.querySelector('.color-options-row');
  const modalQtyVal = document.getElementById('modalQtyVal');
  const modalQtyMinus = document.getElementById('modalQtyMinus');
  const modalQtyPlus = document.getElementById('modalQtyPlus');
  const modalAddToCartBtn = document.getElementById('modalAddToCartBtn');

  let currentModalProduct = null;
  let modalQty = 1;

  function openProductModal(productId) {
    const product = PRODUCTS_DATA[productId];
    if (!product) return;

    currentModalProduct = product;
    modalQty = 1;
    if (modalQtyVal) modalQtyVal.textContent = "1";

    // Populate data
    if (modalMainVisual) modalMainVisual.textContent = product.img;
    if (modalBadge) modalBadge.textContent = product.badge;
    if (modalCategory) modalCategory.textContent = product.category;
    if (modalTitle) modalTitle.textContent = product.title;
    if (modalRatingText) modalRatingText.textContent = product.rating;
    if (modalPrice) modalPrice.textContent = `$${product.price.toFixed(2)}`;

    if (modalOldPrice) {
      if (product.oldPrice) {
        modalOldPrice.textContent = `$${product.oldPrice.toFixed(2)}`;
        modalOldPrice.style.display = 'inline';
        if (modalDiscountTag) {
          const discountPct = Math.round((1 - product.price / product.oldPrice) * 100);
          modalDiscountTag.textContent = `Save ${discountPct}%`;
          modalDiscountTag.style.display = 'inline-block';
        }
      } else {
        modalOldPrice.style.display = 'none';
        if (modalDiscountTag) modalDiscountTag.style.display = 'none';
      }
    }

    if (modalDesc) modalDesc.textContent = product.desc;

    // Build Sizes
    if (modalSizePills) {
      modalSizePills.innerHTML = product.sizes.map((sz, idx) => `
        <button class="size-pill ${idx === 1 ? 'active' : ''}" data-size="${sz}">${sz}</button>
      `).join('');
      if (selectedSizeLabel) selectedSizeLabel.textContent = product.sizes[1] || product.sizes[0];
    }

    // Build Colors
    if (modalColorRow) {
      modalColorRow.innerHTML = product.colors.map((c, idx) => `
        <button class="modal-color-pill ${idx === 0 ? 'active' : ''}" style="background: ${c.hex};" data-color="${c.name}" title="${c.name}"></button>
      `).join('');
      if (selectedColorLabel) selectedColorLabel.textContent = product.colors[0].name;
    }

    productModal.classList.add('open');
    productModalOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeProductModal() {
    productModal.classList.remove('open');
    productModalOverlay.classList.remove('open');
    document.body.style.overflow = '';
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeProductModal);
  if (productModalOverlay) productModalOverlay.addEventListener('click', closeProductModal);

  // Close modal with Escape key
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && productModal.classList.contains('open')) {
      closeProductModal();
    }
  });

  // Modal Size Click
  if (modalSizePills) {
    modalSizePills.addEventListener('click', (e) => {
      const btn = e.target.closest('.size-pill');
      if (!btn) return;
      modalSizePills.querySelectorAll('.size-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (selectedSizeLabel) selectedSizeLabel.textContent = btn.dataset.size;
    });
  }

  // Modal Color Click
  if (modalColorRow) {
    modalColorRow.addEventListener('click', (e) => {
      const pill = e.target.closest('.modal-color-pill');
      if (!pill) return;
      modalColorRow.querySelectorAll('.modal-color-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      if (selectedColorLabel) selectedColorLabel.textContent = pill.dataset.color;
    });
  }

  // Modal Quantity
  if (modalQtyMinus) {
    modalQtyMinus.addEventListener('click', () => {
      if (modalQty > 1) {
        modalQty--;
        modalQtyVal.textContent = modalQty;
      }
    });
  }
  if (modalQtyPlus) {
    modalQtyPlus.addEventListener('click', () => {
      modalQty++;
      modalQtyVal.textContent = modalQty;
    });
  }

  // Add to cart from modal
  if (modalAddToCartBtn) {
    modalAddToCartBtn.addEventListener('click', () => {
      if (!currentModalProduct) return;
      addToCart(currentModalProduct.id, currentModalProduct.title, currentModalProduct.price, currentModalProduct.img, modalQty);
      closeProductModal();
      openCart();
    });
  }

  // Open modal when clicking anywhere on product card thumb or title
  productCards.forEach(card => {
    const id = parseInt(card.dataset.id, 10);
    const triggers = card.querySelectorAll('.open-modal-trigger');
    triggers.forEach(trigger => {
      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        openProductModal(id);
      });
    });
  });

  // =========================================================================
  // 5. Shopping Cart System
  // =========================================================================
  let cartItems = [
    {
      id: 1,
      title: 'Classic Cotton Crewneck Sweatshirt',
      price: 68.00,
      qty: 1,
      img: '👕'
    }
  ];

  const cartDrawer = document.getElementById('cartDrawer');
  const cartOverlay = document.getElementById('cartOverlay');
  const cartToggleBtn = document.getElementById('cartToggleBtn');
  const cartCloseBtn = document.getElementById('cartCloseBtn');
  const cartCountBadge = document.getElementById('cartCount');
  const drawerCartCount = document.getElementById('drawerCartCount');
  const cartItemsList = document.getElementById('cartItemsList');
  const cartSubtotal = document.getElementById('cartSubtotal');
  const shippingStatus = document.getElementById('shippingStatus');
  const checkoutBtn = document.getElementById('checkoutBtn');

  function openCart() {
    cartDrawer.classList.add('open');
    cartOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeCart() {
    cartDrawer.classList.remove('open');
    cartOverlay.classList.remove('open');
    document.body.style.overflow = '';
  }

  if (cartToggleBtn) cartToggleBtn.addEventListener('click', openCart);
  if (cartCloseBtn) cartCloseBtn.addEventListener('click', closeCart);
  if (cartOverlay) cartOverlay.addEventListener('click', closeCart);

  function updateCartUI() {
    const totalCount = cartItems.reduce((acc, item) => acc + item.qty, 0);
    const subtotal = cartItems.reduce((acc, item) => acc + (item.price * item.qty), 0);

    if (cartCountBadge) cartCountBadge.textContent = totalCount;
    if (drawerCartCount) drawerCartCount.textContent = `(${totalCount})`;
    if (cartSubtotal) cartSubtotal.textContent = `$${subtotal.toFixed(2)}`;

    // Free shipping threshold ($50.00)
    if (shippingStatus) {
      if (subtotal >= 50) {
        shippingStatus.innerHTML = "You've unlocked <strong>FREE Shipping! 🎉</strong>";
      } else {
        const remaining = (50 - subtotal).toFixed(2);
        shippingStatus.innerHTML = `Add <strong>$${remaining}</strong> more for FREE Shipping!`;
      }
    }

    // Render items list
    if (cartItemsList) {
      if (cartItems.length === 0) {
        cartItemsList.innerHTML = `
          <div style="text-align: center; padding: 48px 16px; color: #64748b;">
            <div style="font-size: 40px; margin-bottom: 12px;">🛍️</div>
            <p style="font-weight: 700; color: #0f172a; margin-bottom: 4px;">Your shopping cart is empty</p>
            <p style="font-size: 13px;">Browse our categories above to find your favorite items.</p>
          </div>
        `;
        return;
      }

      cartItemsList.innerHTML = cartItems.map(item => `
        <div class="cart-item" data-id="${item.id}">
          <div class="cart-item-img">${item.img}</div>
          <div class="cart-item-info">
            <h4>${item.title}</h4>
            <div class="cart-item-price">$${item.price.toFixed(2)}</div>
          </div>
          <div class="cart-qty-ctrl">
            <button class="qty-btn" data-action="decrease" data-id="${item.id}" title="Decrease quantity">-</button>
            <span class="qty-val">${item.qty}</span>
            <button class="qty-btn" data-action="increase" data-id="${item.id}" title="Increase quantity">+</button>
          </div>
          <button class="cart-remove-btn" data-action="remove" data-id="${item.id}" title="Remove item">&times;</button>
        </div>
      `).join('');
    }
  }

  function addToCart(id, title, price, img = '🛍️', qty = 1) {
    const existing = cartItems.find(i => i.id === id);
    if (existing) {
      existing.qty += qty;
    } else {
      cartItems.push({ id, title, price, qty, img });
    }
    updateCartUI();
    showToast(`Added ${qty > 1 ? qty + 'x ' : ''}"${title}" to your cart!`);
  }

  // Cart item events
  if (cartItemsList) {
    cartItemsList.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;

      const action = target.dataset.action;
      const id = parseInt(target.dataset.id, 10);
      const item = cartItems.find(i => i.id === id);

      if (!item) return;

      if (action === 'increase') {
        item.qty += 1;
      } else if (action === 'decrease') {
        item.qty -= 1;
        if (item.qty <= 0) {
          cartItems = cartItems.filter(i => i.id !== id);
        }
      } else if (action === 'remove') {
        cartItems = cartItems.filter(i => i.id !== id);
      }

      updateCartUI();
    });
  }

  // Direct "Add to Cart" button on cards
  const addToCartButtons = document.querySelectorAll('.add-to-cart-btn');
  addToCartButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = parseInt(btn.dataset.id, 10);
      const title = btn.dataset.title;
      const price = parseFloat(btn.dataset.price);
      const img = btn.dataset.img || '🛍️';

      addToCart(id, title, price, img, 1);
      openCart();
    });
  });

  // Expose cart data to Supabase integration (supabase-init.js uses this bridge)
  window._skyloCart = function () { return cartItems.slice(); };
  window._skyloCartClear = function () {
    cartItems = [];
    updateCartUI();
    closeCart();
  };

  // checkoutBtn is now handled by supabase-init.js (opens checkout modal)
  // The old inline handler is intentionally removed so supabase-init takes over.

  // =========================================================================
  // 6. Wishlist System
  // =========================================================================
  let wishlistCount = 2;
  const wishlistCountBadge = document.getElementById('wishlistCount');
  const wishlistButtons = document.querySelectorAll('.wishlist-btn');

  wishlistButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isActive = btn.classList.toggle('active');
      wishlistCount = isActive ? wishlistCount + 1 : Math.max(0, wishlistCount - 1);
      if (wishlistCountBadge) wishlistCountBadge.textContent = wishlistCount;

      const card = btn.closest('.product-card');
      const title = card ? card.querySelector('.prod-title').textContent : 'Item';
      showToast(isActive ? `Added "${title}" to wishlist ❤️` : `Removed "${title}" from wishlist`);
    });
  });

  // =========================================================================
  // 7. Customer Care Message Form
  // =========================================================================
  const supportForm = document.getElementById('supportForm');
  if (supportForm) {
    supportForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('contactName').value;
      const email = document.getElementById('contactEmail').value;
      const phone = document.getElementById('contactPhone').value;

      showToast(`Thank you, ${name}! Your inquiry has been dispatched to Skylo Customer Care (+92 03367657232).`);
      supportForm.reset();
    });
  }

  // =========================================================================
  // 8. Newsletter Subscription
  // =========================================================================
  const newsletterForm = document.getElementById('newsletterForm');
  if (newsletterForm) {
    newsletterForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('newsletterEmail');
      if (input && input.value) {
        showToast('Welcome to Skylo! Your 15% discount code has been sent to your email.');
        input.value = '';
      }
    });
  }

  // =========================================================================
  // 9. Toast Notification Helper
  // =========================================================================
  const toastNotification = document.getElementById('toastNotification');
  const toastMessage = document.getElementById('toastMessage');
  let toastTimer = null;

  function showToast(msg, icon = '✓') {
    if (!toastNotification || !toastMessage) return;
    toastMessage.textContent = msg;
    const toastIcon = document.getElementById('toastIcon');
    if (toastIcon) toastIcon.textContent = icon;

    toastNotification.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastNotification.classList.remove('show');
    }, 3500);
  }

  // =========================================================================
  // 10. Mobile Navigation Drawer Toggle
  // =========================================================================
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileNavDrawer = document.getElementById('mobileNavDrawer');

  if (mobileMenuBtn && mobileNavDrawer) {
    mobileMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = mobileNavDrawer.classList.toggle('open');
      mobileMenuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    mobileNavDrawer.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        mobileNavDrawer.classList.remove('open');
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
      });
    });

    document.addEventListener('click', (e) => {
      if (mobileNavDrawer.classList.contains('open') &&
          !mobileNavDrawer.contains(e.target) &&
          !mobileMenuBtn.contains(e.target)) {
        mobileNavDrawer.classList.remove('open');
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // =========================================================================
  // 11. Deep-Link Routing for Sitemap URLs (?category=..., ?product=..., ?section=...)
  // =========================================================================
  function handleUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const cat = params.get('category');
    const prod = params.get('product');
    const section = params.get('section');

    if (cat && CATEGORY_NAMES[cat]) {
      applyCategoryFilter(cat, true);
    }

    if (prod) {
      const prodId = parseInt(prod, 10);
      if (PRODUCTS_DATA[prodId]) {
        openProductModal(prodId);
      }
    }

    if (section === 'about' || section === 'contact') {
      const target = document.getElementById(section);
      if (target) {
        setTimeout(() => {
          const topOffset = target.getBoundingClientRect().top + window.pageYOffset - 80;
          window.scrollTo({ top: topOffset, behavior: 'smooth' });
        }, 100);
      }
    }
  }

  // Initialize
  updateCartUI();
  handleUrlParams();
})();
