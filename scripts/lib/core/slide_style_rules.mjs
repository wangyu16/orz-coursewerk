// The slide style check (owner 2026-11-29; design §3.6; req.slides.style): twelve advisory rules on how a content slide is
// built, from orz-slides' layout grammar and its capacity table (1280×720, the tightest theme: a single box holds 8
// bullets of about 9 words or about 110 words; a 2col/3col column 4 bullets; a quad cell 3; main-side 4/4). Deterministic;
// the limits are the course's (slide_style.mjs). Every finding is advisory: the agent's to improve, never a hold.
//   style-title-long      the title has more than titleWords words
//   style-bullets         a box holds more bullets than min(maxBullets, the box's capacity)
//   style-bullet-long     a bullet has more than bulletWords words (above sentenceWords: a sentence, not a bullet)
//   style-nesting         bullets nested deeper than maxDepth
//   style-box-words       a box has more words than boxWords (body, or a column)
//   style-one-idea        the slide cites more than maxSources blocks, or has a ### sub-heading
//   style-stacked-figure  a graphic and stackedBullets or more bullets in one box
//   style-empty-box       a declared box with no content
//   style-image-unsized   an image with no =W size
//   style-table-size      a table of more than maxRows rows or maxCols columns
//   style-overflow-risk   the estimated height is more than the box holds at minScale (a deterministic estimate; where a
//                         browser exists, orz-slides inspect --layout is the authority)
//   style-monotone        (deck) more than `monotone` of the content slides use the single box
import { deckSlides } from "./slide_provenance.mjs";
import { tablesIn } from "./fidelity.mjs";

