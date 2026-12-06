// The thorough check, one chapter at a time, built on the quick check (v1.3.0; owner 2026-12-02). The thorough level is the
// light level's checks plus what the light level only counts as owed (PROCEDURE.md "Check levels"; check_level.mjs
// OWED_FOR_THOROUGH). So a chapter's thorough check does not do the light check again; it does only what is still owed:
//   reuse      every result that is still valid for the chapter's current text is reused, never recomputed: the
//              condensation reviews of its slides (a review that passed at the slide's text and its blocks' text; the
//              quick check runs them), the quick read's notes (at their sections' text), and every blind review already
//              logged at a unit's current text (absolutes, knowledge, link and level). The deterministic checks
//              (copyright, organization, quick quality, slide fidelity and style) are the same checks at both levels: they
//              run once, in the one gate the verdict and the hand-in read (its result is cached, so the export does not run
//              it again). The chapter's record names the quick check's record it built on, by hash.
//   owed       only the chapter's units that owe something are sent to the blind verifier, phase by phase: the slides'
//              condensation review (when the quick check has not done it at the current text), the absolutes' context
//              review, the re-verification (a blind review of the current text, then the record, units.mjs reverify),
//              the blind review of units no review has read at their text (best effort), the link and framing reviews
//              (verify.mjs alignment), and the evidence for facts (verify.mjs semi, against a pinned source corpus when
//              one is given, and the sources the instructor registers: v1.4.0, registered_corpus.mjs; in an Alembic job
//              without registered sources the facts stay owed and the report says so). A fact whose evidence quotes a
//              registered file at an older version of its text is checked again against it now.
//   skip       a chapter whose last thorough record is at its current content, complete, and which owes no review now
//              is skipped (said as unchanged).
//   verdict    the whole gate at the thorough level, once per run; each chapter's verdict is the gate's findings that
//              concern it (chapter_check.mjs chapterFindingsOf) and its plan's approval.
//   records    one line per chapter in private/coursewerk/checks/<yyyy-mm>.jsonl (level "thorough", scope { chapter }, the
//              chapter's content hash, `builtOn` and what was reused and run) and checks/chapters/<slug>.thorough.md.
// Nothing here clears, waives or approves anything that the tools it calls would not: every review is logged by the
// verification tools, a re-verification is recorded only through reverifyUnits (which refuses without a counted review),
// and plans are approved only by the instructor.
import fs from "node:fs";
import path from "node:path";
import { canonicalJson, sha256 } from "../records/canonical.mjs";
import { recordFile } from "../records/paths.mjs";
import { parseLog, readLogText } from "../records/log.mjs";
import { liveReader, manifestChapters } from "./package_reader.mjs";
import { chapterFindingsOf, chapterHash, chapterPages, chapterRecords, chapterTitle, recordCurrent, packageFiles, CHAPTER_REPORTS } from "./chapter_check.mjs";
import { appendCheckRecord, checkReport, writeCheckReport, ORGANIZATION, QUALITY } from "./check_report.mjs";
import { coreObligations, reverifyUnits, unreviewedKnowledge } from "./obligations.mjs";
import { reconcileUnitRecords } from "./reconcile.mjs";
import { unitInfoOf } from "./workflow.mjs";
import { answeredBases, isAnswered } from "./digest.mjs";
import { OWED_FOR_THOROUGH } from "./check_level.mjs";
import { runGate, QUICK_PARALLEL } from "../skeleton/full_gate.mjs";
import { headlessVerifier } from "../verify/dispatch.mjs";
import { citedSlides, condensePassed, condenseStatus, runCondense } from "../verify/condense.mjs";
import { admissibleTexts, reviewAbsolutes, staleRegisteredEvidence, verifyKnowledge, verifySemi } from "../verify/verdicts.mjs";
import { registeredInputs } from "./registered_corpus.mjs";
import { fsInputReader, pinnedTexts, syncReferenceRecord } from "../verify/references.mjs";
import { chapterDecks, VERSION } from "./quick_run.mjs";

