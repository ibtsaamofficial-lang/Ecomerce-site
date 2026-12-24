/**
 * Skylo Admin — Products & CJdropshipping Importer
 *
 * Calls the server-side Supabase Edge Function `cj-api` with the admin's JWT.
 * Never holds or exposes CJ_API_KEY or CJ-Access-Token in the browser.
 * Does NOT place orders or enable automatic fulfillment.
 */
(async function () {
  'use strict';

  const session = await window.requireAdmin();
  if (!session) return;

  const db = window._db;
  const EDGE_FN_URL = `${window._SUPABASE_URL}/functions/v1/cj-api`;

  // State
  let currentKeyword = '';
  let currentPage = 1;
  const pageSize = 12;
  let currentTotal = 0;
  let importedPids = new Set();
  let selectedDetail = null;

  // DOM
  const tabBtns          = document.querySelectorAll('.cj-tab');
  const tabImport        = document.getElementById('tabImport');
  const tabCatalog       = document.getElementById('tabCatalog');
  const catalogCountEl   = document.getElementById('catalogCount');
  const cjPingBtn        = document.getElementById('cjPingBtn');
  const cjSearchForm     = document.getElementById('cjSearchForm');
  const cjKeywordInput   = document.getElementById('cjKeywordInput');
  const cjSearchBtn      = document.getElementById('cjSearchBtn');
  const cjResultsMeta    = document.getElementById('cjResultsMeta');
  const cjNoticeArea     = document.getElementById('cjNoticeArea');
  const cjResultsWrap    = document.getElementById('cjResultsGridWrap');
  const cjPagination     = document.getElementById('cjPagination');
  const cjPrevPage       = document.getElementById('cjPrevPage');
  const cjNextPage       = document.getElementById('cjNextPage');
  const cjPageLabel      = document.getElementById('cjPageLabel');
  const catalogTableWrap = document.getElementById('catalogTableWrap');
  const refreshCatalogBtn = document.getElementById('refreshCatalogBtn');

  const importOverlay    = document.getElementById('importModalOverlay');
  const importCloseBtn   = document.getElementById('importCloseBtn');
  const importModalBody  = document.getElementById('importModalBody');
  const importActions    = document.getElementById('importModalActions');
  const impPidBadge      = document.getElementById('impPidBadge');
  const impCancelBtn     = document.getElementById('impCancelBtn');
  const impSaveDraftBtn  = document.getElementById('impSaveDraftBtn');
  const impPublishBtn    = document.getElementById('impPublishBtn');

  // ── Helpers ────────────────────────────────────────────────────────────
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showNotice(msg, type = 'info') {
    if (!cjNoticeArea) return;
    cjNoticeArea.className = `cj-notice-area ${type}`;
    cjNoticeArea.textContent = msg;
    cjNoticeArea.style.display = 'block';
  }

  function hideNotice() {
    if (cjNoticeArea) cjNoticeArea.style.display = 'none';
  }

  // Call the server-side `cj-api` Edge Function with the admin's access token
  async function callCjEdge(payload) {
    const { data: { session: freshSession } } = await db.auth.getSession();
    if (!freshSession?.access_token) {
      window.location.href = 'index.html';
      throw new Error('Admin session expired. Please sign in again.');
    }

    const res = await fetch(EDGE_FN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': window._SUPABASE_KEY,
        'Authorization': `Bearer ${freshSession.access_token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    if (!res.ok || data.error) {
      throw new Error(data.error || `Request failed (HTTP ${res.status})`);
    }
    return data;
  }

  // ── Tabs ───────────────────────────────────────────────────────────────
  function switchTab(target) {
    tabBtns.forEach(b => b.classList.toggle('active', b.dataset.tab === target));
    tabImport.style.display  = target === 'import'  ? '' : 'none';
    tabCatalog.style.display = target === 'catalog' ? '' : 'none';
    if (target === 'catalog') loadCatalog();
  }

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  const headerImportCjBtn = document.getElementById('headerImportCjBtn');
  if (headerImportCjBtn) {
    headerImportCjBtn.addEventListener('click', () => {
      switchTab('import');
      if (cjKeywordInput) cjKeywordInput.focus();
    });
  }

  // ── Test CJ Connection ─────────────────────────────────────────────────
  if (cjPingBtn) {
    cjPingBtn.addEventListener('click', async () => {
      cjPingBtn.disabled = true;
      cjPingBtn.textContent = '⏳ Testing…';
      try {
        await callCjEdge({ action: 'ping' });
        window.adminToast('CJdropshipping API connection OK!', 'success');
      } catch (err) {
        window.adminToast('CJ test failed: ' + err.message, 'error');
      } finally {
        cjPingBtn.disabled = false;
        cjPingBtn.textContent = '🔌 Test CJ Connection';
      }
    });
  }

  // ── Load Imported Catalog from Supabase ────────────────────────────────
  async function loadCatalog() {
    catalogTableWrap.innerHTML = '<div class="loading-state"><div class="spinner"></div><span>Loading imported products…</span></div>';

    const { data, error } = await db
      .from('products')
      .select('id, cj_pid, sku, title, category_key, thumbnail_url, supplier_price, selling_price, status, created_at, product_variants(id)')
      .order('created_at', { ascending: false });

    if (error) {
      catalogTableWrap.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">⚠️</span>
          <p class="empty-title">Could not load products table</p>
          <p class="empty-sub">${esc(error.message)}<br><br>Run <code>supabase/cj_products_setup.sql</code> in your Supabase SQL Editor first and add your admin account to <code>public.admin_users</code>.</p>
        </div>`;
      return;
    }

    const rows = data || [];
    importedPids = new Set(rows.map(r => r.cj_pid).filter(Boolean));
    if (catalogCountEl) catalogCountEl.textContent = rows.length;

    if (rows.length === 0) {
      catalogTableWrap.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">📦</span>
          <p class="empty-title">No products imported yet</p>
          <p class="empty-sub">Switch to the "Import from CJdropshipping" tab to search and import your first product.</p>
        </div>`;
      return;
    }

    catalogTableWrap.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Category</th>
              <th>Supplier Cost</th>
              <th>Skylo Price</th>
              <th>Margin</th>
              <th>Variants</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              const cost = parseFloat(r.supplier_price || 0);
              const sell = parseFloat(r.selling_price || 0);
              const profit = sell - cost;
              const varCount = Array.isArray(r.product_variants) ? r.product_variants.length : 0;
              const statusCls = r.status === 'published' ? 'badge-delivered' : (r.status === 'draft' ? 'badge-pending' : 'badge-cancelled');
              return `
                <tr data-pid="${esc(r.id)}">
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;min-width:200px">
                      ${r.thumbnail_url
                        ? `<img src="${esc(r.thumbnail_url)}" alt="" style="width:42px;height:42px;border-radius:8px;object-fit:cover;border:1px solid #e2e8f0;flex-shrink:0">`
                        : `<div style="width:42px;height:42px;border-radius:8px;background:#f0f9ff;display:flex;align-items:center;justify-content:center;flex-shrink:0">📦</div>`}
                      <div>
                        <div class="customer-name">${esc(r.title)}</div>
                        <div class="customer-sub">SKU: ${esc(r.sku || '—')}</div>
                      </div>
                    </div>
                  </td>
                  <td style="text-transform:capitalize">${esc(r.category_key)}</td>
                  <td>${window.fmtMoney(cost)}</td>
                  <td class="amount-cell">${window.fmtMoney(sell)}</td>
                  <td style="color:${profit >= 0 ? '#166534' : '#991b1b'};font-weight:700">${window.fmtMoney(profit)}</td>
                  <td>${varCount}</td>
                  <td><span class="badge ${statusCls}">${esc(r.status)}</span></td>
                  <td>
                    <div class="action-group">
                      <button type="button" class="btn btn-ghost btn-sm" data-cat-action="price" data-id="${esc(r.id)}" data-price="${sell}">✏️ Price</button>
                      <button type="button" class="btn ${r.status === 'published' ? 'btn-ghost' : 'btn-success'} btn-sm" data-cat-action="toggle" data-id="${esc(r.id)}" data-next="${r.status === 'published' ? 'draft' : 'published'}">
                        ${r.status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button type="button" class="btn btn-danger btn-sm" data-cat-action="delete" data-id="${esc(r.id)}">Delete</button>
                    </div>
                  </td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;

    catalogTableWrap.querySelectorAll('[data-cat-action]').forEach(btn => {
      btn.addEventListener('click', handleCatalogAction);
    });
  }

  async function handleCatalogAction(e) {
    const btn = e.currentTarget;
    const action = btn.dataset.catAction;
    const id = btn.dataset.id;

    if (action === 'toggle') {
      const next = btn.dataset.next;
      const { error } = await db
        .from('products')
        .update({ status: next, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) {
        window.adminToast('Update failed: ' + error.message, 'error');
        return;
      }
      window.adminToast(`Product marked as ${next}.`, 'success');
      loadCatalog();
    } else if (action === 'price') {
      const current = btn.dataset.price || '0';
      const entered = prompt('Enter new Skylo selling price (USD):', current);
      if (entered === null) return;
      const parsed = parseFloat(entered);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        window.adminToast('Enter a valid price greater than 0.', 'error');
        return;
      }
      const { error } = await db
        .from('products')
        .update({ selling_price: Number(parsed.toFixed(2)), updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) {
        window.adminToast('Price update failed: ' + error.message, 'error');
        return;
      }
      window.adminToast(`Selling price updated to $${parsed.toFixed(2)}.`, 'success');
      loadCatalog();
    } else if (action === 'delete') {
      if (!confirm('Delete this imported product and its variants from Skylo?')) return;
      const { error } = await db.from('products').delete().eq('id', id);
      if (error) {
        window.adminToast('Delete failed: ' + error.message, 'error');
        return;
      }
      window.adminToast('Product deleted.', 'success');
      loadCatalog();
    }
  }

  if (refreshCatalogBtn) refreshCatalogBtn.addEventListener('click', loadCatalog);

  // ── Search CJdropshipping ──────────────────────────────────────────────
  async function runCjSearch(keyword, page = 1) {
    hideNotice();
    currentKeyword = keyword.trim();
    currentPage = page;

    cjSearchBtn.disabled = true;
    cjSearchBtn.textContent = 'Searching…';
    cjResultsWrap.innerHTML = '<div class="loading-state"><div class="spinner"></div><span>Searching CJdropshipping…</span></div>';
    cjPagination.style.display = 'none';

    try {
      const data = await callCjEdge({ action: 'search', keyword: currentKeyword, page: currentPage, size: pageSize });
      const products = Array.isArray(data.products) ? data.products : [];
      currentTotal = Number(data.total || products.length);
      cjResultsMeta.textContent = `${currentTotal} match${currentTotal !== 1 ? 'es' : ''}`;

      if (products.length === 0) {
        cjResultsWrap.innerHTML = `
          <div class="empty-state">
            <span class="empty-icon">🔍</span>
            <p class="empty-title">No CJ products found</p>
            <p class="empty-sub">Try a broader keyword like "shirt", "bag", "watch", or "sneakers".</p>
          </div>`;
        return;
      }

      cjResultsWrap.innerHTML = `
        <div class="cj-product-grid">
          ${products.map(p => {
            const already = importedPids.has(p.pid);
            return `
              <article class="cj-product-card">
                <div class="cj-card-img-wrap">
                  ${p.image
                    ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">`
                    : `<span class="cj-no-img">📦</span>`}
                  ${already ? `<span class="cj-imported-pill">Imported</span>` : ''}
                </div>
                <div class="cj-card-body">
                  <div class="cj-card-cat">${esc(p.categoryName || 'CJdropshipping')}</div>
                  <h3 class="cj-card-title" title="${esc(p.name)}">${esc(p.name)}</h3>
                  <div class="cj-card-meta">
                    <span class="cj-supplier-price">Supplier: <strong>${p.supplierPrice > 0 ? window.fmtMoney(p.supplierPrice) : esc(p.supplierPriceRaw || '—')}</strong></span>
                    <span class="cj-sku">${esc(p.sku || '')}</span>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm cj-review-btn" data-pid="${esc(p.pid)}">
                    ${already ? 'Update Import' : 'Import Product'}
                  </button>
                </div>
              </article>`;
          }).join('')}
        </div>`;

      cjResultsWrap.querySelectorAll('.cj-review-btn').forEach(btn => {
        btn.addEventListener('click', () => openImportModal(btn.dataset.pid));
      });

      // Pagination controls
      const totalPages = Math.max(1, Math.ceil(currentTotal / pageSize));
      cjPageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
      cjPrevPage.disabled = currentPage <= 1;
      cjNextPage.disabled = currentPage >= totalPages;
      cjPagination.style.display = 'flex';
    } catch (err) {
      cjResultsWrap.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">⚠️</span>
          <p class="empty-title">Search Failed</p>
          <p class="empty-sub">${esc(err.message)}</p>
        </div>`;
      showNotice('Error: ' + err.message, 'error');
    } finally {
      cjSearchBtn.disabled = false;
      cjSearchBtn.textContent = 'Search CJ';
    }
  }

  cjSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const kw = cjKeywordInput.value.trim();
    if (!kw) return;
    runCjSearch(kw, 1);
  });

  cjPrevPage.addEventListener('click', () => {
    if (currentPage > 1) runCjSearch(currentKeyword, currentPage - 1);
  });
  cjNextPage.addEventListener('click', () => {
    runCjSearch(currentKeyword, currentPage + 1);
  });

  // ── Review & Import Modal ──────────────────────────────────────────────
  function closeImportModal() {
    importOverlay.classList.remove('open');
    importActions.style.display = 'none';
    selectedDetail = null;
  }

  importCloseBtn.addEventListener('click', closeImportModal);
  impCancelBtn.addEventListener('click', closeImportModal);
  importOverlay.addEventListener('click', (e) => {
    if (e.target === importOverlay) closeImportModal();
  });

  async function openImportModal(pid) {
    selectedDetail = null;
    impPidBadge.textContent = pid.slice(0, 10);
    importModalBody.innerHTML = '<div class="loading-state"><div class="spinner"></div><span>Fetching full product details &amp; variants from CJ…</span></div>';
    importActions.style.display = 'none';
    importOverlay.classList.add('open');

    try {
      const data = await callCjEdge({ action: 'detail', pid });
      const p = data.product;
      selectedDetail = p;

      const suggestedSell = p.supplierPrice > 0 ? (p.supplierPrice * 2).toFixed(2) : '19.99';
      const variants = Array.isArray(p.variants) ? p.variants : [];

      importModalBody.innerHTML = `
        <div class="imp-preview-row">
          <div class="imp-imgs">
            ${p.images.slice(0, 4).map(url => `<img src="${esc(url)}" alt="">`).join('') || '<div class="cj-no-img">📦</div>'}
          </div>
          <div class="imp-fields">
            <div class="login-field" style="margin-bottom:12px">
              <label for="impTitle">Skylo Product Title</label>
              <input type="text" id="impTitle" value="${esc(p.name)}">
            </div>
            <div class="detail-grid" style="margin-bottom:12px">
              <div class="login-field" style="margin-bottom:0">
                <label for="impCategory">Skylo Category</label>
                <select id="impCategory" class="sort-select" style="width:100%;padding:11px 12px">
                  <option value="men">Men's Clothing</option>
                  <option value="women">Women's Clothing</option>
                  <option value="footwear">Footwear</option>
                  <option value="accessories" selected>Accessories</option>
                </select>
              </div>
              <div class="login-field" style="margin-bottom:0">
                <label>CJ Supplier Cost (USD)</label>
                <input type="text" value="${window.fmtMoney(p.supplierPrice)}" disabled style="background:#f1f5f9;font-weight:700">
              </div>
            </div>
            <div class="detail-grid" style="margin-bottom:12px">
              <div class="login-field" style="margin-bottom:0">
                <label for="impSellingPrice">Skylo Selling Price (USD) *</label>
                <input type="number" id="impSellingPrice" step="0.01" min="0.01" value="${esc(suggestedSell)}" required>
              </div>
              <div class="login-field" style="margin-bottom:0">
                <label>Estimated Profit</label>
                <div id="impProfitPreview" class="imp-profit-box">—</div>
              </div>
            </div>
            <div class="login-field" style="margin-bottom:0">
              <label for="impDesc">Description</label>
              <textarea id="impDesc" rows="3" style="width:100%;padding:10px 12px;border:1.5px solid #cbd5e1;border-radius:10px;font-family:inherit;font-size:13px">${esc(p.description)}</textarea>
            </div>
          </div>
        </div>

        <div class="detail-section" style="margin-top:20px;margin-bottom:0">
          <div class="detail-section-title">Variants to Import (${variants.length})</div>
          ${variants.length > 0 ? `
            <div class="imp-variants-list">
              ${variants.slice(0, 30).map(v => `
                <div class="imp-variant-row">
                  ${v.image_url ? `<img src="${esc(v.image_url)}" alt="">` : '<span>📦</span>'}
                  <div class="imp-var-info">
                    <div class="imp-var-name">${esc(v.name)}</div>
                    <div class="imp-var-sku">${esc(v.cj_sku)}</div>
                  </div>
                  <div class="imp-var-cost">Cost: ${window.fmtMoney(v.supplier_price)}</div>
                  <input type="number" class="imp-var-price" data-vid="${esc(v.cj_vid)}" step="0.01" min="0.01" placeholder="Override $">
                </div>
              `).join('')}
              ${variants.length > 30 ? `<div style="font-size:12px;color:#64748b;padding:8px 0">Showing first 30 of ${variants.length} variants. All variants will be imported server-side.</div>` : ''}
            </div>
          ` : `<p style="font-size:13px;color:#64748b">No separate variants returned by CJ.</p>`}
        </div>
      `;

      const sellInput = document.getElementById('impSellingPrice');
      const profitBox = document.getElementById('impProfitPreview');
      function updateProfit() {
        const sell = parseFloat(sellInput.value || '0');
        const diff = sell - p.supplierPrice;
        const pct = sell > 0 ? ((diff / sell) * 100).toFixed(0) : '0';
        profitBox.textContent = `${window.fmtMoney(diff)} (${pct}% margin)`;
        profitBox.style.color = diff >= 0 ? '#166534' : '#991b1b';
      }
      sellInput.addEventListener('input', updateProfit);
      updateProfit();

      importActions.style.display = 'flex';
    } catch (err) {
      importModalBody.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">⚠️</span>
          <p class="empty-title">Could not load product details</p>
          <p class="empty-sub">${esc(err.message)}</p>
        </div>`;
    }
  }

  async function submitImport(status) {
    if (!selectedDetail) return;
    const title = document.getElementById('impTitle').value.trim();
    const description = document.getElementById('impDesc').value.trim();
    const categoryKey = document.getElementById('impCategory').value;
    const sellingPrice = parseFloat(document.getElementById('impSellingPrice').value);

    if (!Number.isFinite(sellingPrice) || sellingPrice <= 0) {
      window.adminToast('Please enter a valid Skylo selling price greater than 0.', 'error');
      return;
    }

    const variantPrices = {};
    document.querySelectorAll('.imp-var-price').forEach(inp => {
      if (inp.value.trim()) variantPrices[inp.dataset.vid] = inp.value.trim();
    });

    impSaveDraftBtn.disabled = true;
    impPublishBtn.disabled = true;

    try {
      const result = await callCjEdge({
        action: 'import',
        pid: selectedDetail.pid,
        title,
        description,
        categoryKey,
        sellingPrice,
        status,
        variantPrices,
      });

      window.adminToast(
        `${result.message} (${result.variantsCount || 0} variant${result.variantsCount === 1 ? '' : 's'}).`,
        'success'
      );
      importedPids.add(selectedDetail.pid);
      closeImportModal();
      loadCatalog();
      if (currentKeyword) runCjSearch(currentKeyword, currentPage);
    } catch (err) {
      window.adminToast('Import failed: ' + err.message, 'error');
    } finally {
      impSaveDraftBtn.disabled = false;
      impPublishBtn.disabled = false;
    }
  }

  impSaveDraftBtn.addEventListener('click', () => submitImport('draft'));
  impPublishBtn.addEventListener('click', () => submitImport('published'));

  // Init
  loadCatalog();
})();
