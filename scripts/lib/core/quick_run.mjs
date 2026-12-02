// The quick check's runs (the light level, one chapter at a time; v1.2.0, moved here in v1.3.0 so that scripts/quick_check.mjs
// and the one-command job run, scripts/quick_check_job.mjs, run exactly the same check). A chapter: its quick read (glance, a
// few sections at a time), the condensation review of its cited slides, then its fast checks, its record and its report
// (chapter_check.mjs). A course: chapter by chapter, skipping every chapter checked and unchanged since, then the wrap-up (the
// whole gate at the light level and the course report). Nothing here clears, waives or approves anything.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { liveReader } from "./package_reader.mjs";
import { chapterHeadline, chapterReport, coursePlan, runChapterCheck, writeChapterReport, chapterRecords } from "./chapter_check.mjs";
import { headlessVerifier } from "../verify/dispatch.mjs";
import { runGlance, DEFAULT_K } from "../verify/glance.mjs";
import { runCondense, decksIn } from "../verify/condense.mjs";
import { runGate, QUICK_PARALLEL } from "../skeleton/full_gate.mjs";
import { checkReport, writeCheckReport } from "./check_report.mjs";
import { unreviewedKnowledge } from "./obligations.mjs";
import { answeredBases, isAnswered } from "./digest.mjs";
import { unitInfoOf } from "./workflow.mjs";

export { DEFAULT_K };
export const VERSION = (() => { try { return fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "VERSION"), "utf8").trim(); } catch { return null; } })();
/** Kept after the last chapter of a course run: the wrap-up, the export, the hand-back and the push. */
export const COURSE_RESERVE_MS = 6 * 60_000;
const secs = (t0) => Math.round((Date.now() - t0) / 100) / 10;

