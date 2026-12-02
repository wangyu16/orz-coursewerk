// Stubs for a one-command check (v1.3.0): an `alembic` helper that pulls a site-layout folder, takes pushes and hand-ins and
// records every call; and a blind verifier that answers every prompt kind a check sends (no AI), with an optional delay
// (the measurements) and optional concerns (the reuse tests).
import fs from "node:fs";
import path from "node:path";

/**
 * Write a stub `alembic` into `dir`. `site`: the folder `pull` copies (Alembic's site layout). `changes`: what `changes`
 * prints. Returns { helper, calls(), handins(), env }.
 */
export function stubAlembic(dir, { site, changes = { answers: [] }, failPush = false } = {}) {
  const log = path.join(dir, "alembic-calls.jsonl"), out = path.join(dir, "handins");
  fs.mkdirSync(out, { recursive: true });
  const f = path.join(dir, "alembic");
  fs.writeFileSync(f, `#!${process.execPath}
const fs = require("fs"), path = require("path");
const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ at: Date.now(), args: a }) + "\\n");
const copy = (from, to) => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const x = path.join(from, e.name), y = path.join(to, e.name); if (e.isDirectory()) copy(x, y); else fs.copyFileSync(x, y); } };
switch (a[0]) {
  case "pull": copy(${JSON.stringify(site)}, a[1]); console.log("pulled"); break;
  case "changes": console.log(${JSON.stringify(JSON.stringify(changes))}); break;
  case "push": {
    if (a[2] === "--dry-run") { console.log("would hand in"); break; }
    if (${failPush}) { console.error("push refused"); process.exit(1); }
    // what Alembic then holds: the folder's files, hidden ones aside (as the sync's walk leaves them out); then pulled again
    const files = (d, rel = "") => fs.readdirSync(path.join(d, rel), { withFileTypes: true }).filter((e) => !e.name.startsWith(".")).flatMap((e) => e.isDirectory() ? files(d, path.join(rel, e.name)) : [path.join(rel, e.name)]);
    const site = ${JSON.stringify(site)}, have = new Set(files(a[1]));
    for (const f of files(site)) if (!have.has(f)) fs.rmSync(path.join(site, f));
    for (const f of have) { fs.mkdirSync(path.dirname(path.join(site, f)), { recursive: true }); fs.copyFileSync(path.join(a[1], f), path.join(site, f)); }
    console.log("pushed"); break;
  }
  case "handin": fs.copyFileSync(a[1], path.join(${JSON.stringify(out)}, String(fs.readdirSync(${JSON.stringify(out)}).length + 1) + ".json")); console.log("{}"); break;
  case "progress": case "event": break;
  default: console.log("usage: alembic …"); process.exit(2);
}
`);
  fs.chmodSync(f, 0o755);
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const handins = () => fs.readdirSync(out).sort((x, y) => parseInt(x) - parseInt(y)).map((n) => JSON.parse(fs.readFileSync(path.join(out, n), "utf8")));
  return { helper: f, calls, handins, env: { COURSEWERK_ALEMBIC: f } };
}

/** The answer a stub verifier gives a prompt (glance, condense, knowledge, absolutes, alignment, semi). `concern(prompt)`:
 *  a knowledge concern to raise, or null. */
export function stubAnswer(prompt, { concern = () => null } = {}) {
  const nonce = prompt.match(/"nonce": "([0-9a-f]+)"/)?.[1];
  if (/^SLIDE \d+$/m.test(prompt)) {
    const slides = prompt.split(/^SLIDE (\d+)$/m).slice(1);
    const out = [];
    for (let i = 0; i < slides.length; i += 2) {
      const body = slides[i + 1].split(/^SOURCE \d+$/m)[0];
      out.push({ slide: Number(slides[i]), bullets: body.split("\n").filter((l) => l.startsWith("- ")).map((l) => ({ text: l.slice(2), verdict: "faithful", why: "" })) });
    }
    return { slides: out };
  }
  if (!nonce) return { items: [] }; // the quick read
  if (prompt.includes("DECLARED ITEMS")) {
    const declared = prompt.split("\nDECLARED ITEMS\n")[1].split("\n\n")[0].split("\n").map((l) => l.replace(/^- /, "")).filter(Boolean);
    const guides = [...new Set(prompt.match(/guide\.[a-z0-9-]+\.[a-z0-9.-]+/g) || [])];
    return { nonce, links: declared.map((id) => ({ id, verdict: "yes", why: "it teaches it" })), also: [], offPlan: false, fidelity: guides.map((id) => ({ id, type: "matches", level: "matches", why: "" })) };
  }
  if (/"sentences": \[/.test(prompt)) {
    const block = prompt.split("\nSENTENCES\n")[1]?.split("\n\nCONTEXT")[0] || "";
    const n = block.split("\n").filter((l) => /^\d+\. /.test(l)).length;
    return { nonce, sentences: Array.from({ length: n }, (_, i) => ({ n: i + 1, class: "casual" })) };
  }
  if (/"concerns": \[/.test(prompt)) { const c = concern(prompt); return { nonce, concerns: c ? [c] : [] }; }
  if (/"claims": \[/.test(prompt)) return { nonce, claims: [] };
  return { nonce };
}

/**
 * Write a stub verifier command into `dir` (COURSEWERK_VERIFIER: a JSON array). `delayMs`: each call waits that long;
 * `countFile`: each call appends its prompt kind there.
 */
export function stubVerifierCommand(dir, { delayMs = 0, countFile = path.join(dir, "verifier-calls.log") } = {}) {
  const f = path.join(dir, "stub-verifier.mjs");
  const helpers = new URL(import.meta.url).pathname;
  fs.writeFileSync(f, `import fs from "node:fs";
import { stubAnswer } from ${JSON.stringify(helpers)};
let p = ""; process.stdin.on("data", (d) => (p += d)); process.stdin.on("end", () => setTimeout(() => {
  const kind = /^SLIDE \\d+$/m.test(p) ? "condense" : !/"nonce": "/.test(p) ? "glance" : p.includes("DECLARED ITEMS") ? "alignment" : /"sentences": \\[/.test(p) ? "absolutes" : /"concerns": \\[/.test(p) ? "knowledge" : "other";
  fs.appendFileSync(${JSON.stringify(countFile)}, kind + "\\n");
  process.stdout.write(JSON.stringify({ result: JSON.stringify(stubAnswer(p)), total_cost_usd: 0 }));
}, ${Number(delayMs)}));
`);
  return { command: JSON.stringify([process.execPath, f]), calls: () => (fs.existsSync(countFile) ? fs.readFileSync(countFile, "utf8").trim().split("\n").filter(Boolean) : []) };
}

/** An in-process verifier (the same answers), counting calls by kind. */
export function stubVerifier({ concern } = {}) {
  const calls = [];
  const verifier = async (prompt) => {
    calls.push(/^SLIDE \d+$/m.test(prompt) ? "condense" : !/"nonce": "/.test(prompt) ? "glance" : prompt.includes("DECLARED ITEMS") ? "alignment" : /"sentences": \[/.test(prompt) ? "absolutes" : /"concerns": \[/.test(prompt) ? "knowledge" : "other");
    return { mode: "replay", raw: JSON.stringify(stubAnswer(prompt, { concern })), model: "stub", costUsd: 0 };
  };
  return { verifier, calls };
}
