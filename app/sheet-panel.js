// The label sheet side of the screen: code style (colours with a contrast check, error correction, quiet zone,
// dots, centre logo for Pro), the sheet (8 layouts or a custom grid, start at label N for Pro, X and Y offset in
// 0.1 mm, test page, offsets saved per printer for Pro) and the live sheet preview. Download PDF sits next to
// Download ZIP. Signature moment: on export the labels drop onto the sheet one row at a time (about 200 ms a row,
// none under reduce motion) and the quiet line lands: "N labels, M sheets. Every code checked. Your list never left your computer."
import { allowed } from "./gate.js";
import { LAYOUTS, PAPER, layoutById, customLayout, labelRect, labelParts, clampOffset, sheetsFor, makeTestPagePdf, loadCalibration, saveCalibration } from "./engine/sheet.js";
import { checkStyle, effectiveStyle, logoBox, DEFAULT_STYLE } from "./engine/style.js";
import { makeMatrix, toSvg } from "./engine/qr.js";
import { runExport } from "./export-client.js";

/** A layout name short enough for a phone's picker ("A4 24-up (L7159)"); the full size shows under it. */
export const shortName = (l) => `${l.paper} ${l.perSheet}-up (${(l.name.match(/Avery (\w+)/) || [])[1] || "custom"})`;
export const sizeLine = (l) => l.name.split(", ").slice(2).join(", ");

/** The quiet line after a PDF. */
export function doneLine(labels, sheets, failed = 0) {
  const l = `${labels.toLocaleString("en-US")} label${labels === 1 ? "" : "s"}, ${sheets} sheet${sheets === 1 ? "" : "s"}.`;
  return failed ? `${l} ${failed} did not read back with this style: try a darker colour, square dots or a bigger code.` : `${l} Every code checked. Your list never left your computer.`;
}

/** The first sheet's cells in % of the paper, with the ones this batch fills marked (start at label N leaves blanks). */
export function previewCells(layout, count, startAt = 1) {
  const [pw, ph] = PAPER[layout.paper], first = Math.max(1, startAt) - 1, out = [];
  for (let i = 0; i < layout.perSheet; i++) {
    const r = labelRect(layout, i);
    out.push({ left: (r.x / pw) * 100, top: (r.y / ph) * 100, width: (r.w / pw) * 100, height: (r.h / ph) * 100, row: Math.floor(i / layout.cols), on: i >= first && i < first + count });
  }
  return out;
}

const el = (tag, cls, kids = []) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of [].concat(kids)) if (k != null) e.append(typeof k === "string" ? document.createTextNode(k) : k); return e; };
const field = (id, text, input) => { input.id = id; const l = el("label", "sk-label", text); l.htmlFor = id; return el("div", "sk-field", [l, input]); };
const num = (value, step = "0.1", min, max) => { const i = el("input", "sk-input sk-input--num"); i.type = "number"; i.step = step; i.value = String(value); if (min != null) i.min = String(min); if (max != null) i.max = String(max); return i; };
const select = (pairs) => { const s = el("select", "sk-select"); for (const [v, t] of pairs) { const o = el("option", null, t); o.value = v; s.append(o); } return s; };
const save = (bytes, name, type) => {
  const url = URL.createObjectURL(new Blob([bytes], { type })); const a = el("a"); a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
};
const svgUrl = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

/** An image file as a white-backed JPEG square for the PDF: { jpeg, width, height }. */
async function logoJpeg(file) {
  const bmp = await createImageBitmap(file), n = 256, c = document.createElement("canvas"); c.width = c.height = n;
  const g = c.getContext("2d"); g.fillStyle = "#ffffff"; g.fillRect(0, 0, n, n);
  const k = Math.min(n / bmp.width, n / bmp.height), w = bmp.width * k, h = bmp.height * k; g.drawImage(bmp, (n - w) / 2, (n - h) / 2, w, h);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.92));
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: n, height: n };
}

