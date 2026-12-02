// The child processes of a module batch (module_batch.mjs, runner.mjs `parallel`; v1.2.0).
//   node module_batch_host.mjs batch <spec.json>          spec: { files, snapshotFile, timeoutMs, parallel, outDir }: one
//                                                          process per module, at most `parallel` at a time
//   node module_batch_host.mjs one <module.mjs> <snapshot.json> <timeoutMs> <out.json>: the module exactly as the runner
//                                                          runs it one at a time (runner.hostRun)
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { hostRun } from "./runner.mjs";

const SELF = fileURLToPath(import.meta.url);

async function batch(specFile) {
  const { files, snapshotFile, timeoutMs, parallel, outDir } = JSON.parse(fs.readFileSync(specFile, "utf8"));
  let next = 0;
  const one = (i) => new Promise((resolve) => {
    const p = spawn(process.execPath, [SELF, "one", files[i], snapshotFile, String(timeoutMs), path.join(outDir, `out-${i}.json`)], { stdio: "ignore" });
    p.on("close", resolve); p.on("error", resolve);
  });
  await Promise.all(Array.from({ length: Math.max(1, Math.min(parallel, files.length)) }, async () => { while (next < files.length) await one(next++); }));
}

function runOne(file, snapshotFile, timeoutMs, outFile) {
  const out = hostRun(file, fs.readFileSync(snapshotFile, "utf8"), Number(timeoutMs));
  fs.writeFileSync(outFile, JSON.stringify(out));
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "batch") await batch(rest[0]);
else if (mode === "one") runOne(...rest);
else { console.error("usage: module_batch_host.mjs batch <spec.json> | one <module.mjs> <snapshot.json> <timeoutMs> <out.json>"); process.exit(2); }
process.exit(0);
