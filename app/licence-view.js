import { t } from "./strings.js";
import APP from "./config.js";
import { getProLink } from "./pro-note.js";
import { RESET_URL, DELETE_URL, PRIVACY_URL } from "./account.js";

const el = (tag, cls, kids = []) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of [].concat(kids)) if (k != null) e.append(typeof k === "string" ? document.createTextNode(k) : k); return e; };

const ICONS = {
  info: '<circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M8 7.2v3.8M8 4.9v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  success: '<circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M5.2 8.2l1.9 1.9 3.7-3.9" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  warning: '<path d="M8 2l6.3 11H1.7L8 2z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/><path d="M8 6.5v3M8 11.4v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  error: '<circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
};
export function noticeIcon(kind) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "sk-notice__icon"); svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ICONS[kind] || ICONS.info;
  return svg;
}

export function renderLicence(box, licence, { onChange, onBack, onCheckout, message = null, focusId = null, signIn = false } = {}) {
  box.textContent = "";
  const st = licence.status();
  const redraw = (m, f = null) => renderLicence(box, licence, { onChange, onBack, onCheckout, message: m, focusId: f, signIn });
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
    card.append(el("div", "as-row as-buy", [getProLink({ onCheckout }), el("span", "sk-muted", t("licView.terms"))]));
    const input = el("input", "sk-input"); input.id = "licence-key"; input.type = "text"; input.autocomplete = "off"; input.spellcheck = false;
    input.placeholder = t("licView.keyPlaceholder");
    const label = el("label", "sk-label", t("licView.keyLabel")); label.htmlFor = input.id;
    const go = button(t("licView.activate"), "", async () => {
      busy(go, t("licView.activating"));
      const r = await licence.activate(input.value);
      input.value = "";
      onChange?.();
      redraw({ kind: r.ok ? "success" : "error", ...r.message });
    });
    const form = el("form", "sk-field", [label, el("div", "as-row as-row--fill", [input, go])]);
    form.addEventListener("submit", (e) => { e.preventDefault(); go.click(); });
    card.append(el("h3", "as-h3", t("licView.haveKey")), form);
  }
  const account = ACCOUNT && (!st.pro || ACCOUNT.status()) ? accountCard(box, onChange, redraw) : null;
  if (account && signIn) box.append(account, card); else if (account) box.append(card, account); else box.append(card);
  box.append(el("section", "sk-card as-card", [
    el("div", "sk-card__head", [el("h2", "sk-card__label", t("licView.sentTitle"))]),
    el("p", "", t("licView.privacy")),
    el("p", "sk-muted", t("licView.honour")),
    el("p", "sk-muted", t("licView.seller")),
    el("p", "sk-muted", t("licView.version", { version: APP.version })),
  ]));
  const want = focusId && box.querySelector?.(`#${focusId}`);
  (want || title).focus?.();
}

function button(label, cls, onClick) {
  const b = el("button", `sk-btn ${cls}`.trim(), label); b.type = "button";
  b.addEventListener("click", (e) => { if (!b.disabled) onClick(e); });
  return b;
}
function busy(b, label) { b.disabled = true; b.setAttribute("aria-busy", "true"); b.textContent = label; }

let ACCOUNT = null;
let typedEmail = "";
export function useAccount(a) { ACCOUNT = a || null; typedEmail = ""; }
function field(id, labelText, type, autocomplete, max) {
  const input = el("input", "sk-input"); input.id = id; input.type = type; input.autocomplete = autocomplete; input.required = true; input.maxLength = max; input.spellcheck = false;
  const label = el("label", "sk-label", labelText); label.htmlFor = id;
  return { input, box: el("div", "sk-field", [label, input]) };
}
function outLink(cls, text, url) { const a = el("a", cls, text); a.href = url; a.target = "_blank"; a.rel = "noopener"; return a; }
function accountCard(box, onChange, redraw) {
  const who = ACCOUNT.status();
  const card = el("section", "sk-card as-card as-account");
  const head = el("h2", "sk-card__label", who ? t("acct.openSigned") : t("acct.title")); head.id = "acct-title";
  card.setAttribute("aria-labelledby", "acct-title");
  card.append(el("div", "sk-card__head", [head]));
  if (who) {
    card.append(el("p", "as-account__who", t("acct.signedInAs", { who: who.name ? `${who.name} (${who.email})` : who.email })));
    const out = button(t("acct.signOut"), "", async () => {
      busy(out, t("acct.signingOut"));
      const r = await ACCOUNT.signOut();
      onChange?.();
      redraw(r.message);
    });
    out.id = "acct-signout";
    const del = outLink("as-account__link", t("acct.delete"), DELETE_URL); del.id = "acct-delete"; del.setAttribute("aria-describedby", "acct-delete-hint");
    const delHint = el("p", "sk-muted", t("acct.deleteHint")); delHint.id = "acct-delete-hint";
    card.append(el("div", "as-row as-account__actions", [out, del]), el("p", "sk-muted", t("acct.signOutHint")), delHint);
  } else {
    card.append(el("p", "sk-muted", t("acct.intro")));
    const email = field("acct-email", t("acct.email"), "email", "email", 254);
    email.input.value = typedEmail || ACCOUNT.lastEmail();
    const pw = field("acct-password", t("acct.password"), "password", "current-password", 128);
    const go = el("button", "sk-btn", t("acct.submit")); go.type = "submit"; go.id = "acct-submit";
    const forgot = outLink("as-account__link", t("acct.forgot"), RESET_URL); forgot.id = "acct-forgot"; forgot.setAttribute("aria-describedby", "acct-forgot-hint");
    const form = el("form", "as-account__form", [email.box, pw.box, el("div", "as-row as-account__actions", [go, forgot])]);
    form.setAttribute("novalidate", "");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (go.disabled) return;
      busy(go, t("acct.submitting"));
      typedEmail = email.input.value.trim();
      const r = await ACCOUNT.signIn(email.input.value, pw.input.value);
      pw.input.value = "";
      onChange?.();
      if (r.ok) typedEmail = "";
      redraw(r.message, r.ok ? null : r.state === "empty" && !typedEmail ? "acct-email" : "acct-password");
    });
    const forgotHint = el("p", "sk-muted", t("acct.forgotHint")); forgotHint.id = "acct-forgot-hint";
    card.append(form, forgotHint, el("p", "sk-muted", [t("acct.freeNote"), " ", outLink("", t("acct.privacyLink"), PRIVACY_URL), "."]));
  }
  return card;
}
