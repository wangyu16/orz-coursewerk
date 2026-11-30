// Slides that mirror the study guide (owner 2026-11-29; design/2026-11-29-light-check-slides-plotly.md §3): the from: line
// on each content slide, the deterministic fidelity check (incl. the real defect class: a slide formula that differs from
// its study-guide source), the style check and its course limits, and slides inheriting their sources' status after a
// cheap condensation review.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { deckSlides, idSections, parseFrom, resolveDeck } from "../scripts/lib/core/slide_provenance.mjs";
import { compareSlide, m0, matchMath, speciesOf } from "../scripts/lib/core/fidelity.mjs";
import { deckStyle } from "../scripts/lib/core/slide_style_rules.mjs";
import { defaultSlideStyle, mergeSlideStyle, parseStyleSet, setSlideStyle, slideStyleOf } from "../scripts/lib/core/slide_style.mjs";
import { runCheckpoint } from "../scripts/lib/skeleton/runner.mjs";
import { atLevel } from "../scripts/lib/core/check_level.mjs";
import { evaluateGate } from "../scripts/lib/skeleton/gate.mjs";
import { writeConfig } from "../scripts/lib/records/config.mjs";
import { readLogText } from "../scripts/lib/records/log.mjs";
import { liveReader } from "../scripts/lib/core/package_reader.mjs";
import { replayVerifier } from "../scripts/lib/verify/dispatch.mjs";
import { bulletsOf, condenseFindings, inheritingSlideUnits, runCondense } from "../scripts/lib/verify/condense.mjs";
import { confirmUnits, coreObligations, loadUnits } from "../scripts/lib/core/obligations.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.dirname(HERE);
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "cw-slides-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const HEAD = "{{nyml\nkind: document\nformat: 1\ncarrier: slides\ntitle: Gases\n}}\n\n";
const GUIDE = [
  "{{nyml\nkind: document\nformat: 1\ntitle: Acids\n}}", "", "# Acids", "",
  "## Sulfur acids{{attrs[#blk-sulf0001]}}", "", "Sulfur trioxide and water give sulfuric acid:", "", "$$\\ce{SO3 + H2O -> H2SO4}$$", "",
  "The acid constant of acetic acid is $K_a = 1.8\\times10^{-5}$ at 25 °C.", "", "{{smiles CC(=O)O}}", "",
  "| Acid | $K_a$ |", "|---|---|", "| acetic | $1.8\\times10^{-5}$ |", "| formic | $1.8\\times10^{-4}$ |", "| benzoic | $6.3\\times10^{-5}$ |", "",
  "![Titration curve](../assets/acids/titration.png =480x)", "",
  "### Detail{{attrs[#blk-deta0001]}}", "", "A sub-section $x = 2$.", "",
  "## Ammonia{{attrs[#blk-ammo0001]}}", "", "$$\\ce{N2 + 3H2 <=> 2NH3}$$", "",
].join("\n");
const deck = (...slides) => HEAD + slides.join("\n\n") + "\n";

