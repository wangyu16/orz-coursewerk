// The check report (owner 2026-11-29; design §2.6; req.light.report): what a gate run at a level found, for the person.
//   record   private/coursewerk/checks/<yyyy-mm>.jsonl — one line per reported run, appended (an Alembic record file is
//            append-only: FC-16 v1 §4)
//   report   private/coursewerk/checks/LATEST.md — rewritten each run: a headline ("Publishable now", or what holds it),
//            then copyright (warnings), organization, quality, and what the thorough check still owes. About 40 lines; past
//            that, counts and a pointer to the record.
// Both travel to Alembic through the existing hand-in (site_handback carries private/coursewerk/). Nothing in Alembic
// changes. The public CHECKED.json says the level too (site_export.mjs).
import fs from "node:fs";
import path from "node:path";
import { recordFile } from "../records/paths.mjs";
import { parseLog, readLogText } from "../records/log.mjs";
import { publishContentHash } from "./workflow.mjs";
import { OWED_FOR_THOROUGH } from "./check_level.mjs";
import { glanceCost } from "../verify/glance.mjs";
import { ROLL_BYTES } from "./site_export.mjs";

export const CHECKS_DIR = "private/coursewerk/checks";
export const ORGANIZATION = new Set(["org-block-id-missing", "org-block-id-duplicate", "org-asset-place", "units-not-indexed", "unit-unlinked", "slide-provenance-missing", "slide-provenance-dangling",
  "document-unchecked", "include-unchecked", "objective-uncovered", "guide-entry-short", "course-objective-uncovered", "unit-link-dangling"]);
export const QUALITY = new Set(["q-empty-page", "q-placeholder", "q-starter-unchanged", "glance-note", "format-contract", "house-notation", "link-broken", "asset-missing", "external-link-unresolved",
  "slide-style", "slide-style-deck", "slide-formula-unsourced", "slide-smiles-unsourced", "slide-figure-unsourced", "slide-table-unsourced", "slide-graphic-unmatched", "slide-number-unsourced",
  "slide-condensation", "slide-source-changed", "computation-mismatch", "equation-unbalanced", "content-hidden"]);
const LIST = 50;
const open = (f) => f.status !== "resolved" && f.status !== "answered";
const short = (s, n = 200) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const where = (f) => f.evidence?.asset || f.evidence?.file || f.evidence?.target || (f.units || [])[0] || null;