const MATH = /\$\$[\s\S]*?\$\$|(?<!\\)\$(?!\$)(?:\\\$|[^$\n])+?(?<!\\)\$/g;
const wordsOf = (t) => (String(t).replace(MATH, " w ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\{\{[^}]*\}\}/g, " ").replace(/<!--[\s\S]*?-->/g, " ").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
const LIST = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/;
const GRAPHIC = /!\[[^\]]*\]\([^)]*\)|<img\b|\{\{\s*(?:smiles|sm|chart|mermaid|mm)\b|^\s*\$\$/m;
// the slide's content area at 1280×720 (title band and footer band out), the type the tightest theme sets
const SLIDE = { w: 1160, h: 520 }, FONT = 26, LH = 1.35, CHAR = 0.5;

/** The leaves of a layout with their box size in px: [{ name, w, h }]. */
function boxes(layout) {
  const out = [];
  const walk = (n, w, h) => {
    if (!n) return;
    if (n.kind === "region") { out.push({ name: n.name, w, h }); return; }
    const tracks = (n.tracks || []).map((t) => { const m = /^(\d+(?:\.\d+)?)(?:fr)?$/.exec(String(t).trim()); return m ? Number(m[1]) : 1; });
    const sum = tracks.reduce((a, b) => a + b, 0) || 1;
    (n.children || []).forEach((c, i) => walk(c, n.dir === "col" ? (w * (tracks[i] || 1)) / sum : w, n.dir === "row" ? (h * (tracks[i] || 1)) / sum : h));
  };
  walk(layout || { kind: "region", name: "body" }, SLIDE.w, SLIDE.h);
  return out;
}
/** The capacity class of a box in a layout of `n` boxes. */
function capacityOf(spec, n, cap) {
  if (n <= 1) return { bullets: cap.body, words: "body" };
  if (/^main-side/.test(spec)) return { bullets: cap.side, words: "column" };
  if (/^quad/.test(spec) || n >= 4) return { bullets: cap.cell, words: "column" };
  return { bullets: cap.column, words: "column" };
}
/** The estimated height of a box's content in px. */
function heightOf(md, w) {
  const perLine = Math.max(1, Math.floor(w / (FONT * CHAR) / 6));
  let h = 0;
  const lines = String(md).split("\n");
  for (const l of lines) {
    const t = l.trim();
    if (!t || /^<!--/.test(t)) continue;
    const img = /!\[[^\]]*\]\([^)\s]+(?:\s+=(\d*)x?(\d*))?/.exec(t);
    if (img) { const W = Number(img[1]) || 0, H = Number(img[2]) || 0; h += H ? H * (1280 / 960) : W ? Math.min(W, w) * 0.6 : 240; continue; }
    if (/^\{\{\s*(?:chart|mermaid|mm)\b/.test(t)) { h += 300; continue; }
    if (/^\{\{\s*(?:smiles|sm)\b/.test(t)) { h += 200; continue; }
    if (/^\$\$/.test(t)) { h += 2 * FONT * LH; continue; }
    if (/^\|/.test(t)) { h += FONT * LH * 1.2; continue; }
    if (/^#{1,6}\s/.test(t)) { h += FONT * LH * 1.2; continue; }
    h += Math.max(1, Math.ceil(wordsOf(t) / perLine)) * FONT * LH;
  }
  return h;
}

/** The style findings of one deck: { slides: [{ n, line, title, codes: [{ code, detail }] }], monotone: null|{ share, single, content } }. */
export function deckStyle(text, style) {
  const slides = deckSlides(text), out = [];
  const content = slides.filter((s) => !s.framing && s.kind === "normal");
  for (const s of content) {
    const codes = [], add = (code, detail) => codes.push({ code, detail });
    const tw = wordsOf(s.title);
    if (tw > style.titleWords) add("style-title-long", `the title has ${tw} words (at most ${style.titleWords})`);
    if ((s.from || []).length > style.maxSources) add("style-one-idea", `it cites ${s.from.length} blocks (at most ${style.maxSources}): one idea per slide`);
    else if (/^\s*###\s/m.test(s.content)) add("style-one-idea", "it has a ### sub-heading: one idea per slide");
    const bx = boxes(s.layout), declared = new Map(s.regions.map((r) => [r.name, r]));
    const leaves = bx.filter((b) => !/^(?:notes|footer|float)$/i.test(b.name));
    for (const b of leaves) {
      const r = declared.get(b.name), md = String(r?.markdown || "").replace(/^[ \t]*<!--[\s\S]*?-->[ \t]*$/gm, "").trim();
      const where = leaves.length > 1 ? `box ${b.name}` : "the slide";
      if (!md) { if (leaves.length > 1) add("style-empty-box", `${where} is declared and empty`); continue; }
      const cap = capacityOf(s.layoutSpec, leaves.length, style.capacity);
      const items = md.split("\n").map((l) => LIST.exec(l)).filter(Boolean);
      const indents = items.map((m) => m[1].replace(/\t/g, "  ").length), base = Math.min(...indents, Infinity);
      const top = items.filter((m, i) => indents[i] === base);
      const limit = Math.min(style.maxBullets, cap.bullets);
      if (top.length > limit) add("style-bullets", `${where} has ${top.length} bullets (at most ${limit})`);
      const long = items.map((m) => wordsOf(m[2])).filter((n) => n > style.bulletWords);
      if (long.length) add("style-bullet-long", `${long.length} bullet(s) of ${Math.max(...long)} words or so (at most ${style.bulletWords})${Math.max(...long) > style.sentenceWords ? ": a sentence, not a bullet" : ""}`);
      const depth = items.length ? Math.max(...indents.map((x) => Math.round((x - base) / 2))) : 0;
      if (depth > style.maxDepth) add("style-nesting", `${where} nests bullets ${depth} levels deep (at most ${style.maxDepth})`);
      const words = wordsOf(md), maxWords = cap.words === "body" ? style.boxWordsBody : style.boxWordsColumn;
      if (words > maxWords) add("style-box-words", `${where} has ${words} words (at most ${maxWords})`);
      if (GRAPHIC.test(md) && top.length >= style.stackedBullets) add("style-stacked-figure", `${where} stacks a graphic with ${top.length} bullets: put the graphic in its own box (main-side, or 2col)`);
      const unsized = (md.match(/!\[[^\]]*\]\(\s*[^)\s]+\s*\)/g) || []).length;
      if (unsized) add("style-image-unsized", `${unsized} image(s) without a size (=W)`);
      for (const t of tablesIn(md)) if (t.rows.length > style.maxRows || t.header.length > style.maxCols) add("style-table-size", `a table of ${t.rows.length} rows and ${t.header.length} columns (at most ${style.maxRows} × ${style.maxCols})`);
      const est = heightOf(md, b.w);
      if (est > b.h / style.minScale) add("style-overflow-risk", `${where} needs about ${Math.round(est)} px of the ${Math.round(b.h)} it has (an estimate: shrinking below ${style.minScale} would be needed)`);
    }
    if (codes.length) out.push({ n: s.n, line: s.line, title: s.title, codes });
  }
  const single = content.filter((s) => boxes(s.layout).filter((b) => !/^(?:notes|footer|float)$/i.test(b.name)).length <= 1).length;
  const monotone = content.length >= 5 && single / content.length > style.monotone ? { share: Number((single / content.length).toFixed(2)), single, content: content.length } : null;
  return { slides: out, monotone };
}
