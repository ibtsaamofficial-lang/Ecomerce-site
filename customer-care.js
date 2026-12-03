/**
 * Skylo — Dedicated Customer Care Page Logic
 * Handles cloud parallax, FAQ accordion, mobile nav drawer, and validated contact form.
 */
(function () {
  'use strict';

  // ── 1. Subtle Cloud Parallax on Scroll ─────────────────────────────────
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

  // ── 2. Mobile Navigation Drawer Toggle ─────────────────────────────────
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

  // ── 3. FAQ Accordion ───────────────────────────────────────────────────
  const faqItems = document.querySelectorAll('.faq-item');
  faqItems.forEach(item => {
    const btn = item.querySelector('.faq-question');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const willOpen = !item.classList.contains('open');
      faqItems.forEach(other => {
        other.classList.remove('open');
        const ob = other.querySelector('.faq-question');
        if (ob) ob.setAttribute('aria-expanded', 'false');
      });
      if (willOpen) {
        item.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  // ── 4. Contact Form Validation & Submission ────────────────────────────
  const form     = document.getElementById('customerCareForm');
  const nameEl   = document.getElementById('careName');
  const emailEl  = document.getElementById('careEmail');
  const orderEl  = document.getElementById('careOrderId');
  const msgEl    = document.getElementById('careMessage');
  const feedback = document.getElementById('careFeedback');

  function showFeedback(type, text) {
    if (!feedback) return;
    feedback.className = 'care-feedback ' + type;
    feedback.textContent = text;
    feedback.style.display = 'block';
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      const name    = nameEl.value.trim();
      const email   = emailEl.value.trim();
      const orderId = orderEl.value.trim();
      const message = msgEl.value.trim();

      if (!name || name.length < 2) {
        showFeedback('error', '⚠️ Please enter your full name.');
        nameEl.focus();
        return;
      }

      if (!email || !isValidEmail(email)) {
        showFeedback('error', '⚠️ Please enter a valid email address.');
        emailEl.focus();
        return;
      }

      if (!message || message.length < 10) {
        showFeedback('error', '⚠️ Please enter a message (at least 10 characters) so our team can assist you.');
        msgEl.focus();
        return;
      }

      const refNote = orderId ? ` regarding order #${orderId}` : '';
      showFeedback(
        'success',
        `✅ Thank you, ${name}! Your support request${refNote} has been received. Our Customer Care team (+92 03367657232 / skylosupport@gmail.com) will reply to ${email} shortly.`
      );
      form.reset();
    });
  }
})();