/** What a chapter's thorough check does, as a number: raised when that changes, so an older record is no longer current. */
export const THOROUGH_CHECKS = 1;
/** The phases, in order (the record's `ran` and `phases`). */
export const THOROUGH_PHASES = Object.freeze(["condense", "absolutes", "reverify", "knowledge", "alignment", "evidence"]);
const secs = (t0) => Math.round((Date.now() - t0) / 100) / 10;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Each unit's chapter: Map(unit id → slug), by the chapter's pages (chapter_check.mjs chapterPages). */
export function unitChapters(root, reader = liveReader(root), files = packageFiles(root)) {
  const byPage = new Map();
  for (const ch of manifestChapters(reader)) for (const p of chapterPages(root, ch, { files, reader })) byPage.set(p, ch);
  const out = new Map();
  for (const [id, v] of unitInfoOf(root, reader)) if (byPage.has(v.deliverable)) out.set(id, byPage.get(v.deliverable));
  return out;
}

/** The kinds of owed work, as the obligations name them, → the phase that does it. */
const OWED_PHASE = Object.freeze({
  "evidence-missing": "evidence", "absolute-unreviewed": "absolutes", reverify: "reverify", "carried-unverified": "reverify",
  "link-review-owed": "alignment", "framing-review-owed": "alignment",
});

/**
 * What each chapter still owes the blind verifier: Map(slug → { evidence, absolutes, reverify, alignment, knowledge, carry }),
 * each a sorted list of unit ids. `knowledge`: knowledge-based units no blind review has read at their current text (best
 * effort; never blocking). `carry`: units a version carry is owed for (units.mjs reconcile).
 */
export function owedWork(root, { reader = liveReader(root), files = packageFiles(root) } = {}) {
  const chOf = unitChapters(root, reader, files), out = new Map();
  for (const ch of manifestChapters(reader)) out.set(ch, { evidence: new Set(), absolutes: new Set(), reverify: new Set(), alignment: new Set(), knowledge: new Set(), carry: new Set() });
  const add = (phase, id) => { const ch = chOf.get(id); if (ch && out.has(ch)) out.get(ch)[phase].add(id); };
  for (const f of coreObligations(root, reader, "thorough-plan")) {
    const phase = f.kind === "version-carry-owed" ? "carry" : OWED_PHASE[f.kind];
    if (phase) for (const u of f.units || []) add(phase, u);
  }
  for (const id of unreviewedKnowledge(root, reader)) add("knowledge", id);
  for (const [ch, o] of out) out.set(ch, Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v].sort()])));
  return out;
}

/** The chapter's cited slides and how many of them passed their condensation review at their current text. */
function slidesOf(root, reader, ch) {
  const decks = new Set(chapterDecks(root, ch));
  const cited = citedSlides(root, reader).filter((c) => decks.has(c.deck) && c.resolves && c.faithfulCopy);
  const status = condenseStatus(root);
  const passed = cited.filter((c) => condensePassed(status, c));
  return { cited: cited.length, passed: passed.length, dispatches: [...new Set(passed.map((c) => status.get(`${c.deck}\u0000${c.slideHash}`)?.dispatch).filter(Boolean))] };
}

/**
 * Run a review tool over `ids` in one call (the tool reads the package once), `parallel` reviews at a time, starting none
 * after `stopAt` (the tools' concurrency and stopAt, v1.3.0). Returns { done: [ids reviewed], left: [ids not started],
 * results }.
 */
async function review(ids, { parallel, stopAt, tool }) {
  if (!ids.length) return { done: [], left: [], results: [] };
  const results = (await tool({ only: ids, concurrency: parallel, stopAt })) || [];
  const done = [...new Set(results.map((r) => r.unit))].sort();
  return { done, left: Date.now() > stopAt ? ids.filter((id) => !done.includes(id)) : [], results };
}

