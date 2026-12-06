// A check as ONE command in an Alembic job (v1.3.0; owner 2026-12-02): the Quick check and the Thorough check each run the
// whole job in process (pull, import, answers, index, the check, export, hand-back, push, hand-in), say each phase as a
// progress line within Alembic's limits, and print one short summary. The thorough check reuses what the quick check found
// that is still valid, does only what is still owed, and skips a chapter checked thoroughly and unchanged since.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { exportSite } from "../scripts/lib/core/site_export.mjs";
import { importSite } from "../scripts/lib/core/site_host.mjs";
import { withIds } from "../scripts/lib/core/block_ids.mjs";
import { canonicalJson, sha256 } from "../scripts/lib/records/canonical.mjs";
import { chapterRecords, chapterHash } from "../scripts/lib/core/chapter_check.mjs";
import { quickChapter } from "../scripts/lib/core/quick_run.mjs";
import { thoroughRun, thoroughPlan, THOROUGH_CHECKS } from "../scripts/lib/core/thorough_check.mjs";
import { parseScope } from "../scripts/lib/core/check_job.mjs";
import { indexAndFix } from "../scripts/lib/core/job_steps.mjs";
import { progressLines, PROGRESS_MAX } from "../scripts/lib/core/progress.mjs";
import { exportNeeds } from "../scripts/lib/core/alembic_needs.mjs";
import { runGate } from "../scripts/lib/skeleton/full_gate.mjs";
import { reviewedPassage } from "../scripts/lib/verify/dispatch.mjs";
import { stubAlembic, stubVerifier, stubVerifierCommand } from "./helpers/job_stubs.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.dirname(HERE);
const C2 = path.join(HERE, "fixtures", "c2-chemistry-v2", "package");
const CH = "chemical-equilibrium", OTHER = "le-chatelier";
const MODEL = "stub-model";

function tmp(t, prefix = "cw-onecmd-") {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), prefix));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
/** The C2 package with block ids on its study guides and one slide that cites its study-guide block (so the slides'
 *  condensation review has something to read). */
function prepare(root) {
  for (const ch of [CH, OTHER]) { const f = path.join(root, "study-guide", `${ch}.md`); fs.writeFileSync(f, withIds(`study-guide/${ch}.md`, fs.readFileSync(f, "utf8")).text); }
  const sg = fs.readFileSync(path.join(root, "study-guide", `${CH}.md`), "utf8");
  const id = /^## Dynamic equilibrium\{\{attrs\[#(blk-[a-z0-9]+)\]\}\}/m.exec(sg)?.[1];
  assert.ok(id, "the section has its block id");
  fs.appendFileSync(path.join(root, "slides", `${CH}.md`), `\n<!-- slide -->\n<!-- from: ${id} -->\n## Dynamic equilibrium in brief\n- The forward and reverse reactions keep running.\n- Their rates are equal at equilibrium.\n`);
}
/** A site-layout folder (what `alembic pull` gives) made by Coursewerk's own export from the prepared C2 package. */
function site(t) {
  const dir = tmp(t), pkg = path.join(dir, "pkg"), out = path.join(dir, "site");
  fs.cpSync(C2, pkg, { recursive: true });
  prepare(pkg);
  fs.cpSync(pkg, out, { recursive: true });
  fs.rmSync(path.join(out, "private/coursewerk/LOG.jsonl")); fs.rmSync(path.join(out, "private/coursewerk/verification"), { recursive: true });
  assert.deepEqual(exportSite(pkg, out).problems, []);
  return { dir, site: out };
}
/** A package (no git) prepared the same way, for the in-process runs. */
function pkg(t) {
  const dir = tmp(t), root = path.join(dir, "pkg");
  fs.cpSync(C2, root, { recursive: true });
  prepare(root);
  indexAndFix(root, { model: MODEL, fix: false }); // as the job indexes before it checks
  return { dir, root };
}
/** Run a job command in a fresh job folder. */
function job(dir, script, env, ...args) {
  const cwd = fs.mkdtempSync(path.join(dir, "job-"));
  const r = spawnSync(process.execPath, [path.join(REPO, "scripts", script), ...args], { cwd, encoding: "utf8", env: { ...process.env, COURSEWERK_GATE_CACHE: path.join(dir, "cache"), ANTHROPIC_MODEL: MODEL, ...env } });
  let out = null; try { out = JSON.parse(r.stdout); } catch { out = null; }
  return { status: r.status, out, stderr: r.stderr, cwd };
}
const lastJsonl = (root) => {
  const d = path.join(root, "private", "coursewerk", "checks");
  const f = fs.readdirSync(d).filter((x) => /^\d{4}-\d{2}(\.\d+)?\.jsonl$/.test(x)).sort().at(-1);
  return fs.readFileSync(path.join(d, f), "utf8").trim().split("\n").map((l) => JSON.parse(l));
};
// a finding as the instructor and the agent see it: its review's own record id (a fresh nonce each call) aside
const strip = (f) => JSON.stringify([f.module, f.kind, f.statusClass, f.route, [...(f.units || [])].sort(), { ...f.evidence, dispatch: undefined }]);

