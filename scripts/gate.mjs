#!/usr/bin/env node
// The skeleton gate (redesign P2): run one checkpoint's modules on a package, add the skeleton's own checks, and
// say whether the package can publish.
//   node scripts/gate.mjs --root <package> [--checkpoint V8] [--profile public|private] [--level light|thorough] [--chapter <slug>] [--report] [--inputs <source corpus>] [--json out.json] [--wiring out.json]
// Exit 0 = can publish; 1 = blocked; 2 = usage error; 3 = the gate itself failed (no verdict — never read as "blocked").
// --level: the check level for this run (default: the course's, coursewerk.mjs check-level). light: only the record's
//   integrity holds; copyright is a warning at both levels (owner 2026-11-29; lib/core/check_level.mjs).
// --report: write the check report into the package (private/coursewerk/checks/<yyyy-mm>.jsonl, appended, and LATEST.md;
//   lib/core/check_report.mjs). A job's last message carries its headline.
// --chapter <slug> (v1.2.0; lib/core/chapter_check.mjs): the light check's fast parts on one chapter (its pages and assets,
//   the four light modules, the record's integrity); light only. With --report, the chapter's record and its report
//   (checks/chapters/<slug>.md). The quick read is not run here: scripts/quick_check.mjs runs a chapter whole.
import fs from "node:fs";
import path from "node:path";
import { CHECKPOINTS } from "./lib/skeleton/manifest.mjs";
import { profileOf, runGate } from "./lib/skeleton/full_gate.mjs";
import { correctionsToShow } from "./lib/verify/verdicts.mjs";
import { answeredBases, basisOf, isAnswered } from "./lib/core/digest.mjs";
import { unitInfoOf } from "./lib/core/workflow.mjs";
import { liveReader } from "./lib/core/package_reader.mjs";
import { unreviewedKnowledge } from "./lib/core/obligations.mjs";
import { CARRIED_LABEL } from "./lib/core/carry_over.mjs";
import { ADVISORY_KINDS, CHECK_LEVELS } from "./lib/core/check_level.mjs";
import { checkReport, writeCheckReport } from "./lib/core/check_report.mjs";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const root = opt("--root");
if (!root || !fs.existsSync(root)) { console.error("usage: gate.mjs --root <package> [--checkpoint V8] [--profile public|private] [--json out] [--wiring out]"); process.exit(2); }
const checkpoint = opt("--checkpoint", "V8");
if (!CHECKPOINTS.includes(checkpoint)) { console.error(`unknown checkpoint ${checkpoint}; use one of ${CHECKPOINTS.join(", ")}`); process.exit(2); }

const level = opt("--level") ?? null;
if (level != null && !CHECK_LEVELS.includes(level)) { console.error("--level is light or thorough"); process.exit(2); }
const profile = profileOf(root, opt("--profile"));
if (!["public", "private"].includes(profile)) { console.error("profile must be public or private"); process.exit(2); }

if (args.includes("--chapter")) {
  const ch = opt("--chapter");
  if (!ch || ch.startsWith("--")) { console.error("--chapter <slug>"); process.exit(2); }
  if (level === "thorough") { console.error("the chapter scope is the light check's: the thorough check runs on the whole course"); process.exit(2); }
  try {
    const { runChapterCheck, chapterReport, writeChapterReport, chapterHeadline } = await import("./lib/core/chapter_check.mjs");
    const r = runChapterCheck(root, ch, { profile });
    const version = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "VERSION"), "utf8").trim();
    const rep = chapterReport(root, r, { coursewerk: version, read: { done: false, skipped: "gate.mjs runs no quick read (quick_check.mjs does)" } });
    const written = args.includes("--report") ? writeChapterReport(root, rep) : null;
    if (opt("--json")) fs.writeFileSync(opt("--json"), JSON.stringify({ chapter: ch, level: "light", canPublish: r.gate.canPublish, findings: r.findings }, null, 2) + "\n");
    console.log(JSON.stringify({ chapter: ch, level: { level: "light", source: "this run", owedForThorough: "the course's wrap-up counts it" }, canPublish: r.gate.canPublish, headline: chapterHeadline(rep.record, r.title),
      ...(written ? { report: written } : {}), blocking: r.gate.blocking.map((f) => `${f.module}/${f.kind}`), copyright: rep.record.copyright.count, organization: rep.record.organization.count, quality: rep.record.quality.count,
      modulesRan: r.wiring.ran.map((m) => m.name) }, null, 2));
    process.exit(r.gate.canPublish ? 0 : 1);
  } catch (e) { console.error(`the gate could not run: ${e.message}`); process.exit(3); }
}

