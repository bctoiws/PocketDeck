(function () {
  'use strict';

  var i18n = window.PocketDeckI18n;
  var t = i18n.t;

  var cfg = null;
  var cfgVersion = null;
  var loaded = false;
  var activeSub = 'weather';

  function $(id) { return document.getElementById(id); }

  function setSubTab(sub, updateHash) {
    if (['weather', 'display', 'ai', 'integrations'].indexOf(sub) < 0) sub = 'weather';
    activeSub = sub;
    var btns = document.querySelectorAll('#settingsSubtabs .subtab-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-sub') === sub);
    }
    ['weather', 'display', 'ai', 'integrations'].forEach(function (k) {
      $('sub-' + k).hidden = k !== sub;
    });
    if (updateHash !== false && !$('tab-settings').hidden) {
      var target = '#settings/' + sub;
      if (location.hash !== target) history.replaceState(null, '', target);
    }
  }

  function fillForm() {
    if (!cfg) return;
    var wx = cfg.weather || {};
    $('stWxCity').value = wx.city || '';
    $('stWxLat').value = wx.lat != null ? wx.lat : '';
    $('stWxLon').value = wx.lon != null ? wx.lon : '';
    $('stWxUnit').value = wx.unit || 'celsius';
    $('stWxModel').value = wx.model || '';

    var d = cfg.display || {};
    var h12 = d.hour12;
    $('stHour12').value = h12 === true ? 'true' : (h12 === 'auto' ? 'auto' : 'false');
    $('stSeconds').checked = d.showSeconds !== false;
    $('stToast').checked = d.finishToast !== false;
    $('stOled').checked = d.pixelShift === true;
    $('stLunarDate').checked = d.lunarDate === true;
    $('stIdleDim').value = d.idleDimMin != null ? d.idleDimMin : 0;
    $('stPageBar').value = d.pageBar || 'dots';
    $('stBarSide').value = d.pageBarSide || 'bottom';

    var n = cfg.night || {};
    $('stNightOn').checked = n.enabled !== false;
    $('stNightStart').value = n.start || '00:30';
    $('stNightEnd').value = n.end || '07:30';

    $('stAiCursor').checked = !!(cfg.cursor && cfg.cursor.sessions);
    $('stAiAnti').checked = !!(cfg.antigravity && cfg.antigravity.sessions);
    $('stAiOpenCode').checked = !!(cfg.opencode && cfg.opencode.sessions);
    $('stAiClaudeApp').checked = !cfg.claude || cfg.claude.phoneApprovals !== false;
    $('stAiClaudeAway').checked = !!(cfg.claude && cfg.claude.onlyWhenAway);
    $('stAiClaudeConv').checked = !!(cfg.claude && cfg.claude.shareConversation);
    $('stAiCodexLive').checked = !!(cfg.codexBar && cfg.codexBar.codexLiveQuota);

    var obs = cfg.obs || {};
    $('stObsOn').checked = !!obs.enabled;
    $('stObsUrl').value = obs.url || 'ws://127.0.0.1:4455';
    $('stObsPass').value = obs.password || '';

    var ha = cfg.homeAssistant || {};
    $('stHaUrl').value = ha.url || '';
    $('stHaToken').value = ha.token || '';
    if ($('stHaOn')) $('stHaOn').checked = !!(ha.url || ha.token);

    var dc = cfg.discord || {};
    $('stDiscordOn').checked = !!dc.enabled;
    $('stDiscordId').value = dc.clientId || '';

    var ph = cfg.photos || {};
    $('stPhotoSource').value = ph.source === 'immich' ? 'immich' : 'folder';
    $('stPhotoFolder').value = ph.folder || '';
    $('stPhotoSubfolders').checked = ph.subfolders !== false;
    $('stImmichUrl').value = ph.immichUrl || '';
    $('stImmichKey').value = ph.immichKey || '';
    var ai = cfg.aiHolidays || {};
    if ($('stAiApiKey')) $('stAiApiKey').value = ai.apiKey || '';
    if ($('stAiBaseUrl')) $('stAiBaseUrl').value = ai.baseUrl || '';
    if ($('stAiModel')) $('stAiModel').value = ai.model || '';
    renderPhotoSource();
    syncCollapsibleCards();
  }

  function syncCollapsibleCards() {
    var pairs = [
      ['stNightOn', 'nightBody'],
      ['stObsOn', 'obsBody'],
      ['stHaOn', 'haBody'],
      ['stDiscordOn', 'discordBody']
    ];
    pairs.forEach(function (pair) {
      var chk = $(pair[0]);
      var body = $(pair[1]);
      if (chk && body) body.hidden = !chk.checked;
    });
  }

  function collectForm() {
    if (!cfg) return;
    cfg.weather = cfg.weather || {};
    cfg.weather.city = $('stWxCity').value.trim();
    cfg.weather.lat = Number($('stWxLat').value) || 0;
    cfg.weather.lon = Number($('stWxLon').value) || 0;
    cfg.weather.unit = $('stWxUnit').value;
    cfg.weather.model = $('stWxModel').value;

    cfg.display = cfg.display || {};
    var h12 = $('stHour12').value;
    cfg.display.hour12 = h12 === 'true' ? true : (h12 === 'auto' ? 'auto' : false);
    cfg.display.showSeconds = $('stSeconds').checked;
    cfg.display.finishToast = $('stToast').checked;
    cfg.display.pixelShift = $('stOled').checked;
    cfg.display.lunarDate = $('stLunarDate').checked;
    cfg.display.idleDimMin = Math.max(0, Number($('stIdleDim').value) || 0);
    cfg.display.pageBar = $('stPageBar').value;
    cfg.display.pageBarSide = $('stBarSide').value;

    cfg.night = cfg.night || {};
    cfg.night.enabled = $('stNightOn').checked;
    cfg.night.start = $('stNightStart').value || '00:30';
    cfg.night.end = $('stNightEnd').value || '07:30';

    cfg.cursor = cfg.cursor || {};
    cfg.cursor.sessions = $('stAiCursor').checked;
    cfg.antigravity = cfg.antigravity || {};
    cfg.antigravity.sessions = $('stAiAnti').checked;
    cfg.opencode = cfg.opencode || {};
    cfg.opencode.sessions = $('stAiOpenCode').checked;
    cfg.claude = cfg.claude || {};
    cfg.claude.phoneApprovals = $('stAiClaudeApp').checked;
    cfg.claude.onlyWhenAway = $('stAiClaudeAway').checked;
    cfg.claude.shareConversation = $('stAiClaudeConv').checked;
    cfg.codexBar = cfg.codexBar || {};
    cfg.codexBar.codexLiveQuota = $('stAiCodexLive').checked;

    cfg.obs = cfg.obs || {};
    cfg.obs.enabled = $('stObsOn').checked;
    cfg.obs.url = $('stObsUrl').value.trim();
    cfg.obs.password = $('stObsPass').value;

    cfg.homeAssistant = cfg.homeAssistant || {};
    cfg.homeAssistant.url = $('stHaUrl').value.trim();
    cfg.homeAssistant.token = $('stHaToken').value.trim();

    cfg.discord = cfg.discord || {};
    cfg.discord.enabled = $('stDiscordOn').checked;
    cfg.discord.clientId = $('stDiscordId').value.trim();

    cfg.photos = cfg.photos || {};
    cfg.photos.source = $('stPhotoSource').value === 'immich' ? 'immich' : 'folder';
    cfg.photos.folder = $('stPhotoFolder').value.trim();
    cfg.photos.subfolders = $('stPhotoSubfolders').checked;
    cfg.photos.immichUrl = $('stImmichUrl').value.trim();
    cfg.photos.immichKey = $('stImmichKey').value.trim();
    var albOpt = $('stImmichAlbum').selectedOptions && $('stImmichAlbum').selectedOptions[0];
    cfg.photos.immichAlbum = albOpt ? albOpt.value : (cfg.photos.immichAlbum || '');
    cfg.photos.immichAlbumName = (albOpt && albOpt.value) ? albOpt.textContent.replace(/ \(\d+\)$/, '') : '';
    cfg.aiHolidays = {
      apiKey: ($('stAiApiKey') ? $('stAiApiKey').value : '').trim(),
      baseUrl: ($('stAiBaseUrl') ? $('stAiBaseUrl').value : '').trim(),
      model: ($('stAiModel') ? $('stAiModel').value : '').trim()
    };
  }

  function checkPcLocation(useIpFallback) {
    var box = $('wxLocStatus');
    var ipBtn = $('btnWxUseIp');
    box.hidden = false;
    box.className = 'status-box';
    box.textContent = t('settings.wx.checking');
    ipBtn.hidden = true;

    fetch('/api/pc-location' + (useIpFallback ? '?fallback=ip' : ''), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.status === 'ok' && d.lat != null && d.lon != null) {
          box.className = 'status-box ok';
          box.textContent = d.source === 'ip' ? t('settings.wx.ipOk') : t('settings.wx.permOk');
          $('stWxLat').value = d.lat;
          $('stWxLon').value = d.lon;
          if (d.city) $('stWxCity').value = d.city;
          return;
        }
        box.className = 'status-box warn';
        box.textContent = d.status === 'denied' ? t('settings.wx.permDenied') : t('settings.wx.permUnavailable');
        ipBtn.hidden = false;
      })
      .catch(function () {
        box.className = 'status-box warn';
        box.textContent = t('settings.wx.permUnavailable');
        ipBtn.hidden = false;
      });
  }

  function searchCities() {
    var q = $('stWxSearch').value.trim();
    var box = $('wxSearchResults');
    if (q.length < 2) { box.innerHTML = ''; return; }
    fetch('/api/weather-search?q=' + encodeURIComponent(q), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        box.innerHTML = '';
        (d.results || []).forEach(function (c) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'city-item';
          var left = document.createElement('b');
          left.textContent = [c.name, c.admin1, c.country].filter(Boolean).join(', ');
          var right = document.createElement('small');
          right.textContent = c.lat + ', ' + c.lon;
          btn.appendChild(left);
          btn.appendChild(right);
          btn.addEventListener('click', function () {
            $('stWxCity').value = c.name;
            $('stWxLat').value = c.lat;
            $('stWxLon').value = c.lon;
            box.innerHTML = '';
          });
          box.appendChild(btn);
        });
      })
      .catch(function () {});
  }

  var immichAlbums = [];
  var immichFor = '';
  var immichSeq = 0;

  function immichConnKey() {
    return JSON.stringify([$('stImmichUrl').value.trim(), $('stImmichKey').value.trim()]);
  }

  function fillImmichAlbums(albums, curId, curName) {
    var sel = $('stImmichAlbum');
    sel.innerHTML = '';
    function add(val, lbl) {
      var o = document.createElement('option');
      o.value = val;
      o.textContent = lbl;
      sel.appendChild(o);
    }
    if (!albums.length) {
      add(curId || '', curId ? (curName || t('settings.int.immichChosen')) : t('settings.int.immichLoadFirst'));
    } else {
      add('', t('settings.int.immichChoose'));
      if (curId && !albums.some(function (a) { return a.id === curId; })) {
        add(curId, curName || t('settings.int.immichChosen'));
      }
      albums.forEach(function (a) {
        add(a.id, (a.name || 'Untitled') + ' (' + a.count + ')');
      });
    }
    sel.value = curId || '';
  }

  function renderPhotoSource() {
    var isImmich = $('stPhotoSource').value === 'immich';
    $('stPhotoFolderBox').hidden = isImmich;
    $('stPhotoImmichBox').hidden = !isImmich;
    if (immichAlbums.length && immichFor !== immichConnKey()) {
      immichAlbums = [];
      immichFor = '';
      $('immichLoadState').textContent = '';
    }
    var ph = (cfg && cfg.photos) || {};
    fillImmichAlbums(immichAlbums, ph.immichAlbum || '', ph.immichAlbumName || '');
  }

  function loadImmichAlbums() {
    var state = $('immichLoadState');
    var conn = immichConnKey();
    var seq = ++immichSeq;
    state.textContent = t('settings.int.immichLoading');
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 35000);
    fetch('/api/immich/albums', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: $('stImmichUrl').value.trim(), key: $('stImmichKey').value.trim() })
    }).then(function (r) { return r.json(); })
      .then(function (d) {
        if (seq !== immichSeq) return;
        if (conn !== immichConnKey()) { state.textContent = ''; return; }
        if (d.error) { state.textContent = d.error; return; }
        immichAlbums = Array.isArray(d.albums) ? d.albums : [];
        immichFor = conn;
        var ph = (cfg && cfg.photos) || {};
        fillImmichAlbums(immichAlbums, ph.immichAlbum || '', ph.immichAlbumName || '');
        state.textContent = immichAlbums.length
          ? t('settings.int.immichCount', { n: immichAlbums.length })
          : t('settings.int.immichNone');
      })
      .catch(function () {
        if (seq === immichSeq) {
          state.textContent = conn === immichConnKey() ? t('settings.int.immichFailed') : '';
        }
      })
      .finally(function () { clearTimeout(timer); });
  }

  async function testAiKey() {
    var st = $('stAiStatus');
    var btn = $('btnTestAiKey');
    var apiKey = ($('stAiApiKey') ? $('stAiApiKey').value : '').trim();
    var baseUrl = ($('stAiBaseUrl') ? $('stAiBaseUrl').value : '').trim();
    var model = ($('stAiModel') ? $('stAiModel').value : '').trim();
    if (!apiKey) {
      if (st) { st.textContent = t('settings.int.aiEmpty'); st.style.color = '#f87171'; }
      return;
    }
    if (btn) btn.disabled = true;
    if (st) { st.textContent = t('settings.int.aiTesting'); st.style.color = ''; }
    try {
      var r = await fetch('/api/holidays/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey, baseUrl: baseUrl, model: model })
      });
      var txt = await r.text();
      var res = null;
      try { res = txt ? JSON.parse(txt) : null; } catch (_e) { res = null; }
      if (!res) {
        throw new Error('HTTP ' + r.status + (r.status === 404 ? ' (Cần khởi động lại server.py)' : ''));
      }
      if (res && res.ok) {
        var sample = res.sample ? (res.sample.name + ' (' + res.sample.date + ')') : 'OK';
        if (st) {
          st.textContent = t('settings.int.aiOk').replace('{provider}', res.provider || 'ai').replace('{model}', res.model || '').replace('{sample}', sample);
          st.style.color = '#4ade80';
        }
      } else {
        if (st) {
          st.textContent = t('settings.int.aiFail').replace('{provider}', (res && res.provider) || 'ai').replace('{error}', (res && res.error) || 'Unknown error');
          st.style.color = '#f87171';
        }
      }
    } catch (err) {
      if (st) {
        st.textContent = t('settings.int.aiFail').replace('{provider}', 'ai').replace('{error}', err.message || String(err));
        st.style.color = '#f87171';
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function bindEvents() {
    var btns = document.querySelectorAll('#settingsSubtabs .subtab-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        setSubTab(this.getAttribute('data-sub'));
      });
    }

    ['stNightOn', 'stObsOn', 'stHaOn', 'stDiscordOn'].forEach(function (id) {
      if ($(id)) $(id).addEventListener('change', syncCollapsibleCards);
    });

    $('btnWxCheckLoc').addEventListener('click', function () { checkPcLocation(false); });
    $('btnWxUseIp').addEventListener('click', function () { checkPcLocation(true); });
    $('btnWxSearch').addEventListener('click', searchCities);
    $('stWxSearch').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); searchCities(); }
    });
    $('stPhotoSource').addEventListener('change', renderPhotoSource);
    $('btnImmichLoad').addEventListener('click', loadImmichAlbums);
    if ($('btnTestAiKey')) {
      $('btnTestAiKey').addEventListener('click', testAiKey);
    }

    $('stSave').addEventListener('click', function () {
      if (!cfg) return;
      collectForm();
      var st = $('stSaveStatus');
      st.textContent = t('pages.saving');

      function sendPut(allowRetry) {
        var headers = { 'Content-Type': 'application/json' };
        if (cfgVersion) headers['X-Config-Version'] = cfgVersion;
        return fetch('/api/settings', {
          method: 'PUT',
          headers: headers,
          body: JSON.stringify(cfg)
        }).then(function (r) {
          var ver = r.headers.get('X-Config-Version');
          if (ver) cfgVersion = ver;
          if (r.status === 409 && allowRetry) {
            return fetch('/api/settings', { cache: 'no-store' }).then(function (gr) {
              var freshVer = gr.headers.get('X-Config-Version');
              if (freshVer) cfgVersion = freshVer;
              return sendPut(false);
            });
          }
          if (!r.ok) throw new Error('HTTP ' + r.status);
          if (window.PocketDeckPages && window.PocketDeckPages.updateDisplay) {
            window.PocketDeckPages.updateDisplay(cfg.display);
          }
          st.textContent = t('pages.saved');
          setTimeout(function () { if (st.textContent === t('pages.saved')) st.textContent = ''; }, 2000);
        });
      }

      sendPut(true).catch(function () {
        st.textContent = t('pages.saveErr');
      });
    });
  }

  function loadData() {
    fetch('/api/settings', { cache: 'no-store' })
      .then(function (r) {
        cfgVersion = r.headers.get('X-Config-Version');
        if (!r.ok) throw new Error('offline');
        return r.json();
      })
      .then(function (data) {
        cfg = data;
        loaded = true;
        $('settingsAgentAlert').hidden = true;
        $('settingsShell').hidden = false;
        fillForm();
        setSubTab(activeSub);
      })
      .catch(function () {
        $('settingsAgentAlert').hidden = false;
        $('settingsShell').hidden = true;
      });
  }

  bindEvents();

  window.PocketDeckSettings = {
    onShow: function (sub) {
      if (sub) setSubTab(sub, false);
      loadData();
    }
  };
})();