/** Record the re-verifications the logged reviews now support: { recorded: [ids], refused: { id: reason } }. */
function recordReverify(root, ids, agent) {
  const out = { recorded: [], refused: {} };
  let todo = [...ids];
  // reverifyUnits refuses a batch with any unit it cannot record, naming each: the named ones are set aside, the rest go again
  for (let round = 0; todo.length && round < 3; round++) {
    try { reverifyUnits(root, liveReader(root), todo, agent); out.recorded.push(...todo); todo = []; }
    catch (e) {
      const msg = String(e.message || e), named = todo.filter((id) => msg.includes(id));
      if (!named.length) { for (const id of todo) out.refused[id] = msg.slice(0, 300); todo = []; break; }
      for (const id of named) out.refused[id] = /no logged blind correctness review/.test(msg.split(";").find((p) => p.includes(id)) || "") ? "unreviewed" : (msg.split(";").find((p) => p.includes(id)) || msg).trim().slice(0, 300);
      todo = todo.filter((id) => !named.includes(id));
    }
  }
  return out;
}

/**
 * A chapter's owed work, phase by phase (no gate: the run's one gate gives the verdict). `owed` is owedWork's entry for the
 * chapter. Returns { chapter, title, phases: { <phase>: { owed, sent, left, … } }, reused, complete, seconds }.
 */
export async function thoroughChapterWork(root, ch, { owed, verifier, parallel = 3, stopAt = Infinity, inputsDir = null, model, say = () => {}, label = "Thorough check" }) {
  const t0 = Date.now(), reader = liveReader(root), title = chapterTitle(reader, ch), agent = { role: "agent", name: "executor", model };
  const phases = {}, step = (name, n) => { if (n) say(`${label}: ${title}: ${name} (${plural(n, "item")})`); };
  // 1. the slides' condensation reviews: the quick check's, reused when current; the others run now
  const before = slidesOf(root, reader, ch);
  const todo = before.cited - before.passed;
  step("slides against their study-guide blocks", todo);
  let cr = [];
  if (todo && Date.now() <= stopAt) cr = await runCondense(root, liveReader(root), { verifier, decks: chapterDecks(root, ch), concurrency: parallel });
  phases.condense = { cited: before.cited, reused: before.passed, reviewed: cr.length, concerns: cr.filter((x) => x.verdict === "concern").length, left: todo && Date.now() > stopAt && !cr.length ? todo : 0 };
  // a slide that now passes inherits its blocks' status, so what the chapter owes is read again
  const o = cr.length ? (owedWork(root).get(ch) || owed) : owed;
  // 2. the context review of absolute statements
  step("absolute statements in context", o.absolutes.length);
  const ab = await review(o.absolutes, { parallel, stopAt, tool: (x) => reviewAbsolutes(root, liveReader(root), { verifier, ...x }) });
  phases.absolutes = { owed: o.absolutes.length, sent: ab.done.length, left: ab.left.length };
  // 3. re-verification: record what a counted review already supports; review blind the rest, and record again
  if (o.carry.length) { try { reconcileUnitRecords(root, liveReader(root)); } catch { /* the gate reports what still disagrees */ } }
  const first = o.reverify.length ? recordReverify(root, o.reverify, agent) : { recorded: [], refused: {} };
  const needReview = Object.entries(first.refused).filter(([, why]) => why === "unreviewed").map(([id]) => id);
  // 4. the blind review: the units owing re-verification with no review since, and every knowledge-based unit no review has
  //    read at its current text (best effort)
  const toReview = [...new Set([...needReview, ...o.knowledge])].sort();
  step("blind review of the text", toReview.length);
  const kn = await review(toReview, { parallel, stopAt, tool: (x) => verifyKnowledge(root, liveReader(root), { verifier, ...x }) });
  const second = needReview.length ? recordReverify(root, needReview.filter((id) => kn.done.includes(id)), agent) : { recorded: [], refused: {} };
  phases.reverify = { owed: o.reverify.length, reviewed: needReview.filter((id) => kn.done.includes(id)).length, recorded: first.recorded.length + second.recorded.length,
    notRecorded: Object.keys(second.refused).length + Object.values(first.refused).filter((w) => w !== "unreviewed").length, left: needReview.filter((id) => kn.left.includes(id)).length };
  phases.knowledge = { unreviewed: o.knowledge.length, sent: kn.done.length, concerns: kn.results.filter((r) => r.concerns).length, left: kn.left.length };
  // 5. the link and framing reviews
  step("links to the plan and framing", o.alignment.length);
  const { reviewAlignment } = await import("../verify/alignment.mjs");
  const al = await review(o.alignment, { parallel, stopAt, tool: (x) => reviewAlignment(root, liveReader(root), { verifier, ...x }) });
  phases.alignment = { owed: o.alignment.length, sent: al.done.length, unscorable: al.results.filter((r) => r.status !== "reviewed").length, left: al.left.length };
  // 6. the evidence for facts: against a pinned source corpus, when there is one (the registered sources are one: v1.4.0), and
  //    the facts whose evidence quotes a registered source at an older version of its text, checked again against it now
  const recheck = owed.recheck || [];
  const evidenceIds = [...new Set([...o.evidence, ...recheck])].sort();
  if (evidenceIds.length && inputsDir && fs.existsSync(inputsDir)) {
    step("facts against their sources", evidenceIds.length);
    const texts = pinnedTexts(fsInputReader(inputsDir));
    const ev = await review(evidenceIds, { parallel, stopAt, tool: (x) => verifySemi(root, liveReader(root), { texts, verifier, recheck, ...x }) });
    try { syncReferenceRecord(root, inputsDir); } catch { /* the reference record is the gate's to report */ }
    phases.evidence = { owed: evidenceIds.length, sent: ev.done.length, admitted: ev.results.filter((r) => r.status === "admitted").length, left: ev.left.length, ...(recheck.length ? { recheck: recheck.length } : {}) };
  } else phases.evidence = { owed: evidenceIds.length, sent: 0, left: evidenceIds.length, ...(evidenceIds.length ? { skipped: "no source corpus here (--inputs, or sources the instructor registers): the facts stay owed" } : {}) };
  const complete = Object.entries(phases).every(([k, p]) => k === "evidence" ? !!p.skipped || !p.left : !p.left);
  return { chapter: ch, title, phases, reusedSlides: before, complete, seconds: secs(t0) };
}

