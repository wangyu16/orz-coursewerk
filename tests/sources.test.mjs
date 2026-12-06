// Sources the teacher registers (v1.4.0; owner 2026-12-05; family SITE-TYPE-CONTRACT §5 draft 18): which of the teacher's
// files (private/files/…) are sources is the instructor's act, logged in their words; the register file mirrors the log; a
// registered folder covers files added later; the registered files are read as text (PDF, Word, HTML, plain text) and pinned
// by content, and they are the corpus the facts are checked against — in an Alembic job too.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { listSources, loggedSources, registerSource, sourcePath, unregisterSource, SOURCES_REGISTRY } from "../scripts/lib/core/sources.mjs";
import { registeredInputs, REGISTERED_FILE } from "../scripts/lib/core/registered_corpus.mjs";
import { sourceText, zipEntry } from "../scripts/lib/core/source_text.mjs";
import { filesScope } from "../scripts/lib/core/sources_job.mjs";
import { admissiblePin, fsInputReader, pinLedger, pinnedTexts } from "../scripts/lib/verify/references.mjs";
import { parseLog, readLogText, appendLogRecord } from "../scripts/lib/records/log.mjs";
import { thoroughRun } from "../scripts/lib/core/thorough_check.mjs";
import { indexAndFix } from "../scripts/lib/core/job_steps.mjs";
import { runGate } from "../scripts/lib/skeleton/full_gate.mjs";
import { uncheckedShipped } from "../scripts/lib/core/shipped.mjs";
import { liveReader } from "../scripts/lib/core/package_reader.mjs";
import { exportSite } from "../scripts/lib/core/site_export.mjs";
import { stubAlembic, stubAnswer, stubVerifierCommand } from "./helpers/job_stubs.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.dirname(HERE);
const C2 = path.join(HERE, "fixtures", "c2-chemistry-v2", "package");
const MODEL = "stub-model", CH = "chemical-equilibrium";
const LEAD = { role: "instructor", name: "Dr Lead" };
// a fact the C2 package states (its practice question 3) and owes evidence for
const FACT = "At equilibrium a reaction mixture contains 0.80 M of a reactant and 0.20 M of a product, and these values stay constant for an hour.";

function tmp(t, prefix = "cw-sources-") {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), prefix));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
/** A copy of the C2 package with its own sources cache. */
function pkg(t) {
  const dir = tmp(t), root = path.join(dir, "pkg");
  fs.cpSync(C2, root, { recursive: true });
  process.env.COURSEWERK_SOURCES_CACHE = path.join(dir, "sources-cache");
  t.after(() => { delete process.env.COURSEWERK_SOURCES_CACHE; });
  return { dir, root };
}
const put = (root, rel, data) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return f; };

