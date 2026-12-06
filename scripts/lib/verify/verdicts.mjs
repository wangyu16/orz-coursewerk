// The semi-mechanical verdict path and its two follow-ups (redesign P7; D17, D19-A/B/D, Q10).
//   verifySemi       for each semi-mechanical unit without admitted evidence: claims → candidate passages from pinned
//                    texts → blind bundle → verifier → deterministic admission → evidence (only when admitted).
//   verifyKnowledge  knowledge-based units: the blind verifier's concerns are recorded and become QUESTIONS (MS8);
//                    nothing in the package changes (req.knowledge.no-autochange).
//   applyCorrection  the agent's auto-correction of an admitted, uncontested contradiction (req.autocorrect.guard);
//                    instructor text needs two agreeing sources; anything else is a question. Logged with its diff.
//   revertCorrection the instructor reverting a correction after seeing diff and evidence = the double confirmation
//                    (req.revert.double-confirm): the text stands as an authorized divergence, with the note.
import fs from "node:fs";
import { canonicalJson, sha256 } from "../records/canonical.mjs";
import path from "node:path";
import { recordFile } from "../records/paths.mjs";
import { appendLogRecord } from "../records/log.mjs";
import { factHash, questionsOf, referencedUnits } from "../core/dependencies.mjs";
import { unitHash } from "../core/segment.mjs";
import { instructorAuthored, textIds } from "../core/authorship.mjs";
import { packageAncestry } from "../core/units_index.mjs";
import { recheckShown, admitEvidence, evidenceStands, hasAdmittedEvidence, indexAndStamp, leadOf, loadUnits, loggedInstructorActs, needsEvidence, recordLeads, recordedLeads, reviewedAbsolutes, unitDepsHashes } from "../core/obligations.mjs";
import { absoluteBundle, absoluteSentences, absolutesHash, readAbsoluteReview } from "./absolutes.mjs";
import { randomBytes } from "node:crypto";
import { readLogText } from "../records/log.mjs";
import { checkableClaims, claimsHash, claimOf, quantitiesIn, withLead } from "./claims.mjs";
import { admit, sameAtPrecision, supports } from "./admission.mjs";
import { admissiblePin, pinLedger } from "./references.mjs";
import { boundRecord, dispatchLogEntry, knowledgeBundle, mapLimit, readDispatches, readKnowledgeReview, recordDispatch, recordHashOf, selectPassages, semiBundle } from "./dispatch.mjs";

export const CORRECTIONS_DIR = "private/coursewerk/corrections";

// evidence counts for the unit's current facts, lead-in and the instructor's answers (core/obligations.mjs)
const hasAdmitted = (root, u, all) => evidenceStands(root, u, all);
export { leadOf, recordLeads };

/** The log, parsed. */
export function logRecordsOf(text) { return String(text || "").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); }
// A dispatch record counts only if the log names it with the same bundle and answer (round P7-1, B12/B13) and, for
// records logged since redteam round 1, the same whole record (recordHash: C2-03): dispatch.mjs dispatchLogEntry.
export { dispatchLogEntry, boundRecord };
export const dispatchLogged = (record, logRecords) => !!dispatchLogEntry(record, logRecords);
/** The claims a semi record checked, as printed in its prompt. */
export const recordClaimTexts = (record) => { const lines = String(record.bundle?.prompt || "").split("\n"); return lines.slice(lines.indexOf("CLAIMS") + 1, lines.indexOf("PASSAGES")).map((l) => l.match(/^\d+\. (.*)$/)?.[1]).filter(Boolean); };
/** Did this record check exactly the unit's current checkable claims? */
export const checksCurrentClaims = (record, unitText, lead = null) => JSON.stringify(recordClaimTexts(record)) === JSON.stringify(checkableClaims(unitText).map((c) => c.text.replace(/\s+/g, " ")))
  // a record whose lead-in no longer introduces the equation is history; a record without leads (before P11) is not judged on them
  && (!Object.keys(recordLeads(record)).length || Object.values(recordLeads(record)).every((l) => l === String(lead || "").replace(/\s+/g, " ")));
const packageDispatches = (root) => {
  const dir = recordFile(root, "private/coursewerk/verification");
  if (!fs.existsSync(dir)) return [];
  return readDispatches((p) => fs.readFileSync(recordFile(root, p), "utf8"), fs.readdirSync(dir).map((f) => `private/coursewerk/verification/${f}`));
};

/** Evidence the harness writes when a dispatch is admitted. */
/**
 * A disputed claim, as one thing the instructor can answer once (D40, operator 2026-10-03): the unit, the claim's own
 * sentence, and the values in dispute. An edit elsewhere in the unit leaves it — and the instructor's answer — intact.
 */
export const claimKey = (unitId, claimText, conflicts = []) => sha256(canonicalJson([unitId, String(claimText || "").replace(/\s+/g, " ").trim(), conflicts.map((k) => [k.claimed, k.source])]));
/** The claims the instructor kept as written, by claim key (answers "keep …" to a fact-disputed entry). */
export function keptClaims(logRecords) {
  const out = new Set();
  for (const l of logRecords) if (l.type === "answer" && l.party?.role === "instructor") for (const a of l.payload?.answers || []) if (a.claimKey && /^\s*keep/i.test(a.choice)) out.add(a.claimKey);
  return out;
}
/** A dispute the instructor already settled by keeping the claim is not open; if every other claim is supported, the
 *  unit is evidenced — the kept claim by the instructor's answer, the rest by their quotes. A changed sentence is a new
 *  claim and needs its own evidence. */