test("[req.job.one-command] the Quick check of a chapter is one command: pull, answers, index, the chapter's check, export, hand-back, push — the same chapter check and record as quick_check.mjs", (t) => {
  const { dir, site: s } = site(t);
  const a = stubAlembic(dir, { site: s }), v = stubVerifierCommand(dir);
  fs.cpSync(s, path.join(dir, "site-before"), { recursive: true });
  const r = job(dir, "quick_check_job.mjs", { ...a.env, COURSEWERK_VERIFIER: v.command }, "--scope-line", "Scope: chapter chemical-equilibrium (Chemical Equilibrium)");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.ok, true); assert.equal(r.out.check, "quick");
  assert.equal(r.out.scope, "chapter chemical-equilibrium (Chemical Equilibrium)");
  assert.match(r.out.headline, /^Chemical Equilibrium: /);
  assert.equal(r.out.saved, true); assert.equal(r.out.again, false);
  assert.ok(["get", "index", "check", "finish"].every((k) => typeof r.out.steps[k] === "number"));
  // the job's own commands, in the job's order; the hand-in only with questions
  const cmds = a.calls().filter((c) => c.args[0] !== "progress").map((c) => c.args.join(" "));
  assert.deepEqual(cmds.slice(0, 4), ["pull work", "changes", "push work --dry-run", "push work"]);
  assert.equal(cmds.length, r.out.needsYou.questions ? 5 : 4);
  // the quick read ran on this chapter (6 sections), and the condensation review on its citing slide
  assert.deepEqual(v.calls().sort(), ["condense", ...Array(6).fill("glance")].sort());
  // the record (pushed back to Alembic) is the chapter check's, at the chapter's content
  const recs = lastJsonl(s).filter((x) => x.scope?.chapter === CH);
  assert.equal(recs.length, 1);
  assert.equal(recs[0].level, "light"); assert.equal(recs[0].read.done, true); assert.equal(recs[0].condense.slides, 1);
  // the same check as quick_check.mjs on the same course: import a copy, index and fix it the same way, check the chapter
  const copy = path.join(dir, "direct"); fs.cpSync(path.join(dir, "site-before"), copy, { recursive: true });
  importSite(copy); indexAndFix(copy, { model: MODEL });
  const q = spawnSync(process.execPath, [path.join(REPO, "scripts", "quick_check.mjs"), "--root", copy, "--chapter", CH], { encoding: "utf8", env: { ...process.env, COURSEWERK_VERIFIER: v.command, COURSEWERK_PROGRESS: "off" } });
  assert.equal(q.status, 0, q.stderr);
  const direct = lastJsonl(copy).filter((x) => x.scope?.chapter === CH).at(-1);
  for (const k of ["publishable", "held", "copyright", "organization", "quality", "modules", "chapterHash", "checks"]) assert.deepEqual(recs[0][k], direct[k], k);
});