/** A one-page PDF whose text layer holds these lines (Helvetica, standard encoding: ASCII text). */
export function makePdf(lines) {
  const content = lines.length ? "BT /F1 6 Tf 30 760 Td 9 TL " + lines.map((l) => `(${l.replace(/[\\()]/g, "\\$&")}) Tj T*`).join(" ") + " ET" : "0 0 m 100 100 l S";
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
/** A zip of these entries (deflated), as a Word document is. */
export function makeZip(entries) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, text] of Object.entries(entries)) {
    const data = Buffer.from(text, "utf8"), comp = zlib.deflateRawSync(data), n = Buffer.from(name, "utf8");
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(0, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, comp); centrals.push(ch, n); off += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const docx = (paras) => makeZip({ "[Content_Types].xml": "<Types/>", "word/document.xml": `<?xml version="1.0"?><w:document><w:body>${paras.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("")}</w:body></w:document>` });

test("[req.sources.register] the instructor registers a file or a folder in their words: logged, mirrored in sources.json (the contract's shape, unknown keys kept), a folder covering files added later; unregistering is logged too", (t) => {
  const { root } = pkg(t);
  put(root, "private/files/Textbooks/chem.pdf", makePdf(["Chapter one."]));
  put(root, "private/files/handout.txt", "A handout.\n");
  put(root, "private/files/not-a-source.txt", "Notes that are not a source.\n");
  // an unknown key the next writer keeps (top level and on an entry)
  put(root, SOURCES_REGISTRY, JSON.stringify({ format: 1, note: "kept", sources: [{ path: "private/files/Textbooks/", colour: "blue" }, { path: "private/files/planted.pdf", since: "2026-01-01T00:00:00Z" }] }));
  assert.deepEqual(listSources(root).sources, [], "the file alone registers nothing");
  assert.deepEqual(listSources(root).notRegistered, ["private/files/Textbooks/", "private/files/planted.pdf"]);
  const seq0 = parseLog(readLogText(root)).length;
  const a = registerSource(root, { path: "private/files/Textbooks/", words: "Use my textbook folder as a source." }, LEAD);
  const b = registerSource(root, { path: "private/files/handout.txt", words: "And the handout." }, LEAD);
  const recs = parseLog(readLogText(root)).slice(seq0);
  assert.deepEqual(recs.map((r) => [r.type, r.party.role, r.party.name, r.payload.event, r.payload.path, r.payload.instructorWords]), [
    ["steering", "instructor", "Dr Lead", "source-registered", "private/files/Textbooks/", "Use my textbook folder as a source."],
    ["steering", "instructor", "Dr Lead", "source-registered", "private/files/handout.txt", "And the handout."]]);
  const file = JSON.parse(fs.readFileSync(path.join(root, SOURCES_REGISTRY), "utf8"));
  assert.deepEqual(file, { format: 1, note: "kept", sources: [{ path: "private/files/Textbooks/", colour: "blue", since: a.since }, { path: "private/files/handout.txt", since: b.since }] }, "the planted entry is dropped; unknown keys kept");
  assert.ok(!Number.isNaN(Date.parse(a.since)));
  // registering again changes nothing and logs nothing
  const again = registerSource(root, { path: "private/files/Textbooks/", words: "again" }, LEAD);
  assert.equal(again.already, true); assert.equal(parseLog(readLogText(root)).length, seq0 + 2);
  // the folder covers the files in it now, and the ones added later
  let l = listSources(root);
  assert.deepEqual(l.sources.map((s) => [s.path, s.kind, s.files, s.missing]), [
    ["private/files/Textbooks/", "folder", ["private/files/Textbooks/chem.pdf"], false], ["private/files/handout.txt", "file", ["private/files/handout.txt"], false]]);
  put(root, "private/files/Textbooks/organic.docx", docx(["Later."]));
  put(root, "private/files/Textbooks/.DS_Store", "litter");
  l = listSources(root);
  assert.deepEqual(l.sources[0].files, ["private/files/Textbooks/chem.pdf", "private/files/Textbooks/organic.docx"], "a file added later is covered; hidden litter is not");
  assert.ok(!JSON.stringify(l).includes("not-a-source"), "a file nobody registered is no source");
  // a registered file that goes away is shown missing, never removed
  fs.rmSync(path.join(root, "private/files/handout.txt"));
  assert.deepEqual(listSources(root).sources[1], { path: "private/files/handout.txt", kind: "file", since: b.since, files: [], missing: true });
  // unregistering: logged in the instructor's words; the folder's files are no source any more
  const u = unregisterSource(root, { path: "private/files/Textbooks/", words: "Stop using the textbooks." }, LEAD);
  assert.ok(u.logged);
  const last = parseLog(readLogText(root)).at(-1);
  assert.deepEqual([last.payload.event, last.payload.path, last.payload.instructorWords, last.party.role], ["source-unregistered", "private/files/Textbooks/", "Stop using the textbooks.", "instructor"]);
  assert.deepEqual([...loggedSources(readLogText(root)).keys()], ["private/files/handout.txt"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, SOURCES_REGISTRY), "utf8")).sources.map((s) => s.path), ["private/files/handout.txt"]);
  assert.throws(() => unregisterSource(root, { path: "private/files/Textbooks/", words: "again" }, LEAD), /not registered/);
});

