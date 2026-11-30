// The slide fidelity check (owner 2026-11-29; design §3.4; req.slides.fidelity): every graphic unit on a slide — a
// formula, an equation, an mhchem expression, a SMILES string, a figure, a table — appears in the study-guide blocks the
// slide cites. Slides copy graphic units verbatim; they condense statements, never formulas. Deterministic, no AI.
//
// Extraction (a slide's content, notes left out; the union of its source blocks):
//   math    every $…$ / $$…$$ span (the house MATH reading), \ce{} included
//   smiles  the argument of {{smiles …}} / {{sm …}}
//   figure  image targets resolved to a package path (size, alt text and caption ignored); {{chart}} / {{mermaid}} bodies
//   table   GFM tables: header row and body rows, cells split on unescaped |
//   number  (advisory) numbers outside math with two or more significant digits, or with a unit
// Matching, in order, the first match winning:
//   M0  equal after a light normalization (delimiters, outer space, space runs, spaces next to a non-letter outside \ce{}
//       and \text{}, a trailing . or , of display math, \, \; \: \! \quad \qquad \displaystyle, empty {}, \dfrac|\tfrac →
//       \frac, \left( \right) → ( )). Inside \ce{} only space runs collapse: in mhchem a space carries meaning (A + B is a
//       sum, A+ a charge). \cdot vs \times, \mathrm vs \text, and any letter, digit, charge or arrow are never folded;
//   M1  the same rendering: both rendered by KaTeX with mhchem as MathML, the annotation stripped, compared;
//   M2  part of a source formula (math only): a \ce{} expression whose every species (coefficients kept) is a species of
//       some \ce{} in the sources; other math whose M0 form is a substring of a source's M0 form at token boundaries.
//   SMILES: the exact string after trimming (never canonicalized: copy the source's string). Figure: the same resolved
//   path; a chart or Mermaid body equal line by line (trimmed, blank lines dropped). Table: the header row equals a source
//   table's header cell by cell, and each body row equals a row of that table, in source order (a subset of rows, never of
//   columns).
// A mismatch names the span and the nearest source formula (the smallest edit distance over the M0 forms).
import path from "node:path";
import katex from "katex";
import "katex/contrib/mhchem";

