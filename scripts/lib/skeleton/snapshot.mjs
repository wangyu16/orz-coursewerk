// A package snapshot: the read-only view every module receives (skeleton §6). Modules get this object, never a
// path they could write to. Its id (over every path and content hash) is the `basis` of every finding.
import fs from "node:fs";
import path from "node:path";
import { canonicalJson, sha256 } from "../records/canonical.mjs";
import { HOST_FILE, alembicHost } from "../records/host.mjs";

const SKIP_DIRS = new Set([".git", "node_modules"]); // for snapshot content; write detection also watches node_modules
const LARGE = 64 * 1024 * 1024;

/** A file's identity for write detection: its content hash, or — past 64 MB, or when unreadable — a stat-based mark,
 * so a vanished, unreadable or huge file is reported as a change, never a crash (round P2-3). */
// A file's hash is reused while its stat is the same to the nanosecond: size, inode, device, modification AND change
// time (any write moves the change time, and nothing short of the system clock sets it back). One check run took this
// identity about 15 times over General Chemistry's 160 MB (39 s; owner 2026-12-03). A file changed in the last 2 seconds
// is always read again, so two writes within one clock tick are never mistaken for none (git's "racy" case).
const MARKS = new Map();
const RACY_NS = 2_000_000_000n;
function fileMark(full) {
  try {
    const plain = fs.statSync(full);
    if (plain.size > LARGE) { MARKS.delete(full); return `large:${plain.size}:${plain.mtimeMs}`; }
    const st = fs.statSync(full, { bigint: true });
    const stat = `${st.dev}:${st.ino}:${st.size}:${st.mtimeNs}:${st.ctimeNs}`;
    const known = MARKS.get(full);
    if (known && known.stat === stat) return known.mark;
    const mark = sha256(fs.readFileSync(full));
    const now = BigInt(Date.now()) * 1_000_000n;
    if (now - st.mtimeNs > RACY_NS && now - st.ctimeNs > RACY_NS) MARKS.set(full, { stat, mark });
    else MARKS.delete(full);
    return mark;
  } catch (e) { MARKS.delete(full); return `unreadable:${e.code || e.message}`; }
}
const SKIP_FILES = new Set(["private/coursewerk/LOG.jsonl.lock"]);
const TEXT_EXT = /\.(md|json|jsonl|txt|csv|yml|yaml|svg|html|mjs|js|css|bib|cff)$/i;
const MAX_CONTENT = 8 * 1024 * 1024;
// The decision log is never dropped for its size (req.gate.host-anchor, owner 2026-11-02): modules read it to know what
// was decided, and a long-lived course outgrows 8 MB (GenChem's log is about 8.9 MB). It is read up to the 64 MB every
// snapshot read is capped at; every other text keeps the 8 MB limit.
const MAX_CONTENT_OF = new Map([["private/coursewerk/LOG.jsonl", LARGE]]);
/** Text for anything that is UTF-8 without NUL bytes (LICENSE, CITATION…); base64 bytes for the rest, so a module's
 * materialized copy is faithful (round P6: an extensionless LICENSE arrived empty and failed its canonical-text check). */
function contentOf(rel, buf) {
  if (buf.length > (MAX_CONTENT_OF.get(rel) ?? MAX_CONTENT)) return { text: null };
  if (TEXT_EXT.test(rel) || (!buf.includes(0) && Buffer.from(buf.toString("utf8"), "utf8").equals(buf))) return { text: buf.toString("utf8") };
  return { text: null, b64: buf.toString("base64") };
}

function walk(root, dir = root, out = [], skip = SKIP_DIRS) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { out.push({ gone: path.relative(root, dir).split(path.sep).join("/"), code: e.code }); return out; }
  for (const entry of entries) {
    if (entry.isDirectory()) { if (!skip.has(entry.name)) walk(root, path.join(dir, entry.name), out, skip); continue; }
    if (entry.isSymbolicLink()) { let to; try { to = fs.readlinkSync(path.join(dir, entry.name)); } catch (e) { to = `unreadable:${e.code}`; } out.push({ link: path.relative(root, path.join(dir, entry.name)).split(path.sep).join("/"), to }); continue; }
    if (!entry.isFile()) continue;
    const rel = path.relative(root, path.join(dir, entry.name)).split(path.sep).join("/");
    if (!SKIP_FILES.has(rel)) out.push(rel);
  }
  return out;
}

