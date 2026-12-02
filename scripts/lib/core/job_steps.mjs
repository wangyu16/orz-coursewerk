// The job's routine steps, in process (v1.3.0; owner 2026-12-02: "the agent drives routine plumbing one command per AI
// round-trip"). Measured on testing (a one-chapter Quick check of General Chemistry, v1.2.0): the assistant's own
// preparation took 3 min 18 s and about 30 AI calls, the chapter check itself 67 s. These are the steps of the job's
// instructions (alembic-job/CLAUDE.md, "The steps"), run here one after another exactly as the agent ran them, so a check
// is one command:
//   get      `alembic pull work`; the import (site_import.mjs: the log joined and checked, the records unwrapped, the host
//            record; a new course's log starts, light); `alembic changes` and the answers recorded (alembic_needs.mjs apply)
//   index    the index of everyone's edits (units.mjs index); then, only when there is something to fix, one units session
//            (begin; block ids on every study-guide section, block_ids.mjs --mint; index as the agent) — the mechanical
//            fixes the quick check's instruction asked of the agent; ATTRIBUTION.md regenerated when it is stale
//   finish   the export of the questions (alembic_needs.mjs export), the hand-back (site_handback.mjs), `alembic push work
//            --dry-run`, `alembic push work`, and `alembic handin` only after the push succeeded and only when there are
//            questions — or, when asked not to hand in, the hand-back and the push alone
// The helper is the job's `alembic` (COURSEWERK_ALEMBIC names another: the tests' stub). Nothing here decides anything a
// person must: answers are recorded only as `alembic_needs.mjs apply` records them, and nothing is approved.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { importSite, handbackSite } from "./site_host.mjs";
import { markNewCourse } from "./check_level.mjs";
import { applyChanges, exportNeeds } from "./alembic_needs.mjs";
import { liveReader } from "./package_reader.mjs";
import { beginSession } from "./units_index.mjs";
import { indexAndStamp } from "./obligations.mjs";
import { withIds } from "./block_ids.mjs";
import { renderAttribution } from "../assurance.mjs";

export const CHANGES_FILE = ".alembic-changes.json";
export const NEEDS_OUT = ".alembic-needs.json";
const tail = (s, n = 400) => String(s || "").trim().split("\n").slice(-6).join(" ").slice(-n);

