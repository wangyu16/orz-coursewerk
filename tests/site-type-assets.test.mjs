// Site type assets (req.sitetype.assets; family SITE-TYPE-CONTRACT draft 12): `assets` names where a page's assets
// live (formerly `figures`); the places are unchanged and the definition never names file kinds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const def = JSON.parse(readFileSync(new URL("../site-type/site-type.json", import.meta.url), "utf8"));

test("the definition names its asset places as `assets`, not `figures`", () => {
  assert.deepEqual(def.assets, { public: "assets/{doc}", private: "private/instructor/figures/{doc}" });
  assert.equal("figures" in def, false);
});

test("the definition does not list asset kinds (they are Alembic's)", () => {
  for (const k of ["media", "kinds", "assetKinds"]) assert.equal(k in def, false);
});

test("the plans are kept off the website (req.sitetype.plans-off-website)", () => {
  const off = def.documents.filter((d) => d.website === false).map((d) => d.id).sort();
  assert.deepEqual(off, ["assessment-guide", "concept-map", "course-map"]);
  assert.deepEqual(def.website.unitLinks, ["study-guide", "slides", "practice"]);
  assert.equal(def.website.front.some((e) => e.doc === "course-map"), false);
});

test("the definition offers one update task to the owner and deputy (req.sitetype.tasks)", () => {
  // the update is the one task offered; the quick and the thorough check are ready-made tasks beside it (owner 2026-11-29)
  assert.deepEqual(def.tasks.map((x) => x.id), ["upgrade", "quick-check", "thorough-check", "use-as-source", "stop-source"]);
  assert.deepEqual(def.tasks.filter((x) => x.offer).map((x) => x.id), ["upgrade"]);
  const t = def.tasks.find((x) => x.id === "upgrade");
  assert.equal(t.id, "upgrade");
  assert.equal(t.offer, true);
  assert.equal(t.who, "lead");
  assert.ok(t.summary.length <= 200 && t.instruction.length <= 4000);
  // It names only the release's own tools, each of which exists in this release, and it approves nothing.
  for (const tool of ["records_move.mjs", "units.mjs", "records_paths.mjs"]) {
    assert.match(t.instruction, new RegExp(tool.replace(".", "\\.")));
    assert.ok(readFileSync(new URL(`../scripts/${tool}`, import.meta.url), "utf8").length > 0);
  }
  assert.ok(readFileSync(new URL("../docs/migrating-from-v0.12.md", import.meta.url), "utf8").includes("## 1. Convert the spine"));
  assert.match(t.instruction, /Never approve a plan/);
  assert.match(t.instruction, /never change what a sentence says/);
});

test("concurrent edits are combined by block where Alembic can (req.sitetype.edits-blocks; SITE-TYPE-CONTRACT §5 draft 15)", () => {
  const edits = Object.fromEntries(def.documents.map((d) => [d.id, d.edits ?? "whole"]));
  // slides by slide and the README by section (orz-markdown's blocks); study guide and practice by `##` section; the
  // plans never combined
  assert.deepEqual(edits, { "concept-map": "keep-both", "study-guide": "sections", slides: "blocks", "assessment-guide": "keep-both", practice: "sections", "course-map": "keep-both", readme: "blocks" });
  assert.deepEqual(Object.fromEntries(def.unitFolders.map((f) => [f.path, f.edits])), {
    "study-guide/chapters/{unit}/": "sections", "slides/chapters/{unit}/": "blocks", "practice/chapters/{unit}/": "sections" });
  // nothing is left on the default (`whole`), and a paged document, if one is declared, is combined by block too
  for (const d of def.documents) assert.ok(d.edits, `${d.id} says how edits combine`);
  for (const d of def.documents.filter((x) => x.format === "paged")) assert.equal(d.edits, "blocks", d.id);
});

test("the course details include a course number and a term, both optional lines (req.sitetype.course-details)", () => {
  // Alembic shows the definition's details as Course details and names none itself; the course website's front page
  // (orz-site 0.4, family FC-20) shows the course number under the title and the term with This semester.
  assert.deepEqual(def.details, [
    { id: "description", label: "Description", type: "text", max: 2000, from: { doc: "course-map", heading: "Summary" } },
    { id: "subtitle", label: "Course number", type: "line", max: 120 },
    { id: "audience", label: "Who it's for", type: "line", max: 200 },
    { id: "subject", label: "Subject", type: "line", max: 100 },
    { id: "level", label: "Level", type: "line", max: 100 },
    { id: "term", label: "Term", type: "line", max: 120 },
  ]);
  // every detail has exactly the fields Alembic's strict schema accepts (draft 21: `from` on the description only), and
  // none is required
  for (const d of def.details) assert.deepEqual(Object.keys(d).sort(), d.id === "description" ? ["from", "id", "label", "max", "type"] : ["id", "label", "max", "type"], d.id);
  assert.equal(def.version, "1.0.0-dev.11", "a changed definition is a new version (Alembic vendors it by checksum)");
});

test("[req.sitetype.plain-look] the working documents are plain; the teaching pages keep their theme (1.0.0-dev.8); the About page takes the website's theme, the study guide's (1.0.0-dev.9)", () => {
  const look = Object.fromEntries(def.documents.map((d) => [d.id, d.look ?? "themed"]));
  assert.deepEqual(look, {
    "concept-map": "plain", "study-guide": "themed", slides: "themed", "assessment-guide": "plain",
    practice: "themed", "course-map": "plain", readme: "front",
  });
  // the website wears the study guide's theme (front page and the About page; 1.0.0-dev.9)
  assert.equal(def.website.theme, "study-guide");
});