function deepFreeze(v) {
  if (v && typeof v === "object" && !Object.isFrozen(v)) { Object.freeze(v); for (const x of Object.values(v)) deepFreeze(x); }
  return v;
}

/** The content identity of the package tree for write detection: every file with its content hash, every symlink
 * with its target, and the git hooks and config (code that would run later). */
// `exclude` (the gate cache, core/gate_cache.mjs): a predicate over package paths left out of the identity.
export function treeId(root, { exclude = null } = {}) {
  root = path.resolve(root);
  const entries = walk(root, root, [], new Set([".git"])).filter((e) => !exclude || typeof e !== "string" || !exclude(e)).map((e) =>
    typeof e === "string" ? [e, fileMark(path.join(root, e))] : e.link !== undefined ? [`link:${e.link}`, e.to] : [`gone:${e.gone}`, e.code]);
  // Git state a module must not touch: config, hooks and info (code or settings that act later), HEAD, refs and
  // packed refs (history). Objects are content-addressed and reachable only through refs, so refs cover them.
  const gitFiles = (rel) => {
    const full = path.join(root, rel);
    if (!fs.existsSync(full)) return;
    const st = fs.lstatSync(full);
    if (st.isFile()) entries.push([rel, fileMark(full)]);
    else if (st.isSymbolicLink()) entries.push([`link:${rel}`, fs.readlinkSync(full)]);
    else if (st.isDirectory()) for (const h of fs.readdirSync(full).sort()) gitFiles(`${rel}/${h}`);
  };
  for (const rel of [".git/config", ".git/config.worktree", ".git/hooks", ".git/info", ".git/HEAD", ".git/refs", ".git/packed-refs", ".git/index"]) gitFiles(rel);
  return sha256(canonicalJson(entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))));
}

/** The source corpus (inputs/) joins the snapshot under this prefix; modules read it, never write it. */
export const INPUTS_PREFIX = "@inputs/";

// `include` (a chapter's light check, quick_check.mjs; req.light.chapter): a predicate over package paths; only the paths it
// keeps enter the snapshot (the inputs corpus and write detection are unchanged). Without it, every file enters.
export function createSnapshot(root, { profile, checkpoint, inputsDir = null, include = null } = {}) {
  root = path.resolve(root);
  const files = Object.create(null);
  if (inputsDir && fs.existsSync(inputsDir)) {
    const base = path.resolve(inputsDir);
    for (const rel of walk(base).filter((e) => typeof e === "string").sort()) {
      const full = path.join(base, rel);
      let buf = null; try { if (fs.statSync(full).size <= LARGE) buf = fs.readFileSync(full); } catch { buf = null; }
      files[INPUTS_PREFIX + rel] = buf ? { hash: sha256(buf), text: buf.length < 32 * 1024 * 1024 ? buf.toString("utf8") : null } : { hash: fileMark(full), text: null };
    }
  }
  // The host record of an Alembic job (site_import.mjs; req.gate.host-anchor) is the job's own bookkeeping, hidden and
  // never handed back or shipped: not package content, so no module judges it (the gate's log check reads it from disk).
  // Write detection (treeId) still watches it.
  for (const rel of walk(root).filter((e) => typeof e === "string" && e !== HOST_FILE && (!include || include(e))).sort()) {
    const full = path.join(root, rel);
    let buf = null;
    try { if (fs.statSync(full).size <= LARGE) buf = fs.readFileSync(full); } catch { buf = null; }
    files[rel] = buf ? { hash: sha256(buf), ...contentOf(rel, buf) } : { hash: fileMark(full), text: null };
  }
  const id = sha256(canonicalJson(Object.entries(files).map(([rel, f]) => [rel, f.hash])));
  // the package is an Alembic site (records/host.mjs alembicHost; the host record itself stays out of the files): there
  // alembic.json is Alembic's own file (SITE-TYPE-CONTRACT §4), which a module must not judge by the local contract
  const host = alembicHost(root);
  const site = host && !host.error ? "alembic" : null;
  const snap = { id, profile, checkpoint, site, files, paths: Object.keys(files) };
  snap.text = (rel) => (Object.hasOwn(files, rel) ? files[rel].text : null);
  snap.json = (rel) => { const t = snap.text(rel); try { return t == null ? null : JSON.parse(t); } catch { return undefined; } };
  return deepFreeze(snap);
}
