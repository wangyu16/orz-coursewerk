// "Use as a source" and "Stop using as a source" as ONE command in an Alembic job (v1.4.0; owner 2026-12-05; family
// SITE-TYPE-CONTRACT §5 draft 18: task scope `files`; req.sources.job). Alembic offers the task on a file or a folder in
// Private → Files and writes the request's scope line `Scope: files <path>` (a folder path ends in "/"). The command:
//   get      alembic pull work; the import; the instructor's answers (job_steps.mjs getCourse, as a check job does)
//   act      the register (sources.mjs): the task is the instructor's act (the task is the course lead's: who "lead"), and the
//            words recorded are the request's own: its task line and its scope line
//   read     the registered files are read once as text (registered_corpus.mjs), so the summary can say which could not be
//            (a scanned PDF with no text layer); what is read stays outside the course
//   finish   the hand-back, alembic push work --dry-run, alembic push work (no questions are handed in)
// It prints one short JSON summary for the agent, which writes the instructor a plain sentence or two from it.
import { getCourse, finishCourse } from "./job_steps.mjs";
import { listSources, registerSource, sourcePath, unregisterSource } from "./sources.mjs";
import { registeredInputs } from "./registered_corpus.mjs";
import { handbackSite } from "./site_host.mjs";
import { helper } from "./job_steps.mjs";
import { VERSION } from "./quick_run.mjs";

/** The task titles, as the site type names them (the words the request opens with). */
export const SOURCE_TASKS = Object.freeze({ add: "Use as a source", remove: "Stop using as a source" });
/** Who the act is recorded for when the job does not say: the task is offered to the course's owner and deputy only. */
export const JOB_INSTRUCTOR = "the course lead (Alembic task)";

/** The path a request's scope line names: `Scope: files <path>` (the rest of the line; a folder ends in "/"). Throws on another line. */
export function filesScope(line) {
  const m = /^\s*Scope:\s*files\s+(.+?)\s*$/.exec(String(line ?? ""));
  if (!m) throw new Error(`the Scope line is "Scope: files <path>" (a file or a folder in Private → Files), not ${JSON.stringify(String(line ?? "").slice(0, 80))}`);
  return sourcePath(m[1]).path;
}

/**
 * Register (`action` "add") or unregister ("remove") the file or folder the scope line names, as the whole job. Returns
 * the summary (also on failure: ok false, with the step and whether the work was saved).
 */
export async function runSourcesJob({ action, scopeLine, work = "work", env = process.env, pull = true, name = JOB_INSTRUCTOR, words = null, coursewerk = VERSION } = {}) {
  const t0 = Date.now(), sum = { ok: true, task: SOURCE_TASKS[action], coursewerk };
  const done = (extra) => ({ ...sum, ...extra, seconds: Math.round((Date.now() - t0) / 100) / 10 });
  let p;
  try { p = filesScope(scopeLine); } catch (e) { return done({ ok: false, failedAt: "scope", usage: true, message: e.message, saved: false, next: "say what failed, in plain words; run nothing else" }); }
  sum.path = p; sum.kind = p.endsWith("/") ? "folder" : "file";
  let phase = "get", imported = false;
  try {
    const got = getCourse(work, { env, coursewerk, pull });
    imported = true;
    if (got.answers?.recorded) sum.answersRecorded = got.answers.recorded;
    phase = "register";
    const said = words || `Task from the course type: ${SOURCE_TASKS[action]}. Scope: files ${p}`;
    const party = { role: "instructor", name };
    if (action === "add") {
      const r = registerSource(work, { path: p, words: said }, party);
      sum.done = r.already ? "already a source" : "now a source";
    } else {
      const was = listSources(work).sources.some((s) => s.path === p);
      if (was) { unregisterSource(work, { path: p, words: said }, party); sum.done = "no longer a source"; } else sum.done = "was not a source";
    }
    const now = listSources(work).sources.find((s) => s.path === p);
    if (now) {
      Object.assign(sum, { files: now.files.length, names: now.files.slice(0, 10).map((f) => f.slice(p.endsWith("/") ? p.length : f.lastIndexOf("/") + 1)), ...(now.files.length > 10 ? { more: now.files.length - 10 } : {}), missing: now.missing });
      phase = "read";
      const s = registeredInputs(work, null, { withSummary: true });
      const bad = s.unreadable.filter((u) => now.files.includes(u.path));
      if (bad.length) sum.unreadable = bad.slice(0, 10).map((u) => ({ name: u.path.slice(u.path.lastIndexOf("/") + 1), why: u.reason }));
    }
    sum.sources = listSources(work).sources.length;
    phase = "finish";
    const f = await finishCourse(work, { handin: false, env });
    sum.saved = f.pushed;
    if (f.problem) return done({ ok: false, failedAt: "finish", message: f.problem, next: "say what failed, in plain words; run nothing else" });
    return done({ next: "write the instructor one or two plain sentences from this output; run nothing else" });
  } catch (e) {
    let saved = false;
    if (imported) { try { handbackSite(work); saved = helper(["push", work], { env, timeoutMs: 12 * 60_000 }).ok; } catch { saved = false; } }
    return done({ ok: false, failedAt: phase, message: String(e.message || e).slice(0, 500), saved, next: "say what failed, in plain words; run nothing else" });
  }
}

/** The command line (scripts/sources_job.mjs). Exit 0 done, 2 usage, 3 failed. */
export async function sourcesJobCli(argv = process.argv.slice(2)) {
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const usage = 'usage: sources_job.mjs (--add | --remove) --scope-line "<the request\'s Scope line: Scope: files <path>>" [--work work] [--no-pull]';
  const actions = ["--add", "--remove"].filter((x) => argv.includes(x));
  if (actions.length !== 1 || !argv.includes("--scope-line")) { console.error(usage); return 2; }
  const r = await runSourcesJob({ action: actions[0] === "--add" ? "add" : "remove", scopeLine: opt("--scope-line"), work: opt("--work") || "work", pull: !argv.includes("--no-pull") });
  console.log(JSON.stringify(r, null, 2));
  return r.ok ? 0 : r.usage ? 2 : 3;
}
