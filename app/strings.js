// Every word the app shows, in one place (company/quality.md FEEL: read each line aloud; if it sounds like a form,
// rewrite it). {name} style slots are filled by t(). The product name and support address come from app.config.js.
import APP from "./config.js";

const N = APP.name;
const SUPPORT_EMAIL = APP.support;

export const STRINGS = {
  "lic.empty.title": "Paste your license key first.",
  "lic.empty.body": "It is in your purchase email and your Freemius account.",
  "lic.notOnSale.title": `Not activated: ${N} Pro is not on sale yet.`,
  "lic.notOnSale.body": "Free features still work. Nothing was sent.",
  "lic.wrongKey.title": "Not activated: that license key was not found.",
  "lic.wrongKey.body": "Check it against your purchase email and paste it again. Free features still work.",
  "lic.seats.title": "Not activated: this key is already active on as many browsers as it allows.",
  "lic.seats.body": `Press Free this browser in ${N} on one of them, then press Activate here. Or write to ${SUPPORT_EMAIL} and we will free one.`,
  "lic.ended.title": "Not activated: this license key was cancelled or has expired.",
  "lic.ended.body": "Free features still work. Write to us if this looks wrong.",
  "lic.other.title": "Not activated just now.",
  "lic.other.body": "Try again in a minute. Free features still work.",
  "lic.trouble.title": "Not activated: the license check could not be reached.",
  "lic.trouble.body": "Check your connection and press Activate again. Nothing has changed.",
  "lic.troubleSent.body": `Check your connection and press Activate again. If your license key then counts this browser twice, write to ${SUPPORT_EMAIL} and we will free the extra seat.`,
  "lic.activated.title": "Pro is on. Enjoy it.",
  "lic.activated.body": "Every Pro feature is open on this browser. Your lists still never leave this device.",
  "lic.stopped.title": "Pro has ended on this browser.",
  "lic.stopped.body": `The license check says this key no longer works here: it was cancelled, refunded or has ended, or this browser was freed from another one. Nothing you made is lost and Free features still work. If this looks wrong, write to ${SUPPORT_EMAIL}.`,
  "lic.checkTrouble": "Could not check the license just now. Pro stays on.",
  "lic.freed.title": "This browser is Free again.",
  "lic.freed.body": "The license key can now be used on another browser.",
  "lic.freedOffline.body": `The license check could not be reached, so this browser's seat may still be held. Free it later from your Freemius account, or write to ${SUPPORT_EMAIL} and we will free it.`,
  "lic.label.free": "Free",
  "lic.label.pro": "Pro",
  "lic.label.stale": "Pro (not checked lately)",
  "lic.label.stopped": "Free",
  "lic.detail.free": "No license key entered.",
  "lic.detail.pro": "Pro is active on this browser. License key ending {ending}.",
  "lic.detail.stale": "Pro is active on this browser. License key ending {ending}. It has not been checked for a week: it is checked again when this device is online.",

  "licView.open": "Pro and license",
  "licView.title": "Pro and license",
  "licView.back": "Back",
  "licView.plan": "Plan",
  "licView.compare": `Free: ${APP.freeIncludes}\nPro: ${APP.proIncludes}`,
  "licView.getPro": "Get Pro",
  "licView.getProHint": `Opens the ${N} page in a new tab. You choose the plan there.`,
  "licView.haveKey": "Already have a license key?",
  "licView.keyLabel": "License key",
  "licView.keyPlaceholder": "Paste your license key (sk_...)",
  "licView.activate": "Activate",
  "licView.activating": "Activating",
  "licView.seats": "This key is active on {used} of {of} browsers.",
  "licView.free": "Free this browser",
  "licView.freeing": "Freeing",
  "licView.freeHint": "Turns Pro off here and frees this browser's seat, so the key works on another browser. Clearing this site's data does not free the seat: press this first.",
  "licView.check": "Check now",
  "licView.checking": "Checking",
  "licView.checked": "Checked: Pro is active.",
  "licView.sentTitle": "What is sent, and to whom",
  "licView.privacy": `Your lists never leave this device. To check Pro, ${N} sends your license key, a random id for this browser, the install id Freemius gave it and the app name and version to Freemius, our licensing provider. Visits, loaded lists and finished exports are counted without cookies, never with anything about your lists or your labels.`,
  "licView.honour": "The license check is an honor lock. We never promise copy protection.",
  "licView.seller": "Sold by SKILLMERC (Pty) Ltd through Freemius, which takes the payment and emails the license key.",
  "licView.version": `${N} version {version}`,

  "gate.getPro": "Get Pro",
  "gate.title": "That one is a Pro feature.",
  "gate.limit": "Free makes {max} labels a batch. Your list is still here: press Back to keep working, or get Pro for up to 5,000 a batch.",

  "tool.label": "Your list",
  "tool.placeholder": "Paste one item per line",
  "tool.run": "Clean it",
  "tool.sort": "Sort A to Z (Pro)",
  "tool.empty": "Not cleaned: paste a list first.",
  "tool.done": "Done. {kept} lines kept, {removed} removed.",
  "tool.copy": "Copy",
  "tool.copied": "Copied.",
  "tool.copyBlocked": "Your browser blocked copying. Select the clean list and copy it yourself.",
  "tool.sample": "Try a sample",
  "tool.sampleText": "Lagos\nlisbon\n  Lisbon \n\nNairobi\nOsaka\nlagos",

  "review.ask": "An honest review of {name} on AppSumo helps other people decide.",
  "review.go": "Write a review",
  "review.no": "No thanks",
};

export function t(key, vars = {}) {
  const s = STRINGS[key];
  if (s === undefined) throw new Error(`Missing string: ${key}`);
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
