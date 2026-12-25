/**
 * Skylo — Supabase Backend Integration (Customer-facing)
 * Uses direct REST API for order insertion to work with sb_publishable_ key
 */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://hflokdmvuokaghipijcu.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_SA6TvAo1Cktm2mYmpOljag_bTYYTx44';

  // Create Supabase client (for future use)
  const { createClient } = window.supabase;
  window._skyloDb = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  });

  // =========================================================================
  // Insert order — tries anon sign-in first so JWT has 'anon' role claim,
  // then falls back to raw REST with explicit apikey header.
  // =========================================================================
  async function insertOrderREST(payload) {
    const baseHeaders = {
      'Content-Type': 'application/json',
      'apikey':        SUPABASE_KEY,
    };

    // Method 1 (Recommended & RLS-safe): call SECURITY DEFINER RPC `create_skylo_order`
    try {
      const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/create_skylo_order`, {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({
          p_customer_name:    payload.customer_name,
          p_customer_email:   payload.customer_email,
          p_customer_phone:   payload.customer_phone,
          p_shipping_address: payload.shipping_address,
          p_notes:            payload.notes,
          p_items:            payload.items,
          p_subtotal:         payload.subtotal
        })
      });
      if (rpcRes.ok) {
        const id = await rpcRes.json();
        return [{ id: typeof id === 'string' ? id : (id?.id || null) }];
      }
    } catch (_) { /* fall back to direct REST INSERT */ }

    // Method 2: direct table INSERT (return=representation, then return=minimal)
    let res = await fetch(`${SUPABASE_URL}/rest/v1/orders`, {
      method: 'POST',
      headers: { ...baseHeaders, 'Prefer': 'return=representation' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      return await res.json();
    }

    const errBody = await res.json().catch(() => ({ message: res.statusText }));
    const errMsg = String(errBody.message || errBody.hint || errBody.details || res.statusText);
    if (res.status === 401 || res.status === 403 || errMsg.toLowerCase().includes('row-level security')) {
      const minRes = await fetch(`${SUPABASE_URL}/rest/v1/orders`, {
        method: 'POST',
        headers: { ...baseHeaders, 'Prefer': 'return=minimal' },
        body: JSON.stringify(payload)
      });
      if (minRes.ok) {
        return [{ id: null }];
      }
    }

    throw new Error(errMsg);
  }

  // =========================================================================
  // Checkout Modal Logic
  // =========================================================================
  const checkoutBtn       = document.getElementById('checkoutBtn');
  const checkoutModal     = document.getElementById('checkoutModal');
  const checkoutOverlay   = document.getElementById('checkoutOverlay');
  const checkoutCloseBtn  = document.getElementById('checkoutCloseBtn');
  const checkoutForm      = document.getElementById('checkoutForm');
  const checkoutSubmitBtn = document.getElementById('checkoutSubmitBtn');
  const orderSuccessPanel = document.getElementById('orderSuccessPanel');
  const orderIdDisplay    = document.getElementById('orderIdDisplay');

  function openCheckoutModal() {
    const cartItems = window._skyloCart ? window._skyloCart() : [];
    if (cartItems.length === 0) {
      showSkyloToast('Your cart is empty. Add some items first! 🛍️', '⚠️');
      return;
    }
    if (checkoutModal) {
      checkoutModal.classList.add('open');
      checkoutOverlay.classList.add('open');
      document.body.style.overflow = 'hidden';
      if (orderSuccessPanel) orderSuccessPanel.style.display = 'none';
      if (checkoutForm) checkoutForm.style.display = '';
      if (checkoutSubmitBtn) {
        checkoutSubmitBtn.disabled = false;
        checkoutSubmitBtn.textContent = '🛒 Place Order';
      }
    }
  }

  function closeCheckoutModal() {
    if (checkoutModal) {
      checkoutModal.classList.remove('open');
      checkoutOverlay.classList.remove('open');
      document.body.style.overflow = '';
    }
  }

  if (checkoutBtn)      checkoutBtn.addEventListener('click', openCheckoutModal);
  if (checkoutCloseBtn) checkoutCloseBtn.addEventListener('click', closeCheckoutModal);
  if (checkoutOverlay)  checkoutOverlay.addEventListener('click', e => { if (e.target === checkoutOverlay) closeCheckoutModal(); });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && checkoutModal?.classList.contains('open')) closeCheckoutModal(); });

  // =========================================================================
  // Form Submit → Save Order
  // =========================================================================
  if (checkoutForm) {
    checkoutForm.addEventListener('submit', async function (e) {
      e.preventDefault();

      const name    = document.getElementById('ckName').value.trim();
      const email   = document.getElementById('ckEmail').value.trim();
      const phone   = document.getElementById('ckPhone').value.trim();
      const address = document.getElementById('ckAddress').value.trim();
      const notes   = document.getElementById('ckNotes').value.trim();

      if (!name || !email || !address) {
        showSkyloToast('Please fill in all required fields.', '⚠️');
        return;
      }

      const cartItems = window._skyloCart ? window._skyloCart() : [];
      const subtotal  = cartItems.reduce((acc, item) => acc + item.price * item.qty, 0);

      if (cartItems.length === 0) {
        showSkyloToast('Your cart is empty!', '⚠️');
        return;
      }

      checkoutSubmitBtn.disabled = true;
      checkoutSubmitBtn.textContent = '⏳ Placing Order…';

      const orderPayload = {
        customer_name:    name,
        customer_email:   email,
        customer_phone:   phone || null,
        shipping_address: address,
        notes:            notes || null,
        items:            cartItems,
        subtotal:         parseFloat(subtotal.toFixed(2)),
        status:           'pending',
        payment_method:   'cod',
        payment_status:   'unpaid'
      };

      try {
        let data;
        try {
          data = await insertOrderREST(orderPayload);
        } catch (firstErr) {
          // Graceful fallback if payment columns migration hasn't been applied yet
          const fallbackPayload = { ...orderPayload };
          delete fallbackPayload.payment_method;
          delete fallbackPayload.payment_status;
          data = await insertOrderREST(fallbackPayload);
        }
        const orderId = Array.isArray(data) && data[0] ? data[0].id : null;

        // Clear cart
        if (window._skyloCartClear) window._skyloCartClear();

        // Show success panel
        if (checkoutForm) checkoutForm.style.display = 'none';
        if (orderSuccessPanel) {
          orderSuccessPanel.style.display = 'flex';
          if (orderIdDisplay && orderId) {
            orderIdDisplay.textContent = orderId.substring(0, 8).toUpperCase();
          }
        }
        checkoutForm.reset();

      } catch (err) {
        console.error('[Skylo] Order error:', err);
        checkoutSubmitBtn.disabled = false;
        checkoutSubmitBtn.textContent = '🛒 Place Order';
        showSkyloToast('Order failed: ' + err.message + '. Please run the Supabase SQL setup.', '✗');
      }
    });
  }

  // =========================================================================
  // Toast helper
  // =========================================================================
  function showSkyloToast(msg, icon) {
    const toast  = document.getElementById('toastNotification');
    const msgEl  = document.getElementById('toastMessage');
    const iconEl = document.getElementById('toastIcon');
    if (!toast || !msgEl) return;
    msgEl.textContent = msg;
    if (iconEl) iconEl.textContent = icon || '✓';
    toast.classList.add('show');
    clearTimeout(window._skyloToastTimer);
    window._skyloToastTimer = setTimeout(() => toast.classList.remove('show'), 4500);
  }

})();