/** Run the job's helper: { ok, status, stdout, stderr, missing }. */
export function helper(args, { env = process.env, timeoutMs = 10 * 60_000, cwd = process.cwd() } = {}) {
  const cmd = env.COURSEWERK_ALEMBIC || "alembic";
  const r = spawnSync(cmd, args, { encoding: "utf8", env, cwd, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  if (r.error?.code === "ENOENT") return { ok: false, status: null, stdout: "", stderr: "", missing: true };
  return { ok: r.status === 0, status: r.status, stdout: r.stdout || "", stderr: r.stderr || "", missing: false, ...(r.error ? { error: r.error.message } : {}) };
}

/** Get the course: pull, import, the instructor's answers. Returns what happened (counts only). Throws on a refusal. */
export function getCourse(work, { env = process.env, coursewerk = null, pull = true } = {}) {
  const out = {};
  if (pull) {
    const r = helper(["pull", work], { env });
    if (r.missing) throw new Error("there is no alembic helper here: this command runs inside an Alembic job (or give --no-pull with a folder already pulled)");
    if (!r.ok) throw new Error(`alembic pull ${work} failed: ${tail(r.stderr || r.stdout)}`);
    out.pulled = true;
  }
  const imp = importSite(work);
  out.imported = { logRecords: imp.log.records, verificationRecords: imp.verification.files };
  if (imp.log.records === 0 && markNewCourse(work, { coursewerk })) out.newCourse = true;
  // the instructor's answers in Alembic's "Needs you" (alembic_needs.mjs apply): recorded in their name and words, each once
  const c = helper(["changes"], { env });
  if (c.ok) {
    let changes = null; try { changes = JSON.parse(c.stdout || "{}"); } catch { changes = null; }
    if (changes) {
      fs.writeFileSync(path.join(work, CHANGES_FILE), JSON.stringify(changes) + "\n");
      const a = applyChanges(work, changes);
      out.answers = { recorded: (a.recorded || []).length, skipped: (a.skipped || []).length, owedToYou: (a.owed || []).length };
    } else out.answers = { error: "alembic changes did not print JSON" };
  } else out.answers = { error: c.missing ? "no alembic helper" : `alembic changes failed: ${tail(c.stderr || c.stdout, 200)}` };
  return out;
}

/** The study guides whose `##` sections lack an FC-02 block id (block_ids.mjs): [rel]. */
export function blockIdsMissing(root) {
  const dir = path.join(root, "study-guide");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => `study-guide/${f}`).sort()
    .filter((rel) => { const t = fs.readFileSync(path.join(root, rel), "utf8"); return withIds(rel, t).text !== t; });
}

/** ATTRIBUTION.md as generate_attribution.mjs writes it, when it differs (null when it is current or there is no record). */
function staleAttribution(root) {
  const prov = path.join(root, "private", "coursewerk", "PROVENANCE.json");
  if (!fs.existsSync(prov)) return null;
  let text; try { text = renderAttribution(JSON.parse(fs.readFileSync(prov, "utf8"))); } catch { return null; }
  const out = path.join(root, "provenance", "coursewerk", "ATTRIBUTION.md");
  return fs.existsSync(out) && fs.readFileSync(out, "utf8") === text ? null : { out, text };
}

/**
 * Index, and the agent's mechanical fixes: the index of everyone's edits; then, only when a study guide lacks block ids,
 * one units session around the minting (begin, mint, index as the agent); ATTRIBUTION.md when stale.
 */
export function indexAndFix(root, { model, fix = true } = {}) {
  const out = {};
  const r = indexAndStamp(root, liveReader(root), { as: null, party: null, initialOrigin: null });
  out.indexed = { units: r.summary?.units ?? null, new: r.summary?.new ?? 0, reworded: r.summary?.reworded ?? 0 };
  if (!fix) return out;
  const missing = blockIdsMissing(root);
  if (missing.length) {
    const agent = { role: "agent", name: "executor", model };
    beginSession(root, liveReader(root), agent, { step: "block ids" });
    let added = 0;
    for (const rel of missing) {
      const file = path.join(root, rel), text = fs.readFileSync(file, "utf8"), w = withIds(rel, text);
      if (w.text !== text) { fs.writeFileSync(file, w.text); added += w.added.length + w.replaced.length; }
    }
    indexAndStamp(root, liveReader(root), { as: "agent", party: agent });
    out.blockIds = { files: missing.length, added };
  }
  const att = staleAttribution(root);
  if (att) { fs.mkdirSync(path.dirname(att.out), { recursive: true }); fs.writeFileSync(att.out, att.text); out.attribution = "regenerated"; }
  // what the index still finds unrecorded (a unit record the index refused to touch, for one) is the gate's to report
  return out;
}

/**
 * Finish the job: export the questions (from `gate`, a gate result or { findings }; the gate runs when it is null), hand
 * back, push, and hand in. `handin: false`: only the hand-back and the push. `scope`: what the export is about (a
 * chapter's check hands in what concerns that chapter; exportNeeds keeps every other cluster's place in the digest's order).
 * Returns { exported, handedBack, pushed, handedIn, questions, waiting, changesetId, problem? } — `problem` when a step
 * refused (nothing after it ran).
 */
export async function finishCourse(work, { model, gate = null, scope = null, handin = true, env = process.env } = {}) {
  const out = { exported: false, handedBack: false, pushed: false, handedIn: false, questions: 0, waiting: 0 };
  const needsFile = path.join(work, NEEDS_OUT);
  if (handin) {
    const changesetId = `cw-${new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 17)}`;
    const r = await exportNeeds(work, { changesetId, model, gate, scope });
    fs.writeFileSync(needsFile, JSON.stringify(r.handin, null, 2) + "\n");
    Object.assign(out, { exported: true, changesetId, questions: r.handin.digest.questions.length, waiting: r.left, counts: r.counts, ...(r.owed.length ? { owedToYou: r.owed.length } : {}) });
  }
  try { handbackSite(work); out.handedBack = true; } catch (e) { return { ...out, problem: `the hand-back refused: ${e.message}` }; }
  const dry = helper(["push", work, "--dry-run"], { env });
  if (!dry.ok) return { ...out, problem: `alembic push --dry-run refused: ${tail(dry.stderr || dry.stdout)}` };
  const push = helper(["push", work], { env, timeoutMs: 12 * 60_000 });
  if (!push.ok) return { ...out, problem: `alembic push failed (the questions were not handed in): ${tail(push.stderr || push.stdout)}` };
  out.pushed = true;
  if (handin && out.questions > 0) {
    const h = helper(["handin", needsFile], { env });
    if (!h.ok) return { ...out, problem: `alembic handin failed: ${tail(h.stderr || h.stdout)}` };
    out.handedIn = true;
  }
  return out;
}
