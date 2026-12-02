#!/usr/bin/env node
// The quick check (the light level), one chapter at a time (owner 2026-12-01; lib/core/chapter_check.mjs; req.light.chapter,
// req.light.course-run). A chapter takes a few minutes: its quick read (verify.mjs glance: up to k sections, a few at a time),
// the condensation review of its slides that cite their blocks (verify.mjs condense), then its fast checks, its record and
// its report. A whole course goes chapter by chapter, skipping every chapter already checked and unchanged since, saying
// each chapter as it is done, then the course's wrap-up (the whole gate at the light level: course-wide copyright,
// organization across chapters, what the thorough check owes; the report). Stopping midway keeps every finished chapter.
//
//   node scripts/quick_check.mjs --root <pkg> --chapter <slug>   one chapter
//   node scripts/quick_check.mjs --root <pkg> --course           the chapters not yet checked at their text, then the wrap-up
//   node scripts/quick_check.mjs --root <pkg> --plan             which chapters are checked and unchanged, and which are not
//   options: --k <sections a chapter, 6> --parallel <reads at a time, 3> --no-read (no AI: the fast checks only; such a
//            chapter is not counted as checked) --minutes <n> (course: start no chapter after n minutes, default 15; a command
//            in an Alembic job may run 20) --model <id> (recorded with the report)
// In an Alembic job the end of the job's own time is honoured when Alembic says it (ALEMBIC_JOB_DEADLINE, an ISO time or
// epoch seconds): no chapter is started that could not finish with time left to hand the work back.
// Progress: one line per chapter through the job's helper (lib/core/progress.mjs), never needed.
// Prints JSON; its `headline` starts the job's last message. Exit 0 = ran (whatever it found); 2 = usage; 3 = could not run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { liveReader, manifestChapters } from "./lib/core/package_reader.mjs";
import { chapterHeadline, chapterReport, coursePlan, runChapterCheck, writeChapterReport, chapterRecords } from "./lib/core/chapter_check.mjs";
import { progress } from "./lib/core/progress.mjs";
import { headlessVerifier } from "./lib/verify/dispatch.mjs";
import { runGlance, DEFAULT_K } from "./lib/verify/glance.mjs";
import { runCondense, decksIn } from "./lib/verify/condense.mjs";
import { runGate, QUICK_PARALLEL } from "./lib/skeleton/full_gate.mjs";
import { checkReport, writeCheckReport } from "./lib/core/check_report.mjs";
import { unreviewedKnowledge } from "./lib/core/obligations.mjs";
import { answeredBases, isAnswered } from "./lib/core/digest.mjs";
import { unitInfoOf } from "./lib/core/workflow.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const flag = (n) => args.includes(n);
const fail = (m, c = 2) => { console.error(m); process.exit(c); };
const root = opt("--root");
if (!root || !fs.existsSync(root)) fail("usage: quick_check.mjs --root <package> (--chapter <slug> | --course | --plan) [--k 6] [--parallel 3] [--no-read] [--minutes 15]");
const modes = ["--chapter", "--course", "--plan"].filter(flag);
if (modes.length !== 1) fail("say one of --chapter <slug>, --course or --plan");
const k = Number(opt("--k", DEFAULT_K)), parallel = Number(opt("--parallel", 3)), minutes = Number(opt("--minutes", 15));
if (!(Number.isInteger(k) && k >= 1 && k <= 50)) fail("--k: sections a chapter, 1–50");
if (!(Number.isInteger(parallel) && parallel >= 1 && parallel <= 8)) fail("--parallel: reads at a time, 1–8");
if (!(minutes > 0 && minutes <= 600)) fail("--minutes: 1–600");
const VERSION = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "VERSION"), "utf8").trim();
const say = (x) => process.stderr.write(JSON.stringify(x) + "\n");
const secs = (t0) => Math.round((Date.now() - t0) / 100) / 10;

