// The check level (owner 2026-11-29; design/2026-11-29-light-check-slides-plotly.md §2; req.level.*): a course is checked
// at one of two levels.
//   thorough  the gate as it always was: every defect and obligation from a stable module or the skeleton holds Publish.
//   light     "publishable now": the same checks run and report, but only the record's integrity holds (below). The
//             confidence obligations (evidence, absolutes, re-verification, link and framing reviews) are computed and
//             shown as counts "owed for the thorough check" — suspended, never waived: nothing is recorded as cleared, so
//             switching back to thorough sees every one of them. Organization and quality findings are advisory, and a
//             chapter may publish without its plan's approval (Q6).
// Copyright findings (ms14-copyright) are questions at both levels: a warning, never a gate (owner 2026-11-29).
//
// The level is a course setting the instructor sets in their words (`coursewerk.mjs check-level`, a logged steering act).
// It is bound to the log like every setting that changes what is checked (records/config.mjs, red-team round 5, F2):
// the file's `checkLevel` only mirrors the latest logged act. Without an act:
//   - a course whose decision log was started by this Coursewerk (its first record is the harness's new-course record,
//     written by site_import.mjs for a new Alembic course and by init_output_git.mjs for a new local one) is light (Q3);
//   - every other course — one that already has a history, or no log at all — is thorough: nothing it relied on may
//     silently weaken (Q3).
import { appendLogRecord, parseLog, readLogText, verifyLog } from "../records/log.mjs";
import { hasVisibleWords } from "../records/words.mjs";
import { readConfig, writeConfig } from "../records/config.mjs";

export const CHECK_LEVELS = Object.freeze(["light", "thorough"]);
export const NEW_COURSE_EVENT = "new-course";

const records = (logText) => (verifyLog(logText).length ? [] : parseLog(logText));

/** The instructor's latest logged check-level act, or null. */
export function loggedCheckLevel(logText) {
  const r = records(logText).filter((x) => x.type === "steering" && x.party?.role === "instructor" && x.payload?.event === "check-level" && CHECK_LEVELS.includes(x.payload?.level)).at(-1);
  return r ? { level: r.payload.level, seq: r.seq, words: r.payload.instructorWords ?? null } : null;
}

/** Was the log started by this Coursewerk for a new course (its first record the harness's new-course record)? */
export function startedAsNewCourse(logText) {
  const first = records(logText)[0];
  return !!first && first.type === "intake" && first.party?.role === "harness" && first.payload?.event === NEW_COURSE_EVENT;
}

/** The course's check level: { level, source } — source "instructor" (with seq), "new-course default" or "default". */
export function courseCheckLevel(root, logText = readLogText(root)) {
  const act = loggedCheckLevel(logText);
  if (act) return { level: act.level, source: "instructor", seq: act.seq };
  if (startedAsNewCourse(logText)) return { level: "light", source: "new-course default" };
  return { level: "thorough", source: "default" };
}

/** The level one run checks at: the run's own `--level` when given, else the course's. */
export function runLevel(root, given = null) {
  if (given != null) {
    if (!CHECK_LEVELS.includes(given)) throw new Error(`the check level is light or thorough, not ${given}`);
    return { level: given, source: "this run" };
  }
  return courseCheckLevel(root);
}

/**
 * Mark a course as new (Q3): the first record of an EMPTY decision log, written by the harness when Coursewerk starts a
 * course's log (site_import.mjs for a new Alembic course, init_output_git.mjs for a new local one). A log that already
 * holds a record is never touched. Returns the record, or null when the log was not empty.
 */
export function markNewCourse(root, { coursewerk = null } = {}) {
  const text = readLogText(root);
  if (String(text || "").trim()) return null;
  return appendLogRecord(root, { type: "intake", party: { role: "harness", name: "coursewerk" }, payload: { event: NEW_COURSE_EVENT, checkLevel: "light", ...(coursewerk ? { coursewerk } : {}) } });
}

/** The instructor sets the course's check level, in their words (`coursewerk.mjs check-level`). */
export function setCheckLevel(root, { level, instructorWords }, party) {
  if (party?.role !== "instructor") throw new Error("the check level is the instructor's setting");
  if (!CHECK_LEVELS.includes(level)) throw new Error("the check level is light or thorough");
  if (!hasVisibleWords(instructorWords)) throw new Error("setting the check level quotes the instructor's words");
  const r = appendLogRecord(root, { type: "steering", party, payload: { event: "check-level", level, instructorWords } });
  try { writeConfig(root, { ...readConfig(root), checkLevel: level }); } catch { /* the log is the setting; the file only mirrors it */ }
  return r;
}

// ---- what holds at the light level --------------------------------------------------------------------------------
/** The record's integrity: the only findings that still hold Publish at the light level. A publish decision is written
 *  into the decision log, so a log, a record or a check the harness cannot trust holds it at either level. */
export const INTEGRITY_KINDS = Object.freeze(new Set([
  "log-broken", "log-unverifiable", "setting-lowered", "module-wrote-package", "package-changed-during-run", "registry-invalid",
  "standard-module-dropped", "unlogged-promotion", "unlogged-demotion", "module-missing", "module-invalid", "module-failed",
  "unit-record-altered", "unit-record-behind-log", "carry-over-baseline-changed",
  "dispatch-unlogged", "dispatch-record-missing", "evidence-unsupported",
]));
/** Advisory notes for the agent (organization, style, quick quality; owner 2026-11-29): its own work, listed by the gate,
 *  never a question raised to the instructor at publish. */
export const ADVISORY_KINDS = Object.freeze(new Set([
  "org-block-id-missing", "org-block-id-duplicate", "org-asset-place", "q-empty-page", "q-placeholder", "q-starter-unchanged",
  "slide-style", "slide-style-deck", "slide-provenance-missing", "slide-graphic-unmatched", "slide-number-unsourced",
  "slide-condensation", "slide-source-changed", "rights-attribution-stale", "rights-remote-media", "rights-asset-conflict",
]));
/** The confidence obligations the light level suspends, by what the thorough check owes (the report's counts). */
export const OWED_FOR_THOROUGH = Object.freeze({
  "evidence-missing": "evidence", "absolute-unreviewed": "absolutes", reverify: "reverify", "carried-unverified": "reverify",
  "version-carry-owed": "reverify", "link-review-owed": "linkReviews", "framing-review-owed": "framingReviews",
});

/**
 * A gate result at a level. Thorough: unchanged. Light: `gate.blocking` keeps only the integrity findings, the approval
 * problems hold nothing, and `light` says what was set aside — { suspended: { evidence, absolutes, … } (counted in units),
 * advisory: [finding] (every other defect and obligation, now the agent's to fix, not a hold) }. Nothing is changed in
 * the findings themselves: they are the same findings at both levels.
 */
export function atLevel(result, level) {
  if (level !== "light") return { ...result, level: level || "thorough" };
  const hold = result.gate.blocking.filter((f) => INTEGRITY_KINDS.has(f.kind));
  const set = result.gate.blocking.filter((f) => !INTEGRITY_KINDS.has(f.kind));
  const suspended = {}, advisory = [];
  for (const f of set) {
    const k = OWED_FOR_THOROUGH[f.kind];
    if (k) suspended[k] = (suspended[k] || 0) + Math.max(1, (f.units || []).length);
    else advisory.push(f);
  }
  return { ...result, level: "light", gate: { ...result.gate, blocking: hold, canPublish: hold.length === 0, approvalProblems: [], heldAtThorough: result.gate.blocking.length + result.gate.approvalProblems.length },
    light: { suspended, advisory, approvalProblems: result.gate.approvalProblems } };
}
