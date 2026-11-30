// The light check's deterministic parts (owner 2026-11-29; design/2026-11-29-light-check-slides-plotly.md §2.3–§2.5):
//   copyrightDrafts     A.1, the rules R1–R6 (R7 is ms6/ms10's, run where a pinned corpus is present). Every finding is a
//                       question — a WARNING, never a gate (owner 2026-11-29): the light check reports it, the instructor
//                       answers it in the digest ("I made it" / "Here is the source" / "Remove it" / "Later"), and nothing
//                       holds Alembic's Publish or Coursewerk's publish/pack on it. Any licence, either profile (Q4).
//   organizationDrafts  A.2's new rules: block ids on every study-guide `##` section; assets in their unit's folder.
//   qualityDrafts       A.3's deterministic notes: empty pages, placeholders, starter text left unchanged.
// Each reads a snapshot-like object ({ paths, text(rel), json(rel) }) and returns module drafts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { documentEntries } from "./units_index.mjs";
import { extractGraphics, resolveTarget } from "./fidelity.mjs";
import { renderAttribution } from "../assurance.mjs";
import { QUOTATION_CALLOUT_LABEL, isQuotationAttributionLine } from "../legacy/quotation.mjs";
import { topSections } from "./slide_provenance.mjs";
import { chapterOfFile } from "./segment.mjs";

/** The attributed-quotation limit (owner 2026-11-29, Q5): up to 150 words pass with a source; longer needs a licence named. */
export const QUOTE_WORDS = 150;
export const QUOTE_MIN_WORDS = 6; // the ms6 threshold
const KNOWN = new Set(["verified", "self-generated", "user-owned"]);
const LICENCE_NAMED = /\b(?:CC[- ]?BY(?:[- ](?:SA|NC|ND))*|CC0|creative commons|public domain|licen[cs]ed? under|GFDL|MIT licen[cs]e|Apache licen[cs]e)\b/i;

/** The pages that would publish: chapter material (study guides, slides, practice, their unit folders), the course's
 *  README and every declared document (DOCUMENTS.json). Plans (concept maps, assessment guides) and private/ never do. */
