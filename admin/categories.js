/**
 * Skylo Admin — Category Management
 */
(async function () {
  'use strict';
  SkyloCMS.renderCmsSidebarNav('categories.html');
  const session = await SkyloCMS.requireAdmin();
  if (!session) return;

  const db = SkyloCMS.getClient();
  let categories = [];

  const wrap = document.getElementById('catsTableWrap');
  const totalEl = document.getElementById('catTotal');
  const modal = document.getElementById('catModal');
  const form = document.getElementById('catForm');

  const cfId = document.getElementById('cfId');
  const cfName = document.getElementById('cfName');
  const cfSlug = document.getElementById('cfSlug');
  const cfDesc = document.getElementById('cfDesc');
  const cfIcon = document.getElementById('cfIcon');
  const cfOrder = document.getElementById('cfOrder');
  const cfImageUrl = document.getElementById('cfImageUrl');
  const cfClearImgBtn = document.getElementById('cfClearImgBtn');
  const cfActive = document.getElementById('cfActive');
  const cfShowHome = document.getElementById('cfShowHome');
  const cfPreview = document.getElementById('cfPreview');

  function updatePreview() {
    const img = cfImageUrl.value.trim();
    const name = cfName.value.trim() || 'Category Name';
    const desc = cfDesc.value.trim() || 'Short category description.';
    const icon = cfIcon.value.trim() || '🛍️';
    cfClearImgBtn.style.display = img ? 'inline-flex' : 'none';
    cfPreview.innerHTML = `
      ${img
        ? `<img src="${SkyloCMS.esc(img)}" alt="${SkyloCMS.esc(name)}" style="width:100%;aspect-ratio:4/3;object-fit:cover;display:block">`
        : `<div style="width:100%;aspect-ratio:4/3;background:#eaf4fa;display:flex;align-items:center;justify-content:center;font-size:44px">${SkyloCMS.esc(icon)}</div>`}
      <div style="padding:12px 14px">
        <div style="font-size:15px;font-weight:800;color:#123b5d">${SkyloCMS.esc(name)}</div>
        <div style="font-size:12.5px;color:#647789;margin-top:3px">${SkyloCMS.esc(desc)}</div>
      </div>`;
  }

  function openModal(cat = null) {
    document.getElementById('catModalTitle').textContent = cat ? 'Edit Category' : 'Add Category';
    cfId.value = cat?.id || '';
    cfName.value = cat?.name || '';
    cfSlug.value = cat?.slug || '';
    cfDesc.value = cat?.description || '';
    cfIcon.value = cat?.icon || '🛍️';
    cfOrder.value = cat?.sort_order ?? (categories.length + 1);
    cfImageUrl.value = cat?.image_url || '';
    cfActive.checked = cat ? cat.is_active !== false : true;
    cfShowHome.checked = cat ? cat.show_on_home !== false : true;
    updatePreview();
    modal.classList.add('open');
  }

  function closeModal() { modal.classList.remove('open'); }

  async function loadCategories() {
    wrap.innerHTML = `<div class="loading-state"><div class="spinner"></div><span>Loading categories…</span></div>`;
    try {
      const { data, error } = await SkyloCMS.withTimeout(
        db.from('categories').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
        12000,
        'Loading categories'
      );
      if (error) throw error;
      categories = Array.isArray(data) ? data : [];
      totalEl.textContent = categories.length;
      if (!categories.length) {
        wrap.innerHTML = `<div style="padding:40px;text-align:center;color:#647789">No categories yet. Click <strong>+ Add Category</strong> to create one.</div>`;
        return;
      }
    } catch (err) {
      wrap.innerHTML = `<div style="padding:0 16px 16px">${SkyloCMS.renderErrorBox(err, 'categories', 'retryCatsBtn')}</div>`;
      wrap.querySelector('#retryCatsBtn')?.addEventListener('click', loadCategories);
      return;
    }
    wrap.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Order</th><th>Category</th><th>Slug</th><th>Homepage</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${categories.map((c, idx) => `
              <tr>
                <td>
                  <div class="action-group" style="flex-wrap:nowrap">
                    <button type="button" class="btn btn-ghost btn-sm" data-move="up" data-id="${c.id}" ${idx === 0 ? 'disabled' : ''} aria-label="Move up">↑</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-move="down" data-id="${c.id}" ${idx === categories.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
                  </div>
                </td>
                <td>
                  <div style="display:flex;align-items:center;gap:12px">
                    ${c.image_url
                      ? `<img src="${SkyloCMS.esc(c.image_url)}" alt="" style="width:48px;height:48px;border-radius:8px;object-fit:cover;border:1px solid #dce7ef">`
                      : `<div style="width:48px;height:48px;border-radius:8px;background:#eaf4fa;display:flex;align-items:center;justify-content:center;font-size:22px">${SkyloCMS.esc(c.icon || '🛍️')}</div>`}
                    <div>
                      <div class="customer-name">${SkyloCMS.esc(c.name)}</div>
                      <div class="customer-sub">${SkyloCMS.esc(c.description || '')}</div>
                    </div>
                  </div>
                </td>
                <td><span class="order-id-code">/category/${SkyloCMS.esc(c.slug)}</span></td>
                <td>${c.show_on_home ? '<span class="badge badge-confirmed">Shown</span>' : '<span class="badge" style="background:#f1f5f9;color:#647789;border-color:#dce7ef">Hidden</span>'}</td>
                <td>${c.is_active ? '<span class="badge badge-delivered">Active</span>' : '<span class="badge badge-cancelled">Disabled</span>'}</td>
                <td>
                  <div class="action-group">
                    <button type="button" class="btn btn-info btn-sm" data-edit="${c.id}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del="${c.id}" data-name="${SkyloCMS.esc(c.name)}">Delete</button>
                  </div>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;

    wrap.querySelectorAll('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => openModal(categories.find(x => x.id === btn.dataset.edit)));
    });
    wrap.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm(`Delete category "${btn.dataset.name}"? Existing products will keep their product records.`)) return;
        const { error } = await db.from('categories').delete().eq('id', btn.dataset.del);
        if (error) { SkyloCMS.toast(error.message, 'error'); return; }
        SkyloCMS.toast('Category deleted.', 'success');
        loadCategories();
      });
    });
    wrap.querySelectorAll('[data-move]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const idx = categories.findIndex(x => x.id === btn.dataset.id);
        const swapIdx = btn.dataset.move === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swapIdx < 0 || swapIdx >= categories.length) return;
        const a = categories[idx], b = categories[swapIdx];
        await Promise.all([
          db.from('categories').update({ sort_order: b.sort_order ?? swapIdx }).eq('id', a.id),
          db.from('categories').update({ sort_order: a.sort_order ?? idx }).eq('id', b.id),
        ]);
        loadCategories();
      });
    });
  }

  // Events
  document.getElementById('newCatBtn').addEventListener('click', () => openModal(null));
  document.getElementById('refreshCatsBtn').addEventListener('click', loadCategories);
  document.getElementById('catModalClose').addEventListener('click', closeModal);
  document.getElementById('cfCancelBtn').addEventListener('click', closeModal);
  cfName.addEventListener('input', () => {
    if (!cfId.value) cfSlug.value = SkyloCMS.slugify(cfName.value);
    updatePreview();
  });
  [cfDesc, cfIcon].forEach(el => el.addEventListener('input', updatePreview));

  document.getElementById('cfImageFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      SkyloCMS.toast('Uploading category image…', 'info');
      const asset = await SkyloCMS.uploadMediaFile(file, cfName.value || file.name, 'categories');
      cfImageUrl.value = asset.url;
      updatePreview();
      SkyloCMS.toast('Category image uploaded!', 'success');
    } catch (err) {
      SkyloCMS.toast(err.message, 'error');
    }
    e.target.value = '';
  });

  document.getElementById('cfPickMediaBtn').addEventListener('click', () => {
    SkyloCMS.openMediaPicker((url) => {
      cfImageUrl.value = url;
      updatePreview();
    });
  });

  cfClearImgBtn.addEventListener('click', () => {
    cfImageUrl.value = '';
    updatePreview();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = cfName.value.trim();
    const slug = SkyloCMS.slugify(cfSlug.value || name);
    if (!name || !slug) { SkyloCMS.toast('Category name and slug are required.', 'error'); return; }

    const payload = {
      name,
      slug,
      description: cfDesc.value.trim(),
      icon: cfIcon.value.trim() || '🛍️',
      sort_order: parseInt(cfOrder.value || '0', 10),
      image_url: cfImageUrl.value.trim() || null,
      is_active: cfActive.checked,
      show_on_home: cfShowHome.checked,
      updated_at: new Date().toISOString(),
    };

    const btn = document.getElementById('cfSaveBtn');
    btn.disabled = true;
    const { error } = cfId.value
      ? await db.from('categories').update(payload).eq('id', cfId.value)
      : await db.from('categories').insert(payload);
    btn.disabled = false;

    if (error) { SkyloCMS.toast(error.message, 'error'); return; }
    SkyloCMS.toast(cfId.value ? 'Category updated!' : 'Category created!', 'success');
    closeModal();
    loadCategories();
  });

  loadCategories();
})();
