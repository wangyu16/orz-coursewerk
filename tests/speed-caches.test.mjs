// v1.3.1 (owner 2026-12-03): three caches that made a one-chapter Quick check of General Chemistry about three times
// faster must never change an answer. Each is checked against the uncached computation.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { termMatcher, headWordMatcher, termHeadWords, foldMath } from "../scripts/lib/core/dependencies.mjs";
import { readerView } from "../scripts/lib/core/change.mjs";
import { verifyLog } from "../scripts/lib/records/log.mjs";
import { treeId } from "../scripts/lib/skeleton/snapshot.mjs";

const escapeForm = (l) => l.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]").replace(/\s+/g, "\\s+");
const formsPattern = (forms, flags) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${forms.map(escapeForm).join("|")})(?:e?s)?(?![\\p{L}\\p{N}])`, flags);
// termMatcher as it was before the cache and the literal pre-test (v1.3.0)
function plainTermMatcher(t) {
  const forms = [t.label, ...(t.aliases || [])].map((l) => String(l || "").trim()).filter(Boolean);
  const folded = [...new Set(forms.flatMap((f) => [f, foldMath(f).replace(/\s+/g, " ").trim()]).filter(Boolean))];
  const long = folded.filter((f) => f.length > 3), short = folded.filter((f) => f.length <= 3);
  const res = [long.length && formsPattern(long, "iu"), short.length && formsPattern(short, "u")].filter(Boolean);
  return (text) => { const raw = String(text || ""), seen = readerView(raw); return [raw, foldMath(raw), seen, foldMath(seen)].some((t) => res.some((re) => re.test(t))); };
}

const TERMS = [
  { label: "endothermic reaction" }, { label: "Le Chatelier's principle" }, { label: "equilibrium constant", aliases: ["K", "Keq", "$K_{eq}$"] },
  { label: "reaction quotient", aliases: ["Qr", "$Q_r$"] }, { label: "molar mass" }, { label: "Kelvin" }, { label: "mass" }, { label: "pH" },
  { label: "α-particle" }, { label: "ΔH" }, { label: "half-life" }, { label: "class" },
];
const TEXTS = [
  "An **Endothermic** reaction absorbs heat.", "Le Chatelier’s principle says the system shifts.", "LE CHATELIER'S PRINCIPLE",
  "Here $K_{eq} = 50$ at 298 K.", "the reaction quotient $Q_r$ is smaller", "k is a rate constant, not K", "the Qr value",
  "Molar   masses differ", "temperature in \u212Aelvin", "a cla\u017F\u017F of compounds", "massive", "the pH is 7", "PH meter",
  "an α-particle", "ΔH is negative", "the half-life of C-14", "half life", "", "no terms at all here", "[mass](https://x/molar-mass)",
  "~~endothermic~~ reaction", "<sub>mass</sub> molar", "equilibrium constants", "classes", "Endothermic reactions",
];

test("[speed.terms] the term matcher with its cache and literal pre-test answers exactly as the plain one, every term on every text", () => {
  for (const t of TERMS) {
    const fast = termMatcher(t), plain = plainTermMatcher(t);
    for (const x of TEXTS) for (let i = 0; i < 2; i++) assert.equal(fast(x), plain(x), `${t.label} on ${JSON.stringify(x)} (pass ${i + 1})`);
  }
});

test("[speed.terms] the literal pre-test keeps the letter cases a case-insensitive match folds (the Kelvin sign, the long s)", () => {
  assert.equal(termMatcher({ label: "Kelvin" })("temperature in \u212Aelvin"), true);
  assert.equal(termMatcher({ label: "class" })("a cla\u017F\u017F of compounds"), true);
});

test("[speed.terms] the head-word matcher answers exactly as the plain one (raw text, then the reader view)", () => {
  const defs = [
    { key: "term:ch:endothermic reaction", scope: "ch", term: { label: "endothermic reaction" } },
    { key: "term:ch:exothermic reaction", scope: "ch", term: { label: "exothermic reaction" } },
    { key: "term:ch:le chatelier's principle", scope: "ch", term: { label: "Le Chatelier's principle" } },
  ];
  let compared = 0;
  for (const d of defs) {
    const m = headWordMatcher(d, defs), ws = termHeadWords(d, defs);
    if (!ws.length) { assert.equal(m, null); continue; }
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?:['’]s)?(?![\\p{L}\\p{N}])`, "iu");
    const plain = (x) => re.test(String(x || "")) || re.test(readerView(String(x || "")));
    for (const x of TEXTS.concat(["**Endothermic** —", "endothermic", "ENDOTHERMIC's", "Chatelier", "chatelier’s"])) { assert.equal(m(x), plain(x), `${d.term.label} on ${JSON.stringify(x)}`); compared++; }
  }
  assert.ok(compared > 0, "at least one term has head words");
});

test("[speed.log] a log verified once is verified again in full when one byte changes; callers get their own copy", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-speed-"));
  const good = verifyLog("");
  assert.deepEqual(good, []);
  const bad = "{\"not\":\"a record\"}\n";
  const a = verifyLog(bad), b = verifyLog(bad);
  assert.ok(a.length > 0);
  assert.deepEqual(a, b);
  a.push("changed by a caller");
  assert.deepEqual(verifyLog(bad), b, "a caller's change never reaches the remembered verdict");
  assert.notDeepEqual(verifyLog(bad + " "), [], "a changed text is verified again");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("[speed.tree] the tree identity sees a file rewritten in place with the same size, at once and after the racy window", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-speed-"));
  const f = path.join(dir, "a.md");
  fs.writeFileSync(f, "aaaa\n");
  const first = treeId(dir);
  fs.writeFileSync(f, "bbbb\n");
  assert.notEqual(treeId(dir), first, "a write within the racy window is seen");
  // past the racy window the hash is remembered: a same-size rewrite with the old modification time is still seen
  // (the change time moves on every write)
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(f, old, old);
  await new Promise((r) => setTimeout(r, 2_100));
  const remembered = treeId(dir);
  assert.equal(treeId(dir), remembered, "unchanged: the same identity");
  fs.writeFileSync(f, "cccc\n");
  fs.utimesSync(f, old, old);
  assert.notEqual(treeId(dir), remembered, "a rewrite with the modification time set back is seen");
  fs.rmSync(dir, { recursive: true, force: true });
});
