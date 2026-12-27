/**
 * Skylo Admin — Unified Product Management
 *  - All Products Catalog (search, filter by category/source/status, price edit, publish/unpublish, delete)
 *  - Manual Product Creation with multiple photo upload to Supabase Storage (`product-images`)
 *  - Multi-Step CJdropshipping Import Wizard:
 *      Step 1: Search & Select CJ Product
 *      Step 2: Choose Skylo Category (REQUIRED — never silently assigned)
 *      Step 3: Customize Title, Description, Price, Variants & Image Choices (CJ / Upload / Both)
 *      Step 4: Final Summary & Confirm Import
 *
 * Security: CJ_API_KEY and CJ-Access-Token remain strictly server-side in `cj-api` Edge Function.
 */
(async function () {
  'use strict';

  const session = await window.requireAdmin();
  if (!session) return;

  const db = window._db;
  const EDGE_FN_URL = `${window._SUPABASE_URL}/functions/v1/cj-api`;
  const STORAGE_BUCKET = 'product-images';

  let SKYLO_CATEGORIES = [
    { key: 'men', label: "Men's Collection" },
    { key: 'women', label: "Women's Collection" },
    { key: 'footwear', label: 'Footwear' },
    { key: 'accessories', label: 'Accessories' },
  ];

  // Load dynamic categories from Supabase `public.categories` when migration is active
  async function loadDynamicCategories() {
    try {
      const { data, error } = await db.from('categories').select('slug,name,is_active').order('sort_order', { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        SKYLO_CATEGORIES = data.filter(c => c.is_active !== false).map(c => ({ key: c.slug, label: c.name }));
        const catFilter = document.getElementById('catFilterCategory');
        if (catFilter) {
          const cur = catFilter.value;
          catFilter.innerHTML = `<option value="all">All Categories</option>` +
            SKYLO_CATEGORIES.map(c => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join('');
          catFilter.value = cur || 'all';
        }
        const mpCat = document.getElementById('mpCategory');
        if (mpCat) {
          const cur = mpCat.value;
          mpCat.innerHTML = `<option value="">-- Select category --</option>` +
            SKYLO_CATEGORIES.map(c => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join('');
          if (cur) mpCat.value = cur;
        }
      }
    } catch (_) {}
  }
  await loadDynamicCategories();

  // State
  let catalogRows = [];
  let importedPids = new Set();
  let currentKeyword = '';
  let currentPage = 1;
  const pageSize = 12;
  let currentTotal = 0;

  // Manual product image queue: [{ id, file?, previewUrl, isUploaded, url }]
  let manualImages = [];

  // CJ Wizard state
  let wiz = null;

  // DOM
  const tabBtns = document.querySelectorAll('.cj-tab');
  const tabCatalog = document.getElementById('tabCatalog');
  const tabManual = document.getElementById('tabManual');
  const tabImport = document.getElementById('tabImport');
  const catalogCountEl = document.getElementById('catalogCount');
  const catalogTableWrap = document.getElementById('catalogTableWrap');

  const cjSearchForm = document.getElementById('cjSearchForm');
  const cjKeywordInput = document.getElementById('cjKeywordInput');
  const cjSearchBtn = document.getElementById('cjSearchBtn');
  const cjResultsMeta = document.getElementById('cjResultsMeta');
  const cjNoticeArea = document.getElementById('cjNoticeArea');
  const cjResultsWrap = document.getElementById('cjResultsGridWrap');
  const cjPagination = document.getElementById('cjPagination');
  const cjPrevPage = document.getElementById('cjPrevPage');
  const cjNextPage = document.getElementById('cjNextPage');
  const cjPageLabel = document.getElementById('cjPageLabel');

  const importOverlay = document.getElementById('importModalOverlay');
  const importModalTitle = document.getElementById('impModalTitle');
  const impPidBadge = document.getElementById('impPidBadge');
  const importModalBody = document.getElementById('importModalBody');
  const importActions = document.getElementById('importModalActions');

  // ── Helpers ────────────────────────────────────────────────────────────
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function slugify(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  }

  function showNotice(msg, type = 'info') {
    cjNoticeArea.className = `cj-notice-area ${type}`;
    cjNoticeArea.textContent = msg;
    cjNoticeArea.style.display = 'block';
  }

  async function callCjEdge(payload) {
    const { data: { session: freshSession } } = await db.auth.getSession();
    if (!freshSession?.access_token) {
      window.location.href = 'index.html';
      throw new Error('Admin session expired.');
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
    if (!res.ok || data.error) throw new Error(data.error || `Request failed (HTTP ${res.status})`);
    return data;
  }

  async function uploadImageToStorage(file) {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      throw new Error(`Unsupported file type: ${file.name}. Use JPG, PNG, or WebP.`);
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error(`${file.name} exceeds the 5 MB limit.`);
    }
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await db.storage.from(STORAGE_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    });
    if (error) {
      throw new Error(`Image upload failed (${error.message}). Run supabase/storage_and_manual_products.sql in Supabase first.`);
    }
    const { data } = db.storage.from(STORAGE_BUCKET).getPublicUrl(path);
    return data.publicUrl;
  }

  // ── Tabs ───────────────────────────────────────────────────────────────
  function switchTab(target) {
    tabBtns.forEach(b => b.classList.toggle('active', b.dataset.tab === target));
    tabCatalog.style.display = target === 'catalog' ? '' : 'none';
    tabManual.style.display  = target === 'manual'  ? '' : 'none';
    tabImport.style.display  = target === 'import'  ? '' : 'none';
    if (target === 'catalog') loadCatalog();
  }
  tabBtns.forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  document.getElementById('headerAddManualBtn').addEventListener('click', () => switchTab('manual'));
  document.getElementById('headerImportCjBtn').addEventListener('click', () => {
    switchTab('import');
    cjKeywordInput.focus();
  });

  // ── Ping CJ ────────────────────────────────────────────────────────────
  document.getElementById('cjPingBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = '⏳ Testing…';
    try {
      await callCjEdge({ action: 'ping' });
      window.adminToast('CJdropshipping API connection OK!', 'success');
    } catch (err) {
      window.adminToast('CJ test failed: ' + err.message, 'error');
    } finally {
      btn.disabled = false; btn.textContent = '🔌 Test CJ';
    }
  });

  // ═══════════════════════════════════════════════════════════════════════
  // TAB 1: ALL PRODUCTS CATALOG
  // ═══════════════════════════════════════════════════════════════════════
  async function loadCatalog() {
    catalogTableWrap.innerHTML = '<div class="loading-state"><div class="spinner"></div><span>Loading products…</span></div>';
    const { data, error } = await db
      .from('products')
      .select('id, source, cj_pid, sku, slug, title, category_key, thumbnail_url, supplier_price, selling_price, status, created_at, product_variants(id)')
      .order('created_at', { ascending: false });

    if (error) {
      catalogTableWrap.innerHTML = `<div class="empty-state"><span class="empty-icon">⚠️</span><p class="empty-title">Could not load products</p><p class="empty-sub">${esc(error.message)}</p></div>`;
      return;
    }

    catalogRows = data || [];
    importedPids = new Set(catalogRows.map(r => r.cj_pid).filter(Boolean));
    catalogCountEl.textContent = catalogRows.length;
    renderCatalog();
  }

  function renderCatalog() {
    const q = document.getElementById('catSearchInput').value.trim().toLowerCase();
    const cat = document.getElementById('catFilterCategory').value;
    const src = document.getElementById('catFilterSource').value;
    const st = document.getElementById('catFilterStatus').value;

    const rows = catalogRows.filter(r => {
      if (cat !== 'all' && r.category_key !== cat) return false;
      if (src !== 'all' && (r.source || 'cjdropshipping') !== src) return false;
      if (st !== 'all' && r.status !== st) return false;
      if (q && !(r.title + ' ' + (r.sku || '') + ' ' + (r.cj_pid || '')).toLowerCase().includes(q)) return false;
      return true;
    });

    if (rows.length === 0) {
      catalogTableWrap.innerHTML = `<div class="empty-state"><span class="empty-icon">📦</span><p class="empty-title">No products match</p><p class="empty-sub">Add a new product manually or import one from CJdropshipping.</p></div>`;
      return;
    }

    catalogTableWrap.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Source</th>
              <th>Category</th>
              <th>Supplier</th>
              <th>Selling</th>
              <th>Variants</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              const varCount = Array.isArray(r.product_variants) ? r.product_variants.length : 0;
              const statusCls = r.status === 'published' ? 'badge-delivered' : (r.status === 'draft' ? 'badge-pending' : 'badge-cancelled');
              const srcLabel = r.source === 'manual' ? 'Manual' : 'CJ';
              return `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;min-width:200px">
                      ${r.thumbnail_url
                        ? `<img src="${esc(r.thumbnail_url)}" alt="" style="width:42px;height:42px;border-radius:8px;object-fit:cover;border:1px solid #dce7ef;flex-shrink:0">`
                        : `<div style="width:42px;height:42px;border-radius:8px;background:#eaf4fa;display:flex;align-items:center;justify-content:center;flex-shrink:0">📦</div>`}
                      <div>
                        <div class="customer-name">${esc(r.title)}</div>
                        <div class="customer-sub">SKU: ${esc(r.sku || '—')}</div>
                      </div>
                    </div>
                  </td>
                  <td><span class="badge ${r.source === 'manual' ? 'badge-confirmed' : 'badge-shipped'}">${srcLabel}</span></td>
                  <td style="text-transform:capitalize">${esc(r.category_key)}</td>
                  <td>${r.source === 'manual' ? '—' : window.fmtMoney(r.supplier_price)}</td>
                  <td class="amount-cell">${window.fmtMoney(r.selling_price)}</td>
                  <td>${varCount}</td>
                  <td><span class="badge ${statusCls}">${esc(r.status)}</span></td>
                  <td>
                    <div class="action-group">
                      <button type="button" class="btn btn-ghost btn-sm" data-cat-act="price" data-id="${esc(r.id)}" data-price="${r.selling_price}">✏️ Price</button>
                      <button type="button" class="btn ${r.status === 'published' ? 'btn-ghost' : 'btn-success'} btn-sm" data-cat-act="toggle" data-id="${esc(r.id)}" data-next="${r.status === 'published' ? 'draft' : 'published'}">
                        ${r.status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button type="button" class="btn btn-danger btn-sm" data-cat-act="delete" data-id="${esc(r.id)}">Delete</button>
                    </div>
                  </td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;

    catalogTableWrap.querySelectorAll('[data-cat-act]').forEach(btn => {
      btn.addEventListener('click', handleCatalogAction);
    });
  }

  async function handleCatalogAction(e) {
    const btn = e.currentTarget;
    const act = btn.dataset.catAct;
    const id = btn.dataset.id;

    if (act === 'toggle') {
      const next = btn.dataset.next;
      const { error } = await db.from('products').update({ status: next, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) return window.adminToast('Update failed: ' + error.message, 'error');
      window.adminToast(`Product set to ${next}.`, 'success');
      loadCatalog();
    } else if (act === 'price') {
      const entered = prompt('Enter new Skylo selling price (USD):', btn.dataset.price || '0');
      if (entered === null) return;
      const parsed = parseFloat(entered);
      if (!Number.isFinite(parsed) || parsed <= 0) return window.adminToast('Invalid price.', 'error');
      const { error } = await db.from('products').update({ selling_price: Number(parsed.toFixed(2)), updated_at: new Date().toISOString() }).eq('id', id);
      if (error) return window.adminToast('Price update failed: ' + error.message, 'error');
      window.adminToast(`Updated price to $${parsed.toFixed(2)}.`, 'success');
      loadCatalog();
    } else if (act === 'delete') {
      if (!confirm('Delete this product permanently? This cannot be undone.')) return;
      const { error } = await db.from('products').delete().eq('id', id);
      if (error) return window.adminToast('Delete failed: ' + error.message, 'error');
      window.adminToast('Product deleted.', 'success');
      loadCatalog();
    }
  }

  ['catSearchInput', 'catFilterCategory', 'catFilterSource', 'catFilterStatus'].forEach(id => {
    document.getElementById(id).addEventListener('input', renderCatalog);
    document.getElementById(id).addEventListener('change', renderCatalog);
  });
  document.getElementById('refreshCatalogBtn').addEventListener('click', loadCatalog);

  // ═══════════════════════════════════════════════════════════════════════
  // TAB 2: ADD NEW MANUAL PRODUCT WITH PHOTO UPLOAD
  // ═══════════════════════════════════════════════════════════════════════
  const mpImgInput = document.getElementById('mpImageInput');
  const mpPreviews = document.getElementById('mpImagePreviews');

  function renderManualPreviews() {
    if (manualImages.length === 0) {
      mpPreviews.innerHTML = '';
      return;
    }
    mpPreviews.innerHTML = manualImages.map((img, i) => `
      <div style="position:relative;border:2px solid ${i === 0 ? '#164e73' : '#dce7ef'};border-radius:10px;overflow:hidden;background:#fff">
        <img src="${esc(img.previewUrl)}" alt="" style="width:100%;aspect-ratio:1/1;object-fit:cover;cursor:pointer" data-mp-main="${i}" title="Click to set as main image">
        ${i === 0 ? `<span style="position:absolute;top:4px;left:4px;background:#164e73;color:#fff;font-size:10px;font-weight:700;padding:2px 6px;border-radius:6px">MAIN</span>` : ''}
        <div style="display:flex;justify-content:space-between;padding:4px;background:#f7fafc;border-top:1px solid #dce7ef">
          <button type="button" data-mp-left="${i}" ${i === 0 ? 'disabled' : ''} style="border:none;background:none;cursor:pointer;font-size:12px">←</button>
          <button type="button" data-mp-del="${i}" style="border:none;background:none;cursor:pointer;color:#991b1b;font-weight:700">×</button>
          <button type="button" data-mp-right="${i}" ${i === manualImages.length - 1 ? 'disabled' : ''} style="border:none;background:none;cursor:pointer;font-size:12px">→</button>
        </div>
      </div>`).join('');

    mpPreviews.querySelectorAll('[data-mp-main]').forEach(el => el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.mpMain, 10);
      const [picked] = manualImages.splice(idx, 1);
      manualImages.unshift(picked);
      renderManualPreviews();
    }));
    mpPreviews.querySelectorAll('[data-mp-left]').forEach(el => el.addEventListener('click', () => {
      const i = parseInt(el.dataset.mpLeft, 10);
      if (i > 0) { [manualImages[i - 1], manualImages[i]] = [manualImages[i], manualImages[i - 1]]; renderManualPreviews(); }
    }));
    mpPreviews.querySelectorAll('[data-mp-right]').forEach(el => el.addEventListener('click', () => {
      const i = parseInt(el.dataset.mpRight, 10);
      if (i < manualImages.length - 1) { [manualImages[i + 1], manualImages[i]] = [manualImages[i], manualImages[i + 1]]; renderManualPreviews(); }
    }));
    mpPreviews.querySelectorAll('[data-mp-del]').forEach(el => el.addEventListener('click', () => {
      manualImages.splice(parseInt(el.dataset.mpDel, 10), 1);
      renderManualPreviews();
    }));
  }

  mpImgInput.addEventListener('change', () => {
    Array.from(mpImgInput.files || []).forEach(file => {
      manualImages.push({ file, previewUrl: URL.createObjectURL(file) });
    });
    mpImgInput.value = '';
    renderManualPreviews();
  });

  document.getElementById('mpResetBtn').addEventListener('click', () => {
    manualImages = [];
    renderManualPreviews();
  });

  document.getElementById('manualProductForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('mpTitle').value.trim();
    const categoryKey = document.getElementById('mpCategory').value;
    const sellingPrice = parseFloat(document.getElementById('mpPrice').value);
    const compareRaw = document.getElementById('mpCompare').value.trim();
    const sku = document.getElementById('mpSku').value.trim() || null;
    const description = document.getElementById('mpDesc').value.trim();
    const status = document.getElementById('mpStatus').value;

    if (!title || !categoryKey || !Number.isFinite(sellingPrice) || sellingPrice <= 0) {
      return window.adminToast('Please enter a product name, category, and valid selling price.', 'error');
    }

    const saveBtn = document.getElementById('mpSaveBtn');
    saveBtn.disabled = true;
    saveBtn.textContent = '⏳ Saving & uploading photos…';

    try {
      const uploadedUrls = [];
      for (const item of manualImages) {
        if (item.file) {
          const url = await uploadImageToStorage(item.file);
          uploadedUrls.push(url);
        }
      }

      const catLabel = SKYLO_CATEGORIES.find(c => c.key === categoryKey)?.label || categoryKey;
      const slug = `${slugify(title)}-${Date.now().toString(36).slice(-5)}`;

      const row = {
        source: 'manual',
        cj_pid: null,
        sku,
        slug,
        title,
        description: description || null,
        category_key: categoryKey,
        category_name: catLabel,
        brand: 'Skylo',
        images: uploadedUrls,
        thumbnail_url: uploadedUrls[0] || null,
        supplier_price: 0,
        selling_price: Number(sellingPrice.toFixed(2)),
        currency: 'USD',
        in_stock: true,
        status,
        updated_at: new Date().toISOString(),
      };

      const { error } = await db.from('products').insert(row);
      if (error) throw new Error(error.message);

      window.adminToast(`Manual product "${title}" saved as ${status}!`, 'success');
      e.target.reset();
      manualImages = [];
      renderManualPreviews();
      switchTab('catalog');
    } catch (err) {
      window.adminToast(err.message, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = '💾 Save Product';
    }
  });

  // ═══════════════════════════════════════════════════════════════════════
  // TAB 3: SEARCH CJ & MULTI-STEP IMPORT WIZARD
  // ═══════════════════════════════════════════════════════════════════════
  async function runCjSearch(keyword, page = 1) {
    cjNoticeArea.style.display = 'none';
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
        cjResultsWrap.innerHTML = `<div class="empty-state"><span class="empty-icon">🔍</span><p class="empty-title">No CJ products found</p><p class="empty-sub">Try a broader keyword.</p></div>`;
        return;
      }

      cjResultsWrap.innerHTML = `
        <div class="cj-product-grid">
          ${products.map(p => {
            const already = importedPids.has(p.pid);
            return `
              <article class="cj-product-card">
                <div class="cj-card-img-wrap">
                  ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">` : `<span class="cj-no-img">📦</span>`}
                  ${already ? `<span class="cj-imported-pill">Imported</span>` : ''}
                </div>
                <div class="cj-card-body">
                  <div class="cj-card-cat">${esc(p.categoryName || 'CJdropshipping')}</div>
                  <h3 class="cj-card-title">${esc(p.name)}</h3>
                  <div class="cj-card-meta">
                    <span class="cj-supplier-price">Supplier: <strong>${p.supplierPrice > 0 ? window.fmtMoney(p.supplierPrice) : esc(p.supplierPriceRaw || '—')}</strong></span>
                    <span class="cj-sku">${esc(p.pid.slice(0, 8))}</span>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm cj-review-btn" data-pid="${esc(p.pid)}">
                    ${already ? 'Update / Re-import' : 'Import Product →'}
                  </button>
                </div>
              </article>`;
          }).join('')}
        </div>`;

      cjResultsWrap.querySelectorAll('.cj-review-btn').forEach(btn => {
        btn.addEventListener('click', () => startCjWizard(btn.dataset.pid));
      });

      const totalPages = Math.max(1, Math.ceil(currentTotal / pageSize));
      cjPageLabel.textContent = `Page ${currentPage} of ${totalPages}`;
      cjPrevPage.disabled = currentPage <= 1;
      cjNextPage.disabled = currentPage >= totalPages;
      cjPagination.style.display = 'flex';
    } catch (err) {
      cjResultsWrap.innerHTML = `<div class="empty-state"><span class="empty-icon">⚠️</span><p class="empty-title">Search Failed</p><p class="empty-sub">${esc(err.message)}</p></div>`;
      showNotice('Error: ' + err.message, 'error');
    } finally {
      cjSearchBtn.disabled = false;
      cjSearchBtn.textContent = 'Search CJ';
    }
  }

  cjSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (cjKeywordInput.value.trim()) runCjSearch(cjKeywordInput.value.trim(), 1);
  });
  cjPrevPage.addEventListener('click', () => { if (currentPage > 1) runCjSearch(currentKeyword, currentPage - 1); });
  cjNextPage.addEventListener('click', () => runCjSearch(currentKeyword, currentPage + 1));

  function closeWizard() {
    importOverlay.classList.remove('open');
    importActions.style.display = 'none';
    wiz = null;
  }
  document.getElementById('importCloseBtn').addEventListener('click', closeWizard);
  importOverlay.addEventListener('click', (e) => { if (e.target === importOverlay) closeWizard(); });

  async function startCjWizard(pid) {
    impPidBadge.textContent = pid.slice(0, 10);
    importModalTitle.innerHTML = `Loading CJ Product… <span id="impPidBadge">${esc(pid.slice(0, 10))}</span>`;
    importModalBody.innerHTML = '<div class="loading-state"><div class="spinner"></div><span>Fetching full details &amp; variants from CJ…</span></div>';
    importActions.style.display = 'none';
    importOverlay.classList.add('open');

    try {
      const data = await callCjEdge({ action: 'detail', pid });
      const p = data.product;
      wiz = {
        step: 2,
        detail: p,
        categoryKey: '', // ALWAYS require explicit selection!
        title: p.name,
        description: p.description,
        sellingPrice: p.supplierPrice > 0 ? (p.supplierPrice * 2).toFixed(2) : '19.99',
        status: 'draft',
        imageMode: 'cj', // 'cj' | 'custom' | 'both'
        cjImages: [...(p.images || [])],
        customFiles: [], // [{ file, previewUrl }]
        selectedVids: new Set((p.variants || []).map(v => v.cj_vid)),
      };
      renderWizardStep();
    } catch (err) {
      importModalBody.innerHTML = `<div class="empty-state"><span class="empty-icon">⚠️</span><p class="empty-title">Could not load product</p><p class="empty-sub">${esc(err.message)}</p></div>`;
    }
  }

  function renderWizardStep() {
    if (!wiz) return;
    importActions.style.display = 'flex';
    const p = wiz.detail;

    if (wiz.step === 2) {
      importModalTitle.innerHTML = `Step 2 of 4 — Choose Skylo Category <span>${esc(p.pid.slice(0, 10))}</span>`;
      importModalBody.innerHTML = `
        <div style="text-align:center;padding:12px 8px 20px">
          <p style="font-size:16px;font-weight:800;color:#123b5d;margin-bottom:6px">Which Skylo category do you want to import this product into?</p>
          <p style="font-size:13.5px;color:#647789;margin-bottom:18px">${esc(p.name)}</p>
          <div class="login-field" style="max-width:360px;margin:0 auto">
            <select id="wizCategory" class="sort-select" style="width:100%;padding:12px 14px;font-size:15px">
              <option value="">-- Select a Skylo category --</option>
              ${SKYLO_CATEGORIES.map(c => `<option value="${c.key}" ${wiz.categoryKey === c.key ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
            </select>
          </div>
        </div>
      `;
      importActions.innerHTML = `
        <button type="button" class="btn btn-ghost" id="wizCancel">Cancel</button>
        <button type="button" class="btn btn-primary" id="wizNext">Next: Customize Product →</button>
      `;
      document.getElementById('wizCancel').addEventListener('click', closeWizard);
      document.getElementById('wizNext').addEventListener('click', () => {
        const val = document.getElementById('wizCategory').value;
        if (!val) return window.adminToast('Please choose a Skylo category before continuing.', 'error');
        wiz.categoryKey = val;
        wiz.step = 3;
        renderWizardStep();
      });
      return;
    }

    if (wiz.step === 3) {
      importModalTitle.innerHTML = `Step 3 of 4 — Customize &amp; Images <span>${esc(p.pid.slice(0, 10))}</span>`;
      importModalBody.innerHTML = `
        <div class="login-field"><label for="wizTitle">Product Title</label><input type="text" id="wizTitle" value="${esc(wiz.title)}"></div>
        <div class="detail-grid" style="margin-bottom:14px">
          <div class="login-field" style="margin:0"><label>CJ Supplier Cost</label><input type="text" value="${window.fmtMoney(p.supplierPrice)}" disabled style="background:#f1f5f9;font-weight:700"></div>
          <div class="login-field" style="margin:0"><label for="wizSell">Skylo Selling Price (USD) *</label><input type="number" id="wizSell" step="0.01" min="0.01" value="${esc(wiz.sellingPrice)}"></div>
        </div>
        <div class="login-field"><label for="wizDesc">Description</label><textarea id="wizDesc" rows="3" style="width:100%;padding:10px;border:1.5px solid #dce7ef;border-radius:10px;font-family:inherit;font-size:13px">${esc(wiz.description)}</textarea></div>

        <div class="detail-section">
          <div class="detail-section-title">Image Options</div>
          <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:10px;font-size:13px;font-weight:600">
            <label><input type="radio" name="wizImgMode" value="cj" ${wiz.imageMode === 'cj' ? 'checked' : ''}> A. Use CJ images</label>
            <label><input type="radio" name="wizImgMode" value="custom" ${wiz.imageMode === 'custom' ? 'checked' : ''}> B. Upload my own photos</label>
            <label><input type="radio" name="wizImgMode" value="both" ${wiz.imageMode === 'both' ? 'checked' : ''}> C. Use both</label>
          </div>
          <div id="wizUploadWrap" style="display:${wiz.imageMode === 'cj' ? 'none' : 'block'};margin-bottom:10px">
            <input type="file" id="wizCustomFileInput" accept="image/jpeg,image/png,image/webp" multiple style="padding:8px;border:1.5px dashed #164e73;background:#eaf4fa;width:100%;border-radius:8px">
          </div>
          <div id="wizCustomPreview" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            ${wiz.customFiles.map((f, i) => `<img src="${esc(f.previewUrl)}" style="width:60px;height:60px;object-fit:cover;border-radius:8px;border:2px solid #164e73">`).join('')}
          </div>
        </div>

        <div class="detail-grid">
          <div class="login-field" style="margin:0">
            <label for="wizStatus">Publication Status</label>
            <select id="wizStatus" class="sort-select" style="width:100%;padding:10px">
              <option value="draft" ${wiz.status === 'draft' ? 'selected' : ''}>Draft</option>
              <option value="published" ${wiz.status === 'published' ? 'selected' : ''}>Published</option>
            </select>
          </div>
          <div class="login-field" style="margin:0">
            <label>Selected Variants</label>
            <div style="padding:10px 12px;border-radius:10px;background:#f7fafc;border:1px solid #dce7ef;font-size:13px;font-weight:700">${(p.variants || []).length} CJ variants mapped</div>
          </div>
        </div>
      `;

      document.querySelectorAll('input[name="wizImgMode"]').forEach(r => r.addEventListener('change', () => {
        wiz.imageMode = r.value;
        document.getElementById('wizUploadWrap').style.display = wiz.imageMode === 'cj' ? 'none' : 'block';
      }));
      const wizFile = document.getElementById('wizCustomFileInput');
      if (wizFile) {
        wizFile.addEventListener('change', () => {
          Array.from(wizFile.files || []).forEach(file => wiz.customFiles.push({ file, previewUrl: URL.createObjectURL(file) }));
          renderWizardStep();
        });
      }

      importActions.innerHTML = `
        <button type="button" class="btn btn-ghost" id="wizBack">← Back</button>
        <button type="button" class="btn btn-primary" id="wizNext">Next: Review Summary →</button>
      `;
      document.getElementById('wizBack').addEventListener('click', () => { wiz.step = 2; renderWizardStep(); });
      document.getElementById('wizNext').addEventListener('click', () => {
        wiz.title = document.getElementById('wizTitle').value.trim();
        wiz.description = document.getElementById('wizDesc').value.trim();
        wiz.sellingPrice = document.getElementById('wizSell').value;
        wiz.status = document.getElementById('wizStatus').value;
        if (!wiz.title || parseFloat(wiz.sellingPrice) <= 0) {
          return window.adminToast('Enter a valid title and selling price.', 'error');
        }
        wiz.step = 4;
        renderWizardStep();
      });
      return;
    }

    // Step 4: Final Summary & Confirm Import
    const catLabel = SKYLO_CATEGORIES.find(c => c.key === wiz.categoryKey)?.label || wiz.categoryKey;
    const profit = parseFloat(wiz.sellingPrice) - p.supplierPrice;
    importModalTitle.innerHTML = `Step 4 of 4 — Confirm Import <span>${esc(p.pid.slice(0, 10))}</span>`;
    importModalBody.innerHTML = `
      <div class="detail-grid" style="margin-bottom:16px">
        <div><div class="detail-label">Product Name</div><div class="detail-value">${esc(wiz.title)}</div></div>
        <div><div class="detail-label">Skylo Category</div><div class="detail-value" style="color:#164e73;font-weight:700">${esc(catLabel)}</div></div>
        <div><div class="detail-label">Supplier Price</div><div class="detail-value">${window.fmtMoney(p.supplierPrice)}</div></div>
        <div><div class="detail-label">Selling Price</div><div class="detail-value" style="color:#166534;font-weight:800">${window.fmtMoney(wiz.sellingPrice)} (Est. ${window.fmtMoney(profit)})</div></div>
        <div><div class="detail-label">Image Option</div><div class="detail-value">${esc(wiz.imageMode.toUpperCase())} (${wiz.customFiles.length} custom uploaded)</div></div>
        <div><div class="detail-label">Publication Status</div><div class="detail-value" style="text-transform:uppercase;font-weight:700">${esc(wiz.status)}</div></div>
      </div>
      <p style="font-size:12.5px;color:#647789">Original CJ Product ID (<code>${esc(p.pid)}</code>) and variant IDs will be preserved for fulfillment.</p>
    `;
    importActions.innerHTML = `
      <button type="button" class="btn btn-ghost" id="wizBack">← Back</button>
      <button type="button" class="btn btn-primary" id="wizConfirm">✅ Confirm Import</button>
    `;
    document.getElementById('wizBack').addEventListener('click', () => { wiz.step = 3; renderWizardStep(); });
    document.getElementById('wizConfirm').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true; btn.textContent = '⏳ Importing…';
      try {
        const res = await callCjEdge({
          action: 'import',
          pid: p.pid,
          title: wiz.title,
          description: wiz.description,
          categoryKey: wiz.categoryKey,
          sellingPrice: parseFloat(wiz.sellingPrice),
          status: wiz.status,
        });

        // If admin uploaded custom display photos, upload to Supabase Storage and update product images (keeping CJ IDs intact!)
        if (wiz.imageMode !== 'cj' && wiz.customFiles.length > 0 && res.product?.id) {
          const uploaded = [];
          for (const item of wiz.customFiles) {
            uploaded.push(await uploadImageToStorage(item.file));
          }
          const finalImgs = wiz.imageMode === 'both' ? [...uploaded, ...(wiz.cjImages || [])] : uploaded;
          await db.from('products').update({
            images: finalImgs,
            thumbnail_url: finalImgs[0] || null,
            updated_at: new Date().toISOString(),
          }).eq('id', res.product.id);
        }

        window.adminToast(`${res.message} (${res.variantsCount || 0} variants).`, 'success');
        closeWizard();
        switchTab('catalog');
      } catch (err) {
        window.adminToast('Import failed: ' + err.message, 'error');
        btn.disabled = false; btn.textContent = '✅ Confirm Import';
      }
    });
  }

  // Init
  loadCatalog();
})();
