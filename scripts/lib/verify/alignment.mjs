// The blind link and level review (Control C2, C3, C5 fidelity; operator 2026-10-03). Coverage (C1) rests on the
// links the agent declares, and one wrong link can hide an untaught objective (v0.12 g6c). So a context-blind reviewer
// reads each linked teaching unit with its declared links and its chapter's plan, and says whether the unit teaches
// what it is linked to; for a practice question, also whether it is the type and level each of its guide entries
// prescribes. Trial (D13): its findings are questions, never blocking, until its own study promotes it.
//
// Redteam round 1 (CONTROL): the review reads every unit coverage counts — answers (with their question), and units
// linked only to guide entries (their declared items are the entries and the entries' objectives) — and checks a
// question against EVERY guide entry it is linked to. An answer it cannot read is never "no problem" (C2-16): a
// verdict is matched case-insensitively, and an omitted or unrecognized verdict leaves the review unscorable.
import { GLANCE_KINDS } from "../core/change.mjs";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { readLogText } from "../records/log.mjs";
import { canonicalJson, sha256 } from "../records/canonical.mjs";
import { loadUnits, reviewable, unitDepsHashes } from "../core/obligations.mjs";
import { manifestChapters } from "../core/package_reader.mjs";
import { parseSpine } from "../core/spine.mjs";
import { questionsOf } from "../core/dependencies.mjs";
import { creditBaseline, creditKey, headingsKey, labelBaseline } from "../core/segment.mjs";
import { approvalStatus } from "../core/approvals.mjs";
import { parseLog, verifyLog } from "../records/log.mjs";
import { mapLimit, readDispatches, recordDispatch, reviewedPassage } from "./dispatch.mjs";
import { meaningKey } from "../core/rendered.mjs";
import { unitHash } from "../core/segment.mjs";
import { dispatchLogEntry } from "./verdicts.mjs";
import { readerKey, standingOf } from "./standing.mjs";

export { reviewable };

/** Every spine node of the package, by id: objectives and concepts of each chapter and the course, and guide entries.
 *  `accepted`: for a scope whose current approval is a valid glance confirmation of a LIGHT change, each node as it
 *  stood at the scope's last full approval (red team round 2, F11: a light rewording the instructor confirmed is not a
 *  change any review judged — the same rule the unit stamps follow, R1 F13). */
export function planOf(reader) {
  const chapters = manifestChapters(reader), spine = parseSpine(reader, chapters), nodes = new Map();
  for (const n of spine.course.nodes || []) if (n.id) nodes.set(n.id, { ...n, chapter: "course" });
  for (const ch of chapters) {
    for (const n of spine.chapters[ch]?.map.nodes || []) if (n.id) nodes.set(n.id, { ...n, chapter: ch });
    for (const e of spine.chapters[ch]?.guide.entries || []) if (e.id) nodes.set(e.id, { ...e, kind: "guide", chapter: ch, text: e.title });
  }
  return { chapters, nodes, accepted: lightAccepted(reader, chapters) };
}

/** Plan nodes as they stood at the last full approval of every scope whose current approval is a valid light glance. */
function lightAccepted(reader, chapters) {
  const out = new Map(), logText = reader.text("private/coursewerk/LOG.jsonl") || "";
  if (!logText || verifyLog(logText).length) return out;
  let status; try { status = approvalStatus(reader, chapters, logText); } catch { return out; }
  const recs = parseLog(logText).filter((r) => r.type === "approval" && r.party?.role === "instructor");
  for (const s of Object.values(status.scopes)) {
    if (!s.valid || s.record?.type !== "glance-confirmation" || !GLANCE_KINDS.includes(s.record.payload?.change)) continue;
    const parsed = recs.filter((r) => r.payload?.scope === s.scope).at(-1)?.payload?.parsed;
    for (const n of parsed?.nodes || []) if (n?.id) out.set(n.id, n);
    for (const e of parsed?.entries || []) if (e?.id) out.set(e.id, { ...e, text: e.title });
  }
  return out;
}

// ---- review currency: READER-VIEW based (red team R5, cause 1) ----------------------------------------------------
// A review judged what the reviewer was SHOWN: the passage (an answer with its question) and the plan items it judged.
// It stays current exactly while a reader is shown the same meaning-bearing words and symbols — the meaning key of the
// reader view (rendered.mjs): striking the teaching (R5 C2-01) or moving a word into an empty link ("does [](not)
// shift") voids it; a reflow, emphasis, a comma or a TeX regrouping that typesets the same (R5 F5, F7) does not.
const nodeKey = (n) => [n.id, n.text, n.type ?? null, n.levels ?? null];
const viewNodeKey = (n) => [n.id, meaningKey(n.text), n.type ?? null, n.levels ?? null];
/** The legacy basis (before round 2): the unit's text, its links, and the text of EVERY node of its chapter's plan. */
export const alignmentBasis = (u, nodes, chapterNodes) => sha256(canonicalJson([u.locator.contentHash, [...(u.spineNodes || [])].sort(), chapterNodes.map(nodeKey)]));
/**
 * The plan items a review JUDGES (round 2, F11): for a linked unit, the items declared for it, the guide entries its
 * fidelity is judged against, and its links; for framing (read for off-plan content against the whole plan), every
 * item of the plan it was shown. A review is bound to these alone, so an edit of another plan item leaves it current.
 */
