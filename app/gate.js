// The Free versus Pro gate: ONE place that answers "may this run?". isPro() asks the licence module; app.js hands it
// the page's licence at start. With no licence handed over (Node tests, a page that failed to start it) the answer is
// Free, so a broken licence never unlocks Pro and never blocks Free. No price is ever shown in the app: Get Pro links
// to the landing page's #get-pro section (app.config.js landingUrl).
import APP from "./config.js";

export const FREE_LIMIT = 50; // Free makes 50 labels a batch; app.config.js freeIncludes says the same

let licence = null;
export function useLicence(l) { licence = l; }
export function isPro() {
  try { return !!licence?.status().pro; } catch { return false; }
}

/** A count gate: null when the run may go ahead, else { max, count } (Free and over the limit). */
export function overLimit(pro, count, max = FREE_LIMIT) {
  return !pro && Number(count) > max ? { max, count: Number(count) } : null;
}

/** A feature gate: true when the feature may run. Free features always run; Pro features need Pro. */
export function allowed(pro, feature, proFeatures = PRO_FEATURES) {
  return pro || !proFeatures.includes(feature);
}
// The Pro-only switches, named once. Step 1 uses unlimited, folders and rowColour; logo, calibration, startAt and jobs
// are the hooks for step 2 (label sheet PDF, calibration page, saved jobs): HANDOFF.md.
export const PRO_FEATURES = Object.freeze(["unlimited", "logo", "calibration", "startAt", "jobs", "rowColour", "folders"]);

/** Where Get Pro goes: the landing page's Pro section, never a price inside the app. */
export const getProUrl = (app = APP) => new URL("#get-pro", app.landingUrl).href;

/** The header strip's price is for Free users only: a Pro buyer has already paid, and every store frame is taken on
 *  Pro, where our own price must not show (AppSumo listing brief). app.js calls this on every plan repaint (start, after
 *  the licence check, after Activate or Free this browser). The price keeps its space (app.css), so nothing jumps. */
export function paintStrip(strip, pro) { strip?.classList.toggle("as-strip--pro", !!pro); }
