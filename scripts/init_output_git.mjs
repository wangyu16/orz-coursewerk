#!/usr/bin/env node
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { ensureOutputGit, outputGitState } from "./lib/output_git.mjs";
import { markNewCourse } from "./lib/core/check_level.mjs";

const args = process.argv.slice(2);
const i = args.indexOf("--root");
const root = path.resolve(i >= 0 ? args[i + 1] : "package");
try {
  const result = ensureOutputGit(root);
  // a new course (owner 2026-11-29, Q3): a package with no decision log and no material yet starts its log here, marked
  // new, so its check level is light until the instructor says otherwise (core/check_level.mjs). Idempotent.
  const material = ["study-guide", "slides", "practice"].some((d) => { try { return fs.readdirSync(path.join(root, d)).length > 0; } catch { return false; } });
  if (!material) markNewCourse(root, { coursewerk: fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "VERSION"), "utf8").trim() });
  const state = outputGitState(root);
  console.log(JSON.stringify({ root, initialized: result.initialized, head: state.head, clean: state.clean, changes: state.changes.length }, null, 2));
} catch (e) {
  console.error(`init-output-git: ${e.message}`);
  process.exit(2);
}
