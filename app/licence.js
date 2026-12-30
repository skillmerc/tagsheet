import { t } from "./strings.js";
import APP from "./config.js";

export function licenceConfig(app = APP) {
  return { apiBase: "https://api.freemius.com/v1", productId: app.freemius?.productId || null, seatsPerKey: app.seatsPerKey ?? 5 };
}
export const LICENCE_CONFIG = Object.freeze(licenceConfig());

export const STORAGE_ITEM = `${APP.slug}.licence`;
export const VALIDATE_EVERY_MS = 24 * 60 * 60 * 1000;
export const TIMEOUT_MS = 8000;
export const STALE_AFTER_MS = 7 * VALIDATE_EVERY_MS;
export const STOP_CODES = Object.freeze(["invalid_license_key", "license_expired", "license_not_found", "install_not_found"]);
const SEAT_CODES = ["license_utilized"];
const STOP_REASON = { invalid_license_key: "cancelled_or_freed", license_expired: "expired", license_not_found: "not_found", install_not_found: "not_found" };

export function freemiusTime(s) {
  if (!s || typeof s !== "string") return null;
  const ms = Date.parse(s.includes("T") ? s : `${s.replace(" ", "T")}Z`);
  return Number.isFinite(ms) ? ms : null;
}

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

export function createLicence({ fetchFn, storage, now = () => Date.now(), random = (n) => crypto.getRandomValues(new Uint8Array(n)), config = LICENCE_CONFIG, timeoutMs = TIMEOUT_MS, version = APP.version } = {}) {
  if (typeof fetchFn !== "function" || !storage) throw new TypeError("createLicence needs fetchFn and storage");

  function load() {
    try { const s = JSON.parse(storage.get(STORAGE_ITEM) || "null"); return s && typeof s === "object" ? s : { status: "free" }; } catch { return { status: "free" }; }
  }
  function save(s) { storage.set(STORAGE_ITEM, JSON.stringify(s)); }
  const base = () => `${config.apiBase}/products/${encodeURIComponent(config.productId)}`;

  async function call(method, url, body) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    let timer = null;
    const timeout = new Promise((resolve) => { timer = setTimeout(() => { ctl?.abort(); resolve({ kind: "trouble" }); }, timeoutMs); });
    const run = (async () => {
      let res;
      try {
        res = await fetchFn(url, {
          method, signal: ctl?.signal, referrerPolicy: "no-referrer", credentials: "omit", cache: "no-store", mode: "cors",
          headers: body ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch { return { kind: "trouble" }; }
      if (res.status >= 500 || res.status === 429) return { kind: "trouble" };
      if (!/json/i.test(res.headers?.get?.("content-type") || "")) return { kind: "trouble" };
      let data;
      try { data = await res.json(); } catch { return { kind: "trouble" }; }
      if (!data || typeof data !== "object") return { kind: "trouble" };
      if (res.ok && !data.error) return { kind: "ok", data };
      const code = data.error && typeof data.error.code === "string" ? data.error.code : null;
      return code ? { kind: "error", code } : { kind: "trouble" };
    })();
    try { return await Promise.race([run, timeout]); } finally { clearTimeout(timer); }
  }

  function licenceFields(lic) {
    return {
      licenceId: lic.id != null ? String(lic.id) : null,
      planId: lic.plan_id != null ? String(lic.plan_id) : null,
      expiration: typeof lic.expiration === "string" ? lic.expiration : null,
      blockFeatures: lic.is_block_features !== false,
      cancelled: lic.is_cancelled === true,
      quota: num(lic.quota),
      activated: num(lic.activated),
    };
  }

  function stop(s, reason) {
    const { key, ...rest } = s;
    const next = { ...rest, keyEnding: key ? String(key).slice(-4) : s.keyEnding ?? null, status: "stopped", reason, lastCheckedAt: now() };
    save(next);
    return { ok: true, pro: false, stopped: true, message: { title: t("lic.stopped.title"), body: t("lic.stopped.body") } };
  }

  const trouble = () => ({ ok: false, code: "trouble", message: { title: t("lic.trouble.title"), body: t("lic.trouble.body") } });
  const holdsInstall = (s) => s.status === "active" && !!s.key && !!s.installId;
  let inFlight = null;

  async function activateOnce(key) {
    let s = load();
    if (holdsInstall(s)) {
      if (s.key === key) {
        const v = await api.validate({ force: true });
        if (!v.stopped && api.status().pro) return { ok: true, code: "already-active", message: { title: t("lic.activated.title"), body: t("lic.activated.body") } };
      } else {
        const r = await call("POST", `${base()}/licenses/deactivate.json`, { uid: s.uid, install_id: Number(s.installId), license_key: s.key });
        if (r.kind === "trouble") return trouble();
      }
      const uidNow = load().uid;
      save(uidNow ? { uid: uidNow, status: "free" } : { status: "free" });
      s = load();
    }
    const uid = /^[0-9a-f]{32}$/.test(s.uid || "") ? s.uid : hex(random(16));
    if (uid !== s.uid) save({ ...s, uid });
    const r = await call("POST", `${base()}/licenses/activate.json`, { uid, license_key: key, title: APP.name, version });
    if (r.kind === "trouble") return { ok: false, code: "trouble", message: { title: t("lic.trouble.title"), body: t("lic.troubleSent.body") } };
    if (r.kind === "error") {
      const which = r.code === "invalid_license_key" || r.code === "license_not_found" ? "wrongKey" : SEAT_CODES.includes(r.code) ? "seats" : r.code === "license_expired" ? "ended" : "other";
      return { ok: false, code: r.code, message: { title: t(`lic.${which}.title`, { n: config.seatsPerKey }), body: t(`lic.${which}.body`) } };
    }
    const installId = r.data.install_id != null ? String(r.data.install_id) : null;
    if (!installId) return trouble();
    const at = now();
    save({ uid, key, installId, licenceId: r.data.license_id != null ? String(r.data.license_id) : null, planId: r.data.license_plan_id != null ? String(r.data.license_plan_id) : null,
      planName: typeof r.data.license_plan_name === "string" ? r.data.license_plan_name : null, expiration: null, quota: null, activated: null,
      status: "active", reason: null, activatedAt: at, lastOkAt: at, lastCheckedAt: null });
    await api.validate({ force: true });
    const st = api.status();
    return { ok: st.pro, code: st.pro ? "active" : "stopped", message: st.pro ? { title: t("lic.activated.title"), body: t("lic.activated.body") } : { title: t("lic.stopped.title"), body: t("lic.stopped.body") } };
  }

  const api = {
    STORAGE_ITEM,

    async activate(rawKey) {
      const key = String(rawKey ?? "").trim();
      if (!key) return { ok: false, code: "empty", message: { title: t("lic.empty.title"), body: t("lic.empty.body") } };
      if (!config.productId) return { ok: false, code: "not-on-sale", message: { title: t("lic.notOnSale.title"), body: t("lic.notOnSale.body") } };
      if (inFlight) return inFlight;
      const p = activateOnce(key);
      inFlight = p;
      try { return await p; } finally { if (inFlight === p) inFlight = null; }
    },

    async validate({ force = false } = {}) {
      const s = load();
      if (s.status !== "active" || !s.key || !s.installId || !config.productId) return { ok: true, skipped: true, pro: s.status === "active" && !!s.key && !!s.installId };
      if (!force && s.lastCheckedAt && now() - s.lastCheckedAt < VALIDATE_EVERY_MS) return { ok: true, skipped: true, pro: true };
      const q = new URLSearchParams({ uid: s.uid, license_key: s.key });
      const r = await call("GET", `${base()}/installs/${encodeURIComponent(s.installId)}/license.json?${q}`);
      if (r.kind === "trouble") { save({ ...s, note: "trouble" }); return { ok: false, pro: true, trouble: true, message: { title: t("lic.checkTrouble"), body: "" } }; }
      if (r.kind === "error") {
        if (STOP_CODES.includes(r.code)) return stop(s, STOP_REASON[r.code]);
        save({ ...s, note: "trouble" });
        return { ok: false, pro: true, trouble: true, message: { title: t("lic.checkTrouble"), body: "" } };
      }
      const f = licenceFields(r.data);
      const exp = freemiusTime(f.expiration);
      if (f.cancelled) return stop(s, "cancelled");
      if (exp !== null && exp < now() && f.blockFeatures) return stop(s, "expired");
      const at = now();
      save({ ...s, licenceId: f.licenceId ?? s.licenceId, planId: f.planId ?? s.planId, expiration: f.expiration, quota: f.quota, activated: f.activated, status: "active", reason: null, lastOkAt: at, lastCheckedAt: at, note: null });
      return { ok: true, pro: true };
    },

    async deactivate() {
      const s = load();
      let reached = true;
      if (s.key && s.installId && config.productId) {
        const r = await call("POST", `${base()}/licenses/deactivate.json`, { uid: s.uid, install_id: Number(s.installId), license_key: s.key });
        reached = r.kind !== "trouble";
      }
      save(s.uid ? { uid: s.uid, status: "free" } : { status: "free" });
      return reached
        ? { ok: true, seatMayBeHeld: false, message: { title: t("lic.freed.title"), body: t("lic.freed.body") } }
        : { ok: true, seatMayBeHeld: true, message: { title: t("lic.freed.title"), body: t("lic.freedOffline.body") } };
    },

    status() {
      const s = load();
      const keyEnding = s.key ? String(s.key).slice(-4) : s.keyEnding ?? null;
      if (s.status === "active" && s.key && s.installId) {
        const stale = s.lastOkAt && now() - s.lastOkAt > STALE_AFTER_MS;
        const of = s.quota ?? config.seatsPerKey;
        return { pro: true, label: stale ? t("lic.label.stale") : t("lic.label.pro"), detail: t(stale ? "lic.detail.stale" : "lic.detail.pro", { ending: keyEnding }),
          seats: s.activated != null && of != null ? { used: s.activated, of } : null, keyEnding, trouble: s.note === "trouble" };
      }
      if (s.status === "stopped") return { pro: false, label: t("lic.label.stopped"), detail: t("lic.stopped.body"), seats: null, keyEnding };
      return { pro: false, label: t("lic.label.free"), detail: t("lic.detail.free"), seats: null, keyEnding: null };
    },
    hasKey: () => !!load().key,
  };
  return api;
}

export function browserLicence() {
  const ls = globalThis.localStorage;
  const storage = { get: (k) => { try { return ls.getItem(k); } catch { return null; } }, set: (k, v) => { try { ls.setItem(k, v); } catch {} }, remove: (k) => { try { ls.removeItem(k); } catch {} } };
  return createLicence({ fetchFn: (url, init) => globalThis.fetch(url, init), storage });
}
