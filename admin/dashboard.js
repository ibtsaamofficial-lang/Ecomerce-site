/**
 * Skylo Admin — Dashboard Page Logic
 */
(async function () {
  'use strict';

  const session = await window.requireAdmin();
  if (!session) return;

  const db = window._db;

  async function loadDashboard() {
    document.getElementById('lastUpdated').textContent = 'Loading…';

    // ── Fetch all orders ──────────────────────────────────────────────
    const { data: orders, error } = await db
      .from('orders')
      .select('id, status, subtotal, created_at, customer_name, customer_email, customer_phone, items')
      .order('created_at', { ascending: false });

    if (error) {
      document.getElementById('recentOrdersWrap').innerHTML =
        `<div class="empty-state"><span class="empty-icon">⚠️</span><p class="empty-title">Could not load orders</p><p class="empty-sub">${error.message}</p></div>`;
      document.getElementById('lastUpdated').textContent = 'Error loading data';
      return;
    }

    // ── Stats ─────────────────────────────────────────────────────────
    const counts = { total: orders.length, pending: 0, confirmed: 0, shipped: 0, delivered: 0, cancelled: 0, revenue: 0 };
    orders.forEach(o => {
      if (counts[o.status] !== undefined) counts[o.status]++;
      counts.revenue += parseFloat(o.subtotal || 0);
    });

    document.getElementById('s-total').textContent     = counts.total;
    document.getElementById('s-pending').textContent   = counts.pending;
    document.getElementById('s-confirmed').textContent = counts.confirmed;
    document.getElementById('s-shipped').textContent   = counts.shipped;
    document.getElementById('s-delivered').textContent = counts.delivered;
    document.getElementById('s-cancelled').textContent = counts.cancelled;
    document.getElementById('s-revenue').textContent   = window.fmtMoney(counts.revenue);

    // Update pending badge in sidebar
    const badge = document.getElementById('pendingNavBadge');
    if (badge) badge.textContent = counts.pending;

    // ── Recent Orders Table ───────────────────────────────────────────
    const recent = orders.slice(0, 10);
    const wrap   = document.getElementById('recentOrdersWrap');

    if (recent.length === 0) {
      wrap.innerHTML = `<div class="empty-state"><span class="empty-icon">🛒</span><p class="empty-title">No orders yet</p><p class="empty-sub">Orders placed on the store will appear here.</p></div>`;
      document.getElementById('lastUpdated').textContent = 'No orders found';
      return;
    }

    wrap.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Customer</th>
              <th>Items</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Date</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${recent.map(o => {
              const items  = Array.isArray(o.items) ? o.items : [];
              const itemSummary = items.length > 0
                ? items.map(i => `${i.img || ''} ${i.title}`).join(', ').substring(0, 60) + (items.length > 1 ? ` +${items.length - 1}` : '')
                : '—';
              return `
                <tr>
                  <td><span class="order-id-code">${window.shortId(o.id)}</span></td>
                  <td>
                    <div class="customer-name">${o.customer_name || '—'}</div>
                    <div class="customer-sub">${o.customer_email || ''}</div>
                  </td>
                  <td style="max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${itemSummary}">${itemSummary}</td>
                  <td class="amount-cell">${window.fmtMoney(o.subtotal)}</td>
                  <td>${window.statusBadge(o.status)}</td>
                  <td style="white-space:nowrap;font-size:12px;color:#64748b">${window.fmtDate(o.created_at)}</td>
                  <td><a href="orders.html" class="btn btn-ghost btn-sm">Manage →</a></td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;

    document.getElementById('lastUpdated').textContent = 'Last updated: ' + new Date().toLocaleTimeString();
  }

  // ── Init ──────────────────────────────────────────────────────────────
  loadDashboard();
  document.getElementById('refreshBtn').addEventListener('click', loadDashboard);

  // Auto-refresh every 60s
  setInterval(loadDashboard, 60000);
})();
