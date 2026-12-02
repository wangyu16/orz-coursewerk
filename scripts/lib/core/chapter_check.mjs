// The light check, one chapter at a time (owner 2026-12-01; req.light.chapter, req.light.course-run). A whole-course quick
// check of General Chemistry (19 chapters) on testing ran 30 minutes and was cut off before it finished. Per chapter is now
// the normal way:
//   chapter   the light check's fast parts on that chapter alone: the four light modules (ms11 slide fidelity, ms12 slide
//             style, ms14 copyright R1–R4, ms15 organization and quick quality), each in its own processes as always (up to
//             four at a time: runner.mjs `parallel`), on a
//             snapshot that holds only the chapter's pages and assets and the course files they read; the record's integrity
//             (the decision log, the unit records); the chapter's unindexed edits, quick-read notes and condensation notes.
//             What concerns the whole course (R5 adapted sources, R6 ATTRIBUTION.md, the README, organization across
//             chapters, the obligations, the format and consistency modules) is the course wrap-up's: the whole gate, once.
//   record    one line per chapter check in private/coursewerk/checks/<yyyy-mm>.jsonl (append-only, as every check record),
//             with `scope: { chapter }` and the chapter's content hash; and private/coursewerk/checks/chapters/<slug>.md.
//   current   a chapter whose last record was made at its current content hash, by this chapter check (CHAPTER_CHECKS), with
//             its quick read done, is not checked again in a whole-course run (it is reported as unchanged).
// Nothing here clears, waives or approves anything: the level's rules are check_level.mjs's (atLevel), unchanged.
import fs from "node:fs";
import path from "node:path";
import { canonicalJson, sha256 } from "../records/canonical.mjs";
import { recordFile } from "../records/paths.mjs";
import { parseLog, readLogText } from "../records/log.mjs";
import { readRegistry } from "../records/registry.mjs";
import { runCheckpoint } from "../skeleton/runner.mjs";
import { evaluateGate, logFindings } from "../skeleton/gate.mjs";
import { profileOf, QUICK_PARALLEL } from "../skeleton/full_gate.mjs";
import { liveReader, manifestChapters, manifestUnits } from "./package_reader.mjs";
import { unindexedFindings, documentEntries } from "./units_index.mjs";
import { unitRecordFindings } from "./unit_records.mjs";
import { logRecordFindings } from "./reconcile.mjs";
import { unitInfoOf, chapterOfFinding } from "./workflow.mjs";
import { atLevel, INTEGRITY_KINDS } from "./check_level.mjs";
import { CHECKS_DIR, ORGANIZATION, QUALITY, appendCheckRecord } from "./check_report.mjs";
import { extractGraphics } from "./fidelity.mjs";
import { glanceFindings } from "../verify/glance.mjs";
import { condenseFindings } from "../verify/condense.mjs";

/** The light modules a chapter check runs (the others read the whole course: the wrap-up runs them). */
export const LIGHT_CHAPTER_MODULES = Object.freeze(["ms11-slide-fidelity", "ms12-slide-style", "ms14-copyright", "ms15-quick-quality"]);
/** What a chapter check runs, as a number: raised when that changes, so an older chapter record is no longer current. */
export const CHAPTER_CHECKS = 1;
export const CHAPTER_REPORTS = `${CHECKS_DIR}/chapters`;
/** Course files the chapter's checks read (copyright: the provenance record and the foundation; the slide style; the
 *  declared documents a slide may cite). Never the README or ATTRIBUTION.md: those are the wrap-up's. */
const COURSE_FILES = new Set(["alembic.json", "private/coursewerk/FOUNDATION.json", "private/coursewerk/coursewerk.json", "private/coursewerk/PROVENANCE.json", "private/coursewerk/DOCUMENTS.json"]);
const SKIP_DIRS = new Set([".git", "node_modules"]);
/** Kinds that are about the course as a whole, never a chapter's (a chapter alone cannot tell): the wrap-up raises them. An
 *  asset two chapters show is never misplaced, which one chapter's pages cannot see; R5 and R6 read every page. */
export const COURSE_ONLY_KINDS = Object.freeze(new Set(["org-asset-place", "rights-source-unrecorded", "rights-attribution-stale"]));