// `unitIds`: the unit's id, or every id whose text it holds (textIds) — the instructor's answer follows the claim's text
// through a split, a merge or a move (red-team round 5), as it survives an edit elsewhere in the unit (D40)
export function settleKept(admission, unitIds, claims, kept) {
  if (!admission || admission.status !== "disputed" || !kept.size) return admission;
  const ids = [unitIds].flat();
  const keyOf = (c) => claimKey(ids[0], claims.find((x) => x.index === c.claim)?.text, c.conflicts || []);
  const isKept = (c) => ids.some((id) => kept.has(claimKey(id, claims.find((x) => x.index === c.claim)?.text, c.conflicts || [])));
  const ok = admission.perClaim.every((c) => c.status === "supported" || (c.status === "disputed" && isKept(c)));
  return ok ? { ...admission, status: "admitted", kept: admission.perClaim.filter((c) => c.status === "disputed").map((c) => ({ claim: c.claim, claimKey: keyOf(c) })) } : admission;
}

function evidenceFrom(record, admission, texts, unitText) {
  const quotes = admission.perClaim.flatMap((c) => (c.quotes || []).map((q) => ({ ...q, claim: c.claim, textSha256: texts.get(q.source)?.sha256 })));
  // an equation's evidence binds the lead-in it was verified with (red-team round 1, F13)
  const lead = Object.values(recordLeads(record))[0];
  return { type: "quote-verified", source: quotes[0]?.source, quotes, factHash: factHash(unitText), claimsHash: claimsHash(unitText), ...(lead ? { lead } : {}), dispatch: record.dispatch, at: record.at };
}

/**
 * @param texts     Map(id → { text, sha256, ok }) — pinnedTexts(...)
 * @param verifier  async (prompt) → { mode, raw, model, costUsd }
 * @param only      optional list of unit ids
 */
/** The pinned texts that may be evidence (round 7, I16): declared sources, and retrieved references inside a destination
 *  the instructor declares — by the declared list, never by the pin's own claim. */
export const admissibleTexts = (root, texts) => { const ledger = pinLedger(readLogText(root)); return new Map([...(texts || new Map())].filter(([k, v]) => admissiblePin(k, v, ledger))); };
// `concurrency` and `stopAt` (v1.3.0, the thorough check one chapter at a time; req.thorough.reuse): the review tools below
// can send a few calls at a time (default one, as before) and start no call after `stopAt` (a unit not started is simply
// not reviewed: nothing is recorded for it). Each call is its own process and every record is written synchronously when
// its answer arrives, so the records and the log are the same as one at a time, only in arrival order (mapLimit, as the
// quick read and the condensation review since v1.2.0). The results keep the units' order.
const eachUnit = async (units, { concurrency = 1, stopAt = Infinity }, fn) => (await mapLimit(units, concurrency, async (u) => (Date.now() > stopAt ? undefined : fn(u)))).filter(Boolean);
// `recheck` (v1.4.0, req.sources.anchor): units whose standing evidence quotes a registered source at an older version of its
// text (staleRegisteredEvidence) are checked again against the text as it is now; evidence the new check admits replaces
// the stale evidence for the same facts. A check that does not admit leaves it as it was (and ms1 still names it).
export async function verifySemi(root, reader, { texts: given, verifier, only = null, recheck = [], onProgress = () => {}, concurrency = 1, stopAt = Infinity }) {
  const texts = admissibleTexts(root, given);
  const all = loadUnits(root, reader), deps = unitDepsHashes(root, reader);
  const again = new Set(recheck || []);
  const units = all.filter((u) => needsEvidence(u) && (again.has(u.id) || !hasAdmitted(root, u, all)) && (!only || only.includes(u.id)));
  const plain = new Map([...texts].map(([k, v]) => [k, v.text]));
  return eachUnit(units, { concurrency, stopAt }, async (u) => {
    const lead = leadOf(u, all);
    const claims = checkableClaims(u.text).map((c) => withLead(c, lead));
    const passages = selectPassages(claims, texts);
    if (!passages.length) { const r = { unit: u.id, status: "no-candidates" }; onProgress(r); return r; }
    const bundle = semiBundle(claims, passages);
    const answer = await verifier(bundle.prompt);
    const admission = settleKept(admit({ claims, passages, texts: plain, raw: answer.raw, nonce: bundle.nonce }), textIds(u), claims, keptClaims(logRecordsOf(readLogText(root))));
    const record = recordDispatch(root, { kind: "semi", unit: u.id, factHash: factHash(u.text), contentHash: u.locator.contentHash, bundle, passages, texts, answer, admission, claims, deps: deps.get(u.id) });
    if (admission.status === "admitted") admitEvidence(root, reader, u.id, evidenceFrom(record, admission, texts, u.text), again.has(u.id) ? { replace: staleDispatches(u, texts) } : {});
    const r = { unit: u.id, dispatch: record.dispatch, status: admission.status, costUsd: answer.costUsd ?? null, perClaim: admission.perClaim.map((c) => ({ claim: c.claim, status: c.status, reason: c.reason })) };
    onProgress(r);
    return r;
  });
}

/** The quote-verified evidence of a unit that quotes a registered source at another version of its text than the pinned one
 *  now: [dispatch ids]. */
