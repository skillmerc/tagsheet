// Tagsheet's screen: one drop zone first, then the row table with its check column beside the result card (the first
// sheet, Download PDF and ZIP), "Code holds", "Text on the label", code style, the label sheet (sheet-panel.js) and
// saved jobs. Everything runs in this tab: no file and no row is ever sent anywhere.
import { FREE_LIMIT, allowed } from "./gate.js";
import { readFile, readText, pickTable, headNote } from "./engine/read.js";
import { FIELDS, TYPES, guessSpec, fillPattern } from "./engine/payload.js";
import { checkRows, WORDS } from "./engine/check.js";
import { makeMatrix, toSvg, PNG_SIZES } from "./engine/qr.js";
import { rowsToMake, BATCH_CAP } from "./engine/export.js";
import { runExport } from "./export-client.js";
import { loadJobs, saveJob, deleteJob, restoreJob, makeJob, jobFile, jobFileName, readJobFile } from "./engine/jobs.js";
import { STOCK_LIST, CAFE_WIFI, asTsv } from "./samples.js";
import { sequence } from "./engine/sheet.js";
import { mountSheetPanel } from "./sheet-panel.js";
import { logoBox } from "./engine/style.js";

const TYPE_LABEL = { link: "Link", text: "Text", wifi: "Wi-Fi", vcard: "Contact card", email: "Email", phone: "Phone" };
const FIELD_LABEL = { link: "Link", text: "Text", ssid: "Network name", password: "Password", security: "Security (WPA, WEP or none)", hidden: "Hidden network (yes or no)", name: "Name", org: "Company", title: "Job title", phone: "Phone", email: "Email", url: "Website", address: "Address", subject: "Subject" };
const SHOWN_ROWS = 200, PREVIEW = 6;

/** Pure: the first guess at what the codes hold, from the column names. */
export const previewSpec = (table) => guessSpec(table.head);
export const codeTypeLabel = (type) => TYPE_LABEL[type] || "Text";

const el = (tag, cls, kids = []) => { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of [].concat(kids)) if (k != null) e.append(typeof k === "string" ? document.createTextNode(k) : k); return e; };
const svgUrl = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

const PRO_SUFFIX = " (Pro)";
/** A Pro-only control's name: "Save this job (Pro)" on Free, "Save this job" on Pro. */
export const proTag = (base, pro) => (pro ? base : `${base}${PRO_SUFFIX}`);

