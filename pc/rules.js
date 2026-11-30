(function () {
  'use strict';

  var i18n = window.PocketDeckI18n;
  var t = i18n.t;

  var cfg = null;
  var cfgVersion = null;
  var ruleGroups = [];
  var activeRules = [];
  var rulesPausedUntil = null;

  function ensureActions(r) {
    if (Array.isArray(r.actions) && r.actions.length) return r;
    r.actions = [{
      id: r.id || '',
      then: r.then || 'goto',
      page: r.page != null ? r.page : null,
      text: r.text != null ? r.text : null,
      level: r.level || 'info',
      key: r.key != null ? r.key : null,
      pushValue: r.pushValue != null ? r.pushValue : null,
      shortcut: r.shortcut != null ? r.shortcut : null,
      whileActive: r.whileActive !== false
    }];
    return r;
  }

  function groupSignature(r) {
    if (!r.name || !String(r.name).trim()) return '';
    return JSON.stringify([
      r.name, r.enabled !== false, r.when, r.match || null, r.value != null ? r.value : null,
      r.op || null, r.arg || null, r.days || null, r.during || null, r.forSec || 0, r.cooldownMin || 0
    ]);
  }

  function groupRules(flat) {
    var groups = [];
    var lastSig = '';
    (flat || []).forEach(function (item) {
      var sig = groupSignature(item);
      var act = {
        id: item.id || '',
        then: item.then || 'goto',
        page: item.page != null ? item.page : null,
        text: item.text != null ? item.text : null,
        level: item.level || 'info',
        key: item.key != null ? item.key : null,
        pushValue: item.pushValue != null ? item.pushValue : null,
        shortcut: item.shortcut != null ? item.shortcut : null,
        whileActive: item.whileActive !== false
      };
      if (sig && sig === lastSig && groups.length) {
        groups[groups.length - 1].actions.push(act);
      } else {
        lastSig = sig;
        var g = JSON.parse(JSON.stringify(item));
        g.actions = [act];
        groups.push(g);
      }
    });
    return groups;
  }

  function flattenGroups(groups) {
    var flat = [];
    (groups || []).forEach(function (g) {
      ensureActions(g);
      g.actions.forEach(function (act) {
        if (flat.length >= 50) return;
        flat.push({
          id: act.id || '',
          name: g.name || '',
          enabled: g.enabled !== false,
          when: g.when || 'session-waiting',
          match: g.match != null ? g.match : null,
          value: g.value != null ? g.value : null,
          op: g.op != null ? g.op : null,
          arg: g.arg != null ? g.arg : null,
          days: g.days != null ? g.days : null,
          during: g.during != null ? g.during : null,
          forSec: g.forSec || 0,
          cooldownMin: g.cooldownMin || 0,
          priority: g.priority != null ? g.priority : 5,
          countdownSec: g.countdownSec != null ? g.countdownSec : null,
          then: act.then || 'goto',
          page: act.page != null ? act.page : null,
          text: act.text != null ? act.text : null,
          level: act.level || 'info',
          key: act.key != null ? act.key : null,
          pushValue: act.pushValue != null ? act.pushValue : null,
          shortcut: act.shortcut != null ? act.shortcut : null,
          whileActive: act.whileActive !== false
        });
      });
    });
    return flat;
  }

  function $(id) { return document.getElementById(id); }

  var TRIGGERS = [
    { id: 'session-waiting', hasMatch: true },
    { id: 'session-busy', hasMatch: true },
    { id: 'media-playing', hasMatch: true },
    { id: 'process-running', hasMatch: true },
    { id: 'app-in-front', hasMatch: true },
    { id: 'mic-in-use', hasMatch: true },
    { id: 'camera-in-use', hasMatch: true },
    { id: 'calendar-event', hasMatch: true },
    { id: 'obs-live' },
    { id: 'cpu-above', hasValue: true, def: 85 },
    { id: 'idle', hasValue: true, def: 5 },
    { id: 'time', hasMatch: true },
    { id: 'push', hasMatch: true },
    { id: 'quota-above', hasValue: true, def: 80, hasMatch: true },
    { id: 'review-requested', hasMatch: true },
    { id: 'ci-failed', hasMatch: true },
    { id: 'battery-low', hasValue: true, def: 20, hasMatch: true },
    { id: 'ping-high', hasValue: true, def: 150 },
    { id: 'always' }
  ];
  var TRIGGER_MAP = {};
  TRIGGERS.forEach(function (tr) { TRIGGER_MAP[tr.id] = tr; });

  var ACTIONS = ['goto', 'notify', 'push', 'shortcut'];
  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var PUSH_OPS = [
    ['on', 'rules.op.on'],
    ['>', 'rules.op.gt'],
    ['>=', 'rules.op.gte'],
    ['<', 'rules.op.lt'],
    ['<=', 'rules.op.lte'],
    ['=', 'rules.op.eq'],
    ['!=', 'rules.op.neq'],
    ['stale', 'rules.op.stale']
  ];
  var RULE_ARGS = new WeakMap();

  function pageId() {
    var pages = (cfg && Array.isArray(cfg.pages)) ? cfg.pages : [];
    for (var i = 0; i < arguments.length; i++) {
      var id = arguments[i];
      if (pages.some(function (p) { return p.id === id; })) return id;
    }
    return (pages[0] && pages[0].id) || '';
  }

  var PRESET_STORAGE_KEY = 'ipb_rule_presets_v1';

  function defaultPresets() {
    return [
      { labelKey: 'rules.preset.ai', descKey: 'rules.desc.ai', rule: { name: 'AI needs me', when: 'session-waiting', then: 'goto', page: pageId('ai', 'sessions', 'work'), whileActive: true } },
      { labelKey: 'rules.preset.music', descKey: 'rules.desc.music', rule: { name: 'Music', when: 'media-playing', match: 'Spotify', then: 'goto', page: pageId('music', 'home'), whileActive: true } },
      { labelKey: 'rules.preset.mic', descKey: 'rules.desc.mic', rule: { name: 'On air', when: 'mic-in-use', then: 'notify', text: '{detail} is using the microphone', level: 'warn', whileActive: false } },
      { labelKey: 'rules.preset.meeting', descKey: 'rules.desc.meeting', rule: { name: 'In a meeting', when: 'calendar-event', then: 'push', key: 'onair', pushValue: '{detail}', whileActive: true } },
      { labelKey: 'rules.preset.cpu', descKey: 'rules.desc.cpu', rule: { name: 'CPU busy', when: 'cpu-above', value: 90, then: 'notify', text: '{detail} for a while', level: 'warn', whileActive: false } },
      { labelKey: 'rules.preset.idle', descKey: 'rules.desc.idle', rule: { name: 'Away', when: 'idle', value: 10, then: 'goto', page: pageId('focus', 'ambient', 'clock', 'home'), whileActive: true } },
      { labelKey: 'rules.preset.evening', descKey: 'rules.desc.evening', rule: { name: 'Evenings', when: 'time', match: '22:00-07:00', then: 'goto', page: pageId('focus', 'clock', 'home'), whileActive: true } },
      { labelKey: 'rules.preset.doorbell', descKey: 'rules.desc.doorbell', rule: { name: 'Doorbell', when: 'push', match: 'doorbell', then: 'notify', text: 'Someone is at the door', level: 'warn', whileActive: false } },
      { labelKey: 'rules.preset.quota', descKey: 'rules.desc.quota', rule: { name: 'Quota', when: 'quota-above', value: 80, then: 'notify', text: '{detail}', level: 'warn', whileActive: false, cooldownMin: 60 } },
      { labelKey: 'rules.preset.review', descKey: 'rules.desc.review', rule: { name: 'Review requested', when: 'review-requested', then: 'goto', page: pageId('work', 'sessions', 'home'), whileActive: false, priority: 2, cooldownMin: 30, days: 'mon,tue,wed,thu,fri', during: '09:00-18:00' } },
      { labelKey: 'rules.preset.ci', descKey: 'rules.desc.ci', rule: { name: 'CI failed', when: 'ci-failed', then: 'notify', text: '{detail}', level: 'error', whileActive: false } },
      { labelKey: 'rules.preset.morning', descKey: 'rules.desc.morning', rule: { name: 'Morning', when: 'always', during: '08:30-09:30', days: 'mon,tue,wed,thu,fri', then: 'goto', page: pageId('daily', 'home'), whileActive: true, priority: 2 } },
      { labelKey: 'rules.preset.battery', descKey: 'rules.desc.battery', rule: { name: 'Battery low', when: 'battery-low', value: 15, then: 'notify', text: '{detail} — time to charge', level: 'warn', whileActive: false, cooldownMin: 240 } },
      { labelKey: 'rules.preset.warm', descKey: 'rules.desc.warm', rule: { name: 'Too warm', when: 'push', match: 'temperature', op: '>', arg: '28', then: 'notify', text: 'It is {detail} °C', level: 'warn', whileActive: false, cooldownMin: 60 } },
      { labelKey: 'rules.preset.empty', descKey: 'rules.desc.empty', rule: { name: '', when: 'session-waiting', then: 'goto', page: pageId('home'), whileActive: true } }
    ];
  }

  function loadPresets() {
    try {
      var raw = localStorage.getItem(PRESET_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch (_) {}
    return defaultPresets();
  }

  function savePresets(list) {
    try { localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(list)); } catch (_) {}
  }

  function presetTitle(p) {
    return p.label ? p.label : (p.labelKey ? t(p.labelKey) : (p.rule && p.rule.name) || t('rules.preset.empty'));
  }

  function presetDescription(p) {
    if (p.descKey) return t(p.descKey);
    var r = p.rule || {};
    var whenTxt = t('rules.trig.' + (r.when || 'session-waiting'));
    if (r.value != null) whenTxt += ' ' + r.value;
    if (r.match) whenTxt += ' (' + r.match + ')';
    var acts = Array.isArray(r.actions) && r.actions.length ? r.actions : [r];
    var thenParts = acts.map(function (a) {
      var txt = t('rules.act.' + (a.then || 'goto'));
      if (a.then === 'goto' && a.page) txt += ': ' + a.page;
      else if (a.then === 'notify' && a.text) txt += ': ' + a.text;
      else if (a.then === 'push' && a.key) txt += ': ' + a.key;
      return txt;
    });
    return t('rules.when') + ': ' + whenTxt + ' → ' + t('rules.then') + ': ' + thenParts.join(' + ');
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function makeSelect(options, value, onchange) {
    var sel = el('select', 'input');
    options.forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt[0];
      o.textContent = opt[1];
      if (opt[0] === value) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function () { onchange(sel.value); });
    return sel;
  }

  function ruleSummary(r) {
    var parts = [];
    if (r.days) {
      parts.push(r.days.split(',').filter(Boolean).map(function (d) { return t('rules.day.' + d); }).join(' '));
    }
    if (r.during) parts.push(r.during);
    if (r.forSec) parts.push(r.forSec + 's');
    if (r.cooldownMin) parts.push(r.cooldownMin + 'm');
    var hasGoto = Array.isArray(r.actions) ? r.actions.some(function (a) { return a.then === 'goto'; }) : r.then === 'goto';
    if (hasGoto && (r.priority != null ? r.priority : 5) !== 5) {
      parts.push(t('rules.priority') + ' ' + r.priority);
    }
    if (hasGoto && r.countdownSec != null) parts.push(r.countdownSec + 's');
    return parts.length ? '· ' + parts.join(' · ') : '· ' + t('rules.everyDayAtOnce');
  }

  function openPresetModal(presetObj, idx) {
    if (!window.PocketDeckModal) return;
    var isNew = idx < 0;
    var draft = isNew
      ? (presetObj
          ? { label: presetTitle(presetObj), rule: JSON.parse(JSON.stringify(presetObj.rule || {})) }
          : { label: '', rule: { name: '', when: 'session-waiting', then: 'goto', page: pageId('home'), whileActive: true } })
      : { label: presetTitle(presetObj), rule: JSON.parse(JSON.stringify(presetObj.rule || {})) };

    var wrap = el('div', 'sc-edit-modal');
    var lblField = el('div', 'opt-field');
    lblField.appendChild(el('label', null, t('rules.presetLabel')));
    var lblIn = el('input', 'input');
    lblIn.type = 'text';
    lblIn.value = draft.label || '';
    lblIn.placeholder = t('rules.presetLabel');
    lblIn.addEventListener('input', function () { draft.label = lblIn.value; });
    lblField.appendChild(lblIn);
    wrap.appendChild(lblField);

    var ruleBox = el('div');
    function renderDraftCard() {
      ruleBox.innerHTML = '';
      var card = buildRuleCard(draft.rule, -1, {
        isPresetDraft: true,
        rerender: renderDraftCard
      });
      ruleBox.appendChild(card);
    }
    renderDraftCard();
    wrap.appendChild(ruleBox);

    var confirmBar = el('div', 'editor-toolbar');
    confirmBar.hidden = true;
    confirmBar.style.padding = '10px 12px';
    confirmBar.style.borderRadius = '10px';
    confirmBar.style.background = 'var(--err-bg)';
    confirmBar.style.border = '1px solid #ecc5c2';

    var footer = el('div', 'editor-toolbar');
    var leftBtns = el('div', 'btn-row');
    if (!isNew) {
      var delBtn = el('button', 'btn danger', t('rules.del'));
      delBtn.type = 'button';
      delBtn.addEventListener('click', function () { confirmBar.hidden = false; });
      leftBtns.appendChild(delBtn);

      var cMsg = el('span', null, t('rules.deletePresetConfirm'));
      cMsg.style.color = 'var(--err-text)';
      cMsg.style.fontWeight = '600';
      var cBtns = el('div', 'btn-row');
      var cCancel = el('button', 'btn', t('modal.close'));
      cCancel.type = 'button';
      cCancel.addEventListener('click', function () { confirmBar.hidden = true; });
      var cOk = el('button', 'btn danger', t('pages.confirmDelete'));
      cOk.type = 'button';
      cOk.addEventListener('click', function () {
        var list = loadPresets();
        list.splice(idx, 1);
        savePresets(list);
        renderPresets();
        window.PocketDeckModal.close();
      });
      cBtns.appendChild(cCancel);
      cBtns.appendChild(cOk);
      confirmBar.appendChild(cMsg);
      confirmBar.appendChild(cBtns);
    }

    var rightBtns = el('div', 'btn-row');
    var cancelBtn = el('button', 'btn', t('modal.close'));
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', function () { window.PocketDeckModal.close(); });
    var saveBtn = el('button', 'btn primary', t('pages.save'));
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', function () {
      var list = loadPresets();
      var item = {
        label: (draft.label || '').trim() || draft.rule.name || t('rules.trig.' + (draft.rule.when || 'session-waiting')),
        rule: draft.rule
      };
      if (isNew) list.push(item);
      else list[idx] = item;
      savePresets(list);
      renderPresets();
      window.PocketDeckModal.close();
    });
    rightBtns.appendChild(cancelBtn);
    rightBtns.appendChild(saveBtn);
    footer.appendChild(leftBtns);
    footer.appendChild(rightBtns);
    wrap.appendChild(confirmBar);
    wrap.appendChild(footer);

    window.PocketDeckModal.open(t(isNew ? 'rules.addPreset' : 'rules.editPreset'), wrap);
  }

  function renderPresets() {
    var box = $('rulePresets');
    if (!box) return;
    box.innerHTML = '';
    var list = loadPresets();
    list.forEach(function (item, idx) {
      var chip = el('div', 'preset-chip');
      var mainBtn = el('button', 'preset-chip-main', presetTitle(item));
      mainBtn.type = 'button';
      var desc = presetDescription(item);
      mainBtn.setAttribute('data-tooltip', desc);
      mainBtn.setAttribute('aria-label', presetTitle(item) + ' — ' + desc);
      mainBtn.addEventListener('click', function () {
        if (!cfg) return;
        ruleGroups.push(ensureActions(Object.assign({ id: '', enabled: true }, JSON.parse(JSON.stringify(item.rule || {})))));
        renderRules();
      });

      var editBtn = el('button', 'preset-chip-edit');
      editBtn.type = 'button';
      editBtn.title = t('rules.editPreset');
      editBtn.setAttribute('aria-label', t('rules.editPreset'));
      editBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
      editBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        openPresetModal(item, idx);
      });

      chip.appendChild(mainBtn);
      chip.appendChild(editBtn);
      box.appendChild(chip);
    });
  }

  function buildRuleCard(r, idx, opts) {
    opts = opts || {};
    ensureActions(r);
    function setField(k, v, rerender) {
      r[k] = v;
      if (rerender) {
        if (opts.rerender) opts.rerender();
        else renderRules();
      }
    }

    function textInput(key, placeholder, cls) {
      var inp = el('input', 'input' + (cls ? ' ' + cls : ''));
      inp.type = 'text';
      inp.value = r[key] != null ? r[key] : '';
      inp.placeholder = placeholder || '';
      inp.addEventListener('input', function () { setField(key, inp.value || null, false); });
      return inp;
    }

    function timeRangeInput(key, defStart, defEnd) {
      var box = el('span', 'rule-time-range');
      var parts = String(r[key] || '').split('-');
      var tStart = parts[0] && /^\d{2}:\d{2}$/.test(parts[0].trim()) ? parts[0].trim() : '';
      var tEnd = parts[1] && /^\d{2}:\d{2}$/.test(parts[1].trim()) ? parts[1].trim() : '';

      var inStart = el('input', 'input');
      inStart.type = 'time';
      inStart.value = tStart;
      var inEnd = el('input', 'input');
      inEnd.type = 'time';
      inEnd.value = tEnd;

      var clearBtn = el('button', 'wc-rm-btn', '×');
      clearBtn.type = 'button';
      clearBtn.hidden = !tStart && !tEnd;

      function sync() {
        if (!inStart.value && !inEnd.value) {
          setField(key, null, false);
          clearBtn.hidden = true;
          return;
        }
        if (!inStart.value) inStart.value = defStart;
        if (!inEnd.value) inEnd.value = defEnd;
        setField(key, inStart.value + '-' + inEnd.value, false);
        clearBtn.hidden = false;
      }

      inStart.addEventListener('change', sync);
      inEnd.addEventListener('change', sync);
      clearBtn.addEventListener('click', function () {
        inStart.value = '';
        inEnd.value = '';
        setField(key, null, false);
        clearBtn.hidden = true;
      });

      box.appendChild(inStart);
      box.appendChild(el('span', 'hint', '–'));
      box.appendChild(inEnd);
      box.appendChild(clearBtn);
      return box;
    }

    var card = el('div', 'card rule-card' + (r.enabled === false ? ' off' : ''));

    // Header row
    var head = el('div', 'rule-line');
    var sw = el('label', 'opt-check rule-switch');
    var swCb = document.createElement('input');
    swCb.type = 'checkbox';
    swCb.checked = r.enabled !== false;
    swCb.addEventListener('change', function () { setField('enabled', swCb.checked, true); });
    sw.appendChild(swCb);
    head.appendChild(sw);

    var nameIn = el('input', 'input rule-grow');
    nameIn.type = 'text';
    nameIn.value = r.name || '';
    nameIn.placeholder = t('rules.namePlaceholder');
    nameIn.addEventListener('input', function () { setField('name', nameIn.value, false); });
    head.appendChild(nameIn);

    var isLive = r.actions.some(function (a) { return a.id && activeRules.indexOf(a.id) >= 0; });
    if (isLive) {
      head.appendChild(el('span', 'rule-live', '● ' + t('rules.activeNow')));
    }

    var testStatus = el('span', 'hint');
    var testBtn = el('button', 'btn', t('rules.test'));
    testBtn.type = 'button';
    testBtn.addEventListener('click', function () {
      testBtn.disabled = true;
      var payloads = flattenGroups([r]);
      Promise.all(payloads.map(function (p) {
        return fetch('/api/rules/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(p)
        });
      })).then(function (results) {
        var allOk = results.every(function (res) { return res.ok; });
        testStatus.textContent = allOk ? t('rules.testOk') : t('rules.testErr');
        setTimeout(function () { testStatus.textContent = ''; }, 2000);
      }).catch(function () {
        testStatus.textContent = t('rules.testErr');
      }).finally(function () {
        testBtn.disabled = false;
      });
    });

    var delConfirmBar = el('div', 'editor-toolbar');
    delConfirmBar.hidden = true;
    delConfirmBar.style.padding = '10px 12px';
    delConfirmBar.style.borderRadius = '10px';
    delConfirmBar.style.background = 'var(--err-bg)';
    delConfirmBar.style.border = '1px solid #ecc5c2';
    var delMsg = el('span', null, t('rules.deleteRuleConfirm'));
    delMsg.style.color = 'var(--err-text)';
    delMsg.style.fontWeight = '600';
    var delBtns = el('div', 'btn-row');
    var delCancelBtn = el('button', 'btn', t('modal.close'));
    delCancelBtn.type = 'button';
    delCancelBtn.addEventListener('click', function () { delConfirmBar.hidden = true; });
    var delOkBtn = el('button', 'btn danger', t('pages.confirmDelete'));
    delOkBtn.type = 'button';
    delOkBtn.addEventListener('click', function () {
      ruleGroups.splice(idx, 1);
      renderRules();
    });
    delBtns.appendChild(delCancelBtn);
    delBtns.appendChild(delOkBtn);
    delConfirmBar.appendChild(delMsg);
    delConfirmBar.appendChild(delBtns);

    var delBtn = el('button', 'btn danger', t('rules.del'));
    delBtn.type = 'button';
    delBtn.addEventListener('click', function () {
      delConfirmBar.hidden = false;
    });

    var saveRuleBtn = el('button', 'btn primary', t('rules.saveRule'));
    saveRuleBtn.type = 'button';
    saveRuleBtn.addEventListener('click', function () {
      saveSettings(testStatus);
    });

    var asPresetBtn = el('button', 'btn', t('rules.saveAsPreset'));
    asPresetBtn.type = 'button';
    asPresetBtn.addEventListener('click', function () {
      openPresetModal({
        label: r.name || t('rules.trig.' + (r.when || 'session-waiting')),
        rule: JSON.parse(JSON.stringify(r))
      }, -1);
    });

    if (!opts.isPresetDraft) {
      head.appendChild(testStatus);
      head.appendChild(testBtn);
      head.appendChild(asPresetBtn);
      head.appendChild(saveRuleBtn);
      head.appendChild(delBtn);
    }
    card.appendChild(head);
    if (!opts.isPresetDraft) card.appendChild(delConfirmBar);

    // When row
    var trigMeta = TRIGGER_MAP[r.when] || TRIGGERS[0];
    var whenRow = el('div', 'rule-line');
    whenRow.appendChild(el('b', 'rule-kw', t('rules.when')));
    whenRow.appendChild(makeSelect(
      TRIGGERS.map(function (tr) { return [tr.id, t('rules.trig.' + tr.id)]; }),
      r.when || 'session-waiting',
      function (v) {
        r.match = null;
        r.value = null;
        setField('when', v, true);
      }
    ));

    if (trigMeta.hasMatch) {
      if (r.when === 'time') {
        whenRow.appendChild(timeRangeInput('match', '22:00', '07:00'));
      } else {
        whenRow.appendChild(textInput('match', t('rules.hint.' + trigMeta.id), 'rule-grow'));
      }
    }

    if (r.when === 'push') {
      whenRow.appendChild(makeSelect(
        PUSH_OPS.map(function (op) { return [op[0], t(op[1])]; }),
        r.op || 'on',
        function (v) {
          if ((r.op === 'stale') !== (v === 'stale')) {
            var kept = RULE_ARGS.get(r) || {};
            if (r.op === 'stale') kept.stale = r.arg;
            else kept.compare = r.arg;
            r.arg = v === 'stale' ? (Number(kept.stale) > 0 ? kept.stale : '60') : (kept.compare || null);
            RULE_ARGS.set(r, kept);
          }
          setField('op', v === 'on' ? null : v, true);
        }
      ));
      if (r.op === 'stale') {
        var staleIn = el('input', 'input');
        staleIn.type = 'number';
        staleIn.min = '1';
        staleIn.max = '86400';
        staleIn.style.width = '90px';
        staleIn.value = r.arg != null ? r.arg : '60';
        staleIn.addEventListener('input', function () { setField('arg', staleIn.value || null, false); });
        whenRow.appendChild(staleIn);
        whenRow.appendChild(el('span', 'hint', t('rules.seconds')));
      } else if (r.op) {
        whenRow.appendChild(textInput('arg', t('rules.argPlaceholder'), ''));
      }
    }

    if (trigMeta.hasValue) {
      var valIn = el('input', 'input');
      valIn.type = 'number';
      valIn.min = '0';
      valIn.style.width = '88px';
      valIn.value = r.value != null ? r.value : trigMeta.def;
      valIn.addEventListener('input', function () {
        setField('value', valIn.value === '' ? null : Number(valIn.value), false);
      });
      whenRow.appendChild(valIn);
      whenRow.appendChild(el('span', 'hint', t('rules.unit.' + trigMeta.id)));
    }
    card.appendChild(whenRow);

    // Then rows (supports multiple actions per card)
    var rerenderCard = function () {
      if (opts.rerender) opts.rerender();
      else renderRules();
    };

    r.actions.forEach(function (act, aIdx) {
      function setAct(k, v, rerender) {
        act[k] = v;
        if (rerender) rerenderCard();
      }
      function actText(key, placeholder, cls) {
        var inp = el('input', 'input' + (cls ? ' ' + cls : ''));
        inp.type = 'text';
        inp.value = act[key] != null ? act[key] : '';
        inp.placeholder = placeholder || '';
        inp.addEventListener('input', function () { setAct(key, inp.value || null, false); });
        return inp;
      }

      var thenRow = el('div', 'rule-line');
      thenRow.appendChild(el('b', 'rule-kw', aIdx === 0 ? t('rules.then') : '+'));
      thenRow.appendChild(makeSelect(
        ACTIONS.map(function (a) { return [a, t('rules.act.' + a)]; }),
        act.then || 'goto',
        function (v) {
          if (v === 'goto' && !(cfg.pages || []).some(function (p) { return p.id === act.page; })) {
            act.page = (cfg.pages && cfg.pages[0] && cfg.pages[0].id) || null;
          }
          setAct('then', v, true);
        }
      ));

      if (act.then === 'goto') {
        var pageOpts = [];
        var pages = cfg.pages || [];
        if (!pages.some(function (p) { return p.id === act.page; })) {
          pageOpts.push([act.page || '', t('rules.pickPage')]);
        }
        pages.forEach(function (p) {
          pageOpts.push([p.id, (p.icon ? p.icon + ' ' : '') + (p.title || p.id)]);
        });
        thenRow.appendChild(makeSelect(pageOpts, act.page || '', function (v) { setAct('page', v, false); }));
      } else if (act.then === 'notify') {
        thenRow.appendChild(actText('text', t('rules.textPlaceholder'), 'rule-grow'));
        thenRow.appendChild(makeSelect(
          ['info', 'ok', 'warn', 'error'].map(function (lv) { return [lv, t('rules.lvl.' + lv)]; }),
          act.level || 'info',
          function (v) { setAct('level', v, false); }
        ));
      } else if (act.then === 'push') {
        thenRow.appendChild(actText('key', t('rules.keyPlaceholder'), ''));
        thenRow.appendChild(actText('pushValue', t('rules.valuePlaceholder'), 'rule-grow'));
      } else if (act.then === 'shortcut') {
        var scOpts = [['', t('rules.pickShortcut')]];
        (cfg.shortcuts || []).forEach(function (s) {
          scOpts.push([s.id, (s.icon ? s.icon + ' ' : '') + (s.label || s.id)]);
        });
        thenRow.appendChild(makeSelect(scOpts, act.shortcut || '', function (v) { setAct('shortcut', v || null, false); }));
      }

      if (r.actions.length > 1) {
        var rmActBtn = el('button', 'wc-rm-btn', '×');
        rmActBtn.type = 'button';
        rmActBtn.title = t('rules.removeAction');
        rmActBtn.addEventListener('click', function () {
          r.actions.splice(aIdx, 1);
          rerenderCard();
        });
        thenRow.appendChild(rmActBtn);
      }
      card.appendChild(thenRow);

      if (act.then !== 'notify') {
        var whileLbl = el('label', 'rule-while');
        var whileCb = document.createElement('input');
        whileCb.type = 'checkbox';
        whileCb.checked = act.whileActive !== false;
        whileCb.addEventListener('change', function () { setAct('whileActive', whileCb.checked, false); });
        whileLbl.appendChild(whileCb);
        whileLbl.appendChild(document.createTextNode(' ' + t(
          act.then === 'goto' ? 'rules.whileGoto' : (act.then === 'shortcut' ? 'rules.whileShortcut' : 'rules.whilePush')
        )));
        card.appendChild(whileLbl);
      }
    });

    var addActRow = el('div', 'rule-line');
    var addActBtn = el('button', 'btn', t('rules.addAction'));
    addActBtn.type = 'button';
    addActBtn.addEventListener('click', function () {
      r.actions.push({
        id: '',
        then: 'goto',
        page: pageId('home'),
        level: 'info',
        whileActive: true
      });
      rerenderCard();
    });
    addActRow.appendChild(addActBtn);
    card.appendChild(addActRow);

    // Advanced schedule & options
    var hasAdv = !!(r.days || r.during || r.forSec || r.cooldownMin || (r.priority != null && r.priority !== 5) || r.countdownSec != null);
    var det = el('details', 'rule-opts');
    if (hasAdv) det.open = true;
    var sumEl = el('summary', null, t('rules.options') + ' ');
    sumEl.appendChild(el('span', 'hint', ruleSummary(r)));
    det.appendChild(sumEl);

    var daysRow = el('div', 'rule-line');
    daysRow.appendChild(el('span', 'hint', t('rules.days')));
    var curDays = (r.days || '').split(',').filter(Boolean);
    var dayGroup = el('span', 'rule-days');
    DAYS.forEach(function (d) {
      var activeDay = !curDays.length || curDays.indexOf(d) >= 0;
      var db = el('button', 'rule-day' + (activeDay ? ' on' : ''), t('rules.day.' + d));
      db.type = 'button';
      db.addEventListener('click', function () {
        var base = curDays.length ? curDays.slice() : DAYS.slice();
        var next = base.indexOf(d) >= 0 ? base.filter(function (x) { return x !== d; }) : base.concat([d]);
        var ordered = DAYS.filter(function (x) { return next.indexOf(x) >= 0; });
        setField('days', (ordered.length === 7 || !ordered.length) ? null : ordered.join(','), true);
      });
      dayGroup.appendChild(db);
    });
    daysRow.appendChild(dayGroup);
    daysRow.appendChild(el('span', 'hint', t('rules.during')));
    daysRow.appendChild(timeRangeInput('during', '08:00', '22:00'));
    det.appendChild(daysRow);

    var timingRow = el('div', 'rule-line');
    function numField(key, min, max, labelKey, isNullable) {
      var grp = el('span', 'rule-num-grp');
      grp.appendChild(el('span', 'hint', t(labelKey)));
      var n = el('input', 'input');
      n.type = 'number';
      n.min = String(min);
      n.max = String(max);
      n.style.width = '72px';
      n.placeholder = isNullable ? '' : '0';
      n.value = r[key] != null ? r[key] : '';
      n.addEventListener('input', function () {
        setField(key, n.value === '' ? (isNullable ? null : 0) : Number(n.value), false);
      });
      grp.appendChild(n);
      return grp;
    }
    timingRow.appendChild(numField('forSec', 0, 3600, 'rules.forSec', false));
    timingRow.appendChild(numField('cooldownMin', 0, 1440, 'rules.cooldownMin', false));
    if (r.actions.some(function (a) { return a.then === 'goto'; })) {
      timingRow.appendChild(el('span', 'hint', t('rules.priority')));
      timingRow.appendChild(makeSelect(
        [['2', t('rules.prioLow')], ['5', t('rules.prioNormal')], ['8', t('rules.prioHigh')]],
        String(r.priority != null ? r.priority : 5),
        function (v) { setField('priority', Number(v), false); }
      ));
      timingRow.appendChild(numField('countdownSec', 0, 30, 'rules.countdown', true));
    }
    det.appendChild(timingRow);
    card.appendChild(det);

    return card;
  }

  function renderRules() {
    renderPresets();
    var list = $('ruleList');
    if (!list || !cfg) return;
    if (!ruleGroups.length) {
      list.replaceChildren(el('p', 'hint', t('rules.empty')));
      return;
    }
    list.innerHTML = '';
    ruleGroups.forEach(function (r, idx) {
      list.appendChild(buildRuleCard(r, idx));
    });
  }

  function saveSettings(statusTarget) {
    if (!cfg) return;
    cfg.rules = flattenGroups(ruleGroups);
    var st = statusTarget || $('rulesSaveStatus');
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
        return r.json().catch(function () { return null; }).then(function () {
          st.textContent = t('pages.saved');
          setTimeout(function () { if (st.textContent === t('pages.saved')) st.textContent = ''; }, 2000);
        });
      });
    }

    sendPut(true).catch(function () {
      st.textContent = t('pages.saveErr');
    });
  }

  function updatePauseBanner() {
    var stateEl = $('rulesPausedState');
    var btnEl = $('rulesPauseBtn');
    if (!stateEl || !btnEl) return;
    if (rulesPausedUntil) {
      var timeStr = new Date(rulesPausedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      stateEl.textContent = t('rules.pausedUntil', { time: timeStr });
      btnEl.textContent = t('rules.resume');
    } else {
      stateEl.textContent = t('rules.activeInfo');
      btnEl.textContent = t('rules.pause1h');
    }
  }

  function pollState() {
    var sec = $('tab-rules');
    if (!sec || sec.hidden) return;
    fetch('/api/state', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (s) {
        var next = Array.isArray(s.rules) ? s.rules : [];
        rulesPausedUntil = s.rulesPaused || null;
        updatePauseBanner();
        if (next.join() !== activeRules.join()) {
          activeRules = next;
          if (!document.activeElement || !document.activeElement.closest('#ruleList')) {
            renderRules();
          }
        }
      })
      .catch(function () {});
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
        ruleGroups = groupRules(cfg.rules);
        $('rulesAgentAlert').hidden = true;
        $('rulesShell').hidden = false;
        renderRules();
        pollState();
      })
      .catch(function () {
        $('rulesAgentAlert').hidden = false;
        $('rulesShell').hidden = true;
      });
  }

  $('rulesSave').addEventListener('click', function () { saveSettings(); });
  $('btnAddPreset').addEventListener('click', function () {
    if (cfg) openPresetModal(null, -1);
  });
  $('btnResetPresets').addEventListener('click', function () {
    savePresets(defaultPresets());
    renderPresets();
  });
  $('rulesPauseBtn').addEventListener('click', function () {
    fetch('/api/rules/pause?minutes=' + (rulesPausedUntil ? 0 : 60), { method: 'POST' })
      .then(function () { pollState(); })
      .catch(function () {});
  });
  setInterval(pollState, 2000);

  window.PocketDeckRules = {
    onShow: loadData
  };
})();
