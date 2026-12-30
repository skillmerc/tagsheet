import { payloadFor, isLink, FIELDS } from "./payload.js";
import { fitsSize } from "./qr.js";

export const WORDS = {
  empty: (n, what) => `Row ${n}: no ${what} in this row, so it gets no label.`,
  emptyCol: (n, col) => `Row ${n}: ${/^Column \d+$/.test(col) ? col : `the "${col}" column`} is empty, so it gets no label.`,
  blank: (n) => `${n} blank row${n === 1 ? "" : "s"} skipped.`,
  summary: ({ total, ok }) => `${ok} of ${total} rows ready for a label.` + (total > ok ? ` ${total - ok} need${total - ok === 1 ? "s" : ""} a look.` : " Every row checked."),
  duplicate: (n, first) => `Row ${n}: the same code as row ${first}. Two labels would scan the same.`,
  tooLong: (n, what, mm) => `Row ${n}: this ${what} is too long for a ${mm} mm code. Make the code bigger or the ${what} shorter.`,
  notLink: (n) => `Row ${n}: this is not a link. A link starts with https:// and has no spaces.`,
  missing: (names) => `No column called ${names.map((x) => `"${x}"`).join(", ")}. Pick a column or fix the pattern.`,
};
const WHAT = { link: "link", text: "text", wifi: "network name", vcard: "name", email: "email address", phone: "phone number" };

export function checkRows(table, spec, { sizeMm = 20, ecc = "M" } = {}) {
  const { head, rows, firstRow = 2 } = table, seen = new Map(), out = [];
  const what = WHAT[spec.type] || "text"; let missing = [];
  const fitCache = new Map();
  const src = String(spec.fields?.[(FIELDS[spec.type] || FIELDS.link)[0]] ?? "");
  const names = (src.includes("{") ? [...src.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]) : [src]).map((x) => x.trim().toLowerCase());
  const col = head.find((h) => names.includes(h.trim().toLowerCase()));
  let blank = 0;
  rows.forEach((r, i) => {
    if (r.every((c) => !String(c ?? "").trim())) { blank++; return; }
    const n = firstRow + i, p = payloadFor(spec, head, r), problems = [], notes = [];
    if (p.missing.length) missing = p.missing;
    if (!p.main.trim()) problems.push({ kind: "empty", text: col ? WORDS.emptyCol(n, col) : WORDS.empty(n, what) });
    else {
      if (spec.type === "link" && !isLink(p.data)) problems.push({ kind: "notLink", text: WORDS.notLink(n) });
      const k = p.data;
      if (seen.has(k)) (spec.type === "wifi" ? notes : problems).push({ kind: "duplicate", text: WORDS.duplicate(n, seen.get(k)) }); else seen.set(k, n);
      const len = new TextEncoder().encode(p.data).length;
      let fit = fitCache.get(len);
      if (!fit) { fit = fitsSize(p.data, sizeMm, ecc); fitCache.set(len, fit); }
      if (!fit.ok) problems.push({ kind: "tooLong", text: WORDS.tooLong(n, what, sizeMm) });
    }
    out.push({ index: i, row: n, data: p.data, ok: !problems.length, problems, notes });
  });
  const counts = { total: out.length, ok: out.filter((x) => x.ok).length, blank };
  counts.problems = counts.total - counts.ok;
  return { rows: out, counts, missing: missing.length ? WORDS.missing(missing) : "" };
}