/** The chapter's thorough record and report, from the run's gate (at the thorough level) and the chapter's work. */
export function thoroughChapterReport(root, ch, { gate, work = null, at = new Date().toISOString(), coursewerk = VERSION, reader = liveReader(root), files = packageFiles(root), seconds = null } = {}) {
  const mine = chapterFindingsOf(root, ch, gate.findings, { reader, files, courseOnly: true });
  const ids = new Set(mine.map((f) => f.id));
  const open = (f) => f.status !== "resolved" && f.status !== "answered";
  const blocking = gate.gate.blocking.filter((f) => ids.has(f.id));
  const approval = (gate.gate.approvalProblems || []).filter((p) => p.startsWith(`chapter ${ch} `));
  const owed = {};
  for (const f of blocking) { const k = OWED_FOR_THOROUGH[f.kind]; if (k) owed[k] = (owed[k] || 0) + Math.max(1, (f.units || []).length); }
  const light = chapterRecords(root, { level: "light" }).get(ch) || null, hash = chapterHash(root, ch, { files, reader });
  const lightCurrent = recordCurrent(light, hash);
  const last = parseLog(readLogText(root)).at(-1);
  const where = (f) => f.evidence?.asset || f.evidence?.file || f.evidence?.target || (f.units || [])[0] || null;
  const short = (s, n = 200) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const held = blocking.map((f) => ({ code: f.kind, path: where(f), what: short(f.evidence?.what || f.evidence?.rule || f.evidence?.note) }));
  const record = {
    v: 1, scope: { chapter: ch }, level: "thorough", at, coursewerk, checks: THOROUGH_CHECKS, chapterHash: hash, log: last ? { seq: last.seq, hash: last.hash } : null,
    // what this result built on: the chapter's quick-check record (by the sha256 of its canonical JSON) when it is current
    builtOn: { light: light ? { record: sha256(canonicalJson(light)), at: light.at, chapterHash: light.chapterHash, current: lightCurrent } : null, gate: gate.basis ?? null, gateCached: !!gate.cached },
    reused: work ? { condenseSlides: work.reusedSlides.passed, condenseDispatches: work.reusedSlides.dispatches.slice(0, 50), quickReadNotes: lightCurrent ? (light.read?.notes ?? 0) : null } : null,
    phases: work ? work.phases : null, complete: work ? work.complete : null,
    publishable: !blocking.length && !approval.length, held: held.slice(0, 30), ...(held.length > 30 ? { heldCount: held.length } : {}), approval: approval.length ? approval[0] : "approved",
    owed, copyright: mine.filter((f) => f.module === "ms14-copyright" && open(f)).length, organization: mine.filter((f) => ORGANIZATION.has(f.kind) && open(f)).length,
    quality: mine.filter((f) => QUALITY.has(f.kind) && open(f)).length, forYou: mine.filter((f) => f.route === "agent" && open(f) && !blocking.includes(f)).length,
    ...(seconds != null ? { seconds } : {}),
  };
  return { record, markdown: thoroughMarkdown(record, chapterTitle(reader, ch)) };
}

