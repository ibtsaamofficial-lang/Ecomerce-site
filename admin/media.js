/**
 * Skylo Admin — Central Media Library
 */
(async function () {
  'use strict';
  SkyloCMS.renderCmsSidebarNav('media.html');
  const session = await SkyloCMS.requireAdmin();
  if (!session) return;

  const db = SkyloCMS.getClient();
  const grid = document.getElementById('mediaGrid');
  const searchInput = document.getElementById('mediaSearchInput');
  const countEl = document.getElementById('mediaCount');
  let assets = [];
  let isLoadingMedia = false;

  function render() {
    const q = searchInput.value.trim().toLowerCase();
    const list = assets.filter(a => !q || (a.filename + ' ' + (a.alt_text || '')).toLowerCase().includes(q));
    countEl.textContent = `${list.length} image${list.length === 1 ? '' : 's'}`;
    if (!assets.length) {
      grid.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:44px 20px;color:#647789">
          <div style="font-size:34px;margin-bottom:8px">🖼️</div>
          <div style="font-size:15px;font-weight:700;color:#123b5d;margin-bottom:6px">Media Library is empty</div>
          <p style="font-size:13.5px;margin-bottom:16px">No images uploaded yet. Upload JPG, PNG, or WebP photos to reuse across categories, banners, and pages.</p>
          <label class="btn btn-primary btn-sm" style="cursor:pointer;margin:0">
            ⬆️ Upload Images
            <input type="file" id="emptyMediaUploadInput" accept="image/jpeg,image/jpg,image/png,image/webp" multiple style="display:none">
          </label>
        </div>`;
      grid.querySelector('#emptyMediaUploadInput')?.addEventListener('change', (e) => handleFiles(e.target.files, e.target));
      return;
    }
    if (!list.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:38px 20px;color:#647789">No images match "<strong>${SkyloCMS.esc(searchInput.value.trim())}</strong>".</div>`;
      return;
    }
    grid.innerHTML = list.map(a => `
      <div style="border:1px solid #dce7ef;border-radius:12px;background:#fff;overflow:hidden;display:flex;flex-direction:column">
        <div style="aspect-ratio:1/1;background:#f7fafc;display:flex;align-items:center;justify-content:center;padding:8px">
          <img src="${SkyloCMS.esc(a.url)}" alt="${SkyloCMS.esc(a.alt_text || a.filename)}" loading="lazy" style="max-width:100%;max-height:100%;object-fit:contain">
        </div>
        <div style="padding:10px 12px;display:flex;flex-direction:column;gap:6px;flex:1">
          <div style="font-size:12.5px;font-weight:700;color:#172b3a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${SkyloCMS.esc(a.filename)}">${SkyloCMS.esc(a.filename)}</div>
          <div style="font-size:11px;color:#647789">${a.width && a.height ? `${a.width}×${a.height}px · ` : ''}${SkyloCMS.fmtBytes(a.size_bytes)}</div>
          <input type="text" data-alt-id="${a.id}" value="${SkyloCMS.esc(a.alt_text || '')}" placeholder="Alt text…" style="padding:6px 8px;border:1px solid #dce7ef;border-radius:6px;font-size:12px">
          <div style="display:flex;gap:6px;margin-top:auto;padding-top:4px">
            <button type="button" class="btn btn-info btn-sm" style="flex:1;justify-content:center" data-copy="${SkyloCMS.esc(a.url)}">Copy URL</button>
            <button type="button" class="btn btn-danger btn-sm" data-del="${a.id}" data-path="${SkyloCMS.esc(a.path)}" data-bucket="${SkyloCMS.esc(a.bucket || 'site-media')}">🗑️</button>
          </div>
        </div>
      </div>`).join('');

    grid.querySelectorAll('[data-copy]').forEach(btn => {
      btn.addEventListener('click', () => {
        navigator.clipboard?.writeText(btn.dataset.copy);
        SkyloCMS.toast('Image URL copied!', 'success');
      });
    });

    grid.querySelectorAll('[data-alt-id]').forEach(input => {
      input.addEventListener('change', async () => {
        const { error } = await db.from('media_assets').update({ alt_text: input.value.trim() }).eq('id', input.dataset.altId);
        if (error) SkyloCMS.toast(error.message, 'error');
        else SkyloCMS.toast('Alt text updated.', 'success');
      });
    });

    grid.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this image from the Media Library? Any page using this URL will stop showing it.')) return;
        await db.storage.from(btn.dataset.bucket).remove([btn.dataset.path]);
        const { error } = await db.from('media_assets').delete().eq('id', btn.dataset.del);
        if (error) { SkyloCMS.toast(error.message, 'error'); return; }
        assets = assets.filter(x => x.id !== btn.dataset.del);
        render();
        SkyloCMS.toast('Image deleted.', 'success');
      });
    });
  }

  async function handleFiles(fileList, inputEl) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let ok = 0;
    for (const file of files) {
      try {
        const asset = await SkyloCMS.uploadMediaFile(file, file.name.replace(/\.[^.]+$/, ''), 'library');
        assets.unshift(asset);
        ok++;
      } catch (err) {
        SkyloCMS.toast(`${file.name}: ${err.message}`, 'error');
      }
    }
    if (ok) SkyloCMS.toast(`Uploaded ${ok} image${ok === 1 ? '' : 's'}!`, 'success');
    if (inputEl) inputEl.value = '';
    render();
  }

  async function loadMedia() {
    if (isLoadingMedia) return;
    isLoadingMedia = true;
    const refreshBtn = document.getElementById('refreshMediaBtn');
    if (refreshBtn) refreshBtn.disabled = true;
    grid.innerHTML = `<div class="loading-state" style="grid-column:1/-1"><div class="spinner"></div><span>Loading media library…</span></div>`;

    try {
      const { data, error } = await SkyloCMS.withTimeout(
        db.from('media_assets').select('*').order('created_at', { ascending: false }).limit(200),
        12000,
        'Loading media library'
      );
      if (error) throw error;
      assets = Array.isArray(data) ? data : [];
      render();
    } catch (err) {
      countEl.textContent = 'Error';
      grid.innerHTML = SkyloCMS.renderErrorBox(err, 'media_assets', 'retryMediaBtn');
      grid.querySelector('#retryMediaBtn')?.addEventListener('click', loadMedia);
    } finally {
      isLoadingMedia = false;
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  document.getElementById('mediaUploadInput').addEventListener('change', (e) => handleFiles(e.target.files, e.target));

  searchInput.addEventListener('input', render);
  document.getElementById('refreshMediaBtn').addEventListener('click', loadMedia);
  loadMedia();
})();
