/*!
 * install-share.js  v1.1  (shared across every app in the portfolio)
 *
 * What it does
 *  1. A small round "share" button in the corner of the screen. Tapping it opens a
 *     sheet with "Share this app" (native share sheet, or copy link) and, when the
 *     browser allows it, "Install the app" / "Add to Home Screen".
 *  2. A gentle one-time install suggestion: after the visitor has spent a while in
 *     the app (or on their second visit), a small card suggests adding the app to the
 *     home screen. Android/Chrome/Edge use the real install dialog; iPhone/iPad get
 *     a two-step instruction. Never shown again once dismissed or installed, never
 *     shown inside the installed app.
 *
 * It sends nothing anywhere. Sharing only happens when the visitor taps Share.
 * No dependencies, no service worker, works in any framework (plain <script>).
 *
 * Usage (put it at the end of <body>, or with `defer` in <head>):
 *   <script src="/install-share.js" defer
 *     data-name="PetSpeak"                     app name shown in the sheet
 *     data-accent="#E8683A"                    brand colour for the main button
 *     data-icon="/apple-touch-icon.png"        photoreal app icon (default: apple-touch-icon)
 *     data-url="https://pet-speak.vercel.app/" what to share (default: canonical link or site root)
 *     data-text="..."                          share text (default: meta description)
 *     data-lang="sv"                           sv | en (default: <html lang>)
 *     data-side="right"                        right | left
 *     data-bottom="16"                         extra px above the bottom edge
 *     data-fab="on"                            off = no corner button (use [data-install-share] instead)
 *     data-ios="on"                            off = no iPhone install card (app has its own)
 *     data-delay="35"                          seconds of use before the install card
 *     data-hide-on="/checkout,/admin"          path prefixes where the corner button stays hidden
 *   ></script>
 * Any element with the attribute data-install-share opens the sheet when clicked.
 * JS: window.InstallShare.open(), .share(), .install()
 */
