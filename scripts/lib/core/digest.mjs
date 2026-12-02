// The checkpoint digest (M4) and the instructor's answers (redesign P8; skeleton §3; D8, D14).
// The digest brings the instructor only questions routed to the digest — clustered by root cause, ranked, capped per
// batch (default 10). Overflow is deferred, never dropped: deferred clusters go first next time, and their count is
// shown. The corrections the agent made since the last checkpoint sit OUTSIDE the budget, as revertible diffs.
// Agent-routed findings are the agent's own work and appear only as a progress summary; interrupts (M5) are listed
// apart, since they cannot wait.
// An answer is recorded against the finding's id and BASIS (the finding and the current content of its units); the
// same question on unchanged content is never asked again (req.answers.persist).
import fs from "node:fs";
import { sha256, canonicalJson } from "../records/canonical.mjs";
import { appendLogRecord, parseLog, readLogText, verifyLog } from "../records/log.mjs";
import { recordFile } from "../records/paths.mjs";
import { chapterOfFinding } from "./workflow.mjs";
import { confirmUnits } from "./obligations.mjs";
import { adoptInstructorText, claimAuthorship } from "./units_index.mjs";
import { linkOverruleItems } from "../verify/alignment.mjs";
import { hasVisibleWords } from "../records/words.mjs";

export const DEFAULT_CAP = 10;
const STATE = "private/coursewerk/digest/state.json";

/** The basis a question is answered against: the finding, and the current content of the units it names. */
export const basisOf = (f, unitHash) => f.evidence?.claimKey ? sha256(canonicalJson(["claim", f.evidence.claimKey])) : sha256(canonicalJson([f.id, (f.units || []).map((u) => unitHash.get(u) || null)]));
/** What an answer binds to: a disputed claim by its claim key (D40), anything else by the finding. */
export const answerKeyOf = (f) => (f.evidence?.claimKey ? `claim:${f.evidence.claimKey}` : f.id);
/** Is this finding answered? By its key and basis; answers recorded before D40 still count by finding id and unit basis. */
export const isAnswered = (answered, f, unitHash) => answered.has(`${answerKeyOf(f)}|${basisOf(f, unitHash)}`) || answered.has(`${f.id}|${sha256(canonicalJson([f.id, (f.units || []).map((u) => unitHash.get(u) || null)]))}`);

/** Root cause: the same check, raising the same thing (unit ids, numbers and quotes folded away). */
export function rootCause(f) {
  const what = String(f.evidence?.rule || f.evidence?.what || f.evidence?.note || f.evidence?.problem || "")
    .replace(/u-[a-z0-9-]+/g, "<unit>").replace(/"[^"]*"|“[^”]*”/g, "<quote>").replace(/\d+(?:\.\d+)?/g, "<n>").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${f.module}|${f.kind}|${what}`;
}

/** The digest clusters left for next time (they go first): [key]. */
export const deferredKeys = (root) => [...(readState(root).deferred || [])];
function readState(root) { try { return JSON.parse(fs.readFileSync(recordFile(root, STATE), "utf8")); } catch { return { deferred: [], deliveries: 0 }; } }

export function answeredBases(root) {
  const text = readLogText(root);
  const out = new Map();
  if (verifyLog(text).length) return out;
  const records = parseLog(text), { answering } = takenUpOf(records);
  // words the instructor answered in through Alembic ("said: …") answer the question only once the agent has recorded
  // what it did with THAT answer (D-133 audit rounds 4, 6): until then the finding stays open, owed to the agent
  for (const r of records) if (r.type === "answer" && r.party?.role === "instructor") for (const a of r.payload?.answers || []) if (!LATER.test(a.choice) && (!SAID.test(a.choice) || answering.has(r.seq))) out.set(`${a.finding}|${a.basis}`, { choice: a.choice, seq: r.seq });
  return out;
}
/** An answer in the instructor's own words, through Alembic (alembic_needs.mjs): never a yes to anything. */
export const SAID = /^said: /;
/**
 * What the agent has taken up, per said ANSWER (its log seq; round 6, MEDIUM-3, LOW-5): `taken` — every answer taken up;
 * `answering` — those whose taking-up answers the question (a question that confirms, claims or adopts is answered only by
 * the instructor's choice: words taken up on it leave it to be asked again, round 5). A taken-up record of rounds 4–5
 * named finding|basis keys: it takes up the said answers with those keys logged before it.
 */