// ---- provenance -------------------------------------------------------------------------------------------------------
test("[req.slides.provenance] a content slide names its source blocks in one comment line after its marker; framing slides cite none; every id must resolve", () => {
  assert.deepEqual(parseFrom("blk-aaaaaaaa study-guide/x.md#blk-bbbbbbbb nonsense").map((r) => [r.doc, r.id, r.ok]), [[null, "blk-aaaaaaaa", true], ["study-guide/x.md", "blk-bbbbbbbb", true], [null, "nonsense", false]]);
  const text = deck("<!-- slide template=title -->\n# Acids", "<!-- slide main-side id=blk-s7k2m9q4 -->\n<!-- from: blk-sulf0001 blk-nope0000 docs/handout.md#blk-hand0001 -->\n## Sulfuric acid\n<!-- @main -->\n$$\\ce{SO3 + H2O -> H2SO4}$$\n<!-- @side -->\n- Sulfur trioxide meets water",
    "<!-- slide -->\n## Learning objectives\n1. Name the acids", "<!-- slide -->\n## No provenance\n- text");
  const s = deckSlides(text);
  assert.deepEqual(s.map((x) => x.framing), [true, false, true, false]);
  assert.equal(s[1].id, "blk-s7k2m9q4"); assert.equal(s[1].fromLine, 12);
  assert.doesNotMatch(s[1].content, /from:/, "the provenance line is not slide content");
  const secs = idSections(GUIDE);
  assert.ok(secs.get("blk-sulf0001").text.includes("### Detail"), "a ## section holds its subsections");
  assert.equal(secs.get("blk-deta0001").depth, 3, "an id on a deeper heading resolves to its own section");
  const files = { "slides/acids.slides.md": text, "study-guide/acids.md": GUIDE, "docs/handout.md": "## H{{attrs[#blk-hand0001]}}\n\nx\n" };
  const r = resolveDeck("slides/acids.slides.md", (rel) => files[rel] ?? null, new Set(["docs/handout.md"]))[1];
  assert.deepEqual(r.sources.map((x) => x.id), ["blk-sulf0001", "blk-hand0001"]);
  assert.deepEqual(r.dangling.map((x) => x.why), ["study-guide/acids.md has no section with the id blk-nope0000"]);
  const undeclared = resolveDeck("slides/acids.slides.md", (rel) => files[rel] ?? null, new Set())[1];
  assert.match(undeclared.dangling.find((x) => x.token.startsWith("docs/")).why, /not the chapter's study guide or a declared document/);
});

test("[req.slides.provenance] the release reads sections with orz-markdown's splitBlocks: package.json requires orz-markdown ^2.10.0 (≥ 2.8 has it)", async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, "package.json"), "utf8"));
  assert.equal(pkg.dependencies["orz-markdown"], "^2.10.0");
  const { splitBlocks } = await import("orz-markdown/carrier");
  assert.equal(typeof splitBlocks, "function");
  const v = JSON.parse(fs.readFileSync(path.join(REPO, "node_modules", "orz-markdown", "package.json"), "utf8")).version.split(".").map(Number);
  assert.ok(v[0] > 2 || (v[0] === 2 && v[1] >= 10), "the installed orz-markdown is 2.10 or later");
});

// ---- fidelity ---------------------------------------------------------------------------------------------------------
test("[req.slides.fidelity] the matching rules: M0 light normalization (never \\cdot for \\times, never a \\ce space), M1 the same MathML, M2 part of a source formula, SMILES exact, figures by path, tables by header and rows in order", () => {
  const src = [{ text: GUIDE, rel: "study-guide/acids.md", id: "blk-sulf0001" }], math = (tex, display = false) => ({ tex, display });
  const all = compareSlide(GUIDE, "study-guide/acids.md", src);
  assert.equal(all.mismatches.length, 0);
  const srcMath = [math("\\ce{SO3 + H2O -> H2SO4}", true), math("K_a = 1.8\\times10^{-5}"), math("\\ce{N2 + 3H2 <=> 2NH3}", true), math("\\dfrac{a}{b}")];
  assert.equal(matchMath(math("K_a=1.8 \\times 10^{-5}"), srcMath), "M0", "spaces next to a non-letter");
  assert.equal(matchMath(math("\\ce{SO3 + H2O -> H2SO4}.", true), srcMath), "M0", "a trailing full stop of display math");
  assert.equal(matchMath(math("\\frac{a}{b}"), srcMath), "M0", "\\dfrac → \\frac");
  assert.equal(matchMath(math("K_{a} = 1.8\\times10^{-5}"), srcMath), "M1", "braces that do not change the picture");
  assert.equal(matchMath(math("\\ce{N2}"), srcMath), "M2", "a species of a source equation");
  assert.equal(matchMath(math("\\ce{3H2}"), srcMath), "M2", "coefficients kept");
  assert.equal(matchMath(math("\\ce{H2}"), srcMath), null, "not identically a species");
  assert.equal(matchMath(math("1.8\\times10^{-5}"), srcMath), "M2", "part of a source formula, at token boundaries");
  assert.equal(matchMath(math("8\\times10^{-5}"), srcMath), null, "never inside a number");
  assert.equal(matchMath(math("K_a = 1.8\\cdot10^{-5}"), srcMath), null, "\\cdot is never \\times");
  assert.equal(matchMath(math("\\ce{SO3 + H2O -> H2SO3}", true), srcMath), null);
  assert.notEqual(m0("\\ce{A + B}"), m0("\\ce{A+B}"), "inside \\ce{} a space is meaning: a sum, not a charge");
  assert.deepEqual(speciesOf("N2 + 3H2 <=> 2NH3"), ["N2", "3H2", "2NH3"]);
  const r = compareSlide("{{smiles OC(C)=O}}\n\n![T](../assets/acids/titration.png =200x)\n\n![X](../assets/acids/other.png)\n\n| Acid | $K_a$ |\n|---|---|\n| acetic | $1.8\\times10^{-5}$ |\n| benzoic | $6.3\\times10^{-5}$ |\n\n| Acid | $K_a$ |\n|---|---|\n| benzoic | $6.3\\times10^{-5}$ |\n| acetic | $1.8\\times10^{-5}$ |\n\n| Acid |\n|---|\n| acetic |\n",
    "slides/acids.slides.md", src);
  assert.deepEqual(r.mismatches.map((m) => m.kind), ["smiles", "figure", "table", "table"], "a rewritten SMILES, another image, rows out of order, a subset of columns");
  assert.equal(r.compared, 12, "the math in table cells is compared too");
});

