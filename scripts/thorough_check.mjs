#!/usr/bin/env node
// The thorough check, one chapter at a time, outside a job (v1.3.0; lib/core/thorough_check.mjs; req.thorough.reuse).
//   node scripts/thorough_check.mjs --root <pkg> --chapter <slug> --model <id>   one chapter: its owed reviews, then the gate
//   node scripts/thorough_check.mjs --root <pkg> --course --model <id>           every chapter not current, then the gate and
//                                                                                the course report
//   node scripts/thorough_check.mjs --root <pkg> --plan                          what each chapter still owes, and which are current
//   options: --parallel <calls at a time, 3> --minutes <start nothing new after n minutes, 60> --inputs <source corpus>
// The blind verifier is COURSEWERK_VERIFIER (default: headless claude -p). Prints JSON; exit 0 ran, 2 usage, 3 could not run.
import fs from "node:fs";
import { progress } from "./lib/core/progress.mjs";
import { registeredInputs } from "./lib/core/registered_corpus.mjs";
import { thoroughPlan, thoroughRun } from "./lib/core/thorough_check.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const flag = (n) => args.includes(n);
const fail = (m, c = 2) => { console.error(m); process.exit(c); };
const root = opt("--root");
if (!root || !fs.existsSync(root)) fail("usage: thorough_check.mjs --root <package> (--chapter <slug> | --course | --plan) [--model <id>] [--parallel 3] [--minutes 60] [--inputs <dir>]");
const modes = ["--chapter", "--course", "--plan"].filter(flag);
if (modes.length !== 1) fail("say one of --chapter <slug>, --course or --plan");
const parallel = Number(opt("--parallel", 3)), minutes = Number(opt("--minutes", 60));
if (!(Number.isInteger(parallel) && parallel >= 1 && parallel <= 8)) fail("--parallel: calls at a time, 1–8");
if (!(minutes > 0 && minutes <= 600)) fail("--minutes: 1–600");
try {
  if (flag("--plan")) {
    const plan = thoroughPlan(root, { evidence: !!registeredInputs(root, opt("--inputs") || null) });
    console.log(JSON.stringify({ chapters: plan.length, current: plan.filter((p) => p.current).length, plan }, null, 2));
    process.exit(0);
  }
  const model = opt("--model") || process.env.ANTHROPIC_MODEL || fail("--model <id>: re-verifications are recorded as the agent");
  const ch = flag("--chapter") ? opt("--chapter") : null;
  if (flag("--chapter") && (!ch || ch.startsWith("--"))) fail("--chapter <slug>");
  const { gate, records, ...out } = await thoroughRun(root, { chapters: ch ? [ch] : null, parallel, stopAt: Date.now() + minutes * 60_000, inputsDir: opt("--inputs") || null, model,
    say: progress, log: (x) => process.stderr.write(JSON.stringify(x) + "\n") });
  console.log(JSON.stringify({ ...out, written: records.map((r) => r.report) }, null, 2));
  process.exit(0);
} catch (e) {
  if (/^no chapter /.test(e.message)) fail(e.message);
  console.error(`the thorough check could not run: ${e.message}`);
  process.exit(3);
}
