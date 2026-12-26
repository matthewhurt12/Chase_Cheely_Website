/* Cheely's Lawn and Landscape — Estimate review and optional production delivery. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)');
  var phone = matchMedia('(max-width: 767px)');
  var desktop = matchMedia('(min-width: 1025px)');
  var lastPointer = 'mouse';
  doc.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType || 'mouse'; }, true);

  function $(s, c) { return (c || doc).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }

  /* ---------------------------------------------------------- header state
     Live site: "Get Estimate" turns lime once the page scrolls (>=5px) and back at the top. */
  var hdr = $('.hdr'), scrolled = false;
  function headerState() {
    var y = window.scrollY || 0;
    var s = scrolled ? y > 1 : y >= 5;
    if (s !== scrolled) { scrolled = s; hdr.classList.toggle('scrolled', s); }
  }

  /* ---------------------------------------------------------- desktop menus */
  function initNav() {
    var nav = $('.nav');
    if (!nav) return;
    var items = $$('.has-sub', nav);
    function setOpen(li, on) {
      li.classList.toggle('open', on);
      var b = li.querySelector(':scope > .sub-toggle');
      if (b) b.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (!on) $$('.has-sub.open', li).forEach(function (x) { setOpen(x, false); });
    }
    items.forEach(function (li) {
      var timer, hoverOpened = false;
      var btn = li.querySelector(':scope > .sub-toggle');
      li.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse' || !desktop.matches) return;
        clearTimeout(timer);
        Array.prototype.forEach.call(li.parentElement.children, function (s) { if (s !== li && s.classList.contains('open')) setOpen(s, false); });
        if (!li.classList.contains('open')) { setOpen(li, true); hoverOpened = true; }
      });
      li.addEventListener('pointerleave', function (e) {
        if (e.pointerType !== 'mouse') return;
        timer = setTimeout(function () { setOpen(li, false); hoverOpened = false; }, 120);
      });
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (lastPointer === 'mouse' && hoverOpened && e.detail > 0) { hoverOpened = false; return; }
        hoverOpened = false;
        setOpen(li, !li.classList.contains('open'));
      });
      btn.addEventListener('keydown', function (e) {
        var sub = li.querySelector(':scope > .sub');
        if ((e.key === 'ArrowDown' && li.classList.contains('top-sub')) || (e.key === 'ArrowRight' && !li.classList.contains('top-sub'))) {
          e.preventDefault(); setOpen(li, true);
          var first = sub && sub.querySelector('a'); if (first) first.focus();
        }
      });
      li.addEventListener('focusout', function (e) { if (!li.contains(e.relatedTarget)) setOpen(li, false); });
      li.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && li.classList.contains('open')) { e.stopPropagation(); setOpen(li, false); btn.focus(); }
      });
    });
    // arrow keys inside open dropdowns
    $$('.sub', nav).forEach(function (ul) {
      ul.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        var links = $$(':scope > li > a', ul), i = links.indexOf(doc.activeElement);
        if (i < 0) return;
        e.preventDefault(); e.stopPropagation();
        links[(i + (e.key === 'ArrowDown' ? 1 : links.length - 1)) % links.length].focus();
      });
    });
    doc.addEventListener('click', function (e) { if (!nav.contains(e.target)) items.forEach(function (li) { setOpen(li, false); }); });
  }

  /* ---------------------------------------------------------- phone/tablet drawer */
  function initDrawer() {
    var burger = $('.burger'), drawer = $('#drawer'), veil = $('.drawer-veil');
    if (!burger || !drawer) return;
    var open = false, hideTimer;
    var outside = [$('main'), $('.ftr'), $('.skip')];
    function set(on) {
      open = on;
      clearTimeout(hideTimer);
      burger.setAttribute('aria-expanded', on ? 'true' : 'false');
      burger.setAttribute('aria-label', on ? 'Close menu' : 'Open menu');
      outside.forEach(function (el) { if (el) el.inert = on; });
      if (on) {
        drawer.hidden = false; veil.hidden = false;
        void drawer.offsetWidth; // start the slide from the closed position
        root.classList.add('menu-open');
        root.style.overflow = 'hidden';
      } else {
        root.classList.remove('menu-open');
        root.style.overflow = '';
        hideTimer = setTimeout(function () { if (!open) { drawer.hidden = true; veil.hidden = true; } }, reduce.matches ? 0 : 320);
      }
    }
    burger.addEventListener('click', function () { set(!open); });
    veil.addEventListener('click', function () { set(false); });
    doc.addEventListener('keydown', function (e) {
      if (open && e.key === 'Escape') { set(false); burger.focus(); }
    });
    $$('.sub-toggle', drawer).forEach(function (b) {
      b.addEventListener('click', function () {
        var li = b.parentElement, on = !li.classList.contains('open');
        li.classList.toggle('open', on);
        b.setAttribute('aria-expanded', on ? 'true' : 'false');
      });
    });
    drawer.addEventListener('click', function (e) {
      var a = e.target.closest('a');
      if (a && a.hash && a.pathname === location.pathname) set(false);
    });
    desktop.addEventListener('change', function (e) { if (e.matches && open) set(false); });
  }

  /* ---------------------------------------------------------- entrance animations
     Measured: trigger as soon as any part enters the viewport, play once, 1s linear. */
  function initAnim() {
    var els = $$('[data-anim]');
    if (!els.length || reduce.matches || !('IntersectionObserver' in window)) return;
    doc.body.classList.add('anim-ready');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        play(en.target);
      });
    }, { threshold: 0 });
    els.forEach(function (el) { io.observe(el); });
    reduce.addEventListener('change', function (e) {
      if (!e.matches) return;
      io.disconnect();
      els.forEach(function (el) { el.classList.add('is-done'); });
    });
  }
  function play(el) {
    var p = phone.matches;
    var kind = (p && el.dataset.animM) || el.dataset.anim;
    if (kind === 'none') { el.classList.add('is-done'); return; }
    var d = p && el.dataset.delayM != null ? el.dataset.delayM : (el.dataset.delay || 0);
    var cls = 'a-' + kind;
    el.style.animationDelay = d + 's';
    el.classList.add(cls, 'is-in');
    function end(ev) {
      if (ev.target !== el) return;
      el.removeEventListener('animationend', end);
      el.classList.add('is-done');
      el.classList.remove(cls, 'is-in');
      el.style.animationDelay = '';
    }
    el.addEventListener('animationend', end);
  }

  /* ---------------------------------------------------------- CTA parallax (background moves slower than the page) */
  var ctaBg = $('.cta-bg');
  function parallax() {
    if (!ctaBg) return;
    if (reduce.matches || phone.matches) { ctaBg.style.transform = ''; return; }
    var box = ctaBg.parentElement.getBoundingClientRect(), vh = window.innerHeight;
    if (box.bottom < -50 || box.top > vh + 50) return;
    var progress = (vh - box.top) / (vh + box.height);
    var extra = ctaBg.offsetHeight - box.height;
    ctaBg.style.transform = 'translate3d(0,' + ((progress - 0.5) * extra).toFixed(1) + 'px,0)';
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { ticking = false; headerState(); parallax(); });
  }

  /* ---------------------------------------------------------- gallery lightbox */
  var I = {
    zoom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M10.5 7.5v6M7.5 10.5h6" class="zi"/></svg>',
    full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 4 8 8-8 8"/></svg>'
  };
  var EASE = 'cubic-bezier(.4,0,.22,1)', DUR = 333;

  function initGallery() {
    var grid = $('[data-gallery]');
    if (!grid) return;
    var tiles = $$('.tile', grid);
    var items = tiles.map(function (t) {
      return { src: t.getAttribute('href'), srcset: t.dataset.srcset, w: +t.dataset.w, h: +t.dataset.h, alt: t.querySelector('img').alt, tile: t };
    });
    var lb, bg, stage, img, count, zoomBtn, msg, idx = 0, opener = null, pushed = false, isOpen = false;
    var fit = null, z = 1, pos = { x: 0, y: 0 };

    tiles.forEach(function (t, i) {
      t.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault();
        open(i, true);
      });
    });

    function build() {
      lb = doc.createElement('div');
      lb.className = 'lb';
      lb.hidden = true;
      lb.setAttribute('role', 'dialog');
      lb.setAttribute('aria-modal', 'true');
      lb.setAttribute('aria-label', 'Project photo viewer');
      lb.innerHTML = '<div class="lb-bg"></div><div class="lb-stage"><img class="lb-img" alt="" draggable="false"></div>' +
        '<div class="lb-ui"><div class="lb-top"><p class="lb-count" aria-live="polite"></p><div class="lb-btns">' +
        '<button type="button" class="lb-zoom" aria-label="Zoom in">' + I.zoom + '</button>' +
        (doc.fullscreenEnabled ? '<button type="button" class="lb-full" aria-label="Full screen">' + I.full + '</button>' : '') +
        '<button type="button" class="lb-share" aria-label="Share or copy link">' + I.share + '</button>' +
        '<button type="button" class="lb-close" aria-label="Close (Esc)">' + I.close + '</button></div></div>' +
        '<button type="button" class="lb-arrow lb-prev" aria-label="Previous photo">' + I.prev + '</button>' +
        '<button type="button" class="lb-arrow lb-next" aria-label="Next photo">' + I.next + '</button>' +
        '<p class="lb-cap" role="status"></p></div>';
      doc.body.appendChild(lb);
      bg = $('.lb-bg', lb); stage = $('.lb-stage', lb); img = $('.lb-img', lb); count = $('.lb-count', lb);
      zoomBtn = $('.lb-zoom', lb); msg = $('.lb-cap', lb);
      $('.lb-close', lb).addEventListener('click', function () { close(); });
      $('.lb-prev', lb).addEventListener('click', function () { go(-1); });
      $('.lb-next', lb).addEventListener('click', function () { go(1); });
      zoomBtn.addEventListener('click', function () { toggleZoom(innerWidth / 2, innerHeight / 2); });
      var fb = $('.lb-full', lb);
      if (fb) fb.addEventListener('click', function () {
        if (doc.fullscreenElement) doc.exitFullscreen(); else lb.requestFullscreen().catch(function () {});
      });
      $('.lb-share', lb).addEventListener('click', share);
      doc.addEventListener('keydown', function (e) { if (isOpen) keys(e); });
      stage.addEventListener('pointerdown', down);
      stage.addEventListener('click', function (e) {
        if (moved) return;
        if (e.target === img) toggleZoom(e.clientX, e.clientY);
        else if (z === 1) close();
      });
      stage.addEventListener('wheel', function (e) { if (isOpen) { e.preventDefault(); if (z > 1) { pos.x -= e.deltaX; pos.y -= e.deltaY; clamp(); apply(); } } }, { passive: false });
      window.addEventListener('resize', function () { if (isOpen) { layout(); apply(); } });
      window.addEventListener('popstate', function () { if (isOpen && !/^#photo-\d+$/.test(location.hash)) close(true); });
    }

    function layout() {
      var it = items[idx], vw = innerWidth, vh = innerHeight;
      var padY = vw < 768 ? 0 : 44;
      var s = Math.min(1, vw / it.w, (vh - padY * 2) / it.h);
      var w = it.w * s, h = it.h * s;
      fit = { x: (vw - w) / 2, y: (vh - h) / 2, w: w, h: h };
      img.style.width = w + 'px';
      img.style.height = h + 'px';
      if (z === 1) pos = { x: fit.x, y: fit.y };
    }
    function maxZoom() { var it = items[idx]; return Math.max(2, it.w / fit.w); }
    function apply() { img.style.transform = 'translate3d(' + pos.x + 'px,' + pos.y + 'px,0) scale(' + z + ')'; }
    function clamp() {
      var w = fit.w * z, h = fit.h * z, vw = innerWidth, vh = innerHeight;
      pos.x = w <= vw ? (vw - w) / 2 : Math.min(0, Math.max(vw - w, pos.x));
      pos.y = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, pos.y));
    }
    function setZoom(nz, cx, cy) {
      var ratio = nz / z;
      pos.x = cx - (cx - pos.x) * ratio;
      pos.y = cy - (cy - pos.y) * ratio;
      z = nz;
      clamp();
      lb.classList.toggle('zoomed', z > 1);
      zoomBtn.setAttribute('aria-label', z > 1 ? 'Zoom out' : 'Zoom in');
      $('.zi', zoomBtn).setAttribute('d', z > 1 ? 'm15.5 15.5 5 5M7.5 10.5h6' : 'm15.5 15.5 5 5M10.5 7.5v6M7.5 10.5h6');
      if (z > 1) img.sizes = Math.ceil(fit.w * z) + 'px';
      if (reduce.matches) { apply(); return; }
      img.style.transition = 'transform ' + DUR + 'ms ' + EASE;
      apply();
      setTimeout(function () { img.style.transition = ''; }, DUR + 20);
    }
    function toggleZoom(cx, cy) { setZoom(z > 1 ? 1 : maxZoom(), cx, cy); }

    function load(it) {
      var thumb = it.tile.querySelector('img');
      img.removeAttribute('srcset');
      img.src = thumb.currentSrc || thumb.src;
      img.alt = it.alt;
      var pre = new Image();
      pre.sizes = Math.ceil(fit.w) + 'px';
      pre.srcset = it.srcset;
      pre.src = it.src;
      var want = idx;
      (pre.decode ? pre.decode() : Promise.resolve()).then(function () {
        if (want !== idx || !isOpen) return;
        img.sizes = Math.ceil(fit.w * z) + 'px';
        img.srcset = it.srcset;
      }).catch(function () {});
    }
    function show(i) {
      idx = (i + items.length) % items.length;
      z = 1;
      lb.classList.remove('zoomed');
      layout();
      load(items[idx]);
      apply();
      count.textContent = (idx + 1) + ' / ' + items.length;
      msg.textContent = '';
    }
    function go(step) {
      if (!isOpen) return;
      show(idx + step);
      history.replaceState(history.state, '', '#photo-' + (idx + 1));
      if (!reduce.matches && img.animate) {
        img.animate([{ opacity: 0.2, transform: 'translate3d(' + (pos.x + step * 60) + 'px,' + pos.y + 'px,0) scale(1)' },
          { opacity: 1, transform: 'translate3d(' + pos.x + 'px,' + pos.y + 'px,0) scale(1)' }], { duration: 260, easing: EASE });
      }
    }
    function thumbFrame() {
      var r = items[idx].tile.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || !r.width) return null;
      var s = Math.max(r.width / fit.w, r.height / fit.h);
      var ix = (fit.w - r.width / s) / 2, iy = (fit.h - r.height / s) / 2, rad = 16 / s;
      return {
        transform: 'translate3d(' + (r.left + r.width / 2 - fit.w * s / 2) + 'px,' + (r.top + r.height / 2 - fit.h * s / 2) + 'px,0) scale(' + s + ')',
        clipPath: 'inset(' + iy + 'px ' + ix + 'px ' + iy + 'px ' + ix + 'px round ' + rad + 'px)'
      };
    }
    function open(i, push) {
      if (!lb) build();
      opener = doc.activeElement;
      lb.hidden = false;
      isOpen = true;
      doc.body.classList.add('lb-open');
      show(i);
      void lb.offsetWidth;
      lb.classList.add('is-open');
      var from = !reduce.matches && img.animate && thumbFrame();
      if (from) {
        img.animate([from, { transform: 'translate3d(' + pos.x + 'px,' + pos.y + 'px,0) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' }],
          { duration: DUR, easing: EASE });
      }
      if (push) { history.pushState({ lb: 1 }, '', '#photo-' + (idx + 1)); pushed = true; }
      else history.replaceState(history.state, '', '#photo-' + (idx + 1));
      $('.lb-close', lb).focus({ preventScroll: true });
    }
    function close(fromHistory) {
      if (!isOpen) return;
      isOpen = false;
      if (z > 1) { z = 1; layout(); apply(); lb.classList.remove('zoomed'); }
      var to = !reduce.matches && img.animate && thumbFrame();
      lb.classList.remove('is-open');
      var finish = function () { lb.hidden = true; doc.body.classList.remove('lb-open'); if (doc.fullscreenElement) doc.exitFullscreen().catch(function () {}); };
      if (to) {
        img.animate([{ transform: img.style.transform, clipPath: 'inset(0px 0px 0px 0px round 0px)' }, to], { duration: DUR, easing: EASE, fill: 'forwards' })
          .finished.then(function (a) { finish(); img.getAnimations().forEach(function (x) { x.cancel(); }); });
      } else if (!reduce.matches) {
        img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).finished.then(function () { finish(); img.getAnimations().forEach(function (x) { x.cancel(); }); });
      } else finish();
      var target = items[idx].tile;
      if (!fromHistory) {
        if (pushed) { pushed = false; history.back(); }
        else history.replaceState(history.state, '', location.pathname + location.search);
      } else pushed = false;
      (target || opener).focus({ preventScroll: true });
    }
    function share() {
      var url = location.href.split('#')[0] + '#photo-' + (idx + 1);
      if (navigator.share) { navigator.share({ title: doc.title, url: url }).catch(function () {}); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { msg.textContent = 'Link copied'; }, function () { msg.textContent = url; });
      else msg.textContent = url;
    }
    function keys(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      else if (e.key === 'Tab') {
        var f = $$('button', lb).filter(function (b) { return b.offsetParent !== null; });
        var i = f.indexOf(doc.activeElement);
        if (i < 0) { e.preventDefault(); f[0].focus(); return; }
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    }
    // drag: pan when zoomed, swipe to change photo or pull down to close when not
    var start = null, moved = false;
    function down(e) {
      if (e.button) return;
      start = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y, t: Date.now() };
      moved = false;
      stage.setPointerCapture(e.pointerId);
      stage.addEventListener('pointermove', move);
      stage.addEventListener('pointerup', up);
      stage.addEventListener('pointercancel', up);
    }
    function move(e) {
      var dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      moved = true;
      lb.classList.add('dragging');
      if (z > 1) { pos.x = start.px + dx; pos.y = start.py + dy; clamp(); apply(); return; }
      if (Math.abs(dx) > Math.abs(dy)) { pos.x = start.px + dx; pos.y = start.py; bg.style.opacity = ''; }
      else { pos.x = start.px; pos.y = start.py + dy; bg.style.opacity = String(Math.max(0.3, 1 - Math.abs(dy) / 400)); }
      apply();
    }
    function up(e) {
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerup', up);
      stage.removeEventListener('pointercancel', up);
      lb.classList.remove('dragging');
      if (!moved || z > 1) { setTimeout(function () { moved = false; }, 0); return; }
      var dx = e.clientX - start.x, dy = e.clientY - start.y;
      bg.style.opacity = '';
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
      else if (Math.abs(dy) > 110) close();
      else { pos = { x: fit.x, y: fit.y }; img.style.transition = 'transform 200ms ' + EASE; apply(); setTimeout(function () { img.style.transition = ''; }, 220); }
      setTimeout(function () { moved = false; }, 0);
    }
    function fromHash() {
      var m = /^#photo-(\d+)$/.exec(location.hash);
      if (m && +m[1] >= 1 && +m[1] <= items.length && !isOpen) open(+m[1] - 1, false);
    }
    window.addEventListener('hashchange', fromHash);
    fromHash();
  }

  /* ---------------------------------------------------------- estimate forms */
  var EMAIL = 'chasecheely@gmail.com', TEL = '+14783188185', PHONE = '(478) 318-8185';
  function initForms() {
    $$('.est-form').forEach(function (form) {
      var review = $('.est-review', form), status = $('[role=status]', form);
      var fields = $$('input, textarea', form);
      function err(input, text) {
        var p = doc.getElementById(input.id + '-err');
        input.setAttribute('aria-invalid', text ? 'true' : 'false');
        if (p) p.textContent = text || '';
      }
      function check(input) {
        var v = input.value.trim(), n = input.name;
        if (input.required && !v) return err(input, (n === 'name' ? 'Please enter your name.' : n === 'email' ? 'Please enter your email address.' : 'Please enter a phone number.')), false;
        if (n === 'name' && v.length < 2) return err(input, 'Please enter your full name.'), false;
        if (n === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return err(input, 'Please check the email address (example: name@example.com).'), false;
        if (n === 'phone' && v && (!/^[0-9+().#extEXT\s-]+$/.test(v) || !/^\d{10,15}$/.test(v.replace(/\D/g,'')))) return err(input, 'Please enter a 10-digit phone number.'), false;
        err(input, '');
        return true;
      }
      fields.forEach(function (f) {
        f.addEventListener('blur', function () { if (f.value.trim() || f.getAttribute('aria-invalid') === 'true') check(f); });
        f.addEventListener('input', function () {
          if (f.getAttribute('aria-invalid') === 'true') check(f);
          if (!review.hidden) { review.hidden = true; status.textContent = 'Request changed. Submit again to review it.'; }
        });
      });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var bad = fields.filter(function (f) { return !check(f); });
        if (bad.length) {
          review.hidden = true;
          status.textContent = 'Please fix ' + bad.length + (bad.length > 1 ? ' fields' : ' field') + ' before reviewing your request.';
          bad[0].focus();
          return;
        }
        showReview(form, review, status, fields);
      });
    });
  }
  function esc(s) { return s.replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function offerDelivery(form, review, status, fields) {
    if (location.origin !== 'https://www.cheelyslawnandlandscape.com') return;
    const actions = review.querySelector('.rv-actions');
    const msg = review.querySelector('.rv-msg');
    const snapshot = () => Object.fromEntries(fields.map(el => [el.name, el.value.trim()]));
    const values = snapshot();
    fetch('/api/inquiry', {cache:'no-store',redirect:'error'}).then(r=>r.ok?r.json():null).then(info=>{
      if (review.querySelector('.rv-actions')!==actions || !info || info.delivery !== 'on' || !actions.isConnected || review.hidden) return;
      const send = doc.createElement('button');
      send.type='button'; send.className='btn btn-lime'; send.textContent='Send estimate request';
      actions.prepend(send);
      send.addEventListener('click', async () => {
        if(send.disabled || form.dataset.sending || review.hidden || !actions.isConnected) return;
        if(JSON.stringify(values)!==JSON.stringify(snapshot())){review.hidden=true;status.textContent='Your details changed. Review the request again.';return}
        form.dataset.sending='1'; send.disabled=true;
        const controls = Array.from(form.querySelectorAll('input,textarea,button')).filter(x=>!x.disabled);
        controls.forEach(x=>x.disabled=true);actions.hidden=true;
        msg.textContent='Sending your request…';
        const payload={name:values.name,email:values.email,phone:values.phone,cheely_ref:values.cheely_ref||'',
           message:['Free estimate request',values.address && 'Address: '+values.address,values.services && 'Services: '+values.services,values.comments && 'Comments: '+values.comments].filter(Boolean).join('\n')};
        try {
          const r=await fetch('/api/inquiry',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(18000)});
          const result=await r.json();
          if(!r.ok||result.ok!==true||result.sent!==true)throw Error();
          form.reset();review.replaceChildren();review.hidden=true;
          status.textContent='Thank you. Your estimate request was accepted for delivery.';
          status.scrollIntoView({block:'nearest'});
          window.dispatchEvent(new Event('site:inquiry-accepted'));
        }catch{
          actions.hidden=false;send.remove();review.querySelector('.rv-status').textContent='Delivery unconfirmed.';
          msg.textContent='We could not confirm delivery. Please call us to check before resending.';
        }finally{
          controls.forEach(x=>x.disabled=false);delete form.dataset.sending;
        }
      });
    }).catch(()=>{});
  }

  function showReview(form, review, status, fields) {
    var labels = { name: 'Name', email: 'Email', phone: 'Phone', address: 'Address', services: 'Service(s) needed', comments: 'Comments' };
    var rows = [], lines = [];
    fields.forEach(function (f) {
      var v = f.value.trim();
      if (!v || f.name === 'cheely_ref') return;
      rows.push('<dt>' + labels[f.name] + '</dt><dd>' + esc(v) + '</dd>');
      lines.push(labels[f.name] + ': ' + v);
    });
    var name = (form.elements.name && form.elements.name.value.trim()) || '';
    var body = 'Hi Chase,\n\nI would like a free estimate.\n\n' + lines.join('\n') + '\n\nThank you!';
    var mail = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent('Estimate request' + (name ? ' – ' + name : '')) + '&body=' + encodeURIComponent(body);
    review.innerHTML = '<h3>Review your request</h3>' +
      '<p class="rv-status"><strong>Not sent.</strong>&nbsp;Choose how to contact Chase below.</p>' +
      '<dl>' + rows.join('') + '</dl>' +
      '<div class="rv-actions"><a class="btn btn-lime rv-mail" href="mailto:' + EMAIL + '">Open email draft</a>' +
      '<button type="button" class="btn btn-lime rv-copy">Copy details</button>' +
      '<a class="btn btn-lime" href="tel:' + TEL + '">Call ' + PHONE + '</a>' +
      '<button type="button" class="btn rv-edit">Edit request</button></div>' +
      '<p class="rv-msg" aria-live="polite"></p>';
    review.hidden = false;
    offerDelivery(form,review,status,fields);
    status.textContent = 'Review ready. Your request has not been sent.';
    var out = $('.rv-msg', review);
    $('.rv-mail', review).addEventListener('click', function (e) {
      e.preventDefault(); window.location.href = mail;
      out.textContent = 'Your email app should open with a draft. It is only sent if you press Send there.';
    });
    $('.rv-copy', review).addEventListener('click', function () {
      var text = 'To: ' + EMAIL + '\n' + body;
      var done = function () { out.textContent = 'Details copied. Paste them into an email or text to ' + EMAIL + '.'; };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { out.textContent = 'Copy was blocked by the browser. Please select and copy the details above.'; });
      else out.textContent = 'Copy is not available here. Please select and copy the details above.';
    });
    $('.rv-edit', review).addEventListener('click', function () { review.hidden = true; status.textContent = 'Editing request.'; fields[0].focus(); });
    review.focus({ preventScroll: true });
    review.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'nearest' });
  }

  /* ---------------------------------------------------------- start */
  function init() {
    initNav();
    initDrawer();
    initAnim();
    initGallery();
    initForms();
    headerState();
    parallax();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') $$('.nav .has-sub.open').forEach(function (li) { li.classList.remove('open'); var b = li.querySelector(':scope > .sub-toggle'); if (b) b.setAttribute('aria-expanded', 'false'); });
    });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})();
