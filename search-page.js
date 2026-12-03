/**
 * Skylo — Dedicated /search Results Page Logic
 * Syncs query, filters, sort, and pagination with URL (?q=...&category=...) and History API.
 */
(function () {
  'use strict';

  // ── Cloud Parallax & Mobile Nav ────────────────────────────────────────
  const layerBack  = document.getElementById('layerBack');
  const layerMid   = document.getElementById('layerMid');
  const layerFront = document.getElementById('layerFront');
  let targetY = 0, currentY = 0;

  window.addEventListener('scroll', () => {
    targetY = window.pageYOffset || document.documentElement.scrollTop || 0;
  }, { passive: true });

  (function animateClouds() {
    currentY += (targetY - currentY) * 0.08;
    if (layerBack)  layerBack.style.transform  = `translate3d(${(currentY * 0.04).toFixed(2)}px, ${(currentY * -0.12).toFixed(2)}px, 0)`;
    if (layerMid)   layerMid.style.transform   = `translate3d(${(currentY * -0.08).toFixed(2)}px, ${(currentY * -0.26).toFixed(2)}px, 0)`;
    if (layerFront) layerFront.style.transform = `translate3d(${(currentY * 0.12).toFixed(2)}px, ${(currentY * -0.42).toFixed(2)}px, 0)`;
    requestAnimationFrame(animateClouds);
  })();

  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileNavDrawer = document.getElementById('mobileNavDrawer');
  if (mobileMenuBtn && mobileNavDrawer) {
    mobileMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = mobileNavDrawer.classList.toggle('open');
      mobileMenuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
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

  // ── Elements ───────────────────────────────────────────────────────────
  const pageForm      = document.getElementById('searchPageForm');
  const pageInput     = document.getElementById('searchPageInput');
  const headerInput   = document.getElementById('searchInput');
  const clearX        = document.getElementById('searchClearX');
  const headingEl     = document.getElementById('searchPageHeading');
  const countPill     = document.getElementById('searchCountPill');
  const catSelect     = document.getElementById('filterCategory');
  const brandSelect   = document.getElementById('filterBrand');
  const minPriceEl    = document.getElementById('filterMinPrice');
  const maxPriceEl    = document.getElementById('filterMaxPrice');
  const inStockEl     = document.getElementById('filterInStock');
  const sortSelect    = document.getElementById('filterSort');
  const resetBtn      = document.getElementById('resetFiltersBtn');
  const resultsGrid   = document.getElementById('searchResultsGrid');
  const loadMoreWrap  = document.getElementById('loadMoreWrap');
  const loadMoreBtn   = document.getElementById('loadMoreBtn');

  const PAGE_SIZE = 6;
  let visibleLimit = PAGE_SIZE;
  let currentResults = [];

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Populate dynamic Brand options from catalog
  if (window.SkyloSearch && brandSelect) {
    window.SkyloSearch.getBrands().forEach(b => {
      const opt = document.createElement('option');
      opt.value = b.toLowerCase();
      opt.textContent = b;
      brandSelect.appendChild(opt);
    });
  }

  function readStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return {
      q:           (params.get('q') || '').trim(),
      category:    params.get('category') || 'all',
      brand:       params.get('brand') || 'all',
      minPrice:    params.get('minPrice') || '',
      maxPrice:    params.get('maxPrice') || '',
      inStockOnly: params.get('inStock') === '1',
      sort:        params.get('sort') || 'relevance'
    };
  }

  function syncInputsFromState(st) {
    if (pageInput)    pageInput.value = st.q;
    if (headerInput)  headerInput.value = st.q;
    if (clearX)       clearX.classList.toggle('visible', Boolean(st.q));
    if (catSelect)    catSelect.value = st.category;
    if (brandSelect)  brandSelect.value = st.brand;
    if (minPriceEl)   minPriceEl.value = st.minPrice;
    if (maxPriceEl)   maxPriceEl.value = st.maxPrice;
    if (inStockEl)    inStockEl.checked = st.inStockOnly;
    if (sortSelect)   sortSelect.value = st.sort;
  }

  function buildUrlFromState(st) {
    const params = new URLSearchParams();
    if (st.q)                        params.set('q', st.q);
    if (st.category !== 'all')       params.set('category', st.category);
    if (st.brand !== 'all')          params.set('brand', st.brand);
    if (st.minPrice !== '')          params.set('minPrice', st.minPrice);
    if (st.maxPrice !== '')          params.set('maxPrice', st.maxPrice);
    if (st.inStockOnly)              params.set('inStock', '1');
    if (st.sort !== 'relevance')     params.set('sort', st.sort);
    const qs = params.toString();
    return qs ? `/search?${qs}` : '/search';
  }

  function getStateFromInputs() {
    return {
      q:           (pageInput.value || '').replace(/\s+/g, ' ').trim(),
      category:    catSelect.value,
      brand:       brandSelect.value,
      minPrice:    minPriceEl.value.trim(),
      maxPrice:    maxPriceEl.value.trim(),
      inStockOnly: inStockEl.checked,
      sort:        sortSelect.value
    };
  }

  function renderResults(state) {
    if (!window.SkyloSearch) {
      resultsGrid.innerHTML = `
        <div class="search-state-card" style="grid-column:1/-1;">
          <div class="search-state-icon">⚠️</div>
          <h2>Search Temporarily Unavailable</h2>
          <p>We couldn't load the product catalog. Please refresh the page.</p>
          <button type="button" class="btn btn-primary" onclick="window.location.reload()">Retry</button>
        </div>`;
      return;
    }

    currentResults = window.SkyloSearch.search(state.q, {
      category:    state.category,
      brand:       state.brand,
      minPrice:    state.minPrice,
      maxPrice:    state.maxPrice,
      inStockOnly: state.inStockOnly
    }, state.sort);

    // Update page heading, title, and count
    document.title = state.q ? `Search: ${state.q} — Skylo` : 'Search Products — Skylo';
    headingEl.innerHTML = state.q
      ? `Search Results for <span class="gradient-text">"${esc(state.q)}"</span>`
      : 'All Searchable Products';
    countPill.textContent = `${currentResults.length} product${currentResults.length !== 1 ? 's' : ''}`;

    if (currentResults.length === 0) {
      loadMoreWrap.style.display = 'none';
      const related = window.SkyloSearch.getRelatedSuggestions(state.q);
      resultsGrid.innerHTML = `
        <div class="search-state-card" style="grid-column:1/-1;">
          <div class="search-state-icon">🔍</div>
          <h2>No matching products found</h2>
          <p>
            ${state.q
              ? `We couldn't find any products matching "<strong>${esc(state.q)}</strong>" with the selected filters.`
              : 'No products match the selected filters.'}
          </p>
          <button type="button" class="btn btn-primary" id="emptyClearBtn">Clear Search &amp; Filters</button>
          <div class="search-suggestions-row">
            ${related.map(r => `<a href="${esc(r.url)}" class="search-sug-pill">${esc(r.label)}</a>`).join('')}
          </div>
        </div>`;

      const emptyClearBtn = document.getElementById('emptyClearBtn');
      if (emptyClearBtn) {
        emptyClearBtn.addEventListener('click', resetAll);
      }
      return;
    }

    const slice = currentResults.slice(0, visibleLimit);
    resultsGrid.innerHTML = slice.map(p => `
      <article class="product-card" data-id="${p.id}">
        <div class="prod-badge">${esc(p.badge || p.brand)}</div>
        <a href="${esc(p.url)}" class="prod-thumb prod-bg-blue" style="text-decoration:none;">
          <div class="product-icon-display">${esc(p.img)}</div>
          <span class="quick-view-tag">View Product</span>
        </a>
        <div class="prod-details">
          <div class="prod-meta">
            <span class="prod-cat">${esc(p.category)}</span>
            <span class="stock-badge ${p.inStock === false ? 'out' : ''}">
              ${p.inStock === false ? 'Out of Stock' : 'In Stock'}
            </span>
          </div>
          <h3 class="prod-title">
            <a href="${esc(p.url)}" style="color:inherit;text-decoration:none;">${esc(p.title)}</a>
          </h3>
          <p class="prod-desc">${esc(p.desc)}</p>
          <div class="prod-footer">
            <div class="prod-pricing">
              <span class="prod-price">$${p.price.toFixed(2)}</span>
              ${p.oldPrice ? `<span class="prod-old-price">$${p.oldPrice.toFixed(2)}</span>` : ''}
            </div>
            <a href="${esc(p.url)}" class="add-to-cart-btn" style="text-decoration:none;">
              <span>View Details</span>
            </a>
          </div>
        </div>
      </article>
    `).join('');

    if (currentResults.length > visibleLimit) {
      loadMoreWrap.style.display = 'flex';
      loadMoreBtn.textContent = `Load More (${currentResults.length - visibleLimit} remaining)`;
    } else {
      loadMoreWrap.style.display = 'none';
    }
  }

  function applyAndPushState(pushHistory = true) {
    visibleLimit = PAGE_SIZE;
    const state = getStateFromInputs();
    if (clearX) clearX.classList.toggle('visible', Boolean(state.q));
    if (state.q) window.SkyloSearch.addHistory(state.q);
    const nextUrl = buildUrlFromState(state);
    if (pushHistory && (window.location.pathname + window.location.search !== nextUrl)) {
      history.pushState(state, '', nextUrl);
    }
    renderResults(state);
  }

  function resetAll() {
    const cleanState = { q: '', category: 'all', brand: 'all', minPrice: '', maxPrice: '', inStockOnly: false, sort: 'relevance' };
    syncInputsFromState(cleanState);
    visibleLimit = PAGE_SIZE;
    history.pushState(cleanState, '', '/search');
    renderResults(cleanState);
  }

  // ── Event Listeners ────────────────────────────────────────────────────
  pageForm.addEventListener('submit', (e) => {
    e.preventDefault();
    applyAndPushState(true);
  });

  if (clearX) {
    clearX.addEventListener('click', () => {
      pageInput.value = '';
      clearX.classList.remove('visible');
      applyAndPushState(true);
      pageInput.focus();
    });
  }

  let inputDebounce = null;
  pageInput.addEventListener('input', () => {
    if (clearX) clearX.classList.toggle('visible', Boolean(pageInput.value.trim()));
    clearTimeout(inputDebounce);
    inputDebounce = setTimeout(() => {
      const state = getStateFromInputs();
      const nextUrl = buildUrlFromState(state);
      history.replaceState(state, '', nextUrl);
      visibleLimit = PAGE_SIZE;
      renderResults(state);
    }, 220);
  });

  [catSelect, brandSelect, inStockEl, sortSelect].forEach(el => {
    if (el) el.addEventListener('change', () => applyAndPushState(true));
  });

  [minPriceEl, maxPriceEl].forEach(el => {
    if (el) {
      el.addEventListener('input', () => {
        clearTimeout(inputDebounce);
        inputDebounce = setTimeout(() => applyAndPushState(true), 260);
      });
    }
  });

  if (resetBtn) resetBtn.addEventListener('click', resetAll);

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', () => {
      visibleLimit += PAGE_SIZE;
      renderResults(readStateFromUrl());
    });
  }

  window.addEventListener('popstate', () => {
    const st = readStateFromUrl();
    syncInputsFromState(st);
    visibleLimit = PAGE_SIZE;
    renderResults(st);
  });

  // ── Init ───────────────────────────────────────────────────────────────
  const initialState = readStateFromUrl();
  syncInputsFromState(initialState);
  if (initialState.q) window.SkyloSearch.addHistory(initialState.q);
  renderResults(initialState);
})();