export const judgedNodes = (u, inp) => {
  const all = u.role === "framing" ? inp.chapterNodes : [...inp.links, ...inp.declared, ...inp.guides];
  return [...new Map(all.map((n) => [n.id, n])).values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));
};
const withBefore = (u, before, b) => (u.form === "answer" ? sha256(canonicalJson([b, String(before || "")])) : b);
const asAccepted = (accepted) => (n) => { const a = accepted?.get(n.id); return a ? { ...n, text: a.text, type: a.type, levels: a.levels } : n; };
/**
 * The basis a review is recorded with (R5): the meaning key of the passage, its links, and each plan item it judges
 * (its meaning key, type and levels); an answer's review is bound to its question's meaning key too.
 */
export const reviewBasis = (u, inp, accepted = null) => withCredit(u, withHeadings(u, unlabelledBasis(u, inp, accepted)));
/** The reader-view basis without the printed labels over the passage (what a review recorded before round 5 was shown). */
export const unlabelledBasis = (u, inp, accepted = null) => {
  const b = sha256(canonicalJson(["reader", sha256(meaningKey(u.text)), [...(u.spineNodes || [])].sort(), judgedNodes(u, inp).map((n) => viewNodeKey(asAccepted(accepted)(n)))]));
  return u.form === "answer" ? sha256(canonicalJson([b, meaningKey(inp.before)])) : b;
};
// ---- the printed labels over a passage (red team round 5, CONTROL C3-01) ---------------------------------------------
// A heading, table header, spoil or tab label prints over the passage it heads and is no unit of its own, so the link
// review shows it with that passage (segment.mjs labelsOver → `u.headings`), and a review is bound to the labels it was
// shown — read in the reader view, like the passage (cause 1). A review recorded before round 5 was shown none: it
// stays current only while the labels are those of the package's label baseline — logged by the first agent session
// under round 5 (`labels` in its agent-session-begin) — so a label written or changed since owes the review again; a
// deliverable with no baseline yet keeps its reviews.
export { headingsKey, labelBaseline };
const withHeadings = (u, b) => (u.headings?.length ? sha256(canonicalJson(["headings", b, u.headings.map((h) => meaningKey(h))])) : b);
// The credit line (red team round 6, CONTROL C3-01) prints and credits the whole deliverable: every link and framing
// review of it is shown the line (`credit: …` with the labels) and bound to it. A review recorded before round 6 was
// shown none: it stands only while the deliverable's credit line is the one the credit baseline (logged by the first
// round-6 agent session) recorded — and a package with no credit baseline yet keeps its reviews, as with the labels.
const withCredit = (u, b) => (u.credit ? sha256(canonicalJson(["credit", b, meaningKey(u.credit)])) : b);
/** The labels a review shows over a passage: its headings, then the credit line of its deliverable. */
export const shownLabels = (u) => [...(u.headings || []), ...(u.credit ? [`credit line: ${u.credit}`] : [])];
/** The baselines a review recorded before a round is read against: { labels (round 5), credits (round 6) }. */
export const reviewBaselines = (log) => ({ labels: labelBaseline(log), credits: creditBaseline(log) });
const labelsOf = (baseline) => (baseline && ("labels" in baseline || "credits" in baseline) ? baseline.labels : baseline);
/** Does a review recorded before round 5 (shown no labels) still stand for the unit as it is now? */
export const unlabelledReviewStands = (u, baseline) => {
  const side = labelsOf(baseline)?.[u.locator?.deliverable];
  return !side || (side[u.id] ?? null) === headingsKey(u);
};
/** Does a review recorded before round 6 (shown no credit line) still stand for the unit as it is now? */
export const uncreditedReviewStands = (u, baseline) => {
  if (!u.credit) return true;
  const credits = baseline && "credits" in baseline ? baseline.credits : null;
  if (!credits) return true;
  const rel = u.locator?.deliverable;
  return Object.hasOwn(credits, rel) && credits[rel] === creditKey(u.credit);
};
/** Every basis under which a review recorded now is current for the unit as it is: its judged items as they are, or as
 *  the instructor last fully approved them when the change since was a confirmed light one — with the labels and the
 *  credit line shown; while the credit line is the baseline's, the same without it (reviews recorded before round 6);
 *  and, while the labels are the baseline's too, without either (reviews recorded before round 5). */
export const currentBases = (u, inp, plan, baseline = null) => {
  const bases = new Set([reviewBasis(u, inp), reviewBasis(u, inp, plan.accepted)]);
  if (!uncreditedReviewStands(u, baseline)) return bases;
  for (const acc of [null, plan.accepted]) bases.add(withHeadings(u, unlabelledBasis(u, inp, acc)));
  if (!u.headings?.length || unlabelledReviewStands(u, baseline)) for (const b of [unlabelledBasis(u, inp), unlabelledBasis(u, inp, plan.accepted)]) bases.add(b);
  return bases;
};

// The keys records were written with before R5, FROZEN — read only to migrate them (reviewIsCurrent):
// round 2–4 ("judged"): the passage's wording with whitespace, markup and ALL punctuation folded (struck text, link
// destinations and "~~" read as words — the R5 C2-01 hole) and each judged item's raw text;
const reviewWordingR4 = (text) => String(text || "")
  .replace(/≤|\\leq?\b/g, " le ").replace(/≥|\\geq?\b/g, " ge ").replace(/≠|\\neq?\b/g, " ne ")
  .replace(/<(?!-)/g, " lt ").replace(/(?<!-)>/g, " gt ").replace(/[−-](?=\s*\d)/g, " minus ").replace(/\+/g, " plus ").replace(/=/g, " eq ")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim()
  .replace(/(?<![\p{L}\p{N}])\p{Lu}\p{Ll}+(?![\p{L}\p{N}])/gu, (w) => w.toLowerCase());
