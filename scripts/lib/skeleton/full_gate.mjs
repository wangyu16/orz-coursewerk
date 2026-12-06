// One gate for every caller (redesign P8; skeleton §7; req.profiles.one-gate): the gate CLI, the publish decision and
// the checkpoint digest all run this. It runs one checkpoint's modules, adds the skeleton's own checks (spine
// well-formedness, approvals, unindexed edits, the deterministic core, the decision log), and evaluates the verdict.
// The profile toggles only which modules run (rights: public only); everything else is the same.
import fs from "node:fs";
import path from "node:path";
import { readRegistry } from "../records/registry.mjs";
import { boundConfig } from "../records/config.mjs";
import { makeFinding } from "../records/findings.mjs";
import { runCheckpoint } from "./runner.mjs";
import { evaluateGate, logFindings } from "./gate.mjs";
import { buildWiringReport } from "./wiring.mjs";
import { liveReader } from "../core/package_reader.mjs";
import { spineCoreFindings, restatedObjectiveFindings, approvalCoreProblems, spineReviewQuestions, spineDetailQuestions } from "../core/core_checks.mjs";
import { unindexedFindings } from "../core/units_index.mjs";
import { coreObligations, loadUnits, loggedInstructorActs } from "../core/obligations.mjs";
import { unitHash } from "../core/segment.mjs";
import { mechanicalCoverage, mechanicalFindings } from "../verify/mechanical.mjs";
import { unitRecordFindings } from "../core/unit_records.mjs";
import { logRecordFindings } from "../core/reconcile.mjs";
import { uncheckedShippedFindings } from "../core/shipped.mjs";
import { applyCarriedOver } from "../core/carry_over.mjs";
import { atLevel, runLevel } from "../core/check_level.mjs";
import { glanceFindings } from "../verify/glance.mjs";
import { condenseFindings } from "../verify/condense.mjs";
import { gateCacheKey, loadGateCache, saveGateCache } from "../core/gate_cache.mjs";
import { registeredInputs } from "../core/registered_corpus.mjs";
import os from "node:os";

/** The modules a quick run starts at once: up to 4, never more than the machine's processors (v1.2.0). */
export const QUICK_PARALLEL = Math.max(1, Math.min(4, (os.availableParallelism?.() ?? os.cpus().length) || 1));

/** The package's use profile: the FOUNDATION's usageProfile ("public-oer" → public), unless given. */
export function profileOf(root, given = null) {
  if (given) return given;
  try { return JSON.parse(fs.readFileSync(path.join(root, "private", "coursewerk", "FOUNDATION.json"), "utf8")).usageProfile === "public-oer" ? "public" : "private"; }
  catch { return "public"; }
}

// The check level (req.level.light-holds; core/check_level.mjs): `level` light or thorough for this run, else the course's
// logged level. The same checks run at both levels; the level decides only what holds Publish.
//
// `cache` (v1.2.0; core/gate_cache.mjs): reuse the result of a run on exactly the same package (every file, the git state and
// the inputs, less the check reports themselves) with the same options and Coursewerk, kept outside the package, so the
// quick check's course wrap-up and the job's export that follows it run the gate once. The level is applied after (the
// findings are the same at both levels).
// `parallel`: modules run at a time (runner.mjs; the result is the same).
export function runGate(root, { checkpoint = "V8", profile = null, inputsDir = null, level = null, cache = false, parallel = null } = {}) {
  profile = profileOf(root, profile);
  const lv = runLevel(root, level);
  inputsDir = registeredInputs(root, inputsDir); // the registered sources (v1.4.0): part of what the cached result was run on
  const key = cache ? gateCacheKey(root, { checkpoint, profile, inputsDir }) : null;
  const hit = key ? loadGateCache(root, key) : null;
  const base = hit || gateBase(root, { checkpoint, profile, inputsDir, parallel });
  if (key && !hit) saveGateCache(root, key, base);
  const { maturities, ...result } = base;
  return { ...atLevel({ ...result, maturityOf: (name) => maturities?.[name] || "stable" }, lv.level), levelSource: lv.source, ...(cache ? { cached: !!hit } : {}) };
}