function staleDispatches(u, texts) {
  return (u.evidence || []).filter((e) => e.type === "quote-verified" && (e.quotes || []).some((q) => {
    const t = texts.get(q.source);
    return t?.kind === "registered" && q.textSha256 && q.textSha256 !== t.sha256;
  })).map((e) => e.dispatch).filter(Boolean);
}
/**
 * The units whose evidence quotes a registered source (v1.4.0, req.sources.anchor) at an older version of its text: the
 * file changed (a new pin under the same id), so the facts are checked again against the text as it is now. `texts`:
 * pinnedTexts(...). Returns [unit ids], sorted.
 */
export function staleRegisteredEvidence(root, reader, texts) {
  const registered = new Map([...(texts || new Map())].filter(([, t]) => t.kind === "registered"));
  if (!registered.size) return [];
  return loadUnits(root, reader).filter((u) => needsEvidence(u) && staleDispatches(u, registered).length).map((u) => u.id).sort();
}

/** Re-admit recorded answers under the current admission rules (admission is deterministic: no new dispatch). */
export function readmitRecorded(root, reader, { texts: given }) {
  const texts = admissibleTexts(root, given);
  const plainT = new Map([...texts].filter(([, v]) => v.ok).map(([k, v]) => [k, v.text]));
  const log = logRecordsOf(readLogText(root));
  const out = [];
  for (const r of packageDispatches(root).sort((a, b) => a.at.localeCompare(b.at))) {
    const all = loadUnits(root, reader), u = all.find((x) => x.id === r.unit);
    if (!u || r.kind !== "semi" || !needsEvidence(u) || hasAdmitted(root, u, all)) continue;
    if (!dispatchLogged(r, log) || !checksCurrentClaims(r, u.text, leadOf(u, loadUnits(root, reader)))) continue; // only genuine dispatches of the unit's current claims
    const a = settleKept(rederive(r, plainT), textIds(u), semiClaimsOf(r), keptClaims(log));
    if (a?.status === "admitted") { admitEvidence(root, reader, u.id, { ...evidenceFrom(r, a, texts, u.text), readmitted: new Date().toISOString() }); out.push({ unit: u.id, dispatch: r.dispatch }); }
  }
  if (out.length) appendLogRecord(root, { type: "revision", party: { role: "harness", name: "verify" }, payload: { event: "evidence-readmitted", units: out.map((x) => x.unit), rule: "recorded answers re-derived under the current admission rules" } });
  return out;
}

/** The section a unit belongs to: the text of every unit in the same deliverable section, in order. */
export function sectionContext(units, unit) {
  return units.filter((u) => u.locator.deliverable === unit.locator.deliverable && u.locator.section === unit.locator.section)
    .sort((a, b) => a.locator.ordinal - b.locator.ordinal).map((u) => u.text).join("\n\n");
}

/** Context review of absolute statements (D30): one dispatch per unit, recorded and logged; nothing is edited. */
export async function reviewAbsolutes(root, reader, { verifier, only = null, onProgress = () => {}, concurrency = 1, stopAt = Infinity }) {
  const all = loadUnits(root, reader);
  const done = reviewedAbsolutes(root);
  return eachUnit(all.filter((x) => absoluteSentences(x.text).length && !done.has(`${x.id}|${absolutesHash(x.text)}`) && (!only || only.includes(x.id))), { concurrency, stopAt }, async (u) => {
    const sentences = absoluteSentences(u.text), context = sectionContext(all, u);
    const bundle = absoluteBundle(sentences, context, randomBytes(8).toString("hex"));
    const answer = await verifier(bundle.prompt);
    const review = readAbsoluteReview(answer.raw, bundle.nonce, sentences, context);
    const record = recordDispatch(root, { kind: "absolute", unit: u.id, factHash: factHash(u.text), contentHash: u.locator.contentHash, bundle, answer, admission: { status: review.ok ? "reviewed" : "unscorable", ...(review.ok ? {} : { reason: review.reason }) }, extra: { sentences, context, absolutesHash: absolutesHash(u.text) } });
    const r = { unit: u.id, dispatch: record.dispatch, status: review.ok ? "reviewed" : "unscorable", classes: review.ok ? review.results.map((x) => x.class) : [], costUsd: answer.costUsd ?? null };
    onProgress(r);
    return r;
  });
}