function takenUpOf(records) {
  const taken = new Set(), answering = new Set();
  const said = records.filter((r) => r.type === "answer" && r.party?.role === "instructor" && (r.payload?.answers || []).some((a) => SAID.test(a.choice)));
  const marks = hostMarkers(records);
  for (const t of records.filter((r) => r.type === "revision" && r.party?.role === "agent" && r.payload?.event === "said-taken-up")) {
    const old = !Array.isArray(t.payload.answers);
    const seqs = !old ? t.payload.answers
      : said.filter((r) => r.seq < t.seq && r.payload.answers.some((a) => SAID.test(a.choice) && (t.payload.keys || []).includes(`${a.finding}|${a.basis}`))).map((r) => r.seq);
    for (const q of seqs) {
      // a round-4 record carried no `binding` flag: its kind is read from the answer's marker (round 7, LOW-5); an
      // unknown kind is taken as binding (fail-safe: asked again rather than closed by words)
      const binding = t.payload.binding ?? (old ? (() => { const k = markerOf(marks, q)?.payload.kind; return !k || BINDING_KINDS.has(k); })() : false);
      taken.add(q); if (!binding) answering.add(q);
    }
  }
  return { taken, answering };
}
/** Alembic's host-answer markers (alembic_needs.mjs), and the one that follows an answer record: the marker naming it
 *  (`owes`), else the first said marker after it. */
const hostMarkers = (records) => records.filter((r) => r.type === "contact" && r.party?.role === "harness" && r.payload?.moment === "host-answer");
const markerOf = (marks, seq) => marks.find((m) => m.payload.owes === seq) || marks.find((m) => m.seq > seq && m.payload.outcome === "said");
/**
 * What the agent owes the instructor, one entry per answer: seq → { words, instructorWords, seq, entry, keys }. An answer in
 * words ("said: …"), and an answer Alembic marked as work for the agent (a host-answer marker `owes: <seq>`: "Apply the
 * suggestion" where no Coursewerk reader does the work, "Change it" on a disputed fact, an answer to an interrupt or to the
 * agent's own question; round 7) — each until the agent records taking it up.
 */
export function saidOwed(root) {
  const text = readLogText(root), out = new Map();
  if (verifyLog(text).length) return out;
  const records = parseLog(text), { taken } = takenUpOf(records);
  const owes = new Set(hostMarkers(records).map((m) => m.payload.owes).filter((x) => Number.isInteger(x)));
  for (const r of records) if (r.type === "answer" && r.party?.role === "instructor" && !taken.has(r.seq)) for (const a of r.payload?.answers || []) {
    if (!SAID.test(a.choice) && !owes.has(r.seq)) continue;
    const o = out.get(r.seq) || { words: String(a.choice).replace(SAID, ""), instructorWords: r.payload.instructorWords ?? null, seq: r.seq, entry: a.entry ?? null, keys: [] };
    o.keys.push(`${a.finding}|${a.basis}`); out.set(r.seq, o);
  }
  return out;
}
/** "Later" is a deferral by the instructor, not an answer: the entry stays open and comes back first, marked as owed. */
const LATER = /^\s*later\b/i;
function laterKeys(root) {
  const text = readLogText(root), out = new Set();
  if (verifyLog(text).length) return out;
  for (const r of parseLog(text)) if (r.type === "answer" && r.party?.role === "instructor") for (const a of r.payload?.answers || []) if (LATER.test(a.choice) && a.entry) out.add(a.entry);
  return out;
}

/**
 * Build the digest from a gate run.
 * @param findings       gateResult.findings
 * @param unitInfo       Map(unit id → { deliverable, contentHash })
 */
