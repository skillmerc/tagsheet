import config from "./config.js";
import { createCounter } from "./count.js";
import { offerReview } from "./review-ask.js";
import { browserLicence } from "./licence.js";
import { useLicence, isPro, paintStrip } from "./gate.js";
import { mountTool } from "./tool.js";
import { renderLicence, useAccount } from "./licence-view.js";
import { browserAccount } from "./account.js";
import { t } from "./strings.js";

const counter = createCounter(config, "app");
counter.view();
const licence = browserLicence();
useLicence(licence);
const account = config.accounts === true ? browserAccount(licence) : null;
useAccount(account);
const $ = (id) => document.getElementById(id);
const toolBox = $("tool"), proBox = $("pro"), pill = $("plan-pill");

function paintPlan() {
  const st = licence.status();
  pill.textContent = st.label;
  pill.className = `sk-pill sk-pill--${st.pro ? "pro" : "free"}`;
  paintStrip($("strip"), st.pro);
  if (account) { const who = account.status(); const b = $("open-signin"); b.hidden = !who && (st.pro || !config.dealLive); b.textContent = t(who ? "acct.openSigned" : "acct.open"); }
}
let opener = null;
function showPro(message = null, focusId = null, signIn = false, from = document.activeElement) {
  if (proBox.hidden) opener = from;
  toolBox.hidden = true; proBox.hidden = false;
  renderLicence(proBox, licence, { onChange: paintPlan, onBack: showTool, onCheckout, message: message && { kind: "info", ...message }, focusId, signIn });
}
const onCheckout = (button) => setTimeout(() => showPro({ title: t("gate.opened.title"), body: t("gate.opened.body") }, "licence-key", false, button));
const showSignIn = () => showPro(null, account?.status() ? "acct-signout" : "acct-email", true);
function showTool() {
  proBox.hidden = true; toolBox.hidden = false; tool.paintPlan();
  if (opener?.isConnected && opener !== document.body && opener.offsetParent) opener.focus(); else tool.focus();
}

$("open-pro").addEventListener("click", () => showPro());
if (account) $("open-signin").addEventListener("click", showSignIn);
$("open-pro").textContent = t("licView.open");
const tool = mountTool(toolBox, { isPro, onCheckout, onFinish: () => { counter.finish(); offerReview(toolBox, config); }, onLoad: () => counter.loaded() });
paintPlan();
if (location.hash === "#pro") { history.replaceState(null, "", location.pathname + location.search); showPro(null, "licence-key"); }
if (account && location.hash === "#signin") { history.replaceState(null, "", location.pathname + location.search); showSignIn(); }
const afterCheck = () => { paintPlan(); tool.paintPlan(); };
licence.validate().then(afterCheck, afterCheck);
