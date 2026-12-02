// The light check, one chapter at a time (owner 2026-12-01; v1.2.0): the chapter check and its record, a whole course
// chapter by chapter with skip-if-unchanged and progress lines, the wrap-up, the job's time, the quick read a few at a time,
// modules a few at a time, the gate's cached result, and the site type's task scopes.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chapterHash, chapterRecords, coursePlan, recordCurrent, runChapterCheck, LIGHT_CHAPTER_MODULES, COURSE_ONLY_KINDS } from "../scripts/lib/core/chapter_check.mjs";
import { runGate } from "../scripts/lib/skeleton/full_gate.mjs";
import { runCheckpoint } from "../scripts/lib/skeleton/runner.mjs";
import { lastRecord } from "../scripts/lib/core/check_report.mjs";
import { chapterOfFinding } from "../scripts/lib/core/workflow.mjs";
import { progress } from "../scripts/lib/core/progress.mjs";
import { runGlance } from "../scripts/lib/verify/glance.mjs";
import { mapLimit } from "../scripts/lib/verify/dispatch.mjs";
import { liveReader } from "../scripts/lib/core/package_reader.mjs";
import { INTEGRITY_KINDS } from "../scripts/lib/core/check_level.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.dirname(HERE);
const FIXTURE = path.join(HERE, "fixtures", "c2-chemistry-v2", "package");
const git = (root, ...a) => assert.equal(spawnSync("git", ["-C", root, ...a], { encoding: "utf8" }).status, 0, a.join(" "));
/** A committed copy of the two-chapter C2 package (chemical-equilibrium, le-chatelier). */
function pkg(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-chapter-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, "pkg");
  fs.cpSync(FIXTURE, root, { recursive: true });
  git(root, "init", "-q"); git(root, "config", "user.name", "T"); git(root, "config", "user.email", "t@example.invalid");
  git(root, "add", "-A"); git(root, "commit", "-q", "-m", "baseline");
  return { dir, root };
}
/** A stub verifier (no AI): answers a glance with nothing found and a condensation review with every bullet faithful. */
function stubVerifier(dir) {
  const f = path.join(dir, "verifier.mjs");
  fs.writeFileSync(f, `let p = ""; process.stdin.on("data", (d) => (p += d)); process.stdin.on("end", () => {
  const slides = (p.match(/^SLIDE \\d+$/gm) || []).length;
  const result = slides ? { slides: [] } : { items: [] };
  process.stdout.write(JSON.stringify({ result: JSON.stringify(result) }));
});\n`);
  return JSON.stringify([process.execPath, f]);
}
/** A stub `alembic` helper that records its calls; `knows`: the commands it takes (others print usage, exit 2). */
function stubHelper(dir, knows = ["progress", "event"]) {
  const log = path.join(dir, "helper.log"), f = path.join(dir, "alembic");
  fs.writeFileSync(f, `#!${process.execPath}\nconst fs = require("fs"); const a = process.argv.slice(2);\nfs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + "\\n");\nif (!${JSON.stringify(knows)}.includes(a[0])) { console.log("usage: alembic read | event | …"); process.exit(2); }\n`);
  fs.chmodSync(f, 0o755);
  return { helper: f, calls: () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []) };
}
const quick = (root, env, ...a) => {
  const r = spawnSync(process.execPath, [path.join(REPO, "scripts", "quick_check.mjs"), "--root", root, ...a], { encoding: "utf8", env: { ...process.env, COURSEWERK_GATE_CACHE: path.join(path.dirname(root), "cache"), ...env } });
  return { status: r.status, out: (() => { try { return JSON.parse(r.stdout); } catch { return null; } })(), stderr: r.stderr };
};