(function () {
  'use strict';
  if (window.InstallShare || typeof document === 'undefined') return;

  var script = document.currentScript || document.querySelector('script[src*="install-share"]');
  var ds = (script && script.dataset) || {};
  var KEY = 'installShare:' + location.host;
  var store = {
    get: function (k) { try { return localStorage.getItem(KEY + ':' + k); } catch { return null; } },
    set: function (k, v) { try { localStorage.setItem(KEY + ':' + k, v); } catch {} }
  };

  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var inAppBrowser = /FBAN|FBAV|Instagram|Line\/|LinkedInApp|TikTok|Snapchat|GSA\//.test(ua);
  var standalone = function () {
    return (window.matchMedia && (matchMedia('(display-mode: standalone)').matches ||
      matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: minimal-ui)').matches)) ||
      navigator.standalone === true;
  };

  function meta(sel, attr) { var el = document.querySelector(sel); return el ? (el.getAttribute(attr) || '') : ''; }
  function appName() {
    return ds.name || meta('meta[name="application-name"]', 'content') ||
      meta('meta[name="apple-mobile-web-app-title"]', 'content') || meta('meta[property="og:site_name"]', 'content') ||
      (document.title || '').split(/\s[|–—-]\s/)[0] || location.hostname;
  }
  function shareUrl() {
    var u = ds.url || meta('link[rel="canonical"]', 'href') || (location.origin + '/');
    try {
      var url = new URL(u, location.href);
      if (!url.searchParams.has('utm_source')) {
        url.searchParams.set('utm_source', 'app_share');
        url.searchParams.set('utm_medium', 'referral');
      }
      return url.toString();
    } catch { return u; }
  }
  function shareText() {
    return ds.text || meta('meta[property="og:description"]', 'content') || meta('meta[name="description"]', 'content') || '';
  }
  function iconUrl() {
    return ds.icon || meta('link[rel="apple-touch-icon"]', 'href') || meta('link[rel="icon"][sizes="192x192"]', 'href') || '';
  }
  // Language is read each time the sheet opens, so apps that switch sv/en at runtime stay in step.
  function curLang() { return (ds.lang || document.documentElement.lang || navigator.language || 'en').slice(0, 2).toLowerCase() === 'sv' ? 'sv' : 'en'; }
  var STR = {
    en: {
      shareBtn: 'Share or install', share: 'Share this app', shareSub: 'Send the link to a friend or colleague',
      install: 'Install the app', installSub: 'Opens full screen from your home screen, no app store',
      addIOS: 'Add to Home Screen', copied: 'Link copied', copy: 'Copy link', close: 'Close',
      cardTitle: 'Keep %s on your home screen', cardText: 'One tap to open, full screen, no app store. Free.',
      cardInstall: 'Install', notNow: 'Not now', gotIt: 'Got it',
      ios1: 'Tap the Share button', ios1b: ' (square with an arrow; on newer iPhones it is under •••).',
      ios2: 'Scroll down and choose ', ios2b: 'Add to Home Screen', ios3: 'Tap Add. Done.',
      openSafari: 'To install, open this page in Safari first (menu, then “Open in browser”).'
    },
    sv: {
      shareBtn: 'Dela eller installera', share: 'Dela appen', shareSub: 'Skicka länken till en vän eller kollega',
      install: 'Installera appen', installSub: 'Öppnas i helskärm från hemskärmen, ingen app-butik',
      addIOS: 'Lägg till på hemskärmen', copied: 'Länken är kopierad', copy: 'Kopiera länk', close: 'Stäng',
      cardTitle: 'Ha %s på hemskärmen', cardText: 'Ett tryck för att öppna, i helskärm, utan app-butik. Gratis.',
      cardInstall: 'Installera', notNow: 'Inte nu', gotIt: 'Uppfattat',
      ios1: 'Tryck på Dela-knappen', ios1b: ' (fyrkanten med en pil; på nyare iPhone under •••).',
      ios2: 'Scrolla ned och välj ', ios2b: 'Lägg till på hemskärmen', ios3: 'Tryck på Lägg till. Klart.',
      openSafari: 'För att installera: öppna sidan i Safari först (menyn, sedan ”Öppna i webbläsare”).'
    }
  };
  var T = STR[curLang()];
  function refreshLang() { T = STR[curLang()]; }

  var accent = ds.accent || meta('meta[name="theme-color"]', 'content') || '#1f2933';
  var deferred = null; // beforeinstallprompt event
  var installed = store.get('installed') === '1';

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); // we show our own, quieter suggestion instead of Chrome's mini-infobar
    deferred = e;
    render();
    scheduleCard();
  });
  window.addEventListener('appinstalled', function () {
    installed = true; deferred = null; store.set('installed', '1'); closeAll(); render();
  });

  function canInstall() {
    if (standalone() || installed) return false;
    return !!deferred || isIOS;
  }

  /* ---------- styles (shadow DOM, so nothing leaks in or out) ---------- */
  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:inherit}',
    '.root{font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#15181c;-webkit-font-smoothing:antialiased}',
    '.fab{position:fixed;z-index:2147483000;width:44px;height:44px;border-radius:50%;border:1px solid rgba(0,0,0,.08);',
    ' background:rgba(255,255,255,.92);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);',
    ' box-shadow:0 2px 6px rgba(0,0,0,.12),0 8px 24px rgba(0,0,0,.10);display:grid;place-items:center;cursor:pointer;',
    ' color:#15181c;padding:0;transition:opacity .2s ease,transform .2s ease}',
    '.fab:hover{transform:translateY(-1px)}',
    '.fab:focus-visible,.btn:focus-visible,.row:focus-visible,.x:focus-visible{outline:3px solid var(--accent);outline-offset:2px}',
    '.fab[hidden]{display:none}',
    '.fab.dim{opacity:0;pointer-events:none}',
    '.scrim{position:fixed;inset:0;z-index:2147483001;background:rgba(10,12,15,.38)}',
    '.sheet{position:fixed;z-index:2147483002;left:50%;transform:translateX(-50%);width:min(420px,calc(100vw - 20px));',
    ' bottom:calc(10px + env(safe-area-inset-bottom));background:#fff;border-radius:18px;padding:18px 16px 14px;',
    ' box-shadow:0 18px 60px rgba(0,0,0,.28)}',
    '.card{position:fixed;z-index:2147483002;width:min(380px,calc(100vw - 20px));background:#fff;border-radius:16px;',
    ' padding:14px 14px 12px;box-shadow:0 12px 40px rgba(0,0,0,.22);border:1px solid rgba(0,0,0,.06)}',
    '.head{display:flex;gap:12px;align-items:center;margin-bottom:10px}',
    '.icon{width:48px;height:48px;border-radius:12px;flex:none;object-fit:cover;background:#f2f2f2;box-shadow:0 1px 3px rgba(0,0,0,.18)}',
    '.title{font-weight:650;font-size:16px;line-height:1.25;margin:0}',
    '.sub{color:#56606b;font-size:13.5px;margin:2px 0 0}',
    '.row{display:flex;gap:12px;align-items:center;width:100%;text-align:left;background:#f5f6f7;border:0;border-radius:12px;',
    ' padding:12px;margin:8px 0 0;cursor:pointer;color:inherit;font-size:15px;min-height:56px}',
    '.row:hover{background:#eceef0}',
    '.row svg{flex:none}',
    '.row b{display:block;font-weight:600}',
    '.row span{display:block;color:#56606b;font-size:13px}',
    '.btns{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}',
    '.btn{border:0;border-radius:999px;padding:10px 16px;font-size:14.5px;font-weight:600;cursor:pointer;min-height:44px}',
    '.btn.primary{background:var(--accent);color:var(--on-accent)}',
    '.btn.ghost{background:transparent;color:#3d4650}',
    '.x{position:absolute;top:8px;right:8px;width:40px;height:40px;border:0;background:transparent;border-radius:50%;cursor:pointer;color:#56606b;font-size:22px;line-height:1}',
    'ol{margin:6px 0 0;padding-left:22px;color:#2b323a;font-size:14.5px}',
    'ol li{margin:6px 0}',
    '.ii{vertical-align:-2px}.note{margin-top:8px}',
    '.toast{position:fixed;z-index:2147483003;left:50%;transform:translateX(-50%);bottom:calc(24px + env(safe-area-inset-bottom));',
    ' background:#15181c;color:#fff;padding:10px 16px;border-radius:999px;font-size:14px;box-shadow:0 6px 20px rgba(0,0,0,.25)}',
    '@media (prefers-reduced-motion:reduce){.fab{transition:none}}',
    '@media (prefers-color-scheme:dark){.sheet,.card{background:#1c2026;color:#f1f3f5;border-color:rgba(255,255,255,.08)}',
    ' .sub,.row span,ol{color:#b4bcc5}.row{background:#262b32}.row:hover{background:#2e343c}.x,.btn.ghost{color:#c9d0d7}',
    ' .fab{background:rgba(28,32,38,.9);color:#f1f3f5;border-color:rgba(255,255,255,.12)}}'
  ].join('\n');

  var ICON_SHARE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  var ICON_INSTALL = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v7"/><path d="m9 11 3 3 3-3"/></svg>';
  var ICON_IOS_SHARE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ii" aria-hidden="true"><path d="M12 3v12"/><path d="M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';

  function onAccent(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
    if (!m) return '#fff';
    var n = parseInt(m[1], 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    var L = function (c) { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
    var lum = .2126 * L(r) + .7152 * L(g) + .0722 * L(b);
    return lum > .4 ? '#111' : '#fff';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var host, root, fab, layer;
  function mount() {
    if (host) return;
    host = document.createElement('div');
    host.setAttribute('data-install-share-host', '');
    var shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    try {
      var sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); shadow.adoptedStyleSheets = [sheet];
    } catch { var st = document.createElement('style'); st.textContent = CSS; shadow.appendChild(st); }
    root = document.createElement('div');
    root.className = 'root';
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--on-accent', onAccent(accent));
    shadow.appendChild(root);
    layer = document.createElement('div');
    root.appendChild(layer);
    document.body.appendChild(host);
  }

  /* ---------- corner button ---------- */
  var side = ds.side === 'left' ? 'left' : 'right';
  var baseBottom = parseInt(ds.bottom || '16', 10) || 16;
  var lift = 0;
  function hiddenHere() {
    var list = (ds.hideOn || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var p = location.pathname + location.hash;
    return list.some(function (x) { return p.indexOf(x) === 0 || location.hash.indexOf(x) === 0; });
  }
  function render() {
    if (!document.body) return;
    mount();
    if (ds.fab === 'off') return;
    if (!fab) {
      fab = document.createElement('button');
      fab.className = 'fab';
      fab.type = 'button';
      fab.innerHTML = ICON_SHARE;
      fab.addEventListener('click', openSheet);
      root.insertBefore(fab, layer);
    }
    refreshLang();
    fab.setAttribute('aria-label', T.shareBtn);
    fab.title = T.shareBtn;
    fab.style[side] = 'calc(14px + env(safe-area-inset-' + side + '))';
    fab.style.bottom = 'calc(' + (baseBottom + lift) + 'px + env(safe-area-inset-bottom))';
    fab.hidden = hiddenHere();
    scheduleOverlapCheck();
  }

  // Keep the corner button off anything clickable underneath it (consent bars, bottom
  // navigation, sticky "Buy" buttons...). It moves up in steps; if there is no free
  // spot it fades out until the page changes.
  var INTERACTIVE = 'a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[role="tab"],[onclick],[tabindex]:not([tabindex="-1"])';
  function overlapsSomething() {
    if (!fab || fab.hidden) return false;
    var r = fab.getBoundingClientRect();
    var pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4]];
    host.style.pointerEvents = 'none';
    var prev = host.style.visibility; host.style.visibility = 'hidden';
    var hit = false;
    for (var i = 0; i < pts.length && !hit; i++) {
      var el = document.elementFromPoint(pts[i][0], pts[i][1]);
      if (el && el !== host && el.closest && (el.closest(INTERACTIVE) || inFixedLayer(el))) hit = true;
    }
    host.style.visibility = prev; host.style.pointerEvents = '';
    return hit;
  }
  // Anything inside a fixed or sticky bar (cookie bar, bottom nav, sticky buy bar) counts as
  // taken, even its plain text, so the button never sits on top of those bars.
  function inFixedLayer(el) {
    for (var n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var pos = getComputedStyle(n).position;
      // Only bars count: a sticky full-height hero or a fixed photo backdrop is not a bar.
      if ((pos === 'fixed' || pos === 'sticky') && n.getBoundingClientRect().height < window.innerHeight * 0.45) return true;
    }
    return false;
  }
  var overlapTimer = null;
  function scheduleOverlapCheck() {
    clearTimeout(overlapTimer);
    overlapTimer = setTimeout(checkOverlap, 160);
  }
  function checkOverlap() {
    if (!fab || fab.hidden) return;
    lift = 0;
    fab.style.bottom = 'calc(' + baseBottom + 'px + env(safe-area-inset-bottom))';
    var steps = 0;
    while (overlapsSomething() && steps < 6) {
      steps++; lift = steps * 52;
      fab.style.bottom = 'calc(' + (baseBottom + lift) + 'px + env(safe-area-inset-bottom))';
    }
    var stillBlocked = steps === 6 && overlapsSomething();
    if (stillBlocked) { lift = 0; fab.style.bottom = 'calc(' + baseBottom + 'px + env(safe-area-inset-bottom))'; }
    fab.classList.toggle('dim', stillBlocked || typing());
  }
  function typing() {
    var a = document.activeElement;
    return !!(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable) && window.innerWidth < 700);
  }
  ['scroll', 'resize', 'focusin', 'focusout', 'hashchange', 'popstate'].forEach(function (ev) {
    window.addEventListener(ev, function () { if (fab) { fab.hidden = hiddenHere(); scheduleOverlapCheck(); } }, { passive: true });
  });
  if (window.MutationObserver) {
    var mo = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) { if (list[i].target !== host && !(host && host.contains(list[i].target))) { scheduleOverlapCheck(); return; } }
    });
    var startMO = function () { mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] }); };
    if (document.body) startMO(); else document.addEventListener('DOMContentLoaded', startMO);
  }

  /* ---------- sheet ---------- */
  var lastFocus = null;
  function closeAll() { if (layer) layer.innerHTML = ''; if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch {} } lastFocus = null; }
  function keyClose(e) { if (e.key === 'Escape') { closeAll(); document.removeEventListener('keydown', keyClose); } }
  function headHTML(title, sub) {
    var ic = iconUrl();
    return '<div class="head">' + (ic ? '<img class="icon" alt="" src="' + esc(ic) + '">' : '') +
      '<div><p class="title">' + esc(title) + '</p>' + (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '</div></div>';
  }
  function iosSteps() {
    if (inAppBrowser) return '<p class="sub note">' + esc(T.openSafari) + '</p>';
    return '<ol><li><b>' + esc(T.ios1) + '</b> ' + ICON_IOS_SHARE + esc(T.ios1b) + '</li>' +
      '<li>' + esc(T.ios2) + '<b>' + esc(T.ios2b) + '</b>.</li><li>' + esc(T.ios3) + '</li></ol>';
  }
  function openSheet() {
    refreshLang();
    mount();
    lastFocus = document.activeElement;
    var name = appName();
    var html = '<div class="scrim" data-act="close"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="' + esc(T.shareBtn) + '">' +
      '<button class="x" type="button" aria-label="' + esc(T.close) + '" data-act="close">×</button>' +
      headHTML(name, location.host) +
      '<button class="row" type="button" data-act="share">' + ICON_SHARE + '<div><b>' + esc(T.share) + '</b><span>' + esc(T.shareSub) + '</span></div></button>';
    if (canInstall()) {
      html += '<button class="row" type="button" data-act="install">' + ICON_INSTALL + '<div><b>' + esc(isIOS && !deferred ? T.addIOS : T.install) +
        '</b><span>' + esc(T.installSub) + '</span></div></button><div data-slot="ios"></div>';
    }
    html += '</div>';
    layer.innerHTML = html;
    wire(layer);
    document.addEventListener('keydown', keyClose);
    var dlg = layer.querySelector('.sheet'); if (dlg) { dlg.setAttribute('tabindex', '-1'); dlg.style.outline = 'none'; dlg.focus({ preventScroll: true }); }
  }
  function wire(scope) {
    scope.querySelectorAll('[data-act]').forEach(function (el) {
      el.addEventListener('click', function () {
        var act = el.getAttribute('data-act');
        if (act === 'close') closeAll();
        else if (act === 'share') doShare();
        else if (act === 'install') doInstall(scope);
        else if (act === 'later') { store.set('dismissed', String(Date.now())); closeAll(); }
      });
    });
  }

  function toast(msg) {
    mount();
    var t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    root.appendChild(t); setTimeout(function () { t.remove(); }, 2200);
  }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (res, rej) {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { if (document.execCommand('copy')) res(); else rej(); } catch (err) { rej(err); } finally { ta.remove(); }
    });
  }
  function doShare() {
    var data = { title: appName(), text: shareText(), url: shareUrl() };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      navigator.share(data).then(function () { closeAll(); }).catch(function () {});
      return;
    }
    copy(data.url).then(function () { closeAll(); toast(T.copied); }, function () { window.prompt(T.copy, data.url); });
  }
  function doInstall(scope) {
    if (deferred) {
      var ev = deferred;
      ev.prompt();
      (ev.userChoice || Promise.resolve({})).then(function (c) {
        if (c && c.outcome === 'accepted') { installed = true; store.set('installed', '1'); }
        else store.set('dismissed', String(Date.now()));
        deferred = null; closeAll(); render();
      });
      return;
    }
    if (isIOS) {
      var slot = scope.querySelector('[data-slot="ios"]');
      if (slot) { slot.innerHTML = iosSteps(); return; }
    }
  }

  /* ---------- one-time install suggestion ---------- */
  var cardTimer = null;
  function eligibleForCard() {
    if (!canInstall() || store.get('dismissed') || store.get('installed')) return false;
    if (isIOS && !deferred && ds.ios === 'off') return false;
    if (hiddenHere()) return false;
    return true;
  }
  function scheduleCard() {
    if (cardTimer || !eligibleForCard()) return;
    var visits = parseInt(store.get('visits') || '0', 10);
    var delay = (parseInt(ds.delay || '35', 10) || 35) * 1000;
    if (visits >= 2) delay = Math.min(delay, 8000);
    cardTimer = setTimeout(function tryShow() {
      if (!eligibleForCard()) return;
      if (document.hidden || (layer && layer.childElementCount) || typing()) { cardTimer = setTimeout(tryShow, 5000); return; }
      showCard();
    }, delay);
  }
  function showCard() {
    refreshLang();
    mount();
    var phone = window.innerWidth < 640;
    var ios = isIOS && !deferred;
    var html = '<div class="card" role="dialog" aria-label="' + esc(T.cardTitle.replace('%s', appName())) + '">' +
      headHTML(T.cardTitle.replace('%s', appName()), T.cardText) + (ios ? iosSteps() : '') +
      '<div class="btns"><button class="btn ghost" type="button" data-act="later">' + esc(ios ? T.gotIt : T.notNow) + '</button>' +
      (ios ? '' : '<button class="btn primary" type="button" data-act="install">' + esc(T.cardInstall) + '</button>') + '</div></div>';
    layer.innerHTML = html;
    // Position via CSSOM (not a style attribute) so strict Content-Security-Policy sites accept it.
    var card = layer.querySelector('.card');
    if (phone) { card.style.top = 'calc(10px + env(safe-area-inset-top))'; card.style.left = '50%'; card.style.transform = 'translateX(-50%)'; }
    else { card.style.bottom = 'calc(24px + env(safe-area-inset-bottom))'; card.style[side] = '24px'; }
    wire(layer);
    // Seeing the iPhone steps once counts as "shown": never nag again.
    if (ios) store.set('dismissed', String(Date.now()));
  }

  /* ---------- start ---------- */
  function start() {
    var visits = parseInt(store.get('visits') || '0', 10);
    if (!sessionStorageFlag()) store.set('visits', String(visits + 1));
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest && e.target.closest('[data-install-share]');
      if (t) { e.preventDefault(); openSheet(); }
    });
    if (standalone() && !installed) { installed = true; store.set('installed', '1'); }
    render();
    if (isIOS) scheduleCard();
  }
  function sessionStorageFlag() {
    try { if (sessionStorage.getItem(KEY)) return true; sessionStorage.setItem(KEY, '1'); } catch {}
    return false;
  }

  window.InstallShare = {
    open: openSheet, share: doShare,
    install: function () { openSheet(); var b = layer.querySelector('[data-act="install"]'); if (b) b.click(); },
    canInstall: canInstall, version: '1.1'
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
