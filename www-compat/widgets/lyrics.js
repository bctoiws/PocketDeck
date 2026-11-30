import { D, h, media, t } from "../main.js";
import { W } from "../registry.js";

export function parseLrc(text) {
  const lines = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const lead = raw.match(/^\s*(?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+/);
    if (!lead) continue;
    const stamps = [...lead[0].matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    const words = raw.slice(lead[0].length).trim();
    for (const m of stamps) {
      lines.push({ ms: Math.round((+m[1] * 60 + parseFloat(m[2].replace(":", "."))) * 1e3), text: words });
    }
  }
  return lines.sort((a, b) => a.ms - b.ms);
}

export function lyricAt(lines, ms) {
  let lo = 0, hi = lines.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].ms <= ms) {
      at = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return at;
}

W["lyric-song"] = {
  needs: ["state", "fast"],
  create(box, { o }) {
    const list = h("div", "ls-list");
    const status = h("div", "empty");
    box.append(list);

    const offset = Math.max(-5e3, Math.min(5e3, Number(o.offset) || 0));
    const syncOn = o.sync !== false;

    let trackKey = "";
    let lines = [];
    let rows = [];
    let activeIdx = -1;
    let reqId = 0;

    function showMsg(msg) {
      rows = [];
      activeIdx = -1;
      status.textContent = msg;
      list.replaceChildren(status);
    }

    function renderLyrics(data) {
      if (!data || !data.found) {
        showMsg(t("w.lyricSong.notFound"));
        return;
      }
      lines = data.synced ? parseLrc(data.synced) : [];
      if (lines.length && syncOn) {
        rows = lines.map((ln) => h("div", "ls-line" + (ln.text ? "" : " gap"), ln.text || " "));
        activeIdx = -1;
        list.replaceChildren(...rows);
        follow();
      } else {
        const raw = data.plain || lines.map((x) => x.text).join("\n");
        const plainLines = String(raw || "").split(/\r?\n/);
        rows = plainLines.map((ln) => h("div", "ls-line ls-plain" + (ln.trim() ? "" : " gap"), ln.trim() || " "));
        activeIdx = -1;
        list.replaceChildren(...rows);
      }
    }

    function follow() {
      if (!syncOn || !lines.length || !rows.length) return;
      const m = D.state && D.state.media;
      const dur = Number((m && m.durMs) || (media && media.durMs) || 0);
      if (dur <= 0) return;
      const pos = Number((media && media.posMs != null ? media.posMs : m && m.posMs) || 0) + offset;
      const idx = lyricAt(lines, pos);
      if (idx === activeIdx) return;
      if (activeIdx >= 0 && rows[activeIdx]) rows[activeIdx].classList.remove("is-on");
      activeIdx = idx;
      if (idx >= 0 && rows[idx]) {
        rows[idx].classList.add("is-on");
        try {
          rows[idx].scrollIntoView({ block: "center", behavior: "smooth" });
        } catch (_) {
          rows[idx].scrollIntoView(false);
        }
      }
    }

    function update(kind) {
      const m = D.state && D.state.media;
      const title = m && m.title ? String(m.title).trim() : "";
      const artist = m && m.artist ? String(m.artist).trim() : "";
      const durMs = m && m.durMs ? Number(m.durMs) : 0;
      const nextKey = title ? `${title}||${artist}` : "";

      if (nextKey !== trackKey) {
        trackKey = nextKey;
        lines = [];
        if (!title) {
          showMsg(t("w.lyricSong.empty"));
          return;
        }
        const cur = ++reqId;
        showMsg(t("w.lyricSong.loading"));
        fetch("/api/lyrics-search?title=" + encodeURIComponent(title) + "&artist=" + encodeURIComponent(artist) + "&durMs=" + durMs, { cache: "no-store" })
          .then((r) => r.json())
          .then((data) => {
            if (cur !== reqId) return;
            renderLyrics(data);
          })
          .catch(() => {
            if (cur !== reqId) return;
            showMsg(t("w.lyricSong.notFound"));
          });
        return;
      }

      if (kind === "fast" || kind === "state") {
        follow();
      }
    }

    update("state");
    return { update };
  }
};