// Modules load only from the harness's own scripts/modules/, by validated name (runner.moduleFile) — never from the
// package. The registry is validated by the runner; an invalid one is a blocking obligation.
try {
  const g = runGate(root, { checkpoint, profile, inputsDir: opt("--inputs") || null, level });
  const { findings, gate, wiring, basis, mechanical, carriedOver } = g, approvalProblems = gate.approvalProblems;
  // corrections the agent applied since they were last shown: listed with their diff at every checkpoint (D19-B)
  const corrections = correctionsToShow(root);
  // a question the instructor answered (at its current basis) is not open, though the module still raises it
  const answered = answeredBases(root), info = unitInfoOf(root, liveReader(root)), hashes = new Map([...info].map(([k, v]) => [k, v.contentHash]));
  // carried over from earlier Coursewerk (req.gate.carried-over): its notes are counted and listed in the report apart
  // from the open questions, labelled so — never as checked
  const isCarried = (f) => !!f.evidence?.carriedOver;
  const openQuestions = gate.questions.filter((f) => !isCarried(f) && !isAnswered(answered, f, hashes));
  const carried = carriedOver && carriedOver.labels.length ? { label: CARRIED_LABEL, baselines: carriedOver.labels, units: carriedOver.units, plans: carriedOver.plans, notes: carriedOver.notes,
    notesByKind: gate.questions.filter(isCarried).reduce((a, f) => ((a[f.kind] = (a[f.kind] || 0) + 1), a), {}) } : null;
  const unreviewed = unreviewedKnowledge(root, liveReader(root));
  const lv = { level: g.level, source: g.levelSource, ...(g.level === "light" ? { owedForThorough: g.light.suspended, advisory: g.light.advisory.length, approvalsNotRequired: g.light.approvalProblems.length } : {}) };
  // the check report (req.light.report): written into the package only when asked
  let written = null;
  if (args.includes("--report")) {
    const version = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "VERSION"), "utf8").trim();
    const r = checkReport(root, g, { coursewerk: version, unreviewed: unreviewedKnowledge(root, liveReader(root)), inputs: !!opt("--inputs"), answered: (f) => isAnswered(answered, f, hashes) });
    written = { ...writeCheckReport(root, r), headline: r.markdown.split("\n")[0].replace(/^#\s*/, ""), copyright: r.record.copyright.count };
  }
  const report = { checkpoint, profile, level: lv, basis, canPublish: gate.canPublish, corrections, knowledgeUnreviewed: unreviewed,
    counts: { blocking: gate.blocking.length, questions: openQuestions.length, answered: gate.questions.filter((f) => !isCarried(f)).length - openQuestions.length, ...(carried ? { carriedOver: carried.notes } : {}), total: findings.length }, ...(carried ? { carriedOver: carried } : {}), approvalProblems, findings, wiring, mechanical };
  if (opt("--json")) fs.writeFileSync(opt("--json"), JSON.stringify(report, null, 2) + "\n");
  if (opt("--wiring")) fs.writeFileSync(opt("--wiring"), JSON.stringify(wiring, null, 2) + "\n");
  console.log(JSON.stringify({ checkpoint, profile, level: lv, canPublish: gate.canPublish, ...(written ? { report: written } : {}), blocking: gate.blocking.map((f) => `${f.module}/${f.kind}`), approvalProblems, questions: openQuestions.length, ...(carried ? { carriedOver: carried } : {}), corrections: corrections.map((c) => ({ id: c.id, unit: c.unit, diff: c.diff })),
    // questions routed to the agent (clarifications owed, over-general absolutes, frame-name notes…): the agent's own
    // work, so they are listed, not just counted (P11 wiring sweep)
    forYou: openQuestions.filter((f) => f.route === "agent" && !ADVISORY_KINDS.has(f.kind)).map((f) => ({ module: f.module, kind: f.kind, units: f.units, note: String(f.evidence?.note || f.evidence?.what || f.evidence?.rule || "").slice(0, 240) })),
    // the advisory notes (organization, style, quick quality; owner 2026-11-29) by kind: a count and the first few, so a
    // large course's notes never crowd out the rest (the report and --json hold them all)
    ...(() => { const by = {}; for (const f of openQuestions.filter((x) => ADVISORY_KINDS.has(x.kind))) (by[f.kind] ||= []).push(f); return Object.keys(by).length ? { advisory: Object.fromEntries(Object.entries(by).map(([k, l]) => [k, { count: l.length, first: l.slice(0, 3).map((f) => String(f.evidence?.note || "").slice(0, 200)) }])) } : {}; })(),
    knowledgeUnreviewed: unreviewed.length ? { count: unreviewed.length, units: unreviewed.slice(0, 10), next: "best effort, not blocking: node scripts/verify.mjs knowledge --root <pkg> --units <ids>" } : 0, modulesRan: wiring.modulesRan,
    // K2: what the mechanical check compared and balanced, and what it could not read (not checked, not passed) —
    // every form, with its reason (R5: a candidate the readers did not read is listed, never summarised away)
    ...(mechanical ? { mechanical: { compared: mechanical.compared, balanced: mechanical.balanced, notChecked: mechanical.skipped.length, ...(mechanical.skipped.length ? { notCheckedForms: mechanical.skipped } : {}) } } : {}) }, null, 2));
  process.exit(gate.canPublish ? 0 : 1);
} catch (e) {
  const message = `the gate could not run: ${e.message}`;
  if (opt("--json")) fs.writeFileSync(opt("--json"), JSON.stringify({ checkpoint, profile, canPublish: null, error: message }, null, 2) + "\n");
  console.error(message);
  process.exit(3);
}
