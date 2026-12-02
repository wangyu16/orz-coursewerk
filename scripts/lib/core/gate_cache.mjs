// The gate's result, kept for the next run on the same package (v1.2.0; owner 2026-12-01: a Quick check in minutes). A
// course's whole gate takes minutes on a large course (General Chemistry, 19 chapters: about 2.5 minutes on its public
// copy), and a quick check job ran it up to three times on an unchanged package (the wrap-up's report, then the export of
// the questions). runGate(…, { cache: true }) keeps its result outside the package and reuses it only for exactly the same
// package and options:
//   key   sha256 over the package's identity (snapshot.treeId: every file's content, every symlink, and the git state the
//         log checks read: config, hooks, info, HEAD, refs, packed refs, index) less the check reports themselves
//         (private/coursewerk/checks/: written after the gate, from its result), the inputs corpus's identity, the
//         checkpoint, the profile, the host record and this Coursewerk's version.
//   where os.tmpdir()/coursewerk-gate-cache/<sha256 of the package path>.json, one entry per package (a job's TMPDIR is its
//         own); never inside the package, never handed back or shipped.
// A result read back is the same JSON the run produced (findings, verdict, wiring); anything that does not read, or names
// another key, is a miss, and the gate simply runs. Limit: the cache is as trustworthy as the machine's temp directory —
// the same trust the runner already gives its own module outputs there.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalJson, sha256 } from "../records/canonical.mjs";
import { treeId } from "../skeleton/snapshot.mjs";
import { HOST_FILE } from "../records/host.mjs";

const VERSION_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "VERSION");
const version = () => { try { return fs.readFileSync(VERSION_FILE, "utf8").trim(); } catch { return "unknown"; } };
/** Paths that never decide a gate result: the check reports, written from it. */
export const NOT_GATE_INPUT = (rel) => rel.startsWith("private/coursewerk/checks/");
const cacheDir = () => path.join(process.env.COURSEWERK_GATE_CACHE || os.tmpdir(), "coursewerk-gate-cache");
const cacheFile = (root) => path.join(cacheDir(), `${sha256(path.resolve(root)).slice(0, 32)}.json`);

/** The key of a gate run on this package with these options. */
export function gateCacheKey(root, { checkpoint, profile, inputsDir = null }) {
  root = path.resolve(root);
  let host = null; try { host = sha256(fs.readFileSync(path.join(root, HOST_FILE))); } catch { host = null; }
  const inputs = inputsDir && fs.existsSync(inputsDir) ? { dir: path.resolve(inputsDir), tree: treeId(inputsDir) } : null;
  return sha256(canonicalJson({ v: 1, tree: treeId(root, { exclude: NOT_GATE_INPUT }), host, inputs, checkpoint, profile, coursewerk: version() }));
}

/** The cached result for this key, or null. */
export function loadGateCache(root, key) {
  try {
    const c = JSON.parse(fs.readFileSync(cacheFile(root), "utf8"));
    return c && c.v === 1 && c.key === key && c.result && Array.isArray(c.result.findings) ? c.result : null;
  } catch { return null; }
}

/** Keep a result for this key (a failure to write is never an error: the next run simply runs the gate). */
export function saveGateCache(root, key, result) {
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    const f = cacheFile(root), tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ v: 1, key, root: path.resolve(root), at: new Date().toISOString(), result }));
    fs.renameSync(tmp, f);
  } catch { /* a cache that cannot be written is only a slower next run */ }
}
