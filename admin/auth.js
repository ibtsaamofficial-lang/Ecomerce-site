/**
 * Skylo Admin — Shared Auth & Utilities
 * Loaded on every admin page before page-specific scripts.
 */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://hflokdmvuokaghipijcu.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_SA6TvAo1Cktm2mYmpOljag_bTYYTx44';

  // ── Supabase client ────────────────────────────────────────────────────
  const { createClient } = window.supabase;
  window._db = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });

  window._SUPABASE_URL = SUPABASE_URL;
  window._SUPABASE_KEY = SUPABASE_KEY;

  // ── Auth guard: call at top of every protected page ───────────────────
  window.requireAdmin = async function () {
    try {
      const { data: { session } } = await window._db.auth.getSession();
      if (!session) { window.location.href = 'index.html'; return null; }

      window._adminUser = session.user;

      // Populate sidebar user pill
      const email = session.user.email || 'Admin';
      const name  = email.split('@')[0];
      const nameEl   = document.getElementById('adminUserName');
      const emailEl  = document.getElementById('adminUserEmail');
      const avatarEl = document.getElementById('adminAvatar');
      if (nameEl)   nameEl.textContent   = name;
      if (emailEl)  emailEl.textContent  = email;
      if (avatarEl) avatarEl.textContent = name[0].toUpperCase();

      return session;
    } catch (err) {
      console.error('[Admin] Auth error:', err);
      window.location.href = 'index.html';
      return null;
    }
  };

  // ── Logout ────────────────────────────────────────────────────────────
  window.adminLogout = async function () {
    await window._db.auth.signOut();
    window.location.href = 'index.html';
  };

  // ── Toast ─────────────────────────────────────────────────────────────
  window.adminToast = function (msg, type = 'success') {
    let toast = document.getElementById('adminToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'adminToast';
      document.body.appendChild(toast);
    }
    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    toast.className = 'admin-toast ' + type;
    toast.innerHTML = `<span>${icons[type] || '✅'}</span><span>${msg}</span>`;
    toast.classList.add('show');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => toast.classList.remove('show'), 3800);
  };

  // ── Helpers ───────────────────────────────────────────────────────────
  window.fmtDate = function (iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-PK', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  };

  window.fmtMoney = function (n) {
    return '$' + parseFloat(n || 0).toFixed(2);
  };

  window.statusBadge = function (status) {
    const map = {
      pending:   ['⏳ Pending',    'badge-pending'],
      confirmed: ['✅ Confirmed',  'badge-confirmed'],
      shipped:   ['🚚 Shipped',    'badge-shipped'],
      delivered: ['📦 Delivered',  'badge-delivered'],
      cancelled: ['❌ Cancelled',  'badge-cancelled'],
    };
    const [label, cls] = map[status] || [status, 'badge-confirmed'];
    return `<span class="badge ${cls}">${label}</span>`;
  };

  // Short order ID display
  window.shortId = function (id) {
    return (id || '').substring(0, 8).toUpperCase();
  };

  // ── Mobile sidebar toggle + backdrop ─────────────────────────────────
  document.addEventListener('DOMContentLoaded', function () {
    const btn     = document.getElementById('mobMenuBtn');
    const sidebar = document.getElementById('adminSidebar');
    if (btn && sidebar) {
      const backdrop = document.createElement('div');
      backdrop.className = 'sidebar-backdrop';
      document.body.appendChild(backdrop);

      function toggleSidebar(forceClose) {
        const open = forceClose ? false : !sidebar.classList.contains('mobile-open');
        sidebar.classList.toggle('mobile-open', open);
        backdrop.classList.toggle('open', open);
      }

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSidebar(false);
      });
      backdrop.addEventListener('click', () => toggleSidebar(true));
      sidebar.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', () => toggleSidebar(true));
      });
    }
    // Logout buttons
    document.querySelectorAll('.do-logout').forEach(el => {
      el.addEventListener('click', window.adminLogout);
    });
  });

})();
