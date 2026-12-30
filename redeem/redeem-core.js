export const REDEEM_API = "https://api.skillmerc.com/api/redeem";
export const TIMEOUT_MS = 80000;
export const CODE_RE = /^[A-Z0-9_-]{6,40}$/;
export const SHOW = Object.freeze(["used", "busy", "stuck", "email", "rate"]);
export const ACCOUNT_SHOW = Object.freeze(["password", "name", "account"]);
export const PW_MIN = 10, PW_MAX = 128, NAME_MAX = 80;
export const WORDS = Object.freeze({
  badCode: "Not redeemed: that does not look like a deal code. Codes are letters and numbers only. Check the code from your purchase and type it again.",
  badEmail: "Please enter a valid email address. We send your key there as a backup.",
  honeypot: "That code did not work. Check it and try again.",
  noKey: "Your key was made but this page could not show it. It is on its way to your email.",
  badName: "Please enter your name (up to 80 characters).",
  badPassword: "Choose a password of 10 to 128 characters that is not your email and not a common password.",
});

export function normCode(v) {
  const s = String(v ?? "").replace(/\s+/g, "").toUpperCase();
  return CODE_RE.test(s) ? s : null;
}
export const validEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(v ?? "").trim());

export function checkoutUrl(base, { code, email, name }) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  const p = new URLSearchParams({ coupon: code, hide_coupon: "true", user_email: String(email ?? "").trim() });
  if (parts.length) { p.set("user_firstname", parts[0]); if (parts.length > 1) p.set("user_lastname", parts.slice(1).join(" ")); }
  return base + (base.indexOf("?") < 0 ? "?" : "&") + p.toString();
}

export async function requestKey({ fetchFn, api = REDEEM_API, product, checkout, code, email, name = "", website = "", timeoutMs = TIMEOUT_MS, accounts = false, password = "" }) {
  const c = normCode(code);
  if (!c) return { step: "bad-code", message: WORDS.badCode };
  const mail = String(email ?? "").trim();
  if (!validEmail(mail)) return { step: "bad-email", message: WORDS.badEmail };
  if (accounts) {
    const nm = String(name ?? "").trim();
    if (!nm || nm.length > NAME_MAX) return { step: "bad-name", message: WORDS.badName };
    const pw = String(password ?? "");
    if (pw.length < PW_MIN || pw.length > PW_MAX) return { step: "bad-password", message: WORDS.badPassword };
  }
  if (String(website ?? "").trim() !== "") return { step: "honeypot", message: WORDS.honeypot };
  const toCheckout = (why) => ({ step: "checkout", why, url: checkoutUrl(checkout, { code: c, email: mail, name }) });
  if (!product || typeof fetchFn !== "function") return toCheckout("off");
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => { ctl?.abort(); resolve(null); }, timeoutMs); });
  const ask = (async () => {
    try {
      const res = await fetchFn(api, {
        method: "POST", mode: "cors", credentials: "omit", cache: "no-store", referrerPolicy: "strict-origin", signal: ctl?.signal,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ product, code: c, email: mail, name: String(name ?? "").trim().slice(0, NAME_MAX), ...(accounts ? { password: String(password) } : {}), website: "" }),
      });
      if (!/json/i.test(res.headers?.get?.("content-type") || "")) return { res, data: null };
      let data = null; try { data = await res.json(); } catch { data = null; }
      return { res, data };
    } catch { return null; }
  })();
  let a;
  try { a = await Promise.race([ask, late]); } finally { clearTimeout(timer); }
  if (!a) return toCheckout("no answer");
  const { res, data } = a;
  if (!data || typeof data !== "object") return toCheckout(`status ${res.status}`);
  if (res.status === 200 && data.ok === true) {
    if (typeof data.key === "string" && data.key.trim()) return { step: "key", key: data.key.trim(), message: typeof data.message === "string" ? data.message : "Pro key ready.", ...(accounts ? { account: !!data.account } : {}) };
    return { step: "show", error: "stuck", message: WORDS.noKey };
  }
  if ((SHOW.includes(data.error) || (accounts && ACCOUNT_SHOW.includes(data.error))) && typeof data.message === "string") return { step: "show", error: data.error, message: data.message };
  return toCheckout(typeof data.error === "string" ? data.error : `status ${res.status}`);
}
