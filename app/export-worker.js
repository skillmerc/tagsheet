// The export off the page: the ZIP and the label PDF for up to 5,000 rows run here, so the tab keeps answering
// while the codes are made and read back. Messages in: { kind: "zip" | "pdf", table, opts } or { stop: true }.
// Messages out: { progress: [done, total, text] }, { done: result } (bytes transferred, not copied), { error, code }.
import "./worker-lock.js"; // first: no network from here on
import { exportZip, makeLabelsPdf } from "./engine/run.js";

let ctl = null;
self.postMessage({ ready: true }); // the page falls back to itself if this never arrives
self.onmessage = async (e) => {
  const m = e.data || {};
  if (m.stop) { ctl?.abort(); return; }
  ctl = new AbortController();
  try {
    const onProgress = (n, t, text) => self.postMessage({ progress: [n, t, text || ""] });
    if (m.kind === "zip") {
      const out = await exportZip(m.table, { ...m.opts, signal: ctl.signal, onProgress });
      self.postMessage({ done: { parts: out.parts, results: out.results.map((r) => ({ file: r.file, row: r.row, pass: r.pass })), passed: out.passed, failed: out.failed } }, [...new Set(out.parts.map((p) => p.buffer))]);
    } else {
      const out = await makeLabelsPdf(m.labels, { ...m.opts, signal: ctl.signal, onProgress });
      self.postMessage({ done: out }, [out.bytes.buffer]);
    }
  } catch (err) { self.postMessage({ error: String(err?.message || err), code: err?.code || "" }); }
};
