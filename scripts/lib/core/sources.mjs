// Sources the teacher registers (v1.4.0; owner 2026-12-05; family SITE-TYPE-CONTRACT §5 "Sources the teacher registers",
// draft 18; req.sources.register). The teacher's own files live in the course at private/files/<name> or
// private/files/<folder>/<name> (Alembic's place, any kind of file). Not every one of them is a source: which ones are is
// the INSTRUCTOR's explicit act ("use the uploaded textbook as a source"), never inferred from a folder name, and it is
// recorded like every act that decides what verification may rely on (CLAUDE.md "Whose acts are whose", like declaring
// where verification may look):
//   the act      a steering record in the hash-chained decision log, by the instructor, in their words:
//                { event: "source-registered" | "source-unregistered", path, instructorWords }
//   the register private/coursewerk/sources.json, the contract's shape, which Alembic reads to show a Source mark:
//                { "format": 1, "sources": [{ "path": "private/files/Textbooks/" | "private/files/x.pdf", "since": "<ISO>" }] }
//                A path ending "/" is a folder: every file in it, now and later. The file only MIRRORS the logged acts
//                (red-team round 5, F2: no setting the checks rely on is taken from an unbound file): an entry the log
//                does not hold counts for nothing and the next write drops it; unknown keys (top level and per entry)
//                are kept.
// What a registered source is for: the pinned texts the facts are checked against (registered_corpus.mjs). Its id, in
// evidence and in the pinned corpus, is the file's own path (private/files/…), so a cited source is known to be registered
// from the path alone.
import fs from "node:fs";
import path from "node:path";
import { appendLogRecord, parseLog, readLogText, verifyLog } from "../records/log.mjs";
import { hasVisibleWords } from "../records/words.mjs";
import { recordFile } from "../records/paths.mjs";

export const SOURCES_REGISTRY = "private/coursewerk/sources.json";
export const FILES_ROOT = "private/files/";
export const SOURCE_EVENTS = Object.freeze(["source-registered", "source-unregistered"]);

/**
 * A registered path, checked: under private/files/, no "..", "." or empty segment, no backslash, no control character; a
 * folder ends with "/" (private/files/ itself is not one: name a file or one folder). Returns { path, folder } or throws
 * with the reason.
 */
export function sourcePath(p) {
  const s = String(p ?? "").trim();
  if (!s) throw new Error("name the file or folder: --path private/files/<name> or private/files/<folder>/");
  if (/[\u0000-\u001f\u007f\\]/.test(s)) throw new Error(`${JSON.stringify(s.slice(0, 80))} has a backslash or a control character`);
  if (!s.startsWith(FILES_ROOT)) throw new Error(`a source is one of the teacher's files: its path starts with ${FILES_ROOT} (not ${JSON.stringify(s.slice(0, 80))})`);
  const folder = s.endsWith("/");
  const rest = s.slice(FILES_ROOT.length, folder ? -1 : undefined);
  if (!rest) throw new Error(`name one file or one folder under ${FILES_ROOT}, not the whole of it`);
  const parts = rest.split("/");
  if (parts.some((x) => x === "" || x === "." || x === "..")) throw new Error(`${JSON.stringify(s.slice(0, 80))} has an empty, "." or ".." part`);
  return { path: s, folder };
}
/** Is this path one a registration could name (sourcePath accepts it)? */
export const isSourcePath = (p) => { try { sourcePath(p); return true; } catch { return false; } };

const records = (logText) => (verifyLog(logText).length ? [] : parseLog(logText));

/**
 * The register as the instructor's logged acts make it: Map(path → { path, folder, since, seq, words }), in the order the
 * paths were first registered. A log that does not verify registers nothing (fail-safe: nothing becomes evidence).
 */
export function loggedSources(logText) {
  return registerOf(records(logText));
}
/** The register the given (already verified) log records make: as loggedSources. */
export function registerOf(logRecords) {
  const out = new Map();
  for (const r of logRecords || []) {
    if (r.type !== "steering" || r.party?.role !== "instructor" || !SOURCE_EVENTS.includes(r.payload?.event) || !isSourcePath(r.payload?.path)) continue;
    const p = r.payload.path;
    if (r.payload.event === "source-registered") { if (!out.has(p)) out.set(p, { path: p, folder: p.endsWith("/"), since: r.at, seq: r.seq, words: r.payload.instructorWords ?? null }); }
    else out.delete(p);
  }
  return out;
}

/** Does the register cover this file path (a registered file, or a file anywhere under a registered folder)? */
export function covers(register, file) {
  const f = String(file ?? "");
  if (!f.startsWith(FILES_ROOT) || f.endsWith("/")) return false;
  for (const s of register.values()) if (s.folder ? f.startsWith(s.path) : f === s.path) return true;
  return false;
}
/** May this id (a cited source) be a registered source: a file path under private/files/ the register covers? */
export const isRegisteredSource = (register, id) => covers(register, id);

