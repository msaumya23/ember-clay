/* Ember & Clay sample shop: cart, product rendering and small interactions.
   Pages stay static HTML; this script fills in product grids and the cart.
   The cart lives in localStorage when the browser allows it, in memory otherwise. */
(function () {
  'use strict';

  const S = window.SHOP;
  if (!S) return;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const money = new Intl.NumberFormat(S.locale, { style: 'currency', currency: S.currency, maximumFractionDigits: 0 });
  const fmt = (n) => money.format(n);
  const byId = (id) => S.products.find((p) => p.id === id);
  const img = (p, glaze) => `images/products/${p.id}-${glaze || p.glazes[0]}.svg`;
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
  const ICON_ARROW = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function stars(r) {
    const full = Math.round(r);
    return `<span class="stars" aria-hidden="true">${'★'.repeat(full)}${'☆'.repeat(5 - full)}</span>`;
  }

  /* ---------------- cart store ---------------- */
  const KEY = 'ember-clay-cart';
  let memory = [];

  function clean(items) {
    if (!Array.isArray(items)) return [];
    return items
      .filter((i) => i && byId(i.id) && byId(i.id).glazes.includes(i.glaze) && Number.isInteger(i.qty) && i.qty > 0)
      .map((i) => ({ id: i.id, glaze: i.glaze, qty: Math.min(i.qty, S.maxQty) }));
  }

  const cart = {
    read() {
      try {
        const raw = localStorage.getItem(KEY);
        return raw ? clean(JSON.parse(raw)) : clean(memory);
      } catch (e) {
        return clean(memory);
      }
    },
    write(items) {
      memory = clean(items);
      try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch (e) { /* private mode: keep it in memory */ }
      renderCount();
    },
    add(id, glaze, qty) {
      const items = cart.read();
      const hit = items.find((i) => i.id === id && i.glaze === glaze);
      if (hit) hit.qty = Math.min(hit.qty + qty, S.maxQty);
      else items.push({ id, glaze, qty: Math.min(qty, S.maxQty) });
      cart.write(items);
    },
    setQty(id, glaze, qty) {
      const items = cart.read();
      const hit = items.find((i) => i.id === id && i.glaze === glaze);
      if (hit) hit.qty = Math.max(1, Math.min(qty, S.maxQty));
      cart.write(items);
    },
    remove(id, glaze) {
      cart.write(cart.read().filter((i) => !(i.id === id && i.glaze === glaze)));
    },
    count() {
      return cart.read().reduce((n, i) => n + i.qty, 0);
    },
    subtotal() {
      return cart.read().reduce((sum, i) => sum + byId(i.id).price * i.qty, 0);
    }
  };

  function renderCount() {
    const n = cart.count();
    $$('[data-cart-count]').forEach((el) => {
      el.textContent = n > 99 ? '99+' : String(n);
      el.hidden = n === 0;
    });
    $$('[data-cart-link]').forEach((el) => {
      el.setAttribute('aria-label', n ? `Cart, ${n} ${n === 1 ? 'item' : 'items'}` : 'Cart, empty');
    });
  }

  /* ---------------- orders (sample checkout) ----------------
     Checkout saves the order here, empties the cart and opens thank-you.html.
     The thank-you page pushes one GA4-style "purchase" event to window.dataLayer
     per order, so tag managers and pixels can be wired up for training. */
  const ORDER_KEY = 'ember-clay-last-order';
  const ORDER_ID = /^EC-\d{6}-\d{4}$/;

  const shippingFor = (sub) => (sub >= S.freeShippingFrom ? 0 : S.shippingFee);

  function saveOrder(order) {
    try { localStorage.setItem(ORDER_KEY, JSON.stringify(order)); } catch (e) { /* storage blocked */ }
  }

  function placeOrder(items) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const id = `EC-${String(now.getFullYear()).slice(2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${Math.floor(1000 + Math.random() * 9000)}`;
    const lines = items.map((i) => ({ id: i.id, glaze: i.glaze, qty: i.qty, price: byId(i.id).price }));
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const shipping = shippingFor(subtotal);
    const order = { id, placed: now.toISOString(), lines, subtotal, shipping, total: subtotal + shipping, currency: S.currency, tracked: false };
    saveOrder(order);
    return order;
  }

  function readOrder() {
    let o;
    try { o = JSON.parse(localStorage.getItem(ORDER_KEY) || 'null'); } catch (e) { return null; }
    if (!o || typeof o.id !== 'string' || !ORDER_ID.test(o.id) || !Array.isArray(o.lines)) return null;
    o.lines = o.lines
      .filter((l) => l && byId(l.id) && byId(l.id).glazes.includes(l.glaze) && Number.isInteger(l.qty) && l.qty > 0)
      .map((l) => ({ id: l.id, glaze: l.glaze, qty: Math.min(l.qty, S.maxQty), price: Number.isFinite(l.price) ? l.price : byId(l.id).price }));
    if (!o.lines.length) return null;
    o.subtotal = o.lines.reduce((s, l) => s + l.price * l.qty, 0);
    o.shipping = shippingFor(o.subtotal);
    o.total = o.subtotal + o.shipping;
    o.currency = S.currency;
    const placed = new Date(o.placed);
    o.placed = Number.isNaN(placed.getTime()) ? new Date().toISOString() : placed.toISOString();
    o.tracked = o.tracked === true;
    return o;
  }

  function addWorkingDays(date, n) {
    const d = new Date(date);
    while (n > 0) {
      d.setDate(d.getDate() + 1);
      if (d.getDay() !== 0 && d.getDay() !== 6) n -= 1;
    }
    return d;
  }

  function etaRange(placed) {
    const a = addWorkingDays(placed, 6);
    const b = addWorkingDays(placed, 9);
    const dm = { day: 'numeric', month: 'short' };
    if (a.getMonth() === b.getMonth()) return `${a.getDate()} to ${b.toLocaleDateString(S.locale, dm)}`;
    return `${a.toLocaleDateString(S.locale, dm)} to ${b.toLocaleDateString(S.locale, dm)}`;
  }

  function trackPurchase(order) {
    if (order.tracked) return;
    // event_id = transaction id so Pixel + Conversions API deduplicate the Purchase.
    const evt = EC.push('purchase', { event_id: order.id }, {
      transaction_id: order.id,
      value: order.subtotal,
      shipping: order.shipping,
      currency: order.currency,
      items: order.lines.map((l) => EC.item(byId(l.id), l.glaze, l.qty))
    });
    evt.event_id = order.id;
    order.tracked = true;
    saveOrder(order);
  }

  function clampQty(v) {
    const n = parseInt(v, 10);
    if (!Number.isFinite(n) || n < 1) return 1;
    return Math.min(n, S.maxQty);
  }

  /* ---------------- toast ---------------- */
  let toastTimer;
  function toast(msg, linkText, href) {
    const t = $('#toast');
    if (!t) return;
    t.innerHTML = `<span>${esc(msg)}</span>${href ? `<a href="${href}">${esc(linkText)}</a>` : ''}`;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 4000);
  }

  /* ---------------- product card ---------------- */
  function card(p) {
    const first = S.glazes[p.glazes[0]];
    const second = p.glazes[1];
    const badge = p.badge ? `<span class="badge${p.badge === 'New' ? ' is-new' : ''}">${esc(p.badge)}</span>` : '';
    const dots = p.glazes.map((g) => `<i style="--c:${S.glazes[g].hex}" title="${esc(S.glazes[g].name)}"></i>`).join('');
    return `<article class="card">
  <a class="card-link" href="product.html?id=${p.id}">
    <div class="card-media">
      ${badge}
      <img src="${img(p)}" alt="${esc(p.name)} in ${esc(first.name)} glaze" width="800" height="800" loading="lazy">
      ${second ? `<img class="alt" src="${img(p, second)}" alt="" width="800" height="800" loading="lazy">` : ''}
    </div>
    <div class="card-body">
      <h3 class="card-title">${esc(p.name)}</h3>
      <p class="card-sub">${esc(p.subtitle)}</p>
      <div class="card-meta">
        <span class="price">${fmt(p.price)}</span>
        <span class="dots" role="img" aria-label="Available in ${p.glazes.length} glazes">${dots}</span>
      </div>
    </div>
  </a>
</article>`;
  }

  function listEvent(list, id, products) {
    if (!window.EC || !products.length) return;
    EC.push('view_item_list', {}, { item_list_id: id, item_list_name: list, currency: S.currency,
      items: products.map((p, i) => Object.assign(EC.item(p, null, 1, i), { item_list_id: id, item_list_name: list })) });
  }
  // Clicking any product card fires select_item.
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('.card-link');
    if (!a || !window.EC) return;
    const m = /id=([\w-]+)/.exec(a.getAttribute('href') || '');
    const p = m && byId(m[1]);
    if (p) EC.push('select_item', {}, { currency: S.currency, items: [EC.item(p, null, 1)] });
  });

  /* ---------------- shared chrome ---------------- */
  function initChrome() {
    const header = $('.site-header');
    const toggle = $('.menu-toggle');
    if (header && toggle) {
      const setOpen = (open) => {
        header.classList.toggle('open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      };
      toggle.addEventListener('click', () => setOpen(!header.classList.contains('open')));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
      document.addEventListener('click', (e) => { if (!header.contains(e.target)) setOpen(false); });
    }

    $$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });

    $$('form[data-newsletter]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const email = $('input[type="email"]', form);
        if (email && !email.checkValidity()) { email.reportValidity(); return; }
        if (window.EC) EC.push('sign_up', { method: 'newsletter' });
        form.innerHTML = '<p class="form-success" role="status">Thank you, you are on the list. Look out for our next kiln opening.</p>';
      });
    });

    const contact = $('form[data-contact]');
    if (contact) {
      contact.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!contact.checkValidity()) { contact.reportValidity(); return; }
        if (window.EC) EC.push('generate_lead', { currency: S.currency, value: 500, lead_source: 'contact_form', lead_topic: ($('#c-topic', contact) || {}).value || '' });
        const name = ($('#c-name', contact).value || '').trim().split(/\s+/)[0];
        const done = $('#contact-done');
        $('#contact-done-name').textContent = name || 'there';
        contact.hidden = true;
        done.hidden = false;
        done.focus();
      });
    }

    window.addEventListener('storage', (e) => {
      if (e.key !== KEY) return;
      renderCount();
      if (document.body.dataset.page === 'cart' && typeof renderCart === 'function') renderCart();
    });

    renderCount();
  }

  /* ---------------- home ---------------- */
  function initHome() {
    const grid = $('#bestsellers');
    if (grid) { const l = S.featured.map(byId).filter(Boolean); grid.innerHTML = l.map(card).join(''); listEvent('Bestsellers', 'bestsellers', l); }
  }

  /* ---------------- shop ---------------- */
  const SORTS = {
    featured: (a, b) => S.products.indexOf(a) - S.products.indexOf(b),
    'price-asc': (a, b) => a.price - b.price,
    'price-desc': (a, b) => b.price - a.price,
    name: (a, b) => a.name.localeCompare(b.name)
  };

  function initShop() {
    const grid = $('#shop-grid');
    const select = $('#sort');
    const params = new URLSearchParams(location.search);
    let cat = S.categories[params.get('cat')] ? params.get('cat') : 'all';
    let sort = SORTS[params.get('sort')] ? params.get('sort') : 'featured';
    select.value = sort;

    $$('.chip').forEach((chip) => {
      const c = chip.dataset.cat;
      const n = c === 'all' ? S.products.length : S.products.filter((p) => p.category === c).length;
      $('.n', chip).textContent = n;
      chip.addEventListener('click', () => { cat = c; render(true); });
    });
    select.addEventListener('change', () => { sort = select.value; render(true); });

    function render(updateUrl) {
      const list = S.products.filter((p) => cat === 'all' || p.category === cat).sort(SORTS[sort]);
      grid.innerHTML = list.map(card).join('');
      listEvent(c ? c.name : 'Shop all', cat === 'all' ? 'shop_all' : cat, list);
      $('#result-count').textContent = `${list.length} ${list.length === 1 ? 'piece' : 'pieces'}`;

      const c = S.categories[cat];
      $('#shop-title').textContent = c ? c.name : 'Shop all';
      $('#shop-blurb').textContent = c ? c.blurb : S.allBlurb;
      $('#crumb-current').textContent = c ? c.name : 'Shop all';
      document.title = `${c ? c.name : 'Shop all'} | ${S.name}`;
      $$('.chip').forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.cat === cat)));

      $$('.nav-links a').forEach((a) => {
        const u = new URL(a.getAttribute('href'), location.href);
        if (!/shop\.html$/.test(u.pathname)) return;
        if ((u.searchParams.get('cat') || 'all') === cat) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });

      if (updateUrl) {
        try {
          const u = new URL(location.href);
          if (cat === 'all') u.searchParams.delete('cat'); else u.searchParams.set('cat', cat);
          if (sort === 'featured') u.searchParams.delete('sort'); else u.searchParams.set('sort', sort);
          history.replaceState(null, '', u);
        } catch (e) { /* file:// in some browsers */ }
      }
    }
    render(false);
  }

  /* ---------------- product detail ---------------- */
  function initProduct() {
    const params = new URLSearchParams(location.search);
    const p = byId(params.get('id'));
    if (!p) {
      $('#pdp-wrap').hidden = true;
      $('#related-wrap').hidden = true;
      $('#not-found').hidden = false;
      document.title = `Piece not found | ${S.name}`;
      return;
    }

    const cat = S.categories[p.category];
    let glaze = p.glazes.includes(params.get('glaze')) ? params.get('glaze') : p.glazes[0];

    document.title = `${p.name} | ${S.name}`;
    const meta = $('meta[name="description"]');
    if (meta) meta.setAttribute('content', p.short);

    const crumbCat = $('#crumb-cat');
    crumbCat.innerHTML = `<a href="shop.html?cat=${p.category}">${esc(cat.name)}</a>`;
    $('#crumb-name').textContent = p.name;
    $('#p-cat').textContent = cat.name;
    $('#p-name').textContent = p.name;
    $('#p-sub').textContent = p.subtitle;
    $('#p-rating').innerHTML = `${stars(p.rating)}<span>${p.rating.toFixed(1)} from ${p.reviews} reviews</span>`;
    $('#p-price').innerHTML = `${fmt(p.price)}<small>incl. GST</small>`;
    $('#p-short').textContent = p.short;
    $('#p-desc').textContent = p.description;
    $('#p-details').innerHTML = p.details.map((d) => `<li>${esc(d)}</li>`).join('');
    $('#p-dims').textContent = p.dimensions;
    $('#p-care').textContent = p.care || S.care;

    $$('.nav-links a').forEach((a) => {
      if (a.getAttribute('href') === `shop.html?cat=${p.category}`) a.setAttribute('aria-current', 'page');
    });

    const main = $('#p-image');
    const thumbs = $('#p-thumbs');
    thumbs.innerHTML = p.glazes.map((g) => `<button type="button" class="thumb" data-glaze="${g}" aria-label="Show ${esc(S.glazes[g].name)} glaze" aria-pressed="false">
      <img src="${img(p, g)}" alt="" width="800" height="800"></button>`).join('');
    $('#p-swatches').innerHTML = p.glazes.map((g) => `<label class="swatch" title="${esc(S.glazes[g].name)}">
      <input type="radio" name="glaze" value="${g}"><span class="dot" style="--c:${S.glazes[g].hex}"></span>
      <span class="sr-only">${esc(S.glazes[g].name)}</span></label>`).join('');

    function select(g, updateUrl) {
      glaze = g;
      main.src = img(p, g);
      main.alt = `${p.name} in ${S.glazes[g].name} glaze`;
      $('#p-glaze-name').textContent = S.glazes[g].name;
      $$('.thumb', thumbs).forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.glaze === g)));
      $$('input[name="glaze"]').forEach((r) => { r.checked = r.value === g; });
      if (updateUrl) {
        try {
          const u = new URL(location.href);
          u.searchParams.set('glaze', g);
          history.replaceState(null, '', u);
        } catch (e) { /* ignore */ }
      }
    }
    thumbs.addEventListener('click', (e) => {
      const b = e.target.closest('.thumb');
      if (b) select(b.dataset.glaze, true);
    });
    $('#p-swatches').addEventListener('change', (e) => {
      if (e.target.name === 'glaze') select(e.target.value, true);
    });
    select(glaze, false);

    const qty = $('#qty');
    const minus = $('#qty-minus');
    const syncQty = () => { qty.value = clampQty(qty.value); minus.disabled = Number(qty.value) <= 1; };
    minus.addEventListener('click', () => { qty.value = clampQty(qty.value) - 1; syncQty(); });
    $('#qty-plus').addEventListener('click', () => { qty.value = clampQty(qty.value) + 1; syncQty(); });
    qty.addEventListener('change', syncQty);
    syncQty();

    $('#buy-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = clampQty(qty.value);
      cart.add(p.id, glaze, q);
      if (window.EC) EC.push('add_to_cart', {}, { currency: S.currency, value: p.price * q, items: [EC.item(p, glaze, q)] });
      toast(`Added ${q} × ${p.name}, ${S.glazes[glaze].name}`, 'View cart', 'cart.html');
    });

    if (window.EC) EC.push('view_item', {}, { currency: S.currency, value: p.price, items: [EC.item(p, glaze, 1)] });

    const related = S.products
      .filter((x) => x.category === p.category && x.id !== p.id)
      .concat(S.products.filter((x) => x.category !== p.category))
      .slice(0, 4);
    $('#related').innerHTML = related.map(card).join('');
  }

  /* ---------------- cart ---------------- */
  let renderCart = null;

  function initCart() {
    const list = $('#cart-items');
    const layout = $('#cart-layout');
    const empty = $('#cart-empty');

    renderCart = function () {
      const items = cart.read();
      const n = items.reduce((s, i) => s + i.qty, 0);
      layout.hidden = n === 0;
      empty.hidden = n > 0;
      $('#cart-sub').textContent = n ? `${n} ${n === 1 ? 'piece' : 'pieces'} ready to go home with you.` : 'Nothing in here yet.';

      const inCart = new Set(items.map((i) => i.id));
      const suggest = S.products.filter((p) => !inCart.has(p.id));
      $('#cart-suggest').innerHTML = suggest
        .sort((a, b) => S.featured.indexOf(b.id) - S.featured.indexOf(a.id))
        .slice(0, 4)
        .map(card)
        .join('');

      if (!n) return;

      list.innerHTML = items.map((i) => {
        const p = byId(i.id);
        const g = S.glazes[i.glaze];
        const href = `product.html?id=${p.id}&amp;glaze=${i.glaze}`;
        return `<li class="cart-item" data-id="${p.id}" data-glaze="${i.glaze}">
  <a href="${href}" tabindex="-1"><img src="${img(p, i.glaze)}" alt="${esc(p.name)} in ${esc(g.name)} glaze" width="800" height="800"></a>
  <div>
    <h3><a href="${href}">${esc(p.name)}</a></h3>
    <p class="meta">${esc(g.name)} glaze · ${fmt(p.price)} each</p>
    <div class="item-controls">
      <div class="qty small">
        <button type="button" data-act="dec" aria-label="One fewer ${esc(p.name)}"${i.qty <= 1 ? ' disabled' : ''}>−</button>
        <input type="number" min="1" max="${S.maxQty}" value="${i.qty}" inputmode="numeric" aria-label="Quantity of ${esc(p.name)}">
        <button type="button" data-act="inc" aria-label="One more ${esc(p.name)}"${i.qty >= S.maxQty ? ' disabled' : ''}>+</button>
      </div>
      <button type="button" class="remove" data-act="remove">Remove</button>
    </div>
  </div>
  <p class="line-total">${fmt(p.price * i.qty)}</p>
</li>`;
      }).join('');

      const sub = cart.subtotal();
      const ship = shippingFor(sub);
      const left = Math.max(0, S.freeShippingFrom - sub);
      $('#sum-sub').textContent = fmt(sub);
      $('#sum-ship').textContent = ship ? fmt(ship) : 'Free';
      $('#sum-total').textContent = fmt(sub + ship);
      $('#ship-msg').innerHTML = left
        ? `Add <strong>${fmt(left)}</strong> more for free shipping.`
        : 'Nice, your order ships <strong>free</strong>.';
      $('#ship-bar').style.width = `${Math.min(100, (sub / S.freeShippingFrom) * 100)}%`;
    };

    list.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const li = btn.closest('.cart-item');
      const { id, glaze } = li.dataset;
      const item = cart.read().find((i) => i.id === id && i.glaze === glaze);
      if (!item) return;
      if (btn.dataset.act === 'remove') {
        if (window.EC) EC.push('remove_from_cart', {}, { currency: S.currency, value: byId(id).price * item.qty, items: [EC.item(byId(id), glaze, item.qty)] });
        cart.remove(id, glaze);
        toast(`Removed ${byId(id).name}`);
      } else {
        cart.setQty(id, glaze, item.qty + (btn.dataset.act === 'inc' ? 1 : -1));
      }
      renderCart();
      const again = $(`.cart-item[data-id="${id}"][data-glaze="${glaze}"] button[data-act="${btn.dataset.act}"]`);
      if (again && !again.disabled) again.focus();
    });

    list.addEventListener('change', (e) => {
      if (!e.target.matches('input[type="number"]')) return;
      const { id, glaze } = e.target.closest('.cart-item').dataset;
      cart.setQty(id, glaze, clampQty(e.target.value));
      renderCart();
    });

    $('#checkout').addEventListener('click', () => {
      const items = cart.read();
      if (!items.length) return;
      if (window.EC) EC.push('begin_checkout', {}, { currency: S.currency, value: cart.subtotal(), items: items.map((i) => EC.item(byId(i.id), i.glaze, i.qty)) });
      const order = placeOrder(items);
      cart.write([]);
      location.href = `thank-you.html?order=${encodeURIComponent(order.id)}`;
    });

    renderCart();
  }

  /* ---------------- thank-you ---------------- */
  function initThanks() {
    const raw = new URLSearchParams(location.search).get('order') || '';
    const urlId = ORDER_ID.test(raw) ? raw : null;
    let order = readOrder();
    if (order && urlId && order.id !== urlId) order = null;

    const bought = new Set(order ? order.lines.map((l) => l.id) : []);
    $('#thanks-suggest').innerHTML = S.products
      .filter((p) => !bought.has(p.id))
      .sort((a, b) => S.featured.indexOf(b.id) - S.featured.indexOf(a.id))
      .slice(0, 4)
      .map(card)
      .join('');

    if (!order && !urlId) {
      $('#no-order').hidden = false;
      document.title = `No recent order | ${S.name}`;
      return;
    }

    $('#order-done').hidden = false;
    $('#order-id').textContent = order ? order.id : urlId;
    if (!order) {
      // Order number arrived in the URL but this browser holds no details (e.g. storage blocked).
      $('#order-summary').hidden = true;
      $('#order-date-wrap').hidden = true;
      $('#order-eta-wrap').hidden = true;
      return;
    }

    const placed = new Date(order.placed);
    $('#order-date').textContent = placed.toLocaleDateString(S.locale, { day: 'numeric', month: 'short', year: 'numeric' });
    $('#order-eta').textContent = etaRange(placed);
    $('#order-lines').innerHTML = order.lines.map((l) => {
      const p = byId(l.id);
      return `<li class="order-line">
  <img src="${img(p, l.glaze)}" alt="" width="800" height="800">
  <div><b>${esc(p.name)}</b><span>${esc(S.glazes[l.glaze].name)} glaze · Qty ${l.qty}</span></div>
  <span class="price">${fmt(l.price * l.qty)}</span>
</li>`;
    }).join('');
    $('#os-sub').textContent = fmt(order.subtotal);
    $('#os-ship').textContent = order.shipping ? fmt(order.shipping) : 'Free';
    $('#os-total').textContent = fmt(order.total);

    trackPurchase(order);
  }

  /* ---------------- boot ---------------- */
  function boot() {
    initChrome();
    const page = document.body.dataset.page;
    if (page === 'home') initHome();
    if (page === 'shop') initShop();
    if (page === 'product') initProduct();
    if (page === 'cart') initCart();
    if (page === 'thanks') initThanks();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
