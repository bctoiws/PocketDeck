(function () {
  'use strict';

  var i18n = window.PocketDeckI18n;
  var t = i18n.t;

  var activeTab = 'connect';
  var lastStatus = null;

  function $(id) { return document.getElementById(id); }

  function initLang() {
    var sel = $('langSelect');
    sel.innerHTML = '';
    i18n.languages.forEach(function (item) {
      var opt = document.createElement('option');
      opt.value = item.code;
      opt.textContent = item.labelKey ? t(item.labelKey) : item.label;
      sel.appendChild(opt);
    });
    sel.value = i18n.getPref();
    fetch('/web-config.json', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (c) {
        if (c && typeof c.lang === 'string' && c.lang !== i18n.getPref()) {
          i18n.setLang(c.lang);
          sel.value = c.lang;
          sel.options[0].textContent = t('lang.auto');
          refreshAll();
        }
      })
      .catch(function () {});

    sel.addEventListener('change', function () {
      var lang = sel.value;
      i18n.setLang(lang);
      sel.options[0].textContent = t('lang.auto');
      fetch('/api/web-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang: lang })
      }).catch(function () {});
      if (window.PocketDeckPages && window.PocketDeckPages.setLanguage) {
        window.PocketDeckPages.setLanguage(lang);
        if (activeTab === 'pages' && window.PocketDeckPages.onShow) {
          window.PocketDeckPages.onShow();
        }
      }
      refreshAll();
    });
    i18n.apply(document);
  }

  function parseHash() {
    var raw = (location.hash || '').replace(/^#\/?/, '');
    if (!raw) return { tab: 'connect', sub: null };
    var parts = raw.split('/');
    var head = decodeURIComponent(parts[0] || '').toLowerCase();
    var sub = parts[1] ? decodeURIComponent(parts.slice(1).join('/')) : null;
    if (head === 'automation' || head === 'rules') return { tab: 'rules', sub: null };
    if (head === 'pages') return { tab: 'pages', sub: sub };
    if (head === 'settings') return { tab: 'settings', sub: sub };
    return { tab: 'connect', sub: null };
  }

  function hashFor(tab, sub) {
    if (tab === 'rules') return '#automation';
    if (tab === 'pages') return sub ? '#pages/' + encodeURIComponent(sub) : '#pages';
    if (tab === 'settings') return sub ? '#settings/' + encodeURIComponent(sub) : '#settings/weather';
    return '#connect';
  }

  function activateTab(tab, sub, pushHistory) {
    var btns = document.querySelectorAll('#sidebar .nav-btn');
    activeTab = tab;
    for (var j = 0; j < btns.length; j++) {
      btns[j].classList.toggle('active', btns[j].getAttribute('data-tab') === tab);
    }
    var isConnect = tab === 'connect';
    var isPages = tab === 'pages';
    var isRules = tab === 'rules';
    var isSettings = tab === 'settings';
    $('tab-connect').hidden = !isConnect;
    $('tab-pages').hidden = !isPages;
    $('tab-rules').hidden = !isRules;
    $('tab-settings').hidden = !isSettings;
    $('tab-placeholder').hidden = isConnect || isPages || isRules || isSettings;
    if (pushHistory) {
      var targetHash = hashFor(tab, sub);
      if (location.hash !== targetHash) history.pushState(null, '', targetHash);
    }
    if (isPages && window.PocketDeckPages) {
      window.PocketDeckPages.onShow(sub);
    } else if (isRules && window.PocketDeckRules) {
      window.PocketDeckRules.onShow();
    } else if (isSettings && window.PocketDeckSettings) {
      window.PocketDeckSettings.onShow(sub);
    } else if (!isConnect && !isPages && !isRules && !isSettings) {
      $('placeholderTitle').textContent = t('nav.' + tab);
    }
  }

  function initTabs() {
    var btns = document.querySelectorAll('#sidebar .nav-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        activateTab(this.getAttribute('data-tab'), null, true);
      });
    }
    window.addEventListener('hashchange', function () {
      var p = parseHash();
      activateTab(p.tab, p.sub, false);
    });
    var initial = parseHash();
    if (!location.hash) history.replaceState(null, '', hashFor(initial.tab, initial.sub));
    if (initial.tab !== 'connect') activateTab(initial.tab, initial.sub, false);
  }

  function formatAgo(ms) {
    if (!ms) return '';
    var diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diff < 15) return t('card.devices.justNow');
    if (diff < 60) return t('card.devices.agoSec', { n: diff });
    if (diff < 3600) return t('card.devices.agoMin', { n: Math.floor(diff / 60) });
    return t('card.devices.agoHour', { n: Math.floor(diff / 3600) });
  }

  function renderDevices(list) {
    var box = $('deviceList');
    box.innerHTML = '';
    var now = Date.now();
    var active = Array.isArray(list) ? list.filter(function (d) {
      return d && (d.connected === true || (d.lastSeen && (now - d.lastSeen) <= 45000));
    }) : [];
    if (active.length === 0) {
      var empty = document.createElement('p');
      empty.className = 'hint';
      empty.textContent = t('card.devices.empty');
      box.appendChild(empty);
      return;
    }
    active.forEach(function (d) {
      var row = document.createElement('div');
      row.className = 'device-item';

      var meta = document.createElement('div');
      meta.className = 'device-meta';
      var title = document.createElement('b');
      title.textContent = d.name || d.model || d.id || t('card.devices.unknown');
      var sub = document.createElement('small');
      var parts = [];
      if (d.via) parts.push(d.via);
      if (d.lastSeen) parts.push(formatAgo(d.lastSeen));
      sub.textContent = parts.join(' · ') || d.id || '';
      meta.appendChild(title);
      meta.appendChild(sub);
      row.appendChild(meta);

      box.appendChild(row);
    });
  }

  function renderStatus(st) {
    lastStatus = st;

    $('stAgent').textContent = st.agentRunning
      ? t('card.agent.running', { version: st.agentVersion || '?' })
      : t('card.agent.stopped');
    $('agentStoppedAlert').hidden = !!st.agentRunning;

    $('stHost').textContent = st.hostname || '—';
    var ip = (st.lanIps && st.lanIps[0]) || '127.0.0.1';
    $('stIp').textContent = ip;
    $('stPort').textContent = String(st.webPort || 8386);

    var webUrl = 'http://' + ip + ':' + (st.webPort || 8386) + '/';
    $('webUrl').textContent = webUrl;
    $('webQr').innerHTML = window.PocketDeckQrSvg(webUrl);
    $('webQr').title = t('card.web.qrZoomHint');
  }

  function refreshAll() {
    fetch('/api/pc-status', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (st) {
        renderStatus(st);
        if (!st.agentRunning) {
          renderDevices([]);
          return;
        }
        fetch('/api/phones', { cache: 'no-store' })
          .then(function (r) { return r.json(); })
          .then(renderDevices)
          .catch(function () {});
      })
      .catch(function () {});
  }

  $('btnRetry').addEventListener('click', refreshAll);

  $('btnCopyWeb').addEventListener('click', function () {
    var url = $('webUrl').textContent;
    var btn = $('btnCopyWeb');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        btn.textContent = t('card.web.copied');
        setTimeout(function () { btn.textContent = t('card.web.copy'); }, 1500);
      }).catch(function () {});
    }
  });

  function openModal(title, contentEl) {
    $('modalTitle').textContent = title;
    var body = $('modalBody');
    body.innerHTML = '';
    body.appendChild(contentEl);
    $('modalBackdrop').hidden = false;
  }

  function closeModal() {
    $('modalBackdrop').hidden = true;
    $('modalBody').innerHTML = '';
  }

  window.PocketDeckModal = { open: openModal, close: closeModal };

  $('modalClose').addEventListener('click', closeModal);
  $('modalBackdrop').addEventListener('click', function (e) {
    if (e.target === $('modalBackdrop')) closeModal();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('modalBackdrop').hidden) closeModal();
  });

  function openQrModal() {
    var url = $('webUrl').textContent;
    var wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.gap = '12px';
    wrap.style.alignItems = 'center';

    var qr = document.createElement('div');
    qr.className = 'qr-large';
    qr.innerHTML = window.PocketDeckQrSvg(url);

    var linkBox = document.createElement('div');
    linkBox.className = 'url-box';
    linkBox.textContent = url;

    wrap.appendChild(qr);
    wrap.appendChild(linkBox);
    openModal(t('card.web.qrModalTitle'), wrap);
  }

  $('webQr').addEventListener('click', openQrModal);
  $('webQr').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openQrModal();
    }
  });

  var PREVIEW_DEVICES = [
    { id: 'default', labelKey: 'preview.defaultSize', w: 820, h: 378, mmW: 0, mmH: 0 },
    { id: 'iphone-se', label: 'iPhone SE / 6 / 7 / 8 (104.1 × 58.5 mm)', w: 667, h: 375, mmW: 104.1, mmH: 58.5 },
    { id: 'iphone-plus', label: 'iPhone 6+ / 7+ / 8+ (121.8 × 68.5 mm)', w: 736, h: 414, mmW: 121.8, mmH: 68.5 },
    { id: 'iphone-mini', label: 'iPhone 12 mini / 13 mini (125.0 × 57.7 mm)', w: 812, h: 375, mmW: 125.0, mmH: 57.7 },
    { id: 'iphone-x', label: 'iPhone X / XS / 11 Pro (134.9 × 62.3 mm)', w: 812, h: 375, mmW: 134.9, mmH: 62.3 },
    { id: 'iphone-11pm', label: 'iPhone 11 Pro Max / XS Max (149.7 × 69.1 mm)', w: 896, h: 414, mmW: 149.7, mmH: 69.1 },
    { id: 'iphone-14', label: 'iPhone 12 / 13 / 14 (141.1 × 65.1 mm)', w: 844, h: 390, mmW: 141.1, mmH: 65.1 },
    { id: 'iphone-15', label: 'iPhone 15 / 16 / 15 Pro (142.1 × 65.6 mm)', w: 852, h: 393, mmW: 142.1, mmH: 65.6 },
    { id: 'iphone-max', label: 'iPhone 14 / 15 / 16 Pro Max (155.3 × 71.6 mm)', w: 932, h: 430, mmW: 155.3, mmH: 71.6 },
    { id: 'galaxy-s24', label: 'Samsung Galaxy S23 / S24 (144.2 × 66.6 mm)', w: 780, h: 360, mmW: 144.2, mmH: 66.6 },
    { id: 'galaxy-ultra', label: 'Samsung Galaxy S24 Ultra (158.1 × 73.1 mm)', w: 884, h: 412, mmW: 158.1, mmH: 73.1 },
    { id: 'pixel-9', label: 'Google Pixel 8 / 9 (145.6 × 65.6 mm)', w: 915, h: 412, mmW: 145.6, mmH: 65.6 },
    { id: 'ipad-mini', label: 'iPad mini 8.3" (179.0 × 119.0 mm)', w: 1024, h: 768, mmW: 179.0, mmH: 119.0 },
    { id: 'custom', labelKey: 'preview.customSize', w: 844, h: 390, mmW: 141.1, mmH: 65.1 }
  ];

  $('btnPreviewWeb').addEventListener('click', function () {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem('pb_preview_device') || '{}'); } catch (_) {}
    var curId = saved.id || 'iphone-se';
    var curMmW = Math.max(40, Math.min(400, Number(saved.mmW) || 104.1));
    var curMmH = Math.max(40, Math.min(300, Number(saved.mmH) || 58.5));
    var curInch = saved.pcInch != null ? Number(saved.pcInch) : 15.6;

    var container = document.createElement('div');
    container.className = 'preview-modal-body';

    var toolbar = document.createElement('div');
    toolbar.className = 'preview-toolbar';

    var sel = document.createElement('select');
    sel.className = 'input preview-device-select';
    PREVIEW_DEVICES.forEach(function (dev) {
      var o = document.createElement('option');
      o.value = dev.id;
      o.textContent = dev.labelKey ? t(dev.labelKey) : dev.label;
      sel.appendChild(o);
    });
    sel.value = PREVIEW_DEVICES.some(function (d) { return d.id === curId; }) ? curId : 'iphone-se';

    var inW = document.createElement('input');
    inW.type = 'number';
    inW.step = '0.1';
    inW.className = 'input preview-dim-input';
    inW.min = '40';
    inW.max = '400';
    inW.title = t('preview.widthMm');
    inW.value = String(curMmW);

    var xSpan = document.createElement('span');
    xSpan.className = 'hint';
    xSpan.textContent = '×';

    var inH = document.createElement('input');
    inH.type = 'number';
    inH.step = '0.1';
    inH.className = 'input preview-dim-input';
    inH.min = '40';
    inH.max = '300';
    inH.title = t('preview.heightMm');
    inH.value = String(curMmH);

    var mmUnit = document.createElement('span');
    mmUnit.className = 'hint';
    mmUnit.textContent = 'mm';

    var swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'btn';
    swapBtn.title = t('preview.rotate');
    swapBtn.textContent = '⇄';

    var selInch = document.createElement('select');
    selInch.className = 'input preview-inch-select';
    selInch.title = t('preview.pcInch');
    [
      [0, t('preview.pcAuto')],
      [13.3, 'PC 13.3"'],
      [14, 'PC 14"'],
      [15.6, 'PC 15.6"'],
      [16, 'PC 16"'],
      [17.3, 'PC 17.3"'],
      [24, 'PC 24"'],
      [27, 'PC 27"'],
      [32, 'PC 32"']
    ].forEach(function (item) {
      var o = document.createElement('option');
      o.value = String(item[0]);
      o.textContent = item[1];
      selInch.appendChild(o);
    });
    selInch.value = String(curInch);

    var scaleBadge = document.createElement('span');
    scaleBadge.className = 'hint preview-scale-badge';

    toolbar.appendChild(sel);
    toolbar.appendChild(inW);
    toolbar.appendChild(xSpan);
    toolbar.appendChild(inH);
    toolbar.appendChild(mmUnit);
    toolbar.appendChild(swapBtn);
    toolbar.appendChild(selInch);
    toolbar.appendChild(scaleBadge);

    var stageHost = document.createElement('div');
    stageHost.className = 'preview-stage-host';

    var wrap = document.createElement('div');
    wrap.className = 'preview-frame-wrap preview-frame-exact';
    var iframe = document.createElement('iframe');
    iframe.src = '/?stay=1';
    wrap.appendChild(iframe);
    stageHost.appendChild(wrap);

    container.appendChild(toolbar);
    container.appendChild(stageHost);

    function cssPxPerMm() {
      var diagIn = Number(selInch.value) || 0;
      if (diagIn > 0 && window.screen && window.screen.width && window.screen.height) {
        var dpr = window.devicePixelRatio || 1;
        var diagCssPx = Math.hypot(window.screen.width, window.screen.height);
        var ppiCss = diagCssPx / diagIn;
        return ppiCss / 25.4;
      }
      return 96 / 25.4;
    }

    function saveChoice() {
      try {
        localStorage.setItem('pb_preview_device', JSON.stringify({
          id: sel.value,
          mmW: curMmW,
          mmH: curMmH,
          pcInch: Number(selInch.value) || 0
        }));
      } catch (_) {}
    }

    function applyViewportSize() {
      var dev = PREVIEW_DEVICES.filter(function (d) { return d.id === sel.value; })[0];
      if (sel.value === 'default') {
        inW.disabled = true;
        inH.disabled = true;
        wrap.style.width = '820px';
        wrap.style.height = '378px';
        wrap.style.transform = 'none';
        stageHost.style.width = '832px';
        stageHost.style.height = '390px';
        scaleBadge.textContent = '820 × 378 px';
        saveChoice();
        return;
      }
      inW.disabled = false;
      inH.disabled = false;
      curMmW = Math.max(40, Math.min(400, Number(inW.value) || 104.1));
      curMmH = Math.max(40, Math.min(300, Number(inH.value) || 58.5));

      var pxPerMm = cssPxPerMm();
      var targetCssW = curMmW * pxPerMm;
      var targetCssH = curMmH * pxPerMm;

      var vpW = (dev && dev.id !== 'custom') ? dev.w : Math.round(curMmW * 6.2);
      var vpH = (dev && dev.id !== 'custom') ? dev.h : Math.round(curMmH * 6.2);
      if (curMmW < curMmH && vpW > vpH) {
        var t1 = vpW; vpW = vpH; vpH = t1;
      } else if (curMmW > curMmH && vpW < vpH) {
        var t2 = vpW; vpW = vpH; vpH = t2;
      }

      var scaleX = targetCssW / vpW;
      var scaleY = targetCssH / vpH;
      var scale = (scaleX + scaleY) / 2;

      wrap.style.width = vpW + 'px';
      wrap.style.height = vpH + 'px';
      wrap.style.transform = 'scale(' + scale.toFixed(4) + ')';
      wrap.style.transformOrigin = 'top left';
      wrap.style.borderWidth = Math.max(2, Math.round(5 / scale)) + 'px';
      wrap.style.borderRadius = Math.max(10, Math.round(16 / scale)) + 'px';
      stageHost.style.width = Math.ceil(targetCssW + 10) + 'px';
      stageHost.style.height = Math.ceil(targetCssH + 10) + 'px';

      scaleBadge.textContent = curMmW.toFixed(1) + ' × ' + curMmH.toFixed(1) + ' mm';
      saveChoice();
    }

    sel.addEventListener('change', function () {
      var found = PREVIEW_DEVICES.filter(function (d) { return d.id === sel.value; })[0];
      if (found && found.id !== 'custom' && found.id !== 'default') {
        inW.value = String(found.mmW);
        inH.value = String(found.mmH);
      }
      applyViewportSize();
    });

    function onManualDim() {
      sel.value = 'custom';
      applyViewportSize();
    }

    inW.addEventListener('input', onManualDim);
    inH.addEventListener('input', onManualDim);
    selInch.addEventListener('change', applyViewportSize);
    swapBtn.addEventListener('click', function () {
      var tmp = inW.value;
      inW.value = inH.value;
      inH.value = tmp;
      if (sel.value === 'default') sel.value = 'custom';
      applyViewportSize();
    });

    var onResize = function () {
      if ($('modalBackdrop').hidden) {
        window.removeEventListener('resize', onResize);
        return;
      }
      applyViewportSize();
    };
    window.addEventListener('resize', onResize);

    if (sel.value !== 'custom' && sel.value !== 'default') {
      var initDev = PREVIEW_DEVICES.filter(function (d) { return d.id === sel.value; })[0];
      if (initDev) {
        inW.value = String(initDev.mmW);
        inH.value = String(initDev.mmH);
      }
    }

    openModal(t('card.web.previewModalTitle'), container);
    applyViewportSize();
  });

  initLang();
  initTabs();
  refreshAll();
  setInterval(refreshAll, 5000);
})();
