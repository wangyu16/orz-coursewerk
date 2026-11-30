// Slides that mirror the study guide (owner 2026-11-29; design/2026-11-29-light-check-slides-plotly.md §3.3;
// req.slides.provenance). A content slide names the study-guide blocks it was written from in ONE comment line, directly
// after its marker:
//
//   <!-- slide main-side id=blk-s7k2m9q4 -->
//   <!-- from: blk-a1b2c3d4 blk-e5f6g7h8 -->
//
// Each id is an FC-02 block id of the chapter's study guide (`## Title{{attrs[#blk-…]}}`), or `<path>#blk-…` of a declared
// document (DOCUMENTS.json). The line is a plain comment: orz-slides reads markers only as `slide …` / `@name`, so it
// neither prints nor lints, and it moves with the slide when the slide is edited or moved. Framing slides (title,
// outline, section, closing templates) and the learning-objectives slide cite none.
//
// The decks are read with orz-slides' own parser (parseDeck), the study guide's sections with orz-markdown's splitBlocks
// (≥ 2.8, the version the job release carries), so a slide and a section are exactly what the frames see.
import { parseDeck } from "orz-slides";
import { splitBlocks } from "orz-markdown/carrier";
import { sha256 } from "../records/canonical.mjs";

export const FROM_LINE = /^[ \t]*<!--[ \t]*from:[ \t]*([^\n]*?)[ \t]*-->[ \t]*$/m;
export const BLOCK_ID = /^blk-[a-z0-9]{8,}$/;
const FRAMING = new Set(["title", "outline", "section", "closing"]);
const OBJECTIVES = /^(?:chapter )?learning objectives\s*:?\s*$/i;

/** The ids a `from:` line names: [{ doc: path|null, id }] (doc null: the chapter's study guide); bad tokens kept as such. */
export function parseFrom(list) {
  return String(list || "").split(/[\s,]+/).filter(Boolean).map((tok) => {
    const i = tok.lastIndexOf("#");
    const doc = i > 0 ? tok.slice(0, i) : null, id = i > 0 ? tok.slice(i + 1) : tok;
    return { token: tok, doc, id, ok: BLOCK_ID.test(id) && (doc == null || (/\.md$/.test(doc) && !doc.includes("..") && !doc.startsWith("/"))) };
  });
}

/** A slide's own text without its notes region and without the provenance comment (what the fidelity check reads). */
const contentOf = (slide) => [slide.kind === "normal" && slide.title ? `## ${slide.title}` : "", ...slide.regions.filter((r) => !/^(?:notes|footer)$/i.test(r.name)).map((r) => r.markdown)].filter(Boolean).join("\n\n").replace(new RegExp(FROM_LINE.source, "gm"), "");

/**
 * The slides of a deck: [{ n (1-based), line, endLine, template, framing, objectives, title, id, from: [ref]|null,
 * fromLine, layoutSpec, layout, regions, content, raw }]. A slide whose kind is a framing template, or whose title is the
 * learning objectives, is `framing` (it cites no block).
 */
export function deckSlides(text) {
  let deck; try { deck = parseDeck(String(text || "")); } catch { return []; }
  return (deck.slides || []).map((s, i) => {
    const raw = String(s.raw || "");
    const m = FROM_LINE.exec(raw);
    const objectives = OBJECTIVES.test(String(s.title || "").trim());
    const framing = (s.kind === "template" && FRAMING.has(s.template)) || objectives;
    const fromLine = m ? (s.span?.line ?? 1) + raw.slice(0, m.index).split("\n").length - 1 : null;
    return { n: i + 1, line: s.span?.line ?? null, endLine: s.span?.endLine ?? null, template: s.template || null, kind: s.kind, framing, objectives,
      title: s.title || "", id: s.options?.id && BLOCK_ID.test(s.options.id) ? s.options.id : null, from: m ? parseFrom(m[1]) : null, fromLine,
      layoutSpec: s.layoutSpec || "", layout: s.layout || null, regions: s.regions || [], content: contentOf(s), raw };
  });
}

