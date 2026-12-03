/**
 * Skylo — Global Header Search & Autocomplete UI
 * Works across all public pages (index.html, search.html, track-order.html, customer-care.html)
 */
(function () {
  'use strict';

  if (!window.SkyloSearch) return;

  const searchBox   = document.querySelector('.search-box');
  const searchInput = document.getElementById('searchInput');
  const mobileDrawer = document.getElementById('mobileNavDrawer');

  function goToSearch(query) {
    const clean = String(query || '').replace(/\s+/g, ' ').trim();
    if (clean) {
      window.SkyloSearch.addHistory(clean);
      window.location.href = `/search?q=${encodeURIComponent(clean)}`;
    } else {
      window.location.href = '/search';
    }
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ── 1. Inject Mobile Search Form into Mobile Nav Drawer ────────────────
  if (mobileDrawer && !document.getElementById('mobileSearchForm')) {
    const mForm = document.createElement('form');
    mForm.id = 'mobileSearchForm';
    mForm.className = 'mobile-search-form';
    mForm.innerHTML = `
      <input type="search" id="mobileSearchInput" placeholder="Search products, categories..." aria-label="Search products">
      <button type="submit">Search</button>
    `;
    mobileDrawer.insertBefore(mForm, mobileDrawer.firstChild);
    mForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = document.getElementById('mobileSearchInput').value;
      goToSearch(val);
    });
  }

  if (!searchBox || !searchInput) return;

  // Make search icon a clickable submit button
  const existingSvg = searchBox.querySelector('svg');
  if (existingSvg && !searchBox.querySelector('.search-submit-btn')) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search-submit-btn';
    btn.setAttribute('aria-label', 'Submit search');
    btn.appendChild(existingSvg.cloneNode(true));
    existingSvg.replaceWith(btn);
    btn.addEventListener('click', () => goToSearch(searchInput.value));
  }

  // Create dropdown container
  const dropdown = document.createElement('div');
  dropdown.className = 'search-dropdown';
  dropdown.id = 'searchDropdown';
  dropdown.setAttribute('role', 'listbox');
  searchBox.appendChild(dropdown);

  let activeIndex = -1;
  let debounceTimer = null;

  function getFocusableItems() {
    return Array.from(dropdown.querySelectorAll('.sd-navigable'));
  }

  function setActiveIndex(idx) {
    const items = getFocusableItems();
    items.forEach(el => el.classList.remove('active'));
    if (items.length === 0) {
      activeIndex = -1;
      return;
    }
    if (idx < 0) idx = items.length - 1;
    if (idx >= items.length) idx = 0;
    activeIndex = idx;
    items[activeIndex].classList.add('active');
    items[activeIndex].scrollIntoView({ block: 'nearest' });
  }

  function openDropdown() {
    dropdown.classList.add('open');
  }

  function closeDropdown() {
    dropdown.classList.remove('open');
    activeIndex = -1;
  }

  function renderDropdown(rawQuery) {
    const clean = String(rawQuery || '').replace(/\s+/g, ' ').trim();
    let html = '';

    if (!clean) {
      const history = window.SkyloSearch.getHistory();
      const popular = window.SkyloSearch.getPopularSearches(4);

      if (history.length > 0) {
        html += `
          <div class="sd-section">
            <div class="sd-head">
              <span class="sd-label">Recent Searches</span>
              <button type="button" class="sd-clear-btn" id="sdClearHistoryBtn">Clear</button>
            </div>
            <div class="sd-chips">
              ${history.map(term => `<button type="button" class="sd-chip sd-navigable" data-query="${esc(term)}">${esc(term)}</button>`).join('')}
            </div>
          </div>`;
      }

      if (popular.length > 0) {
        html += `
          <div class="sd-section">
            <div class="sd-head"><span class="sd-label">Popular Searches</span></div>
            <div class="sd-chips">
              ${popular.map(term => `<button type="button" class="sd-chip sd-navigable" data-query="${esc(term)}">${esc(term)}</button>`).join('')}
            </div>
          </div>`;
      }

      const cats = Object.values(window.SKYLO_CATEGORY_META || {}).filter(c => c.key !== 'all');
      html += `
        <div class="sd-section">
          <div class="sd-head"><span class="sd-label">Browse Categories</span></div>
          <div class="sd-chips">
            ${cats.map(c => `<a href="/category/${esc(c.key)}" class="sd-chip sd-navigable" style="text-decoration:none;">${esc(c.label)}</a>`).join('')}
          </div>
        </div>`;

      dropdown.innerHTML = html;
      bindDropdownEvents();
      openDropdown();
      return;
    }

    // Live matching products
    const matches = window.SkyloSearch.search(clean, {}, 'relevance');
    const topMatches = matches.slice(0, 5);

    if (topMatches.length > 0) {
      html += `
        <div class="sd-section">
          <div class="sd-head"><span class="sd-label">Suggested Products (${matches.length})</span></div>
          ${topMatches.map(p => `
            <a href="${esc(p.url)}" class="sd-item sd-navigable" role="option">
              <div class="sd-item-thumb">${esc(p.img)}</div>
              <div class="sd-item-info">
                <div class="sd-item-title">${esc(p.title)}</div>
                <div class="sd-item-meta">${esc(p.brand)} · ${esc(p.category)} · ${esc(p.sku)}</div>
              </div>
              <div class="sd-item-price">$${p.price.toFixed(2)}</div>
            </a>
          `).join('')}
        </div>
        <a href="/search?q=${encodeURIComponent(clean)}" class="sd-footer-link sd-navigable" id="sdSeeAllLink">
          See all ${matches.length} result${matches.length !== 1 ? 's' : ''} for "${esc(clean)}" →
        </a>`;
    } else {
      const related = window.SkyloSearch.getRelatedSuggestions(clean);
      html += `
        <div class="sd-empty">
          No products found for "<strong>${esc(clean)}</strong>".
        </div>
        <div class="sd-section">
          <div class="sd-head"><span class="sd-label">Related Suggestions</span></div>
          <div class="sd-chips">
            ${related.map(r => `<a href="${esc(r.url)}" class="sd-chip sd-navigable" style="text-decoration:none;">${esc(r.label)}</a>`).join('')}
          </div>
        </div>`;
    }

    dropdown.innerHTML = html;
    bindDropdownEvents();
    openDropdown();
  }

  function bindDropdownEvents() {
    const clearBtn = document.getElementById('sdClearHistoryBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.SkyloSearch.clearHistory();
        renderDropdown(searchInput.value);
      });
    }

    dropdown.querySelectorAll('button.sd-chip[data-query]').forEach(chip => {
      chip.addEventListener('click', () => {
        goToSearch(chip.dataset.query);
      });
    });

    const seeAll = document.getElementById('sdSeeAllLink');
    if (seeAll) {
      seeAll.addEventListener('click', () => {
        window.SkyloSearch.addHistory(searchInput.value);
      });
    }
  }

  // Input events with short debounce (180ms)
  searchInput.addEventListener('focus', () => {
    renderDropdown(searchInput.value);
  });

  searchInput.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      renderDropdown(searchInput.value);
    }, 180);
  });

  // Keyboard navigation: ArrowDown, ArrowUp, Enter, Escape
  searchInput.addEventListener('keydown', (e) => {
    const items = getFocusableItems();

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!dropdown.classList.contains('open')) renderDropdown(searchInput.value);
      setActiveIndex(activeIndex + 1);
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!dropdown.classList.contains('open')) renderDropdown(searchInput.value);
      setActiveIndex(activeIndex - 1);
      return;
    }

    if (e.key === 'Escape') {
      closeDropdown();
      searchInput.blur();
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && items[activeIndex]) {
        const el = items[activeIndex];
        if (el.tagName === 'A') {
          window.SkyloSearch.addHistory(searchInput.value);
          window.location.href = el.getAttribute('href');
        } else if (el.dataset.query) {
          goToSearch(el.dataset.query);
        } else {
          el.click();
        }
      } else {
        goToSearch(searchInput.value);
      }
    }
  });

  // Close when clicking outside
  document.addEventListener('click', (e) => {
    if (!searchBox.contains(e.target)) {
      closeDropdown();
    }
  });
})();