/** The gate's checks and verdict before the level is applied (what runGate caches). */
function gateBase(root, { checkpoint, profile, inputsDir, parallel }) {
  let registry;
  try { registry = readRegistry(root); } catch (e) { registry = { schemaVersion: 1, modules: [], __readError: e.message }; }
  const run = runCheckpoint({ root, checkpoint, profile, registry, inputsDir, parallel });
  const modules = Object.values(run.wiring.manifests).map((manifest) => ({ manifest }));
  // the settings that decide what is checked are bound to the log (red-team round 5, F2): a lowered or missing spine
  // setting is itself a blocking defect, and the v2 core runs whenever the log shows v2 in force
  const bound = boundConfig(root);
  const core = bound.problems.map((detail) => makeFinding({ module: "skeleton", kind: "setting-lowered", units: [], statusClass: "defect", route: "agent", basis: run.snapshot.id,
    evidence: { type: "rule", rule: "a setting that changes what the gate checks is lowered only through the decision log", file: "private/coursewerk/coursewerk.json", detail } }));
  const approvalProblems = [];
  let mechanical = null, carriedOver = null;
  if (bound.spine === 2) {
    const reader = liveReader(root);
    if (["V1", "V8"].includes(checkpoint)) core.push(...spineCoreFindings(reader, run.snapshot.id));
    if (["V2", "V8"].includes(checkpoint)) core.push(...restatedObjectiveFindings(reader, run.snapshot.id));
    if (checkpoint === "V8") approvalProblems.push(...approvalCoreProblems(root, reader));
    // the blind spine review's "wrong" concerns are the instructor's questions, not only the approval preview's (R3 C4-02)
    if (["V1", "V8"].includes(checkpoint)) core.push(...spineReviewQuestions(root, reader, run.snapshot.id));
    // D48: the spine is not source-checked; detail in it is pointed out to the instructor, with a target in the study guide
    if (["V1", "V8"].includes(checkpoint)) core.push(...spineDetailQuestions(root, reader, run.snapshot.id));
    if (["V2", "V8"].includes(checkpoint)) core.push(...unindexedFindings(root, reader, run.snapshot.id));
    // D42: what would ship unread — an undeclared document, an include of a file no check reads (round 2, C3-04/07)
    if (["V2", "V8"].includes(checkpoint)) core.push(...uncheckedShippedFindings(root, reader, run.snapshot.id));
    // the light check's quick read and the slides' condensation reviews (owner 2026-11-29): advisory questions from their
    // logged records, while the text they read is unchanged (verify/glance.mjs, verify/condense.mjs)
    if (["V2", "V8"].includes(checkpoint)) core.push(...glanceFindings(root, reader, run.snapshot.id), ...condenseFindings(root, reader, run.snapshot.id));
    if (["V4", "V6", "V8"].includes(checkpoint)) core.push(...coreObligations(root, reader, run.snapshot.id));
    // K2: computable content is recomputed — worked expressions and equation balance (red-team round 3, R3-K03)
    // (an instructor's confirmation exempts the unit only at the text confirmed: any edit voids it, R4-K07); what the
    // check could not read is counted in `mechanical` (R4-K01: a skip is reported, never a silent pass)
    if (["V4", "V6", "V8"].includes(checkpoint)) {
      const units = loadUnits(root, reader);
      core.push(...mechanicalFindings(units, run.snapshot.id, { confirmed: loggedInstructorActs(root).confirmedText, contentHashOf: unitHash }));
      mechanical = mechanicalCoverage(units);
    }
    // a unit record (stamps, owed re-verifications, carries, links) edited outside the harness (R1 coherence F6)
    if (["V2", "V4", "V6", "V8"].includes(checkpoint)) core.push(...unitRecordFindings(root, run.snapshot.id));
    // a unit record that does not hold what the log says of it — a carry, a confirmation, a re-verification, a
    // retirement (R6 G3: the log is the truth; obligations are read from the records, so a gap must block)
    if (["V2", "V4", "V6", "V8"].includes(checkpoint)) core.push(...logRecordFindings(root, run.snapshot.id));
    // carried over from earlier Coursewerk (req.gate.carried-over): a unit whose text is still the baseline's owes its
    // links, evidence, absolute reviews and re-verifications as notes, labelled so, never as blocks; any edit ends it
    const carried = applyCarriedOver(root, core, new Map(loadUnits(root, reader).map((u) => [u.id, unitHash(u.text)])), run.snapshot.id, { reader });
    core.splice(0, core.length, ...carried.findings);
    carriedOver = carried.carried;
  }
  const findings = [...run.findings, ...core, ...logFindings(root, run.snapshot.id)];
  const maturityOf = (name) => run.wiring.ran.find((r) => r.name === name)?.maturity || "stable";
  const gate = evaluateGate({ findings, maturityOf, approvalProblems });
  const wiring = buildWiringReport([{ ...run, findings }], { modules, registry });
  const maturities = Object.fromEntries(run.wiring.ran.map((r) => [r.name, r.maturity || "stable"]));
  return { checkpoint, profile, basis: run.snapshot.id, findings, approvalProblems, gate, wiring, mechanical, carriedOver, maturities };
}
