/* Ember & Clay tracking layer (training).
   Loads FIRST on every page, before Adobe Tags / GTM, so window.dataLayer exists.
   Provides: consent defaults (Consent Mode v2), consent banner, page_view and a
   single EC.push() helper that all GA4 / Ads / Meta events go through.
   Every event carries an event_id so Meta Pixel and Conversions API can deduplicate. */
(function () {
  'use strict';
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;

  var CK = 'ec-consent';
  var saved = null;
  try { saved = localStorage.getItem(CK); } catch (e) { /* storage blocked */ }
  var granted = saved === 'granted';

  // Consent Mode v2 defaults: everything denied until the visitor chooses.
  gtag('consent', 'default', {
    ad_storage: granted ? 'granted' : 'denied',
    analytics_storage: granted ? 'granted' : 'denied',
    ad_user_data: granted ? 'granted' : 'denied',
    ad_personalization: granted ? 'granted' : 'denied',
    wait_for_update: 500
  });

  var EC = window.EC = {
    consent: saved || 'unset',
    uid: function (p) { return (p || 'ec') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); },
    // Push a GA4-style event. Ecommerce object is cleared first (GTM best practice).
    push: function (name, params, ecommerce) {
      var evt = Object.assign({ event: name, event_id: EC.uid(name), consent_state: EC.consent, page_type: document.body.dataset.page || 'other' }, params || {});
      if (ecommerce) { window.dataLayer.push({ ecommerce: null }); evt.ecommerce = ecommerce; }
      window.dataLayer.push(evt);
      return evt;
    },
    // Convert a catalogue product (+ glaze, qty) into a GA4 item.
    item: function (p, glaze, qty, index) {
      var S = window.SHOP;
      var it = { item_id: p.id, item_name: p.name, item_category: S.categories[p.category].name, price: p.price, quantity: qty || 1, currency: S.currency };
      if (glaze) it.item_variant = S.glazes[glaze].name;
      if (index !== undefined) it.index = index;
      return it;
    }
  };

  function setConsent(state) {
    var v = state === 'granted' ? 'granted' : 'denied';
    try { localStorage.setItem(CK, state); } catch (e) { /* ignore */ }
    EC.consent = state;
    gtag('consent', 'update', { ad_storage: v, analytics_storage: v, ad_user_data: v, ad_personalization: v });
    window.dataLayer.push({ event: 'consent_update', consent_state: state });
    var b = document.getElementById('ec-consent'); if (b) b.remove();
  }
  EC.setConsent = setConsent;

  function banner() {
    if (saved) return;
    var d = document.createElement('div');
    d.id = 'ec-consent';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', 'Cookie consent');
    d.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;z-index:9999;max-width:560px;margin:auto;background:#2b2622;color:#f7f2ea;padding:16px 18px;border-radius:12px;font:14px/1.45 Inter,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.3)';
    d.innerHTML = '<p style="margin:0 0 12px">We use cookies for analytics and advertising measurement. You can accept or decline; the shop works either way.</p>' +
      '<button type="button" id="ec-accept" style="margin-right:8px;padding:8px 16px;border:0;border-radius:8px;background:#b4532f;color:#fff;cursor:pointer">Accept</button>' +
      '<button type="button" id="ec-decline" style="padding:8px 16px;border:1px solid #f7f2ea;border-radius:8px;background:transparent;color:#f7f2ea;cursor:pointer">Decline</button>';
    document.body.appendChild(d);
    document.getElementById('ec-accept').onclick = function () { setConsent('granted'); };
    document.getElementById('ec-decline').onclick = function () { setConsent('denied'); };
  }

  function pageView() {
    EC.push('page_view', { page_title: document.title, page_location: location.href, page_path: location.pathname + location.search });
  }

  function boot() { banner(); pageView(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
