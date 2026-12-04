// The "Pro and license" screen, lifted from Rowrecipe (src/licence-view.js, task 1223): the plan, what Free and Pro
// do, Get Pro (a link to the landing page: no price in the app), the key box and Activate, the status, "Free this
// browser", what is sent and to whom, the version. Kit components only. Words: strings.js (licView.*, lic.*).
import { t } from "./strings.js";
import APP from "./config.js";
import { getProUrl } from "./gate.js";

const el = (tag, cls, kids = []) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of [].concat(kids)) if (k != null) e.append(typeof k === "string" ? document.createTextNode(k) : k); return e; };

// The kit's notice icons (brand/kit/sample.html symbols i-info, i-ok, i-warn, i-err), so the icon column is never blank.
const ICONS = {
  info: '<circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M8 7.2v3.8M8 4.9v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  success: '<circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M5.2 8.2l1.9 1.9 3.7-3.9" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  warning: '<path d="M8 2l6.3 11H1.7L8 2z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/><path d="M8 6.5v3M8 11.4v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  error: '<circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
};
export function noticeIcon(kind) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "sk-notice__icon"); svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[kind] || ICONS.info; // fixed markup from this file only, never user text
  return svg;
}

export function getProLink(cls = "sk-btn sk-btn--primary") {
  const a = el("a", cls, t("gate.getPro"));
  a.href = getProUrl(); a.target = "_blank"; a.rel = "noopener"; a.title = t("licView.getProHint");
  return a;
}

export function renderLicence(box, licence, { onChange, onBack, message = null } = {}) {
  box.textContent = "";
  const st = licence.status();
  const redraw = (m) => renderLicence(box, licence, { onChange, onBack, message: m });
  const title = el("h1", "as-h1", t("licView.title")); title.tabIndex = -1;
  box.append(el("div", "as-bar", [title, button(t("licView.back"), "", onBack)]));
  if (message) {
    const n = el("div", `sk-notice sk-notice--${message.kind}`, [noticeIcon(message.kind), el("p", "sk-notice__title", message.title), message.body ? el("p", "sk-notice__body", message.body) : null]);
    n.setAttribute("role", message.kind === "error" ? "alert" : "status");
    box.append(n);
  }
  const card = el("section", "sk-card as-card");
  card.append(el("div", "sk-card__head", [el("h2", "sk-card__label", t("licView.plan")), el("span", `sk-pill sk-pill--${st.pro ? "pro" : "free"}`, st.label)]));
  card.append(el("p", "", st.detail));
  if (st.pro && st.seats) card.append(el("p", "sk-muted", t("licView.seats", st.seats)));
  card.append(el("ul", "as-compare", t("licView.compare").split("\n").map((line) => el("li", "sk-muted", line))));
  if (st.pro) {
    const check = button(t("licView.check"), "", async () => {
      busy(check, t("licView.checking"));
      const r = await licence.validate({ force: true });
      onChange?.();
      redraw(r.stopped ? { kind: "error", ...r.message } : r.trouble ? { kind: "info", title: r.message.title } : { kind: "success", title: t("licView.checked") });
    });
    const free = button(t("licView.free"), "", async () => {
      busy(free, t("licView.freeing"));
      const r = await licence.deactivate();
      onChange?.();
      redraw({ kind: r.seatMayBeHeld ? "info" : "success", ...r.message });
    });
    card.append(el("div", "as-row", [free, check]), el("p", "sk-muted", t("licView.freeHint")));
  } else {
    card.append(el("div", "as-row", [getProLink()]));
    const input = el("input", "sk-input"); input.id = "licence-key"; input.type = "text"; input.autocomplete = "off"; input.spellcheck = false;
    input.placeholder = t("licView.keyPlaceholder");
    const label = el("label", "sk-label", t("licView.keyLabel")); label.htmlFor = input.id;
    const go = button(t("licView.activate"), "", async () => {
      busy(go, t("licView.activating"));
      const r = await licence.activate(input.value);
      input.value = ""; // the key is never left on screen; only its last 4 characters are shown once active
      onChange?.();
      redraw({ kind: r.ok ? "success" : "error", ...r.message });
    });
    const form = el("form", "sk-field", [label, el("div", "as-row as-row--fill", [input, go])]);
    form.addEventListener("submit", (e) => { e.preventDefault(); go.click(); });
    card.append(el("h3", "as-h3", t("licView.haveKey")), form);
  }
  box.append(card);
  box.append(el("section", "sk-card as-card", [
    el("div", "sk-card__head", [el("h2", "sk-card__label", t("licView.sentTitle"))]),
    el("p", "", t("licView.privacy")),
    el("p", "sk-muted", t("licView.honour")),
    el("p", "sk-muted", t("licView.seller")),
    el("p", "sk-muted", t("licView.version", { version: APP.version })),
  ]));
  title.focus?.();
}

function button(label, cls, onClick) {
  const b = el("button", `sk-btn ${cls}`.trim(), label); b.type = "button";
  b.addEventListener("click", (e) => { if (!b.disabled) onClick(e); }); // a second press while busy sends nothing
  return b;
}
function busy(b, label) { b.disabled = true; b.setAttribute("aria-busy", "true"); b.textContent = label; }