test("[req.sources.register] a path outside private/files/, with .., the whole of private/files/, or a folder without its \"/\" is refused; so is an act without the instructor's name or words — and nothing is logged", (t) => {
  const { root } = pkg(t);
  put(root, "private/files/Textbooks/chem.pdf", makePdf(["x"]));
  const n0 = parseLog(readLogText(root)).length;
  for (const [p, why] of [["study-guide/chemical-equilibrium.md", /starts with private\/files\//], ["private/files/../coursewerk/LOG.jsonl", /"\.\."/], ["private/files/Textbooks/../x.pdf", /"\.\."/],
    ["private/files/", /not the whole/], ["private/files//x.pdf", /empty/], ["private/files/a\\b.pdf", /backslash/], ["/private/files/x.pdf", /starts with/], ["", /name the file/],
    ["private/files/Textbooks", /is a folder: a folder path ends with "\/"/]])
    assert.throws(() => registerSource(root, { path: p, words: "use it" }, LEAD), why, p);
  assert.throws(() => registerSource(root, { path: "private/files/Textbooks/", words: "use it" }, { role: "agent", name: "executor", model: MODEL }), /instructor's act/);
  assert.throws(() => registerSource(root, { path: "private/files/Textbooks/", words: "​ " }, LEAD), /instructor's words/);
  assert.equal(parseLog(readLogText(root)).length, n0, "nothing was logged");
  assert.equal(fs.existsSync(path.join(root, SOURCES_REGISTRY)), false);
  assert.deepEqual(sourcePath("private/files/My Books/chem 2e.pdf"), { path: "private/files/My Books/chem 2e.pdf", folder: false });
  // the job's scope line
  assert.equal(filesScope("Scope: files private/files/My Books/"), "private/files/My Books/");
  assert.throws(() => filesScope("Scope: chapter gases (Gases)"), /Scope: files <path>/);
  assert.throws(() => filesScope("Scope: files private/files/../x"), /"\.\."/);
});

test("[req.sources.register] the command: register, list, unregister (JSON; refusals exit 2)", (t) => {
  const { root } = pkg(t);
  put(root, "private/files/Articles/a.txt", "An article about equilibrium.\n");
  const run = (...a) => spawnSync(process.execPath, [path.join(REPO, "scripts", "sources.mjs"), ...a, "--root", root], { encoding: "utf8", env: process.env });
  const r = run("register", "--path", "private/files/Articles/", "--name", "Dr Lead", "--words", "Use the articles as sources.");
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).files, ["private/files/Articles/a.txt"]);
  const l = run("list", "--read");
  assert.equal(l.status, 0, l.stderr);
  const out = JSON.parse(l.stdout);
  assert.equal(out.sources[0].kind, "folder"); assert.deepEqual(out.read, { files: 1, unreadable: 0 });
  assert.equal(run("register", "--path", "private/files/../x", "--name", "Dr Lead", "--words", "w").status, 2);
  assert.equal(run("register", "--path", "private/files/Articles/", "--words", "w").status, 2, "no name");
  assert.equal(run("register", "--path", "private/files/Articles/", "--name", "Dr Lead").status, 2, "no words");
  const u = run("unregister", "--path", "private/files/Articles/", "--name", "Dr Lead", "--words", "Not any more.");
  assert.equal(u.status, 0, u.stderr);
  assert.deepEqual(JSON.parse(run("list").stdout).sources, []);
});

test("[req.sources.anchor] the text of a registered file: PDF (pure JavaScript), Word, HTML and plain text; a scanned PDF or another kind of file is unreadable, never guessed", async (t) => {
  const dir = tmp(t);
  const pdf = await sourceText(put(dir, "a.pdf", makePdf(["The first line of the book.", "Second line (with parentheses)."])));
  assert.equal(pdf.ok, true, pdf.reason); assert.match(pdf.via, /^unpdf/); assert.equal(pdf.pages, 1);
  assert.match(pdf.text, /The first line of the book\.\s+Second line \(with parentheses\)\./);
  const w = await sourceText(put(dir, "b.docx", docx(["Le Chatelier &amp; Braun", "Second paragraph."])));
  assert.equal(w.ok, true, w.reason); assert.equal(w.text, "Le Chatelier & Braun\nSecond paragraph.\n");
  assert.equal(zipEntry(makeZip({ "x.txt": "hello" }), "x.txt").toString(), "hello");
  const h = await sourceText(put(dir, "c.html", "<html><head><style>p{}</style><script>var x=1</script></head><body><h1>Title</h1><p>One &lt;two&gt;.</p></body></html>"));
  assert.equal(h.ok, true); assert.equal(h.text, "Title\nOne <two>.\n");
  const m = await sourceText(put(dir, "d.md", "# Notes\r\n\r\n\r\n\r\nText   here.\n"));
  assert.equal(m.text, "# Notes\n\nText here.\n");
  const scan = await sourceText(put(dir, "e.pdf", makePdf([])));
  assert.equal(scan.ok, false); assert.match(scan.reason, /no text layer/);
  const png = await sourceText(put(dir, "f.png", Buffer.from([0x89, 0x50, 0x4e, 0x47])));
  assert.equal(png.ok, false); assert.match(png.reason, /not a text Coursewerk can read/);
  const broken = await sourceText(put(dir, "g.docx", "not a zip"));
  assert.equal(broken.ok, false); assert.match(broken.reason, /could not be read/);
});

test("[req.sources.anchor] the registered files are the corpus: pinned by content under their own path, read once, a changed file a new pin, an unregistered one no evidence; a given corpus keeps its own manifest; the teacher's files never ship", (t) => {
  const { dir, root } = pkg(t);
  assert.equal(registeredInputs(root, null), null, "nothing registered: no corpus");
  put(root, "private/files/Textbooks/chem.pdf", makePdf([FACT]));
  put(root, "private/files/Textbooks/scan.pdf", makePdf([]));
  put(root, "private/files/Textbooks/figure.png", Buffer.from([0x89, 0x50]));
  put(root, "private/files/other.txt", "Not registered, never read.\n");
  registerSource(root, { path: "private/files/Textbooks/", words: "Use the textbook." }, LEAD);
  registerSource(root, { path: "private/files/gone.pdf", words: "And the old one." }, LEAD);
  const s = registeredInputs(root, null, { withSummary: true });
  assert.equal(s.registered, 2); assert.equal(s.files, 1);
  assert.deepEqual(s.unreadable.map((u) => u.path), ["private/files/Textbooks/figure.png", "private/files/Textbooks/scan.pdf"]);
  assert.deepEqual(s.missing, ["private/files/gone.pdf"]);
  assert.ok(!s.dir.startsWith(root), "the corpus is kept outside the course");
  const texts = pinnedTexts(fsInputReader(s.dir));
  const pin = texts.get("private/files/Textbooks/chem.pdf");
  assert.equal(pin.kind, "registered"); assert.equal(pin.ok, true); assert.ok(pin.text.includes(FACT));
  assert.equal(texts.has("private/files/other.txt"), false);
  const ledger = pinLedger(readLogText(root));
  assert.equal(admissiblePin("private/files/Textbooks/chem.pdf", pin, ledger), true);
  // read once: the second pin reads nothing again
  const extracted = path.join(path.dirname(s.dir), "extracted");
  const before = fs.readdirSync(extracted).map((f) => [f, fs.statSync(path.join(extracted, f)).mtimeMs]);
  registeredInputs(root, null);
  assert.deepEqual(fs.readdirSync(extracted).map((f) => [f, fs.statSync(path.join(extracted, f)).mtimeMs]), before);
  // a changed file is a new pin under the same id
  put(root, "private/files/Textbooks/chem.pdf", makePdf([FACT, "A second edition adds this sentence about catalysts."]));
  const pin2 = pinnedTexts(fsInputReader(registeredInputs(root, null))).get("private/files/Textbooks/chem.pdf");
  assert.notEqual(pin2.sha256, pin.sha256); assert.notEqual(pin2.fileSha256, pin.fileSha256);
  // a given corpus: the registered pins join it, its own manifest is left as it was
  const inputs = put(dir, "inputs/SOURCE_CORPUS.json", '{"schemaVersion":1,"sources":[]}\n');
  const given = registeredInputs(root, path.dirname(inputs));
  assert.equal(given, path.dirname(inputs));
  assert.equal(fs.readFileSync(inputs, "utf8"), '{"schemaVersion":1,"sources":[]}\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(given, REGISTERED_FILE), "utf8")).sources[0].sourceId, "private/files/Textbooks/chem.pdf");
  // unregistered: no evidence, and the corpus holds it no more
  unregisterSource(root, { path: "private/files/Textbooks/", words: "Stop." }, LEAD);
  assert.equal(admissiblePin("private/files/Textbooks/chem.pdf", pin2, pinLedger(readLogText(root))), false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(registeredInputs(root, null), REGISTERED_FILE), "utf8")).sources, []);
  // the teacher's files are Alembic's own: never shipped, so nothing is asked to read them
  assert.ok(!uncheckedShipped(root, liveReader(root)).documents.some((d) => d.startsWith("private/files/")));
});