test("[req.light.chapter] a chapter's light check runs the four light modules on that chapter alone, keeps the package's integrity findings, and leaves what concerns the whole course to the wrap-up", (t) => {
  const { root } = pkg(t);
  const ch = runChapterCheck(root, "chemical-equilibrium");
  assert.deepEqual(ch.wiring.ran.map((m) => m.name).sort(), [...LIGHT_CHAPTER_MODULES].sort(), "only the light modules run");
  assert.equal(ch.level, "light");
  assert.ok(ch.pages.includes("study-guide/chemical-equilibrium.md") && ch.pages.includes("slides/chemical-equilibrium.md"));
  assert.ok(!ch.pages.some((p) => p.includes("le-chatelier")), "the other chapter's pages are not the chapter's");
  for (const f of ch.findings) {
    if (f.module === "skeleton" && INTEGRITY_KINDS.has(f.kind)) continue;
    assert.ok(!COURSE_ONLY_KINDS.has(f.kind), `${f.kind} is the wrap-up's`);
    assert.notEqual(chapterOfFinding(f, new Map()), "le-chatelier", `${f.kind} concerns the other chapter`);
  }
  // the chapter's findings of the light modules are the whole gate's for that chapter (same checks, same pages)
  const whole = runGate(root, { level: "light" });
  const key = (f) => `${f.module}/${f.kind}/${f.evidence?.file || ""}/${f.evidence?.asset || ""}/${f.evidence?.slide ?? ""}/${f.evidence?.line ?? ""}`;
  const light = (f) => LIGHT_CHAPTER_MODULES.includes(f.module) && !COURSE_ONLY_KINDS.has(f.kind);
  const mine = (f) => /chemical-equilibrium/.test(`${f.evidence?.file || ""} ${f.evidence?.asset || ""}`);
  assert.deepEqual(ch.findings.filter(light).map(key).sort(), whole.findings.filter((f) => light(f) && mine(f)).map(key).sort());
  // the thorough check has no chapter scope
  const r = spawnSync(process.execPath, [path.join(REPO, "scripts", "gate.mjs"), "--root", root, "--chapter", "chemical-equilibrium", "--level", "thorough"], { encoding: "utf8" });
  assert.equal(r.status, 2); assert.match(r.stderr, /light check's/);
  const g = spawnSync(process.execPath, [path.join(REPO, "scripts", "gate.mjs"), "--root", root, "--chapter", "chemical-equilibrium", "--report"], { encoding: "utf8" });
  assert.ok([0, 1].includes(g.status), g.stderr);
  const out = JSON.parse(g.stdout);
  assert.equal(out.chapter, "chemical-equilibrium"); assert.match(out.headline, /^Chemical Equilibrium: /);
  assert.ok(fs.existsSync(path.join(root, "private", "coursewerk", "checks", "chapters", "chemical-equilibrium.md")));
  assert.equal(recordCurrent(chapterRecords(root).get("chemical-equilibrium"), chapterHash(root, "chemical-equilibrium")), false, "a chapter checked without its quick read is not counted as checked");
});

test("[req.light.course-run] a whole course goes chapter by chapter, says each chapter as it is done, then the wrap-up; a second run skips every chapter unchanged since; an edited chapter is checked again", (t) => {
  const { dir, root } = pkg(t);
  const h = stubHelper(dir);
  const env = { COURSEWERK_VERIFIER: stubVerifier(dir), COURSEWERK_ALEMBIC: h.helper };
  const first = quick(root, env, "--course");
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.out.complete, true); assert.equal(first.out.chapters, 2); assert.equal(first.out.unchanged, 0);
  assert.deepEqual(first.out.checkedThisRun.map((c) => c.chapter), ["chemical-equilibrium", "le-chatelier"], "in course order");
  assert.ok(first.out.checkedThisRun.every((c) => c.read), "each chapter's quick read ran");
  const lines = h.calls().map((a) => a.at(-1));
  assert.ok(lines.some((l) => /^Quick check: Chemical Equilibrium done \(1 of 2\)/.test(l)), lines.join("\n"));
  assert.ok(lines.some((l) => /^Quick check: Le Chatelier's Principle done \(2 of 2\)/.test(l)));
  assert.ok(lines.some((l) => /wrap-up/.test(l)));
  assert.ok(h.calls().every((a) => a[0] === "progress"), "the helper's progress command");
  const recs = chapterRecords(root);
  assert.equal(recs.size, 2);
  for (const [ch, rec] of recs) { assert.equal(rec.scope.chapter, ch); assert.equal(rec.level, "light"); assert.equal(rec.chapterHash, chapterHash(root, ch)); }
  const course = lastRecord(root);
  assert.equal(course.scope, undefined, "the course's report is the last course record");
  assert.deepEqual(course.chapters, { checked: 2, of: 2, thisRun: 2, unchanged: 0 });
  assert.match(fs.readFileSync(path.join(root, "private", "coursewerk", "checks", "LATEST.md"), "utf8"), /Chapters: 2 of 2 checked/);
  assert.equal(first.out.headline, fs.readFileSync(path.join(root, "private", "coursewerk", "checks", "LATEST.md"), "utf8").split("\n")[0].replace(/^#\s*/, ""));

  // unchanged since: nothing is checked again (no quick read), only the wrap-up
  const second = quick(root, env, "--course");
  assert.equal(second.out.complete, true); assert.equal(second.out.unchanged, 2); assert.deepEqual(second.out.checkedThisRun, []);
  // one chapter edited: only it is checked again
  const sg = path.join(root, "study-guide", "le-chatelier.md");
  fs.writeFileSync(sg, fs.readFileSync(sg, "utf8") + "\nA closing sentence about equilibrium shifts.\n");
  assert.deepEqual(coursePlan(root).map((p) => [p.chapter, p.current]), [["chemical-equilibrium", true], ["le-chatelier", false]]);
  const third = quick(root, env, "--course");
  assert.deepEqual(third.out.checkedThisRun.map((c) => c.chapter), ["le-chatelier"]);
  assert.equal(third.out.unchanged, 1);
});

test("[req.light.course-run] the job's end is never risked: no chapter starts that could not finish with time to hand the work back, and every finished chapter is kept", (t) => {
  const { dir, root } = pkg(t);
  const env = { COURSEWERK_VERIFIER: stubVerifier(dir), COURSEWERK_PROGRESS: "off" };
  assert.equal(quick(root, env, "--chapter", "chemical-equilibrium").status, 0);
  const soon = new Date(Date.now() + 6.5 * 60_000).toISOString();
  const r = quick(root, { ...env, ALEMBIC_JOB_DEADLINE: soon }, "--course");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.complete, false);
  assert.equal(r.out.stoppedFor, "the job's time"); assert.equal(r.out.again, false, "the job's own end: not again in this job");
  assert.deepEqual(r.out.remaining, ["le-chatelier"], "the finished chapter is kept; the other waits for the next run");
  assert.match(r.out.headline, /^Quick check in progress: 1 of 2 chapters checked; 1 to go/);
  assert.equal(lastRecord(root), null, "no course report is written for a run that did not reach the wrap-up");
  assert.equal(quick(root, env, "--plan").out.checked, 1);
  // usage
  assert.equal(quick(root, env).status, 2);
  assert.equal(quick(root, env, "--chapter", "no-such-chapter").status, 2);
});

test("[req.light.progress] a progress line goes through the job's helper: its progress command, else event progress on an older Alembic, else nowhere; never needed", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-progress-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const now = stubHelper(path.join(dir), ["progress"]);
  assert.deepEqual(progress("Quick check: Gases done", { env: { ...process.env, COURSEWERK_ALEMBIC: now.helper } }), { sent: true, via: "progress" });
  const older = fs.mkdtempSync(path.join(dir, "older-")), o = stubHelper(older, ["event"]);
  assert.deepEqual(progress("Quick check: Gases done", { env: { ...process.env, COURSEWERK_ALEMBIC: o.helper } }), { sent: true, via: "event progress" });
  assert.deepEqual(o.calls().map((a) => a.slice(0, 2)), [["progress", "Quick check: Gases done"], ["event", "progress"]]);
  assert.equal(progress("x", { env: { ...process.env, COURSEWERK_ALEMBIC: path.join(dir, "missing") } }).sent, false);
  assert.equal(progress("x", { env: { ...process.env, COURSEWERK_PROGRESS: "off", COURSEWERK_ALEMBIC: now.helper } }).sent, false);
  // one plain line, at most 200 characters
  progress(`a\nb ${"z".repeat(400)}`, { env: { ...process.env, COURSEWERK_ALEMBIC: now.helper } });
  const last = now.calls().at(-1).at(-1);
  assert.ok(!last.includes("\n") && last.length === 200);
});

test("[req.light.glance] the quick read runs a few sections at a time: the same records and coverage as one at a time", async (t) => {
  const { root } = pkg(t);
  let inFlight = 0, most = 0;
  const verifier = async () => { inFlight++; most = Math.max(most, inFlight); await new Promise((r) => setTimeout(r, 30)); inFlight--; return { mode: "replay", raw: '{"items":[]}', model: "replay", costUsd: 0 }; };
  const r = await runGlance(root, liveReader(root), { verifier, k: 6, chapters: ["chemical-equilibrium"], concurrency: 3 });
  assert.ok(r.length >= 4, `sections read: ${r.length}`);
  assert.equal(most, 3, "at most three at a time, and three when there are enough");
  assert.ok(r.every((x) => x.ok && x.dispatch));
  const cov = JSON.parse(fs.readFileSync(path.join(root, "private", "coursewerk", "checks", "glance-coverage.json"), "utf8"));
  assert.equal(Object.keys(cov.sections).length, r.length);
  assert.deepEqual(await mapLimit([3, 1, 2], 2, async (x) => { await new Promise((s) => setTimeout(s, x * 5)); return x * 10; }), [30, 10, 20], "results keep their order");
});

test("[req.runner.parallel] modules a few at a time find exactly what they find one at a time; a write during the batch is a defect and the modules run again one by one", (t) => {
  const { root } = pkg(t);
  const strip = (f) => JSON.stringify([f.module, f.kind, f.statusClass, f.route, f.units, f.evidence]).replace(/coursewerk-materialized-[A-Za-z0-9]+/g, "M");
  const one = runCheckpoint({ root, checkpoint: "V8", profile: "public", registry: { schemaVersion: 1, modules: [] }, parallel: 1 });
  const four = runCheckpoint({ root, checkpoint: "V8", profile: "public", registry: { schemaVersion: 1, modules: [] }, parallel: 4 });
  assert.equal(four.wiring.ran.length, 13);
  assert.deepEqual(four.findings.map(strip).sort(), one.findings.map(strip).sort());
  // a module that writes into the package while the batch runs
  const mods = fs.mkdtempSync(path.join(os.tmpdir(), "cw-mods-"));
  t.after(() => fs.rmSync(mods, { recursive: true, force: true }));
  const manifest = (name) => ({ name, version: "1.0.0", serves: ["Control"], checkpoints: ["V8"], reads: ["deliverables"], method: "deterministic", cost: "per file", profiles: ["public", "private"], maturity: "stable", mayBlock: false,
    emits: [{ kind: "note", statusClass: "question", evidenceType: "judgment", route: "agent" }] });
  fs.writeFileSync(path.join(mods, "quiet.mjs"), `export default { manifest: ${JSON.stringify(manifest("quiet"))}, run() { return []; } };\n`);
  fs.writeFileSync(path.join(mods, "writer.mjs"), `import fs from "node:fs";\nexport default { manifest: ${JSON.stringify(manifest("writer"))}, run() { fs.writeFileSync(${JSON.stringify(path.join(root, "written.txt"))}, String(Date.now() + Math.random())); return []; } };\n`);
  const reg = { schemaVersion: 1, standard: true, modules: [{ name: "quiet", version: "1.0.0", maturity: "stable", enabled: true }, { name: "writer", version: "1.0.0", maturity: "stable", enabled: true }] };
  const w = runCheckpoint({ root, checkpoint: "V8", profile: "public", registry: reg, moduleDir: mods, parallel: 2 });
  const kinds = w.findings.map((f) => `${f.module}/${f.kind}`);
  assert.ok(kinds.includes("skeleton/package-changed-during-run"), kinds.join(", "));
  assert.ok(kinds.includes("skeleton/module-wrote-package"), "the run one by one names the writer");
});

test("[req.gate.cache] the gate's result is reused only for exactly the same package and options: a check report written after it does not change it, any other file does", (t) => {
  const { dir, root } = pkg(t);
  const prev = process.env.COURSEWERK_GATE_CACHE;
  process.env.COURSEWERK_GATE_CACHE = path.join(dir, "cache");
  t.after(() => { if (prev === undefined) delete process.env.COURSEWERK_GATE_CACHE; else process.env.COURSEWERK_GATE_CACHE = prev; });
  const a = runGate(root, { level: "light", cache: true });
  assert.equal(a.cached, false);
  fs.mkdirSync(path.join(root, "private", "coursewerk", "checks"), { recursive: true });
  fs.writeFileSync(path.join(root, "private", "coursewerk", "checks", "LATEST.md"), "# Publishable now\n");
  const b = runGate(root, { cache: true });
  assert.equal(b.cached, true, "the report is written from the result, so it does not change it");
  assert.equal(b.findings.length, a.findings.length);
  assert.equal(b.level, "thorough", "the level is applied after: the course's own here");
  assert.deepEqual(runGate(root, { level: "light", cache: true }).gate.blocking.map((f) => f.kind), a.gate.blocking.map((f) => f.kind));
  fs.appendFileSync(path.join(root, "study-guide", "le-chatelier.md"), "\nOne more line.\n");
  assert.equal(runGate(root, { cache: true }).cached, false, "a changed page is a new package");
  assert.equal(runGate(root, { cache: true, profile: "private" }).cached, false, "other options, another key");
  assert.equal(runGate(root).cached, undefined, "without cache: as before");
});

test("[req.light.chapter] a deck's finding names its chapter (slides/<chapter>.slides.md as well as slides/<chapter>.md)", () => {
  assert.equal(chapterOfFinding({ units: [], evidence: { file: "slides/gases.slides.md" } }, new Map()), "gases");
  assert.equal(chapterOfFinding({ units: [], evidence: { file: "slides/gases.md" } }, new Map()), "gases");
  assert.equal(chapterOfFinding({ units: [], evidence: { note: "x" } }, new Map()), null);
});

test("[req.sitetype.check-tasks] [req.job.one-command] the Quick check and the Thorough check can be started on a chapter or the course (scopes); each instruction is one command for each scope line", () => {
  const def = JSON.parse(fs.readFileSync(path.join(REPO, "site-type", "site-type.json"), "utf8"));
  const quickTask = def.tasks.find((x) => x.id === "quick-check"), full = def.tasks.find((x) => x.id === "thorough-check");
  for (const [task, cmd] of [[quickTask, "quick_check_job.mjs"], [full, "thorough_check_job.mjs"]]) {
    assert.deepEqual(task.scopes, ["chapter", "course"]);
    assert.match(task.instruction, /Scope: chapter <slug> \(<title>\)/); assert.match(task.instruction, /Scope: the whole course/);
    assert.ok(task.instruction.includes(`node assistant/scripts/${cmd} --scope chapter <slug>`) && task.instruction.includes(`node assistant/scripts/${cmd} --scope course`));
    assert.match(task.instruction, /ONE command/); assert.match(task.instruction, /Run nothing else/); assert.match(task.instruction, /"again": true/);
    assert.ok(!/gate\.mjs|quick_check\.mjs --root|alembic push|alembic handin/.test(task.instruction), "the job's steps are the command's, not the agent's");
    assert.ok(task.instruction.length <= 4000 && task.summary.length <= 200);
  }
});
