// Imported first by export-worker.js. On a host that cannot send headers (GitHub Pages) a worker gets no
// Content-Security-Policy of its own, so the worker takes away its own ways to reach the network before any other
// code runs: no fetch, no XMLHttpRequest, no sockets, no importScripts. The export needs none of them.
for (const k of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "WebTransport", "importScripts"]) {
  try { Object.defineProperty(self, k, { value: undefined, writable: false, configurable: false }); } catch { try { self[k] = undefined; } catch { /* already gone */ } }
}
export const LOCKED = true;
