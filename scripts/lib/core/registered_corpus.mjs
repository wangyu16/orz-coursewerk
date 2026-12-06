// The registered sources as pinned texts (v1.4.0; owner 2026-12-05; req.sources.anchor). The files the instructor
// registered (sources.mjs) become the source corpus the verification uses, beside (never inside) a declared corpus:
//   inputs/REGISTERED.json                       { schemaVersion: 1, sources: [{ sourceId, path, registeredAs, fileSha256,
//                                                sha256, textPath, extractor, words, pages? }], unreadable: [{ path, reason }],
//                                                missing: [registered paths with no file] }
//   inputs/.coursewerk-registered-text/<h>.txt   the text of each, read by source_text.mjs
// The source id is the file's own path (private/files/…). Each file is pinned by its content: `fileSha256` (the bytes) and
// `sha256` (the text read from them). A changed file is a new pin under the same id, so evidence quoted from the old text
// no longer matches (ms1-sources: "quoted from another version of the text") and the thorough check checks those facts
// again against the new text (staleRegisteredEvidence).
// Where: with a corpus given (--inputs), into it (SOURCE_CORPUS.json and REFERENCES.json are left as they are); without
// one, into a cache outside the course ($COURSEWERK_SOURCES_CACHE, else the system's temporary folder), so an Alembic job
// pushes nothing of it. What has been read is kept there by the file's hash: a file is read once, however often the gate
// runs. Reading happens in a child process (source_extract_worker.mjs), so the synchronous gate can pin too.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readLogText } from "../records/log.mjs";
import { recordFile } from "../records/paths.mjs";
import { coveredFiles, loggedSources } from "./sources.mjs";

export const REGISTERED_FILE = "REGISTERED.json";
export const REGISTERED_TEXT_DIR = ".coursewerk-registered-text";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.join(HERE, "source_extract_worker.mjs");
const VERSION = (() => { try { return fs.readFileSync(path.join(HERE, "../../../VERSION"), "utf8").trim(); } catch { return null; } })();
const sha256 = (x) => crypto.createHash("sha256").update(x).digest("hex");