/** The job's end (Alembic says it, when it does: ALEMBIC_JOB_DEADLINE, an ISO time or epoch seconds), as ms, or null. */
export function jobDeadline(env = process.env) {
  const v = String(env.ALEMBIC_JOB_DEADLINE || "").trim();
  if (!v) return null;
  const t = /^\d+(\.\d+)?$/.test(v) ? Number(v) * 1000 : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

/** The deck of a chapter (Alembic's slides/<ch>.slides.md, or slides/<ch>.md). */
export const chapterDecks = (root, ch) => decksIn(root).filter((d) => d === `slides/${ch}.slides.md` || d === `slides/${ch}.md`);

/**
 * One chapter: its quick read and condensation reviews (unless read is false), then its fast checks, record and report.
 * Returns { chapter, title, headline, seconds, publishable, copyright, organization, quality, read, condense, written, check }
 * (check: the chapter check's result, with its findings).
 */
export async function quickChapter(root, ch, { k = DEFAULT_K, parallel = 3, read: doRead = true, verifier = null, coursewerk = VERSION } = {}) {
  const t0 = Date.now(), reader = liveReader(root);
  let read = { done: false, skipped: "not asked (--no-read)" }, condense = { done: false, skipped: "not asked (--no-read)" };
  if (doRead) {
    verifier ||= headlessVerifier();
    try {
      const r = await runGlance(root, reader, { verifier, k, chapters: [ch], concurrency: parallel });
      read = { done: r.every((x) => x.ok), sections: r.length, notes: r.reduce((a, x) => a + x.items, 0), unreadable: r.filter((x) => !x.ok).length };
    } catch (e) { read = { done: false, error: String(e.message || e).slice(0, 200) }; }
    const decks = chapterDecks(root, ch);
    try {
      const r = decks.length ? await runCondense(root, reader, { verifier, decks, concurrency: parallel }) : [];
      condense = { done: r.every((x) => x.verdict !== "unscorable"), slides: r.length, concerns: r.filter((x) => x.verdict === "concern").length };
    } catch (e) { condense = { done: false, error: String(e.message || e).slice(0, 200) }; }
  }
  const r = runChapterCheck(root, ch);
  const rep = chapterReport(root, r, { coursewerk, read, condense, seconds: secs(t0) });
  const written = writeChapterReport(root, rep);
  return { chapter: ch, title: r.title, headline: chapterHeadline(rep.record, r.title), seconds: secs(t0), publishable: rep.record.publishable,
    copyright: rep.record.copyright.count, organization: rep.record.organization.count, quality: rep.record.quality.count, read, condense, written, check: r };
}

/** "2 copyright items, 1 note" (or ""). */
export const quickCounts = (c) => [c.copyright ? `${c.copyright} copyright item${c.copyright === 1 ? "" : "s"}` : null, c.quality ? `${c.quality} note${c.quality === 1 ? "" : "s"}` : null].filter(Boolean).join(", ");

/**
 * A whole course, chapter by chapter, then the wrap-up. `stopAt`: start no chapter after it (one chapter always runs);
 * `deadline`: the job's end, never risked. `say(line)`: a progress line; `log(obj)`: a detail line (stderr in the CLI).
 * Returns what quick_check.mjs --course prints, plus `gate` (the wrap-up's gate result, when it ran) and `chapterChecks`
 * (each checked chapter's check result).
 */
export async function quickCourse(root, { k = DEFAULT_K, parallel = 3, read = true, verifier = null, coursewerk = VERSION, stopAt = Infinity, deadline = null,
  reserve = COURSE_RESERVE_MS, wrapUpMs = 3 * 60_000, say = () => {}, sayNow = say, log = () => {}, label = "Quick check" } = {}) {
  const start = Date.now();
  const plan = coursePlan(root), todo = plan.filter((p) => !p.current), unchanged = plan.length - todo.length;
  log({ chapters: plan.length, unchanged, toCheck: todo.length });
  if (todo.length) say(`${label}: ${plan.length} chapters, ${unchanged} unchanged since their last check, ${todo.length} to check`);
  const done = [];
  let stoppedFor = null;
  let estimate = 90_000; // a chapter's time until one is measured (its quick read and its fast checks)
  for (const p of todo) {
    // the job's end is never risked; the command's own time always lets one chapter run
    if (deadline && Date.now() + estimate > deadline - reserve) { stoppedFor = "the job's time"; break; }
    if (done.length && Date.now() + estimate > stopAt) { stoppedFor = "this command's time"; break; }
    const c = await quickChapter(root, p.chapter, { k, parallel, read, verifier, coursewerk });
    done.push(c);
    estimate = Math.max(estimate * 0.5, (Date.now() - start) / done.length);
    say(`${label}: ${c.title} done (${unchanged + done.length} of ${plan.length})${quickCounts(c) ? `: ${quickCounts(c)}` : ""}`);
    log({ chapter: c.chapter, seconds: c.seconds, left: todo.length - done.length });
  }
  // a chapter checked without its quick read (--no-read, or the read could not run) is not counted as checked
  const recs = chapterRecords(root);
  const after = coursePlan(root), remaining = after.filter((p) => !p.current).map((p) => p.chapter);
  const base = { scope: "course", chapters: plan.length, unchanged, checkedThisRun: done.map((c) => ({ chapter: c.chapter, seconds: c.seconds, copyright: c.copyright, quality: c.quality, read: c.read.done })), seconds: secs(start) };
  const chapterChecks = done.map((c) => c.check);
  const wrapFits = Date.now() + wrapUpMs <= (deadline ? deadline - wrapUpMs : Infinity);
  if (remaining.length || !wrapFits) {
    const checked = after.length - remaining.length;
    const headline = `${label} in progress: ${checked} of ${after.length} chapters checked${remaining.length ? `; ${remaining.length} to go (run the quick check again: checked chapters are kept)` : "; the course's wrap-up is next (run the quick check again)"}`;
    say(headline);
    // again: only when Alembic says when the job ends and it is this command's own time, not the job's, that stopped it
    const again = !!deadline && stoppedFor === "this command's time" && Date.now() + estimate < deadline - reserve;
    return { ...base, complete: false, headline, remaining, stoppedFor, again, notRead: [...recs.values()].filter((r) => remaining.includes(r.scope.chapter) && !r.read?.done).map((r) => r.scope.chapter),
      next: again ? "run the quick check of the course again in this job: there is time for more chapters" : "finish as the job steps say (the export hands in what the checked chapters found); the next quick check of the course starts where this one stopped",
      chapterChecks, gate: null };
  }
  await sayNow(`${label}: course wrap-up (copyright across the course, organization, the report)`);
  const tw = Date.now();
  const g = runGate(root, { level: "light", cache: true, parallel: QUICK_PARALLEL });
  const reader = liveReader(root), info = unitInfoOf(root, reader), hashes = new Map([...info].map(([kk, v]) => [kk, v.contentHash])), answered = answeredBases(root);
  const r = checkReport(root, g, { coursewerk, unreviewed: unreviewedKnowledge(root, reader), answered: (f) => isAnswered(answered, f, hashes),
    chapters: { checked: after.length, of: after.length, thisRun: done.length, unchanged } });
  const written = writeCheckReport(root, r);
  const headline = r.markdown.split("\n")[0].replace(/^#\s*/, "");
  say(`${label}: ${headline}`);
  return { ...base, complete: true, headline, wrapUpSeconds: secs(tw), seconds: secs(start), report: written, copyright: r.record.copyright.count,
    next: "finish as the job steps say: the export reuses this check's result", chapterChecks, gate: g };
}
