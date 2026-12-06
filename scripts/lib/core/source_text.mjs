// The text of a registered source (v1.4.0; req.sources.anchor), in pure JavaScript so it runs in an Alembic job (no
// Poppler, no unzip, nothing native):
//   .pdf                       unpdf (pdf.js built for servers; MIT; ~3.5 MB installed, no dependencies): the text layer of
//                              every page, pages apart by a blank line. A scanned book with no text layer gives no text,
//                              and is listed as unreadable (nothing is guessed).
//   .docx                      the zip read here (node:zlib's inflateRaw), word/document.xml's paragraphs, tabs and breaks
//   .txt .md .markdown .csv .tex   UTF-8 as it is
//   .html .htm                 the text, scripts and styles left out, entities decoded
// Any other kind is not a text Coursewerk can read: listed as unreadable. Whitespace is folded as prepare_source_corpus.mjs
// folds it, so the same file always gives the same text (the pin's hash).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

export const TEXT_KINDS = Object.freeze([".pdf", ".docx", ".txt", ".md", ".markdown", ".csv", ".tex", ".html", ".htm"]);
/** The largest file read (a whole textbook is 50–100 MB; Alembic's largest private file is 95 MB). */
export const MAX_SOURCE_BYTES = 128 * 1024 * 1024;
const MAX_INFLATED = 64 * 1024 * 1024;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const decodeEntities = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch { return " "; } }
  return ENTITIES[e.toLowerCase()] ?? m;
});
/** Fold whitespace the way the source corpus does. */
export const foldText = (t) => String(t).replace(/\r\n?/g, "\n").replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
export const wordCount = (t) => (String(t).match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;

/** One entry of a zip archive, as bytes (stored or deflated), or null when it is not there. */
export function zipEntry(buf, name) {
  // the end of central directory record: its signature within the last 64 KB + 22 bytes
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < count; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error("the zip's directory is damaged");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const entry = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (entry !== name) continue;
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new Error("the zip entry is damaged");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    if (usize > MAX_INFLATED) throw new Error("the document is too large to read");
    if (method === 0) return Buffer.from(data);
    if (method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_INFLATED });
    throw new Error(`the zip entry uses a compression this reader does not know (${method})`);
  }
  return null;
}

/** The text of a Word document's main part (word/document.xml): paragraphs as lines, tabs and breaks kept. */
export function docxText(buf) {
  const xml = zipEntry(buf, "word/document.xml");
  if (!xml) throw new Error("no word/document.xml: not a Word document");
  const s = xml.toString("utf8")
    .replace(/<w:tab\b[^>]*\/>/g, "\t").replace(/<w:(?:br|cr)\b[^>]*\/>/g, "\n").replace(/<\/w:p>/g, "\n")
    .replace(/<w:instrText\b[\s\S]*?<\/w:instrText>/g, "").replace(/<[^>]+>/g, "");
  return decodeEntities(s);
}

/** The text of an HTML page: scripts, styles and comments left out, block ends as line breaks, entities decoded. */
export function htmlText(s) {
  return decodeEntities(String(s).replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|pre)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " "));
}

let unpdf = null;
/** The text layer of a PDF, page by page (pages apart by a blank line). */
export async function pdfText(buf) {
  unpdf ||= await import("unpdf");
  const doc = await unpdf.getDocumentProxy(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  try {
    const r = await unpdf.extractText(doc, { mergePages: false });
    return { text: (r.text || []).join("\n\n"), pages: r.totalPages };
  } finally { try { await doc.destroy?.(); } catch { /* nothing to release */ } }
}
/** The version of the PDF reader, for the pin's extractor record. */
export function pdfReader() {
  try { return `unpdf@${JSON.parse(fs.readFileSync(new URL("../../../node_modules/unpdf/package.json", import.meta.url), "utf8")).version}`; } catch { return "unpdf"; }
}

/**
 * Read a file's text. Returns { ok: true, text, format, via, words, pages? } or { ok: false, format, reason } — never throws.
 */
export async function sourceText(file) {
  const format = path.extname(file).toLowerCase();
  try {
    if (!TEXT_KINDS.includes(format)) return { ok: false, format, reason: `a ${format || "file without an extension"} is not a text Coursewerk can read (it reads ${TEXT_KINDS.join(" ")})` };
    const st = fs.statSync(file);
    if (st.size > MAX_SOURCE_BYTES) return { ok: false, format, reason: `larger than ${MAX_SOURCE_BYTES / 1024 / 1024} MB` };
    const buf = fs.readFileSync(file);
    let text, via, pages;
    if (format === ".pdf") { const r = await pdfText(buf); text = r.text; pages = r.pages; via = pdfReader(); }
    else if (format === ".docx") { text = docxText(buf); via = "docx-xml"; }
    else if (format === ".html" || format === ".htm") { text = htmlText(buf.toString("utf8")); via = "html-text"; }
    else { text = buf.toString("utf8"); via = "utf8"; }
    text = foldText(text);
    const words = wordCount(text);
    if (!words) return { ok: false, format, reason: format === ".pdf" ? "the PDF has no text layer (a scanned book needs its text recognised first)" : "no text in it" };
    return { ok: true, text, format, via, words, ...(pages ? { pages } : {}) };
  } catch (e) {
    return { ok: false, format, reason: `could not be read: ${String(e?.message || e).slice(0, 200)}` };
  }
}
