import { exportZip, makeLabelsPdf } from "./engine/run.js";

export const workerReady = () => typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
const stopped = () => Object.assign(new Error("stopped"), { code: "stopped" });

function onPage(kind, job, { onProgress, signal }) {
  return kind === "zip" ? exportZip(job.table, { ...job.opts, signal, onProgress }) : makeLabelsPdf(job.labels, { ...job.opts, signal, onProgress });
}

export const STALL_MS = 20000;
export const READY_MS = 4000;

const mark = (path) => { try { document.documentElement.dataset.exportPath = path; } catch {} };

export function runExport(kind, job, { onProgress, signal } = {}) {
  const page = () => { mark("page"); return onPage(kind, job, { onProgress, signal }); };
  if (!workerReady()) return page();
  return new Promise((resolve, reject) => {
    let w, started = false, timer = 0;
    try { w = new Worker(new URL("./export-worker.js", import.meta.url), { type: "module" }); } catch { resolve(page()); return; }
    const end = () => { clearTimeout(timer); w.terminate(); signal?.removeEventListener("abort", stop); };
    const stop = () => { w.postMessage({ stop: true }); end(); reject(stopped()); };
    const fallBack = () => { end(); resolve(page()); };
    timer = setTimeout(() => { if (!started) fallBack(); }, READY_MS);
    signal?.addEventListener("abort", stop);
    w.onmessage = (e) => {
      const m = e.data;
      if (!started) { started = true; mark("worker"); }
      clearTimeout(timer); timer = setTimeout(() => { mark("page"); fallBack(); }, STALL_MS);
      if (m.progress) onProgress?.(...m.progress);
      else if (m.done) { end(); resolve(m.done); }
      else if (m.error) { end(); reject(Object.assign(new Error(m.error), { code: m.code })); }
    };
    w.onerror = (e) => { e.preventDefault?.(); if (!started) fallBack(); else { end(); reject(new Error("worker")); } };
    w.postMessage({ kind, ...job });
  });
}
