/**
 * Skylo Admin — Website Content Manager (Page Builder)
 */
(async function () {
  'use strict';
  SkyloCMS.renderCmsSidebarNav('content-manager.html');
  const session = await SkyloCMS.requireAdmin();
  if (!session) return;

  const db = SkyloCMS.getClient();
  const pageSelect = document.getElementById('pageSelect');
  const openLivePageBtn = document.getElementById('openLivePageBtn');
  const wrap = document.getElementById('sectionsListWrap');
  const modal = document.getElementById('sectionModal');
  const previewFrame = document.getElementById('sfPreviewFrame');

  const TYPE_LABELS = {
    image_banner: 'Image Banner',
    image_with_text: 'Image with Text',
    featured_product_grid: 'Featured Product Grid',
    featured_collections: 'Featured Collections',
    product_carousel: 'Product Carousel',
    category_grid: 'Category Grid',
    promotional_image: 'Promotional Image',
    two_column_image_text: 'Two-Column Image & Text',
    full_width_image: 'Full-Width Image',
    custom_heading: 'Custom Heading & Description',
  };

  let sections = [];
  let previewMode = 'desktop';
  let isLoadingSections = false;

  const f = (id) => document.getElementById(id);

  function pagePath(key) {
    return key === 'home' ? '/' : '/' + key;
  }

  function updatePreview() {
    const img = (previewMode === 'mobile' && f('sfMobImgUrl').value.trim()) || f('sfImgUrl').value.trim();
    const title = f('sfTitle').value.trim() || 'Section Title';
    const sub = f('sfSubtitle').value.trim();
    const desc = f('sfDesc').value.trim();
    const btnText = f('sfBtnText').value.trim();
    const bg = f('sfBg').value || '#FFFFFF';
    const align = f('sfAlign').value || 'left';
    const pos = f('sfImgPos').value || 'right';
    const type = f('sfType').value;

    f('sfClearImgBtn').style.display = f('sfImgUrl').value ? 'inline-flex' : 'none';
    f('sfClearMobImgBtn').style.display = f('sfMobImgUrl').value ? 'inline-flex' : 'none';
    previewFrame.style.maxWidth = previewMode === 'mobile' ? '375px' : '100%';

    if (type === 'full_width_image' || type === 'promotional_image') {
      previewFrame.innerHTML = img
        ? `<img src="${SkyloCMS.esc(img)}" alt="" style="width:100%;max-height:320px;object-fit:contain;background:${SkyloCMS.esc(bg)};display:block">`
        : `<div style="padding:48px 20px;text-align:center;background:#eaf4fa;color:#164e73;font-weight:700">Upload an image to preview this banner</div>`;
      return;
    }

    const mediaHtml = img ? `<img src="${SkyloCMS.esc(img)}" alt="" style="width:100%;max-height:240px;object-fit:cover;border-radius:10px;display:block">` : '';
    const textHtml = `
      <div style="text-align:${SkyloCMS.esc(align)}">
        ${sub ? `<div style="font-size:11px;font-weight:800;color:#164e73;text-transform:uppercase;letter-spacing:.7px;margin-bottom:6px">${SkyloCMS.esc(sub)}</div>` : ''}
        <div style="font-size:20px;font-weight:800;color:#123b5d;margin-bottom:6px">${SkyloCMS.esc(title)}</div>
        ${desc ? `<div style="font-size:13.5px;color:#647789;margin-bottom:12px">${SkyloCMS.esc(desc)}</div>` : ''}
        ${btnText ? `<span style="display:inline-block;padding:8px 16px;border-radius:8px;background:#164e73;color:#fff;font-size:13px;font-weight:700">${SkyloCMS.esc(btnText)}</span>` : ''}
      </div>`;

    if (previewMode === 'mobile' || pos === 'top' || !img) {
      previewFrame.innerHTML = `<div style="padding:20px;background:${SkyloCMS.esc(bg)};display:grid;gap:14px">${mediaHtml}${textHtml}</div>`;
    } else if (pos === 'background') {
      previewFrame.innerHTML = `<div style="position:relative;padding:40px 24px;background:url('${SkyloCMS.esc(img)}') center/cover no-repeat"><div style="position:absolute;inset:0;background:rgba(255,255,255,0.82)"></div><div style="position:relative">${textHtml}</div></div>`;
    } else {
      previewFrame.innerHTML = `<div style="padding:24px;background:${SkyloCMS.esc(bg)};display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:center">${pos === 'left' ? mediaHtml + textHtml : textHtml + mediaHtml}</div>`;
    }
  }

  function openModal(sec = null) {
    f('sectionModalTitle').textContent = sec ? 'Edit Page Section' : 'Add Page Section';
    f('sfId').value = sec?.id || '';
    f('sfType').value = sec?.section_type || 'image_banner';
    f('sfOrder').value = sec?.sort_order ?? (sections.length + 1);
    f('sfTitle').value = sec?.title || '';
    f('sfSubtitle').value = sec?.subtitle || '';
    f('sfDesc').value = sec?.description || '';
    f('sfBtnText').value = sec?.button_text || '';
    f('sfBtnUrl').value = sec?.button_url || '';
    f('sfImgUrl').value = sec?.image_url || '';
    f('sfMobImgUrl').value = sec?.mobile_image_url || '';
    f('sfBg').value = sec?.bg_color || '#FFFFFF';
    f('sfAlign').value = sec?.text_align || 'left';
    f('sfImgPos').value = sec?.image_position || 'right';
    f('sfCollection').value = sec?.config?.collection_key || 'new_arrivals';
    f('sfVisible').checked = sec ? sec.is_visible !== false : true;
    updatePreview();
    modal.classList.add('open');
  }

  function closeModal() { modal.classList.remove('open'); }

  async function saveSection(status) {
    const payload = {
      page_key: pageSelect.value,
      section_type: f('sfType').value,
      title: f('sfTitle').value.trim(),
      subtitle: f('sfSubtitle').value.trim(),
      description: f('sfDesc').value.trim(),
      image_url: f('sfImgUrl').value.trim() || null,
      mobile_image_url: f('sfMobImgUrl').value.trim() || null,
      button_text: f('sfBtnText').value.trim(),
      button_url: f('sfBtnUrl').value.trim(),
      bg_color: f('sfBg').value || '#FFFFFF',
      text_align: f('sfAlign').value || 'left',
      image_position: f('sfImgPos').value || 'right',
      config: { collection_key: f('sfCollection').value },
      sort_order: parseInt(f('sfOrder').value || '0', 10),
      status,
      is_visible: f('sfVisible').checked,
      updated_at: new Date().toISOString(),
    };
    const id = f('sfId').value;
    const { error } = id
      ? await db.from('page_sections').update(payload).eq('id', id)
      : await db.from('page_sections').insert(payload);
    if (error) { SkyloCMS.toast(error.message, 'error'); return; }
    SkyloCMS.toast(status === 'published' ? 'Section published live!' : 'Draft saved.', 'success');
    closeModal();
    loadSections();
  }

  async function loadSections() {
    if (isLoadingSections) return;
    isLoadingSections = true;
    const refreshBtn = f('refreshSectionsBtn');
    if (refreshBtn) refreshBtn.disabled = true;
    openLivePageBtn.href = pagePath(pageSelect.value);
    wrap.innerHTML = `<div class="loading-state"><div class="spinner"></div><span>Loading page sections…</span></div>`;

    try {
      const { data, error } = await SkyloCMS.withTimeout(
        db.from('page_sections')
          .select('*')
          .eq('page_key', pageSelect.value)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        12000,
        'Loading page sections'
      );
      if (error) throw error;

      sections = Array.isArray(data) ? data : [];
      if (!sections.length) {
        wrap.innerHTML = `
          <div style="text-align:center;padding:42px 20px;color:#647789">
            <div style="font-size:34px;margin-bottom:8px">🧩</div>
            <div style="font-size:15px;font-weight:700;color:#123b5d;margin-bottom:6px">No sections added yet</div>
            <p style="font-size:13.5px;margin-bottom:16px">No sections added yet. Click Add Section to create your first section.</p>
            <button type="button" class="btn btn-primary btn-sm" id="emptyAddSectionBtn">+ Add Section</button>
          </div>`;
        wrap.querySelector('#emptyAddSectionBtn')?.addEventListener('click', () => openModal(null));
        return;
      }

      wrap.innerHTML = sections.map((s, idx) => `
      <div style="display:flex;align-items:center;gap:14px;padding:14px 16px;border:1px solid #dce7ef;border-radius:12px;background:#fff;margin-bottom:10px;flex-wrap:wrap">
        <div style="display:flex;gap:4px">
          <button type="button" class="btn btn-ghost btn-sm" data-move="up" data-id="${s.id}" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="btn btn-ghost btn-sm" data-move="down" data-id="${s.id}" ${idx === sections.length - 1 ? 'disabled' : ''}>↓</button>
        </div>
        ${s.image_url ? `<img src="${SkyloCMS.esc(s.image_url)}" alt="" style="width:60px;height:44px;border-radius:6px;object-fit:cover;border:1px solid #dce7ef">` : ''}
        <div style="flex:1;min-width:180px">
          <div style="font-size:14px;font-weight:800;color:#123b5d">${SkyloCMS.esc(s.title || TYPE_LABELS[s.section_type] || s.section_type)}</div>
          <div style="font-size:12px;color:#647789">${SkyloCMS.esc(TYPE_LABELS[s.section_type] || s.section_type)} · Order #${s.sort_order}</div>
        </div>
        <span class="badge ${s.status === 'published' && s.is_visible ? 'badge-delivered' : 'badge-pending'}">${s.status === 'published' ? (s.is_visible ? 'Published' : 'Hidden') : 'Draft'}</span>
        <div class="action-group">
          <button type="button" class="btn btn-info btn-sm" data-edit="${s.id}">Edit</button>
          <button type="button" class="btn ${s.status === 'published' ? 'btn-ghost' : 'btn-success'} btn-sm" data-pub="${s.id}">${s.status === 'published' ? 'Unpublish' : 'Publish'}</button>
          <button type="button" class="btn btn-danger btn-sm" data-del="${s.id}">Delete</button>
        </div>
      </div>`).join('');

      wrap.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openModal(sections.find(x => x.id === b.dataset.edit))));
      wrap.querySelectorAll('[data-pub]').forEach(b => b.addEventListener('click', async () => {
        const s = sections.find(x => x.id === b.dataset.pub);
        const next = s.status === 'published' ? 'draft' : 'published';
        const { error } = await db.from('page_sections').update({ status: next }).eq('id', s.id);
        if (error) { SkyloCMS.toast(error.message, 'error'); return; }
        SkyloCMS.toast(next === 'published' ? 'Published!' : 'Moved to draft.', 'success');
        loadSections();
      }));
      wrap.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
        if (!confirm('Delete this section permanently?')) return;
        const { error } = await db.from('page_sections').delete().eq('id', b.dataset.del);
        if (error) { SkyloCMS.toast(error.message, 'error'); return; }
        SkyloCMS.toast('Section deleted.', 'success');
        loadSections();
      }));
      wrap.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', async () => {
        const idx = sections.findIndex(x => x.id === b.dataset.id);
        const swap = b.dataset.move === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swap < 0 || swap >= sections.length) return;
        const a = sections[idx], c = sections[swap];
        await Promise.all([
          db.from('page_sections').update({ sort_order: c.sort_order ?? swap }).eq('id', a.id),
          db.from('page_sections').update({ sort_order: a.sort_order ?? idx }).eq('id', c.id),
        ]);
        loadSections();
      }));
    } catch (err) {
      wrap.innerHTML = SkyloCMS.renderErrorBox(err, 'page_sections', 'retrySectionsBtn');
      wrap.querySelector('#retrySectionsBtn')?.addEventListener('click', loadSections);
    } finally {
      isLoadingSections = false;
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  // Image upload & library picker handlers
  async function handleImgUpload(file, targetId) {
    if (!file) return;
    try {
      SkyloCMS.toast('Uploading image…', 'info');
      const asset = await SkyloCMS.uploadMediaFile(file, f('sfTitle').value || file.name, 'sections');
      f(targetId).value = asset.url;
      updatePreview();
      SkyloCMS.toast('Image uploaded!', 'success');
    } catch (err) { SkyloCMS.toast(err.message, 'error'); }
  }

  f('sfImgFile').addEventListener('change', (e) => { handleImgUpload(e.target.files?.[0], 'sfImgUrl'); e.target.value = ''; });
  f('sfMobImgFile').addEventListener('change', (e) => { handleImgUpload(e.target.files?.[0], 'sfMobImgUrl'); e.target.value = ''; });
  f('sfPickImgBtn').addEventListener('click', () => SkyloCMS.openMediaPicker((url) => { f('sfImgUrl').value = url; updatePreview(); }));
  f('sfPickMobImgBtn').addEventListener('click', () => SkyloCMS.openMediaPicker((url) => { f('sfMobImgUrl').value = url; updatePreview(); }));
  f('sfClearImgBtn').addEventListener('click', () => { f('sfImgUrl').value = ''; updatePreview(); });
  f('sfClearMobImgBtn').addEventListener('click', () => { f('sfMobImgUrl').value = ''; updatePreview(); });

  ['sfType','sfTitle','sfSubtitle','sfDesc','sfBtnText','sfBg','sfAlign','sfImgPos'].forEach(id => f(id).addEventListener('input', updatePreview));
  f('prevDesktopBtn').addEventListener('click', () => { previewMode = 'desktop'; f('prevDesktopBtn').className = 'btn btn-info btn-sm'; f('prevMobileBtn').className = 'btn btn-ghost btn-sm'; updatePreview(); });
  f('prevMobileBtn').addEventListener('click', () => { previewMode = 'mobile'; f('prevMobileBtn').className = 'btn btn-info btn-sm'; f('prevDesktopBtn').className = 'btn btn-ghost btn-sm'; updatePreview(); });

  f('addSectionBtn').addEventListener('click', () => openModal(null));
  f('sectionModalClose').addEventListener('click', closeModal);
  f('sfCancelBtn').addEventListener('click', closeModal);
  f('sfDraftBtn').addEventListener('click', () => saveSection('draft'));
  f('sfPublishBtn').addEventListener('click', () => saveSection('published'));
  f('refreshSectionsBtn').addEventListener('click', loadSections);
  pageSelect.addEventListener('change', loadSections);

  loadSections();
})();
