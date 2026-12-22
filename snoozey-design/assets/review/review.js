/* Client review mode (preview builds only; never in the launch build).
   Added to a built site by scripts/review-inject.mjs, which also writes window.SITE_REVIEW (/_review/config.js).
   A "Review this site" button turns it on. Every element with data-confirm="..." gets a numbered box on the page
   (drawn in a separate overlay layer, so the page layout never changes) and a card in the side panel (a bottom
   sheet on phones): Approve or Change this, plus a note. Answers stay in the client's browser (localStorage).
   The Send tab turns them into one plain text block with stable codes (HOME-1, ABOUT-2, SITE-1) to paste back.
   Always wears the brand's own look, never the client's. */
(function () {
  var R = window.SITE_REVIEW;
  if (!R || !R.pages) return;
  var KEY = 'site-review:' + (R.key || 'site');
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var norm = function (p) { p = p.replace(/index\.html?$/, '').replace(/\.html?$/, ''); return p.slice(-1) === '/' ? p : p + '/'; };
  var codeOf = function (id) { return id.slice(0, id.lastIndexOf('-')); };
  var numPart = function (id) { return id.slice(id.lastIndexOf('-') + 1); };

  var st = { on: false, tab: 'page', items: {} };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if (saved && saved.items) st = Object.assign(st, saved); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  if (/[?&]review=1/.test(location.search)) st.on = true;
  if (/[?&]review=0/.test(location.search)) st.on = false;

  var path = norm(location.pathname);
  var page = R.pages.filter(function (p) { return p.path === path; })[0];
  if (!page) return;

  var root = document.documentElement;
  if (R.toggleOffset) root.style.setProperty('--rv-toggle-offset', R.toggleOffset);
  if (R.layerZ) root.style.setProperty('--rv-layer-z', String(R.layerZ));
  if (R.hide && R.hide.length) {
    var hs = document.createElement('style');
    hs.textContent = R.hide.map(function (s) { return 'html.review-on ' + s; }).join(',') + '{display:none!important}';
    document.head.appendChild(hs);
  }

  var NAMES = R.names || {};
  var SITE = R.siteWide || []; // [{ label, name, hint }] in a fixed order, so SITE-n is the same on every page

  // Items on this page: the page overall, the page's extras, then every [data-confirm] in page order.
  var first = { id: page.code + '-0', page: page.code, name: 'This page overall', hint: 'Layout, photos, anything not listed below', el: null };
  var items = [];
  (page.extras || []).forEach(function (x) {
    var el = null; try { el = $(x.sel); } catch (e) {}
    items.push({ id: null, page: page.code, name: x.name, hint: x.hint || (el ? '' : 'Not shown on this screen size'), el: el });
  });
  var seen = {}, siteSeen = {};
  $$('[data-confirm]').forEach(function (el) {
    if (el.closest('.rv-panel, .rv-layer')) return;
    var raw = el.getAttribute('data-confirm');
    var si = -1;
    SITE.forEach(function (s, i) { if (s.label === raw) si = i; });
    if (si >= 0) {
      if (siteSeen[raw]) { siteSeen[raw].els.push(el); return; }
      siteSeen[raw] = { id: 'SITE-' + (si + 1), page: 'SITE', name: SITE[si].name || NAMES[raw] || raw, hint: SITE[si].hint || 'Shown on every page', el: el, els: [el] };
      return;
    }
    var name = NAMES[raw] || raw;
    seen[name] = (seen[name] || 0) + 1;
    if (seen[name] > 1) name += ' (' + seen[name] + ')';
    var sec = el.closest('section, header, footer, aside, article');
    var h = sec && $('h1, h2, h3', sec);
    items.push({ id: null, page: page.code, name: name, hint: h ? h.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : '', el: el });
  });
  // page order; extras whose element is missing go last
  items.sort(function (a, b) {
    if (!a.el || !b.el) return (a.el ? 0 : 1) - (b.el ? 0 : 1);
    return a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1;
  });
  items.unshift(first);
  var n = 0;
  items.forEach(function (it) { if (!it.id) it.id = page.code + '-' + (++n); });
  var siteItems = Object.keys(siteSeen).map(function (k) { return siteSeen[k]; })
    .sort(function (a, b) { return +numPart(a.id) - +numPart(b.id); });
  var all = items.concat(siteItems);

  function rec(it) { return st.items[it.id] || {}; }
  function setRec(it, patch) {
    var r = Object.assign({}, rec(it), patch, { name: it.name, page: it.page, path: it.page === 'SITE' ? '' : page.path });
    if (!r.s && !(r.n || '').trim()) delete st.items[it.id]; else st.items[it.id] = r;
    save();
  }

  // ---------- UI ----------
  var toggle = document.createElement('button');
  toggle.type = 'button'; toggle.className = 'rv-toggle';
  var panel = document.createElement('aside');
  panel.className = 'rv-panel'; panel.setAttribute('aria-label', 'Site review');
  panel.setAttribute('data-lenis-prevent', ''); // Lenis smooth scroll must not take the panel's wheel and touch scrolling
  var layer = document.createElement('div');
  layer.className = 'rv-layer'; layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer); document.body.appendChild(panel); document.body.appendChild(toggle);

  var order = [];
  (R.groups || []).forEach(function (g) { order = order.concat(g.codes); });
  function pageByCode(code) { return R.pages.filter(function (x) { return x.code === code; })[0]; }
  function pageDone(code) { return Object.keys(st.items).filter(function (k) { return codeOf(k) === code && st.items[k].s; }).length; }
  function totalDone() { return Object.keys(st.items).filter(function (k) { return st.items[k].s; }).length; }
  function pagesStarted() { return R.pages.filter(function (p) { return pageDone(p.code) > 0; }).length; }
  function progress() { return totalDone() + ' reviewed so far, on ' + pagesStarted() + ' of ' + R.pages.length + ' pages'; }
  function numOf(it) { return it.page === 'SITE' ? 'S' + numPart(it.id) : numPart(it.id) === '0' ? '★' : numPart(it.id); }

  function cardHTML(it) {
    var r = rec(it);
    return '<div class="rv-card' + (r.s ? ' is-' + r.s : '') + '" data-id="' + it.id + '">' +
      '<div class="rv-card-top"><span class="rv-num">' + esc(numOf(it)) + '</span><div><b>' + esc(it.name) + '</b>' +
      (it.hint ? '<small>' + esc(it.hint) + '</small>' : '') + '</div>' +
      (it.el ? '<button type="button" class="rv-show" data-show="' + it.id + '">Show me</button>' : '') + '</div>' +
      '<div class="rv-choice" role="group" aria-label="' + esc(it.name) + '">' +
      '<button type="button" data-set="ok" aria-pressed="' + (r.s === 'ok') + '">Approve</button>' +
      '<button type="button" data-set="change" aria-pressed="' + (r.s === 'change') + '">Change this</button></div>' +
      '<textarea rows="2" aria-label="Note on ' + esc(it.name) + '" placeholder="' + (r.s === 'change' ? 'What should change?' : 'Notes (optional)') + '">' + esc(r.n || '') + '</textarea></div>';
  }

  function render() {
    root.classList.toggle('review-on', st.on);
    if (typeof soonLift === 'function') soonLift();
    toggle.innerHTML = '<span class="rv-z" aria-hidden="true">z</span>' + (st.on ? 'Close review' : 'Review this site');
    toggle.setAttribute('aria-expanded', String(st.on));
    if (!st.on) { panel.hidden = true; layer.innerHTML = ''; $$('[data-rv]').forEach(function (e) { e.removeAttribute('data-rv'); }); return; }
    panel.hidden = false;
    var html = '<div class="rv-head"><div><b><span class="rv-mark" aria-label="snoozey">snoo<span class="z">z</span>ey</span> review</b><span class="rv-progress">' + progress() + '</span></div>' +
      '<button type="button" class="rv-x" aria-label="Close review">×</button></div>' +
      '<div class="rv-tabs" role="tablist">' +
      ['page:This page', 'pages:All pages', 'send:Send'].map(function (t) {
        var k = t.split(':');
        return '<button type="button" role="tab" data-tab="' + k[0] + '" aria-selected="' + (st.tab === k[0]) + '">' + k[1] + '</button>';
      }).join('') + '</div><div class="rv-body">';
    if (st.tab === 'page') {
      html += '<p class="rv-help">Tap <b>Approve</b> or <b>Change this</b> on each item, and add a note if you like. The numbered boxes on the page show where each one is. When you\'re done, open <b>Send</b>.</p>' +
        '<h3>' + esc(page.title) + ' <span class="rv-count-page">' + pageDone(page.code) + ' of ' + page.count + '</span></h3>' +
        items.map(cardHTML).join('');
      if (siteItems.length) html += '<h3>Every page <span class="rv-count-site">' + pageDone('SITE') + ' of ' + SITE.length + '</span></h3>' +
        siteItems.map(cardHTML).join('');
      html += '<div class="rv-next">' + nextLink() + '</div>';
    } else if (st.tab === 'pages') {
      if (R.guide) html += '<p class="rv-help">' + esc(R.guide) + '</p>';
      (R.groups || []).forEach(function (g) {
        html += '<h3>' + esc(g.name) + '</h3>' + (g.hint ? '<p class="rv-help rv-small">' + esc(g.hint) + '</p>' : '') + '<ul class="rv-pages">';
        g.codes.forEach(function (code) {
          var p = pageByCode(code); if (!p) return;
          var d = pageDone(code), cls = d === 0 ? '' : d >= p.count ? 'is-done' : 'is-part';
          html += '<li class="' + cls + (p.path === page.path ? ' is-here' : '') + '"><a href="' + esc(p.href || p.path) + '">' + esc(p.title) + '</a><span>' + (d >= p.count ? 'Done' : d + ' of ' + p.count) + '</span></li>';
        });
        html += '</ul>';
      });
    } else {
      var text = summary(), send = R.send || {};
      html += '<p class="rv-help">Copy this and send it to ' + esc(send.to || 'us') + (send.via ? ' on ' + esc(send.via) : '') + '. You can send it more than once: each copy has everything so far.</p>' +
        '<textarea class="rv-out" rows="14" readonly aria-label="Your review, ready to copy">' + esc(text) + '</textarea>' +
        '<div class="rv-actions"><button type="button" class="rv-copy">Copy text</button>' +
        (send.whatsapp !== false ? '<a class="rv-wa" href="https://wa.me/?text=' + encodeURIComponent(text) + '" target="_blank" rel="noopener">Open WhatsApp</a>' : '') +
        (send.email ? '<a class="rv-mail" href="mailto:' + esc(send.email) + '?subject=' + encodeURIComponent((R.site || 'Site') + ' review') + '&body=' + encodeURIComponent(text) + '">Open email</a>' : '') +
        '</div><button type="button" class="rv-clear">Clear my answers</button>';
    }
    panel.innerHTML = html + '</div>';
    placeMarks();
  }

  function nextLink() {
    var nxt = pageByCode(order[order.indexOf(page.code) + 1]);
    return nxt ? 'Next page: <a href="' + esc(nxt.href || nxt.path) + '">' + esc(nxt.title) + ' →</a>' : 'That\'s the last page. Open <b>Send</b> when you\'re ready.';
  }

  function summary() {
    var keys = Object.keys(st.items);
    var lines = [((R.site || 'Site') + ' site review').toUpperCase(), 'Site version: ' + R.version, 'Reviewed: ' + totalDone() + ' items on ' + pagesStarted() + ' of ' + R.pages.length + ' pages', ''];
    var codes = ['SITE'].concat(order);
    keys.forEach(function (k) { if (codes.indexOf(codeOf(k)) < 0) codes.push(codeOf(k)); }); // answers from pages no longer in the build
    codes.forEach(function (code) {
      var ks = keys.filter(function (k) { return codeOf(k) === code; }).sort(function (a, b) { return +numPart(a) - +numPart(b); });
      if (!ks.length) return;
      var p = pageByCode(code);
      lines.push(code === 'SITE' ? '[EVERY PAGE]' : p ? '[' + p.title.toUpperCase() + '  ' + p.path + ']' : '[OLD PAGE ' + code + ']');
      ks.forEach(function (k) {
        var r = st.items[k];
        lines.push(k + ' ' + r.name + ': ' + (r.s === 'ok' ? 'APPROVED' : r.s === 'change' ? 'CHANGE' : 'NOTE'));
        if ((r.n || '').trim()) lines.push('   ' + r.n.trim().replace(/\n+/g, '\n   '));
      });
      lines.push('');
    });
    if (!keys.length) lines.push('(Nothing reviewed yet.)');
    return lines.join('\n').trim();
  }

  // Items inside a fixed or sticky bar (a sticky header, say) get an outline, because a box in the
  // scrolling overlay would slide away from them.
  function inFixed(el) {
    for (var e = el; e && e !== document.body; e = e.parentElement) {
      var p = getComputedStyle(e).position;
      if (p === 'fixed' || p === 'sticky') return true;
    }
    return false;
  }

  // Numbered boxes over the page, placed from each item's position (no change to the page's own layout).
  function placeMarks() {
    if (!st.on) return;
    var sy = window.scrollY, sx = window.scrollX, vw = root.clientWidth, out = '';
    all.forEach(function (it) {
      (it.els || (it.el ? [it.el] : [])).forEach(function (el) {
        var r = rec(it), cls = r.s ? ' is-' + r.s : '';
        if (inFixed(el)) { el.setAttribute('data-rv', r.s || 'open'); return; }
        var b = el.getBoundingClientRect();
        if (!b.width || !b.height) return;
        var L = Math.max(2, b.left + sx - 6), W = Math.min(vw - 4, b.right + sx + 6) - L;
        out += '<div class="rv-box' + cls + '" style="top:' + (b.top + sy - 6) + 'px;left:' + L + 'px;width:' + W + 'px;height:' + (b.height + 12) + 'px"></div>' +
          '<button type="button" class="rv-pin' + cls + '" data-pin="' + it.id + '" style="top:' + (b.top + sy - 16) + 'px;left:' + Math.min(vw - 40, Math.max(4, b.left + sx - 16)) + 'px" tabindex="-1">' + numOf(it) + '</button>';
      });
    });
    layer.style.height = root.scrollHeight + 'px';
    layer.innerHTML = out;
  }

  function byId(id) { return all.filter(function (x) { return x.id === id; })[0]; }
  function focusCard(id) {
    st.tab = 'page'; render();
    var c = $('.rv-card[data-id="' + id + '"]', panel);
    if (c) { c.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.classList.add('is-flash'); setTimeout(function () { c.classList.remove('is-flash'); }, 1200); }
    root.classList.add('rv-sheet-open');
  }

  toggle.addEventListener('click', function () {
    st.on = !st.on; if (st.on) st.tab = 'page'; save(); render();
    if (st.on) root.classList.add('rv-sheet-open');
  });
  layer.addEventListener('click', function (e) {
    var pin = e.target.closest('[data-pin]'); if (pin) focusCard(pin.getAttribute('data-pin'));
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && st.on && root.classList.contains('rv-sheet-open') && window.matchMedia('(max-width: 760px)').matches) root.classList.remove('rv-sheet-open');
  });
  panel.addEventListener('click', function (e) {
    var t = e.target;
    if (t.closest('.rv-head') && !t.closest('.rv-x')) root.classList.add('rv-sheet-open');
    if (t.closest('.rv-x')) { st.on = false; save(); render(); return; }
    var tab = t.closest('[data-tab]');
    if (tab) { st.tab = tab.getAttribute('data-tab'); save(); render(); return; }
    var show = t.closest('[data-show]');
    if (show) {
      var it = byId(show.getAttribute('data-show'));
      if (it && it.el) { it.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); root.classList.remove('rv-sheet-open'); }
      return;
    }
    var set = t.closest('[data-set]');
    if (set) {
      var card = set.closest('.rv-card'), item = byId(card.getAttribute('data-id'));
      var v = set.getAttribute('data-set');
      setRec(item, { s: rec(item).s === v ? '' : v });
      card.outerHTML = cardHTML(item);
      var head = $('.rv-progress', panel); if (head) head.textContent = progress();
      var cp = $('.rv-count-page', panel); if (cp) cp.textContent = pageDone(page.code) + ' of ' + page.count;
      var cs = $('.rv-count-site', panel); if (cs) cs.textContent = pageDone('SITE') + ' of ' + SITE.length;
      placeMarks();
      if (v === 'change' && rec(item).s === 'change') { var ta = $('.rv-card[data-id="' + item.id + '"] textarea', panel); if (ta) ta.focus(); }
      return;
    }
    if (t.closest('.rv-copy')) {
      var out = $('.rv-out', panel), btn = t.closest('.rv-copy');
      var ok = function () { btn.textContent = 'Copied. Now paste it'; setTimeout(function () { btn.textContent = 'Copy text'; }, 2500); };
      var fallback = function () { out.select(); try { document.execCommand('copy'); } catch (e2) {} ok(); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(out.value).then(ok, fallback); else fallback();
      return;
    }
    if (t.closest('.rv-clear')) {
      var b2 = t.closest('.rv-clear');
      if (b2.dataset.sure) { st.items = {}; save(); render(); }
      else { b2.dataset.sure = '1'; b2.textContent = 'Tap again to clear everything'; }
    }
  });
  panel.addEventListener('input', function (e) {
    var ta = e.target;
    if (ta.tagName !== 'TEXTAREA' || ta.classList.contains('rv-out')) return;
    setRec(byId(ta.closest('.rv-card').getAttribute('data-id')), { n: ta.value });
  });

  // Keep the button clear of things that come and go at the bottom of the screen: cookie banners, bars that
  // slide in, chat widgets. The banner must stay usable (it's the visitor's real consent choice), so the button
  // moves up instead: 10px above the highest one that sits under it. Once lifted, it also steps above any page
  // button it would land on. With no clear spot (a consent wall), it hides until the wall goes.
  var AVOID = ['[role="region"][aria-label*="ookie" i]', '#onetrust-banner-sdk', '.cky-consent-container', '#CybotCookiebotDialog']
    .concat(R.hide || [], R.avoid || []);
  var PAGE_BTNS = 'main .btn, main button, main a[class*="btn"], main a[class*="button"], main [role="button"]';
  var GAP = 10, lifting = 0;
  function shown(el) {
    var cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05;
  }
  function liftToggle() {
    lifting = 0;
    if (st.on) return; // the toggle is hidden while the panel is open
    toggle.style.bottom = ''; toggle.style.visibility = '';
    var tr = toggle.getBoundingClientRect(), vh = window.innerHeight, base = vh - tr.bottom, top = vh;
    if (!tr.height || tr.top < vh / 2) return; // hidden, or moved to the top on this page by the project's own CSS
    AVOID.forEach(function (sel) {
      var els = []; try { els = $$(sel); } catch (e) { return; }
      els.forEach(function (el) {
        if (!shown(el) || !inFixed(el)) return;
        var r = el.getBoundingClientRect();
        if (r.height < 2 || r.top >= vh || r.bottom < vh - Math.max(260, vh * 0.4)) return; // only things at the bottom
        if (r.right <= tr.left - GAP || r.left >= tr.right + GAP) return;                     // not under the button
        top = Math.min(top, r.top);
      });
    });
    if (top >= vh) return;
    var bottom = Math.max(base, Math.ceil(vh - top + GAP)), clear = vh - bottom - tr.height >= 8;
    for (var k = 0; clear && k < 4; k++) {
      var bTop = vh - bottom - tr.height, hit = null;
      $$(PAGE_BTNS).forEach(function (el) {
        if (el.closest('.rv-panel, .rv-layer') || !shown(el)) return;
        var r = el.getBoundingClientRect();
        if (!r.height || r.right <= tr.left || r.left >= tr.right || r.bottom <= bTop || r.top >= vh - bottom) return;
        if (!hit || r.top < hit.top) hit = r;
      });
      if (!hit) break;
      var next = Math.ceil(vh - hit.top + GAP);
      if (vh - next - tr.height < 8) break; // no room above that button: stay just above the bar
      bottom = next;
    }
    if (!clear) { toggle.style.visibility = 'hidden'; return; }
    toggle.style.bottom = bottom + 'px';
  }
  function soonLift() { if (!lifting) lifting = requestAnimationFrame(liftToggle); }
  // Page changes are batched: at most one lift every 250ms however busy the page is (GSAP pages change inline
  // styles every frame), then once more 450ms later for a banner that fades or slides in.
  var kickT = 0;
  function kick() {
    if (kickT) return;
    kickT = setTimeout(function () { kickT = 0; soonLift(); setTimeout(soonLift, 450); }, 250);
  }
  ['scroll', 'resize', 'transitionend', 'animationend', 'click', 'load'].forEach(function (e) { window.addEventListener(e, soonLift, { passive: true }); });
  new MutationObserver(function (list) {
    if (kickT) return; // a lift is already on its way
    for (var i = 0; i < list.length; i++) {
      var t = list[i].target;
      if (t.nodeType === 1 && t !== toggle && !(t.closest && t.closest('.rv-panel, .rv-layer'))) { kick(); return; } // our own changes don't count, or it would loop
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'style', 'open'] });
  setTimeout(soonLift, 300); setTimeout(soonLift, 1500); setTimeout(soonLift, 4000);

  var tick = null;
  function schedule() { if (tick) return; tick = requestAnimationFrame(function () { tick = null; placeMarks(); }); }
  window.addEventListener('resize', schedule);
  window.addEventListener('load', schedule);
  setInterval(function () { if (st.on) placeMarks(); }, 1500); // late images, fonts and reveals move things
  window.__siteReview = { items: all.map(function (x) { return x.id; }), page: page.code, count: items.length };
  render();
})();