test("[req.slides.fidelity] the real defect class: a slide formula that differs from its study-guide source is a defect naming the slide and the nearest source formula; it blocks the thorough check and is the agent's at the light level", (t) => {
  const root = tmp(t);
  fs.mkdirSync(path.join(root, "study-guide")); fs.mkdirSync(path.join(root, "slides"));
  fs.writeFileSync(path.join(root, "alembic.json"), JSON.stringify({ schemaVersion: 2, chapters: [{ slug: "acids", title: "Acids" }] }));
  fs.writeFileSync(path.join(root, "study-guide", "acids.md"), GUIDE);
  fs.writeFileSync(path.join(root, "slides", "acids.slides.md"), deck("<!-- slide template=title -->\n# Acids",
    "<!-- slide -->\n<!-- from: blk-sulf0001 -->\n## Making sulfuric acid\n- Sulfur trioxide dissolves in water\n$$\\ce{SO3 + H2O -> H2SO3}$$",
    "<!-- slide -->\n<!-- from: blk-ammo0001 blk-gone0000 -->\n## Ammonia\n$$\\ce{N2 + 3H2 <=> 2NH3}$$",
    "<!-- slide -->\n<!-- from: blk-sulf0001 -->\n## Acetic acid\n- $K_a = 1.8\\times10^{-5}$ at 25 °C, about 0.0018 %",
    "<!-- slide -->\n## Unprovenanced\n$$\\ce{SO3 + H2O -> H2SO3}$$"));
  const registry = { schemaVersion: 1, __noStandard: true, modules: [{ name: "ms11-slide-fidelity", version: "1.0.0", maturity: "stable", enabled: true }] };
  const run = runCheckpoint({ root, checkpoint: "V8", profile: "private", registry });
  const by = (k) => run.findings.filter((f) => f.kind === k);
  const [defect] = by("slide-formula-unsourced");
  assert.equal(by("slide-formula-unsourced").length, 1);
  assert.equal(defect.statusClass, "defect", "admitted: its evidence re-ran");
  assert.equal(defect.evidence.slide, 2); assert.equal(defect.evidence.span, "$$\\ce{SO3 + H2O -> H2SO3}$$");
  assert.deepEqual(defect.evidence.nearest, { id: "blk-sulf0001", text: "$$\\ce{SO3 + H2O -> H2SO4}$$" });
  assert.match(defect.evidence.note, /slide 2 has \$\$\\ce\{SO3 \+ H2O -> H2SO3\}\$\$; blk-sulf0001 has \$\$\\ce\{SO3 \+ H2O -> H2SO4\}\$\$/);
  assert.equal(by("slide-provenance-dangling").length, 1); assert.equal(by("slide-provenance-dangling")[0].evidence.token, "blk-gone0000");
  assert.deepEqual(by("slide-number-unsourced").map((f) => f.evidence.numbers), [["0.0018 %"]], "a number the sources do not hold is a note");
  assert.equal(by("slide-provenance-missing")[0].evidence.slides.join(), "5");
  assert.equal(by("slide-graphic-unmatched")[0].statusClass, "question", "without provenance, a mismatch with the whole guide is a note, not a defect");
  const g = evaluateGate({ findings: run.findings });
  assert.equal(g.canPublish, false, "the thorough check is held");
  const light = atLevel({ findings: run.findings, approvalProblems: [], gate: g }, "light");
  assert.equal(light.gate.canPublish, true, "at the light level it is the agent's to recopy, not a hold");
  // recopied: the defect is gone
  fs.writeFileSync(path.join(root, "slides", "acids.slides.md"), fs.readFileSync(path.join(root, "slides", "acids.slides.md"), "utf8").replace("H2SO3}$$\n\n<!-- slide -->\n<!-- from: blk-ammo0001", () => "H2SO4}$$\n\n<!-- slide -->\n<!-- from: blk-ammo0001"));
  assert.equal(runCheckpoint({ root, checkpoint: "V8", profile: "private", registry }).findings.filter((f) => f.kind === "slide-formula-unsourced").length, 0);
});

