// The condensation review (owner 2026-11-29; design §3.5; req.slides.inherit): a cheap blind read of whether a slide's
// bullets say only what the blocks it cites say. Slides copy their graphic units verbatim (ms11 checks that) and condense
// statements; this review asks, bullet by bullet, whether the source says it ("faithful"), or whether the bullet adds a
// claim, changes a value, name or direction, or makes it stronger, or is unclear. Up to 10 slides per call, formulas
// replaced by ⟨f1⟩… placeholders (ms11 covers them). Recorded and logged like every dispatch (kind "condense"), bound to
// each slide's text and its sources' text: an edit of either makes the review stale.
//
// A slide INHERITS its sources' knowledge status — it owes no evidence, absolute review or re-verification of its own, and
// needs no spine link of its own (its sources carry them) — when (a) its from: line resolves, (b) ms11 finds every graphic
// unit in its sources, (c) a condensation review found every bullet faithful at its current text and sources, and (d)
// every teaching unit of the cited blocks is itself clear (no open evidence, absolute review or re-verification). If any
// fails, the slide owes what any unit owes: that fallback is the safe failure.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { sha256 } from "../records/canonical.mjs";
import { recordFile } from "../records/paths.mjs";
import { readLogText, parseLog } from "../records/log.mjs";
import { makeFinding } from "../records/findings.mjs";
import { documentEntries } from "../core/units_index.mjs";
import { resolveDeck, slideHash } from "../core/slide_provenance.mjs";
import { compareSlide } from "../core/fidelity.mjs";
import { VERIFICATION_DIR, dispatchLogEntry, loadDispatch, mapLimit, recordDispatch } from "./dispatch.mjs";

export const BATCH = 10;
export const VERDICTS = Object.freeze(["faithful", "adds", "changes", "stronger", "unclear"]);
const PROMPT = [
  "Each SLIDE below condenses the SOURCE text after it into bullets. Formulas are shown as ⟨f1⟩, ⟨f2⟩ … and are checked elsewhere. For each bullet, say whether the source says it:",
  '"faithful": the source says this (shorter is fine); "adds": it adds a claim, number or name the source does not have; "changes": it changes a value, name or direction; "stronger": it states the claim more absolutely or more strongly than the source; "unclear": you cannot tell.',
  'Reply with JSON only: {"slides":[{"slide":1,"bullets":[{"text":"<the bullet>","verdict":"faithful|adds|changes|stronger|unclear","why":"<short reason>"}]}]}',
].join("\n");
const MATH = /\$\$[\s\S]*?\$\$|(?<!\\)\$(?!\$)(?:\\\$|[^$\n])+?(?<!\\)\$/g;

/** The decks of a package (slides/…md that are orz-slides texts). */
export function decksIn(root) {
  const dir = path.join(root, "slides"), out = [];
  const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = `${rel}/${e.name}`; if (e.isDirectory()) walk(path.join(d, e.name), r); else if (e.name.endsWith(".md")) out.push(r); } };
  if (fs.existsSync(dir)) walk(dir, "slides");
  return out.filter((rel) => /carrier:\s*slides/.test(fs.readFileSync(path.join(root, rel), "utf8").slice(0, 600))).sort();
}
/** A slide's statements as the reviewer reads them: its lines, formulas as placeholders, title and comments out. */
export function bulletsOf(content) {
  let n = 0;
  return String(content).replace(/<!--[\s\S]*?-->/g, "").split("\n").map((l) => l.trim()).filter((l) => l && !/^##\s/.test(l) && !/^\|?\s*:?-{2,}/.test(l))
    .map((l) => l.replace(MATH, () => `⟨f${++n}⟩`).replace(/^(?:[-*+]|\d+[.)])\s+/, "")).filter((l) => /[\p{L}]{2,}/u.test(l.replace(/⟨f\d+⟩/g, "")));
}

/** Every content slide that cites blocks, with what decides its inheritance: [{ deck, slide, sources, slideHash, sourcesHash,
 *  resolves, faithfulCopy }]. */
