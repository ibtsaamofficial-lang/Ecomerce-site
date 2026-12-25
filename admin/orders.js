/**
 * Skylo Admin — Orders Management + Manual CJdropshipping Submission & Tracking
 *
 * All CJ API operations execute server-side via Supabase Edge Functions:
 *   - cj-submit-order
 *   - cj-sync-tracking
 * Never holds or exposes CJ API keys or Supabase service-role keys.
 */
(async function () {
  'use strict';

  const session = await window.requireAdmin();
  if (!session) return;

  const db = window._db;
  const SUBMIT_FN_URL = `${window._SUPABASE_URL}/functions/v1/cj-submit-order`;
  const SYNC_FN_URL   = `${window._SUPABASE_URL}/functions/v1/cj-sync-tracking`;

  let allOrders = [];
  let activeStatus = 'all';
  let activeSort = 'newest';
  let searchQuery = '';
  let pendingCancelId = null;
  let pendingCjOrderId = null;
  let currentDetailOrder = null;

  // ── Edge Function Helper ───────────────────────────────────────────────
  async function callEdge(url, payload) {
    const { data: { session: freshSession } } = await db.auth.getSession();
    if (!freshSession?.access_token) {
      window.location.href = 'index.html';
      throw new Error('Admin session expired. Please sign in again.');
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': window._SUPABASE_KEY,
        'Authorization': `Bearer ${freshSession.access_token}`,
      },
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    if (!res.ok || data.error || data.ok === false) {
      throw new Error(data.error || data.message || `Request failed (HTTP ${res.status})`);
    }
    return data;
  }

  // ── Eligibility & Badge Helpers ────────────────────────────────────────
  function getPaymentMethod(o) {
    return String(o.payment_method || 'cod').toLowerCase();
  }
  function getPaymentStatus(o) {
    return String(o.payment_status || 'unpaid').toLowerCase();
  }
  function getCjSubStatus(o) {
    return String(o.cj_submission_status || 'not_submitted').toLowerCase();
  }
  function getCjFulfill(o) {
    return String(o.cj_fulfillment_status || '').toLowerCase();
  }

  function isEligibleForCj(o) {
    if (o.status === 'cancelled') return false;
    if (o.cj_order_id) return false;
    const sub = getCjSubStatus(o);
    if (sub === 'submitted' || sub === 'submitting') return false;

    const pm = getPaymentMethod(o);
    const ps = getPaymentStatus(o);
    if (pm === 'online') return ps === 'paid';
    // COD requires admin approval (or confirmed status)
    return o.admin_approved === true || o.status === 'confirmed';
  }

  function cjSubBadge(status) {
    const map = {
      not_submitted: ['Not Sent', 'badge-pending'],
      submitting:    ['⏳ Sending…', 'badge-confirmed'],
      submitted:     ['✅ Submitted', 'badge-delivered'],
      failed:        ['⚠️ Failed', 'badge-cancelled'],
    };
    const [label, cls] = map[status] || [status, 'badge-pending'];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

  function payBadge(method, status) {
    const mLabel = method === 'online' ? 'Online' : 'COD';
    const cls = status === 'paid' ? 'badge-delivered' : (status === 'failed' ? 'badge-cancelled' : 'badge-pending');
    return `<span class="badge ${cls}">${mLabel}: ${esc(status)}</span>`;
  }

  function fulfillBadge(status) {
    if (!status) return '<span style="color:#94a3b8;font-size:12px">—</span>';
    const map = {
      pending:    ['⏳ Pending', 'badge-pending'],
      processing: ['⚙️ Processing', 'badge-confirmed'],
      shipped:    ['🚚 Shipped', 'badge-shipped'],
      delivered:  ['📦 Delivered', 'badge-delivered'],
      exception:  ['⚠️ Exception', 'badge-cancelled'],
      cancelled:  ['❌ Cancelled', 'badge-cancelled'],
    };
    const [label, cls] = map[status] || [status, 'badge-confirmed'];
    return `<span class="badge ${cls}">${esc(label)}</span>`;
  }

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
         <p class="empty-sub">${esc(error.message)}<br><br>Make sure you have run the Supabase SQL migrations.</p></div>`;
      document.getElementById('ordersSubtitle').textContent = 'Error loading data';
      return;
    }

    allOrders = data || [];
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

    if (activeStatus === 'pending_approval') {
      list = list.filter(o => o.status === 'pending' && !o.admin_approved);
    } else if (activeStatus === 'ready_for_cj') {
      list = list.filter(o => isEligibleForCj(o));
    } else if (activeStatus === 'submitted_to_cj') {
      list = list.filter(o => getCjSubStatus(o) === 'submitted' || Boolean(o.cj_order_id));
    } else if (activeStatus === 'processing') {
      list = list.filter(o => getCjFulfill(o) === 'processing' || getCjFulfill(o) === 'pending');
    } else if (activeStatus === 'shipped') {
      list = list.filter(o => o.status === 'shipped' || getCjFulfill(o) === 'shipped');
    } else if (activeStatus === 'delivered') {
      list = list.filter(o => o.status === 'delivered' || getCjFulfill(o) === 'delivered');
    } else if (activeStatus === 'failed') {
      list = list.filter(o => getCjSubStatus(o) === 'failed' || getCjFulfill(o) === 'exception');
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(o =>
        (o.customer_name || '').toLowerCase().includes(q) ||
        (o.customer_email || '').toLowerCase().includes(q) ||
        (o.customer_phone || '').toLowerCase().includes(q) ||
        (o.id || '').toLowerCase().includes(q) ||
        (o.cj_order_id || '').toLowerCase().includes(q) ||
        (o.cj_tracking_number || '').toLowerCase().includes(q)
      );
    }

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
    const readyCount = allOrders.filter(isEligibleForCj).length;
    sub.textContent = `${allOrders.length} total · ${readyCount} ready for CJ · Updated ${new Date().toLocaleTimeString()}`;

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
              <th>Skylo Order ID</th>
              <th>CJ Order ID</th>
              <th>Customer</th>
              <th>Payment</th>
              <th>CJ Status</th>
              <th>Fulfillment</th>
              <th>Tracking / Carrier</th>
              <th>Last Sync</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(o => orderRow(o)).join('')}
          </tbody>
        </table>
      </div>`;

    wrap.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', handleRowAction);
    });
  }

  function orderRow(o) {
    const pm = getPaymentMethod(o);
    const ps = getPaymentStatus(o);
    const sub = getCjSubStatus(o);
    const fulfill = getCjFulfill(o);
    const actionBtns = getActionButtons(o);

    return `
      <tr data-id="${esc(o.id)}">
        <td>
          <span class="order-id-code" title="${esc(o.id)}">${window.shortId(o.id)}</span>
          <div style="font-size:11px;color:#64748b;margin-top:4px">${window.fmtMoney(o.subtotal)} · ${esc(o.status)}</div>
        </td>
        <td>
          ${o.cj_order_id
            ? `<span class="order-id-code" style="background:#f0fdf4;color:#166534">${esc(o.cj_order_id)}</span>
               <div style="margin-top:3px"><a href="https://app.cjdropshipping.com/order-list.html" target="_blank" rel="noopener" style="font-size:11px;color:#0284c7;text-decoration:none">Open CJ ↗</a></div>`
            : '<span style="color:#94a3b8;font-size:12px">—</span>'}
        </td>
        <td>
          <div class="customer-name">${esc(o.customer_name || '—')}</div>
          <div class="customer-sub">${esc(o.customer_phone || '')}</div>
        </td>
        <td>${payBadge(pm, ps)}</td>
        <td>
          ${cjSubBadge(sub)}
          ${sub === 'failed' && o.cj_last_error
            ? `<div style="font-size:10.5px;color:#991b1b;max-width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px" title="${esc(o.cj_last_error)}">${esc(o.cj_last_error)}</div>`
            : ''}
        </td>
        <td>${fulfillBadge(fulfill)}</td>
        <td style="font-size:12px">
          ${o.cj_tracking_number
            ? `<div style="font-family:monospace;font-weight:700;color:#0f172a">${esc(o.cj_tracking_number)}</div>`
            : '<div style="color:#94a3b8">—</div>'}
          ${o.cj_shipping_carrier
            ? `<div style="color:#64748b;font-size:11px">${esc(o.cj_shipping_carrier)}</div>`
            : ''}
        </td>
        <td style="font-size:11.5px;color:#64748b;white-space:nowrap">${o.cj_last_sync_at ? window.fmtDate(o.cj_last_sync_at) : 'Never'}</td>
        <td>
          <div class="action-group">
            <button class="btn btn-ghost btn-sm" data-action="view" data-id="${esc(o.id)}">👁 Details</button>
            ${actionBtns}
          </div>
        </td>
      </tr>`;
  }

  function getActionButtons(o) {
    const id = esc(o.id);
    const btns = [];

    if (o.status === 'pending') {
      btns.push(`<button class="btn btn-info btn-sm" data-action="confirm" data-id="${id}">✅ Approve</button>`);
    }
    if (isEligibleForCj(o)) {
      const label = getCjSubStatus(o) === 'failed' ? '↻ Retry CJ' : '📤 Send to CJ';
      btns.push(`<button class="btn btn-primary btn-sm" data-action="send-cj" data-id="${id}">${label}</button>`);
    }
    if (o.cj_order_id && getCjSubStatus(o) === 'submitted') {
      btns.push(`<button class="btn btn-ghost btn-sm" data-action="sync-cj" data-id="${id}">🛰️ Sync</button>`);
    }
    if (o.status === 'confirmed' && !o.cj_order_id) {
      btns.push(`<button class="btn btn-purple btn-sm" data-action="ship" data-id="${id}">🚚 Ship</button>`);
    }
    if (o.status === 'shipped') {
      btns.push(`<button class="btn btn-success btn-sm" data-action="deliver" data-id="${id}">📦 Delivered</button>`);
    }
    if (o.status === 'pending' || o.status === 'confirmed') {
      btns.push(`<button class="btn btn-danger btn-sm" data-action="cancel" data-id="${id}">❌</button>`);
    }
    return btns.join('');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 3. ROW ACTION HANDLER
  // ═══════════════════════════════════════════════════════════════════════
  async function handleRowAction(e) {
    const btn = e.currentTarget;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const order = allOrders.find(o => o.id === id);

    if (action === 'view')    { openDetails(order); return; }
    if (action === 'cancel')  { openCancelConfirm(id); return; }
    if (action === 'confirm') { await approveOrder(id); return; }
    if (action === 'send-cj') { openCjConfirmModal(order); return; }
    if (action === 'sync-cj') { await syncSingleOrder(id, btn); return; }
    if (action === 'ship')    { await updateStatus(id, 'shipped'); return; }
    if (action === 'deliver') { await updateStatus(id, 'delivered'); return; }
  }

  async function approveOrder(id) {
    const order = allOrders.find(o => o.id === id);
    if (!order) return;
    const { error } = await db
      .from('orders')
      .update({ status: 'confirmed', admin_approved: true, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      // Fallback if admin_approved column not migrated yet
      const { error: e2 } = await db
        .from('orders')
        .update({ status: 'confirmed', updated_at: new Date().toISOString() })
        .eq('id', id);
      if (e2) {
        window.adminToast('Approval failed: ' + e2.message, 'error');
        return;
      }
    }
    order.status = 'confirmed';
    order.admin_approved = true;
    renderOrders();
    window.adminToast(`Order ${window.shortId(id)} approved & ready to send to CJ ✓`, 'success');
  }

  async function updateStatus(id, newStatus) {
    const order = allOrders.find(o => o.id === id);
    if (!order) return;
    const oldStatus = order.status;
    order.status = newStatus;
    renderOrders();

    const { error } = await db
      .from('orders')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      order.status = oldStatus;
      renderOrders();
      window.adminToast('Update failed: ' + error.message, 'error');
      return;
    }

    window.adminToast(`Order ${window.shortId(id)} marked as ${newStatus} ✓`, 'success');
    if (currentDetailOrder && currentDetailOrder.id === id) {
      currentDetailOrder.status = newStatus;
      renderDetailActions();
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 4. SEND TO CJ CONFIRMATION MODAL
  // ═══════════════════════════════════════════════════════════════════════
  const cjOverlay = document.getElementById('cjConfirmOverlay');
  const cjBody = document.getElementById('cjConfirmBody');
  const cjOrderIdLabel = document.getElementById('cjConfirmOrderId');
  const cjSubmitBtn = document.getElementById('cjConfirmSubmitBtn');

  function openCjConfirmModal(order) {
    if (!order) return;
    pendingCjOrderId = order.id;
    cjOrderIdLabel.textContent = '#' + window.shortId(order.id);
    const items = Array.isArray(order.items) ? order.items : [];
    const pm = getPaymentMethod(order);
    const ps = getPaymentStatus(order);

    cjBody.innerHTML = `
      <div class="detail-section">
        <div class="detail-section-title">Recipient &amp; Shipping Details</div>
        <div class="detail-grid">
          <div><div class="detail-label">Customer Name</div><div class="detail-value">${esc(order.customer_name || '—')}</div></div>
          <div><div class="detail-label">Phone</div><div class="detail-value">${esc(order.customer_phone || '—')}</div></div>
          <div><div class="detail-label">Payment</div><div class="detail-value">${payBadge(pm, ps)}</div></div>
          <div><div class="detail-label">Order Total</div><div class="detail-value">${window.fmtMoney(order.subtotal)}</div></div>
        </div>
        <div style="margin-top:10px">
          <div class="detail-label">Shipping Address</div>
          <div class="detail-value">${esc(order.shipping_address || '—')}</div>
        </div>
      </div>

      <div class="detail-section">
        <div class="detail-section-title">Products (${items.length})</div>
        <div class="order-items-list">
          ${items.map(i => `
            <div class="order-item-row">
              <div class="order-item-emoji">${i.img && /^https?:\/\//i.test(String(i.img)) ? `<img src="${esc(i.img)}" style="width:36px;height:36px;object-fit:cover;border-radius:6px">` : esc(i.img || '📦')}</div>
              <div class="order-item-info">
                <div class="order-item-name">${esc(i.title || 'Product')}</div>
                <div class="order-item-qty">Qty: ${i.qty || 1} × ${window.fmtMoney(i.price)}</div>
              </div>
              <div class="order-item-price">${window.fmtMoney((i.qty || 1) * (i.price || 0))}</div>
            </div>`).join('')}
        </div>
      </div>

      <div class="login-field" style="margin-bottom:8px">
        <label for="cjLogisticName">Preferred CJ Shipping Method <span style="color:#94a3b8;font-weight:400">(optional)</span></label>
        <input type="text" id="cjLogisticName" placeholder="e.g. CJPacket Sensitive (leave blank for CJ default)">
      </div>
      <p style="font-size:12px;color:#64748b;line-height:1.5">
        ℹ️ Submits via <code>createOrderV2</code> with <strong>payType = 3</strong> (order created in CJ without auto-charging balance). Variant IDs are verified server-side from Supabase.
      </p>`;

    cjSubmitBtn.disabled = false;
    cjSubmitBtn.textContent = '🚀 Confirm & Send to CJ';
    cjOverlay.classList.add('open');
  }

  function closeCjConfirm() {
    cjOverlay.classList.remove('open');
    pendingCjOrderId = null;
  }

  document.getElementById('cjConfirmCloseBtn').addEventListener('click', closeCjConfirm);
  document.getElementById('cjConfirmCancelBtn').addEventListener('click', closeCjConfirm);
  cjOverlay.addEventListener('click', (e) => { if (e.target === cjOverlay) closeCjConfirm(); });

  cjSubmitBtn.addEventListener('click', async () => {
    if (!pendingCjOrderId) return;
    const orderId = pendingCjOrderId;
    const logisticName = (document.getElementById('cjLogisticName')?.value || '').trim();

    cjSubmitBtn.disabled = true;
    cjSubmitBtn.textContent = '⏳ Sending to CJ…';

    try {
      const res = await callEdge(SUBMIT_FN_URL, {
        orderId,
        logisticName: logisticName || undefined,
        approveCod: true,
      });
      window.adminToast(`Sent to CJ! Order ID: ${res.cjOrderId}`, 'success');
      closeCjConfirm();
      await fetchOrders();
    } catch (err) {
      window.adminToast('CJ submit failed: ' + err.message, 'error');
      cjSubmitBtn.disabled = false;
      cjSubmitBtn.textContent = '↻ Retry Send to CJ';
      await fetchOrders();
    }
  });

  // ═══════════════════════════════════════════════════════════════════════
  // 5. TRACKING SYNC
  // ═══════════════════════════════════════════════════════════════════════
  function formatSyncResponse(res) {
    if (!res || res.ok !== true) {
      return {
        type: 'error',
        text: 'Tracking sync failed: invalid response from cj-sync-tracking. Please redeploy the cj-sync-tracking Edge Function.',
      };
    }

    const updated = Number.isFinite(Number(res.updated))
      ? Number(res.updated)
      : (Number.isFinite(Number(res.synced)) ? Number(res.synced) : null);
    const errors = Number.isFinite(Number(res.errors)) ? Number(res.errors) : null;

    if (updated === null || errors === null) {
      return {
        type: 'error',
        text: 'Tracking sync failed: unexpected response format. Please redeploy the cj-sync-tracking Edge Function.',
      };
    }

    if (updated === 0 && errors === 0) {
      return {
        type: 'info',
        text: res.message || 'No eligible CJ orders found',
      };
    }

    if (errors > 0 && updated === 0) {
      return {
        type: 'error',
        text: `Tracking sync failed: ${updated} updated, ${errors} error(s).`,
      };
    }

    return {
      type: errors > 0 ? 'info' : 'success',
      text: `Tracking sync complete: ${updated} updated, ${errors} error(s).`,
    };
  }

  async function syncSingleOrder(id, btn) {
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳';
    try {
      const res = await callEdge(SYNC_FN_URL, { orderId: id });
      const msg = formatSyncResponse(res);
      window.adminToast(msg.text, msg.type);
      if (msg.type !== 'error') await fetchOrders();
    } catch (err) {
      window.adminToast('Sync failed: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  document.getElementById('syncAllTrackingBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '⏳ Syncing…';
    try {
      const res = await callEdge(SYNC_FN_URL, {});
      const msg = formatSyncResponse(res);
      window.adminToast(msg.text, msg.type);
      if (msg.type !== 'error') await fetchOrders();
    } catch (err) {
      window.adminToast('Tracking sync failed: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '🛰️ Sync Tracking';
    }
  });

  // ═══════════════════════════════════════════════════════════════════════
  // 6. ORDER DETAILS MODAL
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
    const items = Array.isArray(o.items) ? o.items : [];
    const subtotal = parseFloat(o.subtotal || 0);
    const shipping = subtotal >= 50 ? 0 : 5.99;
    const total = subtotal + shipping;
    const events = Array.isArray(o.cj_tracking_events) ? o.cj_tracking_events : [];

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
        <div class="detail-section-title">CJdropshipping &amp; Logistics</div>
        <div class="detail-grid">
          <div><div class="detail-label">CJ Order ID</div><div class="detail-value" style="font-family:monospace">${esc(o.cj_order_id || '—')}</div></div>
          <div><div class="detail-label">Submission Status</div><div class="detail-value">${cjSubBadge(getCjSubStatus(o))}</div></div>
          <div><div class="detail-label">Fulfillment Status</div><div class="detail-value">${fulfillBadge(getCjFulfill(o))}</div></div>
          <div><div class="detail-label">Payment</div><div class="detail-value">${payBadge(getPaymentMethod(o), getPaymentStatus(o))}</div></div>
          <div><div class="detail-label">Tracking Number</div><div class="detail-value" style="font-family:monospace">${esc(o.cj_tracking_number || '—')}</div></div>
          <div><div class="detail-label">Carrier</div><div class="detail-value">${esc(o.cj_shipping_carrier || '—')}</div></div>
          <div><div class="detail-label">Submitted At</div><div class="detail-value">${o.cj_submitted_at ? window.fmtDate(o.cj_submitted_at) : '—'}</div></div>
          <div><div class="detail-label">Last Tracking Sync</div><div class="detail-value">${o.cj_last_sync_at ? window.fmtDate(o.cj_last_sync_at) : 'Never'}</div></div>
        </div>
        ${o.cj_last_error ? `<div style="margin-top:10px;padding:10px 12px;border-radius:8px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;font-size:12.5px"><strong>Last CJ Error:</strong> ${esc(o.cj_last_error)}</div>` : ''}
        ${events.length > 0 ? `
          <div style="margin-top:12px">
            <div class="detail-label">Tracking Timeline (${events.length})</div>
            <div style="margin-top:6px;display:flex;flex-direction:column;gap:6px;max-height:150px;overflow-y:auto">
              ${events.slice(0, 8).map(ev => `<div style="font-size:12px;padding:6px 10px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0"><strong>${esc(ev.trackingDate || ev.time || '')}</strong> — ${esc(ev.trackingContent || ev.info || ev.desc || JSON.stringify(ev))}</div>`).join('')}
            </div>
          </div>` : ''}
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
              <div class="order-item-emoji">${item.img && /^https?:\/\//i.test(String(item.img)) ? `<img src="${esc(item.img)}" style="width:40px;height:40px;object-fit:cover;border-radius:8px">` : esc(item.img || '📦')}</div>
              <div class="order-item-info">
                <div class="order-item-name">${esc(item.title || 'Product')}</div>
                <div class="order-item-qty">Qty: ${item.qty || 1} × ${window.fmtMoney(item.price)}</div>
              </div>
              <div class="order-item-price">${window.fmtMoney((item.qty || 1) * item.price)}</div>
            </div>`).join('')
          : '<div style="color:#94a3b8;font-size:13px">No item details available</div>'}
        </div>
        <div class="price-summary">
          <div class="price-row"><span class="price-label">Subtotal</span><span>${window.fmtMoney(subtotal)}</span></div>
          <div class="price-row"><span class="price-label">Shipping</span><span>${shipping === 0 ? '🎉 FREE' : window.fmtMoney(shipping)}</span></div>
          <div class="price-row total-row"><span class="price-label">Grand Total</span><span>${window.fmtMoney(total)}</span></div>
        </div>
      </div>`;
  }

  function renderDetailActions() {
    const o = currentDetailOrder;
    const div = document.getElementById('detailsActions');
    if (!o || !div) return;

    let html = `<button class="btn btn-ghost" id="detailCloseAction">Close</button>`;
    if (o.status === 'pending') html += `<button class="btn btn-info" data-action="confirm" data-id="${o.id}">✅ Approve Order</button>`;
    if (isEligibleForCj(o)) html += `<button class="btn btn-primary" data-action="send-cj" data-id="${o.id}">📤 Send to CJ</button>`;
    if (o.status === 'confirmed' || o.status === 'pending') html += `<button class="btn btn-danger" data-action="cancel" data-id="${o.id}">❌ Cancel</button>`;

    div.innerHTML = html;
    div.querySelector('#detailCloseAction').addEventListener('click', closeDetails);
    div.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.action;
        const id = btn.dataset.id;
        closeDetails();
        if (action === 'cancel') openCancelConfirm(id);
        if (action === 'confirm') await approveOrder(id);
        if (action === 'send-cj') openCjConfirmModal(allOrders.find(x => x.id === id));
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

  // ── Cancel Dialog ──────────────────────────────────────────────────────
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

  // ── Filters / Search / Sort ────────────────────────────────────────────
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
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeDetails();
      closeCjConfirm();
      document.getElementById('confirmOverlay').classList.remove('open');
    }
  });

  function esc(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  fetchOrders();
  setInterval(fetchOrders, 60000);
})();
