// The light check profile (owner 2026-11-29; design/2026-11-29-light-check-slides-plotly.md §2, with the owner's
// decisions): the check level, what holds at the light level, the copyright warnings R1–R6 and their digest questions,
// the organization and quick quality notes, the sampled quick read, the report, and the two ready-made tasks.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { appendLogRecord, readLogText } from "../scripts/lib/records/log.mjs";
import { readConfig, writeConfig } from "../scripts/lib/records/config.mjs";
import { atLevel, courseCheckLevel, INTEGRITY_KINDS, loggedCheckLevel, markNewCourse, runLevel, setCheckLevel } from "../scripts/lib/core/check_level.mjs";
import { copyrightDrafts, organizationDrafts, qualityDrafts, quotationsIn, plotDataRights, publishedPages, starterSectionsFile, STARTER_SECTIONS_FILE, QUOTE_WORDS } from "../scripts/lib/core/light_checks.mjs";
import { withIds } from "../scripts/lib/core/block_ids.mjs";
import { DIGEST_CHOICES, RIGHTS_CHOICES, digestQuestion } from "../scripts/lib/core/alembic_needs.mjs";
import { checkReport, lastRecord, reportMarkdown, writeCheckReport } from "../scripts/lib/core/check_report.mjs";
import { glanceFindings, glanceSample, readCoverage, runGlance } from "../scripts/lib/verify/glance.mjs";
import { replayVerifier } from "../scripts/lib/verify/dispatch.mjs";
import { liveReader } from "../scripts/lib/core/package_reader.mjs";
import { eligibility } from "../scripts/lib/core/workflow.mjs";
import { makeFinding } from "../scripts/lib/records/findings.mjs";
import ms14 from "../scripts/modules/ms14-copyright.mjs";
import ms15 from "../scripts/modules/ms15-quick-quality.mjs";
import { validateModule } from "../scripts/lib/skeleton/manifest.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.dirname(HERE);
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "cw-light-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
/** A snapshot-like view of files in memory. */
const snap = (files) => ({ paths: Object.keys(files).sort(), text: (r) => (Object.hasOwn(files, r) ? files[r] : null), json: (r) => { try { return Object.hasOwn(files, r) ? JSON.parse(files[r]) : null; } catch { return undefined; } } });
const I = { role: "instructor", name: "Dr. Test" };
const pkgWithLog = (t) => { const root = tmp(t); fs.mkdirSync(path.join(root, "private", "coursewerk"), { recursive: true }); return root; };
const run = (script, ...args) => spawnSync(process.execPath, [path.join(REPO, "scripts", script), ...args], { encoding: "utf8" });

// ---- the level ----------------------------------------------------------------------------------------------------
test("[req.level.course-setting] an existing course stays thorough; a course whose log this Coursewerk started is light; the instructor's logged act decides; the file never does", (t) => {
  const root = pkgWithLog(t);
  assert.deepEqual(courseCheckLevel(root), { level: "thorough", source: "default" }, "no log: thorough (nothing may silently weaken)");
  appendLogRecord(root, { type: "steering", party: I, payload: { event: "digest-cap", cap: 10, instructorWords: "ten" } });
  assert.equal(markNewCourse(root), null, "a log that holds a record is never marked new");
  assert.equal(courseCheckLevel(root).level, "thorough", "an existing course keeps thorough");
  // the file mirrors the setting only: writing light into it changes nothing
  writeConfig(root, { schemaVersion: 1, spine: 2, checkLevel: "light" });
  assert.equal(courseCheckLevel(root).level, "thorough", "coursewerk.json's checkLevel never lowers the level");
  assert.throws(() => setCheckLevel(root, { level: "light", instructorWords: "" }, I), /words/);
  assert.throws(() => setCheckLevel(root, { level: "light", instructorWords: "go light" }, { role: "agent", name: "x", model: "m" }), /instructor/);
  const r = setCheckLevel(root, { level: "light", instructorWords: "Quick checks are fine for now." }, I);
  assert.deepEqual(courseCheckLevel(root), { level: "light", source: "instructor", seq: r.seq });
  assert.equal(loggedCheckLevel(readLogText(root)).words, "Quick checks are fine for now.");
  assert.equal(readConfig(root).checkLevel, "light", "the file mirrors the logged act");
  assert.equal(runLevel(root, "thorough").level, "thorough", "a run's own --level wins for that run");
  assert.throws(() => runLevel(root, "medium"), /light or thorough/);

  const fresh = pkgWithLog(t);
  const m = markNewCourse(fresh, { coursewerk: "v1.1.0" });
  assert.equal(m.seq, 1); assert.equal(m.payload.event, "new-course"); assert.equal(m.party.role, "harness");
  assert.deepEqual(courseCheckLevel(fresh), { level: "light", source: "new-course default" }, "a new course defaults to light (Q3)");
  assert.equal(markNewCourse(fresh), null, "marked once");
  setCheckLevel(fresh, { level: "thorough", instructorWords: "Check everything." }, I);
  assert.equal(courseCheckLevel(fresh).level, "thorough");
});

