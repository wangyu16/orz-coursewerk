// The light check's sampled cheap read (owner 2026-11-29; design §2.5 A.3; req.light.glance): a small, bounded AI read
// for obvious slips, never a verification.
//   sample   up to k `##` sections per chapter (default 6) from the study guide and practice: the first section of each
//            page first, then picks seeded with sha256(the chapter's content hash + run number), so a re-run on unchanged
//            text reads new sections and coverage grows; a section read since its last change is skipped.
//   read     one call per passage through the verifier's dispatch (no tools, an empty directory): "only obvious mistakes a
//            teacher would fix at once … at most 3 items, each with the exact words". Recorded and logged like every
//            dispatch (kind "glance").
//   effect   each item, while its section reads as it did, is an advisory question (glance-note): Apply the suggestion /
//            Keep it / Later. A glance record clears nothing — no evidence, no re-verification, no review — and never
//            corrects anything.
// Coverage: private/coursewerk/checks/glance-coverage.json maps each section read to { contentHash, readAt, dispatch }; the
// thorough check may start from it.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { sha256 } from "../records/canonical.mjs";
import { recordFile } from "../records/paths.mjs";
import { readLogText, parseLog } from "../records/log.mjs";
import { makeFinding } from "../records/findings.mjs";
import { manifestChapters } from "../core/package_reader.mjs";
import { topSections } from "../core/slide_provenance.mjs";
import { VERIFICATION_DIR, dispatchLogEntry, loadDispatch, mapLimit, quoteIn, recordDispatch } from "./dispatch.mjs";

export const COVERAGE = "private/coursewerk/checks/glance-coverage.json";
export const DEFAULT_K = 6;
const PROMPT = [
  "You read one passage from a course's teaching materials. List only obvious mistakes a teacher would fix at once: a wrong number or unit, a sign or direction reversed, a contradiction inside the passage, garbled or truncated text, an answer that does not match its question. Say nothing about style. At most 3 items, each quoting the exact words of the passage.",
  'Reply with JSON only: {"items":[{"quote":"<the exact words>","problem":"<what is wrong>","suggestion":"<the words corrected>"}]}, or {"items":[]} when there is nothing.',
].join("\n");

