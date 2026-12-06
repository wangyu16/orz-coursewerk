// A check as ONE command in an Alembic job (v1.3.0; owner 2026-12-02). Measured on testing (a one-chapter Quick check of
// General Chemistry, v1.2.0): 20 s to start the assistant, 3 min 18 s and about 30 AI calls for its own preparation (pull,
// import, index: one command per AI round trip), 67 s for the chapter check, 1.5 min and more to finish (export, hand-in).
// Target: 2–3 minutes a chapter (5 at most), a whole course in about an hour. Here the whole job runs in process:
//   get      pull, import, the instructor's answers (job_steps.mjs getCourse)
//   index    the index of everyone's edits, and the agent's mechanical fixes (quick check: block ids, ATTRIBUTION.md)
//   check    quick: quick_run.mjs (a chapter: its quick read and fast checks; the course: chapter by chapter, then the
//            wrap-up) — the same checks and records as quick_check.mjs. thorough: thorough_check.mjs (the chapter's owed
//            reviews only, the quick check's results reused, then the gate at the thorough level once)
//   finish   export, hand-back, push, hand-in (job_steps.mjs finishCourse). A chapter's check hands in what concerns that
//            chapter (and what holds the whole course: integrity, interrupts, plans to approve, corrections); a course's
//            hands in from the wrap-up's gate. A course run cut short by this command's time, when Alembic says the job has
//            time for another, only saves its work (push) and says again: true.
// Each phase is one progress line (progress.mjs progressLines: within Alembic's 12 a minute and 500 a job). The command
// prints one short JSON summary for the agent, which writes the instructor's message from it and does nothing else.
import fs from "node:fs";
import path from "node:path";
import { liveReader, manifestChapters } from "./package_reader.mjs";
import { chapterTitle, chapterFindingsOf } from "./chapter_check.mjs";
import { progressLines } from "./progress.mjs";
import { getCourse, indexAndFix, finishCourse, helper } from "./job_steps.mjs";
import { DEFAULT_K, jobDeadline, quickChapter, quickCounts, quickCourse, VERSION } from "./quick_run.mjs";
import { thoroughRun } from "./thorough_check.mjs";
import { handbackSite } from "./site_host.mjs";

/** The longest one command may run in an Alembic job (its Bash tool stops it at 20 minutes). */
export const COMMAND_LIMIT_MIN = 20;
/** Kept, by default, between the last chapter started and the command's end: the wrap-up's gate, the export, the push. */
export const FINISH_RESERVE_MS = { light: { chapter: 60_000, course: 5 * 60_000 }, thorough: { chapter: 4 * 60_000, course: 5 * 60_000 } };
const secs = (t0) => Math.round((Date.now() - t0) / 100) / 10;

/**
 * The scope from the command line: `--scope chapter <slug>`, `--scope course`, or the request's own line,
 * `--scope-line "Scope: chapter <slug> (<title>)"` / `"Scope: the whole course"` (no line: the whole course).
 * Returns { chapter } or { course: true }, or throws a usage message.
 */
export function parseScope(args) {
  const at = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  if (args.includes("--scope")) {
    const kind = at("--scope");
    if (kind === "course") return { course: true };
    if (kind === "chapter") { const slug = args[args.indexOf("--scope") + 2]; if (!slug || slug.startsWith("--")) throw new Error("--scope chapter <slug>"); return { chapter: slug }; }
    throw new Error("--scope chapter <slug> | --scope course");
  }
  if (args.includes("--scope-line")) {
    const line = String(at("--scope-line") ?? "").trim();
    if (!line || /^Scope:\s*the whole course\s*$/i.test(line)) return { course: true };
    const m = /^Scope:\s*chapter\s+([a-z0-9][a-z0-9-]*)\b/i.exec(line);
    if (m) return { chapter: m[1] };
    throw new Error(`the Scope line is "Scope: chapter <slug> (<title>)" or "Scope: the whole course", not ${JSON.stringify(line.slice(0, 80))}`);
  }
  return { course: true };
}

/**
 * Run a check as the whole job. `level`: "light" (the Quick check) or "thorough". Returns the summary (also on failure:
 * ok false, with the step that failed and what was kept).
 */