export function citedSlides(root, reader) {
  const declared = new Set(documentEntries(reader).map((d) => d.source)), out = [];
  for (const deck of decksIn(root)) for (const r of resolveDeck(deck, (rel) => reader.text(rel), declared)) {
    if (r.slide.framing || !r.slide.from) continue;
    const resolves = !r.dangling.length && r.sources.length > 0;
    const faithfulCopy = resolves && compareSlide(r.slide.content, deck, r.sources.map((x) => ({ text: x.text, rel: x.doc, id: x.id }))).mismatches.length === 0;
    out.push({ deck, slide: r.slide, sources: r.sources, slideHash: slideHash(r.slide), sourcesHash: r.sourcesHash, resolves, faithfulCopy });
  }
  return out;
}

/** The condensation records the log vouches for. */
export function condenseRecords(root) {
  const dir = recordFile(root, VERIFICATION_DIR);
  if (!fs.existsSync(dir)) return [];
  const log = parseLog(readLogText(root)).filter((r) => r.type === "dispatch" && r.payload?.kind === "condense");
  if (!log.length) return [];
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    let r; try { r = loadDispatch(root, path.join(dir, f)); } catch { continue; }
    if (r?.kind === "condense" && dispatchLogEntry(r, log)) out.push(r);
  }
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
/** The latest review of each slide text: Map(`${deck}\u0000${slideHash}` → { sourcesHash, verdict, bullets, dispatch, at }). */
export function condenseStatus(root) {
  const out = new Map();
  for (const r of condenseRecords(root)) for (const s of r.slides || []) out.set(`${r.deck}\u0000${s.slideHash}`, { sourcesHash: s.sourcesHash, verdict: s.verdict, bullets: s.bullets || [], dispatch: r.dispatch, at: r.at, n: s.n });
  return out;
}
/** Has a condensation review passed on this slide at its current text and sources? */
export const condensePassed = (status, c) => { const s = status.get(`${c.deck}\u0000${c.slideHash}`); return !!s && s.sourcesHash === c.sourcesHash && s.verdict === "faithful"; };

/** Read an answer for a batch: per slide index (1-based) its bullets and verdict ("faithful" | "concern" | "unscorable"). */
export function readCondense(raw, batch) {
  let j = null; const m = /\{[\s\S]*\}/.exec(String(raw || ""));
  try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; }
  return batch.map((c, i) => {
    const got = Array.isArray(j?.slides) ? j.slides.find((x) => Number(x?.slide) === i + 1) : null;
    const bullets = Array.isArray(got?.bullets) ? got.bullets.filter((b) => b && VERDICTS.includes(b.verdict)).map((b) => ({ text: String(b.text ?? "").slice(0, 300), verdict: b.verdict, why: String(b.why ?? "").slice(0, 300) })) : null;
    const want = bulletsOf(c.slide.content).length;
    const verdict = !bullets || bullets.length < want ? "unscorable" : bullets.every((b) => b.verdict === "faithful") ? "faithful" : "concern";
    return { bullets: bullets || [], verdict };
  });
}

/** Review the slides that need it (cited, resolving, faithful copies, not yet reviewed at their text and sources). */
// `concurrency`: batches read at a time (default 1); the records are the same, written as each answer arrives.
export async function runCondense(root, reader, { verifier, decks = null, concurrency = 1, onProgress = () => {} } = {}) {
  const status = condenseStatus(root);
  const todo = citedSlides(root, reader).filter((c) => c.resolves && c.faithfulCopy && (!decks || decks.includes(c.deck)) && !condensePassed(status, c)
    && !(status.get(`${c.deck}\u0000${c.slideHash}`)?.sourcesHash === c.sourcesHash && status.get(`${c.deck}\u0000${c.slideHash}`)?.verdict === "concern"));
  const results = [], batches = [];
  for (const deck of [...new Set(todo.map((c) => c.deck))]) {
    const mine = todo.filter((c) => c.deck === deck);
    for (let i = 0; i < mine.length; i += BATCH) batches.push({ deck, batch: mine.slice(i, i + BATCH) });
  }
  const done = await mapLimit(batches, concurrency, async ({ deck, batch }) => {
      const nonce = randomBytes(8).toString("hex");
      const prompt = `${PROMPT}\nNONCE ${nonce}\n${batch.map((c, k) => `SLIDE ${k + 1}\n${bulletsOf(c.slide.content).map((b) => `- ${b}`).join("\n")}\nSOURCE ${k + 1}\n${c.sources.map((x) => x.text.trim()).join("\n\n")}`).join("\n\n")}`;
      const answer = await verifier(prompt);
      const read = readCondense(answer.raw, batch);
      const rec = recordDispatch(root, { kind: "condense", unit: null, factHash: null, contentHash: null, bundle: { nonce, bundleHash: sha256(prompt), prompt }, answer,
        admission: { status: read.every((x) => x.verdict !== "unscorable") ? "read" : "unscorable" },
        extra: { deck, slides: batch.map((c, k) => ({ n: c.slide.n, slideHash: c.slideHash, sourcesHash: c.sourcesHash, sources: c.sources.map((x) => `${x.doc}#${x.id}`), verdict: read[k].verdict, bullets: read[k].bullets })) } });
      onProgress({ deck, slides: batch.length, dispatch: rec.dispatch, costUsd: answer.costUsd ?? null });
      return batch.map((c, k) => ({ deck, slide: c.slide.n, verdict: read[k].verdict }));
  });
  for (const d of done) results.push(...d);
  return results;
}