const judgedBasisR4 = (u, text, before, inp, accepted) => {
  const b = sha256(canonicalJson(["judged", sha256(reviewWordingR4(text)), [...(u.spineNodes || [])].sort(), judgedNodes(u, inp).map((n) => nodeKey(asAccepted(accepted)(n)))]));
  return u.form === "answer" ? sha256(canonicalJson([b, reviewWordingR4(before)])) : b;
};
// before round 2 (legacy): the exact passage (its contentHash), its links and every node of its chapter's plan
const legacyBasisOf = (u, text, before, inp, accepted) =>
  withBefore(u, before, alignmentBasis({ ...u, locator: { ...u.locator, contentHash: unitHash(text) } }, null, [...inp.chapterNodes, ...inp.links].map(asAccepted(accepted))));
const BEFORE_HEAD = "\nTEXT BEFORE THE PASSAGE (context only)\n";
/** The text a review prompt showed before the passage (an answer's question), or "". */
export function shownBefore(prompt) {
  const p = String(prompt || ""), i = p.indexOf(BEFORE_HEAD), m = /\n\nPASSAGE(?: \([^\n]*\))?\n/.exec(p.slice(i + 1));
  return i < 0 || !m ? "" : p.slice(i + BEFORE_HEAD.length, i + 1 + m.index).trim();
}
/**
 * Is a logged review current for the unit as it is now? A record written with the R5 basis: when its basis is one of
 * the unit's current bases. A record written with an earlier key is MIGRATED the way an agent would read it: it is
 * current when the reader is shown the same thing it judged — the passage its prompt showed (and an answer's question)
 * has the unit's meaning key now — AND it was current under its own key for that text (its recorded basis, recomputed
 * from the passage it showed, the links and the plan items as they are now). Otherwise one cheap review is owed.
 */
export function reviewIsCurrent(r, u, inp, plan, bases = currentBases(u, inp, plan), baseline = null) {
  if (bases.has(r.alignmentBasis)) return true;
  // a record from before round 5 was shown no labels: it migrates only while the labels are the baseline's (C3-01)
  if (u.headings?.length && !unlabelledReviewStands(u, baseline)) return false;
  if (!uncreditedReviewStands(u, baseline)) return false;
  const prompt = r.bundle?.prompt, shown = reviewedPassage(prompt);
  if (!shown || meaningKey(shown) !== meaningKey(u.text)) return false;
  let befores = [""];
  if (u.form === "answer") {
    const b = shownBefore(prompt);
    if (meaningKey(b) !== meaningKey(inp.before)) return false;
    befores = [...new Set([b, ...(String(inp.before || "").trim() === b ? [inp.before] : [])])];
  }
  for (const acc of [null, plan.accepted]) for (const before of befores)
    if (r.alignmentBasis === judgedBasisR4(u, shown, before, inp, acc) || r.alignmentBasis === legacyBasisOf(u, shown, before, inp, acc)) return true;
  return false;
}

const guideAsk = (g) => `${g.type || "any type"} at the level "${g.levels || "unspecified"}" (${g.title})`;

// ---- BOUND TO WHAT IT JUDGED (red team R7, cause 2; D50) ---------------------------------------------------------
// A review's basis bound the passage, the unit's whole LINK SET and every judged item together, so adding a second link
// to a unit (its text unchanged) made an honest "no" for objective O history, and a re-run "yes" for O then stood (R7
// C2-L1: reviewer shopping by link churn). Each answer is now bound to exactly what it judged, read back from what the
// reviewer was SHOWN (its prompt, bound in the log by its bundleHash), item by item:
//   the passage (every answer)   the passage, the labels printed over it and, for an answer, its question, in the
//                                reader view (passageCurrent);
//   link:O                       + O's own text as it was printed in the plan (its meaning key): adding or removing
//                                OTHER links never touches it; a change of O's text makes it history;
//   type:G, level:G              + guide entry G's type, level and title as the reviewer was asked them;
//   offPlan, also:*              + the whole plan shown (they judge the passage against all of it).
// A plan item glance-confirmed as light or a confirmed rephrasing reads as last fully approved (planOf `accepted`, D43).
// What a prompt did not print (a declared item of another chapter) is read from the record's `judged` keys; a record
// with neither keeps the whole-basis rule it was written under (reviewIsCurrent).
const collapse = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const lineKey = (line) => sha256(meaningKey(collapse(line)));
/** A plan item as a review prints it: its text, or for a guide entry the entry's ask. */
export function nodeLine(inp, plan, id) {
  const shown = inp.chapterNodes.find((n) => n.id === id);
  if (shown) return collapse(shown.text);
  const n = plan.nodes.get(id);
  return n ? collapse(n.kind === "guide" ? `assessment guide entry: ${guideAsk(n)}` : n.text) : null;
}
/** The same item as the instructor last fully approved it, when the change since is a confirmed light one (else null). */
function acceptedLine(plan, id) {
  const a = plan.accepted?.get(id), n = plan.nodes.get(id);
  if (!a || !n) return null;
  return collapse(n.kind === "guide" ? `assessment guide entry: ${guideAsk({ ...n, title: a.title ?? a.text, type: a.type, levels: a.levels })}` : a.text);
}
/** The keys under which a plan item reads as it did: as it is now, or as last fully approved (a confirmed light change). */
const itemKeys = (inp, plan, id) => new Set([nodeLine(inp, plan, id), acceptedLine(plan, id)].filter((x) => x != null).map(lineKey));
const guideKeys = (plan, g) => {
  const n = plan.nodes.get(g), a = plan.accepted?.get(g);
  return new Set([n && guideAsk(n), n && a && guideAsk({ ...n, title: a.title ?? a.text, type: a.type, levels: a.levels })].filter(Boolean).map(lineKey));
};
const sectionLines = (prompt, head) => {
  const ls = String(prompt || "").split("\n"), i = ls.indexOf(head);
  if (i < 0) return null;
  const out = [];
  for (const l of ls.slice(i + 1)) { if (!l.trim()) break; out.push(l); }
  return out;
};
const LABELS_HEAD = "HEADINGS AND LABELS PRINTED OVER THE PASSAGE (part of what the student reads with it)";
/** What a link review was shown, read from its prompt: { plan: Map(id → line) | null, declared: [id], labels: [line],
 *  asks: Map(guide id | null → ask) }. */
