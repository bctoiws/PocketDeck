import { $, LOCALE, buzz, fmtTime, h, en, haptic, icon, labelled, pad, r1, rich, store, t, tick, toast, tp } from "../main.js";
import { W } from "../registry.js";
import { dialEl, lines } from "./helpers.js";
const tr = (...args) => t(...args);
W.analog = {
  bare: true,
  needs: ["tick"],
  create(box, { o }) {
    const showSec = o.seconds !== false;
    let fmt = null;
    if (o.zone) {
      try {
        fmt = new Intl.DateTimeFormat("en-GB", { timeZone: o.zone, day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" });
      } catch (_) {
      }
    }
    const dialWrap = h("div", "analog lux-dial");
    dialWrap.innerHTML = `<img class="lux-dial-bg" src="/dials/watch-dial.png" alt=""><svg viewBox="0 0 100 100" class="analog lux-hands"><text class="lux-date" x="75.3" y="51.8"></text><line class="hh" x1="50" y1="53" x2="50" y2="29"/><line class="mh" x1="50" y1="55" x2="50" y2="19"/>` + (showSec ? '<line class="sh" x1="50" y1="59" x2="50" y2="16"/>' : "") + '<circle class="hub" cx="50" cy="50" r="2.4"/></svg>';
    box.replaceChildren(dialWrap);
    if (o.label) box.append(h("div", "an-l", o.label));
    const [hh, mh, sh, dt] = [".hh", ".mh", ".sh", ".lux-date"].map((s) => box.querySelector(s));
    return {
      update() {
        let H, M, S, D2;
        if (fmt) {
          const p = Object.fromEntries(fmt.formatToParts(/* @__PURE__ */ new Date()).map((x) => [x.type, +x.value]));
          [H, M, S, D2] = [p.hour, p.minute, p.second, p.day];
        } else {
          const d = /* @__PURE__ */ new Date();
          [H, M, S, D2] = [d.getHours(), d.getMinutes(), d.getSeconds(), d.getDate()];
        }
        hh.setAttribute("transform", `rotate(${H % 12 * 30 + M * 0.5} 50 50)`);
        mh.setAttribute("transform", `rotate(${M * 6 + S * 0.1} 50 50)`);
        sh == null ? void 0 : sh.setAttribute("transform", `rotate(${S * 6} 50 50)`);
        if (dt) dt.textContent = String(D2);
      }
    };
  }
};
W["timer-stopwatch"] = {
  needs: ["fast"],
  always: true,
  create(box, { o, page, w }) {
    const key = `ts:${page.id}/${w.id}`;
    const presets = lines(o.presets, ["1", "3", "5", "10", "15", "25"]).map(Number).filter((n) => n > 0 && Number.isFinite(n * 6e4)).slice(0, 8);
    let st = store.get(key, null) || {
      mode: o.mode === "stopwatch" ? "stopwatch" : "countdown",
      endsAt: null, left: 0, total: 0,
      swStart: null, swAcc: 0, laps: []
    };
    if (!st.mode) st.mode = o.mode === "stopwatch" ? "stopwatch" : "countdown";
    const save = () => store.set(key, st);

    const btnCd = h("button", "ts-tab", tr("w.ts.countdown"));
    const btnSw = h("button", "ts-tab", tr("w.ts.stopwatch"));
    btnCd.type = btnSw.type = "button";
    const head = h("div", "ts-tabs", btnCd, btnSw);
    const valEl = h("div", "ts-val");
    const barFill = h("i");
    const barTrack = h("div", "ts-track", barFill);
    const bodyEl = h("div", "ts-body");
    box.append(head, valEl, barTrack, bodyEl);

    const cdRemaining = () => st.endsAt ? Math.max(0, st.endsAt - Date.now()) : st.left;
    const swElapsed = () => st.swAcc + (st.swStart ? Date.now() - st.swStart : 0);
    const fmtSw = (ms) => {
      const s = Math.floor(ms / 1e3);
      const hh = Math.floor(s / 3600);
      return (hh ? hh + ":" + pad(Math.floor(s % 3600 / 60)) : Math.floor(s / 60)) + ":" + pad(s % 60) + "." + Math.floor(ms % 1e3 / 100);
    };

    function startCountdown(mins) {
      const ms = Math.max(1e3, Math.round(mins * 6e4));
      st.total = ms;
      st.left = ms;
      st.endsAt = Date.now() + ms;
      save();
      renderBody();
      update();
    }

    function renderBody() {
      btnCd.classList.toggle("on", st.mode === "countdown");
      btnSw.classList.toggle("on", st.mode === "stopwatch");
      barTrack.hidden = st.mode !== "countdown";
      if (st.mode === "countdown") {
        if (!st.total) {
          const chips = presets.map((m) => {
            const b = h("button", "chip-btn", m + "m");
            b.type = "button";
            b.addEventListener("click", () => { haptic(); startCountdown(m); });
            return b;
          });
          const customInp = h("input", "ts-custom-in");
          customInp.type = "number";
          customInp.min = "1";
          customInp.max = "999";
          customInp.placeholder = tr("w.ts.customPlaceholder");
          const goBtn = h("button", "chip-btn ts-go", "\u25B6");
          goBtn.type = "button";
          const startCustom = () => {
            const v = Number(customInp.value);
            if (v > 0) { haptic(); startCountdown(v); }
          };
          goBtn.addEventListener("click", startCustom);
          customInp.addEventListener("keydown", (e) => { if (e.key === "Enter") startCustom(); });
          bodyEl.replaceChildren(h("div", "tm-btns", ...chips), h("div", "ts-custom", customInp, goBtn));
        } else {
          const p = labelled(h("button", "pb main", icon(st.endsAt ? "pause" : "play")), tr(st.endsAt ? "w.a.pause" : "w.a.start"));
          const x = labelled(h("button", "pb", icon("x")), tr("w.a.clear"));
          p.type = x.type = "button";
          p.addEventListener("click", () => {
            haptic();
            if (st.endsAt) {
              const left = cdRemaining();
              if (left <= 0) { update(); return; }
              st.left = left;
              st.endsAt = null;
            } else {
              st.endsAt = Date.now() + st.left;
            }
            save();
            renderBody();
          });
          x.addEventListener("click", () => {
            haptic();
            st.endsAt = null; st.left = 0; st.total = 0;
            save();
            renderBody();
            update();
          });
          bodyEl.replaceChildren(h("div", "pomo-btns", x, p));
        }
      } else {
        const a = labelled(h("button", "pb main", icon(st.swStart ? "pause" : "play")), tr(st.swStart ? "w.a.pause" : "w.a.start"));
        const b = labelled(h("button", "pb", icon(st.swStart ? "flag" : "rotate-ccw")), tr(st.swStart ? "w.a.lap" : "w.a.restart"));
        a.type = b.type = "button";
        const laps = h("div", "sw-laps");
        const drawLaps = () => {
          const list = Array.isArray(st.laps) ? st.laps : [];
          laps.replaceChildren(...list.slice(-5).reverse().map((l, i) => h("div", "sw-lap", h("span", null, "#" + (list.length - i)), h("span", null, fmtSw(l)))));
        };
        a.addEventListener("click", () => {
          haptic();
          if (st.swStart) { st.swAcc = swElapsed(); st.swStart = null; }
          else st.swStart = Date.now();
          save();
          renderBody();
        });
        b.addEventListener("click", () => {
          haptic();
          if (st.swStart) {
            st.laps = Array.isArray(st.laps) ? st.laps : [];
            st.laps.push(swElapsed());
          } else {
            st.swStart = null; st.swAcc = 0; st.laps = [];
          }
          save();
          drawLaps();
          update();
        });
        drawLaps();
        bodyEl.replaceChildren(h("div", "pomo-btns", b, a), laps);
      }
    }

    btnCd.addEventListener("click", () => {
      if (st.mode === "countdown") return;
      haptic();
      st.mode = "countdown";
      save();
      renderBody();
      update();
    });
    btnSw.addEventListener("click", () => {
      if (st.mode === "stopwatch") return;
      haptic();
      st.mode = "stopwatch";
      save();
      renderBody();
      update();
    });

    function update() {
      if (st.endsAt && cdRemaining() <= 0) {
        st.endsAt = null; st.left = 0; st.total = 0;
        save();
        if (st.mode === "countdown") renderBody();
        buzz("0,300,150,300,150,600");
        toast(tp("Time is up"), "ok", "\u23F1\uFE0F " + tr("w.ts.countdown"), 6);
      }
      if (st.mode === "countdown") {
        const left = cdRemaining();
        valEl.textContent = st.total ? fmtTime(left + 999) : "00:00";
        barFill.style.width = (st.total ? Math.max(0, Math.min(100, 100 * (left / st.total))) : 0) + "%";
        box.classList.toggle("run", !!st.endsAt);
      } else {
        valEl.textContent = fmtSw(swElapsed());
        box.classList.toggle("run", !!st.swStart);
      }
    }

    renderBody();
    update();
    return { update };
  }
};
W.counter = {
  needs: ["tick"],
  create(box, { o, page, w }) {
    const key = `ct:${page.id}/${w.id}`;
    let st = store.get(key, null) || { n: 0, day: (/* @__PURE__ */ new Date()).toDateString() };
    const step = Number(o.step) || 1;
    const num = h("div", "ct-n"), minus = h("button", "pb", "\u2212"), plus = h("button", "pb main", "+"), reset = h("button", "mini-btn", tp("Reset"));
    box.style.setProperty("--q", o.color || "#a78bfa");
    box.append(h("div", "w-title", o.label || en("Counter"), reset), num, h("div", "pomo-btns", minus, plus));
    const fresh = () => {
      const today = (/* @__PURE__ */ new Date()).toDateString();
      if (o.daily !== false && st.day !== today) {
        st = { n: 0, day: today };
        num.textContent = st.n;
      }
    };
    const set = (n) => {
      st.n = n;
      st.day = (/* @__PURE__ */ new Date()).toDateString();
      store.set(key, st);
      num.textContent = st.n;
    };
    plus.addEventListener("click", () => {
      haptic();
      fresh();
      set(st.n + step);
    });
    minus.addEventListener("click", () => {
      haptic();
      fresh();
      set(st.n - step);
    });
    reset.addEventListener("click", () => {
      haptic();
      set(0);
    });
    fresh();
    num.textContent = st.n;
    return { update: fresh };
  }
};
W.breathe = {
  needs: ["tick"],
  create(box, { o }) {
    const PATTERNS = { box: [["Inhale", 4], ["Hold", 4], ["Exhale", 4], ["Hold", 4]], relax: [["Inhale", 4], ["Hold", 7], ["Exhale", 8]], calm: [["Inhale", 5], ["Exhale", 5]] };
    const phases = PATTERNS[o.pattern] || PATTERNS.box;
    const cycle = phases.reduce((a, p) => a + p[1], 0);
    const ball = h("div", "br-ball"), word = h("div", "br-w", t("w.tapToStart")), count = h("div", "br-c");
    box.append(h("div", "br-stage", ball, h("div", "br-txt", word, count)));
    let start = null, lastPhase = -1;
    box.addEventListener("click", () => {
      haptic();
      start = start ? null : Date.now();
      lastPhase = -1;
      if (!start) {
        ball.style.transition = "transform 1s ease";
        ball.style.transform = "scale(.45)";
        word.textContent = t("w.tapToStart");
        count.textContent = "";
      }
    });
    ball.style.transform = "scale(.45)";
    return {
      update() {
        if (!start) return;
        let t2 = (Date.now() - start) / 1e3 % cycle, i = 0;
        while (t2 >= phases[i][1]) {
          t2 -= phases[i][1];
          i++;
        }
        const [name, secs] = phases[i];
        if (i !== lastPhase) {
          lastPhase = i;
          ball.style.transition = `transform ${secs}s ease-in-out`;
          if (name === "Inhale") ball.style.transform = "scale(1)";
          if (name === "Exhale") ball.style.transform = "scale(.45)";
          word.textContent = name;
        }
        count.textContent = Math.ceil(secs - t2);
      }
    };
  }
};
export const QUOTES = [
  ["The best way out is always through.", "Robert Frost"],
  ["Simplicity is the ultimate sophistication.", "Leonardo da Vinci"],
  ["Well begun is half done.", "Aristotle"],
  ["Premature optimization is the root of all evil.", "Donald Knuth"],
  ["Talk is cheap. Show me the code.", "Linus Torvalds"],
  ["First, solve the problem. Then, write the code.", "John Johnson"],
  ["Programs must be written for people to read.", "Harold Abelson"],
  ["Make it work, make it right, make it fast.", "Kent Beck"],
  ["Deleted code is debugged code.", "Jeff Sickel"],
  ["Waste no more time arguing what a good man should be. Be one.", "Marcus Aurelius"],
  ["What stands in the way becomes the way.", "Marcus Aurelius"],
  ["We suffer more often in imagination than in reality.", "Seneca"],
  ["Luck is what happens when preparation meets opportunity.", "Seneca"],
  ["Do what you can, with what you have, where you are.", "Theodore Roosevelt"],
  ["Nothing in life is to be feared, it is only to be understood.", "Marie Curie"],
  ["Imagination is more important than knowledge.", "Albert Einstein"],
  ["Knowledge is power.", "Francis Bacon"],
  ["Measure twice, cut once.", "Proverb"],
  ["Rome wasn\u2019t built in a day.", "Proverb"],
  ["Drop by drop, a lake is formed.", "Turkish proverb"],
  ["Patience is bitter, but its fruit is sweet.", "Proverb"],
  ["A journey of a thousand miles begins with a single step.", "Laozi"]
];
W.quote = {
  needs: ["tick"],
  create(box, { o }) {
    const custom = lines(o.quotes, []).map((l) => {
      const i = l.lastIndexOf(" \u2014 ");
      return i > 0 ? [l.slice(0, i), l.slice(i + 3)] : [l, ""];
    });
    const list = custom.length ? custom : QUOTES;
    const mins = Math.max(1, Number(o.minutes) || 30);
    const q = h("div", "qt-q"), a = h("div", "qt-a");
    box.append(h("div", "qt-mark", "\u201C"), q, a);
    let offset = 0, shown = -1;
    const pick = () => {
      const idx = (Math.floor(Date.now() / (mins * 6e4)) + offset) % list.length;
      if (idx === shown) return;
      shown = idx;
      q.textContent = list[idx][0];
      a.textContent = list[idx][1] ? "\u2014 " + list[idx][1] : "";
      box.style.setProperty("--qf", list[idx][0].length < 40 ? 1.25 : list[idx][0].length < 80 ? 1 : 0.8);
    };
    box.addEventListener("click", () => {
      haptic();
      offset++;
      pick();
    });
    return { update: pick };
  }
};
W.checklist = {
  needs: ["tick"],
  create(box, { o, page, w }) {
    const items = lines(o.items, ["Water the plants", "Stretch", "Inbox zero"]);
    const key = `cl:${page.id}/${w.id}`;
    const day = () => (/* @__PURE__ */ new Date()).toDateString();
    let st = store.get(key, null) || { day: day(), done: [] };
    const fresh = () => {
      if (o.daily !== false && st.day !== day()) st = { day: day(), done: [] };
    };
    const head = h("span", "w-sub");
    const list = h("div", "cl-list");
    box.append(h("div", "w-title", o.title || t("time.today"), head), list);
    const render = () => {
      fresh();
      const n = items.filter((x) => st.done.includes(x)).length;
      head.textContent = `${n} / ${items.length}`;
      box.classList.toggle("all", n === items.length && n > 0);
      list.replaceChildren(...items.map((it) => {
        const done = st.done.includes(it);
        const row = h("button", "cl-i" + (done ? " done" : ""), h("span", "cl-box", done ? icon("check") : ""), h("span", "cl-t", it));
        row.addEventListener("click", () => {
          haptic();
          fresh();
          st.done = st.done.includes(it) ? st.done.filter((x) => x !== it) : [...st.done, it];
          st.day = day();
          store.set(key, st);
          render();
        });
        return row;
      }));
    };
    let lastDay = day();
    render();
    return { update() {
      if (day() !== lastDay) {
        lastDay = day();
        render();
      }
    } };
  }
};
const NUM_WORDS = ["twelve", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"];
export function timeInWords(d) {
  const total = d.getHours() * 60 + d.getMinutes();
  const r = Math.round(total / 5) * 5;
  const exact = r === total, over = total > r;
  const m = r % 60, hr = Math.floor(r / 60) % 24;
  const hourName = (x) => NUM_WORDS[x % 12];
  const minutes = { 5: "five", 10: "ten", 15: "quarter", 20: "twenty", 25: "twenty-five", 30: "half" };
  let main;
  if (m === 0) main = hr === 0 ? ["midnight"] : hr === 12 ? ["noon"] : [hourName(hr), "o'clock"];
  else if (m <= 30) main = [minutes[m], "past", hourName(hr)];
  else main = [minutes[60 - m], "to", hourName(hr + 1)];
  return { lead: exact ? "it's" : over ? "it's just after" : "it's almost", main };
}
W.wordclock = {
  bare: true,
  needs: ["tick"],
  create(box) {
    const lead = h("div", "wc-lead"), main = h("div", "wc-main"), date = h("div", "wc-date");
    box.append(lead, main, date);
    let shown = "", shownDay = "";
    return {
      update() {
        const now = /* @__PURE__ */ new Date();
        const day = now.toDateString();
        if (day !== shownDay) {
          shownDay = day;
          date.textContent = now.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });
        }
        const t2 = timeInWords(now);
        const k = t2.lead + t2.main.join(" ");
        if (k === shown) return;
        shown = k;
        lead.textContent = t2.lead;
        main.replaceChildren(...t2.main.map((w, i) => h("span", i === t2.main.length - 1 || t2.main.length === 1 ? "hr" : null, w + " ")));
      }
    };
  }
};