/** Where the registered corpus of this course is kept when no corpus is given. */
export function sourcesCache(root, base = process.env.COURSEWERK_SOURCES_CACHE || path.join(os.tmpdir(), "coursewerk-sources")) {
  return path.join(base, sha256(path.resolve(root)).slice(0, 16));
}
function writeIfChanged(file, text) {
  try { if (fs.readFileSync(file, "utf8") === text) return; } catch { /* new */ }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

/** A file's content hash, reused while its size, inode and modification time are unchanged. */
function fileHash(full, marks) {
  const st = fs.statSync(full), key = `${st.size}:${st.ino}:${st.mtimeMs}`;
  if (marks[full]?.key === key) return marks[full].sha;
  const h = crypto.createHash("sha256");
  const fd = fs.openSync(full, "r"), chunk = Buffer.alloc(4 * 1024 * 1024);
  try { let n; while ((n = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) h.update(chunk.subarray(0, n)); } finally { fs.closeSync(fd); }
  const sha = h.digest("hex");
  marks[full] = { key, sha };
  return sha;
}

/**
 * Pin the registered sources and return the corpus folder to use: `inputsDir` (given) with them added, or the course's
 * cache folder; `inputsDir` unchanged (null when none) when nothing is registered. Never throws: a course whose log cannot
 * be read, or a cache that cannot be written, gets `inputsDir` back as it was.
 * Returns { dir, registered: n of registrations, files: n pinned, unreadable: [{ path, reason }], missing: [paths] } with
 * `{ withSummary: true }`, else the folder alone.
 */
export function registeredInputs(root, inputsDir = null, { cacheBase = undefined, withSummary = false } = {}) {
  const none = withSummary ? { dir: inputsDir, registered: 0, files: 0, unreadable: [], missing: [] } : inputsDir;
  let register;
  try { register = loggedSources(readLogText(root)); } catch { return none; }
  const given = inputsDir ? path.resolve(inputsDir) : null;
  if (!register.size) {
    // nothing registered (or no longer): a corpus that held registered pins holds none now
    if (given && fs.existsSync(path.join(given, REGISTERED_FILE))) { try { writeIfChanged(path.join(given, REGISTERED_FILE), JSON.stringify({ schemaVersion: 1, sources: [], unreadable: [], missing: [] }, null, 2) + "\n"); } catch { /* left as it was */ } }
    return none;
  }
  try {
    const work = sourcesCache(root, cacheBase), extracted = path.join(work, "extracted");
    const dir = given || path.join(work, "inputs");
    fs.mkdirSync(extracted, { recursive: true }); fs.mkdirSync(dir, { recursive: true });
    const marksFile = path.join(work, "marks.json"), marks = readJson(marksFile) || {};
    // every covered file, with the registration that covers it (the first, in the order they were registered)
    const files = new Map(), missing = [];
    for (const e of register.values()) {
      const fs_ = coveredFiles(root, e);
      if (!fs_.length) missing.push(e.path);
      for (const f of fs_) if (!files.has(f)) files.set(f, e.path);
    }
    const hashes = new Map(), todo = [];
    for (const f of files.keys()) {
      const full = recordFile(root, f), h = fileHash(full, marks);
      hashes.set(f, h);
      if (!fs.existsSync(path.join(extracted, `${h}.json`)) && !todo.some((t) => t.out.endsWith(h))) todo.push({ file: full, out: path.join(extracted, h) });
    }
    if (todo.length) {
      const r = spawnSync(process.execPath, [WORKER], { input: JSON.stringify(todo), encoding: "utf8", timeout: 15 * 60_000, maxBuffer: 16 * 1024 * 1024 });
      if (r.status !== 0) for (const t of todo) if (!fs.existsSync(`${t.out}.json`)) fs.writeFileSync(`${t.out}.json`, JSON.stringify({ ok: false, reason: `could not be read: ${String(r.stderr || r.error?.message || "the reader stopped").trim().slice(-200)}`, transient: true }) + "\n");
    }
    writeIfChanged(marksFile, JSON.stringify(marks) + "\n");
    const sources = [], unreadable = [], keep = new Set();
    for (const [f, as] of files) {
      const h = hashes.get(f), metaFile = path.join(extracted, `${h}.json`), meta = readJson(metaFile);
      const text = meta?.ok ? (() => { try { return fs.readFileSync(path.join(extracted, `${h}.txt`), "utf8"); } catch { return null; } })() : null;
      if (!meta?.ok || text == null) {
        unreadable.push({ path: f, reason: meta?.reason || "could not be read" });
        if (meta?.transient) fs.rmSync(metaFile, { force: true }); // a reader that stopped is tried again next time
        continue;
      }
      const name = `${sha256(f).slice(0, 16)}.txt`, textPath = `${REGISTERED_TEXT_DIR}/${name}`;
      writeIfChanged(path.join(dir, textPath), text);
      keep.add(name);
      sources.push({ sourceId: f, path: f, registeredAs: as, fileSha256: h, sha256: sha256(text), textPath,
        extractor: { tool: "coursewerk", ...(VERSION ? { version: VERSION } : {}), format: meta.format, via: meta.via }, words: meta.words, ...(meta.pages ? { pages: meta.pages } : {}) });
    }
    // texts no registered file holds any more leave the corpus (the snapshot reads every file in it)
    const tdir = path.join(dir, REGISTERED_TEXT_DIR);
    for (const n of fs.existsSync(tdir) ? fs.readdirSync(tdir) : []) if (!keep.has(n)) fs.rmSync(path.join(tdir, n), { force: true });
    writeIfChanged(path.join(dir, REGISTERED_FILE), JSON.stringify({ schemaVersion: 1, sources, unreadable, missing }, null, 2) + "\n");
    return withSummary ? { dir, registered: register.size, files: sources.length, unreadable, missing } : dir;
  } catch { return none; }
}

/** The registered pins of a corpus folder (REGISTERED.json), or null. */
export const readRegistered = (inputsDir) => (inputsDir ? readJson(path.join(inputsDir, REGISTERED_FILE)) : null);