export function shownToReview(r) {
  const prompt = String(r?.bundle?.prompt || "");
  const planLines = sectionLines(prompt, "THE CHAPTER'S PLAN");
  const plan = planLines ? new Map(planLines.map((l) => /^- ([^\s:]+): (.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]])) : null;
  const declared = (sectionLines(prompt, "DECLARED ITEMS") || []).map((l) => /^- ([^\s:]+)(?::.*)?$/.exec(l)?.[1]).filter(Boolean);
  const labels = (sectionLines(prompt, LABELS_HEAD) || []).map((l) => l.replace(/^- /, ""));
  const asks = new Map();
  const one = /its assessment guide entry asks for: (.*)\. Say whether the question is that type of question/.exec(prompt);
  if (one) asks.set(Array.isArray(r.guides) && r.guides.length === 1 ? r.guides[0] : null, one[1]);
  const ls = prompt.split("\n"), m = ls.findIndex((l) => l.startsWith("The passage is a practice question linked to several assessment guide entries."));
  if (m >= 0) for (const l of ls.slice(m + 1)) { const x = /^- (guide\.\S+): (.*)$/.exec(l); if (!x) break; asks.set(x[1], x[2]); }
  return { plan, declared, labels, asks };
}
const sameLabels = (a, b) => a.length === b.length && a.every((x, i) => meaningKey(collapse(x)) === meaningKey(collapse(b[i])));
/**
 * Is a logged review a review of the passage a reader is shown now — the passage, the labels over it, and an answer's
 * question, in the reader view? (What it said about each plan item is then current only while that item reads as it was
 * shown: itemJudgedNow.) A review shown no labels (before round 5), or no credit line (before round 6), is read as the
 * label and credit baselines say (C3-01), as before.
 */
export function passageCurrent(r, u, inp, baseline = null) {
  const prompt = r?.bundle?.prompt, shown = reviewedPassage(prompt);
  if (!shown || meaningKey(shown) !== meaningKey(u.text)) return false;
  // (the labels, printed between the question and the passage since round 5, are not part of the question)
  if (u.form === "answer" && meaningKey(shownBefore(String(prompt || "").replace(/\n\nHEADINGS AND LABELS PRINTED OVER THE PASSAGE[^\n]*\n(?:[^\n]+\n)*/, "\n"))) !== meaningKey(inp.before)) return false;
  const L = shownToReview(r).labels, now = shownLabels(u), heads = (u.headings || []).map(collapse);
  if (sameLabels(L, now)) return true;
  if (!u.credit || L.some((x) => x.startsWith("credit line: ")) || !uncreditedReviewStands(u, baseline)) return false;
  if (sameLabels(L, heads)) return true; // shown the labels but no credit line (round 5)
  return !L.length && unlabelledReviewStands(u, baseline); // shown neither (before round 5)
}
/**
 * Is one answer of a passage-current review still about what it judged now (the item key it is stored under)?
 *   `fallback` — the whole-basis rule, for a record that shows nothing of what it judged.
 */
export function itemJudgedNow(r, key, u, inp, plan, fallback) {
  const shown = shownToReview(r);
  const nodeNow = (id) => {
    const keys = itemKeys(inp, plan, id);
    if (shown.plan?.has(id)) return keys.has(lineKey(shown.plan.get(id)));
    if (r.judged && Object.hasOwn(r.judged, id)) return keys.has(r.judged[id]);
    return fallback();
  };
  if (key.startsWith("link:")) return nodeNow(key.slice(5));
  if (key.startsWith("type:") || key.startsWith("level:")) {
    const g = key.slice(key.indexOf(":") + 1), gid = g === "null" ? null : g;
    const ask = shown.asks.get(gid) ?? (shown.asks.size === 1 ? [...shown.asks.values()][0] : null);
    if (ask == null) return fallback();
    return gid != null && guideKeys(plan, gid).has(lineKey(ask));
  }
  // offPlan and also:* judged the passage against the whole plan it was shown
  if (!shown.plan) return fallback();
  const ids = inp.chapterNodes.map((n) => n.id);
  return shown.plan.size === ids.length && ids.every((id) => shown.plan.has(id) && itemKeys(inp, plan, id).has(lineKey(shown.plan.get(id))));
}