export function buildDigest(root, findings, unitInfo, { cap = DEFAULT_CAP, corrections = [] } = {}) {
  const deliverable = new Map([...unitInfo].map(([k, v]) => [k, v.deliverable])), hash = new Map([...unitInfo].map(([k, v]) => [k, v.contentHash]));
  const answered = answeredBases(root);
  const isOpen = (f) => !["resolved", "answered"].includes(f.status) && !isAnswered(answered, f, hash);
  // a question the instructor answered in words is the agent's until it records what it did: not asked again meanwhile
  const owedKeys = new Set([...saidOwed(root).values()].flatMap((o) => o.keys)), owedFor = (f) => owedKeys.has(`${answerKeyOf(f)}|${basisOf(f, hash)}`);
  const asked = findings.filter((f) => f.statusClass === "question" && f.route === "digest" && isOpen(f) && !owedFor(f));
  const interrupts = findings.filter((f) => f.route === "interrupt" && isOpen(f));
  const clusters = new Map();
  for (const f of asked) {
    const k = rootCause(f);
    const c = clusters.get(k) || { key: k, module: f.module, kind: f.kind, findings: [], units: new Set(), chapters: new Set() };
    c.findings.push(f); for (const u of f.units || []) c.units.add(u);
    const ch = chapterOfFinding(f, deliverable); for (const x of [].concat(ch || "package")) c.chapters.add(x);
    clusters.set(k, c);
  }
  const later = laterKeys(root), prev = new Set([...(readState(root).deferred || []), ...later]);
  // a Later on one finding of a cluster handed in finding by finding (alembic_needs.mjs splitEntry: key#finding id) defers
  // that finding: its cluster goes first, and it is marked (audit round 9, LOW-2)
  const laterOf = (c) => c.findings.filter((f) => later.has(`${c.key}#${f.id}`)).map((f) => f.id);
  const owedBefore = (c) => prev.has(c.key) || laterOf(c).length > 0;
  const ranked = [...clusters.values()].sort((a, b) =>
    (owedBefore(b) - owedBefore(a)) || (b.findings.length - a.findings.length) || (b.units.size - a.units.size) || a.key.localeCompare(b.key));
  const shown = ranked.slice(0, cap), deferred = ranked.slice(cap);
  const entry = (c) => ({
    key: c.key, module: c.module, kind: c.kind, count: c.findings.length, chapters: [...c.chapters].sort(), units: [...c.units].sort(),
    question: c.findings[0].evidence?.note || c.findings[0].evidence?.what || c.findings[0].evidence?.rule || c.kind,
    evidence: c.findings[0].evidence, deferredBefore: owedBefore(c),
    // what the instructor deferred with Later (the cluster, or some of its findings), apart from the digest's overflow
    // a Later on every finding the cluster still holds (it shrank since) is a Later on the cluster (round 10, L-5)
    ...(later.has(c.key) || (laterOf(c).length && laterOf(c).length === c.findings.length) ? { laterBefore: true } : {}), ...(laterOf(c).length ? { laterFindings: laterOf(c) } : {}),
    // a recommendation always shows where it came from: the check, or a concern's own suggested revision
    recommendation: c.findings[0].recommendation ?? (c.findings[0].evidence?.suggestion ? `revise: ${c.findings[0].evidence.suggestion}` : null),
    recommendedBy: c.findings[0].recommendation != null ? "check" : c.findings[0].evidence?.suggestion ? "reviewer" : null,
    findings: c.findings.map((f) => f.id), bases: c.findings.map((f) => ({ finding: answerKeyOf(f), basis: basisOf(f, hash), ...(f.evidence?.claimKey ? { claimKey: f.evidence.claimKey, ...(f.evidence.claimText ? { claimText: f.evidence.claimText, units: f.units } : {}) } : {}) })), // answered at the basis shown
  });
  const agentOpen = findings.filter((f) => f.route === "agent" && isOpen(f));
  const by = (list) => list.reduce((a, f) => ((a[f.kind] = (a[f.kind] || 0) + 1), a), {});
  return {
    entries: shown.map(entry), deferred: { count: deferred.length, findings: deferred.reduce((n, c) => n + c.findings.length, 0), keys: deferred.map((c) => c.key) },
    interrupts: interrupts.map((f) => ({ id: f.id, kind: f.kind, reason: f.interruptReason, evidence: f.evidence })),
    corrections, // outside the budget
    progress: { agentOpen: by(agentOpen), blocking: by(findings.filter((f) => ["defect", "obligation"].includes(f.statusClass) && isOpen(f))), questionsOpen: asked.length, answered: answered.size },
  };
}

/** Deliver a digest: remember what was deferred (it goes first next time), and log the checkpoint. */
export function deliverDigest(root, digest, party) {
  const st = readState(root);
  fs.mkdirSync(recordFile(root, "private/coursewerk/digest"), { recursive: true });
  fs.writeFileSync(recordFile(root, STATE), JSON.stringify({ deferred: digest.deferred.keys, deliveries: (st.deliveries || 0) + 1, at: new Date().toISOString() }, null, 2) + "\n");
  return appendLogRecord(root, { type: "checkpoint", party, payload: { moment: "M4", shown: digest.entries.map((e) => e.key), deferred: digest.deferred.count, corrections: digest.corrections.map((c) => c.id), progress: digest.progress } });
}

/**
 * The instructor answers digest entries (by key), or accepts every recommendation in one action.
 * Each answer binds every finding of the entry at the basis it was shown at.
 */
/** The agent attaches its own recommendation to a digest entry, before the instructor sees it; it is shown as the agent's. */
export function recommendDigest(digest, n, text, party) {
  if (party?.role !== "agent") throw new Error("a recommendation is the agent's proposal");
  const e = digest.entries[n - 1];
  if (!e) throw new Error(`no entry ${n} in this digest`);
  if (!String(text || "").trim()) throw new Error("say what you recommend");
  e.recommendation = String(text).trim(); e.recommendedBy = `agent (${party.model})`;
  return e;
}