/** The job's end (Alembic says it, when it does), as ms since the epoch, or null. */
function jobDeadline(env = process.env) {
  const v = String(env.ALEMBIC_JOB_DEADLINE || "").trim();
  if (!v) return null;
  const t = /^\d+(\.\d+)?$/.test(v) ? Number(v) * 1000 : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

/** One chapter: its quick read and condensation reviews (unless --no-read), then its fast checks, record and report. */
async function checkChapter(ch) {
  const t0 = Date.now(), reader = liveReader(root);
  let read = { done: false, skipped: "not asked (--no-read)" }, condense = { done: false, skipped: "not asked (--no-read)" };
  if (!flag("--no-read")) {
    const verifier = headlessVerifier();
    try {
      const r = await runGlance(root, reader, { verifier, k, chapters: [ch], concurrency: parallel });
      read = { done: r.every((x) => x.ok), sections: r.length, notes: r.reduce((a, x) => a + x.items, 0), unreadable: r.filter((x) => !x.ok).length };
    } catch (e) { read = { done: false, error: String(e.message || e).slice(0, 200) }; }
    const decks = decksIn(root).filter((d) => d === `slides/${ch}.slides.md` || d === `slides/${ch}.md`);
    try {
      const r = decks.length ? await runCondense(root, reader, { verifier, decks, concurrency: parallel }) : [];
      condense = { done: r.every((x) => x.verdict !== "unscorable"), slides: r.length, concerns: r.filter((x) => x.verdict === "concern").length };
    } catch (e) { condense = { done: false, error: String(e.message || e).slice(0, 200) }; }
  }
  const r = runChapterCheck(root, ch);
  const rep = chapterReport(root, r, { coursewerk: VERSION, read, condense, seconds: secs(t0) });
  const written = writeChapterReport(root, rep);
  return { chapter: ch, title: r.title, headline: chapterHeadline(rep.record, r.title), seconds: secs(t0), publishable: rep.record.publishable,
    copyright: rep.record.copyright.count, organization: rep.record.organization.count, quality: rep.record.quality.count, read, condense, written };
}

const counts = (c) => [c.copyright ? `${c.copyright} copyright item${c.copyright === 1 ? "" : "s"}` : null, c.quality ? `${c.quality} note${c.quality === 1 ? "" : "s"}` : null].filter(Boolean).join(", ");

try {
  if (flag("--plan")) {
    const plan = coursePlan(root);
    console.log(JSON.stringify({ chapters: plan.length, checked: plan.filter((p) => p.current).length, toCheck: plan.filter((p) => !p.current).map((p) => p.chapter),
      plan: plan.map((p) => ({ chapter: p.chapter, title: p.title, current: p.current, last: p.last })) }, null, 2));
    process.exit(0);
  }
  if (flag("--chapter")) {
    const ch = opt("--chapter");
    if (!ch || ch.startsWith("--")) fail("--chapter <slug>");
    if (!manifestChapters(liveReader(root)).includes(ch)) fail(`no chapter ${ch} in alembic.json`);
    progress(`Quick check: checking ${ch}`);
    const c = await checkChapter(ch);
    progress(`Quick check: ${c.title} done${counts(c) ? ` (${counts(c)})` : ""}`);
    console.log(JSON.stringify({ scope: "chapter", ...c, next: "finish as the job steps say: the export hands this chapter's copyright items and quick-read notes to the instructor" }, null, 2));
    process.exit(0);
  }

  // --course: chapter by chapter, then the wrap-up
  const start = Date.now(), deadline = jobDeadline();
  const RESERVE = 6 * 60_000; // the wrap-up, the export, the hand-back and the push, after the last chapter
  const stopAt = Math.min(start + minutes * 60_000, deadline ? deadline - RESERVE : Infinity);
  const plan = coursePlan(root), todo = plan.filter((p) => !p.current), unchanged = plan.length - todo.length;
  say({ chapters: plan.length, unchanged, toCheck: todo.length });
  if (todo.length) progress(`Quick check: ${plan.length} chapters, ${unchanged} unchanged since their last check, ${todo.length} to check`);
  const done = [];
  let stoppedFor = null;
  let estimate = 90_000; // a chapter's time until one is measured (its quick read and its fast checks)
  for (const p of todo) {
    // the job's end is never risked; --minutes alone always lets one chapter run
    if (deadline && Date.now() + estimate > deadline - RESERVE) { stoppedFor = "the job's time"; break; }
    if (done.length && Date.now() + estimate > stopAt) { stoppedFor = "this command's time"; break; }
    const c = await checkChapter(p.chapter);
    done.push(c);
    estimate = Math.max(estimate * 0.5, (Date.now() - start) / done.length);
    const left = todo.length - done.length;
    progress(`Quick check: ${c.title} done (${unchanged + done.length} of ${plan.length})${counts(c) ? `: ${counts(c)}` : ""}`);
    say({ chapter: c.chapter, seconds: c.seconds, left });
  }
  // a chapter checked without its quick read (--no-read, or the read could not run) is not counted as checked
  const recs = chapterRecords(root);
  const after = coursePlan(root), remaining = after.filter((p) => !p.current).map((p) => p.chapter);
  const base = { scope: "course", chapters: plan.length, unchanged, checkedThisRun: done.map((c) => ({ chapter: c.chapter, seconds: c.seconds, copyright: c.copyright, quality: c.quality, read: c.read.done })), seconds: secs(start) };
  const wrapFits = Date.now() + 3 * 60_000 <= (deadline ? deadline - 3 * 60_000 : Infinity);
  if (remaining.length || !wrapFits) {
    const checked = after.length - remaining.length;
    const headline = `Quick check in progress: ${checked} of ${after.length} chapters checked${remaining.length ? `; ${remaining.length} to go (run the quick check again: checked chapters are kept)` : "; the course's wrap-up is next (run the quick check again)"}`;
    progress(headline);
    // again: only when Alembic says when the job ends and it is this command's own time (under the 20 minutes a job's command
    // may run), not the job's, that stopped it: then the job can run it again; otherwise it finishes and the next one goes on
    const again = !!deadline && stoppedFor === "this command's time" && Date.now() + estimate < deadline - RESERVE;
    console.log(JSON.stringify({ ...base, complete: false, headline, remaining, stoppedFor, again, notRead: [...recs.values()].filter((r) => remaining.includes(r.scope.chapter) && !r.read?.done).map((r) => r.scope.chapter),
      next: again ? "run the quick check of the course again in this job: there is time for more chapters" : "finish as the job steps say (the export hands in what the checked chapters found); the next quick check of the course starts where this one stopped" }, null, 2));
    process.exit(0);
  }
  progress("Quick check: course wrap-up (copyright across the course, organization, the report)");
  const tw = Date.now();
  const g = runGate(root, { level: "light", cache: true, parallel: QUICK_PARALLEL });
  const reader = liveReader(root), info = unitInfoOf(root, reader), hashes = new Map([...info].map(([kk, v]) => [kk, v.contentHash])), answered = answeredBases(root);
  const r = checkReport(root, g, { coursewerk: VERSION, unreviewed: unreviewedKnowledge(root, reader), answered: (f) => isAnswered(answered, f, hashes),
    chapters: { checked: after.length, of: after.length, thisRun: done.length, unchanged } });
  const written = writeCheckReport(root, r);
  const headline = r.markdown.split("\n")[0].replace(/^#\s*/, "");
  progress(`Quick check: ${headline}`);
  console.log(JSON.stringify({ ...base, complete: true, headline, wrapUpSeconds: secs(tw), seconds: secs(start), report: written, copyright: r.record.copyright.count,
    next: "finish as the job steps say: the export reuses this check's result" }, null, 2));
  process.exit(0);
} catch (e) {
  console.error(`the quick check could not run: ${e.message}`);
  process.exit(3);
}
