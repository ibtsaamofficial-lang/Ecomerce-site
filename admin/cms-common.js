/**
 * Skylo Admin — Shared CMS Helper
 * Provides:
 *  - Admin auth gate + sidebar wiring
 *  - Escape / slug / toast utilities
 *  - Secure image upload to Supabase Storage (`site-media`) with optional client-side resize optimization
 *  - Reusable Media Library Picker modal (so admins can upload once & reuse anywhere)
 */
(function (global) {
  'use strict';

  const DEFAULT_BUCKET = 'site-media';
  const MAX_DIM = 1800; // keep quality crisp while avoiding huge multi-MB uploads

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function slugify(str) {
    return String(str || '').toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function toast(msg, type = 'info') {
    let wrap = document.getElementById('toastContainer');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toastContainer';
      wrap.className = 'toast-container';
      document.body.appendChild(wrap);
    }
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => { el.classList.add('removing'); setTimeout(() => el.remove(), 300); }, 3600);
  }

  function fmtBytes(bytes) {
    const n = parseInt(bytes || 0, 10);
    if (!n) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  async function requireAdmin() {
    const session = await window.SkyloAdmin.requireAuth();
    if (!session) return null;
    window.SkyloAdmin.setupSidebar();
    document.querySelectorAll('.do-logout').forEach(btn => {
      btn.addEventListener('click', () => window.SkyloAdmin.signOut());
    });
    const mobBtn = document.getElementById('mobMenuBtn');
    const sidebar = document.getElementById('adminSidebar');
    mobBtn?.addEventListener('click', () => sidebar?.classList.toggle('open'));
    return session;
  }

  function getClient() {
    return window.SkyloAdmin.getClient();
  }

  // Read image dimensions & optionally compress large photos to WebP/JPEG
  function optimizeImage(file) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
        reject(new Error('Only JPG, JPEG, PNG, and WebP images are supported.'));
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        reject(new Error('Image is too large (max 15 MB before optimization).'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const origW = img.naturalWidth;
          const origH = img.naturalHeight;
          const needsResize = origW > MAX_DIM || origH > MAX_DIM || file.size > 1.8 * 1024 * 1024;
          if (!needsResize && file.size <= 5 * 1024 * 1024) {
            resolve({ blob: file, width: origW, height: origH, ext: file.name.split('.').pop().toLowerCase(), mime: file.type });
            return;
          }
          const scale = Math.min(1, MAX_DIM / Math.max(origW, origH));
          const w = Math.max(1, Math.round(origW * scale));
          const h = Math.max(1, Math.round(origH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const outMime = file.type === 'image/png' ? 'image/webp' : 'image/webp';
          canvas.toBlob((blob) => {
            if (!blob) {
              resolve({ blob: file, width: origW, height: origH, ext: 'jpg', mime: file.type });
              return;
            }
            resolve({ blob, width: w, height: h, ext: 'webp', mime: outMime });
          }, outMime, 0.86);
        };
        img.onerror = () => reject(new Error('Unable to read image file.'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Failed to load file.'));
      reader.readAsDataURL(file);
    });
  }

  async function uploadMediaFile(file, altText = '', folder = 'cms') {
    const db = getClient();
    const opt = await optimizeImage(file);
    const safeName = slugify(file.name.replace(/\.[^.]+$/, '')) || 'image';
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}.${opt.ext}`;

    const { error: upErr } = await db.storage.from(DEFAULT_BUCKET).upload(path, opt.blob, {
      contentType: opt.mime,
      cacheControl: '31536000',
      upsert: false,
    });
    if (upErr) {
      throw new Error(upErr.message || 'Upload failed. Make sure supabase/cms_categories_migration.sql has been run.');
    }

    const { data: pub } = db.storage.from(DEFAULT_BUCKET).getPublicUrl(path);
    const url = pub?.publicUrl || '';

    const { data: meta, error: metaErr } = await db.from('media_assets').insert({
      bucket: DEFAULT_BUCKET,
      path,
      url,
      filename: file.name,
      alt_text: String(altText || '').trim(),
      mime_type: opt.mime,
      size_bytes: opt.blob.size,
      width: opt.width,
      height: opt.height,
    }).select().single();

    if (metaErr) {
      // Non-fatal warning — file is already in storage
      return { id: null, url, path, filename: file.name, alt_text: altText, size_bytes: opt.blob.size, width: opt.width, height: opt.height };
    }
    return meta;
  }

  async function openMediaPicker(onSelect) {
    let overlay = document.getElementById('skyloMediaPickerOverlay');
    if (overlay) overlay.remove();
    overlay = document.createElement('div');
    overlay.id = 'skyloMediaPickerOverlay';
    overlay.className = 'modal-overlay open';
    overlay.style.zIndex = '1200';
    overlay.innerHTML = `
      <div class="modal-card" style="max-width:860px;width:95%">
        <div class="modal-header">
          <div>
            <div class="modal-title">Media Library — Select or Upload Image</div>
            <div style="font-size:12px;color:#647789">Choose an existing image or upload a new JPG, PNG, or WebP</div>
          </div>
          <button type="button" class="modal-close" id="mpPickerClose">&times;</button>
        </div>
        <div class="modal-body" style="max-height:70vh;overflow-y:auto">
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px">
            <input type="text" id="mpPickerSearch" placeholder="Search filename or alt text…" style="flex:1;min-width:200px;padding:9px 12px;border:1.5px solid #dce7ef;border-radius:8px;font-size:13.5px">
            <label class="btn btn-primary btn-sm" style="cursor:pointer;margin:0">
              ⬆️ Upload New Image
              <input type="file" id="mpPickerFile" accept="image/jpeg,image/jpg,image/png,image/webp" style="display:none">
            </label>
          </div>
          <div id="mpPickerGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px">
            <div style="grid-column:1/-1;text-align:center;padding:30px;color:#647789">Loading media…</div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const close = () => overlay.remove();
    overlay.querySelector('#mpPickerClose').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    const grid = overlay.querySelector('#mpPickerGrid');
    const searchInput = overlay.querySelector('#mpPickerSearch');
    let assets = [];

    function renderGrid() {
      const q = searchInput.value.trim().toLowerCase();
      const list = assets.filter(a => !q || (a.filename + ' ' + (a.alt_text || '')).toLowerCase().includes(q));
      if (!list.length) {
        grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:28px;color:#647789">No images found. Upload one using the button above.</div>`;
        return;
      }
      grid.innerHTML = list.map(a => `
        <button type="button" data-url="${esc(a.url)}" data-alt="${esc(a.alt_text || a.filename)}"
          style="border:1.5px solid #dce7ef;border-radius:10px;background:#fff;padding:6px;cursor:pointer;text-align:left;transition:border-color .15s">
          <img src="${esc(a.url)}" alt="${esc(a.alt_text || a.filename)}" style="width:100%;aspect-ratio:1/1;object-fit:contain;background:#f7fafc;border-radius:6px;display:block">
          <div style="font-size:11px;font-weight:600;color:#172b3a;margin-top:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.filename)}</div>
        </button>`).join('');
      grid.querySelectorAll('button[data-url]').forEach(btn => {
        btn.addEventListener('click', () => {
          onSelect(btn.dataset.url, btn.dataset.alt || '');
          close();
        });
      });
    }

    try {
      const { data, error } = await getClient().from('media_assets').select('*').order('created_at', { ascending: false }).limit(120);
      if (error) throw error;
      assets = data || [];
      renderGrid();
    } catch (err) {
      grid.innerHTML = `<div style="grid-column:1/-1;padding:18px;color:#991b1b;background:#fef2f2;border-radius:8px;font-size:13px">${esc(err.message || 'Could not load media_assets table. Run supabase/cms_categories_migration.sql first.')}</div>`;
    }

    searchInput.addEventListener('input', renderGrid);
    overlay.querySelector('#mpPickerFile').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        toast('Uploading image…', 'info');
        const uploaded = await uploadMediaFile(file, file.name.replace(/\.[^.]+$/, ''), 'cms');
        assets.unshift(uploaded);
        renderGrid();
        toast('Image uploaded!', 'success');
        onSelect(uploaded.url, uploaded.alt_text || uploaded.filename);
        close();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  function renderCmsSidebarNav(activeFile) {
    const links = [
      { section: 'Main' },
      { href: 'dashboard.html',       icon: '📊', label: 'Dashboard' },
      { href: 'orders.html',          icon: '🛒', label: 'Orders' },
      { section: 'Catalog' },
      { href: 'products.html',        icon: '👕', label: 'Products' },
      { href: 'categories.html',      icon: '🗂️', label: 'Categories' },
      { href: 'collections.html',     icon: '⭐', label: 'Featured Collections' },
      { section: 'Website Builder' },
      { href: 'content-manager.html', icon: '🧩', label: 'Website Content Manager' },
      { href: 'media.html',           icon: '🖼️', label: 'Media Library' },
      { section: 'System' },
      { href: 'customers.html',       icon: '👥', label: 'Customers' },
      { href: 'analytics.html',       icon: '📈', label: 'Analytics' },
      { href: 'settings.html',        icon: '⚙️', label: 'Settings' },
    ];
    const nav = document.querySelector('.sidebar-nav');
    if (!nav) return;
    nav.innerHTML = links.map(item => {
      if (item.section) return `<div class="nav-section-label">${esc(item.section)}</div>`;
      const cls = activeFile === item.href ? ' class="active"' : '';
      return `<a href="${item.href}"${cls}><span class="nav-icon">${item.icon}</span> ${esc(item.label)}</a>`;
    }).join('');
  }

  global.SkyloCMS = {
    esc,
    slugify,
    toast,
    fmtBytes,
    requireAdmin,
    getClient,
    uploadMediaFile,
    openMediaPicker,
    renderCmsSidebarNav,
  };
})(window);