/** Answers that settle an obligation as well as a question record the instructor's confirmation too. */
const CONFIRMS = { "exercise-data-confirm": { re: /^\s*confirm/i, what: "fact" }, "answer-still-correct": { re: /^\s*still correct/i, what: "still-correct" },
  "fact-disputed": { re: /^\s*keep/i, what: "fact" }, // sources disagree: "keep as written" is the instructor's confirmation
  "confirmation-stale": { re: /^\s*confirm/i, what: "fact" } }; // a confirmation of other text (R6-K04): confirmed again as it reads now
const ADOPTS = { "instructor-edit-unasked": /^\s*keep/i };
const CLAIMS = { "unit-unknown-authorship": /^\s*accept as mine/i }; // an "accept as mine" answer records the instructor's authorship
/** The kinds whose answer confirms, adopts or claims what units hold — the acts a binding guard must precede
 *  (alembic_needs.mjs bindingGuard). Derived from the lists above, so a new binding kind is guarded by construction. */
export const BINDING_KINDS = Object.freeze(new Set([...Object.keys(CONFIRMS), ...Object.keys(ADOPTS), ...Object.keys(CLAIMS)]));

/**
 * `overrules`: [{ unit, links: [node id] }] — the instructor overrules a blind link review's standing "no" or "passing"
 * for those links (D49, operator 2026-10-12): the agent brings the adverse verdict (MS9 link-doubtful, or the reviewed
 * objective-uncovered) to the digest, and the instructor's answer, quoting their words, is logged in the same answer
 * record, bound to each unit's reader-view text (alignment.mjs linkOverrules). It may be the whole answer.
 */
export function answerDigest(root, digest, { answers = {}, acceptAll = false, instructorWords, reader = null, overrules = [] }, party) {
  if (party?.role !== "instructor") throw new Error("only the instructor answers a question; the agent never answers one on the instructor's behalf");
  if (!hasVisibleWords(instructorWords)) throw new Error("an answer quotes the instructor's words");
  const unknown = Object.keys(answers).filter((k) => !digest.entries.some((e) => e.key === k));
  if (unknown.length) throw new Error(`not in this digest: ${unknown.join(", ")}`);
  const recorded = [];
  for (const e of digest.entries) {
    const choice = e.key in answers ? answers[e.key] : acceptAll && e.recommendation != null ? e.recommendation : undefined;
    if (choice !== undefined) for (const b of e.bases) recorded.push({ ...b, choice: String(choice), entry: e.key });
  }
  if ((overrules || []).length && !reader) throw new Error("an overrule of a link verdict reads the unit's current text: pass the package reader");
  for (const o of overrules || []) for (const item of linkOverruleItems(root, reader, o.unit, o.links ?? [o.link]))
    recorded.push({ finding: `link-overrule:${item.unit}:${item.link}`, basis: item.seenKey, choice: `overrule: ${item.unit} teaches ${item.link} (the review said "${item.was}")`, overrule: item });
  if (!recorded.length) throw new Error("nothing to record: name an entry and a choice, or accept all recommendations, or a link verdict to overrule");
  appendLogRecord(root, { type: "answer", party, payload: { answers: recorded, acceptAll, instructorWords } });
  for (const [kind, rule] of Object.entries(CONFIRMS)) {
    const ids = [...new Set(digest.entries.filter((e) => e.kind === kind && recorded.some((r) => r.entry === e.key && rule.re.test(r.choice))).flatMap((e) => e.units))];
    if (ids.length) {
      if (!reader) throw new Error("this answer confirms units: pass the package reader");
      confirmUnits(root, reader, ids, { what: rule.what, instructorWords }, party);
    }
  }
  for (const [kind, re] of Object.entries(CLAIMS)) {
    const ids = [...new Set(digest.entries.filter((e) => e.kind === kind && recorded.some((r) => r.entry === e.key && re.test(r.choice))).flatMap((e) => e.units))];
    if (ids.length) claimAuthorship(root, { units: ids, instructorWords }, party);
  }
  // "keep" on an unasked edit of their text: the text as it now stands is theirs (red team R6: the register follows)
  for (const [kind, re] of Object.entries(ADOPTS)) {
    const ids = [...new Set(digest.entries.filter((e) => e.kind === kind && recorded.some((r) => r.entry === e.key && re.test(r.choice))).flatMap((e) => e.units))];
    if (ids.length) {
      if (!reader) throw new Error("this answer keeps an edit of the instructor's text: pass the package reader");
      adoptInstructorText(root, reader, ids, { instructorWords }, party);
    }
  }
  return recorded;
}