export async function runCheckJob({ level, scope, work = "work", model, env = process.env, pull = true, handin = true, minutes = 18, k = DEFAULT_K, parallel = 3,
  verifier = null, inputsDir = null, read = true, coursewerk = VERSION } = {}) {
  const t0 = Date.now(), label = level === "light" ? "Quick check" : "Thorough check", P = progressLines({ env });
  const steps = {}, sum = { ok: true, check: level === "light" ? "quick" : "thorough", scope: scope.chapter ? `chapter ${scope.chapter}` : "the whole course", coursewerk };
  const deadline = jobDeadline(env), commandEnd = t0 + Math.min(minutes, COMMAND_LIMIT_MIN) * 60_000;
  const reserve = FINISH_RESERVE_MS[level][scope.chapter ? "chapter" : "course"];
  const stopAt = Math.min(commandEnd - reserve, deadline ? deadline - reserve : Infinity);
  const done = async (extra) => { await P.end(); return { ...sum, ...extra, steps, minutes: Math.round((Date.now() - t0) / 6000) / 10 }; };
  let phase = "get", imported = false;
  try {
    // get
    let t = Date.now();
    P.say(`${label}: getting the course and reading its edits`);
    if (!model) throw new Error("which model runs this job? --model <id> (in an Alembic job ANTHROPIC_MODEL says it)");
    if (pull) {
      const r = helper(["pull", work], { env });
      if (r.missing) throw new Error("there is no alembic helper here: this command runs inside an Alembic job (or give --no-pull with a folder already pulled)");
      if (!r.ok) throw new Error(`alembic pull ${work} failed: ${String(r.stderr || r.stdout).trim().slice(-300)}`);
    }
    if (scope.chapter) {
      const chs = manifestChapters(liveReader(work));
      if (!chs.includes(scope.chapter)) { const e = new Error(`there is no chapter ${scope.chapter} in this course (its chapters: ${chs.join(", ") || "none"})`); e.usage = true; throw e; }
      sum.scope = `chapter ${scope.chapter} (${chapterTitle(liveReader(work), scope.chapter)})`;
    }
    const got = getCourse(work, { env, coursewerk, pull: false });
    imported = true;
    steps.get = secs(t);
    if (got.answers?.recorded) sum.answersRecorded = got.answers.recorded;
    // index (and the quick check's mechanical fixes)
    phase = "index"; t = Date.now();
    const ix = indexAndFix(work, { model, fix: level === "light" });
    steps.index = secs(t);
    if (ix.blockIds || ix.attribution) sum.fixed = { ...(ix.blockIds ? { blockIds: ix.blockIds.added } : {}), ...(ix.attribution ? { attribution: true } : {}) };
    // check
    phase = "check"; t = Date.now();
    let exportGate = null, exportScope = null, again = false;
    if (level === "light" && scope.chapter) {
      P.say(`${label}: checking ${chapterTitle(liveReader(work), scope.chapter)}`);
      const c = await quickChapter(work, scope.chapter, { k, parallel, read, verifier, coursewerk });
      P.say(`${label}: ${c.title} done${quickCounts(c) ? ` (${quickCounts(c)})` : ""}`);
      Object.assign(sum, { headline: c.headline, publishable: c.publishable, found: { copyright: c.copyright, organization: c.organization, quality: c.quality }, read: c.read.done ? { sections: c.read.sections, notes: c.read.notes } : { done: false } });
      exportGate = { findings: c.check.findings }; exportScope = { chapters: [scope.chapter] };
    } else if (level === "light") {
      const q = await quickCourse(work, { k, parallel, read, verifier, coursewerk, stopAt, deadline, say: P.say, sayNow: P.sayNow, label });
      Object.assign(sum, { headline: q.headline, complete: q.complete, chapters: { of: q.chapters, unchanged: q.unchanged, checkedThisRun: q.checkedThisRun.length, left: (q.remaining || []).length },
        ...(q.complete ? { found: { copyright: q.copyright } } : { found: { copyright: q.checkedThisRun.reduce((a, c) => a + c.copyright, 0), quality: q.checkedThisRun.reduce((a, c) => a + c.quality, 0) } }) });
      again = !q.complete && !!q.again;
      if (q.complete) exportGate = q.gate;
      else { exportGate = { findings: [...new Map(q.chapterChecks.flatMap((r) => r.findings).map((f) => [f.id, f])).values()] }; exportScope = { chapters: q.checkedThisRun.map((c) => c.chapter) }; }
    } else {
      const r = await thoroughRun(work, { chapters: scope.chapter ? [scope.chapter] : null, verifier, parallel, stopAt, inputsDir, model, coursewerk, say: P.say, sayNow: P.sayNow, label });
      Object.assign(sum, { headline: r.headline, complete: r.complete });
      if (scope.chapter) {
        Object.assign(sum, { publishable: r.chapter.publishable, owed: r.chapter.owed, plan: r.chapter.approval, found: { copyright: r.chapter.copyright }, forYou: r.chapter.forYou, ...(r.chapter.unchanged ? { unchanged: true } : {}) });
        exportGate = { findings: chapterFindingsOf(work, scope.chapter, r.gate.findings, { courseOnly: true }) }; exportScope = { chapters: [scope.chapter] };
        again = !r.complete && !!deadline && Date.now() + 10 * 60_000 < deadline;
      } else {
        Object.assign(sum, { chapters: { of: r.chapters, unchanged: r.unchanged, checkedThisRun: r.checkedThisRun.length, left: r.remaining.length },
          held: r.checkedThisRun.filter((c) => c.publishable === false).map((c) => c.title).slice(0, 10) });
        exportGate = r.gate;
        again = !r.complete && !!deadline && Date.now() + 10 * 60_000 < deadline;
      }
      const ev = r.checkedThisRun.reduce((a, c) => a + (c.owed?.evidence || 0), 0);
      // the sources the instructor registers (v1.4.0): the facts are checked against them; without any, the facts stay owed
      if (r.sources?.registered) sum.sources = { registered: r.sources.registered, files: r.sources.files, ...(r.sources.unreadable ? { unreadable: r.sources.unreadable } : {}), ...(r.sources.missing ? { missing: r.sources.missing } : {}) };
      if (ev && !r.sources?.corpus) sum.evidence = `${ev} fact${ev === 1 ? "" : "s"} still need${ev === 1 ? "s" : ""} evidence: no file is registered as a source, so they stay owed (the instructor can mark a textbook or article in Private as a source)`;
      else if (ev) sum.evidence = `${ev} fact${ev === 1 ? "" : "s"} still need${ev === 1 ? "s" : ""} evidence: the registered sources did not show ${ev === 1 ? "it" : "them"} (yet)`;
    }
    steps.check = secs(t);
    // finish
    phase = "finish"; t = Date.now();
    const f = await finishCourse(work, { model, gate: exportGate, scope: exportScope, handin: handin && !again, env });
    steps.finish = secs(t);
    sum.needsYou = { questions: f.handedIn ? f.questions : 0, waiting: f.waiting, ...(f.owedToYou ? { wordsOwedToTheAssistant: f.owedToYou } : {}) };
    sum.saved = f.pushed;
    if (f.problem) { P.say(`${label}: could not finish (${f.problem.slice(0, 120)})`); return done({ ok: false, failedAt: "finish", message: f.problem, again: false, next: "say what failed, in plain words; run nothing else" }); }
    sum.again = again;
    P.say(`${label}: ${sum.headline}${f.handedIn ? ` — ${f.questions} question${f.questions === 1 ? "" : "s"} in Needs you` : ""}`);
    return done({ next: again ? "run the same command again: there is time for more chapters" : "write the instructor a short plain summary from this output; run nothing else" });
  } catch (e) {
    // what was done is kept when it can be: a folder already imported is handed back and pushed (no questions handed in)
    let saved = false;
    if (imported && !e.usage) {
      try { handbackSite(work); saved = helper(["push", work], { env, timeoutMs: 12 * 60_000 }).ok; } catch { saved = false; }
    }
    P.say(`${label}: stopped (${String(e.message || e).slice(0, 140)})`);
    return done({ ok: false, failedAt: phase, message: String(e.message || e).slice(0, 500), saved, usage: !!e.usage, again: false, next: "say what failed, in plain words; run nothing else" });
  }
}

