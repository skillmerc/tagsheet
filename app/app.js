// Starts the app: hands the licence to the gate, draws the tool, switches between the tool and the Pro screen.
// Network calls: the licence check, only after a key is entered (src/app/licence.js), and the visit counter
// (src/app/count.js): one message when the app opens, one each time a list is loaded, and one after each finished PDF
// or ZIP, never while it runs.
import config from "./config.js";
import { createCounter } from "./count.js";
import { offerReview } from "./review-ask.js";
import { browserLicence } from "./licence.js";
import { useLicence, isPro, paintStrip } from "./gate.js";
import { mountTool } from "./tool.js";
import { renderLicence, useAccount } from "./licence-view.js";
import { browserAccount } from "./account.js";
import { t } from "./strings.js";

const counter = createCounter(config, "app"); // app opened, and each finished export (src/app/count.js)
counter.view();
const licence = browserLicence();
useLicence(licence);
// Task 3031: SKILLMERC account sign-in, only when app.config.js says accounts: true. Nothing is sent until Sign in is pressed.
const account = config.accounts === true ? browserAccount(licence) : null;
useAccount(account);
const $ = (id) => document.getElementById(id);
const toolBox = $("tool"), proBox = $("pro"), pill = $("plan-pill");

function paintPlan() {
  const st = licence.status();
  pill.textContent = st.label;
  pill.className = `sk-pill sk-pill--${st.pro ? "pro" : "free"}`;
  paintStrip($("strip"), st.pro); // no price in the header for Pro buyers
  if (account) { const who = account.status(); const b = $("open-signin"); b.hidden = !who && st.pro; b.textContent = t(who ? "acct.openSigned" : "acct.open"); } // as Rowrecipe review 2947: Pro from a key shows no account card, so no Sign in that leads nowhere
}
function showPro(message = null, focusId = null) {
  toolBox.hidden = true; proBox.hidden = false;
  renderLicence(proBox, licence, { onChange: paintPlan, onBack: showTool, message: message && { kind: "info", ...message }, focusId });
}
const showSignIn = () => showPro(null, account?.status() ? "acct-signout" : "acct-email");
function showTool() { proBox.hidden = true; toolBox.hidden = false; tool.paintProTags(); $("tool-input")?.focus(); }

$("open-pro").addEventListener("click", () => showPro());
if (account) $("open-signin").addEventListener("click", showSignIn);
$("open-pro").textContent = t("licView.open");
const tool = mountTool(toolBox, { isPro, onNeedPro: (m) => showPro(m), onFinish: () => { counter.finish(); offerReview(toolBox, config); }, onLoad: () => counter.loaded() });
paintPlan();
if (account && location.hash === "#signin") { history.replaceState(null, "", location.pathname + location.search); showSignIn(); } // the redeem page's "Open and sign in" link
const afterCheck = () => { paintPlan(); tool.paintProTags(); };
licence.validate().then(afterCheck, afterCheck); // at most once a day; network trouble never turns Pro off