test("[req.job.progress] progress lines stay within Alembic's limits: one every 5.5 s at most, lines that come together sent as one, at most 200 characters, at most the run's share of the job's 500", async () => {
  const sent = [];
  let clock = 0;
  const p = progressLines({ env: {}, send: (x) => sent.push({ at: clock, text: x }), now: () => clock, gapMs: 5500, max: 3 });
  p.say("one"); clock = 1000; p.say("two"); p.say("three");
  assert.deepEqual(sent.map((x) => x.text), ["one"], "the next waits for the gap");
  clock = 6000; await p.end();
  assert.deepEqual(sent.map((x) => x.text), ["one", "two; three"], "what waited goes as one line");
  p.say("x".repeat(150)); clock = 7000; p.say("y".repeat(150)); clock = 20000; await p.end();
  assert.equal(sent.at(-1).text, "y".repeat(150), "the newest is kept when they do not fit together");
  assert.ok(sent.every((x) => x.text.length <= PROGRESS_MAX));
  p.say("over the run's share"); clock = 40000; await p.end();
  assert.equal(sent.length, 3, "never more than the run's share");
  const quiet = []; const off = progressLines({ env: { COURSEWERK_PROGRESS: "off" }, send: (x) => quiet.push(x) }); off.say("x"); await off.end();
  assert.deepEqual(quiet, []);
});

test("[req.job.one-command] the scope comes from the request's Scope line; a wrong chapter, no helper or a failed push stops with a plain reason and nothing handed in", (t) => {
  assert.deepEqual(parseScope(["--scope", "chapter", "gases"]), { chapter: "gases" });
  assert.deepEqual(parseScope(["--scope", "course"]), { course: true });
  assert.deepEqual(parseScope(["--scope-line", "Scope: chapter gases (Gases and their laws)"]), { chapter: "gases" });
  assert.deepEqual(parseScope(["--scope-line", "Scope: the whole course"]), { course: true });
  assert.deepEqual(parseScope(["--scope-line", ""]), { course: true });
  assert.deepEqual(parseScope([]), { course: true });
  assert.throws(() => parseScope(["--scope-line", "Scope: everything"]), /Scope line/);
  assert.throws(() => parseScope(["--scope", "chapter"]), /--scope chapter <slug>/);
  const { dir, site: s } = site(t);
  const a = stubAlembic(dir, { site: s }), v = stubVerifierCommand(dir);
  const env = { ...a.env, COURSEWERK_VERIFIER: v.command };
  const none = job(dir, "quick_check_job.mjs", env, "--scope", "chapter", "no-such-chapter");
  assert.equal(none.status, 2); assert.equal(none.out.ok, false); assert.equal(none.out.usage, true); assert.match(none.out.message, /no chapter no-such-chapter/);
  assert.ok(!a.calls().some((c) => c.args[0] === "push"), "nothing was imported, so nothing is pushed");
  assert.equal(job(dir, "quick_check_job.mjs", env, "--scope", "everything").status, 2);
  assert.equal(job(dir, "quick_check_job.mjs", env, "--scope", "course", "--minutes", "25").status, 2, "a command may run 20 minutes at most");
  const missing = job(dir, "quick_check_job.mjs", { ...env, COURSEWERK_ALEMBIC: path.join(dir, "no-helper") }, "--scope", "course");
  assert.equal(missing.status, 3); assert.equal(missing.out.failedAt, "get"); assert.match(missing.out.message, /alembic helper/);
  const b = stubAlembic(fs.mkdtempSync(path.join(dir, "fail-")), { site: s, failPush: true });
  const failed = job(dir, "quick_check_job.mjs", { ...env, ...b.env }, "--scope", "chapter", CH);
  assert.equal(failed.status, 3); assert.equal(failed.out.failedAt, "finish"); assert.match(failed.out.message, /push failed/);
  assert.ok(!b.calls().some((c) => c.args[0] === "handin"), "no hand-in after a failed push");
});