// ---- style ------------------------------------------------------------------------------------------------------------
test("[req.slides.style] the twelve advisory rules, with orz-slides' capacities; the limits are configurable per course, in the instructor's words", (t) => {
  const style = mergeSlideStyle(defaultSlideStyle(), {});
  assert.deepEqual([style.titleWords, style.maxBullets, style.bulletWords, style.maxSources], [8, 6, 12, 2], "the shipped defaults (Q10)");
  const bullets = (n, w = 3) => Array.from({ length: n }, (_, i) => `- ${Array.from({ length: w }, () => "word").join(" ")} ${i}`).join("\n");
  const text = deck(
    "<!-- slide -->\n## A title that is far too long to read in one glance\n" + bullets(7),
    "<!-- slide -->\n<!-- from: blk-a0000000 blk-b0000000 blk-c0000000 -->\n## Too many sources\n- one",
    "<!-- slide 2col -->\n## Columns\n<!-- @left -->\n" + bullets(5) + "\n<!-- @right -->",
    "<!-- slide -->\n## Long bullets\n- " + Array.from({ length: 22 }, () => "word").join(" ") + "\n  - nested\n    - deeper",
    "<!-- slide -->\n## Stacked\n![A](../assets/a.png)\n" + bullets(3),
    "<!-- slide -->\n## Table\n| a | b | c | d | e | f |\n|---|---|---|---|---|---|\n" + "| 1 | 2 | 3 | 4 | 5 | 6 |\n".repeat(7),
    "<!-- slide -->\n## Sub\n### heading\n- x",
    "<!-- slide -->\n## Overflow\n" + Array.from({ length: 14 }, () => "A long paragraph line of prose that keeps going on and on across the slide width.").join("\n\n"),
  );
  const r = deckStyle(text, style), codes = (n) => r.slides.find((s) => s.n === n)?.codes.map((c) => c.code) || [];
  assert.deepEqual(codes(1), ["style-title-long", "style-bullets"]);
  assert.deepEqual(codes(2), ["style-one-idea"]);
  assert.deepEqual(codes(3), ["style-bullets", "style-empty-box"], "a 2col column holds 4 bullets; a declared box left empty");
  assert.deepEqual(codes(4), ["style-bullet-long", "style-nesting"]);
  assert.match(r.slides.find((s) => s.n === 4).codes[0].detail, /a sentence, not a bullet/);
  assert.deepEqual(codes(5), ["style-stacked-figure", "style-image-unsized"]);
  assert.deepEqual(codes(6), ["style-table-size"]);
  assert.deepEqual(codes(7), ["style-one-idea"]);
  assert.ok(codes(8).includes("style-overflow-risk") && codes(8).includes("style-box-words"));
  assert.deepEqual(r.monotone, { share: 0.88, single: 7, content: 8 }, "most slides in the single box");
  // a course's own limits
  assert.deepEqual(deckStyle(text, mergeSlideStyle(defaultSlideStyle(), { titleWords: 20, maxBullets: 8 })).slides.find((s) => s.n === 1), undefined, "within the course's own limits");
  assert.throws(() => parseStyleSet("colour=3"), /unknown slide style key/);
  assert.deepEqual(parseStyleSet("maxBullets=5,capacity.cell=2"), { maxBullets: 5, capacity: { cell: 2 } });
  const root = tmp(t); fs.mkdirSync(path.join(root, "private", "coursewerk"), { recursive: true }); writeConfig(root, { schemaVersion: 1, spine: 2 });
  assert.throws(() => setSlideStyle(root, { set: "maxBullets=5", instructorWords: "" }, { role: "instructor", name: "T" }), /words/);
  setSlideStyle(root, { set: "maxBullets=5", instructorWords: "Five bullets at most, please." }, { role: "instructor", name: "T" });
  assert.equal(slideStyleOf(root).style.maxBullets, 5); assert.match(readLogText(root), /"event":"slide-style"/);
});

