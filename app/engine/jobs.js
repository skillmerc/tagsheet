// Saved jobs (Pro): the mapping (code type and fields, text lines, file names), code width and PNG size, the code
// style (without the logo picture), the sheet (layout or custom grid, start at label) and the printer offsets, under
// a name in this browser. A job file (.json) moves a job to another browser. No rows are ever in a job.
export const JOBS_KEY = "tagsheet.jobs";
export const JOB_KIND = "tagsheet-job";
const MAX_NAME = 60;

const str = (v, n = 200) => String(v ?? "").slice(0, n);
/** A clean job from anything (a file, local storage): plain words on what is wrong, never a crash. */
export function cleanJob(j) {
  if (!j || typeof j !== "object" || j.kind !== JOB_KIND || j.version !== 1) throw new Error("That file is not a Tagsheet job.");
  const name = str(j.name, MAX_NAME).trim(); if (!name) throw new Error("The job needs a name.");
  const s = j.settings || {};
  const spec = s.spec && typeof s.spec === "object" ? { type: str(s.spec.type, 20), fields: Object.fromEntries(Object.entries(s.spec.fields || {}).map(([k, v]) => [str(k, 30), str(v)])) } : null;
  return { kind: JOB_KIND, version: 1, name, savedAt: str(j.savedAt, 40), settings: {
    spec, textCols: [0, 1].map((i) => str(s.textCols?.[i])), sizeMm: Number(s.sizeMm) || 20, png: Number(s.png) || 512, namePattern: str(s.namePattern),
    sheet: s.sheet && typeof s.sheet === "object" ? JSON.parse(JSON.stringify(s.sheet)) : null } };
}
export function makeJob(name, settings, now = new Date()) { return cleanJob({ kind: JOB_KIND, version: 1, name, savedAt: now.toISOString(), settings }); }
export function loadJobs(store = globalThis.localStorage) {
  try { const a = JSON.parse(store?.getItem(JOBS_KEY) || "[]"); return Array.isArray(a) ? a.flatMap((j) => { try { return [cleanJob(j)]; } catch { return []; } }) : []; } catch { return []; }
}
const write = (jobs, store) => store?.setItem(JOBS_KEY, JSON.stringify(jobs));
/** Save (a job with the same name is replaced). Returns the list. */
export function saveJob(job, store = globalThis.localStorage) {
  const jobs = loadJobs(store).filter((j) => j.name.toLowerCase() !== job.name.toLowerCase()); jobs.unshift(cleanJob(job)); write(jobs, store); return jobs;
}
/** Delete by name. Returns { jobs, removed, at } so Undo can put it back where it was. */
export function deleteJob(name, store = globalThis.localStorage) {
  const jobs = loadJobs(store), at = jobs.findIndex((j) => j.name === name); if (at < 0) return { jobs, removed: null, at };
  const [removed] = jobs.splice(at, 1); write(jobs, store); return { jobs, removed, at };
}
export function restoreJob(job, at, store = globalThis.localStorage) {
  const jobs = loadJobs(store).filter((j) => j.name !== job.name); jobs.splice(Math.max(0, Math.min(at, jobs.length)), 0, job); write(jobs, store); return jobs;
}
export const jobFile = (job) => new TextEncoder().encode(JSON.stringify(job, null, 2) + "\n");
export function readJobFile(text) { let j; try { j = JSON.parse(String(text)); } catch { throw new Error("That file is not a Tagsheet job."); } return cleanJob(j); }
export const jobFileName = (job) => `tagsheet-job-${job.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "saved"}.json`;
