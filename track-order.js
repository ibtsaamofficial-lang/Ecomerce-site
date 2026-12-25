/**
 * Skylo — Standalone Order Tracking Logic
 * Validates both Order ID and Phone Number against Supabase `orders` table.
 */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://hflokdmvuokaghipijcu.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_SA6TvAo1Cktm2mYmpOljag_bTYYTx44';

  const { createClient } = window.supabase;
  const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  });

  // ── Subtle Cloud Parallax on Scroll ────────────────────────────────────
  const layerBack  = document.getElementById('layerBack');
  const layerMid   = document.getElementById('layerMid');
  const layerFront = document.getElementById('layerFront');
  let targetY = 0, currentY = 0;

  window.addEventListener('scroll', () => {
    targetY = window.pageYOffset || document.documentElement.scrollTop || 0;
  }, { passive: true });

  (function animateClouds() {
    currentY += (targetY - currentY) * 0.08;
    if (layerBack)  layerBack.style.transform  = `translate3d(${(currentY * 0.04).toFixed(2)}px, ${(currentY * -0.12).toFixed(2)}px, 0)`;
    if (layerMid)   layerMid.style.transform   = `translate3d(${(currentY * -0.08).toFixed(2)}px, ${(currentY * -0.26).toFixed(2)}px, 0)`;
    if (layerFront) layerFront.style.transform = `translate3d(${(currentY * 0.12).toFixed(2)}px, ${(currentY * -0.42).toFixed(2)}px, 0)`;
    requestAnimationFrame(animateClouds);
  })();

  // ── DOM Elements ───────────────────────────────────────────────────────
  const form           = document.getElementById('trackOrderForm');
  const orderIdInput   = document.getElementById('trackOrderId');
  const phoneInput     = document.getElementById('trackPhone');
  const errorBox       = document.getElementById('trackErrorBox');
  const submitBtn      = document.getElementById('trackSubmitBtn');
  const btnText        = document.getElementById('trackBtnText');
  const loadingCard    = document.getElementById('trackLoadingCard');
  const resultCard     = document.getElementById('trackResultCard');
  const refreshBtn     = document.getElementById('trackRefreshBtn');

  let lastQuery = null;

  // ── Helpers ────────────────────────────────────────────────────────────
  function normalizePhone(raw) {
    return String(raw || '').replace(/\D/g, '');
  }

  function phonesMatch(storedPhone, enteredPhone) {
    const a = normalizePhone(storedPhone);
    const b = normalizePhone(enteredPhone);
    if (!a || !b) return false;
    if (a === b) return true;
    // Match last 10 digits (handles +92 vs 0 prefix differences)
    if (a.length >= 10 && b.length >= 10) {
      return a.slice(-10) === b.slice(-10);
    }
    return false;
  }

  function orderIdMatches(storedId, enteredId) {
    const cleanEntered = String(enteredId || '').trim().replace(/^#/, '').toLowerCase();
    const cleanStored  = String(storedId || '').trim().toLowerCase();
    if (!cleanEntered || !cleanStored) return false;
    if (cleanStored === cleanEntered) return true;
    // Support 8-character short Order ID shown on checkout confirmation
    return cleanEntered.length >= 8 && cleanStored.startsWith(cleanEntered);
  }

  function isFullUuid(val) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtMoney(n) {
    return '$' + parseFloat(n || 0).toFixed(2);
  }

  function fmtDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('en-PK', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function showError(msg) {
    errorBox.textContent = '⚠️ ' + msg;
    errorBox.style.display = 'block';
  }

  function hideError() {
    errorBox.style.display = 'none';
    errorBox.textContent = '';
  }

  function setLoading(isLoading) {
    submitBtn.disabled = isLoading;
    btnText.textContent = isLoading ? 'Searching…' : 'Track Order';
    loadingCard.style.display = isLoading ? 'flex' : 'none';
    if (isLoading) resultCard.style.display = 'none';
  }

  // ── Supabase Lookup (RPC first, then safe fallback) ────────────────────
  async function lookupOrder(orderIdRaw, phoneRaw) {
    const cleanId = orderIdRaw.trim().replace(/^#/, '');
    const cleanPhone = phoneRaw.trim();

    if (!cleanId || !cleanPhone) {
      throw new Error('Both Order ID and Phone Number are required.');
    }

    // 1. Try secure PostgreSQL RPC `track_order` if installed
    try {
      const { data: rpcData, error: rpcError } = await db.rpc('track_order', {
        p_order_id: cleanId,
        p_phone: cleanPhone
      });
      if (!rpcError && Array.isArray(rpcData)) {
        return rpcData[0] || null;
      }
    } catch (_) {
      // RPC not created yet — continue to direct query fallback
    }

    // 2. Direct REST query fallback
    // If full UUID, filter directly by id; otherwise fetch recent orders and match strictly in-memory
    let url = `${SUPABASE_URL}/rest/v1/orders?select=id,customer_name,customer_phone,items,subtotal,status,payment_method,payment_status,cj_fulfillment_status,cj_tracking_number,cj_shipping_carrier,cj_tracking_events,cj_last_sync_at,created_at,updated_at`;
    if (isFullUuid(cleanId)) {
      url += `&id=eq.${encodeURIComponent(cleanId)}`;
    } else {
      url += `&order=created_at.desc&limit=200`;
    }

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + SUPABASE_KEY
      }
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(errBody.message || 'Unable to verify order right now.');
    }

    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;

    // Strictly require BOTH Order ID and Phone Number to match
    const match = rows.find(row =>
      orderIdMatches(row.id, cleanId) && phonesMatch(row.customer_phone, cleanPhone)
    );

    return match || null;
  }

  // ── Render Order Results & Timeline ────────────────────────────────────
  function renderOrder(order) {
    const status = (order.status || 'pending').toLowerCase();

    // Header
    document.getElementById('resOrderId').textContent = '#' + String(order.id).substring(0, 8).toUpperCase();

    const statusLabels = {
      pending:   '⏳ Pending',
      confirmed: '✅ Confirmed',
      shipped:   '🚚 Shipped',
      delivered: '📦 Delivered',
      cancelled: '❌ Cancelled'
    };
    const badgeEl = document.getElementById('resStatusBadge');
    badgeEl.innerHTML = `<span class="status-pill ${esc(status)}">${statusLabels[status] || esc(status)}</span>`;

    // Progress Timeline or Cancelled Banner
    const progressEl = document.getElementById('progressSection');
    if (status === 'cancelled') {
      progressEl.innerHTML = `
        <div class="cancelled-banner">
          <div class="cancelled-icon">❌</div>
          <div>
            <h3>Order Cancelled</h3>
            <p>
              This order was cancelled${order.updated_at ? ' on ' + esc(fmtDate(order.updated_at)) : ''}.
              If you have any questions, please contact Skylo Customer Care at <strong>+92 03367657232</strong>.
            </p>
          </div>
        </div>`;
    } else {
      const steps = [
        { key: 'pending',    label: 'Order Placed',    icon: '📝' },
        { key: 'confirmed',  label: 'Confirmed',       icon: '✅' },
        { key: 'processing', label: 'Processing',      icon: '⚙️' },
        { key: 'shipped',    label: 'Shipped',         icon: '🚚' },
        { key: 'delivered',  label: 'Delivered',       icon: '📦' }
      ];
      const fulfill = String(order.cj_fulfillment_status || '').toLowerCase();
      let effectiveStage = status;
      if (fulfill === 'delivered' || status === 'delivered') effectiveStage = 'delivered';
      else if (fulfill === 'shipped' || status === 'shipped' || order.cj_tracking_number) effectiveStage = 'shipped';
      else if (fulfill === 'processing') effectiveStage = 'processing';
      else if (status === 'confirmed') effectiveStage = 'confirmed';
      else effectiveStage = 'pending';

      const orderRank = { pending: 0, confirmed: 1, processing: 2, shipped: 3, delivered: 4 };
      const currentIdx = orderRank[effectiveStage] !== undefined ? orderRank[effectiveStage] : 0;

      const carrier = order.cj_shipping_carrier || '';
      const trackNum = order.cj_tracking_number || '';
      const events = Array.isArray(order.cj_tracking_events) ? order.cj_tracking_events : [];

      progressEl.innerHTML = `
        <div class="timeline">
          ${steps.map((s, idx) => {
            const isCompleted = idx < currentIdx || (idx === currentIdx && effectiveStage === 'delivered');
            const isCurrent   = idx === currentIdx && effectiveStage !== 'delivered';
            const cls = isCompleted ? 'completed' : (isCurrent ? 'current' : '');
            const circleContent = isCompleted ? '✓' : (idx + 1);

            let timeText = '';
            if (idx === 0 && order.created_at) {
              timeText = fmtDate(order.created_at);
            } else if (idx === currentIdx && idx > 0 && (order.cj_last_sync_at || order.updated_at)) {
              timeText = fmtDate(order.cj_last_sync_at || order.updated_at);
            }

            return `
              <div class="timeline-step ${cls}">
                <div class="step-circle">${circleContent}</div>
                <div>
                  <div class="step-label">${s.label}</div>
                  <div class="step-time">${esc(timeText)}</div>
                </div>
              </div>`;
          }).join('')}
        </div>
        ${(carrier || trackNum) ? `
          <div style="margin-top:20px;padding:14px 18px;border-radius:14px;background:#f0f9ff;border:1.5px solid #bae6fd;display:flex;flex-wrap:wrap;gap:18px;justify-content:space-between;align-items:center">
            <div>
              <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.5px">Shipping Carrier</div>
              <div style="font-size:15px;font-weight:800;color:#0369a1;margin-top:2px">${esc(carrier || 'Carrier Assigned')}</div>
            </div>
            <div>
              <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.5px">Tracking Number</div>
              <div style="font-family:monospace;font-size:15px;font-weight:800;color:#0f172a;margin-top:2px">${esc(trackNum || 'Pending')}</div>
            </div>
          </div>` : ''}
        ${events.length > 0 ? `
          <div style="margin-top:16px;display:flex;flex-direction:column;gap:8px">
            <div style="font-size:11.5px;font-weight:800;color:#475569;text-transform:uppercase;letter-spacing:.6px">Live Tracking Updates</div>
            ${events.slice(0, 10).map(ev => `
              <div style="font-size:13px;padding:10px 14px;border-radius:12px;background:#ffffff;border:1px solid #e2e8f0;color:#334155">
                <strong style="color:#0369a1">${esc(ev.trackingDate || ev.time || '')}</strong>
                ${ev.trackingDate || ev.time ? ' — ' : ''}${esc(ev.trackingContent || ev.info || ev.desc || '')}
              </div>`).join('')}
          </div>` : ''}`;
    }

    // Meta Grid
    const subtotal = parseFloat(order.subtotal || 0);
    const shipping = subtotal >= 50 ? 0 : 5.99;
    const grandTotal = subtotal + shipping;

    document.getElementById('resCustomerName').textContent  = order.customer_name || '—';
    document.getElementById('resOrderDate').textContent     = fmtDate(order.created_at) || '—';
    document.getElementById('resPaymentMethod').textContent = order.payment_method || 'Cash on Delivery';
    document.getElementById('resTotalAmount').textContent   = fmtMoney(grandTotal);

    // Products List
    const items = Array.isArray(order.items) ? order.items : [];
    const itemsListEl = document.getElementById('resItemsList');
    if (items.length === 0) {
      itemsListEl.innerHTML = '<p style="color:#64748b;font-size:13.5px;">No product details available.</p>';
    } else {
      itemsListEl.innerHTML = items.map(item => {
        const qty = item.qty || 1;
        const unitPrice = parseFloat(item.price || 0);
        const visual = (item.img && String(item.img).startsWith('http'))
          ? `<img src="${esc(item.img)}" alt="${esc(item.title)}">`
          : esc(item.img || '🛍️');

        return `
          <div class="result-item-row">
            <div class="result-item-visual">${visual}</div>
            <div class="result-item-info">
              <div class="result-item-title">${esc(item.title || 'Product')}</div>
              <div class="result-item-meta">Quantity: ${qty} &times; ${fmtMoney(unitPrice)}</div>
            </div>
            <div class="result-item-price">${fmtMoney(qty * unitPrice)}</div>
          </div>`;
      }).join('');
    }

    resultCard.style.display = 'block';
    resultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ── Form Submit ────────────────────────────────────────────────────────
  async function handleTrack(orderId, phone) {
    hideError();
    if (!orderId || !phone) {
      showError('Please enter both your Order ID and the phone number used at checkout.');
      return;
    }

    lastQuery = { orderId, phone };
    setLoading(true);

    try {
      const order = await lookupOrder(orderId, phone);
      setLoading(false);

      if (!order) {
        showError('No matching order found. Please verify both your Order ID and Phone Number.');
        return;
      }

      renderOrder(order);
    } catch (err) {
      setLoading(false);
      showError(err.message || 'Unable to track order. Please try again.');
    }
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    handleTrack(orderIdInput.value, phoneInput.value);
  });

  if (refreshBtn) {
    refreshBtn.addEventListener('click', function () {
      if (lastQuery) {
        handleTrack(lastQuery.orderId, lastQuery.phone);
      }
    });
  }

  // ── Mobile Navigation Drawer Toggle ────────────────────────────────────
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileNavDrawer = document.getElementById('mobileNavDrawer');
  if (mobileMenuBtn && mobileNavDrawer) {
    mobileMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = mobileNavDrawer.classList.toggle('open');
      mobileMenuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
    mobileNavDrawer.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        mobileNavDrawer.classList.remove('open');
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
      });
    });
    document.addEventListener('click', (e) => {
      if (mobileNavDrawer.classList.contains('open') &&
          !mobileNavDrawer.contains(e.target) &&
          !mobileMenuBtn.contains(e.target)) {
        mobileNavDrawer.classList.remove('open');
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }
})();
