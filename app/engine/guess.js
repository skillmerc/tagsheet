const set = (s) => new Set(s.split(" "));
const LINK = set("link links url urls uri href hyperlink permalink website webpage web homepage");
const PICTURE = set("image images img photo photos picture pictures thumbnail logo src");
const THING = set("item items product products article articles artikel produkt producto produit asset device equipment part material tool model book component");
const NAME = set("name names title titel label designation bezeichnung nombre nom naam titulo");
const TEXT = set("text description desc details beschreibung descripcion omschrijving beskrywing");
const PERSON = set("guest attendee delegate visitor student employee member speaker");
const PLACE = set("sku shelf bin rack aisle room location table seat");
const ID = set("sku tag code barcode ean upc gtin isbn serial id ref reference");
const NUMBER = set("number no nr num"), NUMBERED = set("serial stock order badge ticket invoice batch lot inventory bestell artikel");
const OTHER = set("supplier vendor brand company shop store webshop file user domain sheet server host network owner account customer client department");
const NOT_A_NAME = set("type category class group price cost qty quantity count date status weight size colour color unit currency total tax vat tags");
const SECRET = set("password pass passwort passphrase psk");

const wordsOf = (h) => String(h ?? "").replace(/([\p{Ll}\d])(\p{Lu})/gu, "$1 $2").replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const isAddress = (c) => /^(https?:\/\/|www\.)\S+$/i.test(c);
const count = (c, re) => (c.match(re) || []).length;
const isWords = (c) => count(c, /\p{L}/gu) > count(c, /\d/g) && !isAddress(c) && !/^[\p{L}\d]+([-_][\p{L}\d]+)+$/u.test(c);
const isCode = (c) => /^[\p{L}\d]+([-_/][\p{L}\d]+)*$/u.test(c) && count(c, /\d/g) >= 3 && !/^([1-9]\d{0,3}|0\d{8,9}|\d{1,4}[-/]\d{1,2}[-/]\d{1,4}|(r|rs|kr|usd|eur|gbp|zar)\d+)$/i.test(c);

function columns(head, rows = []) {
  const some = []; for (const r of rows) { if (r.some((c) => String(c ?? "").trim())) some.push(r); if (some.length === 60) break; }
  return head.map((h, i) => {
    const w = wordsOf(h), any = (s) => w.some((x) => s.has(x)), cells = some.map((r) => String(r[i] ?? "").trim()).filter(Boolean);
    const share = (t) => (cells.length ? cells.filter(t).length / cells.length : 0), links = share(isAddress) >= 0.5, numbered = any(NUMBER) && (any(THING) || any(NUMBERED));
    const c = { h, w, any, links, words: cells.length ? share(isWords) : 1, filled: some.length ? cells.length / some.length : 1, own: new Set(cells).size === cells.length, long: cells.length > 0 && cells.reduce((n, x) => n + x.length, 0) / cells.length > 60 };
    c.named = any(LINK) && !any(NAME) && !any(TEXT);
    c.id = !links && !c.named && (any(ID) || numbered || (w.length === 1 && any(THING) && c.words < 0.3)
      || (/^Column \d+$/.test(h) && c.own && share(isCode) >= 0.9));
    c.label = !links && !c.named && !any(PICTURE) && !any(SECRET);
    return c;
  });
}
const best = (list, score) => list.reduce((b, c) => { const s = score(c); return s > b.s ? { s, c } : b; }, { s: 0, c: null }).c;
const linkScore = (c) => (c.links ? 3 : 0) + (c.named || (c.w.at(-1) === "page" && c.links) ? 2 : 0) - (c.any(PICTURE) ? 4 : 0);
const ID_RANK = ["sku", "tag", "code", "barcode"];
const idScore = (c) => (c.id ? 10 - (ID_RANK.findIndex((x) => c.w.includes(x)) + 1 || 9) : 0);
function nameScore(c) {
  if (!c.label || c.any(NOT_A_NAME) || c.any(ID) || c.any(NUMBER)) return 0;
  const name = c.any(NAME), thing = c.any(THING), text = c.any(TEXT);
  let s = c.any(OTHER) ? (name ? 30 : 0) : thing && name ? 100 : name && c.w.length === 1 ? 90 : thing ? (text ? 80 : 85) : text ? 75 : name ? 70 : c.any(PERSON) ? 60 : c.any(PLACE) ? 40 : 0;
  if (c.words < 0.3 && s > 40) s *= 0.4; if (c.filled < 0.5) s *= 0.5; if (c.long) s *= 0.5;
  return s;
}

export function guessSpec(head, rows = []) {
  const cols = columns(head, rows), find = (re) => head.find((h) => re.test(h)) || "";
  const pass = find(/pass|key/i), ssid = find(/ssid|wi-?fi name/i) || (pass && find(/network/i));
  if (ssid) return { type: "wifi", fields: { ssid, password: pass, security: find(/security|encryption|auth/i), hidden: find(/hidden/i) } };
  const link = best(cols, linkScore);
  if (link) return { type: "link", fields: { link: link.h } };
  return { type: "text", fields: { text: best(cols, (c) => (c.own && c.filled > 0.9 ? idScore(c) : 0))?.h || head[0] || "" } };
}

export function guessLines(head, rows = [], spec = guessSpec(head, rows)) {
  const cols = columns(head, rows), able = cols.filter((c) => c.label && c.h !== (spec.type === "link" ? spec.fields.link : null));
  const one = best(able, nameScore) || able.find((c) => c.words >= 0.5 && !c.any(NOT_A_NAME)) || able[0];
  if (!one) return ["", ""];
  const rest = able.filter((c) => c !== one), last = one.w.includes("first") && rest.find((c) => ["last", "surname", "family"].some((x) => c.w.includes(x)));
  const two = last || rest.find((c) => c.any(PLACE)) || rest.find((c) => c.id);
  return [one.h, two?.h || (spec.type === "wifi" && one.h !== spec.fields.ssid ? spec.fields.ssid : "")];
}

export const guessId = (head, rows = []) => best(columns(head, rows), idScore)?.h || "";
