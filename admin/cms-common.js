/**
 * Skylo Admin — Shared CMS Helper
 * Correctly wired to admin/auth.js exports:
 *   - window.requireAdmin()
 *   - window._db
 *   - window.adminLogout()
 *   - window.adminToast()
 *
 * Includes timeout guards, clear error classification, and reusable Media Picker.
 */
(function (global) {
  'use strict';

  const DEFAULT_BUCKET = 'site-media';
  const MAX_DIM = 1800;
  const REQUEST_TIMEOUT_MS = 12000;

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
    if (typeof window.adminToast === 'function') {
      window.adminToast(esc(msg), type);
      return;
    }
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

  function getClient() {
    if (!window._db) {
      throw new Error('Supabase client is not initialized. Please check admin/auth.js.');
    }
    return window._db;
  }

  async function requireAdmin() {
    if (typeof window.requireAdmin !== 'function') {
      console.error('[SkyloCMS] window.requireAdmin is missing — verify auth.js is loaded before cms-common.js.');
      return null;
    }
    const session = await window.requireAdmin();
    if (!session) return null;

    // Ensure logout buttons added dynamically are wired
    document.querySelectorAll('.do-logout').forEach(btn => {
      if (!btn.dataset.logoutBound && typeof window.adminLogout === 'function') {
        btn.dataset.logoutBound = '1';
        btn.addEventListener('click', window.adminLogout);
      }
    });
    return session;
  }

  function withTimeout(promise, ms = REQUEST_TIMEOUT_MS, label = 'Request') {
    let timer;
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(`${label} timed out after ${Math.round(ms / 1000)} seconds. Please check your connection and retry.`);
        err.code = 'TIMEOUT';
        reject(err);
      }, ms);
    });
    return Promise.race([Promise.resolve(promise), timeoutPromise]).finally(() => clearTimeout(timer));
  }

  function classifyError(err, resourceLabel = 'data') {
    const msg = String(err?.message || err || 'Unknown error');
    const code = String(err?.code || '');
    if (code === 'TIMEOUT') {
      return {
        kind: 'timeout',
        title: 'Request Timed Out',
        detail: msg,
      };
    }
    if (code === 'PGRST205' || code === '42P01' || /could not find the table|relation .* does not exist/i.test(msg)) {
      return {
        kind: 'missing_table',
        title: `Database Table Missing (${resourceLabel})`,
        detail: `${msg}. Run supabase/cms_categories_migration.sql once in your Supabase SQL Editor, then click Retry.`,
      };
    }
    if (/bucket not found|no such bucket/i.test(msg)) {
      return {
        kind: 'missing_bucket',
        title: 'Storage Bucket Not Found',
        detail: `${msg}. Ensure the "${DEFAULT_BUCKET}" bucket exists in Supabase Storage (created by supabase/cms_categories_migration.sql).`,
      };
    }
    if (code === '42501' || /permission denied|row-level security|not authorized|jwt expired|invalid jwt/i.test(msg)) {
      return {
        kind: 'permission',
        title: 'Permission Denied',
        detail: `${msg}. Confirm your account is listed in public.admin_users and try signing in again.`,
      };
    }
    if (/failed to fetch|networkerror|load failed/i.test(msg)) {
      return {
        kind: 'network',
        title: 'Network Error',
        detail: 'Unable to reach Supabase right now. Check your internet connection and click Retry.',
      };
    }
    return {
      kind: 'error',
      title: `Failed to Load ${resourceLabel}`,
      detail: msg,
    };
  }

  function renderErrorBox(err, resourceLabel, retryBtnId) {
    const info = classifyError(err, resourceLabel);
    console.error(`[SkyloCMS] ${info.title}:`, err);
    return `
      <div style="grid-column:1/-1;margin:12px 0;padding:20px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:13.5px;line-height:1.55">
        <div style="font-size:15px;font-weight:800;margin-bottom:6px">⚠️ ${esc(info.title)}</div>
        <div style="margin-bottom:14px">${esc(info.detail)}</div>
        <button type="button" class="btn btn-danger btn-sm" id="${esc(retryBtnId)}">🔄 Retry</button>
      </div>`;
  }

  // Read image dimensions & optionally compress large photos to WebP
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
            resolve({ blob: file, width: origW, height: origH, ext: (file.name.split('.').pop() || 'jpg').toLowerCase(), mime: file.type });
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
          const outMime = 'image/webp';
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

    const { error: upErr } = await withTimeout(
      db.storage.from(DEFAULT_BUCKET).upload(path, opt.blob, {
        contentType: opt.mime,
        cacheControl: '31536000',
        upsert: false,
      }),
      25000,
      'Image upload'
    );
    if (upErr) {
      const info = classifyError(upErr, 'Storage Upload');
      throw new Error(info.detail);
    }

    const { data: pub } = db.storage.from(DEFAULT_BUCKET).getPublicUrl(path);
    const url = pub?.publicUrl || '';

    const { data: meta, error: metaErr } = await withTimeout(
      db.from('media_assets').insert({
        bucket: DEFAULT_BUCKET,
        path,
        url,
        filename: file.name,
        alt_text: String(altText || '').trim(),
        mime_type: opt.mime,
        size_bytes: opt.blob.size,
        width: opt.width,
        height: opt.height,
      }).select().single(),
      REQUEST_TIMEOUT_MS,
      'Saving media metadata'
    );

    if (metaErr) {
      console.warn('[SkyloCMS] Storage upload succeeded, metadata insert failed:', metaErr);
      return { id: null, url, path, bucket: DEFAULT_BUCKET, filename: file.name, alt_text: altText, size_bytes: opt.blob.size, width: opt.width, height: opt.height };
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

    async function loadPicker() {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:30px;color:#647789">Loading media…</div>`;
      try {
        const { data, error } = await withTimeout(
          getClient().from('media_assets').select('*').order('created_at', { ascending: false }).limit(120),
          REQUEST_TIMEOUT_MS,
          'Media Library'
        );
        if (error) throw error;
        assets = Array.isArray(data) ? data : [];
        renderGrid();
      } catch (err) {
        grid.innerHTML = renderErrorBox(err, 'media_assets', 'mpPickerRetryBtn');
        grid.querySelector('#mpPickerRetryBtn')?.addEventListener('click', loadPicker);
      }
    }

    loadPicker();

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
    withTimeout,
    classifyError,
    renderErrorBox,
    uploadMediaFile,
    openMediaPicker,
    renderCmsSidebarNav,
  };
})(window);
