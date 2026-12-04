// The two exports as plain functions that run the same in the page, in a Web Worker (export-worker.js) and in Node
// tests: the ZIP (export.js) and the label sheet PDF (each code made in the chosen style and read back, then sheet.js).
import { exportZip } from "./export.js";
import { makeSheetPdf, layoutById, customLayout } from "./sheet.js";
import { makeStyled } from "./style.js";

export { exportZip };
const stopped = () => Object.assign(new Error("stopped"), { code: "stopped" });

/** A layout from a plain description: { id } for a built-in one, or { id: "custom", custom: {...} }. */
export function layoutFrom(d) {
  if (d && typeof d === "object" && d.id && d.id !== "custom") { const l = layoutById(d.id); if (l) return l; }
  if (d && d.id === "custom") return customLayout(d.custom || {});
  return d; // already a layout object
}

/** labels: [{ data, lines }]. opts: { layout, offset, startAt, style, onProgress(done, total), signal }.
 * Returns { bytes, pages, failed, count }. Progress: 0 to 80% making and checking codes, 80 to 100% the PDF. */
export async function makeLabelsPdf(labels, { layout, offset = {}, startAt = 1, style = {}, onProgress, signal } = {}) {
  const lay = layoutFrom(layout), made = [];
  let failed = 0;
  for (let i = 0; i < labels.length; i++) {
    if (signal?.aborted) throw stopped();
    const m = makeStyled(labels[i].data, style); if (!m.pass) failed++;
    made.push({ data: labels[i].data, lines: labels[i].lines, matrix: m.matrix });
    if (onProgress && (i % 20 === 19 || i === labels.length - 1)) { onProgress(Math.round(((i + 1) / labels.length) * 80), 100, `Checking label ${i + 1} of ${labels.length}...`); await new Promise((r) => setTimeout(r, 0)); }
  }
  const out = await makeSheetPdf(made, { layout: lay, offset, startAt, style, signal, onProgress: (n, t) => onProgress?.(80 + Math.round((n / t) * 20), 100, "Laying out the sheets...") });
  return { bytes: out.bytes, pages: out.pages, failed, count: made.length };
}