/** The chapter's thorough headline. */
export function thoroughHeadline(record, title) {
  if (record.publishable) return `${title}: publishable (thorough check)`;
  const n = record.heldCount || record.held.length;
  return `${title}: held by ${[n ? plural(n, "open item") : null, record.approval !== "approved" ? "its plan's approval" : null].filter(Boolean).join(" and ")} (thorough check)`;
}
function thoroughMarkdown(r, title) {
  const L = [`# ${thoroughHeadline(r, title)}`, "", `Checked ${r.at} at the thorough level, this chapter${r.coursewerk ? ` (Coursewerk ${r.coursewerk})` : ""}.`, ""];
  if (r.builtOn.light) L.push(`Built on the quick check of ${r.builtOn.light.at}${r.builtOn.light.current ? " (still current: its results were reused)" : " (the chapter changed since: its slides were reviewed again where needed)"}.`, "");
  const names = { evidence: "facts with no evidence", absolutes: "absolute statements to review", reverify: "passages to re-verify", linkReviews: "link reviews", framingReviews: "framing reviews" };
  const owed = Object.entries(r.owed).filter(([, n]) => n);
  L.push(`## Still owed: ${owed.length ? owed.map(([k, n]) => `${n} ${names[k] || k}`).join(", ") : "nothing"}`, "");
  for (const h of r.held.slice(0, 8)) L.push(`- ${h.code}${h.path ? ` (${h.path})` : ""}: ${h.what}`);
  if (r.approval !== "approved") L.push("", `## The plan: ${r.approval}`);
  if (r.phases) {
    L.push("", "## This run", "");
    const p = r.phases;
    L.push(`- slides: ${p.condense.reused} reviewed before and still current, ${p.condense.reviewed} reviewed now`);
    L.push(`- absolute statements: ${p.absolutes.sent} of ${p.absolutes.owed} reviewed`);
    L.push(`- re-verification: ${p.reverify.recorded} of ${p.reverify.owed} recorded`);
    L.push(`- blind review: ${p.knowledge.sent} of ${p.knowledge.unreviewed} passages read${p.knowledge.concerns ? `, ${plural(p.knowledge.concerns, "with concerns", "with concerns")}` : ""}`);
    L.push(`- links and framing: ${p.alignment.sent} of ${p.alignment.owed} reviewed`);
    L.push(`- facts: ${p.evidence.skipped ? p.evidence.skipped : `${p.evidence.sent} of ${p.evidence.owed} checked against the sources`}`);
  }
  L.push("", `Copyright: ${r.copyright ? plural(r.copyright, "item") + " to settle (a warning)" : "nothing to settle"}. Organization: ${r.organization || "in order"}. Quality notes: ${r.quality}.`);
  return L.join("\n") + "\n";
}

