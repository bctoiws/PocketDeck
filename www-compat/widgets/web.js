import { $, API, PANEL_HEADERS, ago, api, h, haptic, icon, safeFetch, store, t, tick, toast, tp } from "../main.js";
import { W } from "../registry.js";
import { cached, every, fmtNum, lines, pctSpan, sparkLine } from "./helpers.js";
W.hackernews = {
  needs: ["tick"],
  create(box) {
    const list = h("div", "hn-list", h("div", "empty", t("w.loading")));
    box.style.setProperty("--c", "#ff6600");
    box.append(h("div", "w-title", "Hacker News", h("span", "w-sub", "")), list);
    const load = every(15 * 6e4, async () => {
      try {
        const key = "hn";
        let data = store.get("nc:" + key, null);
        if (!data || Date.now() - data.at > 15 * 6e4) {
          const ids = (await cached("hn-ids", "https://hacker-news.firebaseio.com/v0/topstories.json", 15 * 6e4)).slice(0, 15);
          const items = await Promise.all(ids.map((id) => safeFetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).then((r) => r.json()).catch(() => null)));
          data = { at: Date.now(), data: items.filter(Boolean).map((i) => ({ t: i.title, u: i.url, s: i.score, c: i.descendants || 0 })) };
          store.set("nc:" + key, data);
        }
        box.querySelector(".w-sub").textContent = ago(data.at);
        const n = Math.max(1, Math.floor((box.clientHeight - 30) / 33));
        list.replaceChildren(...data.data.slice(0, n).map((s, i) => {
          let host = "";
          try {
            host = s.u ? new URL(s.u).hostname.replace(/^www\./, "") : "news.ycombinator.com";
          } catch (_) {
          }
          return h("div", "hn-i", h("span", "hn-r", i + 1), h("div", "hn-b", h("div", "hn-t", s.t), h("div", "hn-m", `\u25B2 ${s.s} \xB7 ${s.c} comments \xB7 ${host}`)));
        }));
      } catch (_) {
        if (!list.querySelector(".hn-i")) list.replaceChildren(h("div", "empty", t("w.offline")));
        return false;
      }
    });
    return { update: load };
  }
};
const FEEDS_READ = "feeds-read", FEEDS_READ_MAX = 500, FEEDS_SHOWN = 60;
const feedsRead = () => new Set(store.get(FEEDS_READ, []));
const markFeedRead = (id) => {
  const ids = store.get(FEEDS_READ, []).filter((x) => x !== id);
  ids.push(id);
  store.set(FEEDS_READ, ids.slice(-FEEDS_READ_MAX));
};
W.exchange = {
  needs: ["tick"],
  create(box, { o }) {
    const base = (o.base || "EUR").toUpperCase();
    const syms = lines(o.symbols, ["TRY", "USD", "GBP"]).map((s) => s.toUpperCase()).slice(0, 8);
    const list = h("div", "fx-list", h("div", "empty", t("w.loading")));
    box.append(h("div", "w-title", `1 ${base}`, h("span", "w-sub", "")), list);
    const load = every(60 * 6e4, async () => {
      try {
        const from = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
        const d = await cached(`fx:${base}:${syms}`, `https://api.frankfurter.dev/v1/${from}..?base=${base}&symbols=${syms.join(",")}`, 60 * 6e4);
        const days = Object.keys(d.rates || {}).sort();
        if (!days.length) {
          box.querySelector(".w-sub").textContent = "";
          list.replaceChildren(h("div", "empty", t("w.ratesUnavailable")));
          return false;
        }
        box.querySelector(".w-sub").textContent = tp("ECB \xB7 ") + days[days.length - 1];
        list.replaceChildren(...syms.map((s) => {
          const series = days.map((k) => {
            var _a;
            return (_a = d.rates[k]) == null ? void 0 : _a[s];
          }).filter((v) => Number.isFinite(v) && v > 0);
          const last = series[series.length - 1], prev = series[series.length - 2];
          const change = prev === void 0 ? h("span", "chg", "\u2014") : pctSpan((last - prev) / prev * 100);
          const c = h("canvas", "fx-sp");
          const row = h("div", "fx-i", h("b", null, s), h("span", "fx-v", fmtNum(last)), change, c);
          requestAnimationFrame(() => sparkLine(c, series, last >= series[0] ? "#22c55e" : "#ef4444"));
          return row;
        }));
      } catch (_) {
        list.replaceChildren(h("div", "empty", t("w.ratesUnavailable")));
        return false;
      }
    });
    return { update: load };
  }
};
W.crypto = {
  needs: ["tick"],
  create(box, { o }) {
    const coins = lines(o.coins, ["bitcoin", "ethereum", "solana"]).map((s) => s.toLowerCase()).slice(0, 8);
    const cur = (o.currency || "usd").toLowerCase();
    const list = h("div", "fx-list", h("div", "empty", t("w.loading")));
    box.append(h("div", "w-title", tp("Crypto"), h("span", "w-sub", cur.toUpperCase() + " \xB7 24 h \xB7 7 d")), list);
    const load = every(5 * 6e4, async () => {
      try {
        const d = await cached(`cg:${cur}:${coins}`, `https://api.coingecko.com/api/v3/coins/markets?vs_currency=${cur}&ids=${coins.join(",")}&sparkline=true&price_change_percentage=24h`, 5 * 6e4);
        list.replaceChildren(...d.map((c) => {
          var _a, _b;
          const cv = h("canvas", "fx-sp");
          const series = ((_a = c.sparkline_in_7d) == null ? void 0 : _a.price) || [];
          requestAnimationFrame(() => {
            var _a2;
            return sparkLine(cv, series, ((_a2 = c.price_change_percentage_24h) != null ? _a2 : 0) >= 0 ? "#22c55e" : "#ef4444");
          });
          return h("div", "fx-i", h("b", null, (c.symbol || "").toUpperCase()), h("span", "fx-v", fmtNum(c.current_price)), pctSpan((_b = c.price_change_percentage_24h) != null ? _b : 0), cv);
        }));
      } catch (_) {
        list.replaceChildren(h("div", "empty", t("w.pricesUnavailable")));
        return false;
      }
    });
    return { update: load };
  }
};
W.image = {
  needs: ["tick"],
  create(box, { o }) {
    const url = String(o.url || "");
    const img = h("img", "im-img");
    img.alt = "";
    img.style.objectFit = o.fit === "contain" ? "contain" : "cover";
    box.append(img);
    if (o.caption) box.append(h("div", "im-cap", o.caption));
    if (!/^https?:\/\//i.test(url)) {
      box.replaceChildren(h("div", "empty", t("w.setImageUrl")));
      return {};
    }
    img.onerror = () => box.classList.add("err");
    img.onload = () => box.classList.remove("err");
    const mins = Number(o.minutes) || 0;
    const load = every(mins > 0 ? mins * 6e4 : 1e12, () => {
      img.src = mins > 0 ? url + (url.includes("?") ? "&" : "?") + "_t=" + Date.now() : url;
    });
    return { update: load };
  }
};
