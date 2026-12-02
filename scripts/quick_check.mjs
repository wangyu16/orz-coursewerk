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
import { liveReader, manifestChapters } from "./lib/core/package_reader.mjs";
import { coursePlan } from "./lib/core/chapter_check.mjs";
import { progress } from "./lib/core/progress.mjs";
import { DEFAULT_K, jobDeadline, quickChapter, quickCounts, quickCourse } from "./lib/core/quick_run.mjs";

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
const say = (x) => process.stderr.write(JSON.stringify(x) + "\n");
const read = !flag("--no-read");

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
    const { check, ...c } = await quickChapter(root, ch, { k, parallel, read });
    progress(`Quick check: ${c.title} done${quickCounts(c) ? ` (${quickCounts(c)})` : ""}`);
    console.log(JSON.stringify({ scope: "chapter", ...c, next: "finish as the job steps say: the export hands this chapter's copyright items and quick-read notes to the instructor" }, null, 2));
    process.exit(0);
  }
  // --course: chapter by chapter, then the wrap-up
  const { chapterChecks, gate, ...out } = await quickCourse(root, { k, parallel, read, stopAt: Date.now() + minutes * 60_000, deadline: jobDeadline(), say: progress, log: say });
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
} catch (e) {
  console.error(`the quick check could not run: ${e.message}`);
  process.exit(3);
}