test("[req.job.one-command] the Quick check of the whole course is one command: every chapter, the wrap-up and its report; the next run skips what is unchanged", (t) => {
  const { dir, site: s } = site(t);
  const a = stubAlembic(dir, { site: s }), v = stubVerifierCommand(dir);
  const env = { ...a.env, COURSEWERK_VERIFIER: v.command };
  const first = job(dir, "quick_check_job.mjs", env, "--scope", "course");
  assert.equal(first.status, 0, first.stderr);
  assert.equal(first.out.complete, true);
  assert.deepEqual(first.out.chapters, { of: 2, unchanged: 0, checkedThisRun: 2, left: 0 });
  assert.ok(fs.existsSync(path.join(s, "private", "coursewerk", "checks", "LATEST.md")), "the course report was pushed");
  assert.equal(first.out.headline, fs.readFileSync(path.join(s, "private", "coursewerk", "checks", "LATEST.md"), "utf8").split("\n")[0].replace(/^#\s*/, ""));
  const second = job(dir, "quick_check_job.mjs", env, "--scope", "course");
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(second.out.chapters, { of: 2, unchanged: 2, checkedThisRun: 0, left: 0 }, "the next job skips every chapter unchanged since");
  // progress lines: at most one every 5.5 s (a little slack for the helper's own start), each one line of 200 at most
  const lines = a.calls().filter((c) => c.args[0] === "progress");
  assert.ok(lines.length >= 4);
  // (each job is its own run: a job's first line starts its count)
  for (let i = 1; i < lines.length; i++) if (!/getting the course/.test(lines[i].args[1])) assert.ok(lines[i].at - lines[i - 1].at >= 5000, `${lines[i - 1].args[1]} → ${lines[i].args[1]}`);
  assert.ok(lines.every((l) => l.args[1].length <= 200 && !l.args[1].includes("\n")));
});

test("[req.thorough.reuse] the thorough check builds on the quick check: what the quick check found still valid is reused (no condensation review again, no quick read), only what is owed is sent, and the record names the quick record it built on", async (t) => {
  const { root } = pkg(t);
  const light = stubVerifier();
  await quickChapter(root, CH, { verifier: light.verifier });
  assert.ok(light.calls.includes("condense"), "the quick check reviewed the citing slide");
  const lightRec = chapterRecords(root).get(CH);
  const th = stubVerifier();
  const r = await thoroughRun(root, { chapters: [CH], verifier: th.verifier, model: MODEL });
  assert.ok(!th.calls.includes("condense") && !th.calls.includes("glance"), `the quick check's results are reused: ${[...new Set(th.calls)].join(", ")}`);
  assert.ok(th.calls.includes("knowledge") && th.calls.includes("absolutes"), "the thorough check's own obligations are done");
  const rec = chapterRecords(root, { level: "thorough" }).get(CH);
  assert.equal(rec.level, "thorough"); assert.equal(rec.checks, THOROUGH_CHECKS); assert.equal(rec.chapterHash, chapterHash(root, CH));
  assert.deepEqual(rec.builtOn.light, { record: sha256(canonicalJson(lightRec)), at: lightRec.at, chapterHash: lightRec.chapterHash, current: true }, "the quick record it built on, by hash");
  assert.equal(rec.reused.condenseSlides, 1); assert.equal(rec.phases.condense.reviewed, 0);
  assert.equal(rec.complete, true);
  assert.equal(chapterRecords(root).get(CH).at, lightRec.at, "the quick check's last record is still the quick check's");
  assert.ok(fs.existsSync(path.join(root, "private", "coursewerk", "checks", "chapters", `${CH}.thorough.md`)));
  assert.equal(r.chapter.unchanged, false);
  // unchanged since: skipped, no call, no new record
  const again = stubVerifier();
  const r2 = await thoroughRun(root, { chapters: [CH], verifier: again.verifier, model: MODEL });
  assert.deepEqual(again.calls, []); assert.equal(r2.chapter.unchanged, true); assert.equal(r2.unchanged, 1);
  assert.equal(lastJsonl(root).filter((x) => x.level === "thorough").length, 1);
});

test("[req.thorough.reuse] a changed chapter is checked again (only its changed passages reviewed); an unchanged one is skipped", async (t) => {
  const { root } = pkg(t);
  const first = stubVerifier();
  const r = await thoroughRun(root, { verifier: first.verifier, model: MODEL });
  assert.equal(r.scope, "course"); assert.equal(r.complete, true); assert.equal(r.checkedThisRun.length, 2);
  assert.ok(r.report && fs.existsSync(path.join(root, "private", "coursewerk", "checks", "LATEST.md")), "the course report");
  assert.ok(thoroughPlan(root).every((p) => p.current), "both current after the run");
  // one passage of one chapter changes (indexed as an edit)
  const sg = path.join(root, "study-guide", `${OTHER}.md`);
  fs.writeFileSync(sg, fs.readFileSync(sg, "utf8").replace(/\n## /, "\nA new opening sentence on how a system at equilibrium responds when disturbed.\n\n## "));
  indexAndFix(root, { model: MODEL, fix: false });
  assert.deepEqual(thoroughPlan(root).map((p) => [p.chapter, p.current]), [[CH, true], [OTHER, false]]);
  const second = stubVerifier();
  const r2 = await thoroughRun(root, { verifier: second.verifier, model: MODEL });
  assert.deepEqual(r2.checkedThisRun.map((c) => c.chapter), [OTHER]); assert.equal(r2.unchanged, 1);
  assert.ok(second.calls.length > 0 && second.calls.length < first.calls.length / 4, `only what changed is reviewed again (${second.calls.length} calls, ${first.calls.length} the first time)`);
});

test("[req.thorough.reuse] the thorough result built on the quick check equals a thorough check from scratch (the same findings)", async (t) => {
  const concern = (prompt) => { const p = reviewedPassage(prompt) || ""; return /nonzero/.test(p) ? { kind: "clarify", text: "nonzero", problem: "a reader may miss that both rates are above zero", suggestion: "non-zero" } : null; };
  const a = pkg(t), b = pkg(t);
  await quickChapter(a.root, CH, { verifier: stubVerifier({ concern }).verifier });
  await thoroughRun(a.root, { chapters: [CH], verifier: stubVerifier({ concern }).verifier, model: MODEL });
  await thoroughRun(b.root, { chapters: [CH], verifier: stubVerifier({ concern }).verifier, model: MODEL });
  const ga = runGate(a.root, { level: "thorough" }), gb = runGate(b.root, { level: "thorough" });
  const glanceOnly = (f) => f.kind === "glance-note";
  assert.ok(ga.findings.some((f) => /nonzero/.test(JSON.stringify(f.evidence || {}))), "the reviewer's concern is a finding");
  assert.deepEqual(ga.findings.filter((f) => !glanceOnly(f)).map(strip).sort(), gb.findings.filter((f) => !glanceOnly(f)).map(strip).sort());
  assert.deepEqual(ga.gate.blocking.map(strip).sort(), gb.gate.blocking.map(strip).sort());
  const ra = chapterRecords(a.root, { level: "thorough" }).get(CH), rb = chapterRecords(b.root, { level: "thorough" }).get(CH);
  for (const k of ["publishable", "held", "owed", "copyright", "organization", "quality", "approval"]) assert.deepEqual(ra[k], rb[k], k);
  assert.equal(rb.builtOn.light, null, "from scratch: built on no quick check"); assert.equal(rb.phases.condense.reviewed, 1, "from scratch it reviewed the slide itself");
});

test("[req.job.one-command] the Thorough check of a chapter is one command, and hands in only what concerns that chapter", (t) => {
  const { dir, site: s } = site(t);
  const a = stubAlembic(dir, { site: s }), v = stubVerifierCommand(dir);
  const env = { ...a.env, COURSEWERK_VERIFIER: v.command };
  const q = job(dir, "quick_check_job.mjs", env, "--scope", "chapter", CH);
  assert.equal(q.status, 0, q.stderr);
  const before = v.calls().length;
  const r = job(dir, "thorough_check_job.mjs", env, "--scope", "chapter", CH);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.ok, true); assert.equal(r.out.check, "thorough");
  assert.match(r.out.headline, /^Chemical Equilibrium: .*\(thorough check\)$/);
  assert.match(r.out.evidence || "", /no file is registered as a source/);
  const thCalls = v.calls().slice(before);
  assert.ok(!thCalls.includes("condense") && !thCalls.includes("glance"), "the quick check's results, pushed by its job, are reused by the next job");
  const rec = lastJsonl(s).filter((x) => x.level === "thorough" && x.scope?.chapter === CH);
  assert.equal(rec.length, 1); assert.equal(rec[0].builtOn.light.current, true);
  for (const h of a.handins()) for (const qq of h.digest.questions) assert.ok(!JSON.stringify(qq).includes(OTHER), `a question about ${OTHER}: ${qq.text}`);
  const cmds = a.calls().filter((c) => c.args[0] !== "progress").map((c) => c.args[0]);
  assert.deepEqual(cmds.filter((c) => c === "pull").length, 2, "one pull a job");
});

test("[req.job.one-command] a chapter's hand-in keeps every other cluster the last digest left for next time in its place", async (t) => {
  const { root } = pkg(t);
  const state = path.join(root, "private", "coursewerk", "digest", "state.json");
  fs.mkdirSync(path.dirname(state), { recursive: true });
  fs.writeFileSync(state, JSON.stringify({ deferred: ["ms7-consistency/elsewhere"], deliveries: 1 }));
  await exportNeeds(root, { changesetId: "cw-test-scoped-1", model: MODEL, gate: { findings: [] }, scope: { chapters: [CH] } });
  assert.deepEqual(JSON.parse(fs.readFileSync(state, "utf8")).deferred, ["ms7-consistency/elsewhere"]);
  await exportNeeds(root, { changesetId: "cw-test-whole-1", model: MODEL, gate: { findings: [] } });
  assert.deepEqual(JSON.parse(fs.readFileSync(state, "utf8")).deferred, [], "a whole-course hand-in is the whole digest, as before");
});

test("[req.thorough.reuse] the review tools a few calls at a time record exactly what they record one at a time, and start no call after their stop time", async (t) => {
  const { verifyKnowledge, reviewAbsolutes } = await import("../scripts/lib/verify/verdicts.mjs");
  const { reviewAlignment } = await import("../scripts/lib/verify/alignment.mjs");
  const { liveReader } = await import("../scripts/lib/core/package_reader.mjs");
  const { loadUnits } = await import("../scripts/lib/core/obligations.mjs");
  const a = pkg(t), b = pkg(t);
  const ids = loadUnits(a.root, liveReader(a.root)).filter((u) => u.locator.deliverable === `study-guide/${CH}.md`).map((u) => u.id).slice(0, 7);
  let inFlight = 0, most = 0;
  const slow = (v) => async (p) => { inFlight++; most = Math.max(most, inFlight); await new Promise((r) => setTimeout(r, 20)); inFlight--; return v(p); };
  const one = { k: await verifyKnowledge(a.root, liveReader(a.root), { verifier: stubVerifier().verifier, only: ids }), a: await reviewAbsolutes(a.root, liveReader(a.root), { verifier: stubVerifier().verifier }), l: await reviewAlignment(a.root, liveReader(a.root), { verifier: stubVerifier().verifier, only: ids }) };
  const three = { k: await verifyKnowledge(b.root, liveReader(b.root), { verifier: slow(stubVerifier().verifier), only: ids, concurrency: 3 }), a: await reviewAbsolutes(b.root, liveReader(b.root), { verifier: stubVerifier().verifier, concurrency: 3 }), l: await reviewAlignment(b.root, liveReader(b.root), { verifier: stubVerifier().verifier, only: ids, concurrency: 3 }) };
  assert.equal(most, 3, "three at a time");
  const view = (r) => r.map(({ dispatch, costUsd, ...x }) => x);
  for (const k of ["k", "a", "l"]) assert.deepEqual(view(three[k]), view(one[k]), `${k}: the same results, in the units' order`);
  // the gate reads the same reviews from both
  const ga = runGate(a.root, { level: "thorough" }), gb = runGate(b.root, { level: "thorough" });
  assert.deepEqual(ga.findings.map(strip).sort(), gb.findings.map(strip).sort());
  // nothing is started after the stop time
  const late = stubVerifier();
  assert.deepEqual(await verifyKnowledge(b.root, liveReader(b.root), { verifier: late.verifier, only: ids, concurrency: 3, stopAt: Date.now() - 1 }), []);
  assert.deepEqual(late.calls, []);
});

test("[req.job.progress] a line before a long step without pauses is sent as soon as the limit allows, never sooner", async () => {
  const sent = [];
  const p = progressLines({ env: {}, send: (x) => sent.push({ at: Date.now(), text: x }), gapMs: 300 });
  p.say("first");
  const t0 = Date.now();
  await p.sayNow("before the long step");
  assert.deepEqual(sent.map((x) => x.text), ["first", "before the long step"]);
  assert.ok(sent[1].at - sent[0].at >= 290 && Date.now() - t0 >= 280, "it waited for the gap");
});