export async function verifyKnowledge(root, reader, { verifier, only = null, onProgress = () => {}, concurrency = 1, stopAt = Infinity }) {
  const all = loadUnits(root, reader), deps = unitDepsHashes(root, reader), movedOf = recheckShown(root, reader);
  // by default the knowledge-based units, teaching and framing alike (audit F4: framing — a chapter logic, a heading —
  // owes no link, but a conceptual claim in it is still read for correctness); a unit NAMED (--units) is reviewed
  // whatever its kind — that is how an answer that owes re-verification is re-read with its question (units.mjs
  // reverify, R1 coherence)
  const units = all.filter((u) => (only ? only.includes(u.id) : u.judgment.includes("knowledge-based")));
  // neighbours in the same section, in order: up to two units before (an answer's question) and one after
  const place = (u) => `${u.locator.deliverable}|${u.locator.section}`;
  const sections = new Map();
  for (const u of all) { if (!sections.has(place(u))) sections.set(place(u), []); sections.get(place(u)).push(u); }
  for (const list of sections.values()) list.sort((a, b) => a.locator.ordinal - b.locator.ordinal);
  return eachUnit(units, { concurrency, stopAt }, async (u) => {
    const list = sections.get(place(u)), i = list.indexOf(u);
    const shown = (x) => (x.label ? `${x.label}: ${x.text}` : x.text);
    const near = [...list.slice(Math.max(0, i - 2), i), list[i + 1]].filter(Boolean);
    // what the passage refers to by number ("Justify the answer to Q3"), resolved as the impact analysis resolves it
    // (dependencies.mjs, R2 F3), plus numbers in the units just before it
    const ownQs = questionsOf(all, u);
    const before = list.slice(Math.max(0, i - 2), i);
    const referenced = [...referencedUnits(all, u, ownQs), ...before.flatMap((x) => referencedUnits(all, { ...x, label: u.label, form: "callout" }, []))]
      .filter((x, k, arr) => x !== u && !near.includes(x) && arr.indexOf(x) === k && !ownQs.includes(x));
    // an answer is always read with the question it answers: the one its label names, else the nearest before it (F13)
    for (const q of [...ownQs].reverse()) if (!near.includes(q) && !referenced.includes(q)) referenced.unshift(q);
    // what moved, for a unit that owes a re-check (R4 F4)
    const moved = (movedOf.get(u.id) || []).map((m) => `${m.what}:\n${m.text}`).join("\n\n");
    const bundle = knowledgeBundle(u.text, undefined, { before: list.slice(Math.max(0, i - 2), i).map(shown).join("\n\n"), after: list[i + 1] ? shown(list[i + 1]) : "", referenced: referenced.map(shown).join("\n\n"), label: u.label || null, moved, headings: [...(u.headings || []), ...(u.credit ? [`credit line: ${u.credit}`] : [])] });
    const answer = await verifier(bundle.prompt);
    const record = recordDispatch(root, { kind: "knowledge", unit: u.id, factHash: factHash(u.text), contentHash: u.locator.contentHash, bundle, answer, deps: deps.get(u.id) });
    const r = { unit: u.id, dispatch: record.dispatch, concerns: knowledgeConcerns(record, u.text).length, costUsd: answer.costUsd ?? null };
    onProgress(r);
    return r;
  });
}

/** The concerns of a knowledge dispatch that point at words the unit actually contains — as written, or as a reader
 *  sees them (rendered math: red-team round 2, R2-K10). An unlocatable concern is not dropped: see
 *  readKnowledgeReview (dispatch.mjs), which MS8 raises as knowledge-unscorable. */
export function knowledgeConcerns(record, unitText) {
  return readKnowledgeReview(record, unitText).concerns;
}

// ---- contradictions and corrections ------------------------------------------------------------------------------
/** Re-derive, for one dispatch record, what it establishes against the pinned texts now. */
export function rederive(record, plainTexts) {
  if (record.kind !== "semi") return null;
  const claims = semiClaimsOf(record);
  return admit({ claims, passages: record.passages, texts: plainTexts, raw: record.answer?.raw, nonce: record.bundle?.nonce });
}
// the claims are re-derived from the unit text the prompt carried, so a record cannot smuggle in easier claims
function semiClaimsOf(record) {
  const leads = recordLeads(record);
  return recordClaimTexts(record).map((t, i) => withLead(claimOf(t, i + 1), leads[i + 1]));
}

/** Was this unit's text written by the instructor? One rule for every consumer (core/authorship.mjs): the sidecar OR
 *  the log says so — a sidecar edit cannot remove it (B16) — for the unit or any unit whose text it holds (R5-K09). */
export { instructorAuthored, textIds } from "../core/authorship.mjs";
const canonicalUrl = (u) => { try { const x = new URL(u); return `${x.hostname}${x.pathname}`.toLowerCase().replace(/\/+$/, ""); } catch { return String(u); } };

