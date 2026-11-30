(function () {
  'use strict';

  var i18n = window.PocketDeckI18n;
  var t = i18n.t;

  var cfg = null;
  var cfgVersion = null;
  var widgetsMeta = [];
  var widgetByType = {};
  var templatesMeta = [];
  var selPage = 0;
  var selWidget = -1;
  var dragPageIdx = -1;
  var stageMode = 'layout';
  var previewFrame = null;
  var previewReady = false;
  var scannedAppsCache = null;
  var loaded = false;
  var pendingPageId = null;

  function syncPageHash() {
    var sec = $('tab-pages');
    var p = currentPage();
    if (!sec || sec.hidden || !p || !p.id) return;
    var target = '#pages/' + encodeURIComponent(p.id);
    if (location.hash !== target) history.replaceState(null, '', target);
  }

  function applyPendingPage() {
    if (!pendingPageId || !cfg || !Array.isArray(cfg.pages)) return;
    var idx = cfg.pages.findIndex(function (p) { return p.id === pendingPageId; });
    if (idx >= 0) selPage = idx;
    pendingPageId = null;
  }

  function $(id) { return document.getElementById(id); }

  function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function currentPage() {
    if (!cfg || !Array.isArray(cfg.pages)) return null;
    if (selPage < 0 || selPage >= cfg.pages.length) selPage = 0;
    return cfg.pages[selPage] || null;
  }

  function sendPreview() {
    if (!cfg || !previewFrame || !previewReady || stageMode !== 'live') return;
    var previewCfg = deepClone(cfg);
    previewCfg.display = previewCfg.display || {};
    previewCfg.display.language = i18n.getPref();
    previewFrame.contentWindow.postMessage({
      type: 'phonebox-preview',
      config: previewCfg,
      page: selPage
    }, location.origin);
  }

  window.addEventListener('message', function (e) {
    if (e.origin === location.origin && e.data && e.data.type === 'phonebox-preview-ready') {
      previewReady = true;
      sendPreview();
    }
  });

  function renderPageList() {
    var box = $('pagesList');
    box.innerHTML = '';
    if (!cfg || !Array.isArray(cfg.pages)) return;

    cfg.pages.forEach(function (p, idx) {
      var item = document.createElement('div');
      item.className = 'page-item' + (idx === selPage ? ' active' : '') + (p.enabled === false ? ' is-hidden' : '');
      item.draggable = true;

      var name = document.createElement('div');
      name.className = 'page-item-name';
      name.appendChild(document.createTextNode((p.icon || '📄') + ' '));
      var span = document.createElement('span');
      span.textContent = (p.id === 'world' && (!p.title || p.title === 'World'))
        ? t('pages.worldTitle')
        : (p.title || p.id || ('Page ' + (idx + 1)));
      name.appendChild(span);

      var actions = document.createElement('div');
      actions.className = 'page-item-actions';

      var toggle = document.createElement('label');
      toggle.className = 'page-toggle';
      toggle.title = t('pages.shown');
      toggle.addEventListener('click', function (e) { e.stopPropagation(); });
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = p.enabled !== false;
      cb.addEventListener('change', function () {
        p.enabled = cb.checked;
        item.classList.toggle('is-hidden', !cb.checked);
        sendPreview();
      });
      var track = document.createElement('span');
      track.className = 'page-toggle-track';
      toggle.appendChild(cb);
      toggle.appendChild(track);

      actions.appendChild(toggle);
      item.appendChild(name);
      item.appendChild(actions);

      item.addEventListener('click', function () {
        selPage = idx;
        selWidget = -1;
        renderAll();
      });

      item.addEventListener('dragstart', function (e) {
        dragPageIdx = idx;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(idx));
      });
      item.addEventListener('dragover', function (e) {
        if (dragPageIdx < 0 || dragPageIdx === idx) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        item.classList.add('drag-over');
      });
      item.addEventListener('dragleave', function () {
        item.classList.remove('drag-over');
      });
      item.addEventListener('drop', function (e) {
        e.preventDefault();
        item.classList.remove('drag-over');
        if (dragPageIdx < 0 || dragPageIdx === idx) return;
        var moved = cfg.pages.splice(dragPageIdx, 1)[0];
        cfg.pages.splice(idx, 0, moved);
        if (selPage === dragPageIdx) selPage = idx;
        else if (dragPageIdx < selPage && idx >= selPage) selPage -= 1;
        else if (dragPageIdx > selPage && idx <= selPage) selPage += 1;
        dragPageIdx = -1;
        renderAll();
      });
      item.addEventListener('dragend', function () {
        dragPageIdx = -1;
        var items = box.querySelectorAll('.page-item.drag-over');
        for (var i = 0; i < items.length; i++) items[i].classList.remove('drag-over');
      });

      box.appendChild(item);
    });
  }

  function renderToolbar() {
    var p = currentPage();
    if (!p) return;
    $('pgIcon').value = p.icon || '';
    $('pgTitle').value = p.title || '';
    $('pgBackHome').value = p.idleReturnSec == null ? '' : String(p.idleReturnSec);
    $('pgDelete').disabled = cfg.pages.length <= 1;

    $('btnModeLayout').classList.toggle('active', stageMode === 'layout');
    $('btnModeLive').classList.toggle('active', stageMode === 'live');
  }

  function attachDrag(tile, w, idx) {
    tile.addEventListener('pointerdown', function (e) {
      if (e.target.classList.contains('stage-resize') || e.target.closest('.stage-tile-remove')) return;
      e.preventDefault();
      selWidget = idx;
      var grid = $('stageGrid');
      for (var c = 0; c < grid.children.length; c++) {
        grid.children[c].classList.toggle('selected', c === idx);
      }
      renderOptions();

      var rect = grid.getBoundingClientRect();
      var colW = rect.width / 12;
      var rowH = rect.height / 6;
      var startX = e.clientX, startY = e.clientY;
      var origX = w.x, origY = w.y;

      function onMove(ev) {
        var dx = Math.round((ev.clientX - startX) / colW);
        var dy = Math.round((ev.clientY - startY) / rowH);
        w.x = Math.max(0, Math.min(12 - w.w, origX + dx));
        w.y = Math.max(0, Math.min(6 - w.h, origY + dy));
        tile.style.gridArea = (w.y + 1) + ' / ' + (w.x + 1) + ' / span ' + w.h + ' / span ' + w.w;
      }

      function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        renderStage();
        sendPreview();
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function attachResize(handle, w, idx) {
    handle.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      selWidget = idx;
      var meta = widgetByType[w.type] || {};
      var minW = meta.minW || 1;
      var minH = meta.minH || 1;
      var grid = $('stageGrid');
      var rect = grid.getBoundingClientRect();
      var colW = rect.width / 12;
      var rowH = rect.height / 6;
      var startX = e.clientX, startY = e.clientY;
      var origW = w.w, origH = w.h;

      function onMove(ev) {
        var dw = Math.round((ev.clientX - startX) / colW);
        var dh = Math.round((ev.clientY - startY) / rowH);
        w.w = Math.max(minW, Math.min(12 - w.x, origW + dw));
        w.h = Math.max(minH, Math.min(6 - w.y, origH + dh));
        var active = grid.children[idx];
        if (active) {
          active.style.gridArea = (w.y + 1) + ' / ' + (w.x + 1) + ' / span ' + w.h + ' / span ' + w.w;
          var metaEl = active.querySelector('.stage-tile-meta');
          if (metaEl) metaEl.textContent = w.w + '×' + w.h;
        }
      }

      function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        renderStage();
        sendPreview();
      }

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function renderStage() {
    var grid = $('stageGrid');
    var liveBox = $('stageLiveBox');
    var isLive = stageMode === 'live';
    grid.hidden = isLive;
    liveBox.hidden = !isLive;

    if (isLive) {
      if (!previewFrame) {
        previewFrame = document.createElement('iframe');
        previewFrame.className = 'stage-live';
        previewFrame.src = '/?preview=1';
        liveBox.appendChild(previewFrame);
      } else {
        sendPreview();
      }
      return;
    }

    grid.innerHTML = '';
    var p = currentPage();
    if (!p || !Array.isArray(p.widgets)) return;

    var isDeckPage = p.id === 'deck' || p.id === 'shortcuts' ||
      (p.title || '').toLowerCase() === 'shortcuts';
    var hasOnlyDefaultGrid = p.widgets.length === 1 && p.widgets[0].type === 'shortcuts';

    // Always render 12 Stream Deck (4x3, 3x2 each) slots on deck/shortcuts pages
    if (isDeckPage) {
      for (var r = 0; r < 3; r++) {
        for (var c = 0; c < 4; c++) {
          (function (sx, sy) {
            var occupied = !hasOnlyDefaultGrid && p.widgets.some(function (o) {
              return !(sx + 3 <= o.x || o.x + o.w <= sx || sy + 2 <= o.y || o.y + o.h <= sy);
            });
            if (occupied) return;
            var slot = document.createElement('div');
            slot.className = 'stage-slot-empty';
            slot.style.gridArea = (sy + 1) + ' / ' + (sx + 1) + ' / span 2 / span 3';
            slot.textContent = '+';
            slot.title = t('pages.streamDeckSlot');
            slot.addEventListener('dragover', function (e) {
              if (e.dataTransfer && e.dataTransfer.types.indexOf('application/x-ipb-shortcut') >= 0) {
                e.preventDefault();
                e.stopPropagation();
                slot.classList.add('drop-target');
              }
            });
            slot.addEventListener('dragleave', function () { slot.classList.remove('drop-target'); });
            slot.addEventListener('drop', function (e) {
              var sid = e.dataTransfer ? e.dataTransfer.getData('application/x-ipb-shortcut') : '';
              if (!sid) return;
              e.preventDefault();
              e.stopPropagation();
              slot.classList.remove('drop-target');
              if (p.widgets.length === 1 && p.widgets[0].type === 'shortcuts') {
                p.widgets = [];
              }
              p.widgets.push({
                id: 'button-' + Date.now().toString(36),
                type: 'button',
                x: sx, y: sy, w: 3, h: 2,
                options: { id: sid, cover: true, showLabel: true }
              });
              selWidget = p.widgets.length - 1;
              renderAll();
            });
            grid.appendChild(slot);
          })(c * 3, r * 2);
        }
      }
    }

    p.widgets.forEach(function (w, idx) {
      if (isDeckPage && hasOnlyDefaultGrid && w.type === 'shortcuts') return;
      var meta = widgetByType[w.type] || {};
      var tile = document.createElement('div');
      tile.className = 'stage-tile' + (idx === selWidget ? ' selected' : '');
      tile.style.gridArea = (w.y + 1) + ' / ' + (w.x + 1) + ' / span ' + w.h + ' / span ' + w.w;

      var info = document.createElement('div');
      info.className = 'stage-tile-meta';
      info.textContent = w.w + '×' + w.h;

      var resize = document.createElement('div');
      resize.className = 'stage-resize';

      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'stage-tile-remove';
      removeBtn.title = t('pages.deleteWidget');
      removeBtn.setAttribute('aria-label', t('pages.deleteWidget'));
      removeBtn.textContent = '×';
      removeBtn.addEventListener('pointerdown', function (e) {
        e.stopPropagation();
      });
      removeBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        p.widgets.splice(idx, 1);
        if (selWidget === idx) selWidget = -1;
        else if (selWidget > idx) selWidget -= 1;
        renderAll();
      });

      if (w.type === 'button' && w.options && w.options.id) {
        var scMatch = (cfg.shortcuts || []).find(function (s) { return s.id === w.options.id; });
        tile.classList.add('stage-deck-btn');
        if (scMatch && scMatch.color) {
          tile.style.borderColor = scMatch.color;
          tile.style.background = 'linear-gradient(180deg, ' + scMatch.color + '55 0%, rgba(16, 18, 24, 0.94) 100%)';
          if (idx === selWidget) tile.style.boxShadow = '0 5px 0 #090a0d, 0 0 0 2px #f5d076';
        }
        var bIcon = document.createElement('div');
        bIcon.className = 'stage-deck-icon';
        bIcon.textContent = (scMatch && scMatch.icon) || '🔘';
        if (scMatch && scMatch.id) {
          var appImg = new Image();
          appImg.onload = function () { bIcon.innerHTML = ''; bIcon.appendChild(appImg); };
          appImg.src = '/agent/api/shortcuts/icon?id=' + encodeURIComponent(scMatch.id);
        }
        var bLbl = document.createElement('div');
        bLbl.className = 'stage-deck-label';
        bLbl.textContent = (scMatch && scMatch.label) || w.options.id;
        tile.appendChild(bIcon);
        tile.appendChild(bLbl);
        info.style.position = 'absolute';
        info.style.left = '7px';
        info.style.bottom = '5px';
      } else {
        var title = document.createElement('div');
        title.className = 'stage-tile-title';
        title.textContent = (meta.icon ? meta.icon + ' ' : '') + ((w.options && w.options.title) || meta.name || w.type);
        tile.appendChild(title);
      }
      tile.appendChild(info);
      tile.appendChild(removeBtn);
      tile.appendChild(resize);

      attachDrag(tile, w, idx);
      attachResize(resize, w, idx);
      grid.appendChild(tile);
    });
  }

  function renderOptions() {
    var box = $('widgetOptionsBox');
    box.innerHTML = '';
    var p = currentPage();
    if (!p || selWidget < 0 || selWidget >= p.widgets.length) {
      var hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = t('pages.noWidgetSelected');
      box.appendChild(hint);
      return;
    }

    var w = p.widgets[selWidget];
    var meta = widgetByType[w.type] || {};
    w.options = w.options || {};

    var head = document.createElement('div');
    head.className = 'editor-toolbar';
    var h3 = document.createElement('h3');
    h3.style.margin = '0';
    h3.textContent = (meta.icon ? meta.icon + ' ' : '') + (meta.name || w.type) + ' — ' + t('pages.widgetOptions');
    var delBtn = document.createElement('button');
    delBtn.className = 'btn danger';
    delBtn.type = 'button';
    delBtn.textContent = t('pages.deleteWidget');
    delBtn.addEventListener('click', function () {
      p.widgets.splice(selWidget, 1);
      selWidget = -1;
      renderAll();
    });
    head.appendChild(h3);
    head.appendChild(delBtn);
    box.appendChild(head);

    var opts = Array.isArray(meta.options) ? meta.options : [];
    if (opts.length === 0) {
      var noOpt = document.createElement('p');
      noOpt.className = 'hint';
      noOpt.textContent = t('pages.noOptions');
      box.appendChild(noOpt);
      return;
    }

    var grid = document.createElement('div');
    grid.className = 'opts-grid';

    opts.forEach(function (opt) {
      var fallback = (w.type === 'button' && opt.key === 'cover') ? true : opt.default;
      var val = w.options[opt.key] !== undefined ? w.options[opt.key] : fallback;
      var field = document.createElement('div');
      field.className = opt.type === 'bool' ? 'opt-field opt-check' : 'opt-field';

      var lbl = document.createElement('label');
      lbl.textContent = opt.label || opt.key;

      if (w.type === 'note' && opt.key === 'text') {
        var richWrap = document.createElement('div');
        richWrap.className = 'note-rich-wrap';

        var bar = document.createElement('div');
        bar.className = 'note-rich-bar';

        var ed = document.createElement('div');
        ed.className = 'note-rich-ed';
        ed.contentEditable = 'true';
        if (w.options.richHtml && String(w.options.richHtml).trim()) {
          ed.innerHTML = w.options.richHtml;
        } else {
          ed.textContent = String(val || '');
        }

        var savedRange = null;
        function saveSel() {
          var sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            var r = sel.getRangeAt(0);
            if (ed.contains(r.commonAncestorContainer)) savedRange = r.cloneRange();
          }
        }
        function restoreSel() {
          ed.focus();
          if (savedRange) {
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(savedRange);
          }
        }
        function syncNote() {
          w.options.richHtml = ed.innerHTML;
          w.options.text = ed.innerText;
          sendPreview();
        }
        function wrapSelectionStyle(prop, value) {
          restoreSel();
          var sel = window.getSelection();
          if (!sel || sel.rangeCount === 0) return;
          var range = sel.getRangeAt(0);
          if (range.collapsed) return;
          var span = document.createElement('span');
          span.style[prop] = value;
          try {
            span.appendChild(range.extractContents());
            range.insertNode(span);
            sel.removeAllRanges();
            var nr = document.createRange();
            nr.selectNodeContents(span);
            sel.addRange(nr);
            savedRange = nr.cloneRange();
          } catch (e) {}
          syncNote();
        }

        ed.addEventListener('keyup', saveSel);
        ed.addEventListener('mouseup', saveSel);
        ed.addEventListener('blur', saveSel);
        ed.addEventListener('input', syncNote);

        var palette = ['#f8fafc', '#fbbf24', '#f87171', '#4ade80', '#2dd4bf', '#60a5fa', '#c084fc'];
        palette.forEach(function (hex) {
          var sw = document.createElement('button');
          sw.type = 'button';
          sw.className = 'note-sw';
          sw.style.background = hex;
          sw.title = hex;
          sw.addEventListener('mousedown', function (e) { e.preventDefault(); saveSel(); });
          sw.addEventListener('click', function () { wrapSelectionStyle('color', hex); });
          bar.appendChild(sw);
        });

        var pick = document.createElement('input');
        pick.type = 'color';
        pick.className = 'note-pick';
        pick.value = '#fbbf24';
        pick.title = 'Custom text color';
        pick.addEventListener('mousedown', saveSel);
        pick.addEventListener('input', function () { wrapSelectionStyle('color', pick.value); });
        bar.appendChild(pick);

        var szSel = document.createElement('select');
        szSel.className = 'input note-sz-sel';
        szSel.title = 'Selection font size';
        var szPh = document.createElement('option');
        szPh.value = '';
        szPh.textContent = 'Size';
        szSel.appendChild(szPh);
        [12, 14, 16, 20, 24, 30, 36, 48, 60].forEach(function (px) {
          var o = document.createElement('option');
          o.value = px + 'px';
          o.textContent = px + 'px';
          szSel.appendChild(o);
        });
        szSel.addEventListener('mousedown', saveSel);
        szSel.addEventListener('change', function () {
          if (szSel.value) wrapSelectionStyle('fontSize', szSel.value);
          szSel.value = '';
        });
        bar.appendChild(szSel);

        [['B', 'bold', 'Bold'], ['I', 'italic', 'Italic'], ['U', 'underline', 'Underline'], ['Tx', 'removeFormat', 'Clear formatting']].forEach(function (btnDef) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'note-fmt-btn';
          b.textContent = btnDef[0];
          b.title = btnDef[2];
          b.addEventListener('mousedown', function (e) { e.preventDefault(); saveSel(); });
          b.addEventListener('click', function () {
            restoreSel();
            document.execCommand(btnDef[1], false, null);
            syncNote();
          });
          bar.appendChild(b);
        });

        richWrap.appendChild(bar);
        richWrap.appendChild(ed);
        field.appendChild(lbl);
        field.appendChild(richWrap);
        grid.appendChild(field);
        return;
      }

      if (w.type === 'note' && opt.key === 'fontSize') {
        var curFs = Number(val) || 0;
        var fsRow = document.createElement('div');
        fsRow.className = 'note-fs-row';
        var rng = document.createElement('input');
        rng.type = 'range';
        rng.min = '0';
        rng.max = '72';
        rng.step = '1';
        rng.value = String(curFs);
        var fsVal = document.createElement('span');
        fsVal.className = 'note-fs-val';
        fsVal.textContent = curFs > 0 ? curFs + ' px' : 'Auto';
        rng.addEventListener('input', function () {
          var n = Number(rng.value) || 0;
          w.options.fontSize = n;
          fsVal.textContent = n > 0 ? n + ' px' : 'Auto';
          sendPreview();
        });
        fsRow.appendChild(rng);
        fsRow.appendChild(fsVal);
        field.appendChild(lbl);
        field.appendChild(fsRow);
        grid.appendChild(field);
        return;
      }

      if (opt.type === 'bool') {
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!val;
        cb.addEventListener('change', function () {
          w.options[opt.key] = cb.checked;
          sendPreview();
        });
        field.appendChild(cb);
        field.appendChild(lbl);
      } else if (opt.type === 'select') {
        var sel = document.createElement('select');
        sel.className = 'input';
        (opt.choices || []).forEach(function (ch) {
          var o = document.createElement('option');
          o.value = ch[0];
          o.textContent = ch[1];
          sel.appendChild(o);
        });
        sel.value = String(val != null ? val : '');
        sel.addEventListener('change', function () {
          w.options[opt.key] = sel.value;
          sendPreview();
        });
        field.appendChild(lbl);
        field.appendChild(sel);
      } else if (opt.type === 'number') {
        var num = document.createElement('input');
        num.className = 'input';
        num.type = 'number';
        if (opt.min != null) num.min = opt.min;
        if (opt.max != null) num.max = opt.max;
        if (opt.step != null) num.step = opt.step;
        num.value = val != null ? val : '';
        num.addEventListener('input', function () {
          w.options[opt.key] = Number(num.value);
          sendPreview();
        });
        field.appendChild(lbl);
        field.appendChild(num);
      } else if (w.type === 'worldclock' && opt.key === 'zones') {
        var zones = Array.isArray(val) ? val.slice() : [];
        w.options[opt.key] = zones;

        var searchRow = document.createElement('div');
        searchRow.className = 'btn-row';
        searchRow.style.flexWrap = 'nowrap';

        var searchIn = document.createElement('input');
        searchIn.className = 'input';
        searchIn.type = 'text';
        searchIn.style.flex = '1';
        searchIn.style.minWidth = '0';
        searchIn.placeholder = t('pages.wcSearchPlaceholder');

        var searchBtn = document.createElement('button');
        searchBtn.type = 'button';
        searchBtn.className = 'btn';
        searchBtn.textContent = t('pages.wcSearchBtn');

        searchRow.appendChild(searchIn);
        searchRow.appendChild(searchBtn);

        var resultsBox = document.createElement('div');
        resultsBox.className = 'city-results';

        var listBox = document.createElement('div');
        listBox.className = 'wc-list';

        function renderZonesList() {
          listBox.innerHTML = '';
          if (!zones.length) {
            var emptyEl = document.createElement('div');
            emptyEl.className = 'hint';
            emptyEl.textContent = t('pages.wcEmpty');
            listBox.appendChild(emptyEl);
            return;
          }
          zones.forEach(function (entry, zi) {
            var eq = entry.indexOf('=');
            var cityLabel = eq >= 0 ? entry.slice(0, eq) : entry;
            var tzLabel = eq >= 0 ? entry.slice(eq + 1) : entry;
            var item = document.createElement('div');
            item.className = 'wc-item';
            var info = document.createElement('div');
            info.className = 'wc-item-info';
            var b = document.createElement('b');
            b.textContent = cityLabel;
            var sm = document.createElement('small');
            sm.textContent = tzLabel;
            info.appendChild(b);
            info.appendChild(sm);

            var rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'wc-rm-btn';
            rm.textContent = '×';
            rm.addEventListener('click', function () {
              zones.splice(zi, 1);
              w.options[opt.key] = zones.slice();
              renderZonesList();
              sendPreview();
            });
            item.appendChild(info);
            item.appendChild(rm);
            listBox.appendChild(item);
          });
        }

        function runCitySearch() {
          var q = searchIn.value.trim();
          if (q.length < 2) { resultsBox.innerHTML = ''; return; }
          resultsBox.innerHTML = '<div class="hint">' + t('pages.wcSearching') + '</div>';
          fetch('/api/weather-search?q=' + encodeURIComponent(q), { cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (d) {
              resultsBox.innerHTML = '';
              var list = (d.results || []).filter(function (c) { return !!c.timezone; });
              if (!list.length) {
                var noRes = document.createElement('div');
                noRes.className = 'hint';
                noRes.textContent = t('pages.wcNoResults');
                resultsBox.appendChild(noRes);
                return;
              }
              list.forEach(function (c) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'city-item';
                var left = document.createElement('b');
                left.textContent = [c.name, c.admin1, c.country].filter(Boolean).join(', ');
                var right = document.createElement('small');
                right.textContent = c.timezone;
                btn.appendChild(left);
                btn.appendChild(right);
                btn.addEventListener('click', function () {
                  var entry = c.name + '=' + c.timezone;
                  if (zones.indexOf(entry) < 0) {
                    zones.push(entry);
                    w.options[opt.key] = zones.slice();
                    renderZonesList();
                    sendPreview();
                  }
                  resultsBox.innerHTML = '';
                  searchIn.value = '';
                });
                resultsBox.appendChild(btn);
              });
            })
            .catch(function () {
              resultsBox.innerHTML = '';
            });
        }

        searchBtn.addEventListener('click', runCitySearch);
        searchIn.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { e.preventDefault(); runCitySearch(); }
        });

        renderZonesList();
        var analogRow = document.createElement('label');
        analogRow.className = 'opt-field opt-check';
        analogRow.style.marginTop = '8px';
        var analogCb = document.createElement('input');
        analogCb.type = 'checkbox';
        analogCb.checked = !!w.options.analog;
        analogCb.addEventListener('change', function () {
          w.options.analog = analogCb.checked;
          sendPreview();
        });
        var analogLbl = document.createElement('span');
        analogLbl.textContent = t('pages.wcAnalog');
        analogRow.appendChild(analogCb);
        analogRow.appendChild(analogLbl);

        field.appendChild(lbl);
        field.appendChild(searchRow);
        field.appendChild(resultsBox);
        field.appendChild(listBox);
        field.appendChild(analogRow);
      } else if (opt.type === 'textarea' || opt.type === 'lines') {
        var ta = document.createElement('textarea');
        ta.className = 'input';
        ta.rows = 3;
        ta.value = opt.type === 'lines' && Array.isArray(val) ? val.join('\n') : String(val || '');
        ta.addEventListener('input', function () {
          w.options[opt.key] = opt.type === 'lines'
            ? ta.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean)
            : ta.value;
          sendPreview();
        });
        field.appendChild(lbl);
        field.appendChild(ta);
      } else if (opt.type === 'color') {
        var col = document.createElement('input');
        col.type = 'color';
        col.value = String(val || '#c59b43');
        col.addEventListener('input', function () {
          w.options[opt.key] = col.value;
          sendPreview();
        });
        field.appendChild(lbl);
        field.appendChild(col);
      } else if (opt.type === 'shortcut') {
        var scSel = document.createElement('select');
        scSel.className = 'input';
        var emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = '—';
        scSel.appendChild(emptyOpt);
        (cfg.shortcuts || []).forEach(function (s) {
          var o = document.createElement('option');
          o.value = s.id;
          o.textContent = (s.icon ? s.icon + ' ' : '') + (s.label || s.id);
          scSel.appendChild(o);
        });
        scSel.value = String(val || '');
        scSel.addEventListener('change', function () {
          w.options[opt.key] = scSel.value;
          sendPreview();
        });
        field.appendChild(lbl);
        field.appendChild(scSel);
      } else if (opt.type === 'shortcuts') {
        var curIds = Array.isArray(val) ? val : [];
        field.style.gridColumn = 'span 2';
        field.appendChild(lbl);
        var scWrap = document.createElement('div');
        scWrap.className = 'opts-grid';
        (cfg.shortcuts || []).forEach(function (s) {
          var row = document.createElement('label');
          row.className = 'opt-check';
          var cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = curIds.indexOf(s.id) >= 0;
          cb.addEventListener('change', function () {
            var next = Array.isArray(w.options[opt.key]) ? w.options[opt.key].slice() : [];
            if (cb.checked && next.indexOf(s.id) === -1) next.push(s.id);
            else if (!cb.checked) next = next.filter(function (x) { return x !== s.id; });
            w.options[opt.key] = next;
            renderStage();
            sendPreview();
          });
          var sp = document.createElement('span');
          sp.textContent = (s.icon ? s.icon + ' ' : '') + (s.label || s.id);
          row.appendChild(cb);
          row.appendChild(sp);
          scWrap.appendChild(row);
        });
        field.appendChild(scWrap);
      } else {
        var txt = document.createElement('input');
        txt.className = 'input';
        txt.type = 'text';
        txt.value = Array.isArray(val) ? val.join(', ') : String(val != null ? val : '');
        txt.addEventListener('input', function () {
          w.options[opt.key] = Array.isArray(opt.default)
            ? txt.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
            : txt.value;
          sendPreview();
        });
        field.appendChild(lbl);
        field.appendChild(txt);
      }

      grid.appendChild(field);
    });

    box.appendChild(grid);
  }

  function detectShortcutKind(sc) {
    if (!sc || !sc.cmd) return 'app';
    if (sc.cmd === 'builtin:keys') return 'keys';
    if (sc.cmd === 'builtin:text') return 'text';
    if (sc.cmd === 'builtin:mute') return 'mute';
    if (sc.cmd === 'builtin:lock') return 'lock';
    if (sc.cmd === 'builtin:monitor-off') return 'monitor-off';
    if (sc.cmd === 'builtin:macro') return 'macro';
    return 'app';
  }

  function makeOptField(labelKey, controlEl) {
    var wrap = document.createElement('div');
    wrap.className = 'opt-field';
    var lbl = document.createElement('label');
    lbl.textContent = t(labelKey);
    wrap.appendChild(lbl);
    wrap.appendChild(controlEl);
    return wrap;
  }

  function saveSettings(statusEl, onSuccess) {
    if (!cfg) return;
    statusEl.textContent = t('pages.saving');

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
        if (!r.ok) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            throw new Error(j.error || ('HTTP ' + r.status));
          });
        }
        statusEl.textContent = t('pages.saved');
        setTimeout(function () { if (statusEl.textContent === t('pages.saved')) statusEl.textContent = ''; }, 2000);
        if (onSuccess) onSuccess();
      });
    }

    sendPut(true).catch(function (err) {
      statusEl.textContent = (err && err.message && err.message.indexOf('HTTP ') !== 0)
        ? err.message
        : t('pages.saveErr');
    });
  }

  function openShortcutEditModal(sc, isNew) {
    if (!sc || !window.PocketDeckModal) return;
    var draft = JSON.parse(JSON.stringify(sc));

    var wrap = document.createElement('div');
    wrap.className = 'sc-edit-modal';

    var row1 = document.createElement('div');
    row1.className = 'opts-grid';
    var inLabel = document.createElement('input');
    inLabel.className = 'input';
    inLabel.type = 'text';
    inLabel.value = draft.label || '';

    var inIcon = document.createElement('input');
    inIcon.className = 'input';
    inIcon.type = 'text';
    inIcon.value = draft.icon || '';

    var inColor = document.createElement('input');
    inColor.className = 'input';
    inColor.type = 'color';
    inColor.style.height = '38px';
    inColor.style.padding = '3px';
    inColor.value = draft.color || '#b8892d';

    row1.appendChild(makeOptField('sc.label', inLabel));
    row1.appendChild(makeOptField('sc.icon', inIcon));
    row1.appendChild(makeOptField('sc.color', inColor));
    wrap.appendChild(row1);

    var selKind = document.createElement('select');
    selKind.className = 'input';
    [
      ['app', 'sc.kindApp'],
      ['keys', 'sc.kindKeys'],
      ['text', 'sc.kindText'],
      ['mute', 'sc.kindMute'],
      ['lock', 'sc.kindLock'],
      ['monitor-off', 'sc.kindMonitorOff'],
      ['macro', 'sc.kindMacro']
    ].forEach(function (item) {
      var o = document.createElement('option');
      o.value = item[0];
      o.textContent = t(item[1]);
      selKind.appendChild(o);
    });
    selKind.value = detectShortcutKind(draft);
    wrap.appendChild(makeOptField('sc.kind', selKind));

    var rowApp = document.createElement('div');
    rowApp.className = 'opts-grid';
    var inCmd = document.createElement('input');
    inCmd.className = 'input';
    inCmd.type = 'text';
    inCmd.placeholder = t('sc.cmdPlaceholder');
    inCmd.value = (draft.cmd && draft.cmd.indexOf('builtin:') !== 0) ? draft.cmd : '';

    var cmdWrap = document.createElement('div');
    cmdWrap.className = 'sc-cmd-row';
    cmdWrap.appendChild(inCmd);
    var scanBtn = document.createElement('button');
    scanBtn.type = 'button';
    scanBtn.className = 'btn';
    scanBtn.textContent = t('sc.scanApps');
    cmdWrap.appendChild(scanBtn);

    var inArgs = document.createElement('input');
    inArgs.className = 'input';
    inArgs.type = 'text';
    inArgs.value = draft.args || '';
    rowApp.appendChild(makeOptField('sc.cmd', cmdWrap));
    rowApp.appendChild(makeOptField('sc.args', inArgs));

    var appScanBox = document.createElement('div');
    appScanBox.className = 'app-scan-box';
    appScanBox.hidden = true;
    var appScanFilter = document.createElement('input');
    appScanFilter.className = 'input';
    appScanFilter.type = 'search';
    appScanFilter.placeholder = t('sc.scanAppsSearch');
    var appScanList = document.createElement('div');
    appScanList.className = 'app-scan-list';
    appScanBox.appendChild(appScanFilter);
    appScanBox.appendChild(appScanList);
    rowApp.appendChild(appScanBox);

    function renderScannedApps() {
      var q = appScanFilter.value.trim().toLowerCase();
      var list = (scannedAppsCache || []).filter(function (a) {
        return !q || (a.name || '').toLowerCase().indexOf(q) !== -1 || (a.cmd || '').toLowerCase().indexOf(q) !== -1;
      });
      appScanList.innerHTML = '';
      if (!list.length) {
        var emptyEl = document.createElement('div');
        emptyEl.className = 'hint';
        emptyEl.style.padding = '8px';
        emptyEl.textContent = t('sc.scanAppsEmpty');
        appScanList.appendChild(emptyEl);
        return;
      }
      list.forEach(function (app) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'app-scan-item';
        var b = document.createElement('b');
        b.textContent = app.name || app.cmd;
        var sm = document.createElement('small');
        sm.textContent = app.source === 'store' ? 'Windows App' : app.cmd;
        item.appendChild(b);
        item.appendChild(sm);
        item.addEventListener('click', function () {
          inCmd.value = app.cmd || '';
          inArgs.value = app.args || '';
          if (!inLabel.value.trim() || inLabel.value.trim() === t('sc.newDefault') || inLabel.value.trim() === 'New Key') {
            inLabel.value = app.name || inLabel.value;
          }
          appScanBox.hidden = true;
        });
        appScanList.appendChild(item);
      });
    }

    appScanFilter.addEventListener('input', renderScannedApps);
    scanBtn.addEventListener('click', function () {
      appScanBox.hidden = !appScanBox.hidden;
      if (appScanBox.hidden) return;
      if (scannedAppsCache) {
        renderScannedApps();
        appScanFilter.focus();
        return;
      }
      appScanList.innerHTML = '<div class="hint" style="padding:8px">' + t('sc.scanningApps') + '</div>';
      fetch('/api/scan-apps', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          scannedAppsCache = Array.isArray(d && d.apps) ? d.apps : [];
          renderScannedApps();
          appScanFilter.focus();
        })
        .catch(function () {
          scannedAppsCache = [];
          renderScannedApps();
        });
    });

    wrap.appendChild(rowApp);

    var inKeys = document.createElement('input');
    inKeys.className = 'input';
    inKeys.type = 'text';
    inKeys.placeholder = t('sc.keysPlaceholder');
    inKeys.value = draft.args || '';
    var rowKeys = makeOptField('sc.keys', inKeys);
    wrap.appendChild(rowKeys);

    var inText = document.createElement('textarea');
    inText.className = 'input';
    inText.rows = 3;
    inText.value = draft.args || '';
    var rowText = makeOptField('sc.text', inText);
    wrap.appendChild(rowText);

    var inSteps = document.createElement('textarea');
    inSteps.className = 'input';
    inSteps.rows = 4;
    inSteps.value = Array.isArray(draft.steps) ? draft.steps.join('\n') : '';
    var rowMacro = makeOptField('sc.steps', inSteps);
    wrap.appendChild(rowMacro);

    function syncKindRows() {
      var k = selKind.value;
      rowApp.hidden = k !== 'app';
      rowKeys.hidden = k !== 'keys';
      rowText.hidden = k !== 'text';
      rowMacro.hidden = k !== 'macro';
    }
    selKind.addEventListener('change', syncKindRows);
    syncKindRows();

    var rowExtra = document.createElement('div');
    rowExtra.className = 'opts-grid';
    var toggleLbl = document.createElement('label');
    toggleLbl.className = 'opt-field opt-check';
    var inToggle = document.createElement('input');
    inToggle.type = 'checkbox';
    inToggle.checked = !!draft.toggle;
    var toggleSpan = document.createElement('span');
    toggleSpan.textContent = t('sc.toggle');
    toggleLbl.appendChild(inToggle);
    toggleLbl.appendChild(toggleSpan);

    var selLong = document.createElement('select');
    selLong.className = 'input';
    var noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = t('sc.longPressNone');
    selLong.appendChild(noneOpt);
    (cfg.shortcuts || []).forEach(function (other) {
      if (other.id === sc.id) return;
      var o = document.createElement('option');
      o.value = other.id;
      o.textContent = (other.icon ? other.icon + ' ' : '') + (other.label || other.id);
      selLong.appendChild(o);
    });
    selLong.value = draft.longPress || '';

    rowExtra.appendChild(toggleLbl);
    rowExtra.appendChild(makeOptField('sc.longPress', selLong));
    wrap.appendChild(rowExtra);

    function collectPayload() {
      var k = selKind.value;
      draft.label = inLabel.value;
      draft.icon = inIcon.value;
      draft.color = inColor.value;
      draft.toggle = inToggle.checked;
      draft.longPress = selLong.value || null;
      if (k === 'app') {
        draft.cmd = inCmd.value.trim();
        draft.args = inArgs.value || null;
      } else if (k === 'keys') {
        draft.cmd = 'builtin:keys';
        draft.args = inKeys.value;
      } else if (k === 'text') {
        draft.cmd = 'builtin:text';
        draft.args = inText.value;
      } else if (k === 'mute') {
        draft.cmd = 'builtin:mute';
        draft.args = '';
      } else if (k === 'lock') {
        draft.cmd = 'builtin:lock';
        draft.args = '';
      } else if (k === 'monitor-off') {
        draft.cmd = 'builtin:monitor-off';
        draft.args = '';
      } else if (k === 'macro') {
        draft.cmd = 'builtin:macro';
        draft.steps = inSteps.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      }
      return draft;
    }

    function persistCfg(statusEl, onSuccess) {
      saveSettings(statusEl, function () {
        var pgSt = $('pgSaveStatus');
        if (pgSt && pgSt !== statusEl) {
          pgSt.textContent = t('pages.saved');
          setTimeout(function () { if (pgSt.textContent === t('pages.saved')) pgSt.textContent = ''; }, 2000);
        }
        if (onSuccess) onSuccess();
      });
    }

    var footer = document.createElement('div');
    footer.className = 'editor-toolbar';

    var leftBtns = document.createElement('div');
    leftBtns.className = 'btn-row';
    var testBtn = document.createElement('button');
    testBtn.type = 'button';
    testBtn.className = 'btn';
    testBtn.textContent = t('sc.test');
    var statusSpan = document.createElement('span');
    statusSpan.className = 'hint';
    testBtn.addEventListener('click', function () {
      var payload = collectPayload();
      if (!payload.cmd) return;
      statusSpan.textContent = t('sc.testing');
      fetch('/api/shortcuts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        statusSpan.textContent = t('sc.testOk');
        setTimeout(function () { if (statusSpan.textContent === t('sc.testOk')) statusSpan.textContent = ''; }, 2000);
      }).catch(function () {
        statusSpan.textContent = t('sc.testErr');
      });
    });
    leftBtns.appendChild(testBtn);

    var confirmBar = document.createElement('div');
    confirmBar.className = 'editor-toolbar';
    confirmBar.hidden = true;
    confirmBar.style.padding = '10px 12px';
    confirmBar.style.borderRadius = '10px';
    confirmBar.style.background = 'var(--err-bg)';
    confirmBar.style.border = '1px solid #ecc5c2';

    if (!isNew) {
      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn danger';
      delBtn.textContent = t('sc.delete');
      delBtn.addEventListener('click', function () {
        confirmBar.hidden = false;
      });
      leftBtns.appendChild(delBtn);

      var confirmMsg = document.createElement('span');
      confirmMsg.style.color = 'var(--err-text)';
      confirmMsg.style.fontWeight = '600';
      confirmMsg.textContent = t('pages.deleteShortcutConfirm');

      var confirmBtns = document.createElement('div');
      confirmBtns.className = 'btn-row';
      var cancelDelBtn = document.createElement('button');
      cancelDelBtn.type = 'button';
      cancelDelBtn.className = 'btn';
      cancelDelBtn.textContent = t('modal.close');
      cancelDelBtn.addEventListener('click', function () {
        confirmBar.hidden = true;
      });

      var confirmDelBtn = document.createElement('button');
      confirmDelBtn.type = 'button';
      confirmDelBtn.className = 'btn danger';
      confirmDelBtn.textContent = t('pages.confirmDelete');
      confirmDelBtn.addEventListener('click', function () {
        cfg.shortcuts = (cfg.shortcuts || []).filter(function (item) { return item !== sc; });
        renderAll();
        persistCfg(statusSpan, function () {
          window.PocketDeckModal.close();
        });
      });

      confirmBtns.appendChild(cancelDelBtn);
      confirmBtns.appendChild(confirmDelBtn);
      confirmBar.appendChild(confirmMsg);
      confirmBar.appendChild(confirmBtns);
    }

    leftBtns.appendChild(statusSpan);

    var rightBtns = document.createElement('div');
    rightBtns.className = 'btn-row';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn';
    cancelBtn.textContent = t('modal.close');
    cancelBtn.addEventListener('click', function () {
      window.PocketDeckModal.close();
    });

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn primary';
    saveBtn.textContent = t('pages.save');
    saveBtn.addEventListener('click', function () {
      var updated = collectPayload();
      Object.keys(updated).forEach(function (key) { sc[key] = updated[key]; });
      if (isNew) {
        cfg.shortcuts = cfg.shortcuts || [];
        cfg.shortcuts.push(sc);
      }
      renderAll();
      persistCfg(statusSpan, function () {
        window.PocketDeckModal.close();
      });
    });

    rightBtns.appendChild(cancelBtn);
    rightBtns.appendChild(saveBtn);
    footer.appendChild(leftBtns);
    footer.appendChild(rightBtns);
    wrap.appendChild(confirmBar);
    wrap.appendChild(footer);

    window.PocketDeckModal.open(t(isNew ? 'pages.addShortcut' : 'pages.editShortcut') + (!isNew && sc.label ? ': ' + sc.label : ''), wrap);
  }

  function renderShortcutsPalette() {
    var card = $('pagesShortcutsCard');
    var shell = $('pagesShell');
    var listEl = $('pagesShortcutsList');
    var p = currentPage();
    var isDeckPage = !!(p && (p.id === 'deck' || p.id === 'shortcuts' ||
      (p.title || '').toLowerCase() === 'shortcuts'));
    var w = (p && Array.isArray(p.widgets) && selWidget >= 0 && selWidget < p.widgets.length)
      ? p.widgets[selWidget]
      : null;
    var isShortcutWidget = !!(w && (w.type === 'button' || w.type === 'shortcuts'));
    var showShortcuts = isDeckPage || isShortcutWidget;

    card.hidden = !showShortcuts;
    shell.classList.toggle('with-shortcuts', showShortcuts);
    if (!showShortcuts) {
      listEl.innerHTML = '';
      return;
    }

    listEl.innerHTML = '';
    var searchEl = $('pgShortcutsSearch');
    var q = searchEl ? searchEl.value.trim().toLowerCase() : '';
    (cfg.shortcuts || []).filter(function (sc) {
      if (!q) return true;
      return ((sc.label || '') + ' ' + (sc.id || '') + ' ' + (sc.cmd || '')).toLowerCase().indexOf(q) !== -1;
    }).forEach(function (sc) {
      var el = document.createElement('div');
      el.className = 'sc-palette-item';
      el.draggable = true;
      var left = document.createElement('span');
      left.textContent = (sc.icon ? sc.icon + ' ' : '') + (sc.label || sc.id);
      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'sc-edit-btn';
      editBtn.title = t('pages.editShortcut');
      editBtn.setAttribute('aria-label', t('pages.editShortcut'));
      editBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
      editBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openShortcutEditModal(sc);
      });
      el.appendChild(left);
      el.appendChild(editBtn);
      el.addEventListener('dragstart', function (e) {
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('application/x-ipb-shortcut', sc.id);
      });
      listEl.appendChild(el);
    });
  }

  function renderAll() {
    renderPageList();
    renderToolbar();
    renderStage();
    renderOptions();
    renderShortcutsPalette();
    sendPreview();
    syncPageHash();
  }

  function findFreeSlot(widgets, w, h) {
    for (var yy = 0; yy <= 6 - h; yy++) {
      for (var xx = 0; xx <= 12 - w; xx++) {
        var overlap = widgets.some(function (o) {
          return !(xx + w <= o.x || o.x + o.w <= xx || yy + h <= o.y || o.y + o.h <= yy);
        });
        if (!overlap) return { x: xx, y: yy, w: w, h: h };
      }
    }
    return null;
  }

  function placeWidget(meta) {
    var p = currentPage();
    if (!p) return;
    p.widgets = p.widgets || [];
    var defW = meta.w || 4, defH = meta.h || 2;
    var minW = Math.min(defW, meta.minW || 1), minH = Math.min(defH, meta.minH || 1);
    var slot = null;
    for (var tw = defW; tw >= minW && !slot; tw--) {
      for (var th = defH; th >= minH && !slot; th--) {
        slot = findFreeSlot(p.widgets, tw, th);
      }
    }
    if (!slot) slot = { x: 0, y: 0, w: defW, h: defH };
    var x = slot.x, y = slot.y, w = slot.w, h = slot.h;
    var opts = {};
    (meta.options || []).forEach(function (o) {
      if (o.default !== undefined) opts[o.key] = deepClone(o.default);
    });
    if (meta.type === 'button') opts.cover = true;
    p.widgets.push({
      id: meta.type + '-' + Date.now().toString(36),
      type: meta.type,
      x: x, y: y, w: w, h: h,
      options: opts
    });
    selWidget = p.widgets.length - 1;
    renderAll();
  }

  function openWidgetPicker() {
    var wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.flexDirection = 'column';
    wrap.style.gap = '12px';
    wrap.style.width = 'min(780px, 84vw)';

    var bar = document.createElement('div');
    bar.className = 'editor-fields';

    var search = document.createElement('input');
    search.className = 'input';
    search.style.flex = '1';
    search.placeholder = t('pages.searchPlaceholder');

    var cats = [t('pages.allCategories')];
    widgetsMeta.forEach(function (w) {
      if (w.category && cats.indexOf(w.category) === -1) cats.push(w.category);
    });
    var catSel = document.createElement('select');
    catSel.className = 'input';
    cats.forEach(function (c, i) {
      var o = document.createElement('option');
      o.value = i === 0 ? '' : c;
      o.textContent = c;
      catSel.appendChild(o);
    });

    bar.appendChild(search);
    bar.appendChild(catSel);

    var grid = document.createElement('div');
    grid.className = 'picker-grid';

    function draw() {
      grid.innerHTML = '';
      var q = search.value.trim().toLowerCase();
      var cat = catSel.value;
      widgetsMeta.filter(function (w) {
        if (cat && w.category !== cat) return false;
        if (!q) return true;
        return (w.name || '').toLowerCase().indexOf(q) >= 0 ||
               (w.desc || '').toLowerCase().indexOf(q) >= 0 ||
               (w.type || '').toLowerCase().indexOf(q) >= 0;
      }).forEach(function (w) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'picker-item';
        var b = document.createElement('b');
        b.textContent = (w.icon ? w.icon + ' ' : '') + w.name;
        var sm = document.createElement('small');
        sm.textContent = w.desc || w.category || '';
        btn.appendChild(b);
        btn.appendChild(sm);
        btn.addEventListener('click', function () {
          window.PocketDeckModal.close();
          placeWidget(w);
        });
        grid.appendChild(btn);
      });
    }

    search.addEventListener('input', draw);
    catSel.addEventListener('change', draw);
    draw();

    wrap.appendChild(bar);
    wrap.appendChild(grid);
    window.PocketDeckModal.open(t('pages.pickWidgetTitle'), wrap);
  }

  function openTemplatePicker() {
    var wrap = document.createElement('div');
    wrap.style.width = 'min(780px, 84vw)';
    var grid = document.createElement('div');
    grid.className = 'picker-grid';

    templatesMeta.forEach(function (tpl) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'picker-item';
      var b = document.createElement('b');
      b.textContent = (tpl.icon ? tpl.icon + ' ' : '') + tpl.title;
      var sm = document.createElement('small');
      sm.textContent = tpl.desc || '';
      btn.appendChild(b);
      btn.appendChild(sm);
      btn.addEventListener('click', function () {
        var p = currentPage();
        if (!p) return;
        p.title = tpl.title;
        p.icon = tpl.icon || '';
        p.widgets = (tpl.widgets || []).map(function (w, i) {
          return {
            id: w.type + '-' + i + '-' + Date.now().toString(36),
            type: w.type,
            x: w.x, y: w.y, w: w.w, h: w.h,
            options: deepClone(w.options || {})
          };
        });
        selWidget = -1;
        window.PocketDeckModal.close();
        renderAll();
      });
      grid.appendChild(btn);
    });

    wrap.appendChild(grid);
    window.PocketDeckModal.open(t('pages.pickTemplateTitle'), wrap);
  }

  function bindEvents() {
    $('pgIcon').addEventListener('input', function () {
      var p = currentPage();
      if (p) { p.icon = this.value; renderPageList(); sendPreview(); }
    });
    $('pgTitle').addEventListener('input', function () {
      var p = currentPage();
      if (p) { p.title = this.value; renderPageList(); sendPreview(); }
    });
    $('pgBackHome').addEventListener('change', function () {
      var p = currentPage();
      if (!p) return;
      if (this.value === '') delete p.idleReturnSec;
      else p.idleReturnSec = Number(this.value);
      sendPreview();
    });

    $('pgWebRotate').addEventListener('change', function () {
      fetch('/api/web-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rotateSec: Number(this.value) })
      }).catch(function () {});
    });

    $('btnNewPage').addEventListener('click', function () {
      if (!cfg) return;
      cfg.pages = cfg.pages || [];
      cfg.pages.push({
        id: 'page-' + Date.now().toString(36),
        title: 'Page ' + (cfg.pages.length + 1),
        icon: '📄',
        enabled: true,
        widgets: []
      });
      selPage = cfg.pages.length - 1;
      selWidget = -1;
      renderAll();
    });

    $('pgDuplicate').addEventListener('click', function () {
      var p = currentPage();
      if (!p) return;
      var copy = deepClone(p);
      copy.id = 'page-' + Date.now().toString(36);
      copy.title = (copy.title || 'Page') + ' (2)';
      cfg.pages.splice(selPage + 1, 0, copy);
      selPage += 1;
      selWidget = -1;
      renderAll();
    });

    $('pgDelete').addEventListener('click', function () {
      if (!cfg || cfg.pages.length <= 1) return;
      var p = currentPage();
      if (!p || !window.PocketDeckModal) return;
      var wrap = document.createElement('div');
      wrap.style.display = 'flex';
      wrap.style.flexDirection = 'column';
      wrap.style.gap = '16px';
      wrap.style.minWidth = 'min(360px, 80vw)';
      var msg = document.createElement('p');
      msg.style.margin = '0';
      msg.textContent = t('pages.deletePageConfirm', { name: p.title || p.id });
      var row = document.createElement('div');
      row.className = 'btn-row';
      row.style.justifyContent = 'flex-end';
      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn';
      cancelBtn.textContent = t('modal.close');
      cancelBtn.addEventListener('click', function () { window.PocketDeckModal.close(); });
      var okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'btn danger';
      okBtn.textContent = t('pages.confirmDelete');
      okBtn.addEventListener('click', function () {
        cfg.pages.splice(selPage, 1);
        selPage = Math.max(0, selPage - 1);
        selWidget = -1;
        window.PocketDeckModal.close();
        renderAll();
      });
      row.appendChild(cancelBtn);
      row.appendChild(okBtn);
      wrap.appendChild(msg);
      wrap.appendChild(row);
      window.PocketDeckModal.open(t('pages.delete'), wrap);
    });

    $('btnModeLayout').addEventListener('click', function () {
      stageMode = 'layout';
      renderToolbar();
      renderStage();
    });
    $('btnModeLive').addEventListener('click', function () {
      stageMode = 'live';
      renderToolbar();
      renderStage();
    });

    $('pgAddWidget').addEventListener('click', openWidgetPicker);
    $('pgTemplate').addEventListener('click', openTemplatePicker);
    if ($('pgShortcutsSearch')) {
      $('pgShortcutsSearch').addEventListener('input', renderShortcutsPalette);
    }
    $('pgAddShortcut').addEventListener('click', function () {
      if (!cfg) return;
      openShortcutEditModal({
        id: 'sc-' + Date.now().toString(36),
        label: 'New Key',
        icon: '⚡',
        color: '#b8892d',
        cmd: 'builtin:keys',
        args: ''
      }, true);
    });

    var grid = $('stageGrid');
    grid.addEventListener('dragover', function (e) {
      if (e.dataTransfer && e.dataTransfer.types.indexOf('application/x-ipb-shortcut') >= 0) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    });

    grid.addEventListener('drop', function (e) {
      var sid = e.dataTransfer ? e.dataTransfer.getData('application/x-ipb-shortcut') : '';
      if (!sid) return;
      e.preventDefault();
      var p = currentPage();
      if (!p) return;
      p.widgets = p.widgets || [];
      if (p.widgets.length === 1 && p.widgets[0].type === 'shortcuts') {
        p.widgets = [];
      }
      var rect = grid.getBoundingClientRect();
      var col = Math.max(0, Math.min(3, Math.floor(((e.clientX - rect.left) / rect.width) * 4)));
      var row = Math.max(0, Math.min(2, Math.floor(((e.clientY - rect.top) / rect.height) * 3)));
      p.widgets.push({
        id: 'button-' + Date.now().toString(36),
        type: 'button',
        x: col * 3, y: row * 2, w: 3, h: 2,
        options: { id: sid, cover: true, showLabel: true }
      });
      selWidget = p.widgets.length - 1;
      renderAll();
    });

    $('pgSave').addEventListener('click', function () {
      saveSettings($('pgSaveStatus'));
    });
  }

  function loadData() {
    Promise.all([
      fetch('/api/settings', { cache: 'no-store' }).then(function (r) {
        cfgVersion = r.headers.get('X-Config-Version');
        if (!r.ok) throw new Error('offline');
        return r.json();
      }),
      fetch('/widgets.json', { cache: 'no-store' }).then(function (r) { return r.json(); }),
      fetch('/templates.json', { cache: 'no-store' }).then(function (r) { return r.json(); }),
      fetch('/web-config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(function () { return { rotateSec: 0 }; })
    ]).then(function (res) {
      cfg = res[0];
      widgetsMeta = res[1] || [];
      widgetByType = {};
      widgetsMeta.forEach(function (w) { widgetByType[w.type] = w; });
      templatesMeta = res[2] || [];
      $('pgWebRotate').value = String(res[3].rotateSec || 0);
      $('pagesAgentAlert').hidden = true;
      $('pagesShell').hidden = false;
      loaded = true;
      applyPendingPage();
      renderAll();
    }).catch(function () {
      $('pagesAgentAlert').hidden = false;
      $('pagesShell').hidden = true;
    });
  }

  bindEvents();

  window.PocketDeckPages = {
    onShow: function (pageId) {
      if (pageId) pendingPageId = pageId;
      if (!loaded) loadData();
      else {
        applyPendingPage();
        renderAll();
      }
    },
    setLanguage: function (lang) {
      if (cfg) {
        cfg.display = cfg.display || {};
        cfg.display.language = lang;
      }
      if (previewFrame) {
        previewReady = false;
        previewFrame.src = '/?preview=1';
      }
    },
    updateDisplay: function (display) {
      if (!cfg || !display) return;
      cfg.display = Object.assign({}, cfg.display || {}, display);
      sendPreview();
    }
  };
})();