test("[req.level.course-setting] the commands: check-level needs the instructor's words; the new-course mark is written where a course's log starts", (t) => {
  const root = pkgWithLog(t);
  writeConfig(root, { schemaVersion: 1, spine: 2 });
  assert.equal(run("coursewerk.mjs", "check-level", "--root", root, "--set", "light", "--name", "Dr. Test").status, 1, "refused without words");
  const ok = run("coursewerk.mjs", "check-level", "--root", root, "--set", "light", "--name", "Dr. Test", "--words", "Light is fine.");
  assert.equal(ok.status, 0, ok.stderr); assert.equal(JSON.parse(ok.stdout).checkLevel, "light");
  assert.equal(JSON.parse(run("coursewerk.mjs", "check-level", "--root", root).stdout).level, "light");
  // init_output_git: a package with no material and no log starts its log marked new; one with material is not marked
  const fresh = tmp(t);
  assert.equal(run("init_output_git.mjs", "--root", fresh).status, 0);
  assert.equal(courseCheckLevel(fresh).level, "light");
  const old = tmp(t); fs.mkdirSync(path.join(old, "study-guide")); fs.writeFileSync(path.join(old, "study-guide", "a.md"), "# A\n");
  assert.equal(run("init_output_git.mjs", "--root", old).status, 0);
  assert.equal(readLogText(old), "", "a folder with material is never marked new");
});

test("[req.level.light-holds] at the light level only the record's integrity holds: the confidence obligations are suspended and counted, never waived; the rest is advisory; approvals do not hold", () => {
  const f = (module, kind, statusClass, units = []) => makeFinding({ module, kind, units, statusClass, route: "agent", basis: "b", evidence: statusClass === "obligation" ? { type: "missing", what: kind } : { type: "rule", rule: kind } });
  const findings = [f("skeleton", "evidence-missing", "obligation", ["u1"]), f("skeleton", "absolute-unreviewed", "obligation", ["u2"]), f("skeleton", "reverify", "obligation", ["u3"]),
    f("skeleton", "link-review-owed", "obligation", ["u4", "u5"]), f("skeleton", "units-not-indexed", "obligation"), f("ms11-slide-fidelity", "slide-formula-unsourced", "defect"), f("skeleton", "log-broken", "defect")];
  const result = { findings, approvalProblems: ["chapter a unapproved"], gate: { canPublish: false, blocking: findings, approvalProblems: ["chapter a unapproved"], questions: [] } };
  const thorough = atLevel(result, "thorough");
  assert.equal(thorough.gate.blocking.length, 7); assert.equal(thorough.gate.canPublish, false); assert.equal(thorough.level, "thorough");
  const light = atLevel(result, "light");
  assert.deepEqual(light.gate.blocking.map((x) => x.kind), ["log-broken"], "only the record's integrity holds");
  assert.equal(light.gate.canPublish, false);
  assert.deepEqual(light.light.suspended, { evidence: 1, absolutes: 1, reverify: 1, linkReviews: 2 });
  assert.deepEqual(light.light.advisory.map((x) => x.kind).sort(), ["slide-formula-unsourced", "units-not-indexed"]);
  assert.deepEqual(light.gate.approvalProblems, [], "approvals do not hold at light (Q6)");
  assert.deepEqual(light.findings, findings, "the same findings at both levels: nothing is recorded as waived");
  const clean = atLevel({ ...result, gate: { ...result.gate, blocking: findings.filter((x) => x.kind !== "log-broken") } }, "light");
  assert.equal(clean.gate.canPublish, true, "publishable now");
  for (const k of ["log-broken", "setting-lowered", "module-wrote-package", "dispatch-unlogged", "unit-record-altered"]) assert.ok(INTEGRITY_KINDS.has(k), k);
  for (const k of ["rights-asset-unrecorded", "evidence-missing", "objective-uncovered"]) assert.ok(!INTEGRITY_KINDS.has(k), k);
});