// SOURCE INDEPENDENCE IS BY CONTENT (red team R6, R6-K01: the two-source rule counted sources by URL, so one OpenStax page
// pinned again under a trailing-slash URL — same text, same sha256 — was "two agreeing sources"). Sources are counted as
// distinct TEXTS. Two pinned sources are ONE source when any of these holds:
//   - the same bytes (sha256), or the same text once normalized (case, Unicode form, invisible characters, punctuation
//     and whitespace folded): a re-fetch, a print view, a re-encoded copy;
//   - the same address (host + path, trailing slash and query ignored): one page fetched twice is one page;
//   - a NEAR-DUPLICATE (red team R7, R7-K06: the exact-substring window let OpenStax 13.3 re-pinned as its PDF
//     extraction — the equation printed once instead of twice — count as a second source): the passage around a quote
//     (MIRROR_WINDOW characters each side) and the other source are near-identical once normalized — a word 3-shingle
//     measure robust to what extraction changes (a formula printed once or twice, line-break hyphenation, ligatures,
//     page headers and footers, site chrome): the share of the window's shingles found in the other source's text
//     (either way round), or the Jaccard similarity of the two quotes' windows, is at least NEAR_DUPLICATE.
//     Calibrated on the pinned inputs (77 real texts: the red-team references and the C2 corpus; 3,151 window pairs of
//     DIFFERENT pages that state the same value): the highest is 0.37 (two Wikipedia articles that share passages,
//     "Temperature" and "Thermodynamic temperature"); the same page re-pinned through those extraction differences
//     scores 0.94 at the lowest. NEAR_DUPLICATE sits between, with margin both ways.
// The address is never enough to make two sources distinct, and never needed to make them one.
const MIRROR_WINDOW = 300;
export const NEAR_DUPLICATE = 0.6;
export const normalizedSourceText = (t) => String(t ?? "").replace(/(\p{L})-[ \t]*\r?\n[ \t]*(\p{L})/gu, "$1$2").normalize("NFKC").replace(/[\u00AD\u180E\u200B-\u200F\u2060-\u2064\uFEFF]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const SHINGLE = 3;
/** The word 3-shingles of a normalized text (a text of fewer words is one shingle). */
export const shingles = (norm) => { const ws = String(norm || "").split(" ").filter(Boolean), out = new Set(); for (let i = 0; i + SHINGLE <= ws.length; i++) out.add(ws.slice(i, i + SHINGLE).join(" ")); if (!out.size && ws.length) out.add(ws.join(" ")); return out; };
const containment = (a, b) => { if (!a.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / a.size; };
const jaccard = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };
/** How near-identical two sources are around their quotes (0–1): the best of window-in-text containment either way and
 *  window-to-window Jaccard. */
export function sourceSimilarity(winsX, winsY, textX, textY) {
  let best = 0;
  for (const w of winsX) best = Math.max(best, containment(w, textY));
  for (const w of winsY) best = Math.max(best, containment(w, textX));
  for (const a of winsX) for (const b of winsY) best = Math.max(best, jaccard(a, b));
  return best;
}
/** The number of independent texts among the sources of these quotes (union of the "one source" relations above). */
export function independentSources(quotes, plainTexts, meta = new Map()) {
  const srcs = [...new Set((quotes || []).map((q) => q.source))];
  const norm = new Map(srcs.map((s) => [s, normalizedSourceText(plainTexts.get(s) ?? "")]));
  const windows = new Map(srcs.map((s) => [s, (quotes || []).filter((q) => q.source === s).map((q) => {
    const t = String(plainTexts.get(s) ?? ""), [a, b] = Array.isArray(q.span) ? q.span : [0, t.length];
    return normalizedSourceText(t.slice(Math.max(0, a - MIRROR_WINDOW), b + MIRROR_WINDOW));
  }).filter(Boolean)]));
  const full = new Map(srcs.map((s) => [s, shingles(norm.get(s))]));
  const winSh = new Map(srcs.map((s) => [s, windows.get(s).map(shingles)]));
  const parent = new Map(srcs.map((s) => [s, s]));
  const find = (s) => (parent.get(s) === s ? s : find(parent.get(s)));
  const one = (x, y) => {
    const mx = meta.get(x), my = meta.get(y);
    if (mx?.sha256 && mx.sha256 === my?.sha256) return true;
    if (norm.get(x) && norm.get(x) === norm.get(y)) return true;
    if (mx?.url && my?.url && canonicalUrl(mx.url) === canonicalUrl(my.url)) return true;
    if (windows.get(x).some((w) => norm.get(y).includes(w)) || windows.get(y).some((w) => norm.get(x).includes(w))) return true;
    return sourceSimilarity(winSh.get(x), winSh.get(y), full.get(x), full.get(y)) >= NEAR_DUPLICATE;
  };
  for (let i = 0; i < srcs.length; i++) for (let j = i + 1; j < srcs.length; j++) if (one(srcs[i], srcs[j])) parent.set(find(srcs[i]), find(srcs[j]));
  return new Set(srcs.map(find)).size;
}

/** Can the agent correct this unit without asking? Returns { ok, reason, plan }. */
export function correctionGuard({ unit, lead = null, records, plainTexts: allTexts, meta = new Map(), logRecords = [], ancestry = null }) {
  // only a text that may be evidence can move a value: a retrieved reference counts only inside a destination the
  // instructor declares, by the declared list, never by the pin's own claim (red team round 7, I16)
  const ledger = pinLedger(logRecords);
  const plainTexts = new Map([...(allTexts || new Map())].filter(([id]) => admissiblePin(id, meta.get(id), ledger)));
  const fh = factHash(unit.text);
  if ((unit.evidence || []).some((e) => e.type === "authorized-divergence" && e.factHash === fh)) return { ok: false, reason: "the instructor kept this text as an authorized divergence" };
  if (hasAdmittedEvidence(unit, { confirmed: new Map(), diverged: new Map() }, { lead, recordedLead: (e) => Object.values(recordLeads(records.find((r) => r.dispatch === e.dispatch) || {}))[0] ?? null }) || (unit.evidence || []).some((e) => e.type === "instructor-confirmation" && e.factHash === fh)) return { ok: false, reason: "contested: evidence or a confirmation stands for the unit as it is" };
  // read through what the log binds (round 3, R3-K05): a legacy record's factHash is unbound, its claims are not
  const mine = records.filter((r) => { const b = r.kind === "semi" && boundRecord(r, logRecords); return b && b.unit === unit.id && (!b.hashed || b.factHash === fh) && checksCurrentClaims(r, unit.text, lead); }).map((r) => ({ r, a: rederive(r, plainTexts) }));
  if (mine.some(({ a }) => a?.status === "disputed")) return { ok: false, reason: "contested: a verification disputes the unit's value" };
  const supportedQuotes = mine.flatMap(({ a }) => (a?.perClaim || []).filter((c) => c.status === "supported").flatMap((c) => c.quotes.map((q) => q.quote)));
  const hits = mine.flatMap(({ r, a }) => (a?.perClaim || []).filter((c) => c.status === "contradicted").map((c) => ({ r, c })));
  if (!hits.length) return { ok: false, reason: "no admitted contradiction for the unit's current facts" };
  // one target value per claimed quantity, agreed by every contradiction
  const targets = new Map();
  for (const { c } of hits) for (const k of c.conflicts.filter((x) => x.dimension === "quantity")) {
    const prev = targets.get(k.claimed);
    if (prev && prev.sourceValue !== k.sourceValue) return { ok: false, reason: `sources disagree on the value for ${k.claimed}` };
    targets.set(k.claimed, { ...k, quotes: [...(prev?.quotes || []), ...c.quotes], sources: new Set([...(prev?.sources || []), ...c.quotes.map((q) => q.source)]) });
  }
  for (const [claimed] of targets) {
    const q = quantitiesIn(unit.text).find((x) => x.raw === claimed);
    if (q && supportedQuotes.some((t) => quantitiesIn(t).some((s) => sameAtPrecision(q, s)))) return { ok: false, reason: `contested: another verification supports ${claimed}` };
  }
  if (instructorAuthored(unit, logRecords, ancestry))
    for (const [claimed, t] of targets) { const n = independentSources(t.quotes, plainTexts, meta); if (n < 2) return { ok: false, reason: `instructor text: ${claimed} needs two agreeing sources (has ${n}) — sources are counted as distinct texts` }; }
  // the edit itself must be unambiguous: each claimed number occurs once in the unit
  const edits = [];
  for (const [claimed, t] of targets) {
    const q = quantitiesIn(unit.text).find((x) => x.raw === claimed);
    const num = (String(claimed).match(/^-?(\d[\d,]*(?:\.\d+)?)(?![\de])/) || [])[1];
    if (!q || !num) return { ok: false, reason: `${claimed} is not a single, unambiguous number in the unit` };
    // a sign carried by a verb (red-team round 4, R4-K13): "63.7 kJ of heat is released" states −63.7 kJ. The verb
    // keeps the sign, so the number is written as a magnitude ("92.2 kJ … released"), a sign written beside it goes
    // with the old number, and a source of the opposite sign is a question: the verb, not the number, would be wrong
    if (q.verbSign) {
      if (Math.sign(t.sourceValue) !== q.verbSign) return { ok: false, reason: `${claimed}: the sign is carried by the verb ("${q.verbSign < 0 ? "released" : "absorbed"}") and the source states the opposite: a question for the instructor` };
      const re = new RegExp(`(?<![\\d.,])((?:(?:${SIGN_WORD_NEG}|${SIGN_WORD_POS}|${MINUS_FORMS}|\\+|&plus;|\\{[-−+]\\})\\s*(?:\\\\[,;:! ]\\s*)*)?)${num.replace(/[.]/g, "\\.")}(?![\\d])`, "g");
      const at = [...unit.text.matchAll(re)];
      if (at.length !== 1) return { ok: false, reason: `${claimed} is not a single, unambiguous number in the unit` };
      const decimals = (num.split(".")[1] || "").length;
      edits.push({ index: at[0].index, length: at[0][0].length, replacement: Math.abs(t.sourceValue).toFixed(Math.max(decimals, decimalsOf(t.source))), claimed, source: t.source, sources: [...t.sources], unit: q.unit, value: t.sourceValue });
      continue;
    }
    // the sign or prefix as typeset ("−92.2", "- 92.2", "-\,92.2", "{-}92", "&minus;92.2", "+92.2") is replaced
    // together with the number, never left beside the new one (red-team round 1, F10: "= - 92.2" became "= - −92.2";
    // round 2, R2-K06/K07: "+92.2" became "+−92.2" and "&minus;92.2" became "&minus;−92.2")
    // round 3 (R3-K02): a sign written as a word ("minus 63.7 kJ") is a sign, and is replaced with the number too
    const prefix = q.value < 0 ? `(?:${SIGN_WORD_NEG}|${MINUS_FORMS}|\\{[-−]\\})\\s*(?:\\\\[,;:! ]\\s*)*` : `(?:(?:${SIGN_WORD_POS}|\\+|&plus;|&#0*43;|\\{\\+\\})\\s*(?:\\\\[,;:! ]\\s*)*)?`;
    const re = new RegExp(`(?<![\\d.,])(${prefix})${num.replace(/[.]/g, "\\.")}(?![\\d])`, "g");
    const at = [...unit.text.matchAll(re)];
    if (at.length !== 1) return { ok: false, reason: `${claimed} is not a single, unambiguous number in the unit` };
    const decimals = (num.split(".")[1] || "").length;
    // a written sign is kept as typeset; a sign word becomes the typeset sign ("minus 63.7" → "−92.2")
    const word = /[A-Za-z]/.test(at[0][1]);
    const sign = t.sourceValue < 0 ? (q.value < 0 && !word ? at[0][1] : "−") : (at[0][1] ? "+" : "");
    edits.push({ index: at[0].index, length: at[0][0].length, replacement: sign + Math.abs(t.sourceValue).toFixed(Math.max(decimals, decimalsOf(t.source))), claimed, source: t.source, sources: [...t.sources], unit: q.unit, value: t.sourceValue });
  }
  // the corrected text must read as the source's values, each once, with one sign: anything else is malformed and
  // the correction is refused — a question, never a harmful revision (round 2: "+−92.2", "&minus;−92.2")
  const after = editedText(unit.text, edits);
  const doubled = new RegExp(`(?:${MINUS_FORMS}|\\+|&plus;|±)\\s*(?:\\\\[,;:! ]\\s*)*(?:${MINUS_FORMS}|\\+|&plus;|±)\\s*(?:\\\\[,;:! ]\\s*)*\\d`);
  for (const e of edits) {
    const around = after.slice(Math.max(0, e.index - 24), e.index + e.replacement.length + 1);
    const reads = quantitiesIn(after).some((x) => x.unit === e.unit && Math.abs(x.value - e.value) <= 1e-9 * Math.max(1, Math.abs(e.value)));
    // the corrected text is re-read with the full parser: it must state the source's value, and no sign word may stand
    // beside a signed number ("minus −92.2" reads +92.2 to a student; round 3, R3-K02)
    // nor a signed number beside a sign verb ("−92.2 kJ of heat is released" is heat absorbed; R4-K13)
    const signedVerb = quantitiesIn(after).some((x) => x.verbSign && x.writtenSign);
    if (doubled.test(around) || SIGN_WORD_BESIDE.test(after) || signedVerb || !reads) return { ok: false, reason: `the correction of ${e.claimed} would produce a malformed value ("${around.trim()}"): a question for the instructor` };
  }
  return { ok: true, plan: { edits, dispatches: [...new Set(hits.map(({ r }) => r.dispatch))], quotes: hits.flatMap(({ c }) => c.quotes) } };
}
// a sign written as a word, and a sign word standing beside a signed number (malformed: two signs)
const SIGN_WORD_NEG = "\\b(?:[Mm]inus|[Nn]egative)\\s+", SIGN_WORD_POS = "\\b(?:[Pp]lus|[Pp]ositive)\\s+";
const SIGN_WORD_BESIDE = new RegExp(`\\b(?:minus|negative|plus|positive)\\s*(?:\\\\[,;:! ]\\s*)*(?:[-−‐-―+±]|&minus;|&plus;|&#0*8722;|&#[xX]0*2212;|&ndash;|&#0*45;)\\s*(?:\\\\[,;:! ]\\s*)*\\(?\\d`, "i");
const decimalsOf = (raw) => (String(raw).match(/\.(\d+)/)?.[1] || "").length;
// every way a minus is typeset or written as an HTML reference
const MINUS_FORMS = "[-−‐-―]|&minus;|&#0*8722;|&#[xX]0*2212;|&ndash;|&mdash;|&#0*821[12];|&#[xX]0*201[34];|&hyphen;|&#0*45;";
/** The unit's text with a correction's edits applied (from the end, so earlier indexes stay valid). */
export const editedText = (text, edits) => [...edits].sort((a, b) => b.index - a.index).reduce((t, e) => t.slice(0, e.index) + e.replacement + t.slice(e.index + e.length), text);

export const diffOf = (before, after) => `- ${before.replace(/\n/g, "\n- ")}\n+ ${after.replace(/\n/g, "\n+ ")}`;

function replaceUnitText(root, deliverable, before, after) {
  const f = path.join(root, deliverable);
  const text = fs.readFileSync(f, "utf8");
  const i = text.indexOf(before);
  if (i < 0 || text.indexOf(before, i + 1) >= 0) throw new Error(`${deliverable}: the unit's text is not found exactly once`);
  fs.writeFileSync(f, text.slice(0, i) + after + text.slice(i + before.length));
}

/** Quotes that support every checkable claim of a text, from one source; or null. */
function supportingGroup(text, quotes) {
  const claims = checkableClaims(text);
  for (const src of [...new Set(quotes.map((q) => q.source))]) {
    const group = quotes.filter((q) => q.source === src);
    if (claims.every((c) => supports(c, group).ok)) return group;
  }
  return null;
}

/** Apply an auto-correction (agent party) — or say why it must be a question. */
export function applyCorrection(root, reader, { unitId, plainTexts, meta = new Map() }, party) {
  if (party?.role !== "agent") throw new Error("an auto-correction is the agent's, through the harness");
  const all = loadUnits(root, reader), unit = all.find((u) => u.id === unitId);
  if (!unit) throw new Error(`no such unit: ${unitId}`);
  const g = correctionGuard({ unit, lead: leadOf(unit, all), records: packageDispatches(root), plainTexts, meta, logRecords: logRecordsOf(readLogText(root)), ancestry: packageAncestry(root, reader) });
  if (!g.ok) return { applied: false, question: { unit: unitId, reason: g.reason } };
  const after = editedText(unit.text, g.plan.edits);
  const group = supportingGroup(after, g.plan.quotes);
  if (!group) return { applied: false, question: { unit: unitId, reason: "the source's value would not be supported by its own quote once written: a question for the instructor" } };
  const id = `c-${sha256(unit.id + unit.text + after).slice(0, 12)}`;
  replaceUnitText(root, unit.locator.deliverable, unit.text, after);
  const record = { schemaVersion: 1, id, unit: unit.id, deliverable: unit.locator.deliverable, status: "applied", at: new Date().toISOString(), by: party,
    before: { text: unit.text, contentHash: unit.locator.contentHash, origin: unit.origin }, after: { text: after, contentHash: unitHash(after) },
    edits: g.plan.edits, evidence: { dispatches: g.plan.dispatches, quotes: g.plan.quotes }, shown: false };
  fs.mkdirSync(recordFile(root, CORRECTIONS_DIR), { recursive: true });
  fs.writeFileSync(recordFile(root, `${CORRECTIONS_DIR}/${id}.json`), JSON.stringify(record, null, 2) + "\n");
  appendLogRecord(root, { type: "revision", party, payload: { event: "autocorrect", correction: id, unit: unit.id, before: unit.locator.contentHash, after: record.after.contentHash, rule: "admitted, anchored, uncontested contradiction (D19-B)" } });
  indexAndStamp(root, reader, { origins: { [record.after.contentHash]: { ...unit.origin, correction: id } } });
  // the contradicting quotes now state the unit's value: they are its evidence
  const now = loadUnits(root, reader).find((u) => u.locator.contentHash === record.after.contentHash);
  if (now) admitEvidence(root, reader, now.id, { type: "quote-verified", source: group[0].source, quotes: group, factHash: factHash(now.text), claimsHash: claimsHash(now.text), dispatch: g.plan.dispatches[0], correction: id, at: record.at });
  return { applied: true, correction: { ...record, diff: diffOf(record.before.text, record.after.text) } };
}

export function readCorrections(root) {
  const dir = recordFile(root, CORRECTIONS_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
}

/** A correction record matches its logged autocorrect record and its own texts (round P7-1, B18). */
export function correctionLogged(c, logRecords) {
  return unitHash(c.before?.text ?? "") === c.before?.contentHash && unitHash(c.after?.text ?? "") === c.after?.contentHash &&
    logRecords.some((l) => l.type === "revision" && l.payload?.event === "autocorrect" && l.payload.correction === c.id && l.payload.unit === c.unit && l.payload.before === c.before.contentHash && l.payload.after === c.after.contentHash);
}

/** Corrections not yet shown, with the diff built from the record's texts at display time. */
// A correction counts as shown only when the LOG says it was put before the instructor — a delivered checkpoint listing
// it, or the logged mark of a showing (red-team round 5, the audit of F3/F4: the record's own `shown: true`, a field
// anyone can write, hid an auto-correction of their text from the instructor for good)
const shownInLog = (log) => new Set(log.flatMap((l) => (l.type === "checkpoint" ? l.payload?.corrections || [] : l.type === "revision" && l.payload?.event === "corrections-shown" ? l.payload.corrections || [] : [])));
export function correctionsToShow(root, { mark = false } = {}) {
  const log = logRecordsOf(readLogText(root)), shown = shownInLog(log);
  const out = readCorrections(root).filter((c) => c.status === "applied" && !shown.has(c.id));
  if (mark && out.length) {
    appendLogRecord(root, { type: "revision", party: { role: "harness", name: "corrections" }, payload: { event: "corrections-shown", corrections: out.map((c) => c.id) } });
    for (const c of out) fs.writeFileSync(recordFile(root, `${CORRECTIONS_DIR}/${c.id}.json`), JSON.stringify({ ...c, shown: true, shownAt: new Date().toISOString() }, null, 2) + "\n");
  }
  return out.map((c) => ({ id: c.id, unit: c.unit, deliverable: c.deliverable, diff: diffOf(c.before?.text ?? "", c.after?.text ?? ""), verified: correctionLogged(c, log), evidence: (c.evidence?.quotes || []).map((q) => ({ source: q.source, quote: q.quote })) }));
}

/** The instructor reverts a correction after seeing its diff and evidence: the double confirmation (Q10). */
export function revertCorrection(root, reader, id, { note }, party) {
  if (party?.role !== "instructor") throw new Error("reverting a correction is the instructor's decision");
  if (!String(note || "").trim()) throw new Error("a revert records the instructor's note (why the text stands)");
  const f = recordFile(root, `${CORRECTIONS_DIR}/${id}.json`);
  if (!fs.existsSync(f)) throw new Error(`no such correction: ${id}`);
  const c = JSON.parse(fs.readFileSync(f, "utf8"));
  if (c.status !== "applied") throw new Error(`${id} is ${c.status}`);
  if (!correctionLogged(c, logRecordsOf(readLogText(root)))) throw new Error(`${id}: the correction record does not match its logged autocorrect record; nothing reverted`);
  replaceUnitText(root, c.deliverable, c.after.text, c.before.text);
  indexAndStamp(root, reader, { origins: { [c.before.contentHash]: c.before.origin } });
  const unit = loadUnits(root, reader).find((u) => u.locator.contentHash === c.before.contentHash);
  const at = new Date().toISOString();
  admitEvidence(root, reader, unit.id, { type: "authorized-divergence", by: party.name, at, factHash: factHash(unit.text), correction: id, note: String(note).trim(), dispatch: c.evidence.dispatches[0] });
  appendLogRecord(root, { type: "divergence", party, payload: { correction: id, unit: unit.id, weight: "double", note: String(note).trim(), basis: "reverted after seeing the diff and the evidence" } });
  fs.writeFileSync(f, JSON.stringify({ ...c, status: "reverted", revertedAt: at, revertedBy: party.name, note: String(note).trim() }, null, 2) + "\n");
  return { reverted: id, unit: unit.id };
}