export function alignmentBundle({ unit, label, before, links, plan, guide, guides = null, framing = false, headings = [] }, nonce = randomBytes(8).toString("hex")) {
  // one guide entry: the original wording and reply shape; several: one fidelity answer per entry, by id (C5-08)
  const many = Array.isArray(guides) && guides.length > 1;
  const one = many ? null : guide || (guides?.length === 1 ? guideAsk(guides[0]) : null);
  const prompt = [
    "Below is a passage from a college course, the course plan for its chapter (objectives and concepts, by id), and the plan items the passage is declared to teach.",
    'For each declared item, say whether the passage teaches or practises it ("yes"), touches it only in passing ("passing"), or does not deal with it ("no").',
    "If the passage teaches an item of the plan it is not declared for, name its id. If it teaches nothing in the plan at all, say so.",
    ...(framing ? ["This passage is framing (an introduction, summary or closing): it is declared for nothing and needs no plan item. Say only whether it teaches subject matter that lies outside the plan (\"offPlan\": true); a short overview or recap of the plan's own topics is not off the plan."] : []),
    ...(one ? [`The passage is a practice question; its assessment guide entry asks for: ${one}. Say whether the question is that type of question, and whether it asks for that cognitive level.`] : []),
    ...(many ? ["The passage is a practice question linked to several assessment guide entries. For EACH entry, say whether the question is that type of question, and whether it asks for that cognitive level:", ...guides.map((g) => `- ${g.id}: ${guideAsk(g)}`)] : []),
    ...(headings?.length ? ["The headings and labels printed over the passage are read by the student with it: judge them as part of the passage (a label that teaches something outside the plan makes the passage off the plan)."] : []),
    "Judge what the passage does for a student, not its wording or quality.",
    `Reply with JSON only, exactly this shape: {"nonce": "${nonce}", "links": [{"id": "...", "verdict": "yes" | "passing" | "no", "why": "..."}], "also": ["<id>"], "offPlan": false${one ? ', "fidelity": {"type": "matches" | "differs", "level": "matches" | "differs", "why": "..."}' : ""}${many ? ', "fidelity": [{"id": "...", "type": "matches" | "differs", "level": "matches" | "differs", "why": "..."}]' : ""}}`,
    "",
    "THE CHAPTER'S PLAN",
    ...plan.map((n) => `- ${n.id}: ${String(n.text).replace(/\s+/g, " ")}`),
    "",
    "DECLARED ITEMS",
    ...links.map((n) => `- ${n.id}`),
    ...(before ? ["", "TEXT BEFORE THE PASSAGE (context only)", String(before).trim()] : []),
    ...(headings?.length ? ["", "HEADINGS AND LABELS PRINTED OVER THE PASSAGE (part of what the student reads with it)", ...headings.map((h) => `- ${String(h).replace(/\s+/g, " ").trim()}`)] : []),
    "",
    label ? `PASSAGE (${label})` : "PASSAGE",
    String(unit).trim(),
  ].join("\n");
  return { kind: "alignment", nonce, prompt, bundleHash: sha256(prompt) };
}