export function publishedPages(s) {
  const out = new Set();
  for (const p of s.paths) if (/^(?:study-guide|slides|practice)\/.+\.md$/.test(p) && !p.endsWith(".about.json")) out.add(p);
  if (s.text("README.md") != null) out.add("README.md");
  for (const d of documentEntries(s)) if (s.text(d.source) != null) out.add(d.source);
  return [...out].sort();
}
const words = (t) => (String(t).match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
const fileName = (rel) => String(rel).split("/").pop();
const nonempty = (v) => typeof v === "string" && v.trim().length > 0;
const norm = (v) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** An asset's description (`<asset>.about.json`, SITE-TYPE-CONTRACT §5), or null. `licence` or `license`. */
export function aboutOf(s, asset) {
  const j = s.json(`${asset}.about.json`);
  if (!j || typeof j !== "object") return null;
  return { title: j.title ?? null, shows: j.shows ?? null, source: j.source ?? null, credit: j.credit ?? null, licence: j.licence ?? j.license ?? null };
}
/** Does an asset description clear the asset? credit, and either licence "original" or a licence with its source. */
export const aboutClears = (a) => !!a && nonempty(a.credit) && (norm(a.licence) === "original" || (nonempty(a.licence) && nonempty(a.source)));
const provenanceItems = (s) => { const p = s.json("private/coursewerk/PROVENANCE.json"); return Array.isArray(p?.items) ? p.items : []; };
const itemClears = (it) => !!it && KNOWN.has(it.provenanceStatus) && it.publicationStatus === "cleared" && nonempty(it.attribution);

/** The `.plot.svg` payload's data rights (R3): "ok", "unrecorded", or null when the file carries no plot payload. */
export function plotDataRights(svgText) {
  const m = /<metadata\b[^>]*\bid\s*=\s*["']orz-carrier["'][^>]*>([\s\S]*?)<\/metadata>/i.exec(String(svgText || ""));
  if (!m) return null;
  const raw = m[1].replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  let j; try { j = JSON.parse(raw); } catch { return "unrecorded"; }
  const d = j?.orz?.data;
  if (!d || typeof d !== "object") return "unrecorded";
  if (["original", "computed", "illustrative"].includes(d.origin)) return "ok";
  return nonempty(d.source) && nonempty(d.licence ?? d.license) ? "ok" : "unrecorded";
}

// ---- quotations (R4) -------------------------------------------------------------------------------------------------
const blank = (m) => m.replace(/[^\n]/g, " ");
function proseOf(text) {
  return String(text || "").replace(/<!--[\s\S]*?-->/g, blank).replace(/\{\{nyml[\s\S]*?\n\}\}/g, blank)
    .replace(/^[ \t]{0,3}(```|~~~)[\s\S]*?^[ \t]{0,3}\1[ \t]*$/gm, blank).replace(/`[^`\n]*`/g, blank)
    .replace(/\{\{(mermaid|mm|chart|smiles|sm|structure)\}\}[\s\S]*?\{\{\/\1\}\}/g, blank) // the older closed form
    .replace(/\{\{(?:mermaid|mm|chart|smiles|sm)\b[\s\S]*?\}\}/g, blank)
    .replace(/\$\$[\s\S]*?\$\$|(?<!\\)\$(?!\$)(?:\\\$|[^$\n])+?(?<!\\)\$/g, blank)
    .replace(/<[^>\n]+>/g, blank).replace(/\]\([^)\n]*\)/g, (m) => "]" + blank(m.slice(1))).replace(/\{\{[^}\n]*\}\}/g, blank);
}
const SPEAKER = /\b(?:a|an|one|the|your|another|some)\s+(?:student|classmate|friend|learner|peer|pupil|lab partner|reader)s?\b[^.?!]{0,60}\b(?:says?|said|argues?|argued|claims?|claimed|writes?|wrote|thinks?|believes?|insists?|suggests?|concludes?|proposes?|answers?|answered|reasons?|reasoned)\b[^.?!]{0,60}$/i;
const ATTRIBUTED_INLINE = /\[\^[^\]]+\]|\[[^\]\n]+\]\((?:https?:)?\/\/[^)\s]+\)|(?:^|\s)[—–]\s*\S|\([A-Z][^()\n]{1,60}\b(?:1[5-9]\d\d|20\d\d)\)/;
function misconceptionLines(text) {
  const out = new Set(); let inside = false;
  String(text).split("\n").forEach((l, i) => { const h = /^#{2,6}\s+(.*)$/.exec(l); if (h) inside = /misconception|myth|common (?:error|mistake)|watch out|pitfall/i.test(h[1]); else if (inside) out.add(i + 1); });
  return out;
}
// a quotation that restates one of the plan's misconceptions surfaces it to be corrected: no source is quoted (as ms6)
const qwords = (t) => [...new Set(String(t).toLowerCase().match(/[a-z]{3,}/g) || [])];
const containment = (inner, outer) => { const O = new Set(outer), I = qwords(inner); return I.filter((w) => O.has(w)).length / Math.max(1, I.length); };
export function planMisconceptions(s) {
  const out = [];
  for (const rel of s.paths.filter((p) => /^concepts\/[^/]+\.md$/.test(p))) {
    let inside = false;
    for (const l of String(s.text(rel) || "").split("\n")) { const h = /^##\s+(.*)$/.exec(l); if (h) { inside = /^misconceptions/i.test(h[1].trim()); continue; } const m = inside && /^\s*[-*+]\s+(.*)$/.exec(l); if (m) out.push(qwords(m[1].replace(/\s*\[[^\]]*\]\s*$/g, ""))); }
  }
  return out;
}
const restatesMisconception = (text, mis) => mis.some((m) => containment(text, m) >= 0.6);
/** The quotations a page holds: [{ kind: "blockquote"|"inline", text, words, line, attributed, licensed }]. */
export function quotationsIn(text) {
  const src = proseOf(text), lines = src.split("\n"), raw = String(text || "").split("\n"), out = [], mis = misconceptionLines(text);
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s{0,3}>/.test(lines[i])) continue;
    const start = i; const body = [];
    while (i < lines.length && /^\s{0,3}>/.test(lines[i])) body.push(lines[i++].replace(/^\s{0,3}>\s?/, ""));
    const nonEmpty = body.filter((l) => l.trim());
    const first = (nonEmpty[0] || "").trim();
    if (!nonEmpty.length || /^\[!\w+\]/.test(first) || (/^\*{1,2}[^*\n]{1,48}?:?\*{1,2}\s*:?\s/.test(first) && /:/.test(first.slice(0, 52))) || QUOTATION_CALLOUT_LABEL.test(first) || mis.has(start + 1)) continue;
    const after = (lines[i] || "").trim();
    const attrLines = nonEmpty.filter(isQuotationAttributionLine);
    const quoted = nonEmpty.filter((l) => !isQuotationAttributionLine(l)).join(" ");
    const attribution = [...attrLines, /^[—–]{1,2}\s*\S|^--\s*\S/.test(after) ? after : ""].join(" ");
    const rawQuote = raw.slice(start, i).join(" ") + " " + (raw[i] || "");
    const attributed = !!attribution.trim() || /\[\^[^\]]+\]|\[[^\]\n]+\]\((?:https?:)?\/\/[^)\s]+\)/.test(rawQuote);
    const n = words(quoted);
    if (n >= QUOTE_MIN_WORDS) out.push({ kind: "blockquote", text: quoted.trim(), words: n, line: start + 1, attributed, licensed: LICENCE_NAMED.test(rawQuote) });
  }
  // inline quotations: “…” or "…" of six words or more, in their paragraph
  const paras = []; let cur = { start: 0, text: "" };
  lines.forEach((l, k) => { if (!l.trim() || /^\s{0,3}>/.test(l) || /^#{1,6}\s/.test(l)) { if (cur.text.trim()) paras.push(cur); cur = { start: k + 1, text: "" }; } else cur.text += (cur.text ? "\n" : "") + l; });
  if (cur.text.trim()) paras.push(cur);
  for (const p of paras) for (const m of p.text.matchAll(/[“"]([^”"\n]+(?:\n[^”"\n]+)*)[”"]/g)) {
    const n = words(m[1]);
    if (n < QUOTE_MIN_WORDS) continue;
    const line = p.start + 1 + p.text.slice(0, m.index).split("\n").length - 1;
    if (mis.has(line)) continue;
    if (SPEAKER.test(p.text.slice(Math.max(0, m.index - 160), m.index).split("\n").pop())) continue;
    const rawPara = raw.slice(p.start, p.start + p.text.split("\n").length).join("\n");
    out.push({ kind: "inline", text: m[1].replace(/\s+/g, " ").trim(), words: n, line, attributed: ATTRIBUTED_INLINE.test(rawPara), licensed: LICENCE_NAMED.test(rawPara) });
  }
  return out;
}

// ---- A.1 copyright ---------------------------------------------------------------------------------------------------
const q = (kind, evidence) => ({ kind, units: [], evidence: { type: "judgment", ...evidence } });
/** A.1, R1–R6: drafts for ms14-copyright. */
export function copyrightDrafts(s) {
  const pages = publishedPages(s), out = [];
  const items = provenanceItems(s), byPath = new Map(items.filter((x) => nonempty(x.localPath)).map((x) => [String(x.localPath).replace(/\\/g, "/").replace(/^\.\//, ""), x]));
  // R1/R3: every local image a page shows, once per asset, with every page it is on
  const uses = new Map();
  for (const page of pages) for (const f of extractGraphics(s.text(page), page).figures) {
    if (f.kind !== "image" || /^(?:[a-z]+:)?\/\//i.test(f.key) || /^data:/i.test(f.key) || f.key.startsWith("..")) continue;
    if (s.text(f.key) == null && !s.paths.includes(f.key)) continue; // a missing asset is ms4's (asset-missing)
    if (!uses.has(f.key)) uses.set(f.key, []);
    if (!uses.get(f.key).includes(page)) uses.get(f.key).push(page);
  }
  for (const [asset, on] of [...uses].sort(([a], [b]) => a.localeCompare(b))) {
    const item = byPath.get(asset), about = aboutOf(s, asset);
    const fix = `record its source and licence: in the asset's description in the workspace (${fileName(asset)}: credit, and licence "original" if the course's people made it, or licence and source), or a cleared PROVENANCE item`;
    if (item && about && ((nonempty(item.license) && nonempty(about.licence) && norm(about.licence) !== "original" && norm(item.license) !== norm(about.licence))
      || (nonempty(item.sourceUrl) && nonempty(about.source) && norm(item.sourceUrl) !== norm(about.source))))
      out.push(q("rights-asset-conflict", { note: `The figure ${fileName(asset)} has two records that disagree: its description says licence ${about.licence || "—"}, source ${about.source || "—"}; the provenance record says ${item.license || "—"}, ${item.sourceUrl || "—"}. Make them agree.`, file: on[0], asset, pages: on, fix: "make the asset's description and its provenance record agree" }));
    else if (!itemClears(item) && !aboutClears(about))
      out.push(q("rights-asset-unrecorded", { note: `The figure ${fileName(asset)} has no source or licence recorded: did you make it, or where is it from?`, file: on[0], asset, pages: on, ...(about?.shows || about?.title ? { shows: String(about.shows || about.title).slice(0, 200) } : {}), fix }));
    if (/\.plot\.svg$/i.test(asset) && plotDataRights(s.text(asset)) === "unrecorded")
      out.push(q("rights-plot-data-unrecorded", { note: `The data plotted in ${fileName(asset)} has no recorded origin: is it original, computed or illustrative, or from a source (with its licence)?`, file: on[0], asset, pages: on, fix: "set orz.data in the figure: origin original, computed or illustrative, or a source with its licence and credit" }));
  }
  // R2: media loaded from elsewhere is never cleared: it is brought into the course and recorded
  for (const page of pages) {
    // comments, code and the header out; HTML tags and directives kept (they are what loads media)
    const t = String(s.text(page) || "").replace(/<!--[\s\S]*?-->/g, blank).replace(/^[ \t]{0,3}(```|~~~)[\s\S]*?^[ \t]{0,3}\1[ \t]*$/gm, blank).replace(/`[^`\n]*`/g, blank);
    const remote = new Set();
    for (const f of extractGraphics(s.text(page), page).figures) if (f.kind === "image" && (/^(?:[a-z]+:)?\/\//i.test(f.key) || /^data:/i.test(f.key))) remote.add(f.key.slice(0, 120));
    for (const m of t.matchAll(/<(?:img|video|audio|source|iframe|embed|object)\b[^>]*?\b(?:src|data)\s*=\s*["']?((?:https?:)?\/\/[^"'\s>]+)/gi)) remote.add(m[1].slice(0, 120));
    for (const m of t.matchAll(/\{\{\s*(?:youtube|yt|vimeo|iframe|video)\b\s*([^}\s]*)/gi)) remote.add(`{{${m[0].replace(/^\{\{\s*/, "").trim()}}}`.slice(0, 120));
    for (const target of [...remote].sort()) out.push({ kind: "rights-remote-media", units: [], evidence: { type: "judgment", note: `A page shows media loaded from elsewhere (${target}): bring it into the course's assets and record its source and licence, or remove it.`, file: page, target, fix: "download it into assets/<chapter>/ with its source and licence recorded, or remove it" } });
  }
  // R4: quotations attributed in place, and at most QUOTE_WORDS words unless a licence is named
  const mis = planMisconceptions(s);
  for (const page of pages) for (const x of quotationsIn(s.text(page)).filter((y) => !restatesMisconception(y.text, mis))) {
    const start = x.text.split(/\s+/).slice(0, 12).join(" ");
    if (!x.attributed) out.push(q("rights-quote-unattributed", { note: `A quotation has no source in place: “${start}${x.words > 12 ? " …" : ""}” (${x.words} words). Add a source line under it, or remove the quote marks if the words are the course's own.`, file: page, line: x.line, quote: x.text.slice(0, 400), words: x.words, fix: "add a source line under the quotation (— Author, Title), a footnote naming it, or a link to it; or remove the quote marks" }));
    else if (x.words > QUOTE_WORDS && !x.licensed) out.push(q("rights-quote-long", { note: `A quotation of ${x.words} words is longer than the ${QUOTE_WORDS} a short quotation may have, and names no licence: “${start} …”.`, file: page, line: x.line, quote: x.text.slice(0, 400), words: x.words, fix: `shorten it to ${QUOTE_WORDS} words or fewer, or name the licence that allows the whole of it` }));
  }
  // R5: an adapted or excerpted source has a rights basis and its attribution shows
  const foundation = s.json("private/coursewerk/FOUNDATION.json"), attribution = s.text("provenance/coursewerk/ATTRIBUTION.md") || "";
  const shown = attribution + "\n" + pages.map((p) => s.text(p) || "").join("\n");
  for (const src of Array.isArray(foundation?.sources) ? foundation.sources : []) {
    if (!["adaptation", "excerpt"].includes(src?.use)) continue;
    const basis = src.rightsBasis?.type;
    const credit = src.requiredAttribution?.textIncludes || src.publisher || src.title;
    const why = !basis || ["unknown", "reference-only"].includes(basis) ? `its rights basis is ${basis || "not recorded"}` : nonempty(credit) && !shown.includes(credit) ? `its attribution (${credit}) appears on no page` : null;
    if (why) out.push(q("rights-source-unrecorded", { note: `The course adapts the source ${src.title || src.id}, but ${why}.`, source: src.id ?? null, fix: "record the source's licence (FOUNDATION.json rightsBasis) and show its attribution where the adapted text is" }));
  }
  // R6: ATTRIBUTION.md is what the provenance record generates (the agent regenerates it)
  const prov = s.json("private/coursewerk/PROVENANCE.json");
  if (prov && Array.isArray(prov.items) && prov.items.some((x) => x.publicationStatus === "cleared")) {
    const want = renderAttribution(prov), have = s.text("provenance/coursewerk/ATTRIBUTION.md");
    if (have !== want && have !== want.replace("`private/coursewerk/PROVENANCE.json`", "`metadata/PROVENANCE.json`"))
      out.push({ kind: "rights-attribution-stale", units: [], evidence: { type: "judgment", note: `provenance/coursewerk/ATTRIBUTION.md is ${have == null ? "missing" : "not what the provenance record generates"}: regenerate it (node scripts/generate_attribution.mjs --root <pkg>).`, file: "provenance/coursewerk/ATTRIBUTION.md", fix: "node scripts/generate_attribution.mjs --root <pkg>" } });
  }
  return out;
}

// ---- A.2 organization ------------------------------------------------------------------------------------------------
/** A.2: drafts for the organization rules of ms15-quick-quality. */
export function organizationDrafts(s) {
  const out = [];
  for (const rel of s.paths.filter((p) => /^study-guide\/[^/]+\.md$/.test(p)).sort()) {
    const secs = topSections(s.text(rel)).filter((x) => x.level === 2);
    const missing = secs.filter((x) => !x.id), dup = secs.filter((x) => x.duplicate);
    if (missing.length) out.push({ kind: "org-block-id-missing", units: [], evidence: { type: "judgment", note: `${missing.length} of the ${secs.length} sections of ${rel} have no block id: run node scripts/block_ids.mjs --root <pkg> --mint (it adds {{attrs[#blk-…]}} to each, and changes nothing else).`, file: rel, lines: missing.map((x) => x.line).slice(0, 50), count: missing.length } });
    if (dup.length) out.push({ kind: "org-block-id-duplicate", units: [], evidence: { type: "judgment", note: `${rel} carries a block id more than once (${[...new Set(dup.map((x) => x.id))].join(", ")}): an id names one section; give the copy a new one (node scripts/block_ids.mjs --root <pkg> --mint replaces a repeated id after its first use).`, file: rel, ids: [...new Set(dup.map((x) => x.id))] } });
  }
  // an asset a chapter page shows sits in that chapter's folder (the site type's assets/{doc})
  const off = new Map();
  for (const page of publishedPages(s)) {
    const ch = chapterOfFile(page) ?? /^(?:study-guide|slides|practice)\/chapters\/([^/]+)\//.exec(page)?.[1] ?? null;
    if (!ch) continue;
    for (const f of extractGraphics(s.text(page), page).figures) {
      if (f.kind !== "image" || !f.key.startsWith("assets/") || (s.text(f.key) == null && !s.paths.includes(f.key))) continue;
      // an asset shown by pages of two chapters belongs to neither: never flagged (below: one chapter only)
      if (!f.key.startsWith(`assets/${ch}/`)) { if (!off.has(f.key)) off.set(f.key, new Set()); off.get(f.key).add(ch); }
    }
  }
  const misplaced = [...off].filter(([, chs]) => chs.size === 1).map(([a, chs]) => ({ asset: a, chapter: [...chs][0] }));
  if (misplaced.length) out.push({ kind: "org-asset-place", units: [], evidence: { type: "judgment", note: `${misplaced.length} asset(s) used by one chapter are not in that chapter's folder (assets/<chapter>/), e.g. ${misplaced[0].asset} (${misplaced[0].chapter}). Move each with its description and update the references.`, assets: misplaced.slice(0, 50) } });
  return out;
}

// ---- A.3 quality (deterministic) -------------------------------------------------------------------------------------
export const PLACEHOLDER = /\b(?:TODO|TBD|FIXME|XXX)\b|\blorem ipsum\b|\[placeholder\]|\bcoming soon\b|\bto be written\b/i;
const STARTERS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "site-type", "starters");
// the starters' sections, as the job release carries them (it ships templates/, not site-type/): generated from
// site-type/starters by starterSectionsFile() and checked equal by a test (req.light.quality)
export const STARTER_SECTIONS_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "templates", "starter-sections.json");
const STARTER_OF = [[/^study-guide\//, "study-guide.md"], [/^slides\//, "slides.slides.md"], [/^practice\//, "practice.md"], [/^README\.md$/, "README.md"]];
const sectionKey = (t) => String(t).replace(/\{\{attrs\[[^\]]*\]\}\}/g, "").replace(/\s+/g, " ").trim();
/** The starter's sections as keys: every `##` section (study guide, practice, README) or slide (a deck), less its title. */
export function starterSections(name, dir = STARTERS_DIR) {
  let t; try { t = fs.readFileSync(path.join(dir, name), "utf8"); } catch { return null; }
  return sectionsOfPage(t, name.endsWith(".slides.md")).filter((x) => !/\{\{(?:title|uid)\}\}/.test(x));
}
/** templates/starter-sections.json as it should read, from site-type/starters. */
export const starterSectionsFile = (dir = STARTERS_DIR) => JSON.stringify({ schemaVersion: 1, note: "Generated from site-type/starters (light_checks.mjs starterSectionsFile); the quick quality pass flags a section left as the starter wrote it.", starters: Object.fromEntries(STARTER_OF.map(([, n]) => [n, starterSections(n, dir) || []])) }, null, 2) + "\n";
function loadStarters(dir) {
  const fromDir = Object.fromEntries(STARTER_OF.map(([, n]) => [n, starterSections(n, dir)]));
  if (Object.values(fromDir).every(Array.isArray)) return fromDir;
  try { return JSON.parse(fs.readFileSync(STARTER_SECTIONS_FILE, "utf8")).starters || {}; } catch { return {}; }
}
function sectionsOfPage(text, deck) {
  const body = String(text).replace(/^\{\{nyml[\s\S]*?\n\}\}\s*/, "");
  const parts = deck ? body.split(/^(?=<!--\s*slide\b)/m) : body.split(/^(?=##\s)/m).filter((x) => /^##\s/.test(x));
  return parts.map(sectionKey).filter(Boolean);
}
/** The words a reader reads on a page: no header, headings, comments, markers, figures, math or code. */
export function readableWords(text) {
  return words(proseOf(text).split("\n").filter((l) => !/^\s*#{1,6}\s/.test(l)).join("\n").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\{\{[^}]*\}\}/g, " ").replace(/<[^>]+>/g, " "));
}
/** A.3: drafts for the deterministic quality notes of ms15-quick-quality. */
export function qualityDrafts(s, { startersDir = STARTERS_DIR } = {}) {
  const out = [], starters = new Map(), all = loadStarters(startersDir);
  for (const page of publishedPages(s)) {
    const text = s.text(page) ?? "";
    const n = readableWords(text);
    if (n < 40) out.push({ kind: "q-empty-page", units: [], evidence: { type: "judgment", note: `${page} has ${n} words a student would read (fewer than 40): write it, or leave it out of the course.`, file: page, words: n } });
    const prose = proseOf(text).split("\n"), hits = [];
    prose.forEach((l, i) => { const m = PLACEHOLDER.exec(l); if (m) hits.push({ line: i + 1, text: m[0] }); });
    const lines = String(text).split("\n");
    for (let i = 0; i < lines.length; i++) if (/^\s*:{3,}\s*\S/.test(lines[i]) && /^\s*:{3,}\s*$/.test(lines[i + 1] || "")) hits.push({ line: i + 1, text: "an empty ::: container" });
    if (hits.length) out.push({ kind: "q-placeholder", units: [], evidence: { type: "judgment", note: `${page} still holds placeholder text (${hits.slice(0, 5).map((h) => `line ${h.line}: ${h.text}`).join("; ")}${hits.length > 5 ? `; and ${hits.length - 5} more` : ""}): write it, or remove it.`, file: page, hits: hits.slice(0, 50) } });
    const starter = STARTER_OF.find(([re]) => re.test(page))?.[1];
    if (starter) {
      if (!starters.has(starter)) starters.set(starter, new Set(all[starter] || []));
      const keys = starters.get(starter), same = sectionsOfPage(text, page.startsWith("slides/")).filter((k) => keys.has(k));
      if (same.length) out.push({ kind: "q-starter-unchanged", units: [], evidence: { type: "judgment", note: `${page} still holds ${same.length} section(s) exactly as the starter wrote them (“${same[0].slice(0, 80)}”): write them, or remove them.`, file: page, sections: same.map((x) => x.slice(0, 120)).slice(0, 20) } });
    }
  }
  return out;
}
export { resolveTarget };