test("[req.sources.job] the definition names its sources register and offers \"Use as a source\" and \"Stop using as a source\" on a private file or folder, to the course lead, each one command (1.0.0-dev.10)", () => {
  // SITE-TYPE-CONTRACT §5 draft 18: Alembic reads the register to show a Source mark, and offers a `files` task in Private → Files
  assert.deepEqual(def.sources, { registry: "private/coursewerk/sources.json" });
  assert.ok(def.sources.registry.startsWith(`${def.records.private}/`), "the register is one of the type's records");
  const use = def.tasks.find((x) => x.id === "use-as-source"), stop = def.tasks.find((x) => x.id === "stop-source");
  assert.equal(use.title, "Use as a source"); assert.equal(stop.title, "Stop using as a source");
  for (const [t, flag] of [[use, "--add"], [stop, "--remove"]]) {
    assert.deepEqual(t.scopes, ["files"]); assert.equal(t.who, "lead"); assert.equal(t.offer, undefined);
    assert.ok(t.summary.length <= 200 && t.instruction.length <= 4000 && t.title.length <= 80);
    assert.match(t.instruction, new RegExp(`node assistant/scripts/sources_job\\.mjs ${flag} --scope-line "<the request's Scope line`));
    assert.match(t.instruction, /Scope: files private\/files\//);
    assert.match(t.instruction, /instructor's own decision/);
    assert.match(t.instruction, /Never mention commands/);
    assert.ok(readFileSync(new URL("../scripts/sources_job.mjs", import.meta.url), "utf8").length > 0);
  }
  // since 1.0.0-dev.10 (a later definition keeps them)
  assert.ok(/^1\.0\.0-dev\.(\d+)$/.test(def.version) && Number(def.version.split(".").pop()) >= 10, def.version);
});

test("[req.sitetype.one-home] one fact, one home: the description from the course map's Summary, the chapter list generated in it (1.0.0-dev.11)", () => {
  // SITE-TYPE-CONTRACT draft 21, course-map-v3 §4: the description's one home is the course map's Summary (Alembic takes
  // it from the PUBLISHED course map once the teacher chooses it); the course map's chapter list is written by Alembic
  // from the course's chapters, between the markers, under the heading the definition names.
  const desc = def.details.find((d) => d.id === "description");
  assert.deepEqual(desc.from, { doc: "course-map", heading: "Summary" });
  const map = def.documents.find((d) => d.id === "course-map");
  assert.equal(map.scope, "site");
  assert.ok(!map.path.startsWith("private/"), "a public page gives a public detail");
  assert.deepEqual(map.generated, { heading: "Chapter sequence", line: "{n}. **{slug}** — {title}" });
  assert.equal(def.documents.filter((d) => d.generated).length, 1);
  // the line is the course map grammar's chapter line (deliverables.md: `1. **<chapter-slug>** — <title>`), so the
  // spine reads Alembic's list as it reads one written by hand
  assert.match("1. **gases** — Gases", /^\d+\. \*\*([a-z0-9-]+)\*\* — .+$/);
  const starter = readFileSync(new URL("../site-type/starters/course-map.md", import.meta.url), "utf8");
  const lines = starter.split("\n");
  const h = lines.indexOf("## Chapter sequence"), s = lines.indexOf("## Summary");
  assert.ok(h > 0 && s > 0, "both headings in the starter");
  assert.equal(lines.filter((l) => l === "## Chapter sequence").length, 1);
  assert.equal(lines.filter((l) => l === "## Summary").length, 1);
  // exactly one well-formed pair of markers, under the heading, empty in the starter (Alembic fills it at start)
  const open = lines.indexOf("<!-- generated: chapters -->"), close = lines.indexOf("<!-- /generated -->");
  assert.ok(open > h && close === open + 1, "the markers are under Chapter sequence, empty");
  assert.equal(lines.filter((l) => /generated/.test(l) && l.startsWith("<!--")).length, 2);
  const next = lines.findIndex((l, k) => k > h && /^#{1,2}\s/.test(l));
  assert.ok(next < 0 || close < next, "the markers are inside the section");
  // the Summary's hint is a comment, so an unwritten Summary gives no description
  const summary = lines.slice(s + 1, lines.findIndex((l, k) => k > s && /^##\s/.test(l))).join("\n");
  assert.equal(summary.replace(/<!--[\s\S]*?-->/g, "").trim(), "");
});

test("[req.sitetype.one-home] About this course says what belongs there, and repeats no fact with another home (1.0.0-dev.11)", () => {
  const about = readFileSync(new URL("../site-type/starters/README.md", import.meta.url), "utf8");
  const sections = about.split("\n").filter((l) => /^##\s/.test(l));
  assert.deepEqual(sections, ["## How the course runs", "## Contact", "## Where it meets"]);
  // the description, the instructor, office hours and term policies each live elsewhere (course-map-v3 §3)
  for (const s of sections) assert.doesNotMatch(s, /description|instructor|office hours|grading|polic/i);
  // its hints are comments: a reader of the website never sees them
  assert.equal(about.replace(/^\{\{nyml[\s\S]*?\n\}\}\n/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/^#.*$/gm, "").trim(), "");
});
