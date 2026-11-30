// Web bridge for PocketDeck (iOS Safari / PWA & Android Web)
(function () {
  'use strict';

  // Polyfills for older iOS Safari (iOS 12 - 15)
  if (!Object.fromEntries) {
    Object.fromEntries = function (entries) {
      var obj = {};
      for (var i = 0; i < entries.length; i++) obj[entries[i][0]] = entries[i][1];
      return obj;
    };
  }
  if (!Object.hasOwn) {
    Object.hasOwn = function (obj, prop) { return Object.prototype.hasOwnProperty.call(obj, prop); };
  }
  if (window.Element && Element.prototype) {
    var origScrollTo = Element.prototype.scrollTo;
    Element.prototype.scrollTo = function (x, y) {
      if (x && typeof x === 'object') {
        if (typeof x.left === 'number') this.scrollLeft = x.left;
        if (typeof x.top === 'number') this.scrollTop = x.top;
        return;
      }
      if (origScrollTo) return origScrollTo.apply(this, arguments);
      this.scrollLeft = x || 0;
      this.scrollTop = y || 0;
    };
  }
  if (!String.prototype.replaceAll) {
    String.prototype.replaceAll = function (search, rep) {
      return this.split(search).join(rep);
    };
  }
  if (!Array.prototype.at) {
    Array.prototype.at = function (n) {
      n = Math.trunc(n) || 0;
      if (n < 0) n += this.length;
      return (n < 0 || n >= this.length) ? undefined : this[n];
    };
  }

  var DEVICE_ID = 'iphone-web-' + (localStorage.getItem('pb_ios_id') || (function () {
    var id = Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem('pb_ios_id', id); } catch (_) {}
    return id;
  })());

  var isMobileDevice = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  var batteryState = { level: -1, charging: false, plugged: false };
  if (isMobileDevice && navigator.getBattery) {
    navigator.getBattery().then(function (b) {
      function sync() {
        batteryState.level = typeof b.level === 'number' ? Math.round(b.level * 100) : -1;
        batteryState.charging = !!b.charging;
        batteryState.plugged = !!b.charging;
      }
      sync();
      b.addEventListener('levelchange', sync);
      b.addEventListener('chargingchange', sync);
    }).catch(function () {});
  }

  // Keep screen awake on iOS 16.4+ Safari / PWA
  var wakeLock = null;
  function requestWakeLock() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (wl) {
      wakeLock = wl;
      wl.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () {});
  }
  document.addEventListener('visibilitychange', requestWakeLock);
  window.addEventListener('pointerdown', requestWakeLock, { passive: true });
  requestWakeLock();

  // Trackpad POST helper (throttled lightly so rapid touch moves stay smooth)
  function sendTrackpad(type, dx, dy, delta) {
    fetch('/agent/api/trackpad', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PhoneBox-Panel': '1'
      },
      body: JSON.stringify({ type: type, dx: dx || 0, dy: dy || 0, delta: delta || 0 }),
      cache: 'no-store'
    }).catch(function () {});
  }

  var pcName = window.__pbHostName || 'PC';

  // Shim matching Android's @JavascriptInterface Bridge in MainActivity.kt
  window.Android = {
    trackpad: function (_key, type, dx, dy, delta) { sendTrackpad(type, dx, dy, delta); },
    setLanguage: function (_key, tag) { try { localStorage.setItem('pb_lang', tag || ''); } catch (_) {} },
    setBrightness: function () {},
    haptic: function () { if (navigator.vibrate) try { navigator.vibrate(10); } catch (_) {} },
    buzz: function () { if (navigator.vibrate) try { navigator.vibrate([30, 40, 30]); } catch (_) {} },
    battery: function () { return JSON.stringify(batteryState); },
    transport: function () { return 'wifi'; },
    setVolumeKeys: function () {},
    is24Hour: function () {
      try {
        var f = new Intl.DateTimeFormat(navigator.language || 'en-GB', { hour: 'numeric' }).resolvedOptions();
        return !f.hour12;
      } catch (_) { return true; }
    },
    sensors: function () { return '{}'; },
    setPinned: function () {},
    pcs: function () {
      return JSON.stringify([{ id: 'local', name: pcName, active: true, transport: 'wifi' }]);
    },
    selectPc: function () {},
    forgetPc: function () {},
    canWake: function () { return false; },
    wakePc: function () { return false; },
    setOrientation: function () {},
    setHomeScreen: function () {},
    version: function () { return '1.0.0-web'; },
    canListen: function () { return false; },
    listen: function () { return 0; },
    stopListening: function () {},
    cancelListening: function () {}
  };

  window.__pbDeviceId = DEVICE_ID;

  // Sync web-config.json (auto-rotate + language from Trang cấu hình)
  (function () {
    var params = new URLSearchParams(location.search);
    var hasParam = params.has('rotate');
    var rotateSec = hasParam ? Math.max(0, parseInt(params.get('rotate'), 10) || 0) : 0;
    var isPreview = params.has('preview');
    var activeLang = null;

    function applyLang(lang) {
      if (!lang || isPreview) return;
      if (!window.PhoneBoxI18n || typeof window.PhoneBoxI18n.setLang !== 'function') return;
      if (activeLang === null) {
        activeLang = lang;
        var curPref = typeof window.PhoneBoxI18n.getPref === 'function' ? window.PhoneBoxI18n.getPref() : null;
        if (curPref !== lang) {
          window.PhoneBoxI18n.setLang(lang);
          if (typeof window.PhoneBoxI18n.applyDom === 'function') window.PhoneBoxI18n.applyDom(document);
        }
        return;
      }
      if (lang !== activeLang) {
        activeLang = lang;
        var changed = window.PhoneBoxI18n.setLang(lang);
        if (changed) location.reload();
      }
    }

    function syncWebConfig() {
      fetch('/web-config.json', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (c) {
          if (!c) return;
          if (!hasParam && typeof c.rotateSec === 'number') rotateSec = Math.max(0, c.rotateSec);
          if (typeof c.lang === 'string') applyLang(c.lang);
        })
        .catch(function () {});
    }
    syncWebConfig();
    setInterval(syncWebConfig, 5000);

    var lastInteract = Date.now();
    function markInteract() { lastInteract = Date.now(); }
    window.addEventListener('touchstart', markInteract, { passive: true });
    window.addEventListener('pointerdown', markInteract, { passive: true });

    setInterval(function () {
      if (rotateSec <= 0 || document.hidden) return;
      if (Date.now() - lastInteract < rotateSec * 1000) return;
      var approval = document.getElementById('approval');
      var overview = document.getElementById('overview');
      var night = document.getElementById('night');
      if (approval && !approval.hidden) return;
      if (overview && !overview.hidden) return;
      if (night && night.offsetParent !== null) return;
      if (typeof window.onAndroidKey === 'function') {
        lastInteract = Date.now();
        window.onAndroidKey('next');
      }
    }, 1000);
  })();
})();
