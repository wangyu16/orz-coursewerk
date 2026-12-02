// Several modules at once (v1.2.0; runner.mjs `parallel`). The runner stays synchronous: it hands the batch to one child
// process (module_batch_host.mjs batch), which starts one process per module (… one, at most `parallel` at a time); each of
// those runs the module exactly as the runner does one at a time (runner.hostRun: run(), then recheck() in a fresh
// process, each in its own killed process group, with its own copy of the snapshot). Nothing here judges anything: the
// outputs go back to the runner, which admits, classes and routes them as always, and which compares the package's tree
// before and after the whole batch (a change discards the batch).
// The child processes are module_batch_host.mjs (a file of its own: the runner imports this one, and the host imports the
// runner).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HOST = path.join(path.dirname(fileURLToPath(import.meta.url)), "module_batch_host.mjs");

/** Run each module file on the snapshot, `parallel` at a time; returns the outputs in order, or null when the batch did not run. */
export function hostRunAll(files, snapshotText, timeoutMs, parallel) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "coursewerk-batch-"));
  try {
    const snapshotFile = path.join(dir, "snapshot.json"), spec = path.join(dir, "spec.json");
    fs.writeFileSync(snapshotFile, snapshotText);
    fs.writeFileSync(spec, JSON.stringify({ files, snapshotFile, timeoutMs, parallel, outDir: dir }));
    // every module may take its own limit twice (run and recheck); the batch as a whole gets that for each wave, and a minute
    const limit = 2 * timeoutMs * Math.ceil(files.length / parallel) + 60_000;
    const r = spawnSync(process.execPath, [HOST, "batch", spec], { encoding: "utf8", timeout: limit, killSignal: "SIGKILL", stdio: ["ignore", "ignore", "pipe"], maxBuffer: 1024 * 1024 });
    if (r.status !== 0) return null;
    const outs = files.map((_, i) => { try { return JSON.parse(fs.readFileSync(path.join(dir, `out-${i}.json`), "utf8")); } catch { return null; } });
    return outs.every((o) => o && typeof o === "object") ? outs : null;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
