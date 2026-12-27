/**
 * Skylo Admin — Featured Collections & Featured Products Manager
 */
(async function () {
  'use strict';
  SkyloCMS.renderCmsSidebarNav('collections.html');
  const session = await SkyloCMS.requireAdmin();
  if (!session) return;

  const db = SkyloCMS.getClient();
  const homeCatsWrap = document.getElementById('homeCatsWrap');
  const collectionSelect = document.getElementById('collectionSelect');
  const assignedList = document.getElementById('assignedList');
  const assignedCount = document.getElementById('assignedCount');
  const availableList = document.getElementById('availableList');
  const prodSearchInput = document.getElementById('prodSearchInput');

  let categories = [];
  let allProducts = [];
  let featuredRows = [];

  async function loadHomeCategories() {
    try {
      const { data, error } = await SkyloCMS.withTimeout(
        db.from('categories').select('*').order('sort_order', { ascending: true }),
        12000,
        'Loading categories'
      );
      if (error) throw error;
      categories = Array.isArray(data) ? data : [];
    } catch (err) {
      homeCatsWrap.innerHTML = SkyloCMS.renderErrorBox(err, 'categories', 'retryHomeCatsBtn');
      homeCatsWrap.querySelector('#retryHomeCatsBtn')?.addEventListener('click', loadHomeCategories);
      return;
    }
    if (!categories.length) {
      homeCatsWrap.innerHTML = `<div style="color:#647789;font-size:13.5px">No categories found.</div>`;
      return;
    }
    homeCatsWrap.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px">
        ${categories.map((c, idx) => `
          <div style="border:1.5px solid ${c.show_on_home ? '#164e73' : '#dce7ef'};border-radius:12px;overflow:hidden;background:#fff;opacity:${c.show_on_home ? '1' : '0.68'}">
            ${c.image_url
              ? `<img src="${SkyloCMS.esc(c.image_url)}" alt="" style="width:100%;aspect-ratio:4/3;object-fit:cover;display:block">`
              : `<div style="width:100%;aspect-ratio:4/3;background:#eaf4fa;display:flex;align-items:center;justify-content:center;font-size:38px">${SkyloCMS.esc(c.icon || '🛍️')}</div>`}
            <div style="padding:12px">
              <div style="font-size:14.5px;font-weight:800;color:#123b5d">${SkyloCMS.esc(c.name)}</div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:10px">
                <button type="button" class="btn ${c.show_on_home ? 'btn-success' : 'btn-ghost'} btn-sm" data-toggle-home="${c.id}">${c.show_on_home ? '✓ Shown' : 'Hidden'}</button>
                <div style="display:flex;gap:4px">
                  <button type="button" class="btn btn-ghost btn-sm" data-cmove="up" data-id="${c.id}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-cmove="down" data-id="${c.id}" ${idx === categories.length - 1 ? 'disabled' : ''}>↓</button>
                </div>
              </div>
            </div>
          </div>`).join('')}
      </div>`;

    homeCatsWrap.querySelectorAll('[data-toggle-home]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const c = categories.find(x => x.id === btn.dataset.toggleHome);
        if (!c) return;
        const { error } = await db.from('categories').update({ show_on_home: !c.show_on_home }).eq('id', c.id);
        if (error) { SkyloCMS.toast(error.message, 'error'); return; }
        SkyloCMS.toast(!c.show_on_home ? `"${c.name}" shown on homepage.` : `"${c.name}" hidden from homepage.`, 'success');
        loadHomeCategories();
      });
    });

    homeCatsWrap.querySelectorAll('[data-cmove]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const idx = categories.findIndex(x => x.id === btn.dataset.id);
        const swap = btn.dataset.cmove === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swap < 0 || swap >= categories.length) return;
        const a = categories[idx], b = categories[swap];
        await Promise.all([
          db.from('categories').update({ sort_order: b.sort_order ?? swap }).eq('id', a.id),
          db.from('categories').update({ sort_order: a.sort_order ?? idx }).eq('id', b.id),
        ]);
        loadHomeCategories();
      });
    });
  }

  function renderFeatured() {
    const colKey = collectionSelect.value;
    const assigned = featuredRows.filter(r => r.collection_key === colKey).sort((a, b) => a.sort_order - b.sort_order);
    const assignedIds = new Set(assigned.map(r => r.product_id));
    assignedCount.textContent = assigned.length;

    if (!assigned.length) {
      assignedList.innerHTML = `<div style="padding:18px;background:#f7fafc;border:1px dashed #dce7ef;border-radius:10px;color:#647789;font-size:13px">No products assigned yet. Add real products from the right panel.</div>`;
    } else {
      assignedList.innerHTML = assigned.map((row, idx) => {
        const p = allProducts.find(x => x.id === row.product_id);
        if (!p) return '';
        const img = (Array.isArray(p.images) && p.images[0]) || p.thumbnail_url || '';
        return `
          <div style="display:flex;align-items:center;gap:10px;padding:10px;border:1px solid #dce7ef;border-radius:10px;background:#fff">
            ${img ? `<img src="${SkyloCMS.esc(img)}" alt="" style="width:44px;height:44px;border-radius:6px;object-fit:contain;background:#f7fafc">` : `<div style="width:44px;height:44px;border-radius:6px;background:#eaf4fa;display:flex;align-items:center;justify-content:center">🛍️</div>`}
            <div style="flex:1;min-width:0">
              <div style="font-size:13px;font-weight:700;color:#172b3a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${SkyloCMS.esc(p.title)}</div>
              <div style="font-size:11.5px;color:#164e73;font-weight:700">$${parseFloat(p.selling_price || 0).toFixed(2)}</div>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-pmove="up" data-row="${row.id}" ${idx === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="btn btn-ghost btn-sm" data-pmove="down" data-row="${row.id}" ${idx === assigned.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="btn btn-danger btn-sm" data-remove="${row.id}">✕</button>
          </div>`;
      }).join('');
    }

    const q = prodSearchInput.value.trim().toLowerCase();
    const avail = allProducts.filter(p => !assignedIds.has(p.id) && (!q || (p.title + ' ' + (p.sku || '')).toLowerCase().includes(q)));
    if (!avail.length) {
      availableList.innerHTML = `<div style="padding:18px;color:#647789;font-size:13px">No matching products available.</div>`;
    } else {
      availableList.innerHTML = avail.slice(0, 40).map(p => {
        const img = (Array.isArray(p.images) && p.images[0]) || p.thumbnail_url || '';
        return `
          <div style="display:flex;align-items:center;gap:10px;padding:10px;border:1px solid #dce7ef;border-radius:10px;background:#f7fafc">
            ${img ? `<img src="${SkyloCMS.esc(img)}" alt="" style="width:40px;height:40px;border-radius:6px;object-fit:contain;background:#fff">` : `<div style="width:40px;height:40px;border-radius:6px;background:#eaf4fa;display:flex;align-items:center;justify-content:center">🛍️</div>`}
            <div style="flex:1;min-width:0">
              <div style="font-size:13px;font-weight:700;color:#172b3a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${SkyloCMS.esc(p.title)}</div>
              <div style="font-size:11.5px;color:#647789">$${parseFloat(p.selling_price || 0).toFixed(2)} · ${SkyloCMS.esc(p.status)}</div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-add="${p.id}">+ Add</button>
          </div>`;
      }).join('');
    }

    assignedList.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const { error } = await db.from('featured_products').delete().eq('id', btn.dataset.remove);
        if (error) { SkyloCMS.toast(error.message, 'error'); return; }
        featuredRows = featuredRows.filter(r => r.id !== btn.dataset.remove);
        renderFeatured();
        SkyloCMS.toast('Removed from section.', 'success');
      });
    });

    assignedList.querySelectorAll('[data-pmove]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const idx = assigned.findIndex(r => r.id === btn.dataset.row);
        const swap = btn.dataset.pmove === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swap < 0 || swap >= assigned.length) return;
        const a = assigned[idx], b = assigned[swap];
        await Promise.all([
          db.from('featured_products').update({ sort_order: b.sort_order }).eq('id', a.id),
          db.from('featured_products').update({ sort_order: a.sort_order }).eq('id', b.id),
        ]);
        const tmp = a.sort_order; a.sort_order = b.sort_order; b.sort_order = tmp;
        renderFeatured();
      });
    });

    availableList.querySelectorAll('[data-add]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const nextOrder = assigned.length ? Math.max(...assigned.map(r => r.sort_order)) + 1 : 1;
        const { data, error } = await db.from('featured_products').insert({
          collection_key: colKey,
          product_id: btn.dataset.add,
          sort_order: nextOrder,
        }).select().single();
        if (error) { SkyloCMS.toast(error.message, 'error'); return; }
        featuredRows.push(data);
        renderFeatured();
        SkyloCMS.toast('Product added to section!', 'success');
      });
    });
  }

  async function loadProductsAndFeatured() {
    try {
      const [pRes, fRes] = await SkyloCMS.withTimeout(
        Promise.all([
          db.from('products').select('id,title,sku,selling_price,images,thumbnail_url,status').order('created_at', { ascending: false }),
          db.from('featured_products').select('*').order('sort_order', { ascending: true }),
        ]),
        12000,
        'Loading featured products'
      );
      allProducts = pRes.data || [];
      if (fRes.error) throw fRes.error;
      featuredRows = Array.isArray(fRes.data) ? fRes.data : [];
      renderFeatured();
    } catch (err) {
      assignedList.innerHTML = SkyloCMS.renderErrorBox(err, 'featured_products', 'retryFeaturedBtn');
      assignedList.querySelector('#retryFeaturedBtn')?.addEventListener('click', loadProductsAndFeatured);
    }
  }

  collectionSelect.addEventListener('change', renderFeatured);
  prodSearchInput.addEventListener('input', renderFeatured);

  await Promise.all([loadHomeCategories(), loadProductsAndFeatured()]);
})();