test("[req.level.light-holds] the real C2 package: thorough holds it, light publishes it, chapters without a valid approval included and said so", async (t) => {
  const { runGate } = await import("../scripts/lib/skeleton/full_gate.mjs");
  const root = path.join(tmp(t), "pkg");
  fs.cpSync(path.join(HERE, "fixtures", "c2-chemistry-v2", "package"), root, { recursive: true });
  for (const a of [["init", "-q"], ["add", "-A"], ["-c", "user.name=T", "-c", "user.email=t@t", "commit", "-qm", "c2"]]) assert.equal(spawnSync("git", ["-C", root, ...a]).status, 0);
  const g = runGate(root, {});
  assert.equal(g.level, "thorough", "an existing course is thorough by default");
  assert.equal(g.gate.canPublish, false);
  const light = atLevel({ ...g }, "light");
  assert.equal(light.gate.canPublish, true, "the same run at the light level: publishable now");
  assert.ok(light.light.suspended.evidence > 0 && light.light.suspended.absolutes > 0, "what the thorough check owes is counted");
  assert.ok(!g.gate.blocking.some((f) => f.module === "ms14-copyright" || f.module === "ms12-slide-style" || f.module === "ms15-quick-quality"), "copyright, style and quick-quality notes never hold");
  const reader = liveReader(root);
  const el = eligibility(root, reader, light, new Map());
  assert.ok(Object.values(el.chapters).every((c) => c.publishable), JSON.stringify(el.chapters));
  const { publishDecision } = await import("../scripts/lib/core/workflow.mjs");
  const { unitInfoOf } = await import("../scripts/lib/core/workflow.mjs");
  const r = publishDecision(root, reader, { gateResult: light, unitInfo: unitInfoOf(root, reader), instructorWords: "Publish it now.", overQuestions: true }, I);
  assert.equal(r.level, "light"); assert.ok(r.owedForThorough.evidence > 0, "the decision says what the thorough check still owes");
  assert.deepEqual(r.chapters.map((c) => c.chapter).sort(), ["chemical-equilibrium", "le-chatelier"]);
  assert.ok(!r.openQuestions.some((q) => /^(?:slide-style|org-|q-)/.test(q.kind)), "advisory notes are never raised at publish");
});

// ---- A.1 copyright ----------------------------------------------------------------------------------------------------
const PAGE = (body) => `{{nyml\nkind: document\nformat: 1\ntitle: Gases\n}}\n\n# Gases\n\n${body}\n`;
test("[req.light.copyright] R1: a figure a page shows is cleared by a cleared provenance record or by its description (credit and licence \"original\", or a licence with its source); else one question per figure", () => {
  const files = {
    "study-guide/gases.md": PAGE("![A barometer](../assets/gases/barometer.png =400x)\n\n![Mine](../assets/gases/mine.png)\n\n![Lic](../assets/gases/lic.png)\n\n![Prov](../assets/gases/prov.png)\n\n![Half](../assets/gases/half.png)\n\n![Gone](../assets/gases/missing.png)"),
    "slides/gases.slides.md": "{{nyml\nkind: document\nformat: 1\ncarrier: slides\ntitle: G\n}}\n\n<!-- slide -->\n## B\n![A barometer](../assets/gases/barometer.png =200x)\n",
    "assets/gases/barometer.png": "x", "assets/gases/mine.png": "x", "assets/gases/lic.png": "x", "assets/gases/prov.png": "x", "assets/gases/half.png": "x",
    "assets/gases/mine.png.about.json": JSON.stringify({ credit: "Dr. Test", licence: "original" }),
    "assets/gases/lic.png.about.json": JSON.stringify({ credit: "NASA", licence: "Public domain", source: "https://nasa.gov/x" }),
    "assets/gases/half.png.about.json": JSON.stringify({ credit: "Someone", licence: "CC BY 4.0" }), // no source: not cleared
    "private/coursewerk/PROVENANCE.json": JSON.stringify({ schemaVersion: 1, items: [{ id: "p", localPath: "assets/gases/prov.png", provenanceStatus: "self-generated", publicationStatus: "cleared", attribution: "Made for this course" }] }),
  };
  const d = copyrightDrafts(snap(files)).filter((x) => x.kind === "rights-asset-unrecorded");
  assert.deepEqual(d.map((x) => x.evidence.asset).sort(), ["assets/gases/barometer.png", "assets/gases/half.png"]);
  const baro = d.find((x) => x.evidence.asset.endsWith("barometer.png"));
  assert.deepEqual(baro.evidence.pages, ["slides/gases.slides.md", "study-guide/gases.md"], "one question per figure, naming every page");
  assert.equal(baro.evidence.type, "judgment");
  // a description and a provenance record that disagree are held as a conflict for the agent
  files["assets/gases/prov.png.about.json"] = JSON.stringify({ credit: "X", licence: "CC BY-SA 4.0", source: "https://a.example" });
  files["private/coursewerk/PROVENANCE.json"] = JSON.stringify({ schemaVersion: 1, items: [{ id: "p", localPath: "assets/gases/prov.png", provenanceStatus: "verified", publicationStatus: "cleared", attribution: "A", license: "CC BY 4.0", sourceUrl: "https://b.example" }] });
  assert.ok(copyrightDrafts(snap(files)).some((x) => x.kind === "rights-asset-conflict" && x.evidence.asset === "assets/gases/prov.png"));
});