/** The report of one gate run: { record, markdown }. */
// `chapters` (the quick check's course run, chapter_check.mjs; v1.2.0): { checked, of, thisRun, unchanged } — said in the record
// and under the headline. Without it the report is as before.
export function checkReport(root, g, { at = new Date().toISOString(), coursewerk = null, unreviewed = [], inputs = false, answered = () => false, chapters = null } = {}) {
  const findings = g.findings.filter(open).filter((f) => !answered(f));
  const copyright = findings.filter((f) => f.module === "ms14-copyright").map((f) => ({ code: f.kind, path: where(f), page: f.evidence?.file ?? null, fix: short(f.evidence?.fix || f.evidence?.note, 240) }));
  const organization = findings.filter((f) => ORGANIZATION.has(f.kind)).map((f) => ({ code: f.kind, path: where(f), what: short(f.evidence?.note || f.evidence?.what || f.evidence?.rule, 200) }));
  const quality = findings.filter((f) => QUALITY.has(f.kind)).map((f) => ({ code: f.kind, path: where(f), what: short(f.evidence?.note || f.evidence?.what || f.evidence?.rule, 200) }));
  const owed = {};
  for (const f of g.findings.filter(open)) { const k = OWED_FOR_THOROUGH[f.kind]; if (k) owed[k] = (owed[k] || 0) + Math.max(1, (f.units || []).length); }
  if (unreviewed.length) owed.knowledge = unreviewed.length;
  const prev = lastRecord(root);
  const glance = glanceCost(root, prev?.at || "");
  const last = parseLog(readLogText(root)).at(-1);
  const held = g.gate.blocking.map((f) => ({ code: f.kind, path: where(f), what: short(f.evidence?.what || f.evidence?.rule || f.evidence?.note, 200) }));
  const record = {
    v: 1, level: g.level || "thorough", at, coursewerk, log: last ? { seq: last.seq, hash: last.hash } : null, contentHash: publishContentHash(root),
    publishable: !!g.gate.canPublish, held: held.slice(0, LIST), ...(held.length > LIST ? { heldCount: held.length } : {}),
    ...(g.level !== "light" && (g.gate.approvalProblems || []).length ? { approvalProblems: g.gate.approvalProblems.length } : {}),
    copyright: { warnings: copyright.slice(0, LIST), count: copyright.length, copiedProse: inputs ? "checked against the pinned sources (ms6, ms10)" : "not run (no source texts here)" },
    organization: { open: organization.slice(0, LIST), count: organization.length },
    quality: { notes: quality.slice(0, LIST), count: quality.length, sampled: glance.sampled.slice(0, LIST), calls: glance.calls },
    owedForThorough: owed, costUsd: glance.costUsd, ...(chapters ? { chapters } : {}),
  };
  return { record, markdown: reportMarkdown(record) };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** LATEST.md: the headline, then each part, about 40 lines. */
export function reportMarkdown(r) {
  const L = [];
  const head = r.publishable ? "Publishable now" : `Held: ${plural(r.held.length + (r.heldCount ? r.heldCount - r.held.length : 0), "problem")} with the course's records${r.approvalProblems ? `, and ${plural(r.approvalProblems, "plan")} to approve` : ""}`;
  L.push(`# ${head}`, "", `Checked ${r.at} at the ${r.level} level${r.coursewerk ? ` (Coursewerk ${r.coursewerk})` : ""}. ${r.level === "light" ? "A quick check, not a verification: copyright warnings, organization and a quick quality pass." : "The thorough check: every fact, review and approval holds Publish."}`, "");
  if (r.chapters) L.push(`Chapters: ${r.chapters.checked} of ${r.chapters.of} checked${r.chapters.thisRun != null ? ` (${r.chapters.thisRun} in this run, ${r.chapters.unchanged} unchanged since their last check)` : ""}; each chapter's own report is in private/coursewerk/checks/chapters/.`, "");
  if (r.held.length) { L.push("## What holds Publish", ""); for (const h of r.held.slice(0, 5)) L.push(`- ${h.code}${h.path ? ` (${h.path})` : ""}: ${h.what}`); if (r.held.length > 5) L.push(`- and ${r.held.length - 5} more (see the record)`); L.push(""); }
  L.push(`## Copyright: ${r.copyright.count ? `${plural(r.copyright.count, "item")} to settle (a warning: publishing is not held)` : "nothing to settle"}`, "");
  for (const w of r.copyright.warnings.slice(0, 8)) L.push(`- ${w.path || w.page || "the course"}: ${w.fix}`);
  if (r.copyright.count > 8) L.push(`- and ${r.copyright.count - 8} more`);
  if (r.copyright.count) L.push("", "Each comes to you as a question (I made it / Here is the source / Remove it / Later); a figure can also be settled in its description in the workspace.");
  L.push(`- Copied prose: ${r.copyright.copiedProse}.`, "");
  L.push(`## Organization: ${r.organization.count ? plural(r.organization.count, "item") : "in order"}`, "");
  for (const o of r.organization.open.slice(0, 5)) L.push(`- ${o.code}${o.path ? ` (${o.path})` : ""}: ${o.what}`);
  if (r.organization.count > 5) L.push(`- and ${r.organization.count - 5} more`);
  L.push("", `## Quality: ${r.quality.count ? plural(r.quality.count, "note") : "no notes"}${r.quality.calls ? ` (a quick read of ${plural(r.quality.calls, "section")})` : ""}`, "");
  for (const q of r.quality.notes.slice(0, 5)) L.push(`- ${q.code}${q.path ? ` (${q.path})` : ""}: ${q.what}`);
  if (r.quality.count > 5) L.push(`- and ${r.quality.count - 5} more`);
  const owed = Object.entries(r.owedForThorough).filter(([, n]) => n > 0);
  L.push("", "## Owed for the thorough check", "", owed.length ? `${owed.map(([k, n]) => `${n} ${{ evidence: "facts to verify", absolutes: "absolute statements to review", reverify: "re-checks", linkReviews: "link reviews", framingReviews: "framing reviews", knowledge: "passages no blind review has read" }[k] || k}`).join(", ")}. Never waived: the thorough check owes every one.` : "Nothing.");
  L.push("", `The full record: private/coursewerk/checks/${String(r.at).slice(0, 7)}.jsonl.`);
  return L.join("\n") + "\n";
}

/** The last reported run's record (of the course: a chapter's record, with `scope`, is not one), or null. */
export function lastRecord(root) {
  const dir = recordFile(root, CHECKS_DIR);
  if (!fs.existsSync(dir)) return null;
  const key = (f) => { const m = /^(\d{4}-\d{2})(?:\.(\d+))?\.jsonl$/.exec(f); return `${m[1]}.${String(m[2] || 1).padStart(4, "0")}`; };
  const parts = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}(?:\.\d+)?\.jsonl$/.test(f)).sort((a, b) => key(a).localeCompare(key(b)));
  for (const f of parts.reverse()) {
    const lines = fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter(Boolean);
    for (const l of lines.reverse()) { let j; try { j = JSON.parse(l); } catch { continue; /* a line that does not read is skipped */ } if (!j?.scope) return j; }
  }
  return null;
}
/** Append the record to its month's part, and rewrite LATEST.md. Returns the paths written. */
export function writeCheckReport(root, { record, markdown }) {
  const rec = appendCheckRecord(root, record);
  fs.writeFileSync(path.join(recordFile(root, CHECKS_DIR), "LATEST.md"), markdown);
  return { record: rec, report: `${CHECKS_DIR}/LATEST.md` };
}
/** Append one record line to its month's part (a course's report or a chapter's). Returns its path. */
export function appendCheckRecord(root, record) {
  const dir = recordFile(root, CHECKS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  // a part stays under the 4 MB an Alembic record file may hold: a month rolls into numbered parts, new lines only ever
  // going into the last one (append-only)
  const month = String(record.at).slice(0, 7), line = JSON.stringify(record) + "\n";
  let n = 1; while (fs.existsSync(path.join(dir, `${month}.${n + 1}.jsonl`))) n++;
  let part = path.join(dir, n === 1 ? `${month}.jsonl` : `${month}.${n}.jsonl`);
  if (fs.existsSync(part) && fs.statSync(part).size + Buffer.byteLength(line) > ROLL_BYTES) part = path.join(dir, `${month}.${n + 1}.jsonl`);
  fs.appendFileSync(part, line);
  return path.relative(root, part).split(path.sep).join("/");
}