/**
 * The sections of a study guide (or any md document) that carry an FC-02 id: Map(id → { id, text, start, end, line,
 * endLine, depth, duplicate, fingerprint }). A section is the heading and everything up to the next heading of its level
 * or above (its subsections included). Ids on deeper headings resolve to their own sections.
 */
export function idSections(text) {
  const src = String(text || ""), out = new Map();
  for (let depth = 2; depth <= 6; depth++) {
    let blocks; try { blocks = splitBlocks(src, { kind: "md", unit: "section", depth }); } catch { continue; }
    for (const b of blocks) {
      if (b.type !== "section" || !b.id || out.has(b.id)) continue;
      const body = src.slice(b.start, b.end);
      out.set(b.id, { id: b.id, text: body, start: b.start, end: b.end, line: b.line, endLine: b.line + body.replace(/\n+$/, "").split("\n").length - 1, depth, duplicate: !!b.duplicate, fingerprint: b.fingerprint });
    }
  }
  return out;
}

/** Every `##` section of a document, with its id when it has one: [{ heading, id, line, endLine, text }] (the preamble
 *  before the first `##` heading left out). */
export function topSections(text) {
  const src = String(text || "");
  let blocks; try { blocks = splitBlocks(src, { kind: "md", unit: "section", depth: 2 }); } catch { return []; }
  return blocks.filter((b) => b.type === "section").map((b) => {
    const body = src.slice(b.start, b.end), first = body.split("\n")[0];
    return { heading: first, level: (/^(#+)/.exec(first.trim()) || ["", ""])[1].length, id: b.id || null, duplicate: !!b.duplicate, line: b.line, endLine: b.line + body.replace(/\n+$/, "").split("\n").length - 1, text: body };
  });
}

/** The deck a chapter's study guide pairs with, and back (the site type's `pairs` relation). */
export const guideOfDeck = (deck) => { const m = /^slides\/(.+?)(?:\.slides)?\.md$/.exec(deck || ""); return m ? `study-guide/${m[1]}.md` : null; };

/**
 * What a deck's slides cite, resolved: for each content slide { slide, refs: [{ token, doc, id, section|null, why }],
 * sources: [section], dangling: [ref], sourcesHash }. `textOf(rel)` reads a package file (null when absent);
 * `declared` is the set of declared document paths.
 */
export function resolveDeck(deckRel, textOf, declared = new Set()) {
  const slides = deckSlides(textOf(deckRel));
  const guideRel = guideOfDeck(deckRel);
  const cache = new Map(), sectionsOf = (rel) => { if (!cache.has(rel)) { const t = textOf(rel); cache.set(rel, t == null ? null : idSections(t)); } return cache.get(rel); };
  return slides.map((s) => {
    if (s.framing || !s.from) return { slide: s, refs: [], sources: [], dangling: [], sourcesHash: null };
    const refs = s.from.map((r) => {
      const doc = r.doc ?? guideRel;
      if (!r.ok) return { ...r, doc, section: null, why: "not a block id (blk- and at least 8 letters or digits)" };
      if (r.doc != null && !declared.has(r.doc) && r.doc !== guideRel) return { ...r, doc, section: null, why: `${r.doc} is not the chapter's study guide or a declared document` };
      const secs = sectionsOf(doc);
      if (!secs) return { ...r, doc, section: null, why: `${doc} does not exist` };
      const sec = secs.get(r.id);
      if (!sec) return { ...r, doc, section: null, why: `${doc} has no section with the id ${r.id}` };
      if (sec.duplicate) return { ...r, doc, section: null, why: `${doc} carries the id ${r.id} more than once` };
      return { ...r, doc, section: sec, why: null };
    });
    const sources = refs.filter((r) => r.section).map((r) => ({ doc: r.doc, ...r.section }));
    return { slide: s, refs, sources, dangling: refs.filter((r) => !r.section), sourcesHash: sources.length ? sha256(sources.map((x) => `${x.doc}#${x.id}\u0000${x.text}`).join("\u0001")) : null };
  });
}
/** A slide's content hash (what a condensation review is bound to). */
export const slideHash = (slide) => sha256(String(slide.content || "").replace(/\s+/g, " ").trim());