// ---- inheritance ------------------------------------------------------------------------------------------------------
test("[req.slides.inherit] the condensation review reads each slide's bullets (formulas as placeholders) against its blocks, ten slides a call, and is bound to both texts", async (t) => {
  assert.deepEqual(bulletsOf("## T\n- Adding $\\ce{N2}$ shifts it right\n$$\\ce{N2 + 3H2 <=> 2NH3}$$\n- $Q < K$ until it settles"), ["Adding ⟨f1⟩ shifts it right", "⟨f3⟩ until it settles"]);
  const root = tmp(t);
  fs.mkdirSync(path.join(root, "study-guide"), { recursive: true }); fs.mkdirSync(path.join(root, "slides")); fs.mkdirSync(path.join(root, "private", "coursewerk"), { recursive: true });
  fs.writeFileSync(path.join(root, "study-guide", "acids.md"), GUIDE);
  const slides = Array.from({ length: 12 }, (_, i) => `<!-- slide -->\n<!-- from: blk-ammo0001 -->\n## Ammonia ${i}\n- Nitrogen and hydrogen make ammonia ${i}\n$$\\ce{N2 + 3H2 <=> 2NH3}$$`);
  fs.writeFileSync(path.join(root, "slides", "acids.slides.md"), deck(...slides));
  let calls = 0;
  const verdict = (v) => replayVerifier((p) => { calls++; const n = (p.match(/^SLIDE \d+$/gm) || []).length; return { slides: Array.from({ length: n }, (_, i) => ({ slide: i + 1, bullets: [{ text: "b", verdict: i === 0 ? v : "faithful", why: "" }] })) }; });
  const r = await runCondense(root, liveReader(root), { verifier: verdict("adds") });
  assert.equal(calls, 2, "ten slides a call"); assert.equal(r.length, 12);
  const f = condenseFindings(root, liveReader(root), "b");
  assert.equal(f.filter((x) => x.kind === "slide-condensation").length, 2, "a bullet that adds a claim is a question for the agent");
  assert.equal((await runCondense(root, liveReader(root), { verifier: verdict("faithful") })).length, 0, "nothing is read again while slide and source are unchanged");
  // the source changes: the slides' reviews are stale, and they are read again
  fs.writeFileSync(path.join(root, "study-guide", "acids.md"), GUIDE.replace("## Ammonia{{attrs[#blk-ammo0001]}}\n", "## Ammonia{{attrs[#blk-ammo0001]}}\n\nThe Haber process.\n"));
  assert.equal(condenseFindings(root, liveReader(root), "b").filter((x) => x.kind === "slide-source-changed").length, 12);
  assert.equal((await runCondense(root, liveReader(root), { verifier: verdict("faithful") })).length, 12);
  assert.equal(condenseFindings(root, liveReader(root), "b").filter((x) => x.kind === "slide-condensation").length, 0);
});

