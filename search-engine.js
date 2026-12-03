/**
 * Skylo — Unified Product Catalog & Search Engine
 * Single source of truth used by storefront, header autocomplete, and /search page.
 */
(function (global) {
  'use strict';

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  const CATEGORY_META = {
    all:         { key: 'all',         label: 'All Categories' },
    men:         { key: 'men',         label: "Men's Clothing",    aliases: ['men', 'mens', "men's", 'shirt', 'sweatshirt', 'chinos'] },
    women:       { key: 'women',       label: "Women's Clothing",  aliases: ['women', 'womens', "women's", 'dress', 'cardigan'] },
    footwear:    { key: 'footwear',    label: 'Footwear',          aliases: ['footwear', 'shoes', 'shoe', 'sneakers', 'slides'] },
    accessories: { key: 'accessories', label: 'Accessories',       aliases: ['accessories', 'bag', 'bags', 'backpack', 'tote'] }
  };

  // Real Skylo product catalog (matches index.html)
  const PRODUCTS_DATA = {
    1: {
      id: 1,
      sku: 'SKY-001',
      brand: 'Skylo',
      categoryKey: 'men',
      category: "Men's Clothing",
      title: "Classic Cotton Crewneck Sweatshirt",
      price: 68.00,
      oldPrice: 85.00,
      rating: "★ 4.9 (312 reviews)",
      img: "👕",
      badge: "Bestseller",
      inStock: true,
      active: true,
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
      sku: 'SKY-002',
      brand: 'Skylo',
      categoryKey: 'men',
      category: "Men's Clothing",
      title: "Relaxed Fit Linen Button-Down Shirt",
      price: 58.00,
      oldPrice: 72.00,
      rating: "★ 4.8 (148 reviews)",
      img: "👔",
      badge: "Featured",
      inStock: true,
      active: true,
      desc: "Breathable European flax linen with a modern spread collar and curved hem. Garment-washed for ultra-soft hand feel right out of the package.",
      colors: [
        { name: "Sky Blue", hex: "#e0f2fe" },
        { name: "Pure White", hex: "#ffffff" }
      ],
      sizes: ["S", "M", "L", "XL"]
    },
    3: {
      id: 3,
      sku: 'SKY-003',
      brand: 'Skylo',
      categoryKey: 'men',
      category: "Men's Clothing",
      title: "Tailored Slim-Fit Stretch Chinos",
      price: 64.00,
      oldPrice: null,
      rating: "★ 4.7 (92 reviews)",
      img: "👖",
      badge: "Popular",
      inStock: true,
      active: true,
      desc: "Mid-weight cotton twill infused with 3% elastane for comfortable 4-way stretch. Features angled front pockets and welt back pockets.",
      colors: [
        { name: "Khaki Grey", hex: "#cbd5e1" },
        { name: "Navy", hex: "#1e293b" }
      ],
      sizes: ["30", "32", "34", "36"]
    },
    4: {
      id: 4,
      sku: 'SKY-004',
      brand: 'Skylo',
      categoryKey: 'women',
      category: "Women's Clothing",
      title: "A-Line Tiered Cotton Midi Dress",
      price: 89.00,
      oldPrice: 110.00,
      rating: "★ 4.9 (204 reviews)",
      img: "👗",
      badge: "New",
      inStock: true,
      active: true,
      desc: "Effortless flowing silhouette cut from airy organic cotton poplin. Features tiered ruffle hemline, discreet side pockets, and an adjustable waist sash.",
      colors: [
        { name: "Sky Blue", hex: "#38bdf8" },
        { name: "Pure White", hex: "#ffffff" }
      ],
      sizes: ["XS", "S", "M", "L"]
    },
    5: {
      id: 5,
      sku: 'SKY-005',
      brand: 'Skylo',
      categoryKey: 'women',
      category: "Women's Clothing",
      title: "Ribbed Knit Lightweight Cardigan",
      price: 74.00,
      oldPrice: null,
      rating: "★ 4.8 (165 reviews)",
      img: "🧥",
      badge: "Staff Pick",
      inStock: true,
      active: true,
      desc: "Fine-gauge merino wool blend with tortoiseshell buttons and classic V-neckline. Lightweight enough to pack for cool summer evenings and climate-controlled spaces.",
      colors: [
        { name: "Light Azure", hex: "#bae6fd" },
        { name: "Cream White", hex: "#f1f5f9" }
      ],
      sizes: ["S", "M", "L"]
    },
    6: {
      id: 6,
      sku: 'SKY-006',
      brand: 'Skylo',
      categoryKey: 'footwear',
      category: "Footwear",
      title: "Minimalist Everyday Leather Sneakers",
      price: 110.00,
      oldPrice: 135.00,
      rating: "★ 4.9 (418 reviews)",
      img: "👟",
      badge: "Bestseller",
      inStock: true,
      active: true,
      desc: "Clean low-top profile crafted from butter-soft Italian Nappa leather. Cushioned memory foam footbed and natural vulcanized rubber sole for day-long walking comfort.",
      colors: [
        { name: "White Monochrome", hex: "#ffffff" },
        { name: "White / Sky Accent", hex: "#0284c7" }
      ],
      sizes: ["40", "41", "42", "43", "44"]
    },
    7: {
      id: 7,
      sku: 'SKY-007',
      brand: 'Skylo',
      categoryKey: 'footwear',
      category: "Footwear",
      title: "Cushioned Casual Recovery Slides",
      price: 45.00,
      oldPrice: 55.00,
      rating: "★ 4.8 (176 reviews)",
      img: "🩴",
      badge: "Trending",
      inStock: true,
      active: true,
      desc: "Dual-density molded EVA foam contoured to cradle the arch. Non-slip tread and waterproof design make it the perfect everyday slide.",
      colors: [
        { name: "Sky Blue", hex: "#bae6fd" },
        { name: "Jet Black", hex: "#0f172a" }
      ],
      sizes: ["39", "40", "41", "42", "43"]
    },
    8: {
      id: 8,
      sku: 'SKY-008',
      brand: 'Skylo',
      categoryKey: 'accessories',
      category: "Accessories",
      title: "Water-Resistant Commuter Backpack",
      price: 79.00,
      oldPrice: 95.00,
      rating: "★ 4.9 (294 reviews)",
      img: "🎒",
      badge: "Popular",
      inStock: true,
      active: true,
      desc: "Equipped with a padded 15-inch laptop compartment, weather-sealed YKK zippers, durable waterproof ballistic nylon, and breathable mesh back panel.",
      colors: [
        { name: "Navy Blue", hex: "#0284c7" },
        { name: "Matte Black", hex: "#0f172a" }
      ],
      sizes: ["20L"]
    },
    9: {
      id: 9,
      sku: 'SKY-009',
      brand: 'Skylo',
      categoryKey: 'accessories',
      category: "Accessories",
      title: "Everyday Heavy Canvas Tote Bag",
      price: 38.00,
      oldPrice: null,
      rating: "★ 4.8 (115 reviews)",
      img: "👜",
      badge: "Essential",
      inStock: true,
      active: true,
      desc: "Built from 18oz heavy-duty organic cotton canvas with reinforced dual straps, brass rivets, an interior zipper pocket, and brass key hook.",
      colors: [
        { name: "Sky Blue", hex: "#e0f2fe" },
        { name: "Natural Ecru", hex: "#ffffff" }
      ],
      sizes: ["One Size"]
    }
  };

  Object.values(PRODUCTS_DATA).forEach(p => {
    p.slug = slugify(p.title);
    p.url = `/product/${p.slug}`;
  });

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function scoreProduct(product, queryNorm, tokens) {
    if (!queryNorm) return 1;

    const titleNorm = normalizeText(product.title);
    const brandNorm = normalizeText(product.brand);
    const catNorm   = normalizeText(product.category);
    const catKey    = normalizeText(product.categoryKey);
    const skuNorm   = normalizeText(product.sku);
    const descNorm  = normalizeText(product.desc);
    const badgeNorm = normalizeText(product.badge);

    // Every token must match at least one field
    const titleWords = titleNorm.split(' ');
    let totalScore = 0;

    // Exact full title match
    if (titleNorm === queryNorm) totalScore += 1000;
    else if (titleNorm.startsWith(queryNorm)) totalScore += 500;
    else if (titleNorm.includes(queryNorm)) totalScore += 250;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      let tokScore = 0;

      if (titleWords.includes(tok)) {
        tokScore += 220;
      } else if (titleNorm.includes(tok)) {
        tokScore += 130;
      }

      if (skuNorm && skuNorm === tok) {
        tokScore += 200;
      } else if (skuNorm && skuNorm.includes(tok)) {
        tokScore += 100;
      }

      if (brandNorm && brandNorm.includes(tok)) {
        tokScore += 80;
      }

      if (catNorm.includes(tok) || catKey === tok) {
        tokScore += 70;
      }

      if (badgeNorm && badgeNorm.includes(tok)) {
        tokScore += 30;
      }

      if (descNorm.includes(tok)) {
        tokScore += 25;
      }

      if (tokScore === 0) {
        return 0; // Token did not match anywhere
      }
      totalScore += tokScore;
    }

    return totalScore;
  }

  function searchProducts(query, filters = {}, sort = 'relevance') {
    const queryNorm = normalizeText(query);
    const tokens = queryNorm ? queryNorm.split(' ').filter(Boolean) : [];

    const catFilter   = normalizeText(filters.category || 'all');
    const brandFilter = normalizeText(filters.brand || 'all');
    const minPrice    = filters.minPrice !== undefined && filters.minPrice !== '' ? parseFloat(filters.minPrice) : null;
    const maxPrice    = filters.maxPrice !== undefined && filters.maxPrice !== '' ? parseFloat(filters.maxPrice) : null;
    const inStockOnly = Boolean(filters.inStockOnly);

    const list = Object.values(PRODUCTS_DATA)
      .filter(p => p.active !== false && p.deleted !== true)
      .map(p => ({ product: p, score: scoreProduct(p, queryNorm, tokens) }))
      .filter(entry => {
        if (queryNorm && entry.score <= 0) return false;
        const p = entry.product;
        if (catFilter && catFilter !== 'all' && p.categoryKey !== catFilter) return false;
        if (brandFilter && brandFilter !== 'all' && normalizeText(p.brand) !== brandFilter) return false;
        if (minPrice !== null && !Number.isNaN(minPrice) && p.price < minPrice) return false;
        if (maxPrice !== null && !Number.isNaN(maxPrice) && p.price > maxPrice) return false;
        if (inStockOnly && p.inStock === false) return false;
        return true;
      });

    list.sort((a, b) => {
      if (sort === 'price-asc')  return a.product.price - b.product.price;
      if (sort === 'price-desc') return b.product.price - a.product.price;
      if (sort === 'newest')     return b.product.id - a.product.id;
      // Default: relevance desc, then id asc
      if (b.score !== a.score) return b.score - a.score;
      return a.product.id - b.product.id;
    });

    return list.map(entry => entry.product);
  }

  // ── Search History & Actual Popular Searches (localStorage) ───────────
  const HISTORY_KEY = 'skylo_search_history';
  const COUNTS_KEY  = 'skylo_search_counts';

  function getHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.slice(0, 6) : [];
    } catch (_) {
      return [];
    }
  }

  function addHistory(term) {
    const clean = String(term || '').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    try {
      const existing = getHistory().filter(x => x.toLowerCase() !== clean.toLowerCase());
      existing.unshift(clean);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(existing.slice(0, 6)));

      // Record actual search frequency
      const rawCounts = localStorage.getItem(COUNTS_KEY);
      const counts = rawCounts ? JSON.parse(rawCounts) : {};
      const key = clean.toLowerCase();
      counts[key] = { label: clean, count: (counts[key]?.count || 0) + 1 };
      localStorage.setItem(COUNTS_KEY, JSON.stringify(counts));
    } catch (_) {}
  }

  function clearHistory() {
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch (_) {}
  }

  function getPopularSearches(limit = 4) {
    try {
      const raw = localStorage.getItem(COUNTS_KEY);
      if (!raw) return [];
      const counts = JSON.parse(raw);
      return Object.values(counts)
        .filter(item => item && item.label && item.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, limit)
        .map(item => item.label);
    } catch (_) {
      return [];
    }
  }

  function getRelatedSuggestions(query) {
    const q = normalizeText(query);
    const categories = Object.values(CATEGORY_META)
      .filter(c => c.key !== 'all')
      .map(c => ({ label: c.label, url: `/search?category=${c.key}` }));

    if (!q) return categories;

    // Suggest categories or products sharing at least 3 chars
    const partial = Object.values(PRODUCTS_DATA)
      .filter(p => p.active !== false && p.inStock !== false)
      .filter(p => {
        const t = normalizeText(p.title);
        return q.length >= 2 && (t.includes(q.slice(0, 3)) || normalizeText(p.category).includes(q.slice(0, 3)));
      })
      .slice(0, 3)
      .map(p => ({ label: p.title, url: p.url }));

    return partial.length ? partial : categories;
  }

  function getBrands() {
    const set = new Set();
    Object.values(PRODUCTS_DATA).forEach(p => {
      if (p.brand && p.active !== false) set.add(p.brand);
    });
    return Array.from(set);
  }

  global.SKYLO_PRODUCTS_DATA = PRODUCTS_DATA;
  global.SKYLO_CATEGORY_META = CATEGORY_META;
  global.SKYLO_SLUGIFY = slugify;
  global.SkyloSearch = {
    search: searchProducts,
    getHistory,
    addHistory,
    clearHistory,
    getPopularSearches,
    getRelatedSuggestions,
    getBrands,
    normalizeText
  };
})(window);
