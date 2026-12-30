import { t } from "./strings.js";

export const REVIEW_KEY_SUFFIX = ":review-ask";

const isHttps = (u) => { try { return new URL(u).protocol === "https:"; } catch { return false; } };
const defaultStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export function shouldAsk(config, storage) {
  if (!config || !isHttps(config.reviewUrl) || !storage) return false;
  try { return !storage.getItem(config.slug + REVIEW_KEY_SUFFIX); } catch { return false; }
}

export function offerReview(host, config, { storage = defaultStorage(), doc = globalThis.document } = {}) {
  if (!host || !doc || !shouldAsk(config, storage)) return null;
  const key = config.slug + REVIEW_KEY_SUFFIX;
  try { storage.setItem(key, "shown"); } catch { return null; }
  const line = doc.createElement("p");
  line.className = "as-review";
  line.setAttribute("role", "status");
  const text = doc.createElement("span");
  text.className = "as-review__text";
  text.textContent = t("review.ask", { name: config.name });
  const go = doc.createElement("a");
  go.className = "sk-btn sk-btn--sm";
  go.href = config.reviewUrl; go.target = "_blank"; go.rel = "noopener";
  go.textContent = t("review.go");
  const no = doc.createElement("button");
  no.className = "sk-btn sk-btn--sm sk-btn--quiet";
  no.type = "button";
  no.textContent = t("review.no");
  const close = () => { try { storage.setItem(key, "done"); } catch {} line.remove(); };
  go.addEventListener("click", close);
  no.addEventListener("click", close);
  line.append(text, go, no);
  host.append(line);
  return line;
}
