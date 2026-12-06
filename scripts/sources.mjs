#!/usr/bin/env node
// Sources the teacher registers (v1.4.0; owner 2026-12-05; lib/core/sources.mjs; req.sources.register). Which of the
// teacher's files (private/files/<name>, private/files/<folder>/<name>) are sources — what the facts are checked against —
// is the INSTRUCTOR's act, recorded in the decision log in their words. Run register and unregister only when the
// instructor has said so.
//   node scripts/sources.mjs register   --root <pkg> --path private/files/<name> | private/files/<folder>/ --name <instructor> --words "<their words>"
//   node scripts/sources.mjs unregister --root <pkg> --path <the same path> --name <instructor> --words "<their words>"
//   node scripts/sources.mjs list       --root <pkg> [--read]
// A folder path ends with "/" and covers every file in it, now and later. `list` prints JSON: each registered path (folder
// or file), the files it covers now, and `missing` when it covers none; with --read, also which files Coursewerk could not
// read as text (a scanned PDF with no text layer, a kind it does not read). The register file the course carries is
// private/coursewerk/sources.json (Alembic shows a Source mark from it); the decision log is what counts.
// Exit 0 = done; 2 = usage or refused.
import fs from "node:fs";
import { listSources, registerSource, unregisterSource } from "./lib/core/sources.mjs";
import { registeredInputs } from "./lib/core/registered_corpus.mjs";

const [cmd, ...args] = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const fail = (m, c = 2) => { console.error(m); process.exit(c); };
const USAGE = "usage: sources.mjs register|unregister --root <package> --path <private/files/… or private/files/<folder>/> --name <instructor> --words \"…\" | sources.mjs list --root <package> [--read]";
const root = opt("--root");
if (!["register", "unregister", "list"].includes(cmd) || !root || !fs.existsSync(root)) fail(USAGE);

try {
  if (cmd === "list") {
    const out = listSources(root);
    if (args.includes("--read")) {
      const s = registeredInputs(root, null, { withSummary: true });
      const bad = new Map(s.unreadable.map((u) => [u.path, u.reason]));
      for (const src of out.sources) { const u = src.files.filter((f) => bad.has(f)).map((f) => ({ path: f, reason: bad.get(f) })); if (u.length) src.unreadable = u; }
      out.read = { files: s.files, unreadable: s.unreadable.length };
    }
    console.log(JSON.stringify(out, null, 2));
    process.exit(0);
  }
  const name = opt("--name"), words = opt("--words"), p = opt("--path");
  if (!p) fail(`--path is required\n${USAGE}`);
  if (!name) fail("which files are sources is the instructor's act: --name \"<instructor>\"");
  if (!words || !words.trim()) fail("registering a source quotes the instructor's words: --words \"<what the instructor said>\"");
  const party = { role: "instructor", name };
  const r = cmd === "register" ? registerSource(root, { path: p, words }, party) : unregisterSource(root, { path: p, words }, party);
  const now = listSources(root).sources.find((s) => s.path === r.path);
  console.log(JSON.stringify({ [cmd === "register" ? (r.already ? "alreadyRegistered" : "registered") : "unregistered"]: r.path, ...(r.logged ? { logged: r.logged } : {}),
    ...(now ? { kind: now.kind, since: now.since, files: now.files, missing: now.missing } : {}) }, null, 2));
  process.exit(0);
} catch (e) {
  fail(`sources: ${e.message}`);
}