/** A verifier that finds each claim word for word in a passage and says so (the rest as the job stubs answer). */
function quotingVerifier() {
  const calls = [];
  const verifier = async (prompt) => {
    if (/"claims": \[/.test(prompt) && prompt.includes("\nPASSAGES\n")) {
      calls.push("semi");
      const nonce = prompt.match(/"nonce": "([0-9a-f]+)"/)[1];
      const [claimsPart, rest] = prompt.split("\nCLAIMS\n")[1].split("\n\nPASSAGES\n");
      const passages = rest.split("\n\n")[0].split("\n").map((l) => /^\[(\d+)\] (.*)$/.exec(l)).filter(Boolean).map((m) => ({ n: Number(m[1]), text: m[2] }));
      const claims = claimsPart.split("\n").map((l) => /^(\d+)\. (.*)$/.exec(l)).filter(Boolean).map((m) => ({ n: Number(m[1]), text: m[2] }));
      return { mode: "replay", model: "stub", costUsd: 0, raw: JSON.stringify({ nonce, claims: claims.map((c) => {
        const p = passages.find((x) => x.text.includes(c.text));
        return p ? { claim: c.n, verdict: "supported", quotes: [{ passage: p.n, text: c.text }], note: "" } : { claim: c.n, verdict: "not-found", quotes: [], note: "" };
      }) }) };
    }
    calls.push("other");
    return { mode: "replay", raw: JSON.stringify(stubAnswer(prompt)), model: "stub", costUsd: 0 };
  };
  return { verifier, calls };
}
const ms1 = (g, kinds) => g.findings.filter((f) => f.module === "ms1-sources" && kinds.includes(f.kind));

test("[req.sources.anchor] the thorough check checks facts against the registered sources: evidence quoted from the registered PDF is admitted and known; a changed file has the facts checked again against the new text; a file no longer registered is no source", async (t) => {
  const { root } = pkg(t);
  indexAndFix(root, { model: MODEL, fix: false });
  put(root, "private/files/Textbooks/chem.pdf", makePdf(["Chapter 5 reviews equilibrium mixtures.", FACT]));
  registerSource(root, { path: "private/files/Textbooks/", words: "Use my textbook as a source." }, LEAD);
  const v = quotingVerifier();
  const r = await thoroughRun(root, { chapters: [CH], verifier: v.verifier, model: MODEL });
  assert.deepEqual(r.sources, { registered: 1, files: 1, unreadable: 0, missing: 0, corpus: true });
  assert.ok(v.calls.includes("semi"), "the facts were sent to the verifier with the registered text");
  const unit = () => JSON.parse(fs.readFileSync(path.join(root, "private/coursewerk/units/practice/chemical-equilibrium.md.json"), "utf8")).units.find((u) => (u.evidence || []).some((e) => e.source === "private/files/Textbooks/chem.pdf"));
  const u = unit();
  assert.ok(u, "a fact's evidence cites the registered file by its path");
  assert.equal(u.evidence.at(-1).type, "quote-verified");
  const g1 = runGate(root, { level: "thorough" });
  assert.deepEqual(ms1(g1, ["evidence-source-undeclared", "evidence-span-unresolved", "reference-unpinned"]), [], "a registered source is known, and its quote resolves");
  assert.ok(!g1.findings.some((f) => f.kind === "evidence-missing" && (f.units || []).includes(u.id)), "the fact is evidenced");
  // the teacher replaces the file with a new edition (the sentence moves): evidence from the old text is reconsidered
  put(root, "private/files/Textbooks/chem.pdf", makePdf(["Second edition.", "Chapter 5, revised, reviews equilibrium mixtures in more depth.", FACT]));
  const g2 = runGate(root, { level: "thorough" });
  assert.ok(ms1(g2, ["evidence-span-unresolved"]).some((f) => f.units.includes(u.id) && /another version/.test(f.evidence.problem)), "the old quote no longer matches its pin");
  const v2 = quotingVerifier();
  const r2 = await thoroughRun(root, { chapters: [CH], verifier: v2.verifier, model: MODEL });
  assert.equal(r2.chapter.unchanged, false, "the chapter is checked again although its text did not change");
  assert.ok(v2.calls.includes("semi"));
  const after = unit();
  assert.equal(after.evidence.filter((e) => e.source === "private/files/Textbooks/chem.pdf").length, 1, "the new evidence replaced the stale one");
  assert.deepEqual(ms1(runGate(root, { level: "thorough" }), ["evidence-span-unresolved", "evidence-source-undeclared"]).filter((f) => f.units.includes(u.id)), []);
  // the instructor stops using it: the evidence cites no source now (the gate says so; nothing is cleared)
  unregisterSource(root, { path: "private/files/Textbooks/", words: "Stop using the textbook." }, LEAD);
  assert.ok(ms1(runGate(root, { level: "thorough" }), ["evidence-source-undeclared"]).some((f) => f.units.includes(u.id) && f.evidence.source === "private/files/Textbooks/chem.pdf"));
});

test("[req.sources.anchor] a register no logged act backs counts for nothing: a planted sources.json, or a log that does not verify", (t) => {
  const { root } = pkg(t);
  put(root, "private/files/x.txt", "Planted text.\n");
  put(root, SOURCES_REGISTRY, JSON.stringify({ format: 1, sources: [{ path: "private/files/x.txt", since: "2026-12-05T00:00:00Z" }] }));
  assert.equal(registeredInputs(root, null), null, "the file alone pins nothing");
  // an agent's record of the act is not the instructor's
  appendLogRecord(root, { type: "steering", party: { role: "agent", name: "executor", model: MODEL }, payload: { event: "source-registered", path: "private/files/x.txt", instructorWords: "x" } });
  assert.equal(loggedSources(readLogText(root)).size, 0);
  registerSource(root, { path: "private/files/x.txt", words: "Use it." }, LEAD);
  assert.equal(loggedSources(readLogText(root)).size, 1);
  const log = path.join(root, "private/coursewerk/LOG.jsonl");
  fs.writeFileSync(log, fs.readFileSync(log, "utf8").replace('"Use it."', '"Use it!"'));
  assert.equal(loggedSources(readLogText(root)).size, 0, "a log that does not verify registers nothing");
});

test("[req.sources.job] \"Use as a source\" is one command in an Alembic job: pull, the register in the request's words, push; then the Thorough check uses the registered sources by itself", (t) => {
  const dir = tmp(t), pk = path.join(dir, "pkg"), s = path.join(dir, "site");
  fs.cpSync(C2, pk, { recursive: true });
  fs.cpSync(pk, s, { recursive: true });
  fs.rmSync(path.join(s, "private/coursewerk/LOG.jsonl")); fs.rmSync(path.join(s, "private/coursewerk/verification"), { recursive: true });
  assert.deepEqual(exportSite(pk, s).problems, []);
  put(s, "private/files/Textbooks/chem.pdf", makePdf(["Chapter 5 reviews equilibrium mixtures.", FACT]));
  put(s, "private/files/Textbooks/scan.pdf", makePdf([]));
  const a = stubAlembic(dir, { site: s }), v = stubVerifierCommand(dir);
  const env = { ...process.env, ...a.env, COURSEWERK_VERIFIER: v.command, COURSEWERK_GATE_CACHE: path.join(dir, "cache"), COURSEWERK_SOURCES_CACHE: path.join(dir, "sources"), ANTHROPIC_MODEL: MODEL, COURSEWERK_PROGRESS: "off" };
  const job = (script, ...args) => {
    const cwd = fs.mkdtempSync(path.join(dir, "job-"));
    const r = spawnSync(process.execPath, [path.join(REPO, "scripts", script), ...args], { cwd, encoding: "utf8", env });
    let out = null; try { out = JSON.parse(r.stdout); } catch { out = null; }
    return { status: r.status, out, stderr: r.stderr };
  };
  const bad = job("sources_job.mjs", "--add", "--scope-line", "Scope: files study-guide/x.md");
  assert.equal(bad.status, 2); assert.equal(bad.out.usage, true);
  assert.ok(!a.calls().some((c) => c.args[0] === "pull"), "a wrong Scope line: nothing pulled");
  const r = job("sources_job.mjs", "--add", "--scope-line", "Scope: files private/files/Textbooks/");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.ok, true); assert.equal(r.out.done, "now a source"); assert.equal(r.out.kind, "folder");
  assert.equal(r.out.files, 2); assert.deepEqual(r.out.names, ["chem.pdf", "scan.pdf"]); assert.equal(r.out.saved, true);
  assert.deepEqual(r.out.unreadable.map((u) => u.name), ["scan.pdf"]);
  assert.deepEqual(a.calls().map((c) => c.args.join(" ")), ["pull work", "changes", "push work --dry-run", "push work"], "no hand-in: no questions");
  // what Alembic now holds: the register (its shape), and the act in the decision log, in the request's words
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s, SOURCES_REGISTRY), "utf8")).sources.map((x) => x.path), ["private/files/Textbooks/"]);
  const logText = fs.readdirSync(path.join(s, "private/coursewerk")).filter((f) => /^LOG(\.\d+)?\.jsonl$/.test(f)).map((f) => fs.readFileSync(path.join(s, "private/coursewerk", f), "utf8")).join("");
  const act = parseLog(logText).filter((x) => x.payload?.event === "source-registered");
  assert.equal(act.length, 1);
  assert.equal(act[0].party.role, "instructor");
  assert.equal(act[0].payload.instructorWords, "Task from the course type: Use as a source. Scope: files private/files/Textbooks/");
  assert.ok(!fs.readdirSync(s).some((f) => f.startsWith(".coursewerk-sources")), "nothing of the corpus is pushed");
  // the Thorough check uses the registered sources by itself: the facts go to the verifier with their text
  const th = job("thorough_check_job.mjs", "--scope", "chapter", CH);
  assert.equal(th.status, 0, th.stderr);
  assert.deepEqual(th.out.sources, { registered: 1, files: 1, unreadable: 1 });
  assert.ok(v.calls().includes("other"), "facts were checked against the registered text (a fact check is sent)");
  assert.doesNotMatch(th.out.evidence || "", /no file is registered/);
  // and "Stop using as a source" takes it away again
  const off = job("sources_job.mjs", "--remove", "--scope-line", "Scope: files private/files/Textbooks/");
  assert.equal(off.status, 0, off.stderr); assert.equal(off.out.done, "no longer a source");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s, SOURCES_REGISTRY), "utf8")).sources, []);
});