test("[req.light.copyright] R2 remote media, R3 a plot's data, R5 an adapted source, R6 ATTRIBUTION.md as generated", () => {
  const plot = (data) => `<svg xmlns="http://www.w3.org/2000/svg"><metadata id="orz-carrier" data-orz-kind="plot" data-orz-format="1"><![CDATA[${JSON.stringify({ data: [], layout: {}, ...(data ? { orz: { v: 1, data } } : {}) })}]]></metadata></svg>`;
  assert.equal(plotDataRights(plot({ origin: "computed" })), "ok");
  assert.equal(plotDataRights(plot({ origin: "sourced", source: "https://x", licence: "CC0" })), "ok");
  assert.equal(plotDataRights(plot({ origin: "sourced", source: "https://x" })), "unrecorded");
  assert.equal(plotDataRights(plot(null)), "unrecorded");
  assert.equal(plotDataRights("<svg></svg>"), null, "not a plot");
  const files = {
    "study-guide/a.md": PAGE("![Remote](https://example.org/x.png)\n\n<iframe src=\"https://video.example/v\"></iframe>\n\n![Boyle](../assets/a/boyle.plot.svg =640x)"),
    "assets/a/boyle.plot.svg": plot(null), "assets/a/boyle.plot.svg.about.json": JSON.stringify({ credit: "Course team", licence: "original" }),
    "private/coursewerk/FOUNDATION.json": JSON.stringify({ sources: [{ id: "s1", title: "Gas laws", use: "adaptation", rightsBasis: { type: "reference-only" } }, { id: "s2", title: "Ok source", use: "adaptation", rightsBasis: { type: "open-license" }, requiredAttribution: { textIncludes: "OpenStax" } }, { id: "s3", title: "Ref", use: "reference" }] }),
    "private/coursewerk/PROVENANCE.json": JSON.stringify({ schemaVersion: 1, items: [{ id: "q", localPath: "assets/a/q.png", title: "Q", provenanceStatus: "self-generated", publicationStatus: "cleared", attribution: "Course team", usedIn: ["study-guide/a.md"] }] }),
    "provenance/coursewerk/ATTRIBUTION.md": "# Attribution\n\nold\n",
  };
  const d = copyrightDrafts(snap(files));
  const kinds = (k) => d.filter((x) => x.kind === k);
  assert.deepEqual(kinds("rights-remote-media").map((x) => x.evidence.target).sort(), ["https://example.org/x.png", "https://video.example/v"]);
  assert.equal(kinds("rights-plot-data-unrecorded").length, 1);
  assert.equal(kinds("rights-asset-unrecorded").length, 0, "the plot itself is cleared by its description");
  assert.deepEqual(kinds("rights-source-unrecorded").map((x) => x.evidence.source).sort(), ["s1", "s2"], "s1 has no rights basis; s2's attribution appears nowhere; a reference is not adapted");
  assert.equal(kinds("rights-attribution-stale").length, 1);
});

test("[req.light.copyright] R4: a quotation is attributed in place, and an attributed one of more than 150 words names a licence; callouts, misconceptions and a speaker's words are not quotations", () => {
  const long = Array.from({ length: QUOTE_WORDS + 5 }, (_, i) => `word${i}`).join(" ");
  const text = PAGE([
    "> The whole of science is nothing more than a refinement of everyday thinking.", "",
    "> Imagination is more important than knowledge, for knowledge is limited.", "> — Albert Einstein, interview (1929)", "",
    `> ${long}`, "> — A. Author, A Book", "",
    `> ${long}`, "> — A. Author, A Book, licensed under CC BY 4.0", "",
    "> **Key idea:** pressure and volume vary inversely at constant temperature always.", "",
    'Feynman called it "the most important single statement of all of science we know"[^1].', "",
    '"This sentence is in quotes but nobody is cited here at all."', "",
    'A student says "heat always flows into the system whatever the sign is".', "",
    "## Common misconceptions", "", '- "Raising the temperature always increases the yield of product."', "",
    "[^1]: R. Feynman, Lectures on Physics.",
  ].join("\n"));
  const q = quotationsIn(text);
  const un = q.filter((x) => !x.attributed).map((x) => x.text.slice(0, 30));
  assert.deepEqual(un, ["The whole of science is nothin", "This sentence is in quotes but"]);
  assert.equal(q.filter((x) => x.words > QUOTE_WORDS && !x.licensed).length, 1);
  const d = copyrightDrafts(snap({ "study-guide/a.md": text }));
  assert.equal(d.filter((x) => x.kind === "rights-quote-unattributed").length, 2);
  assert.equal(d.filter((x) => x.kind === "rights-quote-long").length, 1);
  // a quotation restating the plan's own misconception surfaces it to be corrected
  const files = { "practice/a.md": PAGE('"Raising the temperature always increases the yield of product." Evaluate this claim.'), "concepts/a.md": "# A\n\n## Misconceptions\n\n- Raising the temperature always increases the yield of product. [anchor: m1]\n" };
  assert.equal(copyrightDrafts(snap(files)).filter((x) => x.kind.startsWith("rights-quote")).length, 0);
});

test("[req.light.copyright] copyright is a WARNING at both levels (owner 2026-11-29): ms14 is a question-only module and never blocks; every licence and profile", () => {
  assert.deepEqual(validateModule(ms14), []);
  assert.equal(ms14.manifest.mayBlock, false);
  assert.ok(ms14.manifest.emits.every((e) => e.statusClass === "question"));
  assert.deepEqual(ms14.manifest.profiles, ["public", "private"], "it runs for private courses too: their website is public (Q4)");
  assert.deepEqual(validateModule(ms15), []);
  assert.ok(ms15.manifest.emits.every((e) => e.statusClass === "question" && e.route === "agent"));
});

