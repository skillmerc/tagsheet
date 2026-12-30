
export const TYPES = ["link", "text", "wifi", "vcard", "email", "phone"];
export const FIELDS = {
  link: ["link"],
  text: ["text"],
  wifi: ["ssid", "password", "security", "hidden"],
  vcard: ["name", "org", "title", "phone", "email", "url", "address"],
  email: ["email", "subject"],
  phone: ["phone"],
};

const key = (s) => String(s ?? "").trim().toLowerCase();

export function fillPattern(pattern, head, row) {
  const p = String(pattern ?? "");
  const idx = new Map(head.map((h, i) => [key(h), i]));
  const missing = [];
  if (!p.includes("{")) {
    const i = idx.get(key(p));
    if (i === undefined) { if (p.trim()) missing.push(p.trim()); return { value: "", missing }; }
    return { value: String(row[i] ?? "").trim(), missing };
  }
  const value = p.replace(/\{([^{}]+)\}/g, (m, name) => {
    const i = idx.get(key(name)); if (i === undefined) { missing.push(name.trim()); return ""; }
    return String(row[i] ?? "").trim();
  });
  return { value, missing };
}

export const wifiEscape = (s) => String(s ?? "").replace(/([\\;,:"])/g, "\\$1");
function wifiSplit(body) {
  const out = {}; let cur = "", esc = false;
  const take = () => { const i = cur.indexOf(":"); if (i > 0) out[cur.slice(0, i)] = cur.slice(i + 1); cur = ""; };
  for (const ch of body) {
    if (esc) { cur += "\u0000" + ch; esc = false; } else if (ch === "\\") esc = true; else if (ch === ";") take(); else cur += ch;
  }
  if (cur) take();
  for (const k of Object.keys(out)) out[k] = out[k].replace(/\u0000(.)/g, "$1");
  return out;
}
export function buildWifi({ ssid, password = "", security = "", hidden = "" }) {
  let T = key(security) || (password ? "wpa" : "nopass");
  T = T.startsWith("wep") ? "WEP" : T === "nopass" || T === "none" || T === "open" ? "nopass" : "WPA";
  const H = /^(1|true|yes|y|hidden)$/i.test(String(hidden).trim()) ? "H:true;" : "";
  return `WIFI:T:${T};S:${wifiEscape(ssid)};${T === "nopass" ? "" : `P:${wifiEscape(password)};`}${H};`;
}
export function parseWifi(s) {
  if (!String(s).startsWith("WIFI:")) return null;
  const f = wifiSplit(String(s).slice(5));
  return { ssid: f.S ?? "", password: f.P ?? "", security: f.T ?? "", hidden: f.H === "true" };
}

export const vEscape = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const vUnescape = (s) => s.replace(/\\(.)/g, (m, c) => (c === "n" || c === "N" ? "\n" : c));
function nameParts(name) {
  const n = String(name ?? "").trim();
  if (n.includes(",")) { const [fam, ...rest] = n.split(","); return [fam.trim(), rest.join(",").trim()]; }
  const w = n.split(/\s+/); return w.length > 1 ? [w.pop(), w.join(" ")] : [n, ""];
}
export function buildVcard({ name, org = "", title = "", phone = "", email = "", url = "", address = "" }) {
  const [fam, given] = nameParts(name);
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${vEscape(fam)};${vEscape(given)};;;`, `FN:${vEscape(String(name ?? "").trim())}`];
  if (org) lines.push(`ORG:${vEscape(org)}`);
  if (title) lines.push(`TITLE:${vEscape(title)}`);
  if (phone) lines.push(`TEL;TYPE=WORK,VOICE:${vEscape(phone)}`);
  if (email) lines.push(`EMAIL;TYPE=INTERNET:${vEscape(email)}`);
  if (url) lines.push(`URL:${vEscape(url)}`);
  if (address) lines.push(`ADR;TYPE=WORK:;;${vEscape(address)};;;;`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}
export function parseVcard(s) {
  const t = String(s); if (!t.startsWith("BEGIN:VCARD")) return null;
  const out = {};
  for (const line of t.split(/\r?\n/)) {
    const i = line.indexOf(":"); if (i < 0) continue;
    const prop = line.slice(0, i).split(";")[0].toUpperCase(), val = line.slice(i + 1);
    if (prop === "FN") out.name = vUnescape(val);
    else if (prop === "ORG") out.org = vUnescape(val);
    else if (prop === "TITLE") out.title = vUnescape(val);
    else if (prop === "TEL") out.phone = vUnescape(val);
    else if (prop === "EMAIL") out.email = vUnescape(val);
    else if (prop === "URL") out.url = vUnescape(val);
    else if (prop === "N") out.n = val;
  }
  return out;
}

export const buildEmail = ({ email, subject = "" }) => `mailto:${String(email).trim()}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
export const buildPhone = ({ phone }) => `tel:${String(phone).replace(/[^\d+*#]/g, "")}`;
export const isLink = (s) => { try { const u = new URL(String(s).trim()); return (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname && !/\s/.test(String(s).trim()); } catch { return false; } };

export function payloadFor(spec, head, row) {
  const type = TYPES.includes(spec?.type) ? spec.type : "link";
  const vals = {}; const missing = [];
  for (const f of FIELDS[type]) {
    const src = spec.fields?.[f];
    if (src == null || src === "") { vals[f] = ""; continue; }
    const r = fillPattern(src, head, row); vals[f] = r.value; missing.push(...r.missing);
  }
  const main = vals[FIELDS[type][0]];
  let data = "";
  if (main) {
    if (type === "link" || type === "text") data = main;
    else if (type === "wifi") data = buildWifi(vals);
    else if (type === "vcard") data = buildVcard(vals);
    else if (type === "email") data = buildEmail(vals);
    else if (type === "phone") data = buildPhone(vals);
  }
  return { data, main, missing: [...new Set(missing)] };
}