function walk(root, dir = root, out = []) {
  let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(root, path.join(dir, e.name), out); continue; }
    if (e.isFile()) out.push(path.relative(root, path.join(dir, e.name)).split(path.sep).join("/"));
  }
  return out;
}
const norm = (p) => String(p).replace(/\\/g, "/").replace(/^\.\//, "");

/** The chapter's own pages (study guide, slides, practice, plan; their unit folders; documents declared for it). */
export function chapterPages(root, ch, { files = walk(root), reader = liveReader(root) } = {}) {
  const own = new Set([`study-guide/${ch}.md`, `practice/${ch}.md`, `slides/${ch}.slides.md`, `slides/${ch}.md`, `concepts/${ch}.md`, `assessment-support/${ch}.md`]);
  const folder = new RegExp(`^(?:study-guide|slides|practice)/chapters/${ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/.+\\.md$`);
  const declared = new Set(documentEntries(reader).filter((d) => d.chapters.includes(ch)).map((d) => d.source));
  return files.filter((f) => own.has(f) || folder.test(f) || declared.has(f)).sort();
}

/** The chapter's pages and assets: { pages, assets } (assets: its folder, and every local asset its pages show, with descriptions). */
export function chapterFiles(root, ch, { files = walk(root), reader = liveReader(root) } = {}) {
  const pages = chapterPages(root, ch, { files, reader }), have = new Set(files), assets = new Set();
  for (const f of files) if (f.startsWith(`assets/${ch}/`)) assets.add(f);
  for (const page of pages) {
    let figs = []; try { figs = extractGraphics(reader.text(page) || "", page).figures; } catch { figs = []; }
    for (const g of figs) if (g.kind === "image" && have.has(g.key)) assets.add(g.key);
  }
  for (const a of [...assets]) if (have.has(`${a}.about.json`)) assets.add(`${a}.about.json`);
  return { pages, assets: [...assets].sort() };
}

/** The chapter's content hash: its pages and assets, and the provenance items that name its assets. */
export function chapterHash(root, ch, { files = walk(root), reader = liveReader(root) } = {}) {
  const { pages, assets } = chapterFiles(root, ch, { files, reader });
  const entries = [...pages, ...assets].map((rel) => [rel, sha256(fs.readFileSync(path.join(root, rel)))]);
  let items = []; try { items = JSON.parse(reader.text("private/coursewerk/PROVENANCE.json") || "{}").items || []; } catch { items = []; }
  const mine = new Set(assets);
  const prov = (Array.isArray(items) ? items : []).filter((x) => x && typeof x.localPath === "string" && mine.has(norm(x.localPath)));
  return sha256(canonicalJson({ v: 1, files: entries, provenance: prov }));
}

/** The title of a chapter (the manifest's), or its slug. */
export function chapterTitle(reader, ch) {
  try { return manifestUnits(JSON.parse(reader.text("alembic.json"))).find((c) => c.slug === ch)?.title || ch; } catch { return ch; }
}

/** Does a finding concern this chapter (its pages or assets, its units, or its name)? */
function concernsChapter(f, ch, mine, deliverableOf) {
  const ev = f.evidence || {};
  if ([ev.file, ev.asset, ev.target, ...(Array.isArray(ev.pages) ? ev.pages : [])].some((x) => typeof x === "string" && mine.has(x))) return true;
  if ((f.units || []).some((u) => mine.has(deliverableOf.get(u)))) return true;
  if (Array.isArray(ev.assets) && ev.assets.some((a) => a?.chapter === ch)) return true;
  const c = chapterOfFinding(f, deliverableOf);
  return c === ch || (Array.isArray(c) && c.length === 1 && c[0] === ch);
}

/** Which findings a chapter's result keeps: every finding of the package-wide integrity kinds (it holds Publish at either
 *  scope), and everything else that concerns the chapter, but what only the whole course can tell. */
const chapterKeep = (ch, mine, deliverableOf) => (f) => (f.module === "skeleton" && INTEGRITY_KINDS.has(f.kind)) || (!COURSE_ONLY_KINDS.has(f.kind) && concernsChapter(f, ch, mine, deliverableOf));

/**
 * The findings of a whole-course result that a chapter's result holds (v1.3.0: a chapter's thorough verdict and the
 * hand-in of a chapter's check): the same selection as the chapter's light check. Course-only kinds are kept when
 * `courseOnly` is true (the thorough verdict reads the whole gate, where they were raised for every chapter at once).
 */
export function chapterFindingsOf(root, ch, findings, { reader = liveReader(root), files = walk(root), courseOnly = false } = {}) {
  const { pages, assets } = chapterFiles(root, ch, { files, reader });
  const mine = new Set([...pages, ...assets]);
  const info = unitInfoOf(root, reader), deliverableOf = new Map([...info].map(([k, v]) => [k, v.deliverable]));
  const keep = chapterKeep(ch, mine, deliverableOf);
  return findings.filter((f) => keep(f) || (courseOnly && COURSE_ONLY_KINDS.has(f.kind) && concernsChapter(f, ch, mine, deliverableOf)));
}

/**
 * The chapter's light check (deterministic, no AI): { chapter, title, hash, basis, findings, gate, light, wiring, level }.
 * Every finding of the package-wide integrity kinds is kept (it holds Publish at either scope); everything else only when it
 * concerns the chapter.
 */
export function runChapterCheck(root, ch, { profile = null, parallel = QUICK_PARALLEL } = {}) {
  root = path.resolve(root);
  const reader = liveReader(root), files = walk(root);
  if (!manifestChapters(reader).includes(ch)) throw new Error(`no chapter ${ch} in alembic.json (its units: ${manifestChapters(reader).join(", ") || "none"})`);
  profile = profileOf(root, profile);
  const { pages, assets } = chapterFiles(root, ch, { files, reader });
  const mine = new Set([...pages, ...assets]);
  const declaredDocs = new Set(documentEntries(reader).map((d) => d.source));
  const include = (rel) => mine.has(rel) || COURSE_FILES.has(rel) || declaredDocs.has(rel);
  let registry; try { registry = readRegistry(root); } catch (e) { registry = { schemaVersion: 1, modules: [], __readError: e.message }; }
  const run = runCheckpoint({ root, checkpoint: "V8", profile, registry, include, only: LIGHT_CHAPTER_MODULES, parallel });
  const basis = run.snapshot.id;
  const info = unitInfoOf(root, reader), deliverableOf = new Map([...info].map(([k, v]) => [k, v.deliverable]));
  const core = [...unindexedFindings(root, reader, basis), ...glanceFindings(root, reader, basis), ...condenseFindings(root, reader, basis),
    ...unitRecordFindings(root, basis), ...logRecordFindings(root, basis), ...logFindings(root, basis)];
  const findings = [...run.findings, ...core].filter(chapterKeep(ch, mine, deliverableOf));
  const maturityOf = (name) => run.wiring.ran.find((r) => r.name === name)?.maturity || "stable";
  const gate = evaluateGate({ findings, maturityOf, approvalProblems: [] });
  const r = atLevel({ checkpoint: "V8", profile, basis, findings, approvalProblems: [], gate, wiring: run.wiring, maturityOf }, "light");
  return { ...r, chapter: ch, title: chapterTitle(reader, ch), hash: chapterHash(root, ch, { files, reader }), pages, assets };
}

const open = (f) => f.status !== "resolved" && f.status !== "answered";
const short = (s, n = 200) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const where = (f) => f.evidence?.asset || f.evidence?.file || f.evidence?.target || (f.units || [])[0] || null;
const LIST = 30;

/**
 * The chapter's record and report. `read`: what this check's quick read did ({ done, sections, notes, unreadable, error? });
 * `condense`: the condensation reviews it ran ({ done, slides, concerns, error? }).
 */
export function chapterReport(root, r, { at = new Date().toISOString(), coursewerk = null, read = { done: false }, condense = { done: false }, seconds = null } = {}) {
  const findings = r.findings.filter(open);
  const copyright = findings.filter((f) => f.module === "ms14-copyright").map((f) => ({ code: f.kind, path: where(f), fix: short(f.evidence?.fix || f.evidence?.note, 240) }));
  const organization = findings.filter((f) => ORGANIZATION.has(f.kind)).map((f) => ({ code: f.kind, path: where(f), what: short(f.evidence?.note || f.evidence?.what || f.evidence?.rule) }));
  const quality = findings.filter((f) => QUALITY.has(f.kind)).map((f) => ({ code: f.kind, path: where(f), what: short(f.evidence?.note || f.evidence?.what || f.evidence?.rule) }));
  const held = r.gate.blocking.map((f) => ({ code: f.kind, path: where(f), what: short(f.evidence?.what || f.evidence?.rule || f.evidence?.note) }));
  const last = parseLog(readLogText(root)).at(-1);
  const record = {
    v: 1, scope: { chapter: r.chapter }, level: "light", at, coursewerk, checks: CHAPTER_CHECKS, chapterHash: r.hash, log: last ? { seq: last.seq, hash: last.hash } : null,
    publishable: !!r.gate.canPublish, held: held.slice(0, LIST), ...(held.length > LIST ? { heldCount: held.length } : {}),
    copyright: { warnings: copyright.slice(0, LIST), count: copyright.length }, organization: { open: organization.slice(0, LIST), count: organization.length },
    quality: { notes: quality.slice(0, LIST), count: quality.length }, read, condense, modules: r.wiring.ran.map((m) => m.name), ...(seconds != null ? { seconds } : {}),
  };
  return { record, markdown: chapterMarkdown(record, r.title) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The chapter's headline: publishable now, or what holds it. */
export function chapterHeadline(record, title) {
  const n = record.heldCount || record.held.length;
  return record.publishable ? `${title}: publishable now (quick check)` : `${title}: held by ${plural(n, "problem")} with the course's records`;
}
function chapterMarkdown(r, title) {
  const L = [`# ${chapterHeadline(r, title)}`, "", `Checked ${r.at} at the light level, this chapter only${r.coursewerk ? ` (Coursewerk ${r.coursewerk})` : ""}. A quick check, not a verification; what concerns the whole course comes with the course's wrap-up.`, ""];
  if (r.held.length) { L.push("## What holds Publish", ""); for (const h of r.held.slice(0, 5)) L.push(`- ${h.code}${h.path ? ` (${h.path})` : ""}: ${h.what}`); L.push(""); }
  L.push(`## Copyright: ${r.copyright.count ? `${plural(r.copyright.count, "item")} to settle (a warning: publishing is not held)` : "nothing to settle"}`, "");
  for (const w of r.copyright.warnings.slice(0, 8)) L.push(`- ${w.path || "the chapter"}: ${w.fix}`);
  if (r.copyright.count > 8) L.push(`- and ${r.copyright.count - 8} more`);
  L.push("", `## Organization: ${r.organization.count ? plural(r.organization.count, "item") : "in order"}`, "");
  for (const o of r.organization.open.slice(0, 5)) L.push(`- ${o.code}${o.path ? ` (${o.path})` : ""}: ${o.what}`);
  const readLine = r.read.done ? `a quick read of ${plural(r.read.sections, "section")}${r.read.notes ? `, ${plural(r.read.notes, "note")}` : ""}` : `the quick read did not run${r.read.error ? ` (${r.read.error})` : ""}`;
  L.push("", `## Quality: ${r.quality.count ? plural(r.quality.count, "note") : "no notes"} (${readLine})`, "");
  for (const q of r.quality.notes.slice(0, 5)) L.push(`- ${q.code}${q.path ? ` (${q.path})` : ""}: ${q.what}`);
  return L.join("\n") + "\n";
}

/** Append the chapter's record and rewrite its report. Returns the paths written. */
export function writeChapterReport(root, { record, markdown }) {
  const rec = appendCheckRecord(root, record);
  const dir = recordFile(root, CHAPTER_REPORTS);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${record.scope.chapter}.md`), markdown);
  return { record: rec, report: `${CHAPTER_REPORTS}/${record.scope.chapter}.md` };
}

/** The last chapter record of each chapter at a level (light: the quick check's; thorough: the thorough check's, v1.3.0):
 *  Map(slug → record). */
export function chapterRecords(root, { level = "light" } = {}) {
  const dir = recordFile(root, CHECKS_DIR), out = new Map();
  if (!fs.existsSync(dir)) return out;
  const key = (f) => { const m = /^(\d{4}-\d{2})(?:\.(\d+))?\.jsonl$/.exec(f); return `${m[1]}.${String(m[2] || 1).padStart(4, "0")}`; };
  for (const f of fs.readdirSync(dir).filter((x) => /^\d{4}-\d{2}(?:\.\d+)?\.jsonl$/.test(x)).sort((a, b) => key(a).localeCompare(key(b))))
    for (const l of fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter(Boolean)) {
      let j; try { j = JSON.parse(l); } catch { continue; }
      if (j?.scope?.chapter && (j.level ?? "light") === level) out.set(j.scope.chapter, j);
    }
  return out;
}

/** Is the chapter's last record current (same content, same chapter check, its quick read done)? */
export const recordCurrent = (rec, hash) => !!rec && rec.chapterHash === hash && rec.checks === CHAPTER_CHECKS && rec.read?.done === true;

/** Every chapter in course order with its state: [{ chapter, title, hash, current, last }]. */
export function coursePlan(root) {
  root = path.resolve(root);
  const reader = liveReader(root), files = walk(root), recs = chapterRecords(root);
  return manifestChapters(reader).map((ch) => {
    const hash = chapterHash(root, ch, { files, reader }), last = recs.get(ch) || null;
    return { chapter: ch, title: chapterTitle(reader, ch), hash, current: recordCurrent(last, hash), last: last ? { at: last.at, publishable: last.publishable, copyright: last.copyright?.count ?? 0, quality: last.quality?.count ?? 0 } : null };
  });
}
export const packageFiles = (root) => walk(root);
