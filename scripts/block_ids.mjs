#!/usr/bin/env node
// Block ids on every study-guide section (owner 2026-11-29; design §2.4; family FC-02; req.light.block-ids):
//   node scripts/block_ids.mjs --root <pkg> [--files study-guide/a.md,…]           report the `##` sections without an id
//   node scripts/block_ids.mjs --root <pkg> --mint [--files …]                      add the missing ids, and nothing else
// Each `##` section of a study guide carries a stable FC-02 block id, `## Title{{attrs[#blk-xxxxxxxx]}}`: the slides cite
// them (`<!-- from: blk-… -->`) and Alembic keeps them as the section's permalink. --mint appends an id to every `##`
// heading that has none, and gives a new one to a repeated id after its first use. The id is derived from the file, the
// heading and its place (deterministic), checked unique in the file. Nothing else in the file changes, and an existing id
// is never changed (ids are immutable, FC-02). It is the agent's edit of a course text: run it inside the units session
// (units.mjs begin … index), like any other edit.
import fs from "node:fs";
import path from "node:path";
import { topSections } from "./lib/core/slide_provenance.mjs";
import { withIds } from "./lib/core/block_ids.mjs";

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const root = opt("--root");
if (!root || !fs.existsSync(root)) { console.error("usage: block_ids.mjs --root <package> [--mint] [--files study-guide/a.md,…]"); process.exit(2); }

const files = (opt("--files") ? String(opt("--files")).split(",") : fs.existsSync(path.join(root, "study-guide")) ? fs.readdirSync(path.join(root, "study-guide")).filter((f) => f.endsWith(".md")).map((f) => `study-guide/${f}`) : [])
  .filter((rel) => /^[\w./-]+\.md$/.test(rel) && !rel.includes("..")).sort();
const out = [];
for (const rel of files) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) { out.push({ file: rel, missing: true }); continue; }
  const text = fs.readFileSync(file, "utf8"), r = withIds(rel, text);
  if (args.includes("--mint") && r.text !== text) fs.writeFileSync(file, r.text);
  out.push({ file: rel, sections: topSections(text).filter((s) => s.level === 2).length, ...(args.includes("--mint") ? { added: r.added.length, replaced: r.replaced.length } : { withoutId: r.added.length, repeated: r.replaced.length }) });
}
console.log(JSON.stringify({ files: out, ...(args.includes("--mint") ? { next: "index the edit in your units session: node scripts/units.mjs index --root <pkg> --as agent --model <id>" } : {}) }, null, 2));