/** The command line shared by quick_check_job.mjs and thorough_check_job.mjs. Exit 0 ran, 2 usage, 3 failed. */
export async function checkJobCli(level, argv = process.argv.slice(2)) {
  const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
  const flag = (n) => argv.includes(n);
  const usage = `usage: ${level === "light" ? "quick" : "thorough"}_check_job.mjs (--scope chapter <slug> | --scope course | --scope-line "<the request's Scope line>") [--work work] [--model <id>] [--no-handin] [--minutes 18] [--parallel 3]${level === "light" ? " [--k 6]" : " [--inputs <source corpus>]"}`;
  let scope;
  try { scope = parseScope(argv); } catch (e) { console.error(`${e.message}\n${usage}`); return 2; }
  const minutes = Number(opt("--minutes", 18)), parallel = Number(opt("--parallel", 3)), k = Number(opt("--k", DEFAULT_K));
  if (!(minutes > 0 && minutes <= COMMAND_LIMIT_MIN)) { console.error(`--minutes: 1–${COMMAND_LIMIT_MIN} (an Alembic job stops a command at 20 minutes)\n${usage}`); return 2; }
  if (!(Number.isInteger(parallel) && parallel >= 1 && parallel <= 8)) { console.error(`--parallel: 1–8\n${usage}`); return 2; }
  if (!(Number.isInteger(k) && k >= 1 && k <= 50)) { console.error(`--k: 1–50\n${usage}`); return 2; }
  const work = opt("--work", "work");
  if (flag("--no-pull") && !fs.existsSync(path.join(work, "alembic.json"))) { console.error(`--no-pull: ${work} holds no course\n${usage}`); return 2; }
  const r = await runCheckJob({ level, scope, work, model: opt("--model") || process.env.ANTHROPIC_MODEL || null, pull: !flag("--no-pull"), handin: !flag("--no-handin"), minutes, parallel, k,
    inputsDir: opt("--inputs") || null, read: !flag("--no-read") });
  console.log(JSON.stringify(r, null, 2));
  return r.ok ? 0 : r.usage ? 2 : 3;
}