/** Every file under a folder of the course (hidden files and system litter left out), as course paths, sorted. */
function filesUnder(root, rel) {
  const dir = recordFile(root, rel), out = [];
  const walk = (d, r) => {
    let entries; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const full = path.join(d, e.name), rr = `${r}${e.name}`;
      if (e.isDirectory()) walk(full, `${rr}/`);
      else if (e.isFile()) out.push(rr);
    }
  };
  walk(dir, rel);
  return out.sort();
}

/** The files a registered path covers now: a folder's files (any depth), or the file itself when it exists. */
export function coveredFiles(root, entry) {
  if (entry.folder) return filesUnder(root, entry.path);
  try { return fs.statSync(recordFile(root, entry.path)).isFile() ? [entry.path] : []; } catch { return []; }
}
/** Every file the register covers now, once each, sorted. */
export function registeredFiles(root, register = loggedSources(readLogText(root))) {
  return [...new Set([...register.values()].flatMap((e) => coveredFiles(root, e)))].sort();
}

/** The register file as it is on disk (null when absent or unreadable). */
function readRegistryFile(root) {
  try { const j = JSON.parse(fs.readFileSync(recordFile(root, SOURCES_REGISTRY), "utf8")); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; }
}

/** Rewrite the register file from the logged acts, keeping every unknown key (top level and per entry). */
export function writeSourcesRegistry(root, register = loggedSources(readLogText(root))) {
  const old = readRegistryFile(root) || {};
  const before = new Map((Array.isArray(old.sources) ? old.sources : []).filter((e) => e && typeof e === "object" && typeof e.path === "string").map((e) => [e.path, e]));
  const sources = [...register.values()].map((s) => ({ ...(before.get(s.path) || {}), path: s.path, since: s.since }));
  const out = { ...old, format: 1, sources };
  const file = recordFile(root, SOURCES_REGISTRY);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  return out;
}

function act(root, event, { path: p, words }, party) {
  if (party?.role !== "instructor") throw new Error("which files are sources is the instructor's act: record it in their name (--name) and words (--words)");
  if (!hasVisibleWords(words)) throw new Error("registering a source quotes the instructor's words (--words)");
  const { path: clean, folder } = sourcePath(p);
  if (!folder && event === "source-registered") { let dir = false; try { dir = fs.statSync(recordFile(root, clean)).isDirectory(); } catch { dir = false; } if (dir) throw new Error(`${clean} is a folder: a folder path ends with "/" (${clean}/)`); }
  const logText = readLogText(root);
  if (verifyLog(logText).length) throw new Error("the decision log does not verify: nothing can be registered until it does");
  const now = loggedSources(logText);
  if (event === "source-registered" && now.has(clean)) return { path: clean, already: true, since: now.get(clean).since, register: writeSourcesRegistry(root, now) };
  if (event === "source-unregistered" && !now.has(clean)) throw new Error(`${clean} is not registered as a source${[...now.keys()].length ? ` (registered: ${[...now.keys()].join(", ")})` : " (nothing is)"}`);
  const r = appendLogRecord(root, { type: "steering", party, payload: { event, path: clean, instructorWords: String(words).trim() } });
  const register = writeSourcesRegistry(root);
  return { path: clean, logged: r.seq, ...(event === "source-registered" ? { since: r.at } : {}), register };
}
/** The instructor registers a file or a folder as a source, in their words. Registering it again changes nothing. */
export const registerSource = (root, what, party) => act(root, "source-registered", what, party);
/** The instructor stops using a file or a folder as a source, in their words. */
export const unregisterSource = (root, what, party) => act(root, "source-unregistered", what, party);

/**
 * The register now: { registry, sources: [{ path, kind, since, files, missing }], notRegistered: [paths the file names but
 * no logged act holds], logProblem? }. `missing`: a registered file that is not there, or a registered folder that holds
 * no file (Alembic shows it as missing; nothing removes it but the instructor's act).
 */
export function listSources(root) {
  const logText = readLogText(root);
  const problems = verifyLog(logText);
  const register = loggedSources(logText);
  const sources = [...register.values()].map((e) => {
    const files = coveredFiles(root, e);
    return { path: e.path, kind: e.folder ? "folder" : "file", since: e.since, files, missing: files.length === 0 };
  });
  const file = readRegistryFile(root);
  const notRegistered = (Array.isArray(file?.sources) ? file.sources : []).map((e) => e?.path).filter((p) => typeof p === "string" && !register.has(p));
  return { registry: SOURCES_REGISTRY, sources, ...(notRegistered.length ? { notRegistered } : {}), ...(problems.length ? { logProblem: "the decision log does not verify: no source counts until it does" } : {}) };
}