/** Append the chapter's thorough record and write its report. */
export function writeThoroughReport(root, { record, markdown }) {
  const rec = appendCheckRecord(root, record);
  const dir = recordFile(root, CHAPTER_REPORTS);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${record.scope.chapter}.thorough.md`), markdown);
  return { record: rec, report: `${CHAPTER_REPORTS}/${record.scope.chapter}.thorough.md` };
}

/**
 * Is a chapter's last thorough record current: same content, same check, complete, and no review a run here could do now?
 * What a run cannot do is not counted against it: facts owed with no source corpus (`evidence`: false), and
 * re-verifications the last run already tried and could not record (a review found the text wrong: the agent's to revise,
 * or the instructor's question) — unless more are owed now than it left.
 */
export function thoroughCurrent(rec, hash, owed, { evidence = false } = {}) {
  if (!rec || rec.chapterHash !== hash || rec.checks !== THOROUGH_CHECKS || rec.complete !== true) return false;
  if (!owed) return true;
  if (["absolutes", "alignment", "knowledge", "carry"].some((k) => owed[k]?.length)) return false;
  if (evidence && owed.evidence?.length) return false;
  return (owed.reverify?.length || 0) <= (rec.phases?.reverify?.notRecorded || 0);
}

/** Every chapter with its thorough state: [{ chapter, title, hash, current, owed: { phase: n }, light }]. */
export function thoroughPlan(root, { owed = null, evidence = false } = {}) {
  const reader = liveReader(root), files = packageFiles(root);
  owed ||= owedWork(root, { reader, files });
  const th = chapterRecords(root, { level: "thorough" }), li = chapterRecords(root, { level: "light" });
  return manifestChapters(reader).map((ch) => {
    const hash = chapterHash(root, ch, { files, reader }), o = owed.get(ch);
    return { chapter: ch, title: chapterTitle(reader, ch), hash, current: thoroughCurrent(th.get(ch), hash, o, { evidence }), owed: Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, v.length])),
      light: recordCurrent(li.get(ch), hash), last: th.get(ch) ? { at: th.get(ch).at, publishable: th.get(ch).publishable } : null };
  });
}

/**
 * A thorough run: the chapters asked (one, or the whole course in order), each chapter's owed work unless it is current,
 * then the gate at the thorough level once, each checked chapter's record and report, and for the whole course (when every
 * chapter was reached) the course report. `stopAt`: start no chapter (nor batch) after it; one chapter always starts.
 * Returns { scope, chapters, unchanged, checkedThisRun, complete, remaining, headline, gate, records, report? }.
 */
export async function thoroughRun(root, { chapters = null, verifier = null, parallel = 3, stopAt = Infinity, inputsDir = null, model, coursewerk = VERSION, say = () => {}, sayNow = say, log = () => {}, label = "Thorough check", report = true } = {}) {
  if (!model) throw new Error("the thorough check records re-verifications as the agent: name the model (--model)");
  const start = Date.now(), reader = liveReader(root), all = manifestChapters(reader);
  const asked = chapters || all, course = !chapters;
  for (const ch of asked) if (!all.includes(ch)) throw new Error(`no chapter ${ch} in alembic.json`);
  verifier ||= headlessVerifier();
  await sayNow(`${label}: reading what each chapter still owes`);
  // the sources the instructor registers (v1.4.0, req.sources.anchor) are the corpus when none is given, or join it
  const sources = registeredInputs(root, inputsDir, { withSummary: true });
  inputsDir = sources.dir;
  const owed = owedWork(root, { reader });
  const evidence = !!(inputsDir && fs.existsSync(inputsDir));
  if (evidence) {
    // facts quoted from an older version of a registered file: owed again, in their chapter (a changed file is a new pin)
    const chOf = unitChapters(root, reader);
    for (const id of staleRegisteredEvidence(root, reader, admissibleTexts(root, pinnedTexts(fsInputReader(inputsDir))))) {
      const o = owed.get(chOf.get(id));
      if (!o) continue;
      if (!o.evidence.includes(id)) o.evidence = [...o.evidence, id].sort();
      o.recheck = [...(o.recheck || []), id].sort();
    }
  }
  const plan = thoroughPlan(root, { owed, evidence }).filter((p) => asked.includes(p.chapter));
  const todo = plan.filter((p) => !p.current), unchanged = plan.length - todo.length;
  if (course) say(`${label}: ${plan.length} chapters, ${unchanged} unchanged since their thorough check, ${todo.length} to check`);
  log({ chapters: plan.length, unchanged, toCheck: todo.length });
  const done = [];
  let stoppedFor = null;
  for (const p of todo) {
    if (done.length && Date.now() > stopAt) { stoppedFor = "this command's time"; break; }
    if (course) say(`${label}: ${p.title} (${unchanged + done.length + 1} of ${plan.length})`);
    const w = await thoroughChapterWork(root, p.chapter, { owed: owed.get(p.chapter), verifier, parallel, stopAt: done.length ? stopAt : Math.max(stopAt, Date.now() + 60_000), inputsDir, model, say, label });
    done.push(w);
    log({ chapter: w.chapter, seconds: w.seconds, complete: w.complete });
  }
  await sayNow(`${label}: every check at the thorough level${course ? "" : ` (for ${plan[0]?.title})`}`);
  const tg = Date.now();
  const gate = runGate(root, { level: "thorough", cache: true, parallel: QUICK_PARALLEL, inputsDir });
  const files = packageFiles(root), r2 = liveReader(root);
  const records = done.map((w) => writeThoroughReport(root, thoroughChapterReport(root, w.chapter, { gate, work: w, coursewerk, reader: r2, files, seconds: w.seconds })));
  const recs = chapterRecords(root, { level: "thorough" });
  const after = thoroughPlan(root, { evidence });
  const remaining = after.filter((p) => asked.includes(p.chapter) && !p.current && !done.some((w) => w.chapter === p.chapter && w.complete)).map((p) => p.chapter);
  const checkedThisRun = done.map((w) => { const rec = recs.get(w.chapter); return { chapter: w.chapter, title: w.title, seconds: w.seconds, complete: w.complete, publishable: rec?.publishable ?? null, owed: rec?.owed || {} }; });
  const out = { scope: course ? "course" : "chapter", chapters: plan.length, unchanged, checkedThisRun, gateSeconds: secs(tg), complete: !remaining.length, remaining, stoppedFor, records, gate,
    sources: { registered: sources.registered, files: sources.files, unreadable: sources.unreadable.length, missing: sources.missing.length, corpus: evidence } };
  if (!course) {
    const ch = asked[0], rec = recs.get(ch);
    const fresh = rec || thoroughChapterReport(root, ch, { gate, coursewerk, reader: r2, files }).record;
    out.headline = thoroughHeadline(fresh, chapterTitle(r2, ch)) + (done[0] && !done[0].complete ? "; not finished in this run (the next thorough check goes on where it stopped)" : "");
    out.chapter = { chapter: ch, title: chapterTitle(r2, ch), publishable: fresh.publishable, owed: fresh.owed, approval: fresh.approval, copyright: fresh.copyright, forYou: fresh.forYou, unchanged: !done.length };
  } else if (report && !remaining.length) {
    const info = unitInfoOf(root, r2), hashes = new Map([...info].map(([kk, v]) => [kk, v.contentHash])), answered = answeredBases(root);
    const rep = checkReport(root, gate, { coursewerk, unreviewed: unreviewedKnowledge(root, r2), inputs: !!inputsDir, answered: (f) => isAnswered(answered, f, hashes),
      chapters: { checked: plan.length, of: plan.length, thisRun: done.length, unchanged } });
    out.report = writeCheckReport(root, rep);
    out.headline = rep.markdown.split("\n")[0].replace(/^#\s*/, "");
  } else {
    out.headline = `${label} in progress: ${plan.length - remaining.length} of ${plan.length} chapters checked; ${remaining.length} to go (run the thorough check again: checked chapters are kept)`;
  }
  out.seconds = secs(start);
  say(`${label}: ${out.headline}`);
  return out;
}