const MATH = /\$\$[\s\S]*?\$\$|(?<!\\)\$(?!\$)(?:\\\$|[^$\n]|\n(?![ \t]*\n))+?(?<!\\)\$/g;
const blank = (m) => m.replace(/[^\n]/g, " ");
/** What is not content for the check: comments, fenced and inline code, the format-1 header. Offsets kept. */
function masked(text) {
  return String(text || "")
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/\{\{nyml[\s\S]*?\n\}\}/g, blank)
    .replace(/^[ \t]{0,3}(```|~~~)[\s\S]*?^[ \t]{0,3}\1[ \t]*$/gm, blank)
    .replace(/`[^`\n]*`/g, blank);
}
const lineAt = (text, i) => String(text).slice(0, i).split("\n").length;

// ---- extraction ----------------------------------------------------------------------------------------------------
/** The graphic units of a text: { math: [{ tex, display, line }], smiles, figures: [{ kind, key, line }], tables, numbers }.
 *  `rel` is the text's package path (image targets resolve against it). */
export function extractGraphics(text, rel = "") {
  const src = masked(text);
  const out = { math: [], smiles: [], figures: [], tables: [], numbers: [] };
  // diagram and directive bodies first, masked so their contents are not read as math or prose
  let rest = src;
  // the older closed form ({{mermaid}} … {{/mermaid}}) first, then the directive form ({{mermaid … }})
  for (const m of src.matchAll(/\{\{(mermaid|mm|chart)\}\}([\s\S]*?)\{\{\/\1\}\}/g)) {
    out.figures.push({ kind: m[1] === "chart" ? "chart" : "mermaid", key: bodyKey(m[2]), raw: m[0], line: lineAt(src, m.index) });
    rest = rest.slice(0, m.index) + blank(m[0]) + rest.slice(m.index + m[0].length);
  }
  for (const m of rest.matchAll(/\{\{\s*(mermaid|mm|chart)\b([\s\S]*?)\}\}/g)) {
    out.figures.push({ kind: m[1] === "chart" ? "chart" : "mermaid", key: bodyKey(m[2]), raw: m[0], line: lineAt(rest, m.index) });
    rest = rest.slice(0, m.index) + blank(m[0]) + rest.slice(m.index + m[0].length);
  }
  for (const m of rest.matchAll(/\{\{\s*(?:smiles|sm)\s+([^}]*?)\s*\}\}/g)) {
    out.smiles.push({ text: m[1].trim(), raw: m[0], line: lineAt(rest, m.index) });
    rest = rest.slice(0, m.index) + blank(m[0]) + rest.slice(m.index + m[0].length);
  }
  for (const m of rest.matchAll(/!\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+=[0-9]*x?[0-9]*)?(?:\s+"[^"]*")?\s*\)/g)) {
    out.figures.push({ kind: "image", key: resolveTarget(m[2], rel), raw: m[0], line: lineAt(rest, m.index) });
  }
  for (const m of rest.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    out.figures.push({ kind: "image", key: resolveTarget(m[1] ?? m[2] ?? m[3], rel), raw: m[0], line: lineAt(rest, m.index) });
  }
  for (const m of rest.matchAll(MATH)) {
    const display = m[0].startsWith("$$");
    out.math.push({ tex: display ? m[0].slice(2, -2) : m[0].slice(1, -1), display, raw: m[0], line: lineAt(rest, m.index) });
  }
  out.tables = tablesIn(rest);
  // numbers in prose (math, images and links out)
  const prose = rest.replace(MATH, blank).replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, blank).replace(/\{\{[^}]*\}\}/g, blank);
  for (const m of prose.matchAll(/(?<![\w.,])([−-]?\d+(?:[.,]\d+)?)(\s*(?:%|°C|K\b|kJ|J\b|mol\b|M\b|atm|bar\b|Pa\b|kPa|g\b|kg\b|mg\b|L\b|mL\b|nm\b|pm\b|s\b))?/g)) {
    const digits = m[1].replace(/^[−-]/, "").replace(/[.,]/g, "").replace(/^0+/, "");
    if (digits.length >= 2 || m[2]) out.numbers.push({ text: m[0].trim(), value: m[1].replace("−", "-").replace(",", "."), line: lineAt(prose, m.index) });
  }
  return out;
}
const bodyKey = (b) => String(b).split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
/** An image target as a package path ("../assets/x.png" from "slides/ch.slides.md" → "assets/x.png"); a remote target as is. */
export function resolveTarget(target, rel) {
  const t = String(target || "").trim().replace(/^<|>$/g, "").split("#")[0].split("?")[0];
  if (/^(?:[a-z]+:)?\/\//i.test(t) || /^data:/i.test(t)) return t;
  let p; try { p = decodeURIComponent(t); } catch { p = t; }
  return path.posix.normalize(path.posix.join(path.posix.dirname(rel || "x"), p)).replace(/^\.\//, "");
}
/** GFM tables: [{ header: [cell], rows: [[cell]], line }]. */
export function tablesIn(text) {
  const lines = String(text).split("\n"), out = [];
  const cells = (l) => l.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!/\|/.test(lines[i]) || !/^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) continue;
    const t = { header: cells(lines[i]), rows: [], line: i + 1 };
    let k = i + 2;
    while (k < lines.length && /\|/.test(lines[k]) && lines[k].trim()) { t.rows.push(cells(lines[k])); k++; }
    out.push(t); i = k - 1;
  }
  return out;
}

