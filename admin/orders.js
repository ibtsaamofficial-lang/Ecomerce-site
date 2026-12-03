/**
 * Skylo Admin — Orders Management Page
 */
(async function () {
  'use strict';

  const session = await window.requireAdmin();
  if (!session) return;

  const db = window._db;
  let allOrders   = [];
  let activeStatus = 'all';
  let activeSort   = 'newest';
  let searchQuery  = '';
  let pendingCancelId = null;
  let currentDetailOrder = null;

  // ═══════════════════════════════════════════════════════════════════════
  // 1. FETCH ORDERS
  // ═══════════════════════════════════════════════════════════════════════
  async function fetchOrders() {
    document.getElementById('ordersSubtitle').textContent = 'Loading…';
    document.getElementById('ordersTableWrap').innerHTML =
      '<div class="loading-state"><div class="spinner"></div><span>Fetching orders…</span></div>';

    const { data, error } = await db
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      document.getElementById('ordersTableWrap').innerHTML =
        `<div class="empty-state"><span class="empty-icon">⚠️</span>
         <p class="empty-title">Could not load orders</p>
         <p class="empty-sub">${error.message}<br><br>Make sure you have run the Supabase SQL setup and RLS policies are correct.</p></div>`;
      document.getElementById('ordersSubtitle').textContent = 'Error loading data';
      return;
    }

    allOrders = data || [];

    // Update pending badge
    const pendingCount = allOrders.filter(o => o.status === 'pending').length;
    const badge = document.getElementById('pendingNavBadge');
    if (badge) badge.textContent = pendingCount;

    renderOrders();
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 2. FILTER + SORT + RENDER
  // ═══════════════════════════════════════════════════════════════════════
  function filterAndSort() {
    let list = [...allOrders];

    // Status filter
    if (activeStatus !== 'all') list = list.filter(o => o.status === activeStatus);

    // Search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(o =>
        (o.customer_name  || '').toLowerCase().includes(q) ||
        (o.customer_email || '').toLowerCase().includes(q) ||
        (o.customer_phone || '').toLowerCase().includes(q) ||
        (o.id             || '').toLowerCase().includes(q)
      );
    }

    // Sort
    if (activeSort === 'newest')  list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (activeSort === 'oldest')  list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    if (activeSort === 'highest') list.sort((a, b) => parseFloat(b.subtotal) - parseFloat(a.subtotal));
    if (activeSort === 'lowest')  list.sort((a, b) => parseFloat(a.subtotal) - parseFloat(b.subtotal));

    return list;
  }

  function renderOrders() {
    const list = filterAndSort();
    const wrap = document.getElementById('ordersTableWrap');
    const sub  = document.getElementById('ordersSubtitle');
    const cnt  = document.getElementById('resultsCount');

    cnt.textContent = list.length + ' order' + (list.length !== 1 ? 's' : '');
    sub.textContent = `${allOrders.length} total · ${allOrders.filter(o=>o.status==='pending').length} pending · Last updated ${new Date().toLocaleTimeString()}`;

    if (list.length === 0) {
      wrap.innerHTML = `<div class="empty-state"><span class="empty-icon">🔍</span>
        <p class="empty-title">No orders found</p>
        <p class="empty-sub">Try adjusting your search or filter.</p></div>`;
      return;
    }

    wrap.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Products</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(o => orderRow(o)).join('')}
          </tbody>
        </table>
      </div>`;

    // Bind row action buttons
    wrap.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', handleRowAction);
    });
  }

  function orderRow(o) {
    const items  = Array.isArray(o.items) ? o.items : [];
    const summary = items.length
      ? items.map(i => `${i.img || '📦'} ${i.title}`).join(', ')
      : '—';
    const short = summary.length > 55 ? summary.substring(0, 55) + '…' : summary;
    const qty   = items.reduce((s, i) => s + (i.qty || 1), 0);

    // Which action buttons to show based on status
    const actionBtns = getActionButtons(o);

    return `
      <tr data-id="${o.id}">
        <td><span class="order-id-code" title="${o.id}">${window.shortId(o.id)}</span></td>
        <td>
          <div class="customer-name">${esc(o.customer_name || '—')}</div>
          <div class="customer-sub">${esc(o.customer_email || '')}</div>
          <div class="customer-sub">${esc(o.customer_phone || '')}</div>
        </td>
        <td style="max-width:200px">
          <div style="font-size:13px;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${esc(summary)}">${esc(short)}</div>
          <div style="font-size:11.5px;color:#94a3b8;margin-top:2px">${items.length} item${items.length!==1?'s':''} · qty ${qty}</div>
        </td>
        <td class="amount-cell">${window.fmtMoney(o.subtotal)}</td>
        <td>${window.statusBadge(o.status)}</td>
        <td style="font-size:12px;color:#64748b;white-space:nowrap">${window.fmtDate(o.created_at)}</td>
        <td>
          <div class="action-group">
            <button class="btn btn-ghost btn-sm" data-action="view" data-id="${o.id}">👁 Details</button>
            ${actionBtns}
          </div>
        </td>
      </tr>`;
  }

  function getActionButtons(o) {
    const id = o.id;
    if (o.status === 'pending') return `
      <button class="btn btn-info btn-sm" data-action="confirm" data-id="${id}">✅ Confirm</button>
      <button class="btn btn-danger btn-sm" data-action="cancel" data-id="${id}">❌ Cancel</button>`;
    if (o.status === 'confirmed') return `
      <button class="btn btn-purple btn-sm" data-action="ship" data-id="${id}">🚚 Ship</button>
      <button class="btn btn-danger btn-sm" data-action="cancel" data-id="${id}">❌ Cancel</button>`;
    if (o.status === 'shipped') return `
      <button class="btn btn-success btn-sm" data-action="deliver" data-id="${id}">📦 Delivered</button>`;
    return '';
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 3. ROW ACTION HANDLER
  // ═══════════════════════════════════════════════════════════════════════
  async function handleRowAction(e) {
    const btn    = e.currentTarget;
    const action = btn.dataset.action;
    const id     = btn.dataset.id;
    const order  = allOrders.find(o => o.id === id);

    if (action === 'view')    { openDetails(order); return; }
    if (action === 'cancel')  { openCancelConfirm(id); return; }
    if (action === 'confirm') { await updateStatus(id, 'confirmed'); return; }
    if (action === 'ship')    { await updateStatus(id, 'shipped'); return; }
    if (action === 'deliver') { await updateStatus(id, 'delivered'); return; }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 4. STATUS UPDATE
  // ═══════════════════════════════════════════════════════════════════════
  async function updateStatus(id, newStatus) {
    // Optimistically update local data
    const order = allOrders.find(o => o.id === id);
    if (!order) return;
    const oldStatus = order.status;
    order.status = newStatus;
    renderOrders();

    // Update in Supabase
    const { error } = await db
      .from('orders')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      order.status = oldStatus; // rollback
      renderOrders();
      window.adminToast('Update failed: ' + error.message, 'error');
      return;
    }

    const labels = { confirmed:'Confirmed', shipped:'Shipped', delivered:'Delivered', cancelled:'Cancelled' };
    window.adminToast(`Order ${window.shortId(id)} marked as ${labels[newStatus] || newStatus} ✓`, 'success');

    // If details modal is open for this order, refresh it
    if (currentDetailOrder && currentDetailOrder.id === id) {
      currentDetailOrder.status = newStatus;
      renderDetailActions();
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 5. ORDER DETAILS MODAL
  // ═══════════════════════════════════════════════════════════════════════
  function openDetails(order) {
    if (!order) return;
    currentDetailOrder = order;
    document.getElementById('modalOrderId').textContent = '#' + window.shortId(order.id);
    document.getElementById('detailsBody').innerHTML = buildDetailsBody(order);
    renderDetailActions();
    document.getElementById('detailsOverlay').classList.add('open');
  }

  function buildDetailsBody(o) {
    const items    = Array.isArray(o.items) ? o.items : [];
    const subtotal = parseFloat(o.subtotal || 0);
    const shipping = subtotal >= 50 ? 0 : 5.99;
    const total    = subtotal + shipping;

    return `
      <div class="detail-section">
        <div class="detail-section-title">Customer Information</div>
        <div class="detail-grid">
          <div><div class="detail-label">Full Name</div><div class="detail-value">${esc(o.customer_name || '—')}</div></div>
          <div><div class="detail-label">Email</div><div class="detail-value">${esc(o.customer_email || '—')}</div></div>
          <div><div class="detail-label">Phone</div><div class="detail-value">${esc(o.customer_phone || '—')}</div></div>
          <div><div class="detail-label">Order Status</div><div class="detail-value">${window.statusBadge(o.status)}</div></div>
        </div>
      </div>

      <div class="detail-section">
        <div class="detail-section-title">Shipping Address</div>
        <div class="detail-value" style="line-height:1.7">${esc(o.shipping_address || '—')}</div>
        ${o.notes ? `<div style="margin-top:10px;font-size:13px;color:#64748b;background:#f8fafc;border-radius:8px;padding:10px 14px;border:1px solid #e2e8f0"><strong>Notes:</strong> ${esc(o.notes)}</div>` : ''}
      </div>

      <div class="detail-section">
        <div class="detail-section-title">Products Ordered</div>
        <div class="order-items-list">
          ${items.length > 0 ? items.map(item => `
            <div class="order-item-row">
              <div class="order-item-emoji">${item.img || '📦'}</div>
              <div class="order-item-info">
                <div class="order-item-name">${esc(item.title || 'Product')}</div>
                <div class="order-item-qty">Qty: ${item.qty || 1} × ${window.fmtMoney(item.price)}</div>
              </div>
              <div class="order-item-price">${window.fmtMoney((item.qty || 1) * item.price)}</div>
            </div>`) .join('')
          : '<div style="color:#94a3b8;font-size:13px">No item details available</div>'}
        </div>
        <div class="price-summary">
          <div class="price-row"><span class="price-label">Subtotal</span><span>${window.fmtMoney(subtotal)}</span></div>
          <div class="price-row"><span class="price-label">Shipping</span><span>${shipping === 0 ? '🎉 FREE' : window.fmtMoney(shipping)}</span></div>
          <div class="price-row total-row"><span class="price-label">Grand Total</span><span>${window.fmtMoney(total)}</span></div>
        </div>
      </div>

      <div class="detail-section">
        <div class="detail-section-title">Order Metadata</div>
        <div class="detail-grid">
          <div><div class="detail-label">Order ID</div><div class="detail-value" style="font-family:monospace;font-size:12px">${o.id}</div></div>
          <div><div class="detail-label">Payment Method</div><div class="detail-value">Cash on Delivery</div></div>
          <div><div class="detail-label">Order Date</div><div class="detail-value">${window.fmtDate(o.created_at)}</div></div>
          <div><div class="detail-label">Last Updated</div><div class="detail-value">${window.fmtDate(o.updated_at || o.created_at)}</div></div>
        </div>
      </div>`;
  }

  function renderDetailActions() {
    const o   = currentDetailOrder;
    const div = document.getElementById('detailsActions');
    if (!o || !div) return;

    let html = `<button class="btn btn-ghost" id="detailCloseAction">Close</button>`;

    if (o.status === 'pending')   html += `<button class="btn btn-info"   data-action="confirm" data-id="${o.id}">✅ Confirm Order</button><button class="btn btn-danger" data-action="cancel" data-id="${o.id}">❌ Cancel</button>`;
    if (o.status === 'confirmed') html += `<button class="btn btn-purple" data-action="ship"    data-id="${o.id}">🚚 Mark as Shipped</button><button class="btn btn-danger" data-action="cancel" data-id="${o.id}">❌ Cancel</button>`;
    if (o.status === 'shipped')   html += `<button class="btn btn-success" data-action="deliver" data-id="${o.id}">📦 Mark as Delivered</button>`;

    div.innerHTML = html;

    div.querySelector('#detailCloseAction').addEventListener('click', closeDetails);
    div.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', async e => {
        const action = btn.dataset.action;
        const id     = btn.dataset.id;
        if (action === 'cancel')  { closeDetails(); openCancelConfirm(id); return; }
        if (action === 'confirm') await updateStatus(id, 'confirmed');
        if (action === 'ship')    await updateStatus(id, 'shipped');
        if (action === 'deliver') await updateStatus(id, 'delivered');
      });
    });
  }

  function closeDetails() {
    document.getElementById('detailsOverlay').classList.remove('open');
    currentDetailOrder = null;
  }

  document.getElementById('detailsCloseBtn').addEventListener('click', closeDetails);
  document.getElementById('detailsOverlay').addEventListener('click', e => {
    if (e.target === document.getElementById('detailsOverlay')) closeDetails();
  });

  // ═══════════════════════════════════════════════════════════════════════
  // 6. CANCEL CONFIRMATION DIALOG
  // ═══════════════════════════════════════════════════════════════════════
  function openCancelConfirm(id) {
    pendingCancelId = id;
    document.getElementById('confirmOverlay').classList.add('open');
  }

  document.getElementById('cancelNo').addEventListener('click', () => {
    document.getElementById('confirmOverlay').classList.remove('open');
    pendingCancelId = null;
  });

  document.getElementById('cancelYes').addEventListener('click', async () => {
    document.getElementById('confirmOverlay').classList.remove('open');
    if (pendingCancelId) {
      await updateStatus(pendingCancelId, 'cancelled');
      pendingCancelId = null;
    }
  });

  document.getElementById('confirmOverlay').addEventListener('click', e => {
    if (e.target === document.getElementById('confirmOverlay')) {
      document.getElementById('confirmOverlay').classList.remove('open');
      pendingCancelId = null;
    }
  });

  // ═══════════════════════════════════════════════════════════════════════
  // 7. FILTER / SEARCH / SORT BINDINGS
  // ═══════════════════════════════════════════════════════════════════════
  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeStatus = tab.dataset.status;
      renderOrders();
    });
  });

  let searchTimer;
  document.getElementById('searchInput').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = e.target.value.trim();
      renderOrders();
    }, 220);
  });

  document.getElementById('sortSelect').addEventListener('change', e => {
    activeSort = e.target.value;
    renderOrders();
  });

  document.getElementById('refreshBtn').addEventListener('click', fetchOrders);

  // ── Escape closes modals ───────────────────────────────────────────────
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeDetails();
      document.getElementById('confirmOverlay').classList.remove('open');
    }
  });

  // ── Utility ───────────────────────────────────────────────────────────
  function esc(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  // ── Init ──────────────────────────────────────────────────────────────
  fetchOrders();
  setInterval(fetchOrders, 60000); // auto-refresh every minute

})();