const VERDICTS = ["yes", "passing", "no"];
const word = (x) => String(x ?? "").trim().toLowerCase().replace(/[.!]+$/, "").replace(/\s+/g, " ");
/** A fidelity word: "matches" | "differs" | "unanswered" (anything the harness cannot read as either). */
export function fidelityWord(x) {
  const w = word(x);
  if (/^(match|matches|matching|matched|same|yes)$/.test(w)) return "matches";
  if (/^(differ|differs|differing|different|mismatch|mismatched|no|does not match|doesn't match|do not match|not matching|not a match|not the same|other)$/.test(w)) return "differs";
  return "unanswered";
}

/**
 * Parse a review answer against the bundle it answered (null: unscorable). `guides` is the list of guide entry ids
 * the question was checked against (true: one, unnamed — records before round 1). Fails closed: a declared link the
 * answer leaves out, or a verdict or fidelity word it cannot read, is "unanswered", and `unanswered` lists them.
 */
export function readAlignment(raw, nonce, declared, knownIds, guides = []) {
  const m = String(raw ?? "").match(/\{[\s\S]*\}/);
  let v; try { v = JSON.parse(m?.[0] || ""); } catch { return null; }
  if (v?.nonce !== nonce || !Array.isArray(v.links)) return null;
  const links = declared.map((id) => { const x = v.links.find((l) => l?.id === id); const w = word(x?.verdict); return { id, verdict: VERDICTS.includes(w) ? w : "unanswered", why: String(x?.why || "").slice(0, 400) }; });
  const also = (Array.isArray(v.also) ? v.also : []).filter((id) => knownIds.has(id) && !declared.includes(id));
  const gids = guides === true ? [null] : guides || [];
  const given = Array.isArray(v.fidelity) ? v.fidelity : v.fidelity && typeof v.fidelity === "object" ? [v.fidelity] : [];
  const fidelity = gids.map((id, k) => {
    const f = (id && given.find((x) => x?.id === id)) || (gids.length === 1 ? given[0] : null) || null;
    return { id, type: fidelityWord(f?.type), level: fidelityWord(f?.level), why: String(f?.why || "").slice(0, 400) };
  });
  const unanswered = [...links.filter((l) => l.verdict === "unanswered").map((l) => l.id),
    ...fidelity.filter((f) => f.type === "unanswered" || f.level === "unanswered").map((f) => `fidelity${f.id ? `:${f.id}` : ""}`)];
  // the off-plan answer fails closed too (round 2, C2-13): only an explicit true or false is an answer; "yes", 1 or a
  // missing field is unanswered — for framing it is the review's only answer
  const offPlan = v.offPlan === true || (typeof v.offPlan === "string" && word(v.offPlan) === "true") ? true : v.offPlan === false || (typeof v.offPlan === "string" && word(v.offPlan) === "false") ? false : null;
  if (offPlan === null) unanswered.push("offPlan");
  return { links, also, offPlan, fidelity, unanswered };
}

/**
 * What a unit's review reads. Declared items: its objective and concept links, the objective of each guide entry it
 * is linked to, and — for a unit that is neither a question nor an answer — the guide entries themselves (C3-05).
 * A question is checked against every guide entry it is linked to (C5-08). An answer is read with its question (C1-04).
 */
export function reviewInputs(u, all, plan) {
  const ch = plan.chapters.find((c) => u.locator.deliverable.endsWith(`/${c}.md`) || u.locator.deliverable.endsWith(`/${c}.slides.md`));
  const links = (u.spineNodes || []).map((id) => plan.nodes.get(id)).filter(Boolean);
  const guideLinks = links.filter((n) => n.kind === "guide");
  const declared = [], add = (n) => { if (n && !declared.some((x) => x.id === n.id)) declared.push(n); };
  for (const n of links.filter((x) => x.kind !== "guide")) add(n);
  for (const g of guideLinks) add(plan.nodes.get(`objective.${g.chapter}.${g.objective}`));
  if (!["question", "answer"].includes(u.form)) for (const g of guideLinks) add(g);
  // the chapter's own objectives and concepts first, then the course map's; and any guide entry declared for review
  const chapterNodes = [...plan.nodes.values()].filter((n) => (n.chapter === ch || n.chapter === "course") && n.kind !== "guide" && n.kind !== "term").sort((a, b) => (a.chapter === "course") - (b.chapter === "course"));
  for (const g of declared.filter((n) => n.kind === "guide")) chapterNodes.push({ ...g, text: `assessment guide entry: ${guideAsk(g)}` });
  const guides = u.form === "question" ? guideLinks : [];
  const guide = guides.length === 1 ? guideAsk(guides[0]) : null;
  const prev = all.filter((x) => x.locator.deliverable === u.locator.deliverable && x.locator.section === u.locator.section && x.locator.ordinal < u.locator.ordinal).sort((a, b) => b.locator.ordinal - a.locator.ordinal)[0];
  // an answer is read with the question its label names (else the nearest before it): R2 coherence F13
  const before = u.form === "answer" ? questionsOf(all, u).map((q) => q.text).join("\n\n") : prev?.form === "paragraph" || prev?.form === "callout" ? prev.text : "";
  // D42: framing is read for off-plan content only — whatever it links to, nothing is declared for it to teach
  if (u.role === "framing") return { ch, chapterNodes, links, declared: [], guides: [], guide: null, before };
  return { ch, chapterNodes, links, declared, guides, guide, before };
}

// `concurrency` and `stopAt` (v1.3.0): a few calls at a time, none started after stopAt; the same records, in arrival order
// (verdicts.mjs eachUnit). The results keep the units' order.
export async function reviewAlignment(root, reader, { verifier, only = null, onProgress = () => {}, concurrency = 1, stopAt = Infinity }) {
  const all = loadUnits(root, reader), plan = planOf(reader), deps = unitDepsHashes(root, reader);
  // D42: framing (introductions, summaries, closing slides) is read too — for off-plan content only, it needs no link
  const todo = all.filter((x) => (reviewable(x) || x.role === "framing") && (!only || only.includes(x.id)));
  return (await mapLimit(todo, concurrency, async (u) => {
    if (Date.now() > stopAt) return undefined;
    const inp = reviewInputs(u, all, plan), framing = u.role === "framing";
    if (!framing && !inp.declared.length && !inp.guides.length) return undefined; // links to nothing in the plan: unit-link-dangling says so
    const bundle = alignmentBundle({ unit: u.text, label: u.label || null, before: inp.before, links: framing ? [] : inp.declared, plan: inp.chapterNodes, guides: framing ? [] : inp.guides, framing, headings: shownLabels(u) });
    const answer = await verifier(bundle.prompt);
    const read = readAlignment(answer.raw, bundle.nonce, inp.declared.map((n) => n.id), new Set(inp.chapterNodes.map((n) => n.id)), inp.guides.map((g) => g.id));
    const basis = reviewBasis(u, inp);
    const status = !read ? "unscorable" : read.unanswered.length ? "incomplete" : "reviewed";
    // what it judged, item by item (red team R7, cause 2): each declared item's text as the reviewer was shown it
    const judged = Object.fromEntries(inp.declared.map((n) => [n.id, lineKey(nodeLine(inp, plan, n.id))]));
    const record = recordDispatch(root, { kind: "alignment", unit: u.id, factHash: basis, contentHash: u.locator.contentHash, bundle, answer, admission: { status }, deps: deps.get(u.id), extra: { alignmentBasis: basis, declared: inp.declared.map((n) => n.id), guides: inp.guides.map((g) => g.id), judged } });
    const r = { unit: u.id, dispatch: record.dispatch, status, doubtful: read ? read.links.filter((l) => l.verdict === "no").map((l) => l.id) : [], unanswered: read?.unanswered || [], offPlan: read?.offPlan ?? null, fidelity: read?.fidelity || [], costUsd: answer.costUsd ?? null };
    onProgress(r);
    return r;
  })).filter(Boolean);
}

// ---- which answer stands (red team R6, R6-C1-01: re-running the reviewer until it agrees) ------------------------
// Every current review of the unit (its reader view, links and judged plan items unchanged: reviewIsCurrent) is read,
// and item by item the most adverse answer stands (standing.mjs): a "no" outranks "passing", which outranks "yes";
// off the plan outranks on it; a type or level that "differs" outranks "matches". An unreadable review, or an item a
// review left unanswered, is no answer. So a "yes" re-run of unchanged text never overrides an honest "no" — only a
// real change to the passage, its links or the plan items it judged (or the instructor) does.
//
// THE INSTRUCTOR MAY OVERRULE A LINK VERDICT (D49, operator 2026-10-12). A standing "no" or "passing" for a node the
// unit is linked to is overruled by the instructor's answer, quoting their words — the one way besides a change to the
// text to clear it (standing.mjs rule 3). The answer is logged as an instructor act (an "answer" record whose item
// carries `overrule: { unit, link, was, seenKey, linkKey }`), bound to exactly what it judged (red team R7, C2-L2): the
// unit's reader-view text (standing.readerKey), the overruled item's own text (linkKey: its meaning key, as last fully
// approved when the change since is a confirmed light one), and the verdict it overruled (`was`). It holds while all three
// read the same and lapses when any changes — a substantive change of the objective, even one the instructor approved
// in full, is a new question, and a fresh review of it speaks. An overrule recorded before R7 has no linkKey: it is
// bound to the item's text as the link review it answered was shown it (the newest review of the unit before it).
// An overruled link reads "yes": MS9 raises no link-doubtful for it and coverage counts it as taught.
const OVERRULABLE = new Set(["no", "passing"]);
/** The instructor's link overrules in a log: Map(unit id → [{ link, was, seenKey, words, seq }]). */
export function linkOverrules(log) {
  const out = new Map();
  for (const r of log || []) if (r?.type === "answer" && r.party?.role === "instructor") for (const a of r.payload?.answers || []) {
    const o = a?.overrule;
    if (!o || typeof o.unit !== "string" || typeof o.link !== "string" || typeof o.seenKey !== "string") continue;
    out.set(o.unit, [...(out.get(o.unit) || []), { link: o.link, was: o.was ?? null, seenKey: o.seenKey, linkKey: typeof o.linkKey === "string" ? o.linkKey : null, words: r.payload?.instructorWords || "", seq: Number(r.seq ?? 0) }]);
  }
  return out;
}
/**
 * The overrule that stands for one link of a unit as it reads now (null: none, or it lapsed): the unit's text as the
 * instructor saw it, the verdict they overruled (`verdict`, the one standing now), and the item's text (`keys`: the keys
 * under which it reads as it did; `linkKeyOf(o)` gives a pre-R7 overrule's key, or null).
 */
export const overruleOf = (overrules, u, link, { verdict = null, keys = null, linkKeyOf = (o) => o.linkKey } = {}) => (overrules || [])
  .filter((o) => o.link === link && o.seenKey === readerKey(u.text) && (verdict == null || o.was == null || o.was === verdict) && (!keys || keys.has(linkKeyOf(o))))
  .sort((a, b) => b.seq - a.seq)[0] || null;
/**
 * The instructor overrules the standing link verdicts of one unit (D49): [{ unit, link, was, seenKey }], the items an
 * "answer" record carries (digest.answerDigest logs them with the instructor's words). Each link must be one the unit
 * declares, and its standing verdict must be adverse ("no" or "passing") — there is nothing else to overrule.
 */
export function linkOverruleItems(root, reader, unitId, links) {
  const all = loadUnits(root, reader), u = all.find((x) => x.id === unitId);
  if (!u) throw new Error(`no such unit: ${unitId}`);
  const reviews = currentReviewsAt(root, reader, all), r = reviews.get(unitId), plan = planOf(reader), inp = reviewInputs(u, all, plan);
  const want = [...new Set((links || []).map(String).filter(Boolean))];
  if (!want.length) throw new Error("name the link to overrule (a node the unit is linked to)");
  return want.map((link) => {
    if (!(u.spineNodes || []).includes(link)) throw new Error(`${unitId} is not linked to ${link}: there is no link verdict to overrule`);
    const v = r?.verdicts.get(link);
    if (!OVERRULABLE.has(v)) throw new Error(`${unitId} → ${link}: ${v === "yes" ? "the standing verdict already says it teaches it" : "no current link review has judged it (run node scripts/verify.mjs alignment first)"}; only a "no" or "passing" can be overruled`);
    return { unit: unitId, link, was: v, seenKey: readerKey(u.text), linkKey: lineKey(nodeLine(inp, plan, link)) };
  });
}

const VERDICT_RANK = { yes: 0, passing: 1, no: 2 };
const FIDELITY_RANK = { matches: 0, differs: 1 };
/**
 * What the current link reviews of a unit say, as the standing rule reads them (null: no current review). Returns
 * { latest, read, verdicts: Map(node id → yes|passing|no|unanswered), why: Map(node id → why), by: Map(item → dispatch),
 *   offPlan: true|false|null, also: [ids], fidelity: [{ id, type, level, why, dispatch }], dispatch, standing } —
 * `latest` is the newest current review (readable or not: MS9 says when it cannot be read), `read` reads a record.
 */
export function standingAlignment(recs, u, inp, plan, bases, baseline, overrules = []) {
  const declared = inp.declared.map((n) => n.id), guides = inp.guides.map((g) => g.id);
  // a review is read as what it was ASKED (its own declared items and guide entries, its own plan), never re-read
  // against today's links: a link added since is not an item it left unanswered, it is one no review has judged yet
  const read = (r) => { const sh = shownToReview(r); return readAlignment(r.answer?.raw, r.bundle?.nonce, sh.declared, new Set(sh.plan ? sh.plan.keys() : inp.chapterNodes.map((n) => n.id)), Array.isArray(r.guides) ? r.guides : guides.length ? true : []); };
  // a record from before round 1 names no guide entry: with one entry linked, its fidelity answer is that entry's
  const gid = (id) => id ?? (guides.length === 1 ? guides[0] : null);
  const st = standingOf(recs.map(({ r, seq }) => ({ r, seq })), {
    current: ({ r }) => passageCurrent(r, u, inp, baseline),
    itemCurrent: ({ r }, key) => (key.startsWith("link:") && !declared.includes(key.slice(5)) ? false : itemJudgedNow(r, key, u, inp, plan, () => reviewIsCurrent(r, u, inp, plan, bases, baseline))),
    items: ({ r }) => {
      const v = read(r); if (!v) return null;
      return [...v.links.map((l) => [`link:${l.id}`, l]), ["offPlan", v.offPlan], ...v.also.map((id) => [`also:${id}`, id]),
        ...v.fidelity.flatMap((f) => [[`type:${gid(f.id)}`, f], [`level:${gid(f.id)}`, f]])];
    },
    rank: (a, key) => key.startsWith("link:") ? (VERDICT_RANK[a.verdict] ?? null) : key === "offPlan" ? (a === true ? 1 : a === false ? 0 : null)
      : key.startsWith("also:") ? 0 : FIDELITY_RANK[key.startsWith("type:") ? a.type : a.level] ?? null,
  });
  if (!st.current.length) return null;
  const at = (k) => st.items.get(k);
  // a declared item no current answer judged as it reads now is absent (its review is owed); one a current review was
  // asked and left unanswered is "unanswered"
  const verdicts = new Map(declared.filter((id) => st.judged.has(`link:${id}`)).map((id) => [id, at(`link:${id}`)?.answer.verdict ?? "unanswered"]));
  // the instructor's overrule of an adverse verdict, while the unit's text, the item's text and the verdict read as
  // they saw them (D49; red team R7, C2-L2)
  const overruled = new Map();
  const legacyKey = (o) => {
    const before = recs.filter(({ r, seq }) => seq < o.seq && shownToReview(r).plan?.has(o.link)).sort((a, b) => b.seq - a.seq)[0];
    return before ? lineKey(shownToReview(before.r).plan.get(o.link)) : null;
  };
  for (const [id, v] of verdicts) {
    const o = OVERRULABLE.has(v) && overruleOf(overrules, u, id, { verdict: v, keys: itemKeys(inp, plan, id), linkKeyOf: (x) => x.linkKey ?? legacyKey(x) });
    if (o) { overruled.set(id, { was: v, words: o.words, seq: o.seq }); verdicts.set(id, "yes"); }
  }
  const fids = [...new Set([...st.items.keys()].filter((k) => k.startsWith("type:") || k.startsWith("level:")).map((k) => k.slice(k.indexOf(":") + 1)))];
  const fidelity = fids.map((k) => {
    const t = at(`type:${k}`), l = at(`level:${k}`), id = k === "null" ? null : k;
    const worst = [t, l].filter(Boolean).sort((a, b) => b.rank - a.rank)[0];
    return { id, type: t?.answer.type ?? "unanswered", level: l?.answer.level ?? "unanswered", why: worst?.answer.why ?? "", dispatch: worst?.review.r.dispatch ?? null, disagreed: t?.disagreed ? t : l?.disagreed ? l : null };
  });
  return {
    latest: st.current[0].r, read, standing: st, verdicts, overruled,
    why: new Map(declared.map((id) => [id, at(`link:${id}`)?.answer.why ?? ""])),
    by: new Map([...st.items].map(([k, e]) => [k, e.review.r.dispatch])),
    offPlan: at("offPlan")?.answer ?? null,
    also: [...st.items.keys()].filter((k) => k.startsWith("also:")).map((k) => k.slice(5)),
    fidelity, dispatch: st.readable[0]?.r.dispatch ?? null, readable: st.readable.length > 0,
  };
}

/**
 * What each unit's CURRENT link reviews say (D41; the same rule MS9 reads): the standing answer of every current,
 * logged review of the unit (standingAlignment; red team R6). Map(unit id → { verdicts: Map(node id → yes|passing|no|
 * unanswered), offPlan: true|false|null (null: not answered), fidelity: [{ id, type, level }], dispatch }). A unit
 * absent from the map has no current readable review.
 */
export function currentReviews(all, plan, records, log) {
  const out = new Map(), byUnit = new Map(), baseline = reviewBaselines(log), overrules = linkOverrules(log);
  for (const r of records.filter((x) => x.kind === "alignment")) {
    const entry = dispatchLogEntry(r, log); if (!entry) continue;
    byUnit.set(r.unit, [...(byUnit.get(r.unit) || []), { r, seq: Number(entry.seq ?? 0) }]);
  }
  for (const u of all) {
    const recs = byUnit.get(u.id); if (!recs || !(reviewable(u) || u.role === "framing")) continue;
    const inp = reviewInputs(u, all, plan);
    const s = standingAlignment(recs, u, inp, plan, currentBases(u, inp, plan, baseline), baseline, overrules.get(u.id));
    if (s?.readable) out.set(u.id, { verdicts: s.verdicts, offPlan: s.offPlan, fidelity: s.fidelity, dispatch: s.dispatch, overruled: s.overruled });
  }
  return out;
}
/** The same, read from a package on disk. */
export function currentReviewsAt(root, reader, all) {
  const dir = path.join(root, "private", "coursewerk", "verification");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => `private/coursewerk/verification/${f}`) : [];
  const records = readDispatches((p) => fs.readFileSync(path.join(root, p), "utf8"), files);
  const log = readLogText(root).split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  return currentReviews(all, planOf(reader), records, log);
}