// ---- normalization and matching -----------------------------------------------------------------------------------
/** Split TeX into protected groups (\ce{…}, \text{…}: their braces matched) and the rest. */
function segments(tex) {
  const out = []; let last = 0;
  const re = /\\(ce|text)\s*\{/g; let m;
  while ((m = re.exec(tex))) {
    let depth = 1, k = m.index + m[0].length;
    while (k < tex.length && depth) { if (tex[k] === "\\") { k += 2; continue; } if (tex[k] === "{") depth++; else if (tex[k] === "}") depth--; k++; }
    if (m.index > last) out.push({ keep: false, text: tex.slice(last, m.index) });
    out.push({ keep: true, cmd: m[1], text: tex.slice(m.index, k) });
    last = k; re.lastIndex = k;
  }
  if (last < tex.length) out.push({ keep: false, text: tex.slice(last) });
  return out;
}
/** M0: the light normalization (see the header). */
export function m0(tex, { display = false } = {}) {
  let s = String(tex).trim();
  s = s.replace(/\\(?:displaystyle|qquad|quad)(?![A-Za-z])/g, " ").replace(/\\[,;:!]/g, " ");
  s = s.replace(/\\[dt]frac(?![A-Za-z])/g, "\\frac").replace(/\\left\s*([([])/g, "$1").replace(/\\right\s*([)\]])/g, "$1");
  const parts = segments(s).map((p) => {
    if (p.keep) return p.text.replace(/\s+/g, " ").replace(/\\(ce|text)\s*\{\s*/, "\\$1{").replace(/\s*\}$/, "}");
    return p.text.replace(/\{\s*\}/g, "").replace(/\s+/g, " ").replace(/\s+(?=[^A-Za-z\s])/g, "").replace(/([^A-Za-z\s])\s+/g, "$1");
  });
  s = parts.join("").trim();
  if (display) s = s.replace(/[.,]\s*$/, "").trim();
  return s;
}
const mathmlCache = new Map();
/** M1: the MathML KaTeX renders (annotation stripped), or null when it does not render. */
export function mathml(tex) {
  const k = String(tex);
  if (mathmlCache.has(k)) return mathmlCache.get(k);
  let v = null;
  try { v = katex.renderToString(k, { output: "mathml", throwOnError: true, displayMode: false, strict: "ignore" }).replace(/<annotation[\s\S]*?<\/annotation>/g, "").replace(/<semantics>|<\/semantics>/g, ""); } catch { v = null; }
  if (mathmlCache.size > 5000) mathmlCache.clear();
  mathmlCache.set(k, v);
  return v;
}
/** The \ce{} bodies of a TeX span. */
export const ceBodies = (tex) => segments(String(tex)).filter((p) => p.keep && p.cmd === "ce").map((p) => p.text.replace(/^\\ce\s*\{/, "").replace(/\}$/, ""));
/** The species of an mhchem expression: split at arrows, " + " and spaces; coefficients kept. */
export function speciesOf(ce) {
  return String(ce).replace(/<=>>|<<=>|<=>|<->|->|<-|=/g, " ").split(/\s+\+\s+|\s+/).map((x) => x.trim()).filter((x) => x && x !== "+" && !/^\^|^v$/.test(x));
}
/** Is `a` a substring of `b` at token boundaries (not inside a command name or a number)? */
function partOf(a, b) {
  if (!a) return false;
  for (let i = b.indexOf(a); i >= 0; i = b.indexOf(a, i + 1)) {
    const end = i + a.length;
    // a number continues through its decimal point: "8\times10^{-5}" is not part of "1.8\times10^{-5}"
    const numBefore = i >= 2 && /[.,]/.test(b[i - 1]) && /\d/.test(b[i - 2]) && /\d/.test(a[0]);
    const numAfter = end + 1 < b.length && /[.,]/.test(b[end]) && /\d/.test(b[end + 1]) && /\d/.test(a[a.length - 1]);
    const before = !numBefore && (i === 0 || !/[A-Za-z0-9]/.test(b[i - 1]) || !/[A-Za-z0-9]/.test(a[0]));
    const after = !numAfter && (end === b.length || !/[A-Za-z0-9]/.test(b[end]) || !/[A-Za-z0-9]/.test(a[a.length - 1]));
    // a command name continues with letters: "\Delta" is not part of "\DeltaH"
    const cmd = !/\\[A-Za-z]*$/.test(a) || end === b.length || !/[A-Za-z]/.test(b[end]);
    if (before && after && cmd) return true;
  }
  return false;
}
/** How a slide formula matches the sources' formulas: "M0" | "M1" | "M2" | null. */
export function matchMath(span, sources) {
  const a = m0(span.tex, span);
  const forms = sources.map((x) => ({ x, n: m0(x.tex, x) }));
  if (forms.some((f) => f.n === a)) return "M0";
  const ma = mathml(a);
  if (ma && forms.some((f) => mathml(f.n) === ma)) return "M1";
  const ce = ceBodies(a);
  if (ce.length && segments(a).every((p) => p.keep && p.cmd === "ce" || !p.text.trim())) {
    const have = new Set(forms.flatMap((f) => ceBodies(f.n).flatMap(speciesOf)));
    if (ce.flatMap(speciesOf).every((sp) => have.has(sp))) return "M2";
  }
  if (forms.some((f) => f.n.length > a.length && partOf(a, f.n))) return "M2";
  return null;
}
/** Levenshtein distance (bounded inputs). */
export function editDistance(a, b) {
  a = String(a).slice(0, 400); b = String(b).slice(0, 400);
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]; prev[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = prev[j]; prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1)); diag = t; }
  }
  return prev[b.length];
}
/** The source formula nearest a slide formula (smallest edit distance over the M0 forms), or null. */
export function nearestMath(span, sources) {
  const a = m0(span.tex, span);
  let best = null;
  for (const x of sources) { const d = editDistance(a, m0(x.tex, x)); if (!best || d < best.distance) best = { ...x, distance: d }; }
  return best;
}
const cellKey = (c) => { const t = String(c).trim(); const m = /^\$\$?([\s\S]*?)\$\$?$/.exec(t); return m ? `$${m0(m[1])}` : t.replace(/\s+/g, " "); };
const rowKey = (r) => r.map(cellKey).join("\u0001");
/** Does a slide table match a source table (same header, rows a subset in source order)? */
export function matchTable(t, sources) {
  for (const s of sources) {
    if (rowKey(t.header) !== rowKey(s.header)) continue;
    const src = s.rows.map(rowKey); let k = 0, ok = true;
    for (const r of t.rows.map(rowKey)) { const at = src.indexOf(r, k); if (at < 0) { ok = false; break; } k = at + 1; }
    if (ok) return true;
  }
  return false;
}
const numberKey = (v) => { const n = Number(String(v).replace(/[^0-9.eE+-]/g, "")); return Number.isFinite(n) ? String(n) : String(v); };
const numbersOf = (text) => new Set((String(text).match(/[−-]?\d+(?:[.,]\d+)?/g) || []).map((x) => numberKey(x.replace("−", "-").replace(",", "."))));