export function mountTool(box, { isPro, onNeedPro, onFinish = () => {}, onLoad = () => {} }) {
  box.textContent = ""; box.removeAttribute("aria-busy"); // the first-paint copy of the start card (src/app/index.html) goes
  let table = null, spec = null, checked = null, textCols = ["", ""], aborter = null, pendingJob = null;
  const lab = (id, text) => { const l = el("label", "sk-label", text); l.htmlFor = id; return l; };
  const status = (cls) => { const p = el("p", cls); p.setAttribute("role", "status"); p.setAttribute("aria-live", "polite"); return p; };

  // ---- 1. the drop zone ----
  const file = el("input"); file.type = "file"; file.accept = ".csv,.tsv,.txt,.xlsx"; file.hidden = true; file.id = "tool-file";
  const pick = el("button", "sk-btn sk-btn--primary", "Choose a file"); pick.type = "button";
  const paste = el("textarea", "sk-input as-input"); paste.id = "tool-input"; paste.rows = 5; paste.placeholder = "Or paste rows from your spreadsheet here, header row first"; paste.spellcheck = false;
  const pasteLabel = lab("tool-input", "Paste rows");
  const pasteBtn = el("button", "sk-btn", "Use these rows"); pasteBtn.type = "button";
  const stock = el("button", "sk-btn sk-btn--quiet", "Try with our stock list"); stock.type = "button";
  const wifi = el("button", "sk-btn sk-btn--quiet", "Try the cafe Wi-Fi cards"); wifi.type = "button";
  const dropMsg = status("as-msg");
  // numbering without a file: TAG-0001 to TAG-0500
  const numIn = { prefix: "TAG-", start: "1", count: "500", pad: "4" }, numBox = [];
  const NUM_LABEL = { prefix: "Before the number", start: "First number", count: "How many", pad: "Digits" };
  for (const [k, v] of Object.entries(numIn)) {
    const i = el("input", k === "prefix" ? "sk-input" : "sk-input sk-input--num"); i.id = `ts-n-${k}`; i.value = v; if (k !== "prefix") { i.type = "number"; i.min = k === "start" ? "0" : "1"; }
    numIn[k] = i; numBox.push(el("div", "sk-field", [lab(i.id, NUM_LABEL[k]), i]));
  }
  const numBtn = el("button", "sk-btn", "Make numbered labels"); numBtn.type = "button";
  const numbers = el("details", "ts-numbers", [el("summary", null, "No file? Number labels instead (TAG-0001 to TAG-0500)"), el("div", "as-row", [...numBox, numBtn])]);
  const drop = el("div", "sk-drop ts-drop", [el("p", "sk-drop__title", "Drop a CSV or Excel file, or paste rows"), el("p", "sk-drop__hint", "CSV, TSV or XLSX. Read in this browser, never uploaded."), el("div", "as-row", [pick, file])]);
  const start = el("section", "sk-card ts-start", [drop, el("div", "sk-field", [pasteLabel, paste]), el("div", "as-row", [pasteBtn, el("span", "as-end", [stock, wifi])]), numbers, dropMsg]);

  // ---- 2. the work area: settings, table, preview, export ----
  const typeSel = el("select", "sk-select"); typeSel.id = "ts-type";
  for (const t of TYPES) { const o = el("option", null, TYPE_LABEL[t]); o.value = t; typeSel.append(o); }
  const fieldsBox = el("div", "ts-fields");
  const colList = el("datalist"); colList.id = "ts-cols";
  const textSel = [0, 1].map((i) => { const s = el("select", "sk-select"); s.id = `ts-text-${i}`; return s; });
  const sizeIn = el("input", "sk-input sk-input--num"); sizeIn.type = "number"; sizeIn.min = "10"; sizeIn.max = "200"; sizeIn.step = "1"; sizeIn.value = "20"; sizeIn.id = "ts-size";
  const pngSel = el("select", "sk-select"); pngSel.id = "ts-png";
  for (const p of PNG_SIZES) { const o = el("option", null, `${p} px`); o.value = String(p); pngSel.append(o); }
  const nameIn = el("input", "sk-input"); nameIn.id = "ts-name"; nameIn.setAttribute("list", "ts-cols"); nameIn.placeholder = "{SKU}";
  const settings = el("section", "sk-card ts-settings", [
    el("h2", "as-h", "Code holds"), el("div", "sk-field", [lab("ts-type", "Type"), typeSel]), fieldsBox, colList,
    el("h2", "as-h", "Text on the label"), el("div", "as-row", textSel.map((s, i) => el("div", "sk-field", [lab(s.id, `Line ${i + 1}`), s]))),
    el("div", "as-row", [el("div", "sk-field", [lab("ts-size", "Code width on the label (mm)"), sizeIn]), el("div", "sk-field", [lab("ts-png", "PNG size"), pngSel])]),
    el("div", "sk-field", [lab("ts-name", "File names: a column or a pattern (the row number goes in front)"), nameIn]),
  ]);
  const summary = status("as-msg ts-summary");
  // Task 3010: which tab (only with more than one), whether the first row is column names, and one quiet line on what was read.
  const tabSel = el("select", "sk-select"); tabSel.id = "ts-tab";
  const tabField = el("div", "sk-field", [lab("ts-tab", "Tab"), tabSel]);
  const headBox = el("input"); headBox.type = "checkbox"; headBox.id = "ts-head";
  const readNote = status("sk-hint ts-read");
  const rowIn = el("input", "sk-input sk-input--num"); rowIn.type = "number"; rowIn.min = "1"; rowIn.step = "1"; rowIn.id = "ts-row";
  const readBar = el("div", "ts-readbar", [tabField, el("div", "sk-field", [lab("ts-row", "Start at row"), rowIn]), el("label", "sk-check", [headBox, "First row is column names"])]);
  const problems = el("ul", "ts-problems");
  const tableWrap = el("div", "sk-table-wrap ts-table");
  const previewGrid = el("div", "ts-preview");
  const go = el("button", "sk-btn", "Download ZIP"); go.type = "button";
  const stop = el("button", "sk-btn", "Stop"); stop.type = "button"; stop.hidden = true;
  const more = el("button", "sk-btn sk-btn--quiet", "Make all with Pro"); more.type = "button"; more.hidden = true;
  const again = el("button", "sk-btn sk-btn--quiet", "Start over with another file"); again.type = "button";
  const bar = el("div", "sk-progress__track"); const fill = el("div", "sk-progress__bar"); bar.append(fill); bar.hidden = true;
  const done = status("as-msg");
  const labelsToMake = () => {
    if (!checked) return [];
    const byIndex = new Map(checked.rows.map((r) => [r.index, r]));
    return rowsToMake(checked, isPro()).idxs.map((i) => ({ data: byIndex.get(i).data, lines: textCols.filter(Boolean).map((c) => fillPattern(c, table.head, table.rows[i]).value) }));
  };
  const panel = mountSheetPanel({ isPro, onNeedPro, getLabels: labelsToMake, done, bar, fill, stopBtn: stop, onFinish, onStyle: () => { if (checked) drawPreview(false); } });

  // ---- saved jobs (Pro) ----
  const JOBS_PRO = { title: "Saved jobs", body: "Pro keeps this job under a name: what the codes hold, the text lines, the code style, the sheet and the printer offsets. Next week, drop the new file and every setting comes back. Your list stays here." };
  const jobName = el("input", "sk-input"); jobName.id = "ts-job-name"; jobName.placeholder = "Shelf labels, warehouse B"; jobName.maxLength = 60;
  const jobSave = el("button", "sk-btn", "Save this job (Pro)"); jobSave.type = "button";
  const jobAgain = el("button", "sk-btn sk-btn--quiet", "Run again with a new file"); jobAgain.type = "button";
  const jobImport = el("button", "sk-btn sk-btn--quiet", "Open a job file"); jobImport.type = "button";
  const jobFileIn = el("input"); jobFileIn.type = "file"; jobFileIn.accept = ".json,application/json"; jobFileIn.hidden = true;
  const jobList = el("ul", "ts-jobs");
  const jobMsg = status("as-msg ts-job-msg");
  const jobsCard = el("section", "sk-card ts-settings ts-jobs-card", [el("h2", "as-h", "Saved jobs"),
    el("div", "sk-field", [lab("ts-job-name", "Name this job"), jobName]), el("div", "as-row", [jobSave, jobAgain]), jobList, el("div", "as-row", [jobImport, jobFileIn]), jobMsg]);
  const needJobs = () => { if (allowed(isPro(), "jobs")) return false; onNeedPro(JOBS_PRO); return true; };
  const saveBytes = (bytes, name, type) => { const url = URL.createObjectURL(new Blob([bytes], { type })); const a = el("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  function jobSettings() {
    return { spec: JSON.parse(JSON.stringify(spec)), textCols: [...textCols], sizeMm: Number(sizeIn.value) || 20, png: Number(pngSel.value), namePattern: nameIn.value.trim(), sheet: panel.getSettings() };
  }
  function applyJob(v) {
    if (v.spec && FIELDS[v.spec.type]) { spec = { type: v.spec.type, fields: { ...v.spec.fields } }; typeSel.value = spec.type; drawFields(); }
    textCols = [0, 1].map((i) => (table.head.includes(v.textCols?.[i]) ? v.textCols[i] : ""));
    for (const [i, s] of textSel.entries()) s.value = textCols[i];
    sizeIn.value = String(v.sizeMm || 20); if (PNG_SIZES.includes(v.png)) pngSel.value = String(v.png); nameIn.value = v.namePattern || "";
    if (v.sheet) panel.applySettings(v.sheet);
    refresh();
  }
  function say(text, kind = "", undo = null) {
    jobMsg.textContent = text; jobMsg.dataset.kind = kind;
    if (undo) { const b = el("button", "sk-btn sk-btn--quiet ts-undo", "Undo"); b.type = "button"; b.addEventListener("click", () => { undo(); b.remove(); }, { once: true }); jobMsg.append(" ", b); }
  }
  function drawJobs() {
    jobList.textContent = "";
    const jobs = allowed(isPro(), "jobs") ? loadJobs() : [];
    if (!jobs.length) { jobList.append(el("li", "sk-hint", "No saved jobs in this browser yet.")); return; }
    for (const j of jobs) {
      const use = el("button", "sk-btn sk-btn--quiet", "Use"), file = el("button", "sk-btn sk-btn--quiet", "File"), del = el("button", "sk-btn sk-btn--quiet", "Delete");
      for (const b of [use, file, del]) { b.type = "button"; b.setAttribute("aria-label", `${b.textContent} ${j.name}`); }
      use.addEventListener("click", () => { applyJob(j.settings); say(`Using ${j.name}.`, "done"); });
      file.addEventListener("click", () => { saveBytes(jobFile(j), jobFileName(j), "application/json"); say(`Saved ${jobFileName(j)}. Open it in Tagsheet on any computer.`); });
      del.addEventListener("click", () => { const r = deleteJob(j.name); drawJobs(); if (r.removed) say(`Deleted ${j.name}.`, "", () => { restoreJob(r.removed, r.at); drawJobs(); say(`${j.name} is back.`, "done"); }); });
      jobList.append(el("li", "ts-job", [el("span", "ts-job__name", j.name), el("span", "ts-job__btns", [use, file, del])]));
    }
  }
  jobSave.addEventListener("click", () => {
    if (needJobs()) return;
    const name = jobName.value.trim(); if (!name) { say("Give the job a name first.", "error"); jobName.focus(); return; }
    saveJob(makeJob(name, jobSettings())); drawJobs(); say(`Saved "${name}". Next time, press Run again with a new file.`, "done");
  });
  jobAgain.addEventListener("click", () => {
    if (needJobs()) return;
    pendingJob = jobSettings(); aborter?.abort(); table = null; work.hidden = true; start.hidden = false;
    dropMsg.textContent = "Drop the new file. What the codes hold, the text, the style and the sheet stay as they were."; dropMsg.dataset.kind = "";
  });
  jobImport.addEventListener("click", () => { if (!needJobs()) jobFileIn.click(); });
  jobFileIn.addEventListener("change", async () => {
    const f = jobFileIn.files[0]; jobFileIn.value = ""; if (!f) return;
    try { const j = readJobFile(await f.text()); saveJob(j); drawJobs(); applyJob(j.settings); say(`Opened ${j.name} and saved it in this browser.`, "done"); }
    catch (e) { say(e.message, "error"); }
  });
  // Task 3006: the sheet and both downloads first, on the first screen once a list is in (phone: before the table).
  const leftOut = el("p", "sk-hint"); leftOut.hidden = true;
  const exportBox = el("section", "sk-card ts-export ts-result", [el("h2", "as-h", "First sheet"), panel.pick, panel.sheetNote, el("div", "ts-go", [panel.pdfBtn, go, stop, more]), leftOut, bar, done, panel.sheet]);
  const side = el("div", "ts-side", [exportBox, el("section", "sk-card", [el("h2", "as-h", "First labels"), previewGrid]), settings, panel.styleCard, panel.sheetCard, jobsCard]);
  const work = el("div", "ts-work", [el("div", "ts-main", [el("div", "ts-mainbar", [summary, again]), readBar, readNote, problems, tableWrap]), side]); work.hidden = true;
  box.append(start, work);

  // ---- loading ----
  async function load(getTable, what) {
    dropMsg.textContent = "Reading..."; dropMsg.dataset.kind = "";
    try {
      const t = await getTable();
      if (!t.head.length || !t.rows.length) { dropMsg.textContent = `Nothing to label in ${what}: it needs a header row and at least one row under it.`; dropMsg.dataset.kind = "error"; return; }
      tabSel.textContent = ""; for (const [i, n] of t.book.tabs.entries()) { const o = el("option", null, n); o.value = String(i); tabSel.append(o); }
      tabField.hidden = t.book.tabs.length < 2;
      useTable(t);
      start.hidden = true; work.hidden = false; done.textContent = ""; globalThis.scrollTo?.(0, 0);
      drawJobs();
      onLoad(); // counts one list loaded; nothing about it is sent
      if (pendingJob) { applyJob(pendingJob); pendingJob = null; say("Same job, new rows. Check the table, then download.", "done"); }
    } catch (e) {
      dropMsg.dataset.kind = "error";
      dropMsg.textContent = e.message === "old-xls" ? "That is an old Excel file (.xls). In Excel choose File, Save As, Excel Workbook (.xlsx), then drop it here again." : "That file could not be read. Save it as CSV or Excel Workbook (.xlsx) and try again.";
    }
  }
  /** Show a table: at load, and again when the tab or "First row is column names" changes (the column names change, so the guesses are made again). */
  function useTable(t) {
    aborter?.abort(); table = t; spec = previewSpec(t);
    tabSel.value = String(t.book.tab); headBox.checked = t.named; rowIn.value = String(t.skipped + 1);
    const find = (re, not) => t.head.find((h) => re.test(h) && !(not && not.test(h))) || "";
    const line1 = find(/name|product|title|room/i) || t.head[0] || "";
    let line2 = find(/shelf|sku|bin|room|location/i, /name|product/i);
    if (line2 === line1) line2 = spec.type === "wifi" ? spec.fields.ssid || "" : ""; // never the same column twice
    textCols = [line1, line2];
    const id = find(/sku|code|\bid\b|asset/i); nameIn.value = id ? `{${id}}` : "";
    nameIn.placeholder = `{${id || line1}}`;
    colList.textContent = ""; for (const h of t.head) { const o = el("option"); o.value = h; colList.append(o); }
    for (const [i, s] of textSel.entries()) {
      s.textContent = ""; const none = el("option", null, "Nothing"); none.value = ""; s.append(none);
      for (const h of t.head) { const o = el("option", null, h); o.value = h; s.append(o); }
      s.value = textCols[i];
    }
    typeSel.value = spec.type; drawFields(); refresh();
  }
  tabSel.addEventListener("change", () => useTable(pickTable(table.book, { tab: Number(tabSel.value) })));
  headBox.addEventListener("change", () => useTable(pickTable(table.book, { header: headBox.checked, at: table.skipped })));
  rowIn.addEventListener("change", () => useTable(pickTable(table.book, { header: headBox.checked, at: Math.max(1, Math.floor(Number(rowIn.value)) || 1) - 1 })));
  const loadBytes = (f) => load(async () => readFile(new Uint8Array(await f.arrayBuffer()), f.name), f.name);
  pick.addEventListener("click", () => file.click());
  file.addEventListener("change", () => { if (file.files[0]) loadBytes(file.files[0]); file.value = ""; });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("ts-over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("ts-over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("ts-over"); const f = e.dataTransfer?.files?.[0]; if (f) loadBytes(f); });
  pasteBtn.addEventListener("click", () => load(async () => readText(paste.value), "the pasted rows"));
  stock.addEventListener("click", () => load(async () => readText(asTsv(STOCK_LIST)), "the stock list"));
  wifi.addEventListener("click", () => load(async () => readText(asTsv(CAFE_WIFI)), "the Wi-Fi list"));
  numBtn.addEventListener("click", () => load(async () => readText(asTsv(sequence({ prefix: numIn.prefix.value, start: numIn.start.value, count: numIn.count.value, pad: numIn.pad.value }))), "the numbers"));
  again.addEventListener("click", () => { aborter?.abort(); pendingJob = null; table = null; work.hidden = true; start.hidden = false; dropMsg.textContent = ""; paste.focus(); });

  // ---- settings ----
  function drawFields() {
    fieldsBox.textContent = "";
    for (const [i, f] of FIELDS[spec.type].entries()) {
      const inp = el("input", "sk-input"); inp.id = `ts-f-${f}`; inp.setAttribute("list", "ts-cols"); inp.value = spec.fields[f] || "";
      inp.placeholder = i === 0 ? (spec.type === "link" ? "A column, or https://shop.com/p/{sku}" : "A column, or a pattern with {column}") : "Optional";
      inp.addEventListener("input", () => { spec.fields[f] = inp.value; refresh(); });
      fieldsBox.append(el("div", "sk-field", [lab(inp.id, FIELD_LABEL[f] + (i === 0 ? "" : " (optional)")), inp]));
    }
  }
  typeSel.addEventListener("change", () => {
    const g = guessSpec(table.head), first = FIELDS[typeSel.value][0];
    spec = g.type === typeSel.value ? g : { type: typeSel.value, fields: { [first]: table.head.find((h) => h.toLowerCase().includes(first)) || table.head[0] } };
    drawFields(); refresh();
  });
  for (const [i, s] of textSel.entries()) s.addEventListener("change", () => { textCols[i] = s.value; drawPreview(); panel.drawSheet(); });
  sizeIn.addEventListener("change", refresh);

  // ---- check, table, preview ----
  function refresh() {
    if (!table) return;
    checked = checkRows(table, spec, { sizeMm: Math.max(10, Number(sizeIn.value) || 20) });
    const { total, ok } = checked.counts;
    summary.textContent = checked.missing || (total ? WORDS.summary(checked.counts) : "No rows to label here.");
    readNote.textContent = [headNote(table), checked.counts.blank ? WORDS.blank(checked.counts.blank) : ""].filter(Boolean).join(" ");
    summary.dataset.kind = checked.missing ? "error" : total && total === ok ? "done" : "";
    problems.textContent = "";
    for (const r of checked.rows.filter((x) => !x.ok).slice(0, 8)) problems.append(el("li", "sk-error-text", r.problems[0].text));
    leftOut.hidden = checked.missing || total === ok; leftOut.textContent = total > ok ? `${total - ok} row${total - ok === 1 ? " is" : "s are"} left out. The Check column says why.` : "";
    drawTable(); drawPreview(); paintGo(); panel.drawSheet();
  }
  const BADGE = { empty: "Empty", duplicate: "Repeat", tooLong: "Too long", notLink: "Not a link" };
  function drawTable() {
    const t = el("table", "sk-table"), head = el("tr");
    head.append(el("th", "sk-rownum", "Row"), el("th", null, "Check"), ...table.head.map((h) => el("th", null, h)));
    t.append(el("thead", null, head));
    const body = el("tbody");
    for (const r of checked.rows.slice(0, SHOWN_ROWS)) {
      const badge = el("span", `sk-badge ${r.ok ? "sk-badge--ok" : "sk-badge--error"}`, r.ok ? "Ready" : BADGE[r.problems[0].kind]);
      if (!r.ok) badge.title = r.problems.map((p) => p.text).join(" ");
      body.append(el("tr", null, [el("td", "sk-rownum", String(r.row)), el("td", null, badge), ...table.rows[r.index].map((c) => el("td", null, c))]));
    }
    t.append(body); tableWrap.textContent = ""; tableWrap.append(t);
    if (checked.rows.length > SHOWN_ROWS) tableWrap.append(el("p", "sk-hint", `Showing the first ${SHOWN_ROWS} rows of ${checked.rows.length}. Every row is checked and made.`));
  }
  function drawPreview(animate = true) {
    previewGrid.textContent = "";
    const first = checked.rows.filter((r) => r.ok).slice(0, PREVIEW);
    if (!first.length) { previewGrid.append(el("p", "sk-hint", "The first labels show here once a row is ready.")); return; }
    const st = panel.printStyle();
    for (const [k, r] of first.entries()) {
      let src; try { const m = makeMatrix(r.data, st.ecc); src = svgUrl(toSvg(m, { dark: st.dark, light: st.light, quiet: st.quiet, dots: st.dots, box: logoBox(m.size, st), logo: st.logo ? st.logoImage : null })); } catch { continue; }
      const img = el("img"); img.width = 112; img.height = 112; img.src = src;
      const lines = textCols.filter(Boolean).map((c) => fillPattern(c, table.head, table.rows[r.index]).value).filter(Boolean);
      img.alt = `Code for row ${r.row}` + (lines.length ? `: ${lines.join(", ")}` : "");
      const card = el("figure", "ts-label", [img, el("figcaption", null, lines.map((l) => /^\d{12,14}$/.test(l) ? el("span", "ts-num", [l.slice(0, 7), el("wbr"), l.slice(7)]) : el("span", null, l)))]);
      Object.assign(card.style, { background: st.light, color: st.dark });
      if (animate) card.style.animationDelay = `${k * 30}ms`; else card.style.animation = "none"; // no drop while a colour is dragged
      previewGrid.append(card);
    }
  }
  function paintGo() {
    const make = rowsToMake(checked, isPro());
    go.disabled = !make.idxs.length; panel.pdfBtn.disabled = !make.idxs.length;
    const pro = isPro(), n = (x) => x.toLocaleString("en-US"), all = make.idxs.length + make.leftOut;
    go.textContent = make.leftOut ? (pro ? `Download the first ${n(make.idxs.length)} labels (Pro makes ${n(BATCH_CAP)} a batch)` : `Download the first ${n(make.idxs.length)} labels`) : `Download ${make.idxs.length ? n(make.idxs.length) + " " : ""}labels as a ZIP`;
    more.hidden = !make.leftOut || pro; more.textContent = all > BATCH_CAP ? `Make up to ${n(BATCH_CAP)} with Pro` : `Make all ${n(all)} with Pro`;
  }
  more.addEventListener("click", () => onNeedPro({ title: "Make every label in one go", body: `Free makes ${FREE_LIMIT} labels a batch. Your list and settings stay here: press Back to keep working, or get Pro for up to ${BATCH_CAP.toLocaleString("en-US")} a batch.` }));

  // ---- export ----
  go.addEventListener("click", async () => {
    const pro = isPro(), make = rowsToMake(checked, pro);
    if (!make.idxs.length) return;
    aborter = new AbortController();
    go.disabled = true; stop.hidden = false; bar.hidden = false; fill.style.width = "0%"; done.textContent = ""; done.dataset.kind = "";
    try {
      const out = await runExport("zip", { table: { head: table.head, rows: table.rows, firstRow: table.firstRow }, opts: { spec, idxs: make.idxs, pro, png: Number(pngSel.value), svg: true, style: panel.getStyle(), namePattern: nameIn.value.trim() } }, { signal: aborter.signal,
        onProgress: (n, total) => { fill.style.width = `${Math.round((n / total) * 100)}%`; done.textContent = `Making label ${n} of ${total}...`; } });
      const url = URL.createObjectURL(new Blob(out.parts, { type: "application/zip" }));
      const a = el("a"); a.href = url; a.download = `tagsheet-${out.results.length}-labels.zip`; document.body.append(a); a.click(); a.remove();
      onFinish(); // counts one finished export; nothing about it is sent
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      done.textContent = out.failed ? `${out.results.length.toLocaleString("en-US")} labels. ${out.failed} did not read back: see the check column in codes.csv.` : `${out.results.length.toLocaleString("en-US")} labels. Every code checked. Your list never left your computer.`;
      done.dataset.kind = out.failed ? "error" : "done";
      done.classList.remove("as-land"); void done.offsetWidth; done.classList.add("as-land");
    } catch (e) {
      done.dataset.kind = "error";
      done.textContent = e.code === "stopped" ? "Stopped. Nothing was saved." : "The ZIP could not be made in this browser. Try fewer rows or a smaller PNG size.";
    } finally { go.disabled = false; stop.hidden = true; bar.hidden = true; aborter = null; paintGo(); }
  });
  stop.addEventListener("click", () => aborter?.abort());
  // "(Pro)" tags show only on Free.
  const proTagged = [...box.querySelectorAll("button, label, option")].filter((n) => n.children.length === 0 && n.textContent.endsWith(PRO_SUFFIX));
  for (const n of proTagged) n.dataset.proBase = n.textContent.slice(0, -PRO_SUFFIX.length);
  function paintProTags() { const pro = isPro(); for (const n of proTagged) n.textContent = proTag(n.dataset.proBase, pro); }
  paintProTags();
  return { paintProTags };
}