test("[req.light.copyright-digest] each copyright item comes to the digest as one question with I made it / Here is the source / Remove it / Later, in the instructor's words, never grouped", () => {
  for (const k of ["rights-asset-unrecorded", "rights-plot-data-unrecorded", "rights-quote-unattributed", "rights-quote-long", "rights-source-unrecorded"]) assert.equal(DIGEST_CHOICES[k], RIGHTS_CHOICES, k);
  assert.deepEqual([...RIGHTS_CHOICES], ["I made it", "Here is the source", "Remove it", "Later"]);
  const e = { key: "k", kind: "rights-asset-unrecorded", module: "ms14-copyright", count: 1, findings: ["f1"], bases: [{ finding: "f1", basis: "b" }], units: [], chapters: ["gases"],
    evidence: { type: "judgment", note: "The figure barometer.png has no source", asset: "assets/gases/barometer.png", file: "study-guide/gases.md", pages: ["study-guide/gases.md"], shows: "A mercury barometer" } };
  const q = digestQuestion(e, new Map(), { titles: new Map([["gases", "Gases"]]) });
  assert.deepEqual(q.choices, [...RIGHTS_CHOICES]); assert.equal(q.words, "required");
  assert.match(q.text, /“barometer\.png” on the study guide for “Gases” has no source or licence recorded/);
  assert.doesNotMatch(q.text, /assets\/|study-guide\//, "no path in the question");
  assert.match(q.detail, /publishing is not held/);
  assert.deepEqual(q.refs, ["study-guide/gases.md"]);
});

test("[req.light.copyright-digest] through Alembic: the hand-in asks it once; an answer other than Later is recorded in the instructor's words and owed to the agent; the question is not asked again", async (t) => {
  const { exportNeeds, applyChanges, owedWords } = await import("../scripts/lib/core/alembic_needs.mjs");
  const root = glancePkg(t);
  const f = makeFinding({ module: "ms14-copyright", kind: "rights-asset-unrecorded", units: [], statusClass: "question", route: "digest", basis: "b",
    evidence: { type: "judgment", note: "The figure barometer.png has no source or licence recorded: did you make it, or where is it from?", file: "study-guide/gases.md", asset: "assets/gases/barometer.png", pages: ["study-guide/gases.md"], fix: "record it" } });
  const r = await exportNeeds(root, { changesetId: "light-0001", gate: { findings: [f] } });
  const q = r.handin.digest.questions.find((x) => x.choices?.includes("I made it"));
  assert.ok(q, JSON.stringify(r.handin)); assert.equal(q.words, "required");
  assert.equal(applyChanges(root, { answers: [{ item: "i1", changesetId: "light-0001", question: q.id, answer: "I made it", by: { id: "u1", name: "Dr. Test" }, at: "2026-11-29T12:00:00.000Z" }] }).skipped.length, 1, "the instructor's words are required");
  const a = applyChanges(root, { answers: [{ item: "i2", changesetId: "light-0001", question: q.id, answer: "I made it", words: "I drew it myself in 2024.", by: { id: "u1", name: "Dr. Test" }, at: "2026-11-29T12:00:00.000Z" }] });
  assert.equal(a.recorded[0].outcome, "answered"); assert.match(a.recorded[0].owed, /taken-up/, "owed to the agent: record the figure as the course's own");
  assert.equal(owedWords(root).length, 1);
  const again = await exportNeeds(root, { changesetId: "light-0002", gate: { findings: [f] } });
  assert.ok(!again.handin.digest.questions.some((x) => x.choices?.includes("I made it")), "answered: not asked again while it is the same item");
});

// ---- A.2 organization, A.3 quality ------------------------------------------------------------------------------------
test("[req.light.block-ids] every study-guide section carries a block id: the missing ones are noted, and block_ids --mint adds them and changes nothing else", (t) => {
  const g = "{{nyml\nkind: document\nformat: 1\ntitle: A\n}}\n\n# A\n\nintro\n\n## One\n\ntext\n\n## Two{{attrs[#blk-aaaaaaaa]}}\n\nx\n\n```\n## not a heading\n```\n\n## Three{{attrs[#blk-aaaaaaaa]}}\n\ny\n";
  const d = organizationDrafts(snap({ "study-guide/a.md": g }));
  assert.equal(d.find((x) => x.kind === "org-block-id-missing").evidence.count, 1);
  assert.deepEqual(d.find((x) => x.kind === "org-block-id-duplicate").evidence.ids, ["blk-aaaaaaaa"]);
  const r = withIds("study-guide/a.md", g);
  assert.equal(r.added.length, 1); assert.equal(r.replaced.length, 1);
  assert.equal(r.text.replace(/\{\{attrs\[#blk-[a-z0-9]+\]\}\}/g, ""), g.replace(/\{\{attrs\[#blk-[a-z0-9]+\]\}\}/g, ""), "nothing but ids changes");
  assert.match(r.text, /## Two\{\{attrs\[#blk-aaaaaaaa\]\}\}/, "an existing id is kept");
  assert.match(r.text, /\n## not a heading\n/, "a heading inside code is not a section");
  assert.deepEqual(withIds("study-guide/a.md", r.text).added, [], "idempotent");
  assert.equal(organizationDrafts(snap({ "study-guide/a.md": r.text })).length, 0);
  // the command
  const root = tmp(t); fs.mkdirSync(path.join(root, "study-guide")); fs.writeFileSync(path.join(root, "study-guide", "a.md"), g);
  const out = run("block_ids.mjs", "--root", root, "--mint");
  assert.equal(out.status, 0, out.stderr); assert.equal(fs.readFileSync(path.join(root, "study-guide", "a.md"), "utf8"), r.text);
});

test("[req.light.organization] an asset one chapter shows sits in its folder (assets/<chapter>/); a shared one is never flagged", () => {
  const files = { "study-guide/gases.md": PAGE("![a](../assets/flat.png)\n\n![b](../assets/gases/ok.png)\n\n![c](../assets/shared.png)"), "study-guide/heat.md": PAGE("![c](../assets/shared.png)"),
    "assets/flat.png": "x", "assets/gases/ok.png": "x", "assets/shared.png": "x" };
  const d = organizationDrafts(snap(files)).find((x) => x.kind === "org-asset-place");
  assert.deepEqual(d.evidence.assets, [{ asset: "assets/flat.png", chapter: "gases" }]);
});

test("[req.light.quality] the quick pass: an empty page, placeholder text, a section left as the starter wrote it; the starters' sections ship with the release", () => {
  const files = {
    "study-guide/a.md": PAGE("## Objectives\n\n*What a student can do after this chapter (from the concept map).*\n\n## First section\n\nStart writing here."),
    "practice/a.md": PAGE(`## Questions\n\nTODO: write the questions. ${"Real words here. ".repeat(15)}\n\n::: info\n:::`),
    "study-guide/b.md": PAGE("## Real\n\n" + "A full paragraph of real teaching text about gases. ".repeat(6) + "\n\n<!-- TODO in a comment does not print -->"),
  };
  const d = qualityDrafts(snap(files));
  const by = (k) => d.filter((x) => x.kind === k).map((x) => x.evidence.file);
  assert.deepEqual(by("q-empty-page"), ["study-guide/a.md"]);
  assert.deepEqual(by("q-placeholder"), ["practice/a.md"]);
  assert.equal(d.find((x) => x.kind === "q-placeholder").evidence.hits.length, 2, "TODO and the empty container; a comment does not print");
  assert.deepEqual(by("q-starter-unchanged"), ["study-guide/a.md"]);
  assert.equal(fs.readFileSync(STARTER_SECTIONS_FILE, "utf8"), starterSectionsFile(), "templates/starter-sections.json is what site-type/starters generate");
  assert.deepEqual(publishedPages(snap({ ...files, "concepts/a.md": "x", "README.md": "x", "private/x.md": "y" })), ["README.md", "practice/a.md", "study-guide/a.md", "study-guide/b.md"]);
});

// ---- A.3 the quick read --------------------------------------------------------------------------------------------
const GUIDE = PAGE("## Pressure{{attrs[#blk-pres0001]}}\n\nAt sea level the air pressure is 101.3 kPa, or 1 atm.\n\n## Volume{{attrs[#blk-volu0001]}}\n\nAt constant temperature, doubling the pressure doubles the volume.\n\n## Heat\n\nHeat flows from hot to cold.\n\n## Work\n\nWork is done on the gas.");
function glancePkg(t) {
  const root = pkgWithLog(t);
  fs.writeFileSync(path.join(root, "alembic.json"), JSON.stringify({ schemaVersion: 2, chapters: [{ slug: "gases", title: "Gases" }] }));
  fs.mkdirSync(path.join(root, "study-guide")); fs.writeFileSync(path.join(root, "study-guide", "gases.md"), GUIDE);
  return root;
}
test("[req.light.glance] the quick read samples k sections a chapter (the first first, then seeded picks), skips what it read unchanged, records each read, and its notes are questions that clear nothing", async (t) => {
  const root = glancePkg(t), reader = liveReader(root);
  const s1 = glanceSample(root, reader, { k: 2 });
  assert.equal(s1.length, 2); assert.equal(s1[0].heading, "## Pressure{{attrs[#blk-pres0001]}}", "the page's first section first");
  assert.deepEqual(glanceSample(root, reader, { k: 2 }).map((x) => x.key), s1.map((x) => x.key), "seeded: the same text, the same picks");
  const answer = (p) => (/doubling the pressure doubles/.test(p) ? { items: [{ quote: "doubling the pressure doubles the volume", problem: "Boyle's law: the volume halves", suggestion: "doubling the pressure halves the volume" }, { quote: "words not in the passage at all", problem: "x" }] } : { items: [] });
  const r = await runGlance(root, reader, { verifier: replayVerifier(answer), k: 6 });
  assert.equal(r.length, 4); assert.equal(r.reduce((a, x) => a + x.items, 0), 1, "an item quoting words the passage does not hold is dropped");
  assert.equal(Object.keys(readCoverage(root).sections).length, 4);
  assert.equal(glanceSample(root, reader, { k: 6 }).length, 0, "a section read since its last change is skipped");
  const f = glanceFindings(root, reader, "b");
  assert.equal(f.length, 1); assert.equal(f[0].kind, "glance-note"); assert.equal(f[0].statusClass, "question"); assert.equal(f[0].route, "digest");
  assert.match(readLogText(root), /"kind":"glance"/, "each read is a logged dispatch");
  assert.doesNotMatch(readLogText(root), /evidence-admitted|units-reverified/, "a glance clears nothing");
  // the section changes: the note goes, and the section is read again
  fs.writeFileSync(path.join(root, "study-guide", "gases.md"), GUIDE.replace("doubles the volume", "halves the volume"));
  assert.equal(glanceFindings(root, liveReader(root), "b").length, 0);
  assert.equal(glanceSample(root, liveReader(root), { k: 6 }).length, 1);
  const q = digestQuestion({ key: "k", kind: "glance-note", module: "skeleton", count: 1, findings: ["x"], bases: [], units: [], chapters: ["gases"], evidence: f[0].evidence }, new Map(), { titles: new Map([["gases", "Gases"]]) });
  assert.deepEqual(q.choices, ["Apply the suggestion", "Keep it", "Later"]); assert.equal(q.words, "optional", "one click");
});

test("[req.light.glance] [req.slides.inherit] the quick read's and the condensation review's records are dispatches the log vouches for: ms8 and records_check --records accept them, and the hand-back carries them", async (t) => {
  const root = glancePkg(t), reader = liveReader(root);
  await runGlance(root, reader, { verifier: replayVerifier(() => ({ items: [] })), k: 2 });
  const { runCheckpoint } = await import("../scripts/lib/skeleton/runner.mjs");
  const r = runCheckpoint({ root, checkpoint: "V8", profile: "private", registry: { schemaVersion: 1, __noStandard: true, modules: [{ name: "ms8-verdicts", version: "1.0.0", maturity: "stable", enabled: true }] } });
  assert.deepEqual(r.findings.filter((f) => /dispatch/.test(f.kind)).map((f) => f.kind), [], "no dispatch-unlogged, no dispatch-record-missing");
  const rc = run("records_check.mjs", "--root", root, "--records");
  assert.equal(rc.status, 0, rc.stdout + rc.stderr); assert.equal(JSON.parse(rc.stdout).ok, true);
});

// ---- the report ---------------------------------------------------------------------------------------------------
test("[req.light.report] the report: a record appended per run (private), LATEST.md rewritten with its headline and what the thorough check owes, and the level in CHECKED.json", async (t) => {
  const root = glancePkg(t);
  const f = (module, kind, statusClass, evidence) => makeFinding({ module, kind, units: [], statusClass, route: statusClass === "question" ? "digest" : "agent", basis: "b", evidence });
  const findings = [f("ms14-copyright", "rights-asset-unrecorded", "question", { type: "judgment", note: "n", asset: "assets/gases/b.png", file: "study-guide/gases.md", fix: "record its source" }),
    f("skeleton", "evidence-missing", "obligation", { type: "missing", what: "e" }), f("ms15-quick-quality", "q-placeholder", "question", { type: "judgment", note: "TODO", file: "study-guide/gases.md" })];
  const g = atLevel({ findings, approvalProblems: [], gate: { canPublish: false, blocking: findings.filter((x) => x.statusClass !== "question"), approvalProblems: [], questions: [] } }, "light");
  const r = checkReport(root, g, { coursewerk: "v1.1.0", unreviewed: ["u1", "u2"], at: "2026-11-29T12:00:00.000Z" });
  assert.equal(r.record.level, "light"); assert.equal(r.record.publishable, true);
  assert.equal(r.record.copyright.count, 1); assert.equal(r.record.copyright.copiedProse, "not run (no source texts here)");
  assert.deepEqual(r.record.owedForThorough, { evidence: 1, knowledge: 2 });
  assert.match(r.markdown, /^# Publishable now\n/); assert.match(r.markdown, /a warning: publishing is not held/); assert.match(r.markdown, /Never waived/);
  assert.ok(r.markdown.split("\n").length <= 45, "about 40 lines");
  const w = writeCheckReport(root, r);
  writeCheckReport(root, checkReport(root, g, { at: "2026-11-29T13:00:00.000Z" }));
  const lines = fs.readFileSync(path.join(root, w.record), "utf8").split("\n").filter(Boolean);
  assert.equal(lines.length, 2, "appended, one line per run"); assert.equal(lastRecord(root).at, "2026-11-29T13:00:00.000Z");
  assert.equal(fs.readFileSync(path.join(root, "private", "coursewerk", "checks", "LATEST.md"), "utf8"), reportMarkdown(lastRecord(root)));
  const { checkedRecord } = await import("../scripts/lib/core/site_export.mjs");
  const c = checkedRecord(root, { ...g, findings: [] });
  assert.equal(c.level, "light"); assert.ok(c.pages.every((p) => p.level === "light"));
  assert.equal(checkedRecord(root, { findings: [] }).level, "thorough");
});

test("[req.light.report] gate.mjs --level light --report writes the report and prints its headline; a record the harness cannot verify still holds at the light level", (t) => {
  const root = glancePkg(t);
  fs.writeFileSync(path.join(root, "study-guide", "gases.md"), GUIDE + "\n![A barometer](../assets/gases/barometer.png =400x)\n");
  fs.mkdirSync(path.join(root, "assets", "gases"), { recursive: true }); fs.writeFileSync(path.join(root, "assets", "gases", "barometer.png"), "png");
  const g = run("gate.mjs", "--root", root, "--level", "light", "--report");
  const out = JSON.parse(g.stdout);
  assert.equal(out.level.level, "light"); assert.equal(out.level.source, "this run");
  assert.deepEqual(out.blocking, ["skeleton/log-unverifiable"], "no git and no host record: the log cannot be checked, and that holds at either level");
  assert.equal(g.status, 1);
  assert.equal(out.report.report, "private/coursewerk/checks/LATEST.md"); assert.match(out.report.headline, /^Held: 1 problem/);
  assert.equal(out.report.copyright, 1, "the unrecorded figure is a warning in the report");
  const md = fs.readFileSync(path.join(root, "private", "coursewerk", "checks", "LATEST.md"), "utf8");
  assert.match(md, /barometer\.png/); assert.match(md, /a warning: publishing is not held/);
  assert.equal(run("gate.mjs", "--root", root, "--level", "medium").status, 2);
});

test("[req.sitetype.check-tasks] the site type offers two ready-made tasks, Quick check (publishable now) and Thorough check, each naming its level; the update stays the only offer", () => {
  const def = JSON.parse(fs.readFileSync(path.join(REPO, "site-type", "site-type.json"), "utf8"));
  const quick = def.tasks.find((x) => x.id === "quick-check"), full = def.tasks.find((x) => x.id === "thorough-check");
  assert.equal(quick.title, "Quick check (publishable now)"); assert.equal(full.title, "Thorough check");
  // each is one command for the whole job (v1.3.0, req.job.one-command), per chapter or for the course; each names its level
  assert.match(quick.instruction, /quick_check_job\.mjs --scope chapter <slug>/); assert.match(quick.instruction, /quick_check_job\.mjs --scope course/);
  assert.match(full.instruction, /thorough_check_job\.mjs --scope chapter <slug>/); assert.match(full.instruction, /thorough_check_job\.mjs --scope course/);
  assert.match(quick.instruction, /light check level/); assert.match(full.instruction, /thorough check level/);
  for (const x of [quick, full]) assert.match(x.instruction, /changes no course setting and approves nothing/);
  assert.equal(def.tasks.filter((x) => x.offer).length, 1, "at most one task offers itself: the update");
  for (const x of def.tasks) { assert.ok(x.title.length <= 80 && x.summary.length <= 200 && x.instruction.length <= 4000, x.id); }
});

test("[req.sitetype.no-cost] the site type's tasks say nothing of credit or cost: no size, budget, credit or estimate field, and no task text names one (owner 2026-12-01)", () => {
  const def = JSON.parse(fs.readFileSync(path.join(REPO, "site-type", "site-type.json"), "utf8"));
  const COSTLY = /^(size|budget|credits?|cost|costs|costUsd|estimate|estimatedCost|maxCredits?|hold)$/i;
  const keys = (v, at = "") => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [...(Array.isArray(v) ? [] : [`${at}${k}`]), ...keys(x, `${at}${k}.`)]) : []);
  assert.deepEqual(keys(def).filter((k) => COSTLY.test(k.split(".").at(-1))), [], "no cost or credit field anywhere in the definition");
  for (const x of def.tasks) {
    assert.deepEqual(Object.keys(x).filter((k) => !["id", "title", "summary", "instruction", "scopes", "who", "offer"].includes(k)), [], x.id);
    for (const text of [x.title, x.summary, x.instruction]) assert.doesNotMatch(text, /\b(credits?|budgets?|costs?|costly|estimates?|price|spend|spent)\b|\$\s?\d/i, x.id);
  }
  // the job's own instructions (the release's CLAUDE.md, COURSEWERK.md and PROCEDURE.md) name no budget and no price
  for (const f of ["alembic-job/CLAUDE.md", "CLAUDE.md", "PROCEDURE.md"]) {
    const text = fs.readFileSync(path.join(REPO, f), "utf8");
    assert.doesNotMatch(text, /\bbudgets?\b|\babout \$\d|\$\d+(?:\.\d+)?\s+(?:a|an|per|each|in total)\b/i, f);
  }
});