test("[req.slides.inherit] a slide inherits its sources' status — no evidence, review or link of its own — only while it cites resolving blocks, copies their formulas, passed its condensation review, and its sources are clear; else it owes what every unit owes", async (t) => {
  const root = path.join(tmp(t), "pkg");
  fs.cpSync(path.join(HERE, "fixtures", "c2-chemistry-v2", "package"), root, { recursive: true });
  const git = (...a) => assert.equal(spawnSync("git", ["-C", root, ...a]).status, 0, a.join(" "));
  git("init", "-q"); git("config", "user.name", "T"); git("config", "user.email", "t@t"); git("add", "-A"); git("commit", "-qm", "c2");
  const cli = (...a) => { const r = spawnSync(process.execPath, [path.join(REPO, "scripts", "units.mjs"), ...a], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
  cli("begin", "--root", root, "--model", "test-model");
  const sg = path.join(root, "study-guide", "le-chatelier.md"), sl = path.join(root, "slides", "le-chatelier.md");
  fs.writeFileSync(sg, fs.readFileSync(sg, "utf8").replace("## Changing a concentration\n", "## Changing a concentration{{attrs[#blk-conc0001]}}\n"));
  const SLIDE = "<!-- slide -->\n<!-- from: blk-conc0001 -->\n## Adding a species\n- Adding a species shifts the equilibrium toward the side that consumes it\n\n$$\\ce{CO + 2 H2 <=> CH3OH}$$\n";
  fs.writeFileSync(sl, fs.readFileSync(sl, "utf8").replace(/<!-- slide -->\n## Adding and removing a species[\s\S]*?(?=\n<!-- slide)/, () => SLIDE));
  cli("index", "--root", root, "--as", "agent", "--model", "test-model");
  const reader = () => liveReader(root);
  const units = () => loadUnits(root, reader());
  const slideUnits = () => { const text = fs.readFileSync(sl, "utf8").split("\n"), a = text.indexOf("<!-- from: blk-conc0001 -->") + 1; return units().filter((u) => u.locator.deliverable === "slides/le-chatelier.md" && u.locator.lines[0] >= a && u.locator.lines[0] <= a + 6); };
  const owed = () => { const ids = new Set(slideUnits().map((u) => u.id)); return coreObligations(root, reader(), "b").filter((f) => (f.units || []).some((u) => ids.has(u))).map((f) => f.kind).sort(); };
  assert.ok(slideUnits().length >= 1);
  const before = owed();
  assert.ok(before.includes("unit-unlinked"), `a new slide owes its own link: ${before}`);
  // the source units are confirmed by the instructor, so they are clear (d)
  const sources = units().filter((u) => u.locator.deliverable === "study-guide/le-chatelier.md" && u.role === "teaching" && /concentration|methanol|CO \+ 2 H2|sequestering/.test(u.text));
  confirmUnits(root, reader(), sources.map((u) => u.id), { what: "fact", instructorWords: "These are right." }, { role: "instructor", name: "Yu Wang" });
  assert.deepEqual(inheritingSlideUnits(root, reader(), units(), () => true).size, 0, "no condensation review yet (c): nothing inherits");
  const faithful = replayVerifier((p) => ({ slides: (p.match(/^SLIDE \d+$/gm) || []).map((_, i) => ({ slide: i + 1, bullets: [{ text: "b", verdict: "faithful", why: "" }] })) }));
  await runCondense(root, reader(), { verifier: faithful });
  assert.deepEqual(owed(), [], "the slide inherits: no evidence, absolute review, re-verification or link of its own");
  // its source is not clear: the slide falls back
  assert.equal(inheritingSlideUnits(root, reader(), units(), () => false).size, 0, "(d): a source owing its evidence leaves the slide owing its own");
  // the formula is changed on the slide: fidelity fails (b), and the slide owes again
  fs.writeFileSync(sl, fs.readFileSync(sl, "utf8").replace("CH3OH}$$", () => "CH4O}$$"));
  assert.equal(inheritingSlideUnits(root, reader(), units(), () => true).size, 0, "(b): a formula not copied verbatim ends the inheritance");
});