export function mountSheetPanel({ isPro, onNeedPro, getLabels, done, bar, fill, stopBtn, onFinish = () => {}, onStyle = () => {} }) {
  // ---- style ----
  const dark = el("input", "ts-colour"); dark.type = "color"; dark.value = DEFAULT_STYLE.dark;
  const light = el("input", "ts-colour"); light.type = "color"; light.value = DEFAULT_STYLE.light;
  const ecc = select([["L", "L: most data, 7% repair"], ["M", "M: 15% repair"], ["Q", "Q: 25% repair"], ["H", "H: 30% repair"]]); ecc.value = "M";
  const quiet = num(4, "1", 0, 10);
  const dots = select([["square", "Square"], ["rounded", "Rounded"]]);
  const logoIn = el("input"); logoIn.type = "file"; logoIn.accept = "image/png,image/jpeg,image/svg+xml,image/webp";
  const styleMsg = el("p", "as-msg"); styleMsg.setAttribute("role", "status");
  let logo = null;
  const styleCard = el("section", "sk-card ts-settings", [el("h2", "as-h", "Code style"),
    el("div", "as-row", [field("ts-dark", "Code colour", dark), field("ts-light", "Background", light)]),
    el("div", "as-row", [field("ts-ecc", "Error correction", ecc), field("ts-quiet", "Quiet zone (dots)", quiet), field("ts-dots", "Dots", dots)]),
    field("ts-logo", "Logo in the centre (Pro, sets error correction to H)", logoIn), styleMsg]);
  const getStyle = () => ({ dark: dark.value, light: light.value, ecc: ecc.value, quiet: Number(quiet.value), dots: dots.value, logo: !!logo, logoImage: logo });
  function paintStyle() {
    const c = checkStyle(getStyle());
    styleMsg.textContent = c.ok ? (c.warning || "") : c.error; styleMsg.dataset.kind = c.ok ? "" : "error";
    if (logo) { ecc.value = "H"; ecc.disabled = true; } else ecc.disabled = false;
    return c;
  }
  for (const i of [dark, light, ecc, quiet, dots]) i.addEventListener("input", () => { paintStyle(); drawSheet(); onStyle(); });
  logoIn.addEventListener("change", async () => {
    const f = logoIn.files[0]; if (!f) { logo = null; paintStyle(); return; }
    if (!allowed(isPro(), "logo")) { logoIn.value = ""; onNeedPro({ title: "A logo in every code", body: "Pro puts your logo in the centre and sets error correction to H so every code still reads. Your list stays here." }); return; }
    try { logo = await logoJpeg(f); } catch { logo = null; styleMsg.textContent = "That picture could not be read. Try a PNG or JPEG."; styleMsg.dataset.kind = "error"; return; }
    paintStyle(); drawSheet(); onStyle();
  });

  // ---- sheet ----
  const layoutSel = select(LAYOUTS.map((l) => [l.id, shortName(l)]).concat([["custom", "Custom grid"]])); layoutSel.value = "a4-24";
  for (const [i, l] of LAYOUTS.entries()) layoutSel.options[i].title = l.name;
  const layoutHint = el("p", "sk-hint ts-layout-hint");
  const cust = { paper: select([["A4", "A4"], ["Letter", "Letter"]]), cols: num(3, "1", 1), rows: num(8, "1", 1), w: num(63.5), h: num(33.9), left: num(7.2), top: num(12.9), hp: num(66), vp: num(33.9) };
  const custNames = { paper: "Paper", cols: "Labels across", rows: "Labels down", w: "Label width (mm)", h: "Label height (mm)", left: "Left margin (mm)", top: "Top margin (mm)", hp: "Across pitch (mm)", vp: "Down pitch (mm)" };
  const custBox = el("div", "ts-grid", Object.entries(cust).map(([k, i]) => field(`ts-c-${k}`, custNames[k], i))); custBox.hidden = true;
  const startIn = num(1, "1", 1);
  const offX = num(0), offY = num(0);
  const printer = el("input", "sk-input"); printer.placeholder = "Office laser";
  const savedSel = select([["", "Saved printers"]]);
  const saveBtn = el("button", "sk-btn sk-btn--quiet", "Save for this printer (Pro)"); saveBtn.type = "button";
  const testBtn = el("button", "sk-btn", "Print a test page"); testBtn.type = "button";
  const sheetMsg = el("p", "as-msg"); sheetMsg.setAttribute("role", "status");
  const sheetCard = el("section", "sk-card ts-settings", [el("h2", "as-h", "Label sheet"), field("ts-layout", "Sheet", layoutSel), layoutHint, custBox,
    el("div", "as-row", [field("ts-start", "Start at label (Pro)", startIn), field("ts-offx", "Move right (mm)", offX), field("ts-offy", "Move down (mm)", offY)]),
    el("p", "sk-hint", "Print the test page on plain paper and hold it to a label sheet. Move by 0.1 mm until the crosses sit on the corners."),
    el("div", "as-row", [testBtn]), el("div", "as-row", [field("ts-printer", "Printer name", printer), field("ts-saved", "Use saved", savedSel), saveBtn]), sheetMsg]);
  function layout() {
    if (layoutSel.value !== "custom") return layoutById(layoutSel.value);
    return customLayout(Object.fromEntries(Object.entries(cust).map(([k, i]) => [k, i.value])));
  }
  const offset = () => ({ x: clampOffset(offX.value), y: clampOffset(offY.value) });
  const startAt = () => Math.max(1, Math.round(Number(startIn.value) || 1));
  function fillSaved() {
    const all = loadCalibration(); savedSel.textContent = ""; savedSel.append(el("option", null, "Saved printers")); savedSel.options[0].value = "";
    for (const name of Object.keys(all)) { const o = el("option", null, `${name} (${all[name].x}, ${all[name].y})`); o.value = name; savedSel.append(o); }
  }
  savedSel.addEventListener("change", () => { const c = loadCalibration()[savedSel.value]; if (c) { offX.value = c.x; offY.value = c.y; printer.value = savedSel.value; } });
  saveBtn.addEventListener("click", () => {
    if (!allowed(isPro(), "calibration")) { onNeedPro({ title: "Keep each printer's offset", body: "Pro saves the offset for each printer by name in this browser. The offset you typed still works for this sheet." }); return; }
    if (!printer.value.trim()) { sheetMsg.textContent = "Give the printer a name first."; sheetMsg.dataset.kind = "error"; return; }
    saveCalibration(printer.value, offset()); fillSaved(); sheetMsg.textContent = `Saved for ${printer.value.trim()}.`; sheetMsg.dataset.kind = "done";
  });
  testBtn.addEventListener("click", async () => {
    try { const lay = layout(); save((await makeTestPagePdf({ layout: lay, offset: offset() })).bytes, `tagsheet-test-page-${lay.id}.pdf`, "application/pdf"); sheetMsg.textContent = "Test page saved. Print it at 100% (Actual size)."; sheetMsg.dataset.kind = ""; }
    catch (e) { sheetMsg.textContent = e.message; sheetMsg.dataset.kind = "error"; }
  });

  // ---- sheet preview ----
  const sheet = el("div", "ts-sheet"); sheet.setAttribute("role", "img");
  const sheetNote = el("p", "sk-hint");
  const previewCard = el("section", "sk-card", [el("h2", "as-h", "First sheet"), sheet, sheetNote]);
  function drawSheet(animate = false) {
    let lay; try { lay = layout(); if (sheetMsg.dataset.kind === "error") { sheetMsg.textContent = ""; sheetMsg.dataset.kind = ""; } } catch (e) { sheetMsg.textContent = e.message; sheetMsg.dataset.kind = "error"; return; }
    const count = getLabels().length, cells = previewCells(lay, count, startAt()), [pw, ph] = PAPER[lay.paper];
    sheet.style.aspectRatio = `${pw} / ${ph}`; sheet.textContent = "";
    layoutHint.textContent = layoutSel.value === "custom" ? "" : sizeLine(lay);
    const step = Math.min(200, 1600 / lay.rows), labels = getLabels().slice(0, lay.perSheet), st = effectiveStyle({ ...getStyle(), ...(allowed(isPro(), "logo") ? {} : { logo: false, logoImage: null }) }); // as the export makes it: the logo on Pro only
    const lineCount = Math.min(2, Math.max(0, ...labels.map((l) => (l.lines || []).filter((x) => String(x ?? "").trim()).length)));
    const parts = labelParts(lay, lineCount), pc = (v, of) => `${(v / of) * 100}%`;
    let k = 0;
    for (const c of cells) {
      const d = el("span", `ts-cell${c.on ? " ts-cell--on" : ""}${animate && c.on ? " ts-cell--drop" : ""}`);
      Object.assign(d.style, { left: `${c.left}%`, top: `${c.top}%`, width: `${c.width}%`, height: `${c.height}%` });
      if (c.on && labels[k]) { // the label as it prints: the real code in the chosen style, then its text lines
        const lb = labels[k++];
        d.style.background = st.light;
        try {
          const m = makeMatrix(lb.data, st.ecc), img = el("img", "ts-cell__code");
          img.src = svgUrl(toSvg(m, { dark: st.dark, light: st.light, quiet: st.quiet, dots: st.dots, box: logoBox(m.size, st), logo: st.logo ? st.logoImage : null })); img.alt = "";
          img.dataset.data = lb.data;
          Object.assign(img.style, { left: pc(parts.code.x, lay.w), top: pc(parts.code.y, lay.h), width: pc(parts.code.side, lay.w), height: pc(parts.code.side, lay.h) });
          d.append(img);
        } catch { /* a row too long for a code shows as an empty label; the table says why */ }
        const lines = (lb.lines || []).map((x) => String(x ?? "").trim()).filter(Boolean).slice(0, 2);
        if (parts.text && lines.length) {
          const t = el("span", `ts-cell__text${parts.text.centre ? " ts-cell__text--centre" : ""}`, lines.map((ln) => el("span", null, ln)));
          const fs = Math.min(11 / 2.835, (parts.text.h / lines.length) * 0.7); // mm: 11 pt at most, like the PDF
          Object.assign(t.style, { left: pc(parts.text.x, lay.w), top: pc(parts.text.y, lay.h), width: pc(parts.text.w, lay.w), height: pc(parts.text.h, lay.h), color: st.dark, fontSize: `${(fs / pw) * 100}cqw` });
          d.append(t);
        }
      }
      if (animate && c.on) d.style.animationDelay = `${Math.round(c.row * step)}ms`;
      sheet.append(d);
    }
    const sheets = sheetsFor(count, lay, startAt());
    sheet.setAttribute("aria-label", `${lay.name}: ${count} labels on ${sheets} sheet${sheets === 1 ? "" : "s"}`);
    sheetNote.textContent = count ? `${count} labels on ${sheets} sheet${sheets === 1 ? "" : "s"} of ${lay.perSheet}.` : "Labels show here once a row is ready.";
  }
  layoutSel.addEventListener("change", () => { custBox.hidden = layoutSel.value !== "custom"; drawSheet(); });
  for (const i of [...Object.values(cust), startIn]) i.addEventListener("input", () => drawSheet());
  startIn.addEventListener("change", () => {
    if (startAt() > 1 && !allowed(isPro(), "startAt")) { startIn.value = "1"; drawSheet(); onNeedPro({ title: "Start on a used sheet", body: "Pro starts on any label of a sheet you already used, so no label goes to waste." }); }
  });

  // ---- Download PDF ----
  const pdfBtn = el("button", "sk-btn sk-btn--primary", "Download PDF"); pdfBtn.type = "button";
  let pdfAborter = null;
  pdfBtn.addEventListener("click", async () => {
    const style = getStyle(), c = paintStyle();
    if (!c.ok) { done.textContent = c.error; done.dataset.kind = "error"; return; }
    let lay; try { lay = layout(); } catch (e) { done.textContent = e.message; done.dataset.kind = "error"; return; }
    const rows = getLabels(); if (!rows.length) return;
    const start = allowed(isPro(), "startAt") ? startAt() : 1;
    pdfBtn.disabled = true; bar.hidden = false; fill.style.width = "0%"; done.textContent = ""; done.dataset.kind = "";
    pdfAborter = new AbortController(); const onStop = () => pdfAborter?.abort(); if (stopBtn) { stopBtn.hidden = false; stopBtn.addEventListener("click", onStop); }
    try {
      const labels = rows.map((r) => ({ data: r.data, lines: r.lines }));
      const out = await runExport("pdf", { labels, opts: { layout: lay, offset: offset(), startAt: start, style } }, { signal: pdfAborter.signal,
        onProgress: (n, t, text) => { fill.style.width = `${Math.round((n / t) * 100)}%`; if (text) done.textContent = text; } });
      save(out.bytes, `tagsheet-${labels.length}-labels-${lay.id}.pdf`, "application/pdf");
      onFinish(); // count one finished export after the PDF is handed to the browser (src/app/count.js); nothing about it is sent
      drawSheet(true);
      const failed = out.failed;
      done.textContent = doneLine(labels.length, out.pages, failed); done.dataset.kind = failed ? "error" : "done";
      done.classList.remove("as-land"); void done.offsetWidth; done.classList.add("as-land");
    } catch (e) {
      done.dataset.kind = "error"; done.textContent = e.code === "stopped" ? "Stopped. Nothing was saved." : e.code === "too-long" ? "One code holds more than a QR code can. Shorten that row and try again." : "The PDF could not be made in this browser. Try fewer rows.";
    } finally { pdfBtn.disabled = false; bar.hidden = true; pdfAborter = null; if (stopBtn) { stopBtn.hidden = true; stopBtn.removeEventListener("click", onStop); } }
  });

  /** Everything a saved job keeps from this panel (no logo picture: a job file stays small and plain). */
  function getSettings() {
    return { layout: layoutSel.value, custom: Object.fromEntries(Object.entries(cust).map(([k, i]) => [k, i.value])), startAt: startAt(), offset: offset(), printer: printer.value,
      style: { dark: dark.value, light: light.value, ecc: ecc.value, quiet: Number(quiet.value), dots: dots.value } };
  }
  function applySettings(v = {}) {
    if (v.layout && [...layoutSel.options].some((o) => o.value === v.layout)) layoutSel.value = v.layout;
    for (const [k, i] of Object.entries(cust)) if (v.custom?.[k] != null) i.value = String(v.custom[k]);
    custBox.hidden = layoutSel.value !== "custom";
    if (v.startAt) startIn.value = String(allowed(isPro(), "startAt") ? v.startAt : 1);
    if (v.offset) { offX.value = String(clampOffset(v.offset.x)); offY.value = String(clampOffset(v.offset.y)); }
    if (v.printer != null) printer.value = v.printer;
    const s = v.style || {};
    if (/^#[0-9a-f]{6}$/i.test(s.dark || "")) dark.value = s.dark;
    if (/^#[0-9a-f]{6}$/i.test(s.light || "")) light.value = s.light;
    if (["L", "M", "Q", "H"].includes(s.ecc)) ecc.value = s.ecc;
    if (s.quiet != null) quiet.value = String(Math.max(0, Math.min(10, Number(s.quiet) || 0)));
    if (s.dots) dots.value = s.dots === "rounded" ? "rounded" : "square";
    paintStyle(); drawSheet(); onStyle();
  }
  /** The style the labels print in (the logo on Pro only), for the First labels card. */
  const printStyle = () => effectiveStyle({ ...getStyle(), ...(allowed(isPro(), "logo") ? {} : { logo: false, logoImage: null }) });

  fillSaved(); paintStyle();
  return { styleCard, sheetCard, previewCard, pdfBtn, drawSheet, getStyle, printStyle, getSettings, applySettings };
}
