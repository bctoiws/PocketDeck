import { $, API, D, LEVEL_COLOR, LOCALE, mediaHtml, METRICS, PANEL_HEADERS, PREVIEW, Q_STYLE, S_ORDER, ago, api, averageColor, buildLayout, buzz, cfg, chime, cfgVersion, chart, color, cssVar, currentProcessesSort, emit, fillIcon, fmtClock, fmtDur, fmtHM, fmtMem, fmtReset, fmtTime, fmtValue, gotoProcesses, gpuMem, gpusOf, h, en, haptic, hasProcessesPage, hist, hour12, icon, keyButton, setKeyFace, labelled, levelOf, media, metricText, online, openSheet, paceInfo, pad, prRow, pushView, quotaProviders, r1, registerProcessesSorter, renderStatus, ringSvg, setArtColor, configMark, configReadSince, localWriteStored, setMediaState, setVolDragging, shortDur, shortGpu, store, t, tick, toast, volDragging, wxBlock, wxDeg, wxIcon, emo, rich, tp, tpv, quotaText, pages, curPage, gotoPageRef } from "../main.js";
import { W } from "../registry.js";
import { invalidateDeckState } from "./controls.js";
import { registerSpectrumHost } from "./spectrum.js";
function bindProcessLink(box, sortTarget) {
  if (!hasProcessesPage()) return;
  box.style.cursor = "pointer";
  box.addEventListener("click", () => {
    if (!hasProcessesPage()) return;
    haptic();
    gotoProcesses(sortTarget);
  });
}
function _jdFromDate(dd, mm, yy) {
  var a = Math.floor((14 - mm) / 12);
  var y = yy + 4800 - a;
  var m = mm + 12 * a - 3;
  var jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  if (jd < 2299161) {
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}
function _newMoon(k) {
  var T = k / 1236.85;
  var T2 = T * T;
  var T3 = T2 * T;
  var dr = Math.PI / 180;
  var Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  var M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  var Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  var F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  var C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M) - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr) - 0.0004 * Math.sin(dr * 3 * Mpr) + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr)) - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M)) - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr)) + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  var deltat = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Jd1 + C1 - deltat;
}
function _sunLongitude(jdn) {
  var T = (jdn - 2451545.0) / 36525;
  var T2 = T * T;
  var dr = Math.PI / 180;
  var M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  var L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  var DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M) + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
  var L = (L0 + DL) * dr;
  L = L - Math.PI * 2 * Math.floor(L / (Math.PI * 2));
  return Math.floor(L / Math.PI * 6);
}
function _getNewMoonDay(k, tz) {
  return Math.floor(_newMoon(k) + 0.5 + tz / 24);
}
function _getLunarMonth11(yy, tz) {
  var off = _jdFromDate(31, 12, yy) - 2415021;
  var k = Math.floor(off / 29.530588853);
  var nm = _getNewMoonDay(k, tz);
  if (_sunLongitude(nm - 0.5 - tz / 24) >= 9) nm = _getNewMoonDay(k - 1, tz);
  return nm;
}
function _getLeapMonthOffset(a11, tz) {
  var k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  var last = 0, i = 1, arc = _sunLongitude(_getNewMoonDay(k + i, tz) - 0.5 - tz / 24);
  do {
    last = arc;
    i++;
    arc = _sunLongitude(_getNewMoonDay(k + i, tz) - 0.5 - tz / 24);
  } while (arc !== last && i < 14);
  return i - 1;
}
function solarToLunar(dd, mm, yy, tz) {
  var dayNumber = _jdFromDate(dd, mm, yy);
  var k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  var monthStart = _getNewMoonDay(k + 1, tz);
  if (monthStart > dayNumber) monthStart = _getNewMoonDay(k, tz);
  var a11 = _getLunarMonth11(yy, tz);
  var b11 = a11;
  var lunarYear;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = _getLunarMonth11(yy - 1, tz);
  } else {
    lunarYear = yy + 1;
    b11 = _getLunarMonth11(yy + 1, tz);
  }
  var lunarDay = dayNumber - monthStart + 1;
  var diff = Math.floor((monthStart - a11) / 29);
  var lunarLeap = 0;
  var lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    var leapMonthDiff = _getLeapMonthOffset(a11, tz);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = 1;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap === 1 };
}
W.clock = {
  bare: true,
  needs: ["tick", "state", "weather", "quotas", "work"],
  create(box, { o }) {
    const status = o.status !== false ? h("div", "status") : null;
    const hh = h("span", "hh", "--"), colon = h("span", "colon", ":"), mm = h("span", "mm", "--"), ss = h("span", "sec"), ap = h("span", "ap");
    const date = o.date !== false ? h("div", "date") : null;
    const lunar = o.date !== false ? h("div", "lunar-date") : null;
    if (lunar) lunar.hidden = true;
    const wx = o.weather !== false ? wxBlock() : null;
    box.append(status || "", h("div", "clock", hh, colon, mm, ss, ap), date || "", lunar || "", wx || "");
    box.style.setProperty("--tf", (0.84 - (status ? 0.1 : 0) - (date ? 0.11 : 0) - (wx ? 0.2 : 0)).toFixed(2));
    return {
      // without the weather line the clock must not make the panel fetch the weather
      needs: wx ? W.clock.needs : W.clock.needs.filter((k) => k !== "weather"),
      update(kind) {
        var _a;
        if (kind === "tick") {
          const now = /* @__PURE__ */ new Date();
          const H = now.getHours(), h12 = hour12();
          hh.textContent = h12 ? String(H % 12 || 12) : pad(H);
          ap.textContent = h12 ? H < 12 ? "AM" : "PM" : "";
          mm.textContent = pad(now.getMinutes());
          ss.textContent = ((_a = cfg.display) == null ? void 0 : _a.showSeconds) === false ? "" : pad(now.getSeconds());
          colon.classList.toggle("dim", now.getSeconds() % 2 === 1);
          if (date) {
            const wd = now.toLocaleDateString(LOCALE, { weekday: "long" });
            date.textContent = `${wd}, ${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
          }
          if (lunar) {
            const showLunar = !!(cfg.display && cfg.display.lunarDate);
            lunar.hidden = !showLunar;
            if (showLunar) {
              const l = solarToLunar(now.getDate(), now.getMonth() + 1, now.getFullYear(), 7);
              const isVi = String(LOCALE || "").toLowerCase().indexOf("vi") === 0;
              const prefix = isVi ? "\xC2m l\u1ECBch: " : "Lunar: ";
              const leapTag = l.leap ? (isVi ? " (Nhu\u1EADn)" : " (Leap)") : "";
              lunar.textContent = `${prefix}${pad(l.day)}/${pad(l.month)}${leapTag}/${l.year}`;
            }
          }
          if (status && now.getSeconds() % 30 === 0) renderStatus(status, o);
        } else if (kind === "weather") wx == null ? void 0 : wx.update();
        else if (status) renderStatus(status, o);
      }
    };
  }
};
W.weather = {
  needs: ["weather"],
  create(box) {
    const wx = wxBlock();
    box.append(wx);
    return { update: () => wx.update() };
  }
};
W.forecast = {
  needs: ["weather"],
  create(box, { o }) {
    const daily = o.mode === "daily";
    const row = h("div", "fc");
    box.append(h("div", "w-title", en(daily ? "7-day forecast" : "Next hours"), h("span", "w-sub", "")), row);
    return {
      update() {
        var _a, _b, _c, _d, _e, _f, _g;
        const w = D.weather;
        if (!(w == null ? void 0 : w.hourly) || !(w == null ? void 0 : w.daily)) {
          row.replaceChildren(h("div", "empty", D.weather === null ? t("w.loading") : t("w.weatherUnavailable")));
          return;
        }
        box.querySelector(".w-sub").textContent = ((_a = cfg.weather) == null ? void 0 : _a.city) || "";
        const vertical = box.clientHeight > box.clientWidth * 0.9;
        const room = vertical ? box.clientHeight - 30 : box.clientWidth - 16;
        const n = Math.max(3, Math.min(daily ? 7 : 12, Math.floor(room / (vertical ? 30 : 50))));
        row.classList.toggle("vert", vertical);
        const cells = [];
        if (daily) {
          const d = w.daily;
          for (let i = 0; i < Math.min(n, d.time.length); i++) {
            if (((_b = d.temperature_2m_max) == null ? void 0 : _b[i]) == null) break;
            const day = i === 0 ? t("time.today") : (/* @__PURE__ */ new Date(d.time[i] + "T12:00")).toLocaleDateString(LOCALE, { weekday: "short" });
            const rain = (_c = d.precipitation_probability_max) == null ? void 0 : _c[i];
            cells.push(h(
              "div",
              "fc-i",
              h("span", "fc-t", day),
              h("span", "fc-ic", emo(wxIcon(d.weather_code[i]))),
              h("span", "fc-v", wxDeg(d.temperature_2m_max[i]) + "\xB0", h("small", null, " " + wxDeg(d.temperature_2m_min[i]) + "\xB0")),
              h("span", "fc-r", rain >= 20 ? rich(`\u{1F4A7}${rain}%`) : "")
            ));
          }
        } else {
          const hr = w.hourly;
          let start = hr.time.indexOf((((_d = w.current) == null ? void 0 : _d.time) || "").slice(0, 13) + ":00");
          if (start < 0) start = 0;
          const step = n >= 10 ? 1 : 2;
          for (let k = 0; k < n; k++) {
            const i = start + k * step;
            if (i >= hr.time.length || ((_e = hr.temperature_2m) == null ? void 0 : _e[i]) == null) break;
            const rain = (_f = hr.precipitation_probability) == null ? void 0 : _f[i];
            cells.push(h(
              "div",
              "fc-i",
              h("span", "fc-t", k === 0 ? "Now" : hr.time[i].slice(11, 13)),
              h("span", "fc-ic", emo(wxIcon(hr.weather_code[i], (_g = hr.is_day) == null ? void 0 : _g[i]))),
              h("span", "fc-v", wxDeg(hr.temperature_2m[i]) + "\xB0"),
              h("span", "fc-r", rain >= 20 ? rich(`\u{1F4A7}${rain}%`) : "")
            ));
          }
        }
        row.replaceChildren(...cells);
      }
    };
  }
};
W.media = {
  needs: ["state", "fast", "spectrum"],
  create(box, ctx) {
    box.innerHTML = mediaHtml();
    registerSpectrumHost(box, ctx && ctx.page);
    const q = (s) => box.querySelector(s);
    const img = q(".art"), vol = q(".volr");
    const waveEl = q(".m-wave");
    const waveBars = Array.from({ length: 32 }, () => {
      const b = document.createElement("span");
      b.className = "m-wbar";
      waveEl.appendChild(b);
      return b;
    });
    const waveLvl = new Float32Array(waveBars.length);
    let waveRaf = 0, waveLast = 0;
    const drawWave = (ts) => {
      waveRaf = 0;
      if (!box.isConnected) return;
      const dt = waveLast ? Math.min(0.08, (ts - waveLast) / 1e3) : 0.016;
      waveLast = ts;
      const hasLiveSpec = !!(D.spectrum && D.spectrum.length && Date.now() - (D.spectrumAt || 0) < 600);
      let moving = hasLiveSpec;
      for (let i = 0; i < waveBars.length; i++) {
        let targetPct = 6;
        if (hasLiveSpec) {
          const src = D.spectrum;
          const a = Math.floor(i * src.length / waveBars.length);
          const b = Math.max(a + 1, Math.floor((i + 1) * src.length / waveBars.length));
          let m = 0;
          for (let k = a; k < b; k++) m = Math.max(m, src[k] || 0);
          targetPct = Math.max(6, Math.min(100, m));
        }
        waveLvl[i] += (targetPct - waveLvl[i]) * Math.min(1, dt * (targetPct > waveLvl[i] ? 22 : 12));
        if (Math.abs(waveLvl[i] - 6) > 0.6) moving = true;
        waveBars[i].style.height = waveLvl[i].toFixed(1) + "%";
        waveBars[i].style.opacity = hasLiveSpec ? (0.35 + 0.65 * (waveLvl[i] / 100)).toFixed(2) : "0.18";
      }
      if (moving) waveRaf = requestAnimationFrame(drawWave);
      else waveLast = 0;
    };
    const kickWave = () => {
      if (!waveRaf && box.isConnected) waveRaf = requestAnimationFrame(drawWave);
    };
    kickWave();
    const sourceIcon = q(".m-source-icon");
    const sourceIcons = {
      YouTube: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="4" width="22" height="16" rx="5" fill="#ff0033"/><path d="m10 8 6 4-6 4z" fill="#fff"/></svg>',
      "YouTube Music": '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#ff0033"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff" stroke-width="1.4"/><path d="m10 8.5 5.5 3.5-5.5 3.5z" fill="#fff"/></svg>',
      "Internet Radio": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.2 6.8 18.5 2a1 1 0 0 1 .7 1.9L10.8 7H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.2zm1.8 5.2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm6 1.5v1.8h4v-1.8h-4zm0 3.2v1.8h4v-1.8h-4z" fill="#38bdf8"/></svg>'
    };
    let artId = -1, volTimer = 0, volumeRelease = 0;
    img.addEventListener("load", () => {
      img.classList.add("on");
      setArtColor(averageColor(img));
    });
    img.addEventListener("error", () => img.classList.remove("on"));
    box.querySelectorAll("[data-media]").forEach((btn) => btn.addEventListener("click", async () => {
      haptic();
      const action = btn.dataset.media;
      if (action === "playpause" && media) {
        media.playing = !media.playing;
        media.at = performance.now();
        box.classList.toggle("playing", media.playing);
        kickWave();
      }
      try {
        const res = await api("/media/" + action, "POST");
        if (res && typeof res === "object" && "media" in res) setMediaState(res.media);
        invalidateDeckState();
        emit("tick");
      } catch (_) {
      }
    }));
    const bar = q(".bar"), tip = q(".scrub-tip");
    let scrub = null, seekTimer = 0, ariaSec = -1;
    const canScrub = () => !!(media && media.durMs > 0 && media.canSeek);
    const trackKey = () => media ? [media.app, media.title, media.durMs].join("\n") : "";
    const paintAria = (ms) => {
      bar.setAttribute("aria-valuenow", Math.round(ms / 1e3));
      bar.setAttribute("aria-valuetext", fmtTime(ms));
    };
    const nowMs = () => Math.min(media.durMs, media.posMs + (media.playing ? performance.now() - media.at : 0));
    const msFrom = (clientX) => {
      const r = bar.getBoundingClientRect();
      return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * media.durMs);
    };
    const paintScrub = (ms) => {
      const pct = ms / media.durMs * 100;
      q(".fill").style.width = pct + "%";
      q(".m-pos").textContent = tip.textContent = fmtTime(ms);
      bar.style.setProperty("--tip", pct + "%");
      paintAria(ms);
    };
    const endScrub = (commit) => {
      clearTimeout(seekTimer);
      if (!scrub) return;
      const { ms, key } = scrub;
      scrub = null;
      bar.classList.remove("scrubbing");
      if (!commit || !canScrub() || key !== trackKey()) return;
      haptic();
      media.posMs = ms;
      media.at = performance.now();
      media.hold = performance.now() + 2500;
      api("/media/seek?ms=" + ms, "POST").catch(() => {
      });
    };
    const startScrub = (id, ms) => {
      scrub = { id, ms, key: trackKey() };
      bar.classList.add("scrubbing");
      paintScrub(ms);
    };
    bar.addEventListener("pointerdown", (e) => {
      if (!canScrub() || e.pointerType === "mouse" && e.button !== 0) return;
      clearTimeout(seekTimer);
      startScrub(e.pointerId, msFrom(e.clientX));
      try {
        bar.setPointerCapture(e.pointerId);
      } catch (_) {
      }
    });
    bar.addEventListener("pointermove", (e) => {
      if (scrub && e.pointerId === scrub.id) {
        scrub.ms = msFrom(e.clientX);
        paintScrub(scrub.ms);
      }
    });
    bar.addEventListener("pointerup", (e) => {
      if (scrub && e.pointerId === scrub.id) endScrub(true);
    });
    bar.addEventListener("pointercancel", () => endScrub(false));
    bar.addEventListener("lostpointercapture", () => endScrub(false));
    bar.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 5e3, ArrowUp: 5e3, ArrowLeft: -5e3, ArrowDown: -5e3, PageUp: 3e4, PageDown: -3e4 }[e.key];
      if (step === void 0 && e.key !== "Home" && e.key !== "End") return;
      if (!canScrub()) return;
      e.preventDefault();
      const base = scrub ? scrub.ms : nowMs();
      const ms = e.key === "Home" ? 0 : e.key === "End" ? Math.max(0, media.durMs - 1e3) : Math.min(media.durMs, Math.max(0, base + step));
      startScrub(-1, ms);
      clearTimeout(seekTimer);
      seekTimer = setTimeout(() => endScrub(true), 350);
    });
    const paintVol = (v) => {
      vol.style.setProperty("--p", v + "%");
      q(".vol-val").textContent = v;
    };
    const cancelVolumeDrag = () => {
      clearTimeout(volTimer);
      clearTimeout(volumeRelease);
      setVolDragging(vol, false);
    };
    vol.addEventListener("input", () => {
      clearTimeout(volumeRelease);
      setVolDragging(vol, true);
      paintVol(vol.value);
      clearTimeout(volTimer);
      volTimer = setTimeout(() => api("/volume?level=" + vol.value, "POST").catch(() => {
      }), 120);
    });
    vol.addEventListener("change", () => {
      clearTimeout(volumeRelease);
      volumeRelease = setTimeout(() => setVolDragging(vol, false), 600);
    });
    vol.addEventListener("pointercancel", cancelVolumeDrag);
    q(".mute").addEventListener("click", async () => {
      var _a;
      haptic();
      if (!((_a = D.state) == null ? void 0 : _a.audio) || D.state.audio.canControl === false) return;
      try {
        const a = await api("/volume?op=mute", "POST");
        D.state.audio = a;
        emit("state");
      } catch (_) {
      }
    });
    return {
      update(kind) {
        var _a, _b;
        kickWave();
        if (kind === "spectrum") return;
        if (scrub && scrub.key !== trackKey()) endScrub(false);
        if (kind === "fast") {
          if (!media || scrub) return;
          if (media.durMs > 0) {
            const pos = Math.min(media.durMs, media.posMs + (media.playing ? performance.now() - media.at : 0));
            q(".fill").style.width = pos / media.durMs * 100 + "%";
            q(".m-pos").textContent = fmtTime(pos);
            if (Math.floor(pos / 1e3) !== ariaSec) {
              ariaSec = Math.floor(pos / 1e3);
              paintAria(pos);
            }
          } else if (media.app === "Internet Radio") {
            const pos = Math.max(0, (media.posMs || 0) + (media.playing ? performance.now() - media.at : 0));
            q(".fill").style.width = media.playing ? "100%" : "0";
            q(".m-pos").textContent = fmtTime(pos);
          }
          return;
        }
        const m = (_a = D.state) == null ? void 0 : _a.media, a = (_b = D.state) == null ? void 0 : _b.audio;
        vol.disabled = !a || a.canControl === false;
        box.classList.toggle("volume-unavailable", !a || a.canControl === false);
        q(".mute").disabled = !a || a.canControl === false;
        box.classList.toggle("muted-on", !!(a == null ? void 0 : a.muted));
        if (a) {
          if (!volDragging) {
            vol.value = a.volume;
            paintVol(a.volume);
          }
        } else q(".vol-val").textContent = "n/a";
        box.classList.toggle("idle", !m);
        if (!m) {
          endScrub(false);
          box.classList.remove("playing");
          q(".m-app-name").textContent = tp("Media");
          sourceIcon.replaceChildren();
          q(".m-title").textContent = t("w.nothingPlaying");
          q(".m-artist").textContent = t("w.pressToResume");
          q(".fill").style.width = "0";
          q(".m-pos").textContent = q(".m-dur").textContent = "0:00";
          ariaSec = -1;
          paintAria(0);
          bar.setAttribute("aria-disabled", "true");
          if (artId !== 0) {
            artId = 0;
            img.classList.remove("on");
            setArtColor(null);
          }
          return;
        }
        box.classList.toggle("playing", m.playing);
        q(".m-app-name").textContent = m.app || tp("Media");
        sourceIcon.innerHTML = sourceIcons[m.app] || "";
        q(".m-title").textContent = m.title || tp("Unknown track");
        q(".m-artist").textContent = [m.artist, m.album].filter(Boolean).join(" \xB7 ") || "\u2014";
        if (m.app === "Internet Radio" && !(m.durMs > 0)) {
          q(".fill").style.width = m.playing ? "100%" : "0";
          q(".m-pos").textContent = fmtTime(m.posMs || 0);
          q(".m-dur").textContent = m.playing ? tp("LIVE") : "0:00";
        } else {
          q(".m-dur").textContent = fmtTime(m.durMs);
        }
        if (m.durMs > 0) {
          bar.setAttribute("aria-valuemax", Math.max(1, Math.round(m.durMs / 1e3)));
          bar.setAttribute("aria-disabled", String(!m.canSeek));
          if (media && !scrub) {
            ariaSec = Math.floor(nowMs() / 1e3);
            paintAria(nowMs());
          }
        } else {
          bar.setAttribute("aria-valuemax", "0");
          bar.setAttribute("aria-disabled", "true");
          ariaSec = -1;
          paintAria(0);
        }
        if (m.artId !== artId) {
          artId = m.artId;
          if (m.artId) img.src = `${API}/art?id=${m.artId}`;
          else {
            img.classList.remove("on");
            setArtColor(null);
          }
        }
      },
      destroy() {
        endScrub(false);
        cancelVolumeDrag();
      }
    };
  }
};
W.stat = {
  needs: ["state"],
  create(box, { o }) {
    const m = METRICS[o.metric] || METRICS.cpu;
    const c = color(m.color);
    box.style.setProperty("--c", c);
    const canvas = h("canvas");
    const lbl = h("div", "t-label", tp(m.label));
    const val = h("b", null, "\u2014"), unit = h("small"), sub = h("div", "t-sub", " ");
    box.append(canvas, lbl, h("div", "t-val", val, unit), sub);
    if (o.metric === "cpu" || o.metric === "ram") bindProcessLink(box, o.metric === "cpu" ? "cpu" : "mem");
    return {
      update() {
        var _a, _b;
        const s = D.state;
        if (!s) return;
        const [v, u] = metricText(m, s);
        val.textContent = v;
        unit.textContent = u;
        const pctVal = (_a = m.pct) == null ? void 0 : _a.call(m, s);
        lbl.textContent = pctVal != null && m.label === "RAM" ? `RAM (${Math.round(pctVal)}%)` : tp(m.label);
        sub.textContent = ((_b = m.sub) == null ? void 0 : _b.call(m, s)) || " ";
        chart(canvas, [{ data: hist[m.hist || o.metric] || hist.cpu, color: c, max: m.max(s) }]);
      }
    };
  }
};
W.chart = {
  needs: ["state"],
  create(box, { o }) {
    const keys = (Array.isArray(o.metrics) && o.metrics.length ? o.metrics : ["cpu"]).filter((k) => Object.prototype.hasOwnProperty.call(METRICS, k));
    if (!keys.length) keys.push("cpu");
    const single = keys.length === 1 ? METRICS[keys[0]] : null;
    const isNet = keys.every((k) => k === "down" || k === "up");
    const label = single ? tp(single.name) : isNet ? tp("Network") : keys.map((k) => tp(METRICS[k].name)).join(" \xB7 ");
    box.style.setProperty("--c", color((single || METRICS[keys[0]]).color));
    const head = h("div", "s-head", h("span", "s-label", label), h("span", "s-name", ""));
    const main = h("div", "s-main");
    const canvas = h("canvas");
    box.append(head, main, canvas);
    if (keys.includes("cpu") || keys.includes("ram")) bindProcessLink(box, keys.includes("cpu") ? "cpu" : "mem");
    return {
      update() {
        var _a, _b;
        const s = D.state;
        if (!s) return;
        if (single) {
          const [v, u] = metricText(single, s);
          main.replaceChildren(h("b", null, v), h("small", null, u), h("span", "chips", ((_a = single.sub) == null ? void 0 : _a.call(single, s)) ? h("span", "chip", single.sub(s)) : ""));
          head.lastChild.textContent = ((_b = single.title) == null ? void 0 : _b.call(single, s)) || "";
        } else {
          main.replaceChildren(...keys.map((k) => {
            const mm = METRICS[k];
            const [v, u] = metricText(mm, s);
            const e = h("span", "multi", k === "down" ? "\u2193 " : k === "up" ? "\u2191 " : tp(mm.label) + " ", h("b", null, v + " " + u));
            e.style.color = color(mm.color);
            return e;
          }));
          head.lastChild.textContent = isNet && s.ping ? tpv("Ping {ms} \xB7 loss {loss}%", { ms: s.ping.ms != null ? Math.round(s.ping.ms) + " ms" : "\u2014", loss: s.ping.lossPct }) : "";
        }
        chart(canvas, keys.map((k) => ({ data: hist[METRICS[k].hist || k], color: color(METRICS[k].color), max: METRICS[k].max(s) })), { grid: true });
      }
    };
  }
};
W.meters = {
  needs: ["state"],
  create(box) {
    box.style.setProperty("--c", cssVar("--ram"));
    const up = h("span", "s-name");
    const list = h("div", "meters");
    box.append(h("div", "s-head", h("span", "s-label", t("w.memory")), up), list);
    bindProcessLink(box, "mem");
    const meter = (name, txt, pct, c) => {
      const e = h("div", "meter", h("div", "m-row", h("span", null, name), h("span", null, txt)), h("div", "track", h("i")));
      e.querySelector("i").style.width = Math.min(100, pct) + "%";
      if (c) e.style.setProperty("--c", c);
      return e;
    };
    return {
      update() {
        var _a;
        const pc = (_a = D.state) == null ? void 0 : _a.pc;
        if (!pc) return;
        const s = pc.uptimeSec, d = Math.floor(s / 86400), hr = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
        up.textContent = tp("Up ") + (d ? `${d} d ${hr} h` : hr ? `${hr} h ${m} min` : `${m} min`);
        const rows = [meter("RAM", `${r1(pc.ramUsedGb)} / ${Math.round(pc.ramTotalGb)} GB`, pc.ramUsedGb / pc.ramTotalGb * 100)];
        const gpus = gpusOf(D.state);
        for (const g of gpus) {
          const m2 = gpuMem(g);
          if (m2) rows.push(meter(
            gpus.length > 1 ? `${m2.label === "VRAM" ? "VRAM" : "GPU"} \xB7 ${shortGpu(g.name)}` : m2.label === "VRAM" ? "VRAM" : tp("GPU MEMORY"),
            `${r1(m2.used)} / ${Math.round(m2.total)} GB`,
            m2.used / m2.total * 100,
            cssVar("--gpu")
          ));
        }
        const disks = h("div", "disks", ...(pc.disks || []).map((dk) => meter(dk.name === "/" ? tp("DISK") : dk.name, Math.round(dk.usedGb / dk.totalGb * 100) + "%", dk.usedGb / dk.totalGb * 100, "#94a3b8")));
        list.replaceChildren(...rows, disks);
      }
    };
  }
};
W.quotas = {
  needs: ["quotas", "tick"],
  /**
   * Creates the AI Quotas widget instance with optional paged provider rotation.
   */
  create(box, { o }) {
    const tokens = (n) => n == null ? "\u2014" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(n);
    const grid = h("div", "q-grid", h("div", "empty", tp("Quota data arrives once the computer is connected.")));
    box.append(grid);
    let last = 0;
    let offset = 0;
    let lastRotate = Date.now();
    const isRotateEnabled = () => {
      var _a, _b;
      if (o.rotate !== void 0 && o.rotate !== null) return !!o.rotate;
      if (((_a = cfg.codexBar) == null ? void 0 : _a.rotate) !== void 0 && ((_b = cfg.codexBar) == null ? void 0 : _b.rotate) !== null) return !!cfg.codexBar.rotate;
      return true;
    };
    const getPageSize = () => {
      var _a, _b;
      if (o.pageSize !== void 0 && o.pageSize !== null && o.pageSize !== "") {
        const n = Number(o.pageSize);
        return Number.isFinite(n) ? Math.max(0, Math.min(6, Math.floor(n))) : 2;
      }
      return (_b = (_a = cfg.codexBar) == null ? void 0 : _a.pageSize) != null ? _b : 2;
    };
    const getRotateInterval = () => {
      var _a, _b;
      if (!isRotateEnabled()) return 0;
      if (o.rotateInterval !== void 0 && o.rotateInterval !== null && o.rotateInterval !== "") {
        const n = Number(o.rotateInterval);
        return Number.isFinite(n) ? Math.max(2, Math.min(300, n)) : 8;
      }
      return (_b = (_a = cfg.codexBar) == null ? void 0 : _a.rotateInterval) != null ? _b : 8;
    };
    const getProviders = () => {
      var _a;
      if (Array.isArray(o.providers)) return o.providers;
      if (Array.isArray((_a = cfg.codexBar) == null ? void 0 : _a.providers)) return cfg.codexBar.providers;
      return ["claude", "codex", "antigravity"];
    };
    const isOverviewEnabled = () => o.showOverview === true;
    const getItems = () => {
      var _a;
      const want = getProviders();
      const items = quotaProviders().filter((p) => want.includes(p.id));
      if (isOverviewEnabled() && ((_a = D.quotas) == null ? void 0 : _a.overview)) {
        return [{ id: "__overview__", isOverview: true, overview: D.quotas.overview }, ...items];
      }
      return items;
    };
    const fmtCurrency = (amount, code = "USD") => {
      const n = Number(amount || 0);
      const cur = (code || "USD").toUpperCase();
      try {
        return new Intl.NumberFormat(LOCALE, { style: "currency", currency: cur }).format(n);
      } catch (_) {
        return `${cur === "USD" ? "$" : cur + " "}${n.toFixed(2)}`;
      }
    };
    const renderOverviewCard = (ov, flexVal) => {
      var _a;
      const card = h("div", "q-card q-overview-card");
      card.style.setProperty("--q", "#f97316");
      card.style.flex = flexVal;
      const days = ov.windowDays || 30;
      const age = ov.updatedAt ? Math.max(0, Date.now() - ov.updatedAt) : null;
      const updStr = age != null ? `checked ${age < 6e4 ? "just now" : fmtDur(age) + " ago"}` : "";
      card.appendChild(h(
        "div",
        "q-head",
        h("span", "q-logo", emo("\u{1F4CA}")),
        h("span", "q-name", tp("Overview")),
        h("span", "q-plan", `${days}-day spend`),
        updStr ? h("span", "q-upd", updStr) : null
      ));
      const summary = h(
        "div",
        "q-ov-hero",
        h("div", "q-ov-stat", h("span", "q-ov-lbl", tp("Estimated spend")), h("strong", "q-ov-val", fmtCurrency(ov.totalCost, ov.currencyCode))),
        h("div", "q-ov-stat", h("span", "q-ov-lbl", tp("Recorded tokens")), h("strong", "q-ov-val", tokens(ov.totalTokens || 0)))
      );
      card.appendChild(summary);
      const details = h("div", "q-details q-ov-details");
      for (const s of (ov.subscriptions || []).slice(0, 3)) {
        details.appendChild(h(
          "div",
          "q-detail",
          h("span", null, s.name),
          h("strong", null, `${tokens(s.tokens)} \xB7 ${fmtCurrency(s.cost, s.currencyCode || ov.currencyCode)}`)
        ));
      }
      for (const m of (ov.topModels || []).slice(0, 2)) {
        details.appendChild(h(
          "div",
          "q-detail q-breakdown",
          h("span", null, m.modelName || m.name),
          h("strong", null, fmtCurrency(m.cost, m.currencyCode || ov.currencyCode))
        ));
      }
      if (details.childNodes.length) card.appendChild(details);
      const count = (_a = ov.providerCount) != null ? _a : (ov.subscriptions || []).length;
      card.appendChild(h("div", "q-foot", h("span", null, `${count} ${count === 1 ? "provider" : "providers"}`), h("span")));
      return card;
    };
    const render = () => {
      var _a;
      if (!D.quotas) return;
      const want = getProviders();
      const list = getItems();
      grid.replaceChildren();
      if (!list.length) {
        grid.appendChild(h("div", "empty", want.length ? tp("Quota data is unavailable for the selected providers") : tp("No quota providers enabled")));
        return;
      }
      const ps = getPageSize();
      const needsPaging = isRotateEnabled() && ps > 0 && list.length > ps;
      if (offset >= list.length) offset = 0;
      let visible = list;
      if (needsPaging) {
        visible = [];
        for (let i = 0; i < ps; i++) {
          visible.push(list[(offset + i) % list.length]);
        }
      }
      for (const p of visible) {
        if (p.isOverview) {
          grid.appendChild(renderOverviewCard(p.overview, needsPaging && ps === 2 ? "1 1 0" : "1.5"));
          continue;
        }
        const st = Q_STYLE[p.id] || { color: "#94a3b8", logo: "\u25CF" };
        const card = h("div", "q-card" + (p.limits.length >= 4 ? " q-card-compact" : ""));
        card.style.setProperty("--q", st.color);
        card.style.flex = needsPaging && ps === 2 ? "1 1 0" : String(Math.max(1, p.limits.length) + 0.3);
        card.appendChild(h(
          "div",
          "q-head",
          h("span", "q-logo", st.logo),
          h("span", "q-name", p.name),
          h("span", "q-plan", p.plan),
          p.updatedAt ? h("span", "q-upd", fmtDur(Date.now() - p.updatedAt) + " ago") : null
        ));
        const compact = p.limits.length >= 4;
        const rings = h("div", "q-rings" + (compact ? " q-rings-grid" : ""));
        for (const l of p.limits) {
          const pace = paceInfo(l);
          const dial = h("div", "q-dial");
          if (compact) {
            dial.style.width = "86px";
            dial.style.height = "86px";
          }
          if (l.percent >= 95 || l.severity === "critical") dial.style.setProperty("--qc", "#ef4444");
          else if (l.percent >= 80 || l.severity === "warning") dial.style.setProperty("--qc", "#f59e0b");
          dial.innerHTML = ringSvg(l.percent, pace == null ? void 0 : pace.elapsed);
          const pctEl = h("div", "q-pct", String(Math.round(l.percent)), h("small", null, "%"));
          if (compact) pctEl.style.fontSize = "calc(22px * var(--widget-font-scale, 1))";
          dial.appendChild(pctEl);
          rings.appendChild(h(
            "div",
            "q-ring",
            dial,
            h("div", "q-label", quotaText(l.label)),
            p.id === "codex" ? h("div", "q-left", tpv("{n}% left", { n: Math.max(0, Math.round(100 - l.percent)) })) : null,
            h("div", "q-reset", fmtReset(l.resetsAt)),
            pace ? h("div", "q-pace " + pace.cls, pace.text) : null
          ));
        }
        if (!p.limits.length) rings.appendChild(h("div", "q-reset", tp("No data")));
        card.append(rings);
        if (p.id === "codex" && p.codex) {
          const c = p.codex;
          const details = h("div", "q-details");
          if (c.model) details.append(h("div", "q-detail", h("span", null, tp("Latest local session")), h("strong", null, c.model + (c.effort ? ` \xB7 ${c.effort}` : ""))));
          if (c.totalTokens != null) details.append(h("div", "q-detail", h("span", null, tp("Session tokens")), h("strong", null, tokens(c.totalTokens))));
          if (c.totalInput != null || c.totalOutput != null) details.append(h("div", "q-detail q-breakdown", tpv("In {in} \xB7 Out {out} \xB7 Cached {cached} \xB7 Reasoning {reasoning}", { in: tokens(c.totalInput), out: tokens(c.totalOutput), cached: tokens(c.totalCached), reasoning: tokens(c.totalReasoning) })));
          if (c.lastInput != null && c.contextWindow) details.append(h("div", "q-detail q-breakdown", tpv("Last input {n} / {max} context window", { n: tokens(c.lastInput), max: tokens(c.contextWindow) })));
          if (details.childNodes.length) card.append(details);
        }
        card.append(h("div", "q-foot", h("span", ((_a = p.extra) == null ? void 0 : _a.startsWith("Limit reached")) ? "q-alert" : null, quotaText(p.extra) || ""), p.error ? h("span", "q-err", p.error) : h("span")));
        grid.appendChild(card);
      }
      if (needsPaging) {
        const dots = h("div", "q-dots");
        for (let i = 0; i < list.length; i++) {
          const dot = h("span", "q-dot" + (i === offset ? " active" : ""));
          dot.onclick = (e) => {
            e.stopPropagation();
            offset = i;
            lastRotate = Date.now();
            render();
            haptic();
          };
          dots.appendChild(dot);
        }
        grid.appendChild(dots);
      }
    };
    grid.onclick = () => {
      const ps = getPageSize();
      const list = getItems();
      if (ps > 0 && list.length > ps) {
        offset = (offset + 1) % list.length;
        lastRotate = Date.now();
        render();
        haptic();
      }
    };
    const isStackPaused = () => {
      var _a;
      return ((_a = box.closest(".w-stack")) == null ? void 0 : _a.dataset.stackPaused) === "1";
    };
    return {
      /**
       * Updates quota display and advances paged provider rotation on ticks.
       */
      update(kind) {
        if (kind === "tick") {
          const sec = getRotateInterval();
          if (isStackPaused()) {
            lastRotate = Date.now();
          } else if (sec > 0 && Date.now() - lastRotate >= sec * 1e3) {
            const ps = getPageSize();
            const list = getItems();
            if (ps > 0 && list.length > ps) {
              offset = (offset + 1) % list.length;
              lastRotate = Date.now();
              render();
            }
          }
          if (Date.now() - last > 3e4) {
            last = Date.now();
            render();
          }
          return;
        }
        last = Date.now();
        render();
      }
    };
  }
};
W.codexbar = W.quotas;
W.sessions = {
  needs: ["work", "tick"],
  create(box) {
    const sum = h("span", "w-sum");
    const list = h("div", "s-list", h("div", "empty", t("sess.waitingData")));
    box.append(h("div", "w-head", h("span", "s-label", t("w.sessions")), sum), list);
    box.style.setProperty("--c", "#d97757");
    const tokens = (n) => n == null ? "\u2014" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(n);
    const statusText = (s) => s.status === "busy" ? t("sess.working") : s.status === "waiting" ? t("sess.waiting") : s.status === "shell" ? t("sess.shell") : s.outcome === "completed" ? t("sess.completed") : s.outcome === "failed" ? t("sess.failed") : s.outcome === "aborted" ? t("sess.aborted") : t("sess.idle");
    const toolIcon = (tool) => tool === "claude" ? "\u2733" : tool === "codex" ? "\u25CE" : tool === "cursor" ? "\u25C6" : tool === "opencode" ? "\u25C8" : tool === "antigravity" ? Q_STYLE.antigravity.logo : "\u25CE";
    const toolTitle = (tool) => tool === "claude" ? "Claude Code" : tool === "codex" ? "Codex" : tool === "cursor" ? "Cursor" : tool === "opencode" ? "OpenCode" : tool === "antigravity" ? "Antigravity" : "Codex";
    const ageText = (since) => Date.now() - since < 6e4 ? "just now" : shortDur(Date.now() - since) + " ago";
    const titleOf = (s) => s.title || s.project || s.name;
    const folderOf = (s) => s.title ? s.project : "";
    const conversationSection = (panel, s) => {
      const box2 = h("div", "session-conv");
      panel.append(box2);
      let data = null, expanded = false, gone = false, asked = 0, applied = 0;
      let labels = [];
      const stepAge = (st) => st.running ? st.at ? "running " + shortDur(Date.now() - st.at) : "running" : st.at ? ageText(st.at) : "";
      const refreshLabels = () => {
        for (const [el, st] of labels) el.textContent = stepAge(st);
      };
      const toolName = (n) => n.startsWith("mcp__") ? n.slice(5).replace(/__/g, " \u203A ") : n;
      const clip = (text, n) => text.length > n ? text.slice(0, n) + "\u2026" : text;
      const message = (m, full) => h(
        "div",
        "conv-msg " + m.role,
        h("span", "conv-who", m.role === "user" ? tp("You") : "Claude"),
        h("div", full ? "conv-text" : "conv-text clamp", full ? m.text : clip(m.text, 500))
      );
      const render = () => {
        const prevList = box2.querySelector(".conv-list");
        const top = prevList ? prevList.scrollTop : null;
        labels = [];
        if (!data.enabled) {
          box2.replaceChildren(h("p", "session-note", tp("The conversation is off. Turn it on in Settings \u203A Claude Code \u203A Show the conversation on the phone.")));
          return;
        }
        const messages = data.messages || [], steps = data.steps || [];
        const kids = [];
        if (steps.length) {
          kids.push(h("div", "conv-h", tp("Recent steps")));
          for (const st of [...steps].reverse().slice(0, 6)) {
            const age = h("span", "cs-a", stepAge(st));
            labels.push([age, st]);
            kids.push(h("div", "conv-step" + (st.running ? " on" : ""), h("span", "cs-t", toolName(st.tool)), h("span", "cs-d", st.detail || ""), age));
          }
        }
        if (!messages.length) kids.push(h("p", "session-note", tp("No messages yet.")));
        else if (expanded) {
          kids.push(h("div", "conv-h", tp("Conversation")), h("div", "conv-list", messages.map((m) => message(m, true))));
        } else {
          const lastOf = (role) => [...messages].reverse().find((m) => m.role === role);
          kids.push(h("div", "conv-h", tp("Last exchange")));
          for (const m of [lastOf("user"), lastOf("assistant")]) if (m) kids.push(message(m, false));
        }
        if (messages.length) {
          const toggle = h("button", "conv-toggle", expanded ? "Hide the conversation" : `Show the conversation (${messages.length})`);
          toggle.type = "button";
          toggle.addEventListener("click", () => {
            haptic();
            expanded = !expanded;
            render();
          });
          kids.push(toggle);
        }
        box2.replaceChildren(...kids);
        const list2 = box2.querySelector(".conv-list");
        if (list2) list2.scrollTop = top != null ? top : list2.scrollHeight;
      };
      const load = async () => {
        const mine = ++asked;
        try {
          const d = await api("/work/conversation?id=" + encodeURIComponent(s.id), "GET", 5e3);
          if (gone || mine < applied) return;
          applied = mine;
          if (JSON.stringify(d) !== JSON.stringify(data)) {
            data = d;
            render();
          } else refreshLabels();
        } catch (_) {
          if (!gone && !data) box2.replaceChildren(h("p", "session-note", tp("Could not read the conversation.")));
        }
      };
      load();
      const timer = setInterval(load, 3e3);
      return () => {
        gone = true;
        clearInterval(timer);
      };
    };
    const openDetails = (s) => {
      haptic();
      const backdrop = h("div", "session-backdrop");
      const panel = h("div", "session-panel");
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      const title = h("h2", null, titleOf(s));
      const close = h("button", "session-close", icon("x"));
      close.setAttribute("aria-label", tp("Close session details"));
      let stopConversation = () => {
      };
      const onKey = (e) => {
        if (e.key === "Escape") dismiss();
      };
      const dismiss = () => {
        stopConversation();
        backdrop.remove();
        document.removeEventListener("keydown", onKey);
      };
      close.addEventListener("click", dismiss);
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) dismiss();
      });
      panel.append(h("div", "session-panel-head", h("span", null, toolIcon(s.tool) + " " + toolTitle(s.tool)), close), title);
      const rows = [
        ["Folder", folderOf(s) || null],
        ["Status", statusText(s)],
        ["Started", s.startedAt ? ageText(s.startedAt) : null],
        ["Last activity", s.since ? ageText(s.since) : null],
        ["Current turn", s.status === "busy" && s.turnStartedAt ? shortDur(Date.now() - s.turnStartedAt) : null],
        ["Model", s.model],
        ["Reasoning", s.effort],
        ["Session tokens", s.totalTokens != null ? tokens(s.totalTokens) : null],
        ["Input / output", s.inputTokens != null || s.outputTokens != null ? `${tokens(s.inputTokens)} / ${tokens(s.outputTokens)}` : null],
        ["Cached input", s.cachedInputTokens != null ? tokens(s.cachedInputTokens) : null],
        ["Reasoning output", s.reasoningTokens != null ? tokens(s.reasoningTokens) : null],
        ["Last input / context window", s.lastInputTokens != null && s.contextWindow ? `${tokens(s.lastInputTokens)} / ${tokens(s.contextWindow)}` : null],
        ["Recent tool", s.lastTool]
      ];
      panel.append(h("div", "session-grid", rows.filter(([, value]) => value != null).map(([label, value]) => h("div", "session-cell", h("span", null, tp(label)), h("strong", null, value)))));
      if (s.tool === "codex" || s.tool === "antigravity" && s.totalTokens != null) panel.append(h("p", "session-note", tp("Token totals are for this local session, not your account allowance.")));
      if (s.tool === "claude") stopConversation = conversationSection(panel, s);
      backdrop.append(panel);
      document.body.append(backdrop);
      close.focus();
      document.addEventListener("keydown", onKey);
    };
    return {
      update() {
        var _a;
        const sessions = (_a = D.work) == null ? void 0 : _a.sessions;
        if (!sessions) return;
        const counts = { waiting: 0, busy: 0, shell: 0, idle: 0 };
        sessions.forEach((s) => counts[s.status] = (counts[s.status] || 0) + 1);
        sum.textContent = [
          counts.busy + counts.shell ? `${counts.busy + counts.shell} working` : "",
          counts.waiting ? `${counts.waiting} waiting` : "",
          counts.idle ? `${counts.idle} idle` : ""
        ].filter(Boolean).join(" \xB7 ") || t("w.noOpenSessions");
        const sorted = [...sessions].sort((a, b) => {
          var _a2, _b;
          return ((_a2 = S_ORDER[a.status]) != null ? _a2 : 9) - ((_b = S_ORDER[b.status]) != null ? _b : 9) || b.since - a.since;
        });
        const cardMode = sorted.length > 0 && sorted.length <= 2;
        list.classList.toggle("s-cards", cardMode);
        const rows = sorted.length ? sorted.map((s) => {
          if (cardMode) {
            const chips = [];
            const folder = folderOf(s);
            if (folder) chips.push(h("span", "sess-chip", "\u{1F4C1} " + folder));
            const modelStr = [s.model, s.effort].filter(Boolean).join(" \xB7 ");
            if (modelStr) chips.push(h("span", "sess-chip", modelStr));
            if (s.lastTool) chips.push(h("span", "sess-chip", "\u26A1 " + s.lastTool));
            if (s.totalTokens != null) chips.push(h("span", "sess-chip", tokens(s.totalTokens) + " tok"));
            if (s.lastInputTokens != null && s.contextWindow) {
              const pct = Math.min(100, Math.round(s.lastInputTokens / s.contextWindow * 100));
              chips.push(h("span", "sess-chip", `${pct}% ctx`));
            }
            if (s.startedAt) chips.push(h("span", "sess-chip", "\u23F1 " + shortDur(Date.now() - s.startedAt)));
            if (s.waitingFor) chips.push(h("span", "sess-chip warn", s.waitingFor));
            const row = h(
              "button",
              "sess sess-card " + s.status,
              h(
                "div",
                "sess-card-top",
                h("span", "st"),
                h("span", "tl " + s.tool, toolIcon(s.tool)),
                h("span", "sess-tool", toolTitle(s.tool)),
                h("span", "sess-badge " + s.status, statusText(s)),
                h("span", "ds", shortDur(Date.now() - s.since))
              ),
              h("div", "sess-card-title", titleOf(s)),
              chips.length ? h("div", "sess-chips", ...chips) : ""
            );
            row.type = "button";
            row.addEventListener("click", () => openDetails(s));
            return row;
          }
          const row = h(
            "button",
            "sess " + s.status,
            h("span", "st"),
            h("span", "tl " + s.tool, toolIcon(s.tool)),
            h("span", "sess-main", h("span", "nm", titleOf(s)), h("span", "sess-meta", [folderOf(s), [s.model, s.effort].filter(Boolean).join(" \xB7 ") || statusText(s)].filter(Boolean).join(" \xB7 "))),
            h("span", "ds", shortDur(Date.now() - s.since))
          );
          row.type = "button";
          row.addEventListener("click", () => openDetails(s));
          return row;
        }) : [h("div", "empty", t("w.noAiSessions"))];
        list.replaceChildren(...rows);
      }
    };
  }
};
W.processes = {
  needs: ["procs", "state"],
  create(box, { o }) {
    const canKill = o.allowKill !== false;
    const sum = h("span", "p-sum");
    const split = h("div", "p-split", h("div", "empty", t("w.procsWait")));
    box.style.setProperty("--c", "#f472b6");
    box.append(h("div", "p-head", h("span", "s-label", t("w.processes")), sum), split);

    const makeSection = (cls, titleText) => {
      const secHead = h("div", "p-sec-head", h("span", "p-sec-title", titleText), h("span", "p-sec-stat"));
      const listEl = h("div", "p-sec-list");
      const sec = h("div", "p-sec " + cls, secHead, listEl);
      return { sec, stat: secHead.querySelector(".p-sec-stat"), listEl, els: /* @__PURE__ */ new Map() };
    };
    const cpuSec = makeSection("is-cpu", "CPU");
    const ramSec = makeSection("is-ram", "RAM");

    const rowEl = (els, g) => {
      let e = els.get(g.name);
      if (e) return e;
      e = h("div", "proc proc-ring");
      e.innerHTML = '<div class="p-ico"></div><div class="p-info"><div class="p-title"><span class="p-t"></span><span class="p-count"></span><span class="p-lock"></span></div><div class="p-sub"></div></div><div class="p-ring"><svg viewBox="0 0 36 36"><circle class="pr-bg" cx="18" cy="18" r="15"/><circle class="pr-fg" cx="18" cy="18" r="15"/></svg><span class="p-ring-val"></span></div>';
      fillIcon(e.querySelector(".p-ico"), g);
      e.addEventListener("click", () => {
        haptic();
        openSheet(e._g, canKill);
      });
      els.set(g.name, e);
      return e;
    };

    const CIRC = 2 * Math.PI * 15;
    const renderCol = (secObj, items, mode, ramTotalMb) => {
      const keep = new Set(items.map((g) => g.name));
      for (const [n, e] of secObj.els) if (!keep.has(n)) {
        e.remove();
        secObj.els.delete(n);
      }
      for (const g of items) {
        const e = rowEl(secObj.els, g);
        e._g = g;
        e.querySelector(".p-t").textContent = g.title;
        e.querySelector(".p-count").textContent = g.count > 1 ? "\xD7" + g.count : "";
        e.querySelector(".p-lock").replaceChildren(...g.locked ? [emo("\u{1F512}")] : []);
        const pct = mode === "cpu"
          ? Math.max(0, Math.min(100, g.cpu || 0))
          : ramTotalMb > 0 ? Math.max(0, Math.min(100, (g.memMb || 0) / ramTotalMb * 100)) : 0;
        e.querySelector(".p-sub").textContent = mode === "cpu"
          ? fmtMem(g.memMb)
          : `${fmtMem(g.memMb)} \xB7 ${(g.cpu || 0).toFixed(1)}% CPU`;
        const fg = e.querySelector(".pr-fg");
        fg.style.strokeDasharray = CIRC.toFixed(1);
        fg.style.strokeDashoffset = (CIRC * (1 - pct / 100)).toFixed(1);
        e.querySelector(".p-ring-val").textContent = pct >= 10 ? Math.round(pct) + "%" : pct.toFixed(1) + "%";
        secObj.listEl.appendChild(e);
      }
    };

    const render = () => {
      var _a, _b;
      const data = D.procs;
      if (!data) return;
      if (!data.groups.length) {
        sum.textContent = "";
        split.replaceChildren(h("div", "empty", t("w.measuring")));
        return;
      }
      if (!cpuSec.sec.parentNode) split.replaceChildren(cpuSec.sec, ramSec.sec);

      const rows = Math.max(1, Math.floor((box.clientHeight - 82) / 42));
      const cpuList = [...data.groups].sort((a, b) => b.cpu - a.cpu || b.memMb - a.memMb).slice(0, rows);
      const ramList = [...data.groups].sort((a, b) => b.memMb - a.memMb || b.cpu - a.cpu).slice(0, rows);

      const pc = (_a = D.state) == null ? void 0 : _a.pc;
      const cpuPct = pc && pc.cpu != null ? Math.round(pc.cpu) : null;
      const ramTotalMb = pc && pc.ramTotalGb ? pc.ramTotalGb * 1024 : 0;
      const ramPct = pc && pc.ramTotalGb ? Math.round(pc.ramUsedGb / pc.ramTotalGb * 100) : null;

      cpuSec.stat.textContent = cpuPct != null ? `${cpuPct}%` : "";
      ramSec.stat.textContent = ramPct != null && pc.ramUsedGb != null && pc.ramTotalGb != null
        ? `${ramPct}% (${pc.ramUsedGb.toFixed(1)}/${Math.round(pc.ramTotalGb)} GB)`
        : ramPct != null ? `${ramPct}%` : "";

      sum.textContent = box.clientWidth > 380
        ? t("w.procsSummary", { n: data.total, apps: (_b = data.groupCount) != null ? _b : data.groups.length })
        : t("w.procsSummaryShort", { n: data.total });

      renderCol(cpuSec, cpuList, "cpu", ramTotalMb);
      renderCol(ramSec, ramList, "ram", ramTotalMb);
    };
    return { update: render };
  }
};
export function applyToggles(root) {
  var _a;
  const t2 = ((_a = D.state) == null ? void 0 : _a.toggles) || {};
  root.querySelectorAll(".key.toggle").forEach((b) => b.classList.toggle("on", t2[b.dataset.id] === true));
  applyCycles(root);
}
function applyCycles(root) {
  var _a;
  const at = ((_a = D.state) == null ? void 0 : _a.cycles) || {}, all = cfg.shortcuts || [];
  root.querySelectorAll(".key.cycle").forEach((b) => {
    const id = b.dataset.id, own = all.find((x) => x.id === id);
    if (!own) return;
    const want = at[id] != null ? all.find((x) => x.id === at[id]) : b.dataset.face ? own : null;
    if (!want || (b.dataset.face || "") === (want.id === id ? "" : want.id)) return;
    setKeyFace(b, want, b._cover === true);
  });
}
W.shortcuts = {
  needs: ["state"],
  create(box, { o }) {
    const all = cfg.shortcuts || [];
    const ids = Array.isArray(o.ids) && o.ids.length ? o.ids : null;
    const list = ids ? ids.map((id) => all.find((s) => s.id === id)).filter(Boolean) : all;
    if (!list.length) {
      box.append(h("div", "empty", all.length ? t("w.shortcutsMissing") : t("w.shortcutsWait")));
      return {};
    }
    const cols = Math.min(8, Math.max(1, o.columns || 4));
    const grid = h("div", "deck-grid", ...list.map(keyButton));
    grid.style.gridTemplateColumns = `repeat(${Math.min(cols, list.length)}, 1fr)`;
    grid.style.gridTemplateRows = `repeat(${Math.ceil(list.length / cols)}, 1fr)`;
    box.append(grid);
    return { update: () => applyToggles(box) };
  }
};
W.button = {
  bare: true,
  needs: ["state"],
  create(box, { o }) {
    const s = (cfg.shortcuts || []).find((x) => x.id === o.id) || (cfg.shortcuts || [])[0];
    box.append(s ? keyButton(s, { cover: o.cover === true, label: o.showLabel !== false }) : h("div", "empty", t("w.pickShortcut")));
    return { update: () => applyToggles(box) };
  }
};
W.worldclock = {
  needs: ["tick"],
  create(box, { o }) {
    const isAnalog = o.analog === true;
    const zones = (Array.isArray(o.zones) && o.zones.length ? o.zones : ["Tallinn=Europe/Tallinn", "Istanbul=Europe/Istanbul", "London=Europe/London", "New York=America/New_York", "Tokyo=Asia/Tokyo"]).map((z) => {
      const i = z.indexOf("=");
      return i > 0 ? [z.slice(0, i).trim(), z.slice(i + 1).trim()] : [z.split("/").pop().replace(/_/g, " "), z.trim()];
    });
    const items = zones.map(([name, tz]) => {
      let fmt = null;
      try {
        fmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
      } catch (_) {
      }
      const s = h("div", "wc-s", fmt ? "" : "unknown zone");
      let t2 = null, hh = null, mh = null, sh = null, dt = null;
      if (isAnalog && fmt) {
        const dial = h("div", "wc-analog lux-dial");
        dial.innerHTML = `<img class="lux-dial-bg" src="/dials/watch-dial.png" alt=""><svg viewBox="0 0 100 100" class="analog lux-hands"><text class="lux-date" x="75.3" y="51.8"></text><line class="hh" x1="50" y1="53" x2="50" y2="29"/><line class="mh" x1="50" y1="55" x2="50" y2="19"/><line class="sh" x1="50" y1="59" x2="50" y2="16"/><circle class="hub" cx="50" cy="50" r="2.4"/></svg>`;
        hh = dial.querySelector(".hh");
        mh = dial.querySelector(".mh");
        sh = dial.querySelector(".sh");
        dt = dial.querySelector(".lux-date");
        return { fmt, hh, mh, sh, dt, s, el: h("div", "wc", h("div", "wc-n", name), dial, s) };
      }
      t2 = h("div", "wc-t", fmt ? "--:--" : "??");
      return { fmt, t: t2, s, el: h("div", "wc", h("div", "wc-n", name), t2, s) };
    });
    const row = h("div", "wc-row" + (isAnalog ? " is-analog" : ""), items.map((i) => i.el));
    box.append(row);
    let shown = -1;
    return {
      update() {
        const minute = Math.floor(Date.now() / 6e4);
        if (!isAnalog && minute === shown) return;
        shown = minute;
        const now = /* @__PURE__ */ new Date();
        const localUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
        row.classList.toggle("vert", box.clientHeight > box.clientWidth * 1.1);
        row.classList.toggle("h12", hour12());
        for (const it of items) {
          if (!it.fmt) continue;
          const p = Object.fromEntries(it.fmt.formatToParts(now).map((x) => [x.type, x.value]));
          const H = +p.hour % 24, M = +p.minute, S = +p.second || 0;
          if (isAnalog) {
            it.hh.setAttribute("transform", `rotate(${H % 12 * 30 + M * 0.5} 50 50)`);
            it.mh.setAttribute("transform", `rotate(${M * 6 + S * 0.1} 50 50)`);
            it.sh.setAttribute("transform", `rotate(${S * 6} 50 50)`);
            if (it.dt) it.dt.textContent = String(+p.day);
            it.s.textContent = fmtClock(H, M);
          } else {
            const [hm, ap] = fmtClock(H, M).split(" ");
            it.t.replaceChildren(hm, ap ? h("span", "wc-ap", " " + ap) : "");
            const zoneUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
            const diffH = Math.round((zoneUtc - localUtc) / 36e4) / 10;
            const dayDiff = Math.round((Date.UTC(+p.year, +p.month - 1, +p.day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
            const day = dayDiff > 0 ? t("time.tomorrow") : dayDiff < 0 ? t("time.yesterday") : t("time.today");
            it.s.textContent = diffH === 0 ? day : `${day}, ${diffH > 0 ? "+" : "\u2212"}${Math.abs(diffH)}h`;
          }
        }
      }
    };
  }
};
W.calendar = {
  needs: ["tick"],
  create(box) {
    let shown = "";
    return {
      update() {
        const now = /* @__PURE__ */ new Date();
        const key = now.toDateString();
        if (key === shown) return;
        shown = key;
        const y = now.getFullYear(), m = now.getMonth();
        const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
        const lead = (first.getDay() + 6) % 7;
        const weekday = new Intl.DateTimeFormat(LOCALE, { weekday: "narrow" });
        const cells = Array.from({ length: 7 }, (_, i) => h("span", "cal-h" + (i > 4 ? " we" : ""), weekday.format(new Date(2024, 0, i + 1))));
        const prevDays = new Date(y, m, 0).getDate();
        for (let i = 0; i < lead; i++) cells.push(h("span", "cal-d out", prevDays - lead + 1 + i));
        for (let d = 1; d <= days; d++) {
          const wd = (lead + d - 1) % 7;
          cells.push(h("span", "cal-d" + (d === now.getDate() ? " today" : "") + (wd > 4 ? " we" : ""), d));
        }
        const total = Math.ceil(cells.length / 7) * 7;
        for (let d = 1; cells.length < total; d++) cells.push(h("span", "cal-d out", d));
        const grid = h("div", "cal", cells);
        grid.style.gridTemplateRows = `auto repeat(${total / 7 - 1}, 1fr)`;
        box.replaceChildren(h(
          "div",
          "w-title",
          now.toLocaleDateString(LOCALE, { month: "long", year: "numeric" }),
          h("span", "w-sub", tp("Week ") + isoWeek(now))
        ), grid);
      }
    };
  }
};
export function isoWeek(d) {
  const t2 = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t2.setUTCDate(t2.getUTCDate() + 4 - (t2.getUTCDay() || 7));
  return Math.ceil(((t2 - Date.UTC(t2.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
export function parsePomodoro(text) {
  const kindOf = (k) => /^l/i.test(k) ? "long" : /^(b|s)/i.test(k) ? "break" : "focus";
  const KIND = "(focus|work|f|short\\s*break|break|b|long\\s*break|long|l)";
  const re = new RegExp(`^(?:${KIND}\\s*(\\d{1,3})\\s*(?:m|min|minutes?)?|(\\d{1,3})\\s*(?:m|min|minutes?)?\\s*${KIND})$`, "i");
  const steps = [];
  for (const raw of String(text || "").split(/[,;\n]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(re);
    const min = m ? +(m[2] || m[3]) : 0;
    if (!m || min < 1 || min > 600) return { steps: null, bad: part };
    steps.push({ kind: kindOf(m[1] || m[4]), ms: min * 6e4 });
    if (steps.length > 48) return { steps: null, bad: "more than 48 steps" };
  }
  return { steps: steps.length ? steps : null, bad: null };
}
W.pomodoro = {
  needs: ["tick"],
  always: true,
  // the alarm goes off on whatever page is showing
  create(box, { o, page, w }) {
    const key = `pomo:${page.id}/${w.id}`;
    const minutes = (v, d, max) => Math.min(max, Math.max(1, +v || d)) * 6e4;
    const focus = { kind: "focus", ms: minutes(o.focus, 25, 180) }, brk = { kind: "break", ms: minutes(o.break, 5, 60) };
    const long = { kind: "long", ms: minutes(o.longBreak, 15, 120) };
    const every = Math.min(12, Math.max(0, Math.floor(+o.longEvery || 0)));
    const rounds = Math.min(99, Math.max(0, Math.floor(+o.rounds || 0)));
    const custom = parsePomodoro(o.sequence);
    let plan = custom.steps;
    if (!plan) {
      plan = [];
      if (!every) plan.push(focus, brk);
      else for (let i = 0; i < every; i++) plan.push(focus, i === every - 1 ? long : brk);
    }
    const sig = plan.map((s) => `${s.kind[0]}${s.ms / 6e4}`).join(" ") + `/${rounds}`;
    const focusTotal = plan.filter((s) => s.kind === "focus").length;
    const today = (/* @__PURE__ */ new Date()).toDateString();
    let st = store.get(key, null);
    if (!st || typeof st !== "object") st = { phase: "focus", endsAt: null, left: plan[0].ms, count: 0, day: today };
    if (st.sig === void 0) {
      st.step = st.phase === "break" && plan.length > 1 ? 1 : 0;
      st.round = 0;
      st.sig = sig;
    } else if (st.sig !== sig) {
      Object.assign(st, { step: 0, round: 0, endsAt: null, left: plan[0].ms, sig });
    }
    if (!(st.step >= 0 && st.step < plan.length)) st.step = 0;
    if (st.day !== today) {
      st.count = 0;
      st.day = today;
    }
    const save = () => {
      st.phase = plan[st.step].kind;
      store.set(key, st);
    };
    save();
    const dial = h("div", "pomo-stage"), time = h("div", "g-val"), phase = h("div", "g-label"), count = h("div", "g-sub");
    const track = h("div", "pomo-track",
      h("div", "pomo-road"),
      h("div", "pomo-fill"),
      h("div", "pomo-finish", "\u{1F3C1}"),
      h("div", "pomo-runner")
    );
    const fillEl = track.querySelector(".pomo-fill");
    const runnerEl = track.querySelector(".pomo-runner");
    runnerEl.innerHTML = '<svg viewBox="0 0 64 64" class="runner-svg" aria-hidden="true">'
      + '<ellipse class="r-shadow" cx="32" cy="60" rx="14" ry="2.6" fill="rgba(0,0,0,0.45)"/>'
      + '<g class="r-all">'
      + '<g class="r-arm2"><path d="M31 22 C26 25 22 25 18 22" fill="none" stroke="#d97757" stroke-width="4.2" stroke-linecap="round"/><circle cx="17.5" cy="21.5" r="2.2" fill="#e8a287"/></g>'
      + '<g class="r-leg2"><path d="M29 36 L22 45 L13 48" fill="none" stroke="#c26345" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M29 36 L23.5 43.5" fill="none" stroke="#1e293b" stroke-width="6.4" stroke-linecap="round"/><path d="M13 48 L9 50.5 L15 51.5 Z" fill="#f8fafc"/></g>'
      + '<path class="r-torso" d="M29 19 C32 18 37 19 38 23 L35 37 C33 38 28 38 27 35 Z" fill="currentColor"/>'
      + '<path d="M27 34 L35.5 34.5 L34.5 40 L26.5 39 Z" fill="#1e293b"/>'
      + '<g class="r-leg1"><path d="M32 37 L41 44 L45 55" fill="none" stroke="#e8a287" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 37 L39.5 43" fill="none" stroke="#1e293b" stroke-width="6.6" stroke-linecap="round"/><path d="M44 55 L52 56.5 L44.5 57.5 Z" fill="#f8fafc"/></g>'
      + '<g class="r-arm1"><path d="M34 22 L41 28 L47 24" fill="none" stroke="#e8a287" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="47.5" cy="23.5" r="2.3" fill="#e8a287"/></g>'
      + '<circle cx="36.5" cy="12" r="5.2" fill="#e8a287"/>'
      + '<path d="M32 10.5 C33 6.5 39.5 6.5 41.5 9.5 C39 9.5 35.5 9.5 32 10.5 Z" fill="#1e293b"/>'
      + '<path d="M32 11.2 L41.4 10.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
      + '</g></svg>';
    const play = labelled(h("button", "pb main", icon("play")), t("w.a.start")), reset = labelled(h("button", "pb", icon("rotate-ccw")), t("w.a.restart")), skip = labelled(h("button", "pb", icon("skip-forward")), t("w.a.skip"));
    dial.append(time, track);
    box.append(dial, phase, count, h("div", "pomo-btns", reset, play, skip));
    const total = () => plan[st.step].ms;
    const remaining = () => st.endsAt ? Math.max(0, st.endsAt - Date.now()) : st.left;
    const advance = (manual) => {
      if (plan[st.step].kind === "focus" && !manual) st.count++;
      st.step++;
      if (st.step >= plan.length) {
        st.step = 0;
        st.round = (st.round || 0) + 1;
      }
      st.left = total();
      const finished = rounds > 0 && st.round >= rounds;
      if (finished) st.round = 0;
      st.endsAt = manual || finished ? null : Date.now() + st.left;
      save();
      return finished;
    };
    const label = () => {
      const s = plan[st.step];
      if (s.kind === "long") return t("w.longBreak");
      if (s.kind === "break") return t("w.break");
      const n = plan.slice(0, st.step + 1).filter((x) => x.kind === "focus").length;
      return focusTotal > 1 ? `${t("w.focus")} ${n}/${focusTotal}` : t("w.focus");
    };
    const render = () => {
      const day = (/* @__PURE__ */ new Date()).toDateString();
      if (st.day !== day) {
        st.count = 0;
        st.day = day;
        save();
      }
      if (st.endsAt && remaining() <= 0) {
        const was = plan[st.step].kind;
        const finished = advance(false);
        buzz(finished ? "0,200,120,200,120,200,120,600" : "0,200,120,200,120,400");
        if (o.sound === true) chime(o.soundVolume, finished);
        const next = plan[st.step].kind;
        toast(finished ? "Sequence finished, well done" : next === "long" ? "Time for a long break" : next === "break" ? "Time for a break" : was === "focus" ? tp("Next focus session") : tp("Back to focus"), "ok", "\u{1F345} Pomodoro", 5);
      }
      const left = remaining();
      const kind = plan[st.step].kind;
      box.classList.toggle("brk", kind !== "focus");
      box.classList.toggle("long", kind === "long");
      box.classList.toggle("run", !!st.endsAt);
      const pct = Math.max(0, Math.min(100, 100 * (1 - left / total())));
      fillEl.style.width = pct.toFixed(2) + "%";
      runnerEl.style.left = pct.toFixed(2) + "%";
      time.textContent = fmtTime(left + 999);
      phase.textContent = label();
      const tomatoes = st.count ? "\u{1F345}".repeat(Math.min(st.count, 6)) + (st.count > 6 ? ` \xD7${st.count}` : "") : t("w.noSessionsToday");
      count.replaceChildren(rich(custom.bad ? `Sequence not understood: "${custom.bad}"` : rounds > 1 ? `Round ${(st.round || 0) + 1}/${rounds} \xB7 ${tomatoes}` : tomatoes));
      if (st.count && !custom.bad) count.append(h("span", "sr-only", " " + t("w.a.sessionsToday", { n: st.count })));
      play.replaceChildren(icon(st.endsAt ? "pause" : "play"));
      labelled(play, t(st.endsAt ? "w.a.pause" : "w.a.start"));
    };
    play.addEventListener("click", () => {
      haptic();
      if (st.endsAt && remaining() <= 0) {
        render();
        if (!st.endsAt) return;
      }
      if (st.endsAt) {
        st.left = remaining();
        st.endsAt = null;
      } else st.endsAt = Date.now() + st.left;
      save();
      render();
    });
    reset.addEventListener("click", () => {
      haptic();
      if (!st.endsAt && st.left === total()) {
        st.step = 0;
        st.round = 0;
      }
      st.endsAt = null;
      st.left = total();
      save();
      render();
    });
    skip.addEventListener("click", () => {
      haptic();
      advance(true);
      render();
    });
    return { update: render };
  }
};
W.countdown = {
  needs: ["tick"],
  create(box, { o }) {
    const m = String(o.target || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    let target = NaN;
    if (m) {
      const [, year, month, day, hour = "0", minute = "0", second = "0"] = m;
      const date = /* @__PURE__ */ new Date(0);
      date.setFullYear(+year, +month - 1, +day);
      date.setHours(+hour, +minute, +second, 0);
      if (date.getFullYear() === +year && date.getMonth() === +month - 1 && date.getDate() === +day && +hour < 24 && +minute < 60 && +second < 60) {
        target = date.getTime();
      }
    }
    const big = h("div", "cd-v"), sub = h("div", "cd-s");
    box.append(h("div", "cd-l", o.label || tp("Countdown")), big, sub);
    if (Number.isNaN(target)) {
      big.textContent = "\u2014";
      sub.textContent = t("w.setDateFormat");
      return {};
    }
    sub.textContent = new Date(target).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) + ", " + fmtHM(new Date(target));
    return {
      update() {
        let d = target - Date.now();
        const past = d < 0;
        d = Math.abs(d);
        const days = Math.floor(d / 864e5), hrs = Math.floor(d % 864e5 / 36e5), mins = Math.floor(d % 36e5 / 6e4), secs = Math.floor(d % 6e4 / 1e3);
        big.textContent = (past ? "+" : "") + (days ? `${days}d ${hrs}h` : hrs ? `${hrs}h ${pad(mins)}m` : `${mins}:${pad(secs)}`);
        box.classList.toggle("past", past);
      }
    };
  }
};
const NOTE_MAX = 500;
function sanitizeNoteHtml(raw) {
  const tpl = document.createElement("template");
  tpl.innerHTML = String(raw || "");
  const allowedTags = new Set(["DIV", "P", "BR", "SPAN", "B", "STRONG", "I", "EM", "U", "FONT"]);
  const cleanNode = (node) => {
    if (node.nodeType === 3) return document.createTextNode(node.nodeValue || "");
    if (node.nodeType !== 1) return document.createTextNode("");
    const tag = node.tagName.toUpperCase();
    if (!allowedTags.has(tag)) {
      const frag = document.createDocumentFragment();
      for (const ch of Array.from(node.childNodes)) frag.appendChild(cleanNode(ch));
      return frag;
    }
    const el = document.createElement(tag === "FONT" ? "span" : tag.toLowerCase());
    if (tag === "FONT" && node.getAttribute("color")) {
      el.style.color = node.getAttribute("color");
    }
    const st = node.style;
    if (st) {
      if (st.color) el.style.color = st.color;
      if (st.fontSize && /^\d+(\.\d+)?(px|em|rem|%)$/.test(st.fontSize.trim())) el.style.fontSize = st.fontSize.trim();
      if (st.fontWeight) el.style.fontWeight = st.fontWeight;
      if (st.fontStyle) el.style.fontStyle = st.fontStyle;
      if (st.textDecoration) el.style.textDecoration = st.textDecoration;
    }
    for (const ch of Array.from(node.childNodes)) el.appendChild(cleanNode(ch));
    return el;
  };
  const out = document.createElement("div");
  for (const ch of Array.from(tpl.content.childNodes)) out.appendChild(cleanNode(ch));
  return out.innerHTML;
}
W.note = {
  bare: true,
  needs: [],
  create(box, { o, page, w }) {
    const paint = () => {
      var _a;
      const text = String((_a = o.text) != null ? _a : "");
      box.style.setProperty("--n", o.color || "#fbbf24");
      box.style.setProperty("--nf", text.length < 25 ? 15 : text.length < 70 ? 10.5 : text.length < 160 ? 8 : 6.5);
      const el = h("div", "note-t");
      const fs = Number(o.fontSize);
      if (fs > 0) el.style.fontSize = Math.min(96, Math.max(10, fs)) + "px";
      if (o.richHtml && String(o.richHtml).trim()) {
        el.innerHTML = sanitizeNoteHtml(o.richHtml);
      } else {
        el.textContent = text;
      }
      box.replaceChildren(el);
    };
    paint();
    if (PREVIEW || String(w.id).includes(":")) return {};
    box.addEventListener("click", () => {
      var _a;
      if (!$("overview").hidden) return;
      haptic();
      const wrap = h("div", "note-edit");
      wrap.onclick = (e) => {
        if (e.target === wrap) wrap.remove();
      };
      const card = h("div", "note-card");
      const ta = document.createElement("textarea");
      ta.className = "note-ta";
      ta.value = String((_a = o.text) != null ? _a : "");
      let opened = cfgVersion;
      let unsure = null;
      ta.maxLength = NOTE_MAX;
      ta.rows = 6;
      const row = h("div", "note-actions");
      const cancel = h("button", "btn sm", t("w.note.cancel"));
      cancel.onclick = () => wrap.remove();
      const save = h("button", "btn primary sm", t("w.note.save"));
      save.onclick = async () => {
        var _a2, _b, _c, _d, _e, _f, _g;
        const submitted = ta.value;
        save.disabled = true;
        ta.disabled = true;
        try {
          const path = "/widget/" + encodeURIComponent(page.id) + "/" + encodeURIComponent(w.id) + "/note?text=" + encodeURIComponent(submitted) + "&version=" + encodeURIComponent(opened != null ? opened : "");
          const mark = configMark();
          const result = await api(path, "POST", 8e3);
          o.text = submitted;
          if (!configReadSince(mark)) {
            const saved = (_b = (_a2 = (cfg.pages || []).find((p) => p.id === page.id)) == null ? void 0 : _a2.widgets) == null ? void 0 : _b.find((x) => x.id === w.id);
            if (saved) {
              saved.options = { ...saved.options || {}, text: submitted };
              store.set("cfg", cfg);
            }
            localWriteStored(result == null ? void 0 : result.version);
          }
          paint();
          if (!box.isConnected) buildLayout();
          wrap.remove();
        } catch (error) {
          if ((error == null ? void 0 : error.status) === 409) {
            if (unsure != null) {
              const earlier = unsure;
              unsure = null;
              const current = await api("/config").catch(() => null);
              if (!wrap.isConnected) return;
              const now = (_g = (_f = (_e = (_d = (((_c = current == null ? void 0 : current.config) == null ? void 0 : _c.pages) || []).find((p) => p.id === page.id)) == null ? void 0 : _d.widgets) == null ? void 0 : _e.find((x) => x.id === w.id)) == null ? void 0 : _f.options) == null ? void 0 : _g.text;
              if (now === earlier && (current == null ? void 0 : current.version) != null) {
                opened = current.version;
                return save.onclick();
              }
            }
            wrap.remove();
            toast(t("w.note.changed"));
            return;
          }
          if ((error == null ? void 0 : error.status) == null) unsure = submitted;
          save.disabled = false;
          ta.disabled = false;
          toast(t("w.note.failed"));
        }
      };
      row.append(cancel, save);
      card.append(ta, row);
      wrap.append(card);
      document.body.append(wrap);
      ta.focus();
    });
    return {};
  }
};
W.command = {
  needs: ["tick"],
  create(box, { o, page, w }) {
    const out = h("div", "cmd-o", "\u2026"), foot = h("div", "cmd-f", "");
    box.append(h("div", "w-title", o.title || en("Command")), out, foot);
    let last = 0, busy = false, res = null;
    const load = async (force) => {
      var _a;
      if (busy) return;
      busy = true;
      try {
        res = await api(`/widget/${encodeURIComponent(page.id)}/${encodeURIComponent(w.id)}${force ? "?force=true" : ""}`, "GET", 4e3);
        const text = (_a = res.output) != null ? _a : "";
        out.textContent = text || (res.running ? t("w.running") : t("w.noOutput"));
        const short = text.length <= 14 && !text.includes("\n");
        out.classList.toggle("big", short);
        box.classList.toggle("bad", res.ok === false);
      } catch (_) {
        if (!res) out.textContent = online ? t("w.unavailable") : "\u2014";
      }
      busy = false;
    };
    box.addEventListener("click", () => {
      haptic();
      last = Date.now();
      load(true).then(() => setTimeout(() => load(false), 1500));
    });
    return {
      update() {
        if (res == null ? void 0 : res.at) foot.textContent = (res.running ? "refreshing \xB7 " : "") + ago(res.at) + (res.durationMs ? ` \xB7 ${Math.round(res.durationMs)} ms` : "");
        if (!online || Date.now() - last < ((res == null ? void 0 : res.running) || !(res == null ? void 0 : res.at) ? 2e3 : 5e3)) return;
        last = Date.now();
        load(false);
      }
    };
  }
};
W.inbox = {
  needs: ["notes", "tick"],
  create(box) {
    const list = h("div", "inbox");
    const clear = h("button", "mini-btn", tp("Clear"));
    clear.addEventListener("click", () => {
      haptic();
      D.notes = [];
      store.set("notes", []);
      emit("notes");
    });
    box.append(h("div", "w-title", en("Notifications"), clear), list);
    let shown = "";
    return {
      update(kind) {
        var _a;
        const key = D.notes.length + ":" + (((_a = D.notes[0]) == null ? void 0 : _a.at) || 0) + ":" + Math.floor(Date.now() / 6e4);
        if (key === shown && kind === "tick") return;
        shown = key;
        list.replaceChildren(...D.notes.length ? D.notes.map((n) => {
          const e = h("div", "ib-i", h("div", "ib-h", h("b", null, n.title || n.text), h("span", null, ago(n.at))), n.title && n.text ? h("div", "ib-t", n.text) : null);
          e.style.setProperty("--lc", LEVEL_COLOR[n.level] || "var(--dim)");
          return e;
        }) : [h("div", "empty", t("w.notifyEmpty"))]);
      }
    };
  }
};
