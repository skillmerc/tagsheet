import APP from "./config.js";

export const FREE_LIMIT = 50;

let licence = null;
export function useLicence(l) { licence = l; }
export function isPro() {
  try { return !!licence?.status().pro; } catch { return false; }
}

export function overLimit(pro, count, max = FREE_LIMIT) {
  return !pro && Number(count) > max ? { max, count: Number(count) } : null;
}

export function allowed(pro, feature, proFeatures = PRO_FEATURES) {
  return pro || !proFeatures.includes(feature);
}
export const PRO_FEATURES = Object.freeze(["unlimited", "logo", "calibration", "startAt", "jobs", "rowColour", "folders"]);

export const proPrice = (app = APP) => `${app.prices.currency} ${app.prices.proOnce % 1 ? app.prices.proOnce.toFixed(2) : app.prices.proOnce} once`;
export function checkoutUrl(app = APP) {
  const f = app.freemius || {}, plan = f.plans?.proOnce;
  return f.productId && plan ? `https://checkout.freemius.com/app/${f.productId}/plan/${plan}/licenses/${app.seatsPerKey}/?billing_cycle=lifetime` : "";
}
export const getProUrl = (app = APP) => checkoutUrl(app) || new URL("#get-pro", app.landingUrl).href;

export function paintStrip(strip, pro) { strip?.classList.toggle("as-strip--pro", !!pro); }