const sectionKey = (file, s) => `${file}#${s.id || s.heading.replace(/\{\{attrs\[[^\]]*\]\}\}/g, "").replace(/^#+\s*/, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;
export const sectionHash = (text) => sha256(String(text).replace(/\s+/g, " ").trim());
export function readCoverage(root) { try { const c = JSON.parse(fs.readFileSync(recordFile(root, COVERAGE), "utf8")); return c && c.v === 1 ? c : { v: 1, sections: {}, runs: {} }; } catch { return { v: 1, sections: {}, runs: {} }; } }
function writeCoverage(root, c) { const f = recordFile(root, COVERAGE); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(c, null, 2) + "\n"); }

/** A seeded pseudo-random sequence (mulberry32 over a sha256 seed). */
function rng(seedHex) { let a = parseInt(seedHex.slice(0, 8), 16) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The sections to read: [{ chapter, file, key, heading, id, line, text, contentHash }] (at most k per chapter). */
export function glanceSample(root, reader, { k = DEFAULT_K, chapters = null, coverage = readCoverage(root) } = {}) {
  const out = [];
  for (const ch of (chapters || manifestChapters(reader))) {
    const pages = [`study-guide/${ch}.md`, `practice/${ch}.md`].filter((p) => reader.text(p) != null);
    const all = pages.flatMap((file) => topSections(reader.text(file)).filter((s) => s.level === 2).map((s, i) => ({ chapter: ch, file, first: i === 0, key: sectionKey(file, s), heading: s.heading, id: s.id, line: s.line, text: s.text, contentHash: sectionHash(s.text) })));
    const fresh = all.filter((s) => coverage.sections?.[s.key]?.contentHash !== s.contentHash && s.text.replace(/^[^\n]*\n/, "").trim());
    const run = Number(coverage.runs?.[ch] || 0);
    const next = rng(sha256(`${sha256(pages.map((p) => reader.text(p)).join("\u0000"))}\u0000${run}`));
    const picked = fresh.filter((s) => s.first), rest = fresh.filter((s) => !s.first);
    while (rest.length) picked.push(rest.splice(Math.floor(next() * rest.length), 1)[0]);
    out.push(...picked.slice(0, k));
  }
  return out;
}

/** Parse a glance answer: { ok, items: [{ quote, problem, suggestion }] } (items whose quote the passage holds, at most 3). */
export function readGlance(raw, passage) {
  let j = null;
  const m = /\{[\s\S]*\}/.exec(String(raw || ""));
  try { j = m ? JSON.parse(m[0]) : null; } catch { j = null; }
  if (!j || !Array.isArray(j.items)) return { ok: false, items: [] };
  const items = j.items.filter((x) => x && typeof x.quote === "string" && typeof x.problem === "string" && quoteIn(x.quote, passage))
    .slice(0, 3).map((x) => ({ quote: x.quote.slice(0, 400), problem: x.problem.slice(0, 600), suggestion: typeof x.suggestion === "string" ? x.suggestion.slice(0, 400) : "" }));
  return { ok: true, items };
}

/** Read the sample: one dispatch per section, at most `concurrency` at a time (default 1). Returns [{ key, file, items,
 *  costUsd, dispatch }] in the sample's order. */
export async function runGlance(root, reader, { verifier, k = DEFAULT_K, chapters = null, concurrency = 1, onProgress = () => {} } = {}) {
  const coverage = readCoverage(root);
  const sample = glanceSample(root, reader, { k, chapters, coverage });
  const results = await mapLimit(sample, concurrency, async (s) => {
    const nonce = randomBytes(8).toString("hex");
    const prompt = `${PROMPT}\nNONCE ${nonce}\nPASSAGE\n${s.text.trim()}`;
    const answer = await verifier(prompt);
    const read = readGlance(answer.raw, s.text);
    const rec = recordDispatch(root, { kind: "glance", unit: null, factHash: null, contentHash: s.contentHash, bundle: { nonce, bundleHash: sha256(prompt), prompt }, answer,
      admission: { status: read.ok ? "read" : "unscorable" }, extra: { section: { file: s.file, key: s.key, heading: s.heading, id: s.id, line: s.line, contentHash: s.contentHash }, items: read.items } });
    coverage.sections[s.key] = { contentHash: s.contentHash, readAt: rec.at, dispatch: rec.dispatch };
    const r = { key: s.key, file: s.file, items: read.items.length, ok: read.ok, costUsd: answer.costUsd ?? null, dispatch: rec.dispatch };
    onProgress(r);
    return r;
  });
  for (const ch of new Set(sample.map((s) => s.chapter))) coverage.runs[ch] = Number(coverage.runs[ch] || 0) + 1;
  if (sample.length) writeCoverage(root, coverage);
  return results;
}

/** The glance records the log vouches for: [record]. */
export function glanceRecords(root) {
  const dir = recordFile(root, VERIFICATION_DIR);
  if (!fs.existsSync(dir)) return [];
  const log = parseLog(readLogText(root)).filter((r) => r.type === "dispatch" && r.payload?.kind === "glance");
  if (!log.length) return [];
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    let r; try { r = loadDispatch(root, path.join(dir, f)); } catch { continue; }
    if (r?.kind === "glance" && dispatchLogEntry(r, log)) out.push(r);
  }
  return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/** The glance notes still current (their section reads as it did): advisory questions for the digest. */
export function glanceFindings(root, reader, basis) {
  const out = [], seen = new Set(), current = new Map();
  for (const r of glanceRecords(root)) {
    const sec = r.section || {};
    if (!current.has(sec.file)) current.set(sec.file, new Map(topSections(reader.text(sec.file) || "").filter((s) => s.level === 2).map((s) => [sectionKey(sec.file, s), sectionHash(s.text)])));
    if (current.get(sec.file).get(sec.key) !== sec.contentHash) continue;
    for (const it of r.items || []) {
      const k = `${sec.key}\u0000${it.quote}`;
      if (seen.has(k)) continue; seen.add(k);
      out.push(makeFinding({ module: "skeleton", kind: "glance-note", units: [], statusClass: "question", route: "digest", basis, recommendation: it.suggestion ? "apply" : null,
        evidence: { type: "judgment", note: it.problem, quote: it.quote, ...(it.suggestion ? { suggestion: it.suggestion } : {}), file: sec.file, section: sec.key, dispatch: r.dispatch } }));
    }
  }
  return out;
}
/** What the glance reads cost since a time (ISO), from their records: { calls, costUsd }. */
export function glanceCost(root, since = "") {
  const recs = glanceRecords(root).filter((r) => String(r.at) > since);
  return { calls: recs.length, costUsd: Number(recs.reduce((a, r) => a + (Number(r.answer?.costUsd) || 0), 0).toFixed(4)), sampled: recs.map((r) => r.section?.key).filter(Boolean) };
}
