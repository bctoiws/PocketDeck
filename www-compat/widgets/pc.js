import { $, API, D, curPage, pages, PANEL_HEADERS, PREVIEW, LOCALE, Q_STYLE, api, bridge, cfg, cfgVersion, configMark, configReadSince, localWriteStored, loadConfig, color, cssVar, rulesPaused, toggleRulesPause, fillIcon, fmtDur, fmtHM, fmtMem, gotoPageRef, gpuMem, gpusOf, h, en, haptic, icon, openSheet, paceInfo, pad, pairedPcs, quotaProviders, r1, shortDur, shortGpu, store, switchPc, t, tick, toast, transport, emo, labelled, rich, tp, tpv, quotaText } from "../main.js";
import { W } from "../registry.js";
import { canKillAnywhere, dialEl, every } from "./helpers.js";
export const HTML_PRELUDE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><style>:root{color-scheme:dark}html,body{margin:0;height:100%;background:transparent;color:#eef2f6;font-family:Roboto,"Segoe UI",system-ui,sans-serif;overflow:hidden}</style>
<script>(function(){var subs={},data={};window.phonebox={data:data,
on:function(k,f){(subs[k]=subs[k]||[]).push(f);if(data[k]!==undefined)try{f(data[k])}catch(e){console.error(e)}},
run:function(id){parent.postMessage({phonebox:'run',id:String(id)},'*')},
goto:function(p){parent.postMessage({phonebox:'goto',page:p},'*')}};
addEventListener('message',function(e){var m=e.data;if(!m||m.phonebox!=='data')return;data[m.kind]=m.value;(subs[m.kind]||[]).forEach(function(f){try{f(m.value)}catch(err){console.error(err)}})});})();<\/script>`;
export const HTML_KINDS = ["state", "push", "weather", "work", "quotas"];
W.html = {
  needs: HTML_KINDS,
  create(box, { o }) {
    if (o.transparent) box.classList.add("bare-html");
    const frame = h("iframe", "html-frame");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.srcdoc = HTML_PRELUDE + (o.html || "");
    box.append(frame);
    const send = (kind) => {
      var _a;
      if (D[kind] != null) try {
        (_a = frame.contentWindow) == null ? void 0 : _a.postMessage({ phonebox: "data", kind, value: D[kind] }, "*");
      } catch (_) {
      }
    };
    frame.addEventListener("load", () => HTML_KINDS.forEach(send));
    const onMsg = (e) => {
      if (e.source !== frame.contentWindow || !e.data) return;
      if (e.data.phonebox === "run" && (cfg.shortcuts || []).some((s) => s.id === e.data.id)) {
        haptic();
        api("/run/" + encodeURIComponent(e.data.id), "POST", 5e3).catch(() => toast(t("panel.pcNoAnswer"), "err"));
      }
      if (e.data.phonebox === "goto") gotoPageRef(e.data.page);
    };
    window.addEventListener("message", onMsg);
    return {
      update(kind) {
        if (HTML_KINDS.includes(kind)) send(kind);
      },
      destroy() {
        window.removeEventListener("message", onMsg);
      }
    };
  }
};
export const BAT_ICONS = { headphones: "\u{1F3A7}", mouse: "\u{1F5B1}\uFE0F", keyboard: "\u2328\uFE0F", controller: "\u{1F3AE}", laptop: "\u{1F4BB}", pen: "\u{1F58A}\uFE0F", phone: "\u{1F4F1}", other: "\u{1F50B}" };
W.obs = {
  needs: ["tick"],
  create(box, { o }) {
    let data = null, lastKey = "", fetchedAt = 0, busy = null;
    const load = async () => {
      try {
        data = await api("/obs");
        fetchedAt = Date.now();
      } catch (_) {
      }
    };
    const dur = (ms) => {
      const s = Math.floor(ms / 1e3);
      return (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
    };
    const act = async (action, scene) => {
      haptic();
      busy = action + (scene || "");
      render(true);
      try {
        const r = await fetch(`${API}/obs/${action}` + (scene ? "?scene=" + encodeURIComponent(scene) : ""), { method: "POST", cache: "no-store", headers: PANEL_HEADERS });
        if (!r.ok) toast((await r.json().catch(() => ({}))).error || tp("OBS did not do it"), "err");
      } catch (_) {
        toast(t("panel.pcNoAnswer"), "err");
      }
      setTimeout(async () => {
        await load();
        busy = null;
        render(true);
      }, 600);
    };
    const render = (force = false) => {
      const s = data == null ? void 0 : data.snapshot;
      const since = Date.now() - fetchedAt;
      const key = JSON.stringify([data, busy, Math.floor(Date.now() / 1e3), box.clientHeight]);
      if (!force && key === lastKey) return;
      lastKey = key;
      if (!data) {
        box.replaceChildren(h("div", "empty", t("w.loading")));
        return;
      }
      if (!data.enabled) {
        box.replaceChildren(h("div", "w-title", en("OBS")), h("div", "empty", tp("Turn on OBS in Settings \u203A General")));
        return;
      }
      if (!s.connected) {
        box.replaceChildren(h("div", "w-title", en("OBS")), h("div", "empty", s.error || t("panel.connecting")));
        return;
      }
      const ctl = data.control;
      const pill = (on, label, cls, time, action) => {
        const el = h("div", "obs-pill " + cls + (on ? " on" : "") + (ctl ? " can" : "") + (busy === action ? " busy" : ""), h("span", "obs-led"), h("b", null, label), h("span", "obs-time", on ? dur(time + since) : "off"));
        if (ctl) el.addEventListener("click", () => act(action));
        return el;
      };
      const recLabel = s.recordPaused ? tp("PAUSED") : "REC";
      const kids = [
        h("div", "obs-top", pill(s.streaming, "LIVE", "live", s.streamMs, "stream"), pill(s.recording, recLabel, "rec", s.recordPaused ? s.recordMs - since : s.recordMs, "record")),
        h(
          "div",
          "obs-scene",
          h("span", null, tp("Scene")),
          h("b", null, s.scene || "\u2014"),
          s.micMuted != null ? h("span", "obs-mic" + (s.micMuted ? " muted" : ""), emo(s.micMuted ? "\u{1F507}" : "\u{1F399}\uFE0F")) : null
        )
      ];
      if (o.scenes !== false && s.scenes.length) {
        kids.push(h("div", "obs-scenes", ...s.scenes.map((name) => {
          const b = h("button", "obs-sc" + (name === s.scene ? " cur" : "") + (busy === "scene" + name ? " busy" : ""), name);
          if (ctl && name !== s.scene) b.addEventListener("click", () => act("scene", name));
          return b;
        })));
      }
      box.replaceChildren(...kids);
      const mic = box.querySelector(".obs-mic");
      if (mic && ctl) mic.addEventListener("click", (e) => {
        e.stopPropagation();
        act("mic");
      });
    };
    const tick2 = every(2e3, async () => {
      await load();
      render();
    });
    return { update: () => {
      tick2();
      render();
    } };
  }
};
W.discord = {
  needs: ["tick", "fast"],
  create(box, { o, page, w }) {
    let data = null, lastKey = "", busy = null;
    const open = /* @__PURE__ */ new Set();
    let editing = false;
    const canEdit = !PREVIEW && !!w && !String(w.id).includes(":") && !!(page == null ? void 0 : page.id);
    const favs = (key) => Array.isArray(o[key]) ? [...new Set(o[key].filter((x) => typeof x === "string" && x))].slice(0, 30) : [];
    let saving = false;
    const fav = async (kind, id, on) => {
      var _a, _b;
      if (saving) return;
      if (cfgVersion == null) {
        toast(t("w.discord.favFailed"), "err");
        return;
      }
      saving = true;
      const key = kind === "guild" ? "favGuilds" : "favChannels";
      haptic();
      render(true);
      try {
        const mark = configMark();
        const r = await api("/widget/" + encodeURIComponent(page.id) + "/" + encodeURIComponent(w.id) + "/discord-favorite?kind=" + kind + "&id=" + encodeURIComponent(id) + "&on=" + on + "&version=" + encodeURIComponent(cfgVersion), "POST", 8e3);
        const list = favs(key).filter((x) => x !== id);
        o[key] = on ? [...list, id] : list;
        if (!configReadSince(mark)) {
          const saved = (_b = (_a = (cfg.pages || []).find((p) => p.id === page.id)) == null ? void 0 : _a.widgets) == null ? void 0 : _b.find((x) => x.id === w.id);
          if (saved) {
            saved.options = { ...saved.options || {}, [key]: o[key] };
            store.set("cfg", cfg);
          }
          localWriteStored(r == null ? void 0 : r.version);
        } else await loadConfig();
      } catch (e) {
        toast(t((e == null ? void 0 : e.status) === 409 ? "w.discord.favChanged" : "w.discord.favFailed"), "err");
      }
      saving = false;
      render(true);
    };
    const ico = (src, name) => {
      const w2 = h("span", "dc-ico", (name || "?").trim().charAt(0).toUpperCase() || "?");
      if (src) {
        const im = new Image();
        im.alt = "";
        im.onload = () => w2.replaceChildren(im);
        im.src = src;
      }
      return w2;
    };
    const load = async () => {
      try {
        data = await api("/discord");
      } catch (_) {
      }
    };
    const img = (kind, id, hash) => `${API}/discord/img?kind=${kind}&id=${encodeURIComponent(id)}&hash=${encodeURIComponent(hash)}`;
    const act = async (action, channel) => {
      if (busy) return;
      haptic();
      busy = action + (channel || "");
      render(true);
      try {
        const r = await fetch(`${API}/discord/${action}` + (channel ? "?channel=" + encodeURIComponent(channel) : ""), { method: "POST", cache: "no-store", headers: PANEL_HEADERS });
        if (!r.ok) toast((await r.json().catch(() => ({}))).error || t("w.discord.failed"), "err");
      } catch (_) {
        toast(t("panel.pcNoAnswer"), "err");
      }
      await new Promise((done) => setTimeout(done, 600));
      await load();
      busy = null;
      render(true);
    };
    let shareOpen = false, share = null, shareBusy = null;
    let shareWaiting = 0;
    const loadShare = async () => {
      shareWaiting++;
      try {
        share = await api("/discord/share?apps=true", void 0, 8e3);
      } catch (_) {
      } finally {
        shareWaiting--;
      }
    };
    const SHARE_ERRORS = {
      off: "w.discord.shareOff",
      notAllowed: "w.discord.shareApprove",
      unknown: "w.discord.shareUnknown",
      noCall: "w.discord.shareJoin",
      sharing: "w.discord.shareAlready",
      gone: "w.discord.shareGone",
      notDirect: "w.discord.shareNotDirect"
    };
    const shareAct = async (action, pid) => {
      if (shareBusy) return;
      haptic();
      shareBusy = action + (pid || "");
      render(true);
      const ctl = new AbortController();
      let timer;
      const deadline = new Promise((_, fail) => {
        timer = setTimeout(() => {
          ctl.abort();
          fail(new Error("timeout"));
        }, 12e3);
      });
      try {
        await Promise.race([deadline, (async () => {
          const r = await fetch(`${API}/discord/share/${action}` + (pid ? "?pid=" + pid : ""), { method: "POST", cache: "no-store", headers: PANEL_HEADERS, signal: ctl.signal });
          if (r.ok) return;
          const { code } = await r.json().catch(() => ({}));
          toast(t(SHARE_ERRORS[code] || "w.discord.failed"), "err");
        })()]);
      } catch (_) {
        toast(t("panel.pcNoAnswer"), "err");
      } finally {
        clearTimeout(timer);
        shareBusy = null;
      }
      if (shareOpen && visible()) await loadShare();
      render(true);
    };
    const shareView = () => {
      var _a;
      const c = share;
      if (!c) return [h("div", "empty", t("w.loading"))];
      if (!c.enabled) return [h("div", "empty", t("w.discord.shareOff"))];
      if (!c.ready) return [h("div", "empty", c.refused ? t("w.discord.shareRefused") : c.error || t("w.discord.shareApprove"))];
      if (c.active === null) return [h("div", "empty", t("w.discord.shareUnknown"))];
      const out = [];
      if (c.active) {
        const stop = h("button", "dc-share stop" + (shareBusy === "stop" ? " busy" : ""), emo("\u23F9\uFE0F"), " ", t("w.discord.shareStop"));
        if (!shareBusy) stop.addEventListener("click", () => shareAct("stop"));
        else stop.disabled = true;
        out.push(h("div", "dc-sharing", h("span", null, c.name ? t("w.discord.sharing", { name: c.name }) : t("w.discord.sharingNow"))), stop);
        return out;
      }
      if (!c.inCall) out.push(h("div", "dc-hint", t("w.discord.shareJoin")));
      const pick = h("button", "dc-share" + (shareBusy === "pick" ? " busy" : ""), emo("\u{1F5A5}\uFE0F"), " ", t("w.discord.sharePick"));
      if (c.inCall && !shareBusy) pick.addEventListener("click", () => shareAct("pick"));
      else pick.disabled = true;
      out.push(pick);
      if ((_a = c.apps) == null ? void 0 : _a.length) {
        out.push(h("div", "dc-hint", t("w.discord.shareHint")));
        out.push(h("div", "dc-apps", ...c.apps.map((a) => {
          const b = h("button", "dc-app" + (shareBusy === "app" + a.pid ? " busy" : ""), a.name);
          if (c.inCall && !shareBusy) b.addEventListener("click", () => shareAct("app", a.pid));
          else b.disabled = true;
          return b;
        })));
      }
      return out;
    };
    const rings = /* @__PURE__ */ new Map();
    const ring = () => {
      var _a, _b;
      for (const m of ((_a = data == null ? void 0 : data.snapshot) == null ? void 0 : _a.members) || []) (_b = rings.get(m.id)) == null ? void 0 : _b.classList.toggle("speaking", !!m.speaking);
    };
    const render = (force = false) => {
      const s0 = data == null ? void 0 : data.snapshot;
      const quiet = (s0 == null ? void 0 : s0.members) ? { ...data, snapshot: { ...s0, members: s0.members.map(({ speaking, ...m }) => m) } } : data;
      const key = JSON.stringify([quiet, busy, [...open], box.clientHeight, editing, saving, o.favGuilds, o.favChannels, shareOpen, shareBusy, shareOpen ? share : null]);
      if (!force && key === lastKey) {
        ring();
        return;
      }
      lastKey = key;
      rings.clear();
      if (!data) {
        box.replaceChildren(h("div", "empty", t("w.loading")));
        return;
      }
      if (!data.enabled) {
        box.replaceChildren(h("div", "w-title", en("Discord")), h("div", "empty", t("w.discord.turnOn")));
        return;
      }
      const s = data.snapshot;
      if (!s.connected) {
        box.replaceChildren(h("div", "w-title", en("Discord")), h("div", "empty", s.error || t("panel.connecting")));
        return;
      }
      const ctl = data.control;
      const ptt = s.inputMode === "PUSH_TO_TALK";
      const shareBtn = () => {
        if (!data.share) {
          shareOpen = false;
          return null;
        }
        const b = labelled(h("button", "dc-btn share" + (shareOpen ? " on" : ""), emo("\u{1F5A5}\uFE0F")), t(shareOpen ? "w.discord.closeShare" : "w.discord.share"));
        b.addEventListener("click", () => {
          haptic();
          shareOpen = !shareOpen;
          if (shareOpen) {
            share = null;
            loadShare().then(() => render(true));
          }
          render(true);
        });
        return b;
      };
      const btn = (cls, label, on, action) => {
        const b = labelled(
          h("button", "dc-btn " + cls + (on ? " on" : "") + (busy === action ? " busy" : ""), label),
          t({
            mute: on ? "w.a.unmuteMic" : "w.a.muteMic",
            deafen: on ? "w.a.undeafen" : "w.a.deafen",
            leave: "w.a.leave",
            inputmode: on ? "w.a.useVoiceActivity" : "w.a.usePushToTalk"
          }[action])
        );
        if (ctl && !busy) b.addEventListener("click", () => act(action));
        else b.disabled = true;
        return b;
      };
      const kids = [h(
        "div",
        "dc-top",
        h("span", "dc-where", s.channelName ? `${s.channelName}` : t("w.discord.notInChannel")),
        s.channelKind ? h("span", "dc-kind", s.channelKind) : null,
        btn("mute", emo(s.muted ? "\u{1F507}" : "\u{1F399}\uFE0F"), s.muted, "mute"),
        btn("deaf", emo(s.deafened ? "\u{1F515}" : "\u{1F3A7}"), s.deafened, "deafen"),
        s.inputMode ? btn("mode", emo(ptt ? "\u270B" : "\u{1F5E3}\uFE0F"), ptt, "inputmode") : null,
        s.channelId ? btn("leave", emo("\u{1F4DE}"), false, "leave") : null,
        shareBtn()
      )];
      if (ptt && !s.pttKey) kids.push(h("div", "dc-warn", t("w.discord.pttNoKey")));
      if (shareOpen) {
        box.replaceChildren(...kids, ...shareView());
        return;
      }
      if (s.channelId && s.members.length) {
        kids.push(h("div", "dc-members", ...s.members.map((m) => {
          const chip = h("span", "dc-member" + (m.deafened ? " deaf" : m.muted ? " muted" : "") + (m.speaking ? " speaking" : ""), ico(m.avatar && img("user", m.id, m.avatar), m.name), rich((m.deafened ? "\u{1F515} " : m.muted ? "\u{1F507} " : "") + m.name));
          rings.set(m.id, chip);
          return chip;
        })));
      }
      if (o.channels !== false && s.channels.length) {
        const favG = favs("favGuilds"), favC = favs("favChannels");
        const filtered = !editing && s.channels.some((c) => favG.includes(c.guildId) || favC.includes(c.id));
        const servers = /* @__PURE__ */ new Map();
        for (const c of s.channels) {
          const gid = c.guildId || c.guild || "other";
          if (!servers.has(gid)) servers.set(gid, []);
          servers.get(gid).push(c);
        }
        const visibleServers = [...servers].filter(([gid, chans]) => !filtered || favG.includes(gid) || chans.some((c) => favC.includes(c.id) || c.id === s.channelId)).map(([gid, chans]) => {
          const starred = chans.filter((c) => favC.includes(c.id) || c.id === s.channelId);
          return [gid, filtered && chans.some((c) => favC.includes(c.id)) ? starred : chans];
        });
        if (canEdit) {
          const tgl = h("button", "dc-favbtn" + (editing ? " on" : ""), editing ? t("w.discord.done") : "\u2605 " + t("w.discord.favorites"));
          tgl.addEventListener("click", () => {
            haptic();
            editing = !editing;
            render(true);
          });
          kids.push(h("div", "dc-favbar", editing ? h("span", "dc-favhint", t("w.discord.favHint")) : null, tgl));
        }
        const star = (kind, id, on) => {
          const b = labelled(h("button", "dc-star" + (on ? " on" : ""), on ? "\u2605" : "\u2606"), t(on ? "w.discord.removeFav" : "w.discord.addFav"));
          if (saving) b.disabled = true;
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            fav(kind, id, !on);
          });
          return b;
        };
        if (editing) {
          const gone = [
            ...favG.filter((id) => s.channels.every((c) => c.guildId !== id)).map((id) => ["guild", id]),
            ...favC.filter((id) => s.channels.every((c) => c.id !== id)).map((id) => ["channel", id])
          ];
          if (gone.length) {
            kids.push(h("div", "dc-gone", ...gone.map(([kind, id]) => h("div", "dc-headrow", h("span", "dc-goneid", id, h("small", null, t("w.discord.favMissing"))), star(kind, id, true)))));
          }
        }
        kids.push(h("div", "dc-servers", ...visibleServers.map(([gid, chans]) => {
          const here = chans.some((c) => c.id === s.channelId);
          const isOpen = open.has(gid) || here && !open.has("!" + gid);
          const g = chans[0];
          const name = g.guild || t("w.discord.otherServer");
          const inVoice = servers.get(gid).reduce((n, c) => {
            var _a;
            return n + (((_a = c.people) == null ? void 0 : _a.length) || 0);
          }, 0);
          const head = h(
            "button",
            "dc-server" + (isOpen ? " open" : "") + (here ? " here" : ""),
            ico(g.guildIcon && g.guildId && img("guild", g.guildId, g.guildIcon), name),
            h("span", "dc-stext", h("b", null, name), h(
              "small",
              null,
              t(chans.length === 1 ? "w.discord.channel" : "w.discord.channels", { n: chans.length }),
              inVoice ? h("span", "dc-invoice", " \xB7 \u{1F50A} " + inVoice) : null
            ))
          );
          head.addEventListener("click", () => {
            haptic();
            if (isOpen) {
              open.delete(gid);
              if (here) open.add("!" + gid);
            } else {
              open.add(gid);
              open.delete("!" + gid);
            }
            render(true);
          });
          const block = h(
            "div",
            "dc-block" + (isOpen ? " open" : "") + (editing ? " editing" : ""),
            editing && g.guildId ? h("div", "dc-headrow", head, star("guild", g.guildId, favG.includes(g.guildId))) : head
          );
          if (isOpen) {
            block.append(h("div", "dc-chans", ...chans.map((c) => {
              var _a;
              const b = h("button", "dc-chan" + (c.id === s.channelId ? " cur" : "") + (busy === "join" + c.id ? " busy" : ""), rich("\u{1F50A} " + c.name));
              if (!editing && ctl && !busy && c.id !== s.channelId) b.addEventListener("click", () => act("join", c.id));
              else if (editing) b.disabled = true;
              const people = ((_a = c.people) == null ? void 0 : _a.length) ? h("div", "dc-people", ...c.people.map((m) => h(
                "span",
                "dc-person" + (m.deafened ? " deaf" : m.muted ? " muted" : ""),
                ico(m.avatar && img("user", m.id, m.avatar), m.name),
                rich((m.deafened ? "\u{1F515} " : m.muted ? "\u{1F507} " : "") + m.name)
              ))) : null;
              return h("div", "dc-room", editing ? h("div", "dc-headrow", b, star("channel", c.id, favC.includes(c.id))) : b, people);
            })));
          }
          return block;
        })));
      }
      if (o.notifications !== false && s.notifications.length) {
        kids.push(h("div", "dc-notes", ...s.notifications.slice(0, 6).map((n) => h("div", "dc-note", h("b", null, n.title), h("span", null, n.body)))));
      }
      box.replaceChildren(...kids);
    };
    const visible = () => box.isConnected && !document.hidden && pages[curPage] === page && !box.closest(".stack-item:not(.active)");
    let next = 0, asking = false, shown = false;
    const poll = () => {
      const now = visible();
      if (now && !shown) next = 0;
      shown = now;
      if (asking || !now || Date.now() < next) return;
      asking = true;
      load().then(() => {
        var _a;
        asking = false;
        next = Date.now() + (((_a = data == null ? void 0 : data.snapshot) == null ? void 0 : _a.channelId) ? 500 : 2e3);
        render();
      });
    };
    let shareNext = 0;
    const pollShare = () => {
      if (!shareOpen || shareWaiting || shareBusy || !visible() || Date.now() < shareNext) return;
      shareNext = Date.now() + 2e3;
      loadShare().then(() => render());
    };
    return { update: (kind) => {
      poll();
      pollShare();
      if (kind !== "fast") render();
    } };
  }
};
const steamAvatarUrls = /* @__PURE__ */ new Map();
const steamAvatarPending = /* @__PURE__ */ new Map();
const steamAvatarFailedUntil = /* @__PURE__ */ new Map();
const steamAvatarTimers = /* @__PURE__ */ new Map();
const STEAM_AVATAR_CACHE_LIMIT = 200;
const STEAM_AVATAR_REFRESH_MS = 24 * 60 * 60 * 1e3;
const STEAM_AVATAR_RETRY_MS = 6e4;
let steamAvatarPortraitObserver = null;
function rememberSteamAvatar(id, url) {
  const previous = steamAvatarUrls.get(id);
  steamAvatarUrls.delete(id);
  steamAvatarUrls.set(id, { url, refreshedAt: Date.now() });
  while (steamAvatarUrls.size > STEAM_AVATAR_CACHE_LIMIT) {
    const [oldId, oldAvatar] = steamAvatarUrls.entries().next().value;
    steamAvatarUrls.delete(oldId);
    URL.revokeObjectURL(oldAvatar.url);
  }
  return previous;
}
function steamAvatarRoots(id) {
  return [...document.querySelectorAll(".st-portrait[data-steam-id]")].filter((root) => root.dataset.steamId === id && root.isConnected);
}
function pruneSteamAvatarTimers() {
  const mounted = new Set([...document.querySelectorAll(".st-portrait[data-steam-id]")].filter((root) => root.isConnected).map((root) => root.dataset.steamId));
  for (const [id, timer] of steamAvatarTimers) {
    if (mounted.has(id)) continue;
    clearTimeout(timer.handle);
    steamAvatarTimers.delete(id);
    steamAvatarFailedUntil.delete(id);
  }
  if (!steamAvatarTimers.size && steamAvatarPortraitObserver) {
    steamAvatarPortraitObserver.disconnect();
    steamAvatarPortraitObserver = null;
  }
}
function watchSteamAvatarPortraits() {
  if (steamAvatarPortraitObserver || !document.documentElement) return;
  steamAvatarPortraitObserver = new MutationObserver(pruneSteamAvatarTimers);
  steamAvatarPortraitObserver.observe(document.documentElement, { childList: true, subtree: true });
}
function scheduleSteamAvatarTimer(id, dueAt) {
  const existing = steamAvatarTimers.get(id);
  if ((existing == null ? void 0 : existing.dueAt) === dueAt) return;
  if (existing) clearTimeout(existing.handle);
  const timer = { dueAt, handle: setTimeout(() => {
    steamAvatarTimers.delete(id);
    if (steamAvatarRoots(id).length) loadSteamAvatar(id);
    else steamAvatarFailedUntil.delete(id);
  }, Math.max(0, dueAt - Date.now())) };
  steamAvatarTimers.set(id, timer);
  watchSteamAvatarPortraits();
  queueMicrotask(pruneSteamAvatarTimers);
}
function showSteamAvatar(root, url) {
  const image = root._steamAvatarImage;
  const fallback = root._steamAvatarFallback;
  const id = root.dataset.steamId;
  image.onerror = () => {
    var _a;
    if (((_a = steamAvatarUrls.get(id)) == null ? void 0 : _a.url) === url) {
      steamAvatarUrls.delete(id);
      URL.revokeObjectURL(url);
    }
    if (image.isConnected) image.replaceWith(fallback);
    const dueAt = Date.now() + STEAM_AVATAR_RETRY_MS;
    steamAvatarFailedUntil.set(id, dueAt);
    scheduleSteamAvatarTimer(id, dueAt);
  };
  image.src = url;
  if (fallback.parentNode === root) fallback.replaceWith(image);
  if (typeof image.decode === "function") return image.decode().catch(() => {
  });
  if (image.complete) return Promise.resolve();
  return new Promise((resolve) => {
    image.addEventListener("load", resolve, { once: true });
    image.addEventListener("error", resolve, { once: true });
  });
}
function updateMountedSteamAvatars(id, url, previous) {
  const updates = steamAvatarRoots(id).map((root) => showSteamAvatar(root, url));
  Promise.all(updates).then(() => {
    if (previous && previous.url !== url) URL.revokeObjectURL(previous.url);
  });
}
function scheduleSteamAvatarRefresh(id, avatar) {
  const failedUntil = steamAvatarFailedUntil.get(id) || 0;
  const dueAt = failedUntil > Date.now() ? failedUntil : avatar.refreshedAt + STEAM_AVATAR_REFRESH_MS;
  scheduleSteamAvatarTimer(id, dueAt);
}
function loadSteamAvatar(id) {
  if (steamAvatarPending.has(id)) return steamAvatarPending.get(id);
  const failedUntil = steamAvatarFailedUntil.get(id) || 0;
  if (failedUntil > Date.now()) {
    scheduleSteamAvatarTimer(id, failedUntil);
    return Promise.resolve(null);
  }
  const pending = fetch(`${API}/steam/avatar?id=${encodeURIComponent(id)}`, { cache: "no-store", headers: PANEL_HEADERS }).then((response) => {
    if (!response.ok) throw new Error("avatar unavailable");
    return response.blob();
  }).then((blob) => {
    const url = URL.createObjectURL(blob);
    const previous = rememberSteamAvatar(id, url);
    steamAvatarFailedUntil.delete(id);
    const timer = steamAvatarTimers.get(id);
    if (timer) {
      clearTimeout(timer.handle);
      steamAvatarTimers.delete(id);
    }
    updateMountedSteamAvatars(id, url, previous);
    scheduleSteamAvatarRefresh(id, steamAvatarUrls.get(id));
    return url;
  }).catch(() => {
    const dueAt = Date.now() + STEAM_AVATAR_RETRY_MS;
    steamAvatarFailedUntil.set(id, dueAt);
    scheduleSteamAvatarTimer(id, dueAt);
    return null;
  }).finally(() => steamAvatarPending.delete(id));
  steamAvatarPending.set(id, pending);
  return pending;
}
function steamPortrait(friend) {
  var _a;
  const name = friend.name || t("w.steam.user");
  const fallback = h("span", "st-avatar-fallback", ((_a = [...name.trim()][0]) == null ? void 0 : _a.toLocaleUpperCase()) || "\u{1F3AE}");
  const portrait = h("span", "st-portrait", fallback);
  if (friend.hasAvatar) {
    portrait.dataset.steamId = friend.id;
    const image = h("img", "st-avatar");
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.referrerPolicy = "no-referrer";
    portrait._steamAvatarImage = image;
    portrait._steamAvatarFallback = fallback;
    const cached = steamAvatarUrls.get(friend.id);
    if (cached) {
      steamAvatarUrls.delete(friend.id);
      steamAvatarUrls.set(friend.id, cached);
      showSteamAvatar(portrait, cached.url);
      scheduleSteamAvatarRefresh(friend.id, cached);
    } else {
      loadSteamAvatar(friend.id);
    }
  }
  if (Number.isInteger(friend.state)) portrait.append(h("i", `st-dot state-${friend.state}`));
  return portrait;
}
function refreshSteamTimes(box) {
  box.querySelectorAll(".st-sub[data-last-logoff]").forEach((label) => {
    const lastLogoff = Number(label.dataset.lastLogoff);
    if (lastLogoff > 0) label.textContent = t("w.steam.lastSeen", { time: shortDur(Date.now() - lastLogoff * 1e3) });
  });
  box.querySelectorAll(".st-time[data-at]").forEach((label) => {
    const at = Number(label.dataset.at);
    const age = Math.max(0, Date.now() - at);
    label.textContent = age < 6e4 ? t("time.justNow") : t("time.ago", { dur: shortDur(age) });
  });
}
function steamFriendRow(friend, sub) {
  const classes = ["st-row"];
  if (Number.isInteger(friend.state)) classes.push(`state-${friend.state}`);
  if (friend.state > 0) classes.push("online");
  const detail = h("small", "st-sub", sub);
  if (friend.state <= 0 && !friend.game && friend.lastLogoff) detail.dataset.lastLogoff = String(friend.lastLogoff);
  return h(
    "div",
    classes.join(" "),
    steamPortrait(friend),
    h("span", "st-info", h("b", "st-name", friend.name || t("w.steam.user")), detail)
  );
}
export const HA_ICONS = {
  light: "\u{1F4A1}",
  switch: "\u{1F50C}",
  fan: "\u{1F300}",
  cover: "\u{1FA9F}",
  media_player: "\u{1F3B5}",
  scene: "\u{1F3AC}",
  script: "\u{1F4DC}",
  automation: "\u{1F916}",
  climate: "\u{1F321}\uFE0F",
  person: "\u{1F9D1}",
  vacuum: "\u{1F9F9}",
  camera: "\u{1F4F7}",
  input_boolean: "\u{1F518}",
  button: "\u{1F518}",
  input_button: "\u{1F518}",
  sun: "\u2600\uFE0F",
  weather: "\u26C5"
};
export const HA_CLASS_ICONS = {
  temperature: "\u{1F321}\uFE0F",
  humidity: "\u{1F4A7}",
  power: "\u26A1",
  energy: "\u26A1",
  battery: "\u{1F50B}",
  illuminance: "\u2600\uFE0F",
  door: "\u{1F6AA}",
  garage_door: "\u{1F6AA}",
  window: "\u{1FA9F}",
  motion: "\u{1F3C3}",
  occupancy: "\u{1F9CD}",
  presence: "\u{1F9CD}",
  moisture: "\u{1F4A7}",
  smoke: "\u{1F525}",
  gas: "\u{1F525}",
  co2: "\u{1FAE7}",
  carbon_dioxide: "\u{1FAE7}",
  pm25: "\u{1F32B}\uFE0F",
  connectivity: "\u{1F4F6}",
  plug: "\u{1F50C}",
  outlet: "\u{1F50C}",
  lock: "\u{1F512}",
  sound: "\u{1F50A}",
  vibration: "\u{1F4F3}"
};
export const HA_SWITCHABLE = /* @__PURE__ */ new Set([
  "light",
  "switch",
  "fan",
  "input_boolean",
  "automation",
  "siren",
  "humidifier",
  "group",
  "cover",
  "media_player",
  "scene",
  "script",
  "button",
  "input_button",
  "lock",
  "vacuum"
]);
const HA_MAX_ITEMS = 200;
const HA_BATCH_CHARS = 6e3;
export const HA_ACTIVE = /* @__PURE__ */ new Set(["on", "open", "opening", "unlocked", "playing", "home", "cleaning", "heat", "cool", "heat_cool", "auto", "detected"]);
export function haState(e) {
  const s = e.state, dom = e.id.split(".")[0], dc = e.deviceClass;
  if (s === "unavailable" || s === "unknown") return s === "unknown" ? "\u2014" : t("w.unavailable");
  if (dom === "binary_sensor") {
    const on = s === "on";
    if (["door", "window", "garage_door", "opening"].includes(dc)) return on ? tp("Open") : tp("Closed");
    if (["motion", "occupancy", "presence"].includes(dc)) return on ? tp("Detected") : tp("No detection");
    if (dc === "moisture") return on ? tp("Wet") : tp("Dry");
    return on ? tp("On") : tp("Off");
  }
  if (dom === "scene" || dom === "script" || dom === "button" || dom === "input_button") return "Run";
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = +s;
    return (Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 10) / 10) + (e.unit ? " " + e.unit : "");
  }
  return s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}
W.ha = {
  needs: ["tick"],
  create(box, { o }) {
    const items = [];
    const seenIds = /* @__PURE__ */ new Set();
    const listed = Array.isArray(o.items) ? o.items : [];
    for (const it of listed) {
      const id = it && typeof it.id === "string" ? it.id.trim() : "";
      if (!id.includes(".") || seenIds.has(id)) continue;
      if (seenIds.size >= HA_MAX_ITEMS) break;
      seenIds.add(id);
      items.push({
        id,
        name: String(it.name || "").trim(),
        icon: String(it.icon || "").trim(),
        showName: it.showName !== false,
        showIcon: it.showIcon !== false,
        control: typeof it.control === "boolean" ? it.control : o.control === true
      });
    }
    if (!listed.length) for (const id of String(o.entities || "").split(/[\s,;]+/).filter((x) => x.includes(".")).slice(0, HA_MAX_ITEMS)) items.push({ id, name: "", icon: "", showName: true, showIcon: true, control: o.control === true });
    const ids = items.map((i) => i.id);
    let data = null, lastKey = "", busy = null;
    const grid = h("div", "ha-grid");
    if (o.title) box.append(h("div", "w-title", o.title));
    box.append(grid);
    const batches = [];
    for (let cur = [], len = 0, i = 0; i <= ids.length; i++) {
      const n = i < ids.length ? encodeURIComponent(ids[i]).length + 3 : 0;
      if (cur.length && (i === ids.length || len + n > HA_BATCH_CHARS)) {
        batches.push(cur);
        cur = [];
        len = 0;
      }
      if (i < ids.length) {
        cur.push(ids[i]);
        len += n;
      }
    }
    const load = async () => {
      try {
        const parts = await Promise.all(batches.map((b) => api("/ha/states?ids=" + encodeURIComponent(b.join(",")))));
        if (parts.length) data = { ...parts[0], entities: parts.flatMap((p) => p.entities || []) };
      } catch (_) {
      }
    };
    const toggle = async (e) => {
      haptic();
      busy = e.id;
      render(true);
      try {
        const r = await fetch(`${API}/ha/toggle/${encodeURIComponent(e.id)}`, { method: "POST", cache: "no-store", headers: PANEL_HEADERS });
        if (!r.ok) toast((await r.json().catch(() => ({}))).error || tp("Could not switch it"), "err");
      } catch (_) {
        toast(t("panel.pcNoAnswer"), "err");
      }
      setTimeout(async () => {
        await load();
        busy = null;
        render(true);
      }, 700);
    };
    const render = (force = false) => {
      const key = JSON.stringify([data, busy]);
      if (!force && key === lastKey) return;
      lastKey = key;
      if (!ids.length) {
        grid.replaceChildren(h("div", "empty", t("w.ha.empty")));
        return;
      }
      if (!data) {
        grid.replaceChildren(h("div", "empty", t("w.loading")));
        return;
      }
      if (!data.configured) {
        grid.replaceChildren(h("div", "empty", data.error));
        return;
      }
      const byId = new Map(data.entities.map((e) => [e.id, e]));
      grid.replaceChildren(...items.map((it) => {
        const e = byId.get(it.id) || { id: it.id, state: "unknown", name: it.id };
        const dom = e.id.split(".")[0];
        const active = HA_ACTIVE.has(e.state);
        const icon2 = it.icon || (dom === "lock" ? e.state === "unlocked" ? "\u{1F513}" : "\u{1F512}" : HA_CLASS_ICONS[e.deviceClass] || HA_ICONS[dom] || "\u25FB\uFE0F");
        const can = it.control && HA_SWITCHABLE.has(dom) && e.state !== "unavailable";
        const tile = h(
          "div",
          "ha-tile" + (active ? " on" : "") + (can ? " can" : "") + (busy === e.id ? " busy" : "") + (e.state === "unavailable" ? " gone" : ""),
          ...it.showIcon ? [h("span", "ha-ico", rich(icon2))] : [],
          ...it.showName ? [h("span", "ha-name", it.name || e.name)] : [],
          h("b", "ha-state", haState(e))
        );
        if (can) tile.addEventListener("click", () => toggle(e));
        return tile;
      }), ...data.error ? [h("div", "ha-err", icon("warn", "m"), data.error)] : []);
    };
    const tick2 = every(4e3, async () => {
      await load();
      render();
    });
    return { update: () => {
      tick2();
      render();
    } };
  }
};
W.docker = {
  needs: ["tick"],
  create(box, { o }) {
    const filter = String(o.filter || "").toLowerCase();
    let data = null, open = null, busy = null, lastKey = "";
    const list = h("div", "dk-list"), head = h("div", "w-title", o.title || en("Docker"), h("span", "dk-count"));
    box.append(head, list);
    const act = async (c, action) => {
      haptic();
      busy = c.id;
      render(true);
      try {
        const r = await fetch(`${API}/docker/${encodeURIComponent(c.id)}/${action}`, { method: "POST", cache: "no-store", headers: PANEL_HEADERS });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) toast(j.error || `Could not ${action} ${c.name}`, "err");
        else toast(`${c.name}: ${action === "stop" ? "stopped" : action === "start" ? "started" : "restarted"}`, "ok");
      } catch (_) {
        toast(t("panel.pcNoAnswer"), "err");
      }
      busy = null;
      open = null;
      await load();
      render(true);
    };
    const load = async () => {
      try {
        data = await api("/docker");
      } catch (_) {
      }
    };
    const render = (force = false) => {
      const snap = data == null ? void 0 : data.snapshot;
      const matched = ((snap == null ? void 0 : snap.containers) || []).filter((c) => !filter || c.name.toLowerCase().includes(filter) || (c.project || "").toLowerCase().includes(filter));
      const items = o.stopped === false ? matched.filter((c) => c.state === "running") : matched;
      const key = JSON.stringify([!!data, snap == null ? void 0 : snap.available, snap == null ? void 0 : snap.error, (snap == null ? void 0 : snap.updated) === 0, matched.length, items, data == null ? void 0 : data.control, open, busy, box.clientHeight]);
      if (!force && key === lastKey) return;
      lastKey = key;
      const running = items.filter((c) => c.state === "running").length;
      head.querySelector(".dk-count").textContent = (snap == null ? void 0 : snap.available) && (!snap.error || matched.length) ? ` ${running}/${matched.length}` : "";
      if (!data || !(snap == null ? void 0 : snap.updated) && !(snap == null ? void 0 : snap.error)) {
        list.replaceChildren(h("div", "empty", t("w.loading")));
        return;
      }
      if (!snap.available || snap.error && !items.length) {
        list.replaceChildren(h("div", "empty", snap.error || tp("Docker is not running")));
        return;
      }
      if (!items.length) {
        const msg = matched.length ? `No running containers (${matched.length} stopped)` : filter ? `No containers match "${o.filter}"` : "No containers";
        list.replaceChildren(h("div", "empty", msg));
        return;
      }
      list.replaceChildren(...items.map((c) => {
        const st = c.health === "unhealthy" ? "bad" : c.state === "running" ? c.health === "starting" ? "warn" : "ok" : c.state === "restarting" || c.state === "paused" ? "warn" : "off";
        const row = h(
          "div",
          "dk-row " + st + (open === c.id ? " open" : ""),
          h("span", "dk-dot"),
          h("span", "dk-name", c.name, h("small", null, " " + (c.project ? c.project + " \xB7 " : "") + c.image.split("@")[0])),
          h("span", "dk-stat", busy === c.id ? "\u2026" : c.state === "running" ? c.cpu != null ? `${c.cpu.toFixed(1)}%` + (c.mem ? ` \xB7 ${c.mem}` : "") : c.status : c.status.replace(/ ago$/, ""))
        );
        row.addEventListener("click", () => {
          if (!data.control) {
            toast(tp('Turn on "Allow start / stop" in the widget settings on the PC'));
            return;
          }
          haptic();
          open = open === c.id ? null : c.id;
          render(true);
        });
        if (open !== c.id) return row;
        const btn = (label, action, cls = "") => {
          const b = h("button", "dk-btn " + cls, label);
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            act(c, action);
          });
          return b;
        };
        return h("div", "dk-wrap", row, h("div", "dk-acts", ...c.state === "running" ? [btn("\u21BB Restart", "restart"), btn("\u25A0 Stop", "stop", "danger")] : [btn("\u25B6 Start", "start", "go")]));
      }));
    };
    const tick2 = every(4e3, async () => {
      await load();
      render();
    });
    return { update: () => {
      tick2();
      render();
    } };
  }
};
W.apps = {
  needs: ["tick"],
  create(box, { o }) {
    const pinned = String(o.pinned || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const confirm = o.confirm !== false;
    let data = null, q = "", busy = null, armed = null, armTimer = 0, lastKey = "";
    const disarm = () => {
      clearTimeout(armTimer);
      if (armed) {
        armed = null;
        render(true);
      }
    };
    const head = h("div", "w-title", o.title || en("Apps"), h("span", "ap-count"));
    const search = h("input", "ap-search");
    search.type = "search";
    search.placeholder = tp("Search apps");
    search.autocomplete = "off";
    search.spellcheck = false;
    search.addEventListener("input", () => {
      q = search.value.trim().toLowerCase();
      render(true);
    });
    const grid = h("div", "ap-grid");
    box.append(head, ...o.search === false ? [] : [search], grid);
    const load = async () => {
      try {
        data = await api("/apps", "GET", 1e4);
      } catch (_) {
        return false;
      }
    };
    const open = async (a) => {
      if (!(data == null ? void 0 : data.canOpen)) {
        toast(tp("Opening apps needs an All apps widget saved on a page"));
        return;
      }
      haptic();
      busy = a.id;
      render(true);
      try {
        const r = await fetch(`${API}/apps/open?id=${encodeURIComponent(a.id)}`, { method: "POST", cache: "no-store", headers: PANEL_HEADERS });
        const j = await r.json().catch(() => ({}));
        if (r.ok) toast(`Opening ${a.name}`, "ok");
        else toast(j.error || `Could not open ${a.name}`, "err");
      } catch (_) {
        toast(tp("The PC did not answer"), "err");
      }
      busy = null;
      render(true);
    };
    const rank = (a) => {
      const i = pinned.indexOf(a.name.toLowerCase());
      return i < 0 ? pinned.length : i;
    };
    const tile = (a) => {
      const img = h("img", "ap-ico");
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = "";
      const src = `${API}/apps/icon?id=${encodeURIComponent(a.id)}`;
      img.src = src;
      img.addEventListener("error", () => {
        const letter = h("span", "ap-ico ap-letter", a.name.slice(0, 1).toUpperCase());
        img.replaceWith(letter);
        setTimeout(() => {
          if (!letter.isConnected) return;
          const again = h("img", "ap-ico");
          again.alt = "";
          again.addEventListener("load", () => {
            if (letter.isConnected) letter.replaceWith(again);
          }, { once: true });
          again.src = src + "&retry=1";
        }, 15e3);
      }, { once: true });
      const isArmed = armed === a.id;
      const t2 = h(
        "button",
        "ap-tile" + (busy === a.id ? " busy" : "") + (isArmed ? " armed" : ""),
        img,
        h("span", "ap-name", isArmed ? "Tap again to open" : a.name)
      );
      t2.title = a.name;
      t2.addEventListener("click", () => {
        if (!confirm || armed === a.id) {
          clearTimeout(armTimer);
          armed = null;
          open(a);
          return;
        }
        haptic();
        armed = a.id;
        clearTimeout(armTimer);
        armTimer = setTimeout(disarm, 4e3);
        render(true);
      });
      return t2;
    };
    const render = (force = false) => {
      const all = (data == null ? void 0 : data.apps) || [];
      const items = all.filter((a) => !q || a.name.toLowerCase().includes(q)).sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name));
      const key = JSON.stringify([items.map((a) => a.id), busy, armed, data == null ? void 0 : data.supported, data == null ? void 0 : data.canOpen]);
      if (!force && key === lastKey) return;
      lastKey = key;
      head.querySelector(".ap-count").textContent = all.length ? ` ${q ? items.length + "/" : ""}${all.length}` : "";
      if (!data) {
        grid.replaceChildren(h("div", "empty", tp("Loading\u2026")));
        return;
      }
      if (!data.supported) {
        grid.replaceChildren(h("div", "empty", tp("The apps list is available on macOS for now")));
        return;
      }
      if (!items.length) {
        grid.replaceChildren(h("div", "empty", q ? `No apps match "${search.value.trim()}"` : "No apps found"));
        return;
      }
      grid.replaceChildren(...items.map(tile));
    };
    const tick2 = every(6e4, async () => {
      const ok = await load();
      render();
      return ok;
    }, 5e3);
    return { update: () => {
      tick2();
      render();
    } };
  }
};

W.onair = {
  needs: ["state", "push"],
  create(box, { o }) {
    box.classList.add("w-onair");
    const sign = h("div", "oa-sign", o.text || o.title || tp("ON AIR")), sub = h("div", "oa-sub");
    box.append(sign, sub);
    const src = o.source || "both";
    return {
      update() {
        var _a, _b, _c, _d, _e;
        const p = (_a = D.state) == null ? void 0 : _a.privacy;
        const mic = (src === "both" || src === "mic") && !!(p == null ? void 0 : p.mic);
        const cam = (src === "both" || src === "camera") && !!(p == null ? void 0 : p.camera);
        const obs = (_b = D.state) == null ? void 0 : _b.obs;
        const obsLive = (src === "both" || src === "obs") && !!obs && (obs.streaming || obs.recording && !obs.recordPaused);
        const pushKey = (_c = o.key) != null ? _c : "onair";
        let pv = pushKey ? (_e = (_d = D.push) == null ? void 0 : _d[pushKey]) == null ? void 0 : _e.data : null;
        if (pv && typeof pv === "object" && "value" in pv) pv = pv.value;
        const pushed = pv != null && pv !== false && pv !== 0 && !/^(|0|false|off|no)$/i.test(String(pv));
        const on = mic || cam || obsLive || pushed;
        box.classList.toggle("on", on);
        const apps = [.../* @__PURE__ */ new Set([...mic ? p.micApps || [] : [], ...cam ? p.cameraApps || [] : []])];
        sub.replaceChildren(rich(on ? [mic ? "\u{1F399}\uFE0F" : "", cam ? "\u{1F4F7}" : "", obsLive ? obs.streaming ? tp("OBS live") : tp("OBS recording") : "", apps.join(", ") || (pushed && typeof pv === "string" ? pv : "")].filter(Boolean).join(" ") : (src === "mic" || src === "camera") && p && p.mic == null ? tp("Not detectable on this computer") : tp("Off air")));
      }
    };
  }
};
W["meeting-status"] = W.onair;
W.quotaring = {
  needs: ["quotas", "tick"],
  create(box, { o }) {
    const prov = o.provider || "claude", idx = Number(o.limit) || 0;
    const st = Q_STYLE[prov] || { color: "#94a3b8", logo: "\u25CF" };
    box.style.setProperty("--q", st.color);
    const dial = dialEl(), label = h("div", "g-label"), sub = h("div", "g-sub");
    box.append(dial, label, sub);
    let last = 0;
    const render = () => {
      var _a;
      const p = quotaProviders().find((x) => x.id === prov);
      const l = (_a = p == null ? void 0 : p.limits) == null ? void 0 : _a[idx];
      if (!l) {
        dial.set(0, "\u2014");
        label.textContent = `${st.logo} ${(p == null ? void 0 : p.name) || prov}`;
        sub.textContent = D.quotas ? tp("No data") : tp("Waiting\u2026");
        return;
      }
      const pace = paceInfo(l);
      dial.style.setProperty("--qc", l.percent >= 95 ? "#ef4444" : l.percent >= 80 ? "#f59e0b" : "var(--q)");
      dial.set(l.percent, Math.round(l.percent), "%", pace == null ? void 0 : pace.elapsed);
      label.textContent = `${st.logo} ${p.name} \xB7 ${quotaText(l.label)}`;
      sub.textContent = l.resetsAt ? "resets in " + fmtDur(l.resetsAt - Date.now()) : "";
      sub.className = "g-sub " + ((pace == null ? void 0 : pace.cls) === "over" ? "hot" : "");
    };
    return { update(kind) {
      if (kind === "tick" && Date.now() - last < 3e4) return;
      last = Date.now();
      render();
    } };
  }
};
const RULE_WHEN = {
  "session-waiting": "\u2733\uFE0F",
  "session-busy": "\u2699\uFE0F",
  "media-playing": "\u{1F3B5}",
  "process-running": "\u{1FA9F}",
  "mic-in-use": "\u{1F399}\uFE0F",
  "camera-in-use": "\u{1F4F7}",
  "obs-live": "\u{1F534}",
  "calendar-event": "\u{1F4C6}",
  "cpu-above": "\u{1F525}",
  idle: "\u{1F319}",
  time: "\u{1F559}",
  push: "\u{1F4E1}",
  "quota-above": "\u{1F3AF}",
  "review-requested": "\u{1F440}",
  "ci-failed": "\u274C",
  "battery-low": "\u{1F50B}",
  "ping-high": "\u{1F4F6}",
  always: "\u{1F4C5}"
};
W.rules = {
  needs: ["state"],
  create(box, { o }) {
    const list = h("div", "ru-list"), btn = h("button", "ru-pause");
    box.append(h("div", "w-title", o.title || t("s.nav.rules"), btn), list);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleRulesPause();
    });
    let key = "";
    return {
      update() {
        var _a;
        const rules = (cfg.rules || []).filter((r) => r.enabled !== false);
        const active = ((_a = D.state) == null ? void 0 : _a.rules) || [];
        const paused = rulesPaused && rulesPaused > Date.now();
        const k = JSON.stringify([rules, active, paused]);
        if (k === key) return;
        key = k;
        btn.replaceChildren(icon(paused ? "play" : "pause", "m"), paused ? tp("Resume") : tp("Pause"));
        btn.hidden = !D.state;
        box.classList.toggle("paused", !!paused);
        if (!rules.length) {
          list.replaceChildren(h("div", "empty", tp("Add rules in Settings \u203A Rules")));
          return;
        }
        const sorted = [...rules].sort((a, b) => active.includes(b.id) - active.includes(a.id));
        list.replaceChildren(
          ...paused ? [h("div", "ru-note", `Paused until ${fmtHM(new Date(rulesPaused))}`)] : [],
          ...sorted.map((r) => h(
            "div",
            "ru-row" + (active.includes(r.id) && !paused ? " on" : ""),
            h("span", "ru-ico", emo(RULE_WHEN[r.when] || "\u26A1")),
            h("span", "ru-name", r.name || r.when),
            h("i", "ru-dot")
          ))
        );
      }
    };
  }
};
const VN_SOLAR_HOLIDAYS = [
  [1, 1, "\u{1F389}", "T\u1EBFt D\u01B0\u01A1ng l\u1ECBch", "New Year's Day"],
  [2, 3, "\u2B50", "Th\xE0nh l\u1EADp \u0110\u1EA3ng CSVN", "CPV Founding Day"],
  [2, 14, "\u{1F49D}", "L\u1EC5 T\xECnh nh\xE2n", "Valentine's Day"],
  [2, 27, "\u2695\uFE0F", "Th\u1EA7y thu\u1ED1c Vi\u1EC7t Nam", "Doctors' Day"],
  [3, 8, "\u{1F490}", "Qu\u1ED1c t\u1EBF Ph\u1EE5 n\u1EEF", "Women's Day"],
  [3, 26, "\u{1F525}", "Th\xE0nh l\u1EADp \u0110o\xE0n TNCS", "Youth Union Day"],
  [4, 30, "\u{1F1FB}\u{1F1F3}", "Gi\u1EA3i ph\xF3ng mi\u1EC1n Nam", "Reunification Day"],
  [5, 1, "\u{1F6E0}\uFE0F", "Qu\u1ED1c t\u1EBF Lao \u0111\u1ED9ng", "Labor Day"],
  [5, 19, "\u{1F33A}", "Ng\xE0y sinh Ch\u1EE7 t\u1ECBch H\u1ED3 Ch\xED Minh", "President Ho Chi Minh's Birthday"],
  [6, 1, "\u{1F388}", "Qu\u1ED1c t\u1EBF Thi\u1EBFu nhi", "Children's Day"],
  [6, 21, "\u{1F4F0}", "B\xE1o ch\xED C\xE1ch m\u1EA1ng VN", "Revolutionary Press Day"],
  [7, 27, "\u{1F56F}\uFE0F", "Th\u01B0\u01A1ng binh Li\u1EC7t s\u0129", "War Invalids & Martyrs Day"],
  [8, 19, "\u{1F1FB}\u{1F1F3}", "C\xE1ch m\u1EA1ng th\xE1ng T\xE1m", "August Revolution"],
  [9, 2, "\u{1F1FB}\u{1F1F3}", "Qu\u1ED1c kh\xE1nh", "National Day"],
  [10, 10, "\u{1F3DB}\uFE0F", "Gi\u1EA3i ph\xF3ng Th\u1EE7 \u0111\xF4", "Capital Liberation Day"],
  [10, 13, "\u{1F4BC}", "Doanh nh\xE2n Vi\u1EC7t Nam", "Entrepreneurs' Day"],
  [10, 20, "\u{1F338}", "Ph\u1EE5 n\u1EEF Vi\u1EC7t Nam", "VN Women's Day"],
  [11, 20, "\u{1F4DA}", "Nh\xE0 gi\xE1o Vi\u1EC7t Nam", "Teachers' Day"],
  [12, 10, "\u{1F54A}\uFE0F", "Qu\u1ED1c t\u1EBF Nh\xE2n quy\u1EC1n", "Human Rights Day"],
  [12, 22, "\u{1F396}\uFE0F", "Th\xE0nh l\u1EADp Q\u0110ND Vi\u1EC7t Nam", "People's Army Day"],
  [12, 25, "\u{1F384}", "Gi\xE1ng sinh", "Christmas"]
];
const VN_LUNAR_HOLIDAYS = [
  [12, 23, "\u{1F41F}", "\xD4ng C\xF4ng \xD4ng T\xE1o", "Kitchen Gods"],
  [1, 1, "\u{1F9E7}", "T\u1EBFt Nguy\xEAn \u0110\xE1n", "Lunar New Year"],
  [1, 15, "\u{1F3EE}", "R\u1EB1m th\xE1ng Gi\xEAng", "Lantern Festival"],
  [3, 10, "\u26E9\uFE0F", "Gi\u1ED7 T\u1ED5 H\xF9ng V\u01B0\u01A1ng", "Hung Kings' Day"],
  [4, 15, "\u{1FAB7}", "L\u1EC5 Ph\u1EADt \u0110\u1EA3n", "Vesak"],
  [5, 5, "\u{1F33F}", "T\u1EBFt \u0110oan Ng\u1ECD", "Duanwu Festival"],
  [7, 15, "\u{1F56F}\uFE0F", "L\u1EC5 Vu Lan", "Vu Lan Festival"],
  [8, 15, "\u{1F96E}", "T\u1EBFt Trung Thu", "Mid-Autumn"]
];
const INTL_HOLIDAYS = [
  [1, 1, "\u{1F389}", "New Year's Day", "New Year's Day"],
  [2, 14, "\u{1F49D}", "Valentine's Day", "Valentine's Day"],
  [3, 8, "\u{1F490}", "Women's Day", "Women's Day"],
  [5, 1, "\u{1F6E0}\uFE0F", "Labor Day", "Labor Day"],
  [10, 31, "\u{1F383}", "Halloween", "Halloween"],
  [12, 25, "\u{1F384}", "Christmas", "Christmas"],
  [12, 31, "\u{1F386}", "New Year's Eve", "New Year's Eve"]
];
const lunarFmt = (() => {
  try { return new Intl.DateTimeFormat("en-u-ca-chinese", { month: "numeric", day: "numeric" }); }
  catch { return null; }
})();
function getLunarMD(d) {
  if (!lunarFmt) return null;
  let m = "", day = "";
  for (const p of lunarFmt.formatToParts(d)) {
    if (p.type === "month") m = p.value;
    else if (p.type === "day") day = p.value;
  }
  if (!m || !day || /bis/i.test(m)) return null;
  return [Number(m), Number(day)];
}
function upcomingHolidays(country, count) {
  const now = /* @__PURE__ */ new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isVi = String(LOCALE || "").toLowerCase().startsWith("vi") || country === "VN";
  const solarList = country === "INTL" ? INTL_HOLIDAYS : VN_SOLAR_HOLIDAYS;
  const lunarMap = new Map();
  if (country !== "INTL") {
    for (const item of VN_LUNAR_HOLIDAYS) lunarMap.set(`${item[0]}-${item[1]}`, item);
  }
  const solarMap = new Map();
  for (const item of solarList) solarMap.set(`${item[0]}-${item[1]}`, item);
  const found = [];
  for (let i = 0; i < 380 && found.length < count; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const s = solarMap.get(`${d.getMonth() + 1}-${d.getDate()}`);
    if (s) found.push({ date: d, days: i, icon: s[2], name: isVi ? s[3] : s[4], lunar: null });
    if (lunarMap.size && found.length < count) {
      const lmd = getLunarMD(d);
      const l = lmd && lunarMap.get(`${lmd[0]}-${lmd[1]}`);
      if (l) found.push({ date: d, days: i, icon: l[2], name: isVi ? l[3] : l[4], lunar: `${lmd[1]}/${lmd[0]} \xC2L` });
    }
  }
  return found;
}
W.nextup = {
  needs: ["tick"],
  create(box, { o }) {
    const country = o.country || "VN";
    const count = Math.max(1, Math.min(10, +o.count || 5));
    const isVi = String(LOCALE || "").toLowerCase().startsWith("vi") || country === "VN";
    const aiBadge = h("span", "nu-ai-badge");
    aiBadge.hidden = true;
    const head = h("div", "w-title", o.title || (isVi ? "Ng\xE0y l\u1EC5 s\u1EAFp t\u1EDBi" : "Upcoming Holidays"), aiBadge);
    const list = h("div", "nu-hol-list");
    box.append(head, list);
    let lastDay = "", seq = 0;
    const fmtDays = (d) => d === 0 ? (isVi ? "H\xF4m nay" : "Today") : d === 1 ? (isVi ? "Ng\xE0y mai" : "Tomorrow") : (isVi ? `C\xF2n ${d} ng\xE0y` : `in ${d}d`);
    const renderItems = (items) => {
      list.replaceChildren(...items.map((it) => {
        const d = it.date instanceof Date ? it.date : new Date(it.date + "T00:00:00");
        const dd = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
        const cls = it.days === 0 ? " today" : it.days <= 7 ? " soon" : "";
        return h(
          "div",
          "nu-hol-row" + cls,
          h("span", "nu-hol-ic", it.icon || "\u{1F4C5}"),
          h("span", "nu-hol-main", h("span", "nu-hol-name", it.name), h("span", "nu-hol-date", it.lunar ? `${dd} \xB7 ${it.lunar}` : dd)),
          h("span", "nu-hol-days" + cls, fmtDays(it.days))
        );
      }));
    };
    const fetchAi = async (key) => {
      const mySeq = ++seq;
      try {
        const r = await fetch(`${API}/holidays?country=${encodeURIComponent(country)}&count=${count}&lang=${isVi ? "vi" : "en"}`, { cache: "no-store" });
        if (!r.ok) return;
        const data = await r.json();
        if (mySeq !== seq || key !== lastDay) return;
        if (data && data.source === "ai" && Array.isArray(data.items) && data.items.length) {
          aiBadge.textContent = "\u2726 AI";
          aiBadge.hidden = false;
          renderItems(data.items);
        } else {
          aiBadge.hidden = true;
        }
      } catch {
      }
    };
    return {
      update() {
        const key = (/* @__PURE__ */ new Date()).toDateString() + "|" + country + "|" + count;
        if (key === lastDay) return;
        lastDay = key;
        aiBadge.hidden = true;
        renderItems(upcomingHolidays(country, count));
        fetchAi(key);
      }
    };
  }
};
const GPU_VENDOR = { nvidia: "NVIDIA", amd: "AMD", intel: "Intel", apple: "Apple", qualcomm: "Qualcomm" };
const GPU_SOURCE = { "nvidia-smi": "nvidia-smi", lhm: "LibreHardwareMonitor", windows: "Windows", sysfs: "sysfs", ioreg: "ioreg" };
W.gpu = {
  needs: ["state"],
  create(box, { o }) {
    const idx = Math.max(0, Math.min(3, Number(o.adapter) || 0));
    box.style.setProperty("--c", cssVar("--gpu"));
    const label = h("span", "s-label", "GPU"), name = h("span", "s-name");
    const big = h("div", "gd-big"), rows = h("div", "meters gd-rows"), chips = h("div", "chips gd-chips");
    box.append(h("div", "s-head", label, name), big, rows, chips);
    const meter = (title, txt, pct, c) => {
      const e = h("div", "meter", h("div", "m-row", h("span", null, title), h("span", null, txt)), h("div", "track", h("i")));
      e.querySelector("i").style.width = Math.max(0, Math.min(100, pct || 0)) + "%";
      if (c) e.style.setProperty("--c", c);
      return e;
    };
    const heat = (t2, max) => t2 >= max - 5 ? "#ef4444" : t2 >= max - 15 ? "#f59e0b" : "#f97316";
    return {
      update() {
        var _a, _b;
        const g = gpusOf(D.state)[idx];
        if (!g) {
          label.textContent = "GPU";
          name.textContent = "";
          big.replaceChildren(h("div", "empty", !D.state ? tp("Waiting\u2026") : idx ? tp("No second GPU") : tp("No GPU data")));
          rows.replaceChildren();
          chips.replaceChildren();
          return;
        }
        label.textContent = (GPU_VENDOR[g.vendor] || "GPU") + (g.integrated ? " \xB7 iGPU" : "");
        name.textContent = shortGpu(g.name);
        name.title = g.name;
        const temps = [
          g.temp != null ? `${Math.round(g.temp)}\xB0C` : null,
          g.hotSpot != null ? tpv("hot spot {n}\xB0", { n: Math.round(g.hotSpot) }) : null,
          g.memTemp != null ? tpv("memory {n}\xB0", { n: Math.round(g.memTemp) }) : null
        ].filter(Boolean).join(" \xB7 ");
        big.replaceChildren(h("b", null, g.util != null ? String(Math.round(g.util)) : "\u2014"), h("small", null, tp("% load")), h("span", "gd-temp", temps));
        const list = [];
        const mem = gpuMem(g);
        if (mem) list.push(meter(mem.label === "VRAM" ? "VRAM" : tp("GPU memory"), `${r1(mem.used)} / ${Math.round(mem.total)} GB`, mem.used / mem.total * 100));
        if (!g.integrated && g.sharedTotal && g.sharedUsed != null) list.push(meter(tp("Shared memory"), `${r1(g.sharedUsed)} GB`, g.sharedUsed / g.sharedTotal * 100, "#64748b"));
        if (g.power != null) {
          list.push(meter(
            tp("Power"),
            g.powerLimit ? `${Math.round(g.power)} / ${Math.round(g.powerLimit)} W` : `${Math.round(g.power)} W`,
            g.powerLimit ? g.power / g.powerLimit * 100 : g.powerPct,
            "#facc15"
          ));
        } else if (g.powerPct != null) list.push(meter(tp("Power"), tpv("{n}% of limit", { n: Math.round(g.powerPct) }), g.powerPct, "#facc15"));
        const hottest = Math.max((_a = g.temp) != null ? _a : -1, (_b = g.hotSpot) != null ? _b : -1);
        if (hottest >= 0) {
          const max = g.tempMax || (g.hotSpot != null ? 110 : 100);
          list.push(meter(tp("Temperature"), `${Math.round(hottest)} / ${Math.round(max)}\xB0C`, hottest / max * 100, heat(hottest, max)));
        }
        rows.replaceChildren(...list);
        chips.replaceChildren(...[
          g.clock != null ? tpv("Core {n} MHz", { n: Math.round(g.clock) }) : null,
          g.memClock != null ? tpv("Memory {n} MHz", { n: Math.round(g.memClock) }) : null,
          g.fan != null ? tpv("Fan {n}%", { n: Math.round(g.fan) }) + (g.fanRpm != null ? ` \xB7 ${Math.round(g.fanRpm)} rpm` : "") : g.fanRpm != null ? tpv("Fan {n} rpm", { n: Math.round(g.fanRpm) }) : null,
          g.driver ? `Driver ${g.driver}` : null,
          g.source ? g.source.split("+").map((x) => GPU_SOURCE[x] || x).join(" + ") : null
        ].filter(Boolean).map((t2) => h("span", "chip", t2)));
      }
    };
  }
};
