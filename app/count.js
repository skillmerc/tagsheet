
export const COLLECTOR = "https://api.skillmerc.com/t";
export const OPT_OUT_KEY = "skillmerc-count";
const cut = (v, n = 200) => (v == null ? "" : String(v)).slice(0, n);

export function productHost(cfg) {
  try { return new URL(cfg.landingUrl).hostname; } catch { return ""; }
}

export function productBase(cfg) {
  try { const p = new URL(cfg.landingUrl).pathname; return p.endsWith("/") ? p : p + "/"; } catch { return "/"; }
}

export function productKey(cfg) {
  const h = productHost(cfg), base = productBase(cfg);
  if (!h || base === "/") return h;
  return `${cfg.slug || base.split("/").filter(Boolean)[0]}.${h}`;
}

export function silentReason(cfg, { nav = {}, win = {}, loc = {}, storage = null } = {}) {
  const host = productHost(cfg);
  if (!host || loc.hostname !== host || loc.protocol !== "https:") return "not the product host";
  const base = productBase(cfg);
  if (base !== "/" && !String(loc.pathname || "").startsWith(base)) return "not the product folder";
  if (nav.webdriver === true) return "automation";
  let q; try { q = new URLSearchParams(loc.search || ""); } catch { q = new URLSearchParams(); }
  if (q.has("test")) { try { storage?.setItem(OPT_OUT_KEY, "off"); } catch {} return "test address"; }
  try { if (storage?.getItem(OPT_OUT_KEY) === "off") return "marked as ours"; } catch {}
  if (nav.doNotTrack === "1" || nav.doNotTrack === "yes" || win.doNotTrack === "1" || nav.msDoNotTrack === "1" || nav.globalPrivacyControl === true) return "do not track";
  return "";
}

export function refOf(referrer, host, base = "/") {
  try { if (!referrer) return ""; const u = new URL(referrer); return u.hostname === host && u.pathname.startsWith(base) ? "" : u.hostname + u.pathname; } catch { return ""; }
}

export function payload(ctx, place, e) {
  const q = new URLSearchParams(ctx.search || "");
  return {
    v: 1, id: cut(ctx.id, 40), e, p: `/${ctx.host}/${place === "app" ? "app/" : ""}`,
    r: refOf(ctx.referrer, ctx.site || ctx.host, ctx.base || "/"), us: cut(q.get("utm_source")), um: cut(q.get("utm_medium")), uc: cut(q.get("utm_campaign")),
    w: Number.isFinite(ctx.width) ? Math.round(ctx.width) : 0, tz: cut(ctx.tz, 64), l: cut(ctx.lang, 35), t: "", z: "",
  };
}

export function createCounter(cfg, place, env = {}) {
  const g = typeof globalThis === "object" ? globalThis : {};
  const nav = env.nav || g.navigator || {}, win = env.win || g.window || {}, loc = env.loc || g.location || {}, doc = env.doc || g.document || {};
  let storage = env.storage || null; if (!storage) { try { storage = g.localStorage || null; } catch { storage = null; } }
  const random = env.random || Math.random;
  const sent = [];
  let reason = "off", ctx = null;
  try {
    reason = silentReason(cfg, { nav, win, loc, storage });
    let tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch {}
    ctx = { id: random().toString(36).slice(2, 10) + random().toString(36).slice(2, 6), host: productKey(cfg), site: productHost(cfg), base: productBase(cfg), referrer: doc.referrer || "",
      search: loc.search || "", width: Number(win.innerWidth) || 0, tz, lang: nav.language || "" };
  } catch { reason = "off"; }
  const transmit = env.send || ((url, body) => {
    try { g.fetch(url, { method: "POST", body, mode: "no-cors", keepalive: true, credentials: "omit", referrerPolicy: "strict-origin", headers: { "content-type": "text/plain" } }).catch(() => {}); } catch {}
  });
  const fire = (e) => {
    if (reason) return;
    try { const o = payload(ctx, place, e); sent.push(o); transmit(COLLECTOR, JSON.stringify(o)); } catch {}
  };
  let viewed = false;
  return {
    sent,
    get on() { return !reason; },
    get reason() { return reason; },
    view() { if (!viewed) { viewed = true; fire("view"); } },
    loaded() { fire("pick"); },
    finish() { fire("finish"); },
  };
}
