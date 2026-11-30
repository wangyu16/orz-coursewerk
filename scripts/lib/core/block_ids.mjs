// Minting FC-02 block ids for study-guide sections (req.light.block-ids; scripts/block_ids.mjs is the command).
import { sha256 } from "../records/canonical.mjs";
import { topSections } from "./slide_provenance.mjs";

const base36 = (hex) => BigInt(`0x${hex}`).toString(36);
/** A new id for a heading: blk- and 8 (or more, on a collision) base36 characters from the file, heading and place. */
export function mintId(rel, heading, n, taken) {
  for (let len = 8; ; len++) {
    const id = `blk-${base36(sha256(`${rel}\u0000${heading}\u0000${n}`)).slice(0, len).padStart(len, "0")}`;
    if (!taken.has(id)) return id;
  }
}
/** The text with every `##` section carrying a unique id: { text, added: [{ line, id }], replaced: [{ line, was, id }] }. */
export function withIds(rel, text) {
  const lines = String(text).split("\n"), added = [], replaced = [];
  const secs = topSections(text).filter((s) => s.level === 2);
  const taken = new Set(secs.map((s) => s.id).filter(Boolean)), seen = new Set();
  secs.forEach((s, n) => {
    const i = s.line - 1, line = lines[i];
    if (s.id && !seen.has(s.id)) { seen.add(s.id); return; }
    const id = mintId(rel, line, n, taken); taken.add(id); seen.add(id);
    if (s.id) { lines[i] = line.replace(/\{\{attrs\[#blk-[a-z0-9]+\]\}\}|\{\{attrs\[id="blk-[a-z0-9]+"\]\}\}/, `{{attrs[#${id}]}}`); replaced.push({ line: s.line, was: s.id, id }); }
    else { lines[i] = `${line.replace(/\s+$/, "")}{{attrs[#${id}]}}`; added.push({ line: s.line, id }); }
  });
  return { text: lines.join("\n"), added, replaced };
}