/** The questions the reviews leave: a bullet that is not faithful, a review that could not be read, a slide whose sources
 *  changed since it was reviewed (route agent: revise the slide, or re-run the review). */
export function condenseFindings(root, reader, basis) {
  const status = condenseStatus(root), out = [];
  for (const c of citedSlides(root, reader)) {
    const s = status.get(`${c.deck}\u0000${c.slideHash}`);
    if (!s) continue;
    const at = { file: c.deck, slide: c.slide.n, line: c.slide.line, dispatch: s.dispatch };
    if (s.sourcesHash !== c.sourcesHash) { out.push(makeFinding({ module: "skeleton", kind: "slide-source-changed", units: [], statusClass: "question", route: "agent", basis, evidence: { type: "judgment", ...at, note: `a block slide ${c.slide.n} of ${c.deck} cites changed since the slide was reviewed: check the slide against it (recopy its formulas, condense again), then node scripts/verify.mjs condense --root <pkg>` } })); continue; }
    if (s.verdict === "faithful") continue;
    const bad = s.bullets.filter((b) => b.verdict !== "faithful");
    out.push(makeFinding({ module: "skeleton", kind: "slide-condensation", units: [], statusClass: "question", route: "agent", basis, evidence: { type: "judgment", ...at, bullets: bad.slice(0, 10),
      note: s.verdict === "unscorable" ? `the condensation review of slide ${c.slide.n} of ${c.deck} could not be read: run it again (node scripts/verify.mjs condense --root <pkg>)`
        : `slide ${c.slide.n} of ${c.deck}: ${bad.slice(0, 3).map((b) => `“${b.text}” ${b.verdict}${b.why ? ` (${b.why})` : ""}`).join("; ")} — say only what the cited blocks say, then review it again. Until it passes, the slide owes its own evidence and reviews` } }));
  }
  return out;
}

/**
 * The slide units that inherit their sources' status (a)–(d). `units`: loadUnits' units; `clear(u)`: does a teaching unit
 * owe no evidence, absolute review or re-verification. Returns Set(unit id).
 */
export function inheritingSlideUnits(root, reader, units, clear) {
  const out = new Set();
  const cited = citedSlides(root, reader);
  if (!cited.length) return out;
  const status = condenseStatus(root);
  const within = (u, rel, a, b) => u.locator?.deliverable === rel && Array.isArray(u.locator?.lines) && u.locator.lines[0] >= a && u.locator.lines[1] <= b;
  const overlaps = (u, rel, a, b) => u.locator?.deliverable === rel && Array.isArray(u.locator?.lines) && u.locator.lines[0] <= b && u.locator.lines[1] >= a;
  for (const c of cited) {
    if (!c.resolves || !c.faithfulCopy || !condensePassed(status, c)) continue;
    const sourceUnits = units.filter((u) => u.role === "teaching" && c.sources.some((x) => overlaps(u, x.doc, x.line, x.endLine)));
    if (!sourceUnits.every(clear)) continue;
    for (const u of units) if (within(u, c.deck, c.slide.line, c.slide.endLine)) out.add(u.id);
  }
  return out;
}