/**
 * Compare a slide's graphic units with its sources' (`sources`: [{ text, rel, id? }]). Returns
 * { mismatches: [{ kind: math|smiles|figure|table, span, line, nearest?: { text, id, rel } }], numbers: [{ text, line }],
 *   compared: n }.
 */
export function compareSlide(slideText, slideRel, sources) {
  const mine = extractGraphics(slideText, slideRel);
  const theirs = sources.map((s) => ({ s, g: extractGraphics(s.text, s.rel) }));
  const allMath = theirs.flatMap(({ s, g }) => g.math.map((m) => ({ ...m, id: s.id ?? null, rel: s.rel })));
  const out = { mismatches: [], numbers: [], compared: 0 };
  for (const m of mine.math) {
    out.compared++;
    if (matchMath(m, allMath)) continue;
    const near = nearestMath(m, allMath);
    out.mismatches.push({ kind: "math", span: m.raw, line: m.line, ...(near ? { nearest: { text: near.raw, id: near.id, rel: near.rel } } : {}) });
  }
  const smiles = new Set(theirs.flatMap(({ g }) => g.smiles.map((x) => x.text)));
  for (const x of mine.smiles) {
    out.compared++;
    if (smiles.has(x.text)) continue;
    let best = null; for (const y of theirs.flatMap(({ s, g }) => g.smiles.map((z) => ({ ...z, id: s.id ?? null, rel: s.rel })))) { const d = editDistance(x.text, y.text); if (!best || d < best.d) best = { ...y, d }; }
    out.mismatches.push({ kind: "smiles", span: x.raw, line: x.line, ...(best ? { nearest: { text: best.raw, id: best.id, rel: best.rel } } : {}) });
  }
  const figs = new Set(theirs.flatMap(({ g }) => g.figures.map((f) => `${f.kind}\u0000${f.key}`)));
  for (const f of mine.figures) {
    out.compared++;
    if (figs.has(`${f.kind}\u0000${f.key}`)) continue;
    out.mismatches.push({ kind: "figure", span: f.raw.length > 300 ? `${f.raw.slice(0, 300)}…` : f.raw, line: f.line, figure: f.kind, target: f.kind === "image" ? f.key : null });
  }
  const tables = theirs.flatMap(({ g }) => g.tables);
  for (const t of mine.tables) {
    out.compared++;
    if (matchTable(t, tables)) continue;
    out.mismatches.push({ kind: "table", span: `| ${t.header.join(" | ")} |`, line: t.line });
  }
  const have = new Set(sources.flatMap((s) => [...numbersOf(s.text)]));
  for (const n of mine.numbers) if (!have.has(numberKey(n.value))) out.numbers.push({ text: n.text, line: n.line });
  return out;
}
