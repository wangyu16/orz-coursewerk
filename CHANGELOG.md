# Coursewerk changelog

## v1.4.1 (2026-12-06)

Owner 2026-12-06 (Alembic's one course map, step 3): **one fact, one home.** The course's description lives in the
course map's Summary, the chapter list in the course's chapters, and About this course no longer repeats either. Patch
version: the site type definition (1.0.0-dev.11) and two starters; no command, record or check changes.

- **Site type definition 1.0.0-dev.11** (`req.sitetype.one-home`, SITE-TYPE-CONTRACT draft 21): the description detail
  says `"from": { "doc": "course-map", "heading": "Summary" }` (Alembic takes it from the published course map once the
  instructor chooses it in Settings; until then the typed description stays), and the course map says `"generated":
  { "heading": "Chapter sequence", "line": "{n}. **{slug}** — {title}" }` (Alembic writes the chapter list between
  `<!-- generated: chapters -->` and `<!-- /generated -->` on every chapter change; the line is the course map grammar's,
  so the spine reads it as before). COMPATIBILITY: vendor dev.11 only into an Alembic that accepts both fields.
- **Course map starter:** the empty markers under `## Chapter sequence` (Alembic fills them when the course map is
  started), and the Summary's hint as a comment (an unwritten Summary gives no description).
- **About this course starter:** says what belongs there: how the course runs, contact, where it meets; the
  description, the instructor, office hours and term policies have their own places. Its hints are comments, and
  `templates/starter-sections.json` lists its sections, so the quick check notes one left as the starter wrote it.
- `format-contracts/deliverables.md` and `PROCEDURE.md`: inside an Alembic course, never edit between the markers.
- Tests: `tests/site-type-assets.test.mjs` (dev.11, the two fields, both starters).

## v1.4.0 (2026-12-05)

Owner 2026-12-05: **the textbook, articles and raw documents the teacher uploads are knowledge anchors, but not every
private file is a source.** The teacher says explicitly which files, or which folder, are sources, and Coursewerk checks the
course's facts against exactly those. Minor version: a new capability (a new record, two new commands, a new job command,
the site type definition 1.0.0-dev.10, and a runtime dependency in the job release).

- **The register** (`lib/core/sources.mjs`, `req.sources.register`): registering a file (`private/files/<name>`) or a folder
  (`private/files/<folder>/`, every file in it now and later) is the instructor's act, logged in the hash-chained decision
  log in their words (`steering`, `source-registered` / `source-unregistered`, `instructorWords`), like declaring where
  verification may look. `private/coursewerk/sources.json` mirrors it in the contract's shape (SITE-TYPE-CONTRACT §5 draft
  18: `{ "format": 1, "sources": [{ "path", "since" }] }`, unknown keys kept), and Alembic reads it to show a Source mark;
  an entry no logged act backs counts for nothing, and a log that does not verify registers nothing. Paths outside
  `private/files/`, with `..`, the whole of `private/files/`, or a folder named without its `/` are refused.
- **`scripts/sources.mjs`**: `register` / `unregister --path … --name … --words "…"`, `list [--read]` (JSON: each registered
  path, folder or file, the files it covers now, `missing` when none; with `--read`, the files that cannot be read as text).
- **Anchoring** (`lib/core/registered_corpus.mjs`, `lib/core/source_text.mjs`, `req.sources.anchor`): the registered files are
  read as text — PDF through **unpdf** (pdf.js built for servers, pure JavaScript, MIT, about 3.5 MB installed, no
  dependencies; now in `package.json` and the job release's runtime packages), Word `.docx` by a small zip and XML reader
  of our own (node:zlib), HTML and plain text — and pinned by content (`fileSha256`, the text's `sha256`) under their own
  path as the source id, in `REGISTERED.json` beside a given corpus (its `SOURCE_CORPUS.json` untouched) or in a cache
  outside the course. The gate, `verify.mjs` and the thorough check use them with or without `--inputs`; a registered pin
  is evidence only while the logged register covers it (`admissiblePin`), and `ms1-sources` knows a cited registered path as
  a declared source. A file is read once (by its hash); a scanned PDF with no text layer, or another kind of file, is listed
  as unreadable, never guessed. A changed file is a new pin: its old quotes no longer match (`ms1-sources`, "quoted from
  another version of the text"), and the thorough check checks those facts again against the new text, the new evidence
  replacing the stale one (`verifySemi` `recheck`, `admitEvidence` `replace`). Passage windows are computed once per text.
- **The Thorough check in a job uses the registered sources by itself** (`thorough_check_job.mjs`); its summary says how many
  are registered and read, and, with none registered, that the facts stay owed and the instructor can mark a textbook as a
  source.
- **"Use as a source" / "Stop using as a source" as one command** (`scripts/sources_job.mjs --add|--remove --scope-line
  "Scope: files <path>"`, `lib/core/sources_job.mjs`, `req.sources.job`): pull, import, the instructor's answers, the
  register in the request's own words, a first read of the files (which cannot be read as text), hand-back and push; no
  questions handed in.
- **Site type definition 1.0.0-dev.10**: `sources: { registry: "private/coursewerk/sources.json" }` and the tasks
  `use-as-source` and `stop-source` (`scopes: ["files"]`, `who: "lead"`). COMPATIBILITY: vendor dev.10 only into an Alembic
  that accepts `sources` and the scope `files`, with a v1.4.0 job release.
- **The teacher's files never ship** (`core/shipped.mjs`): `private/files/` and `private/sources/` are Alembic's own paths
  (SITE-TYPE-CONTRACT §4), so a pack leaves them out and the gate no longer asks to read them.
- Tests: `tests/sources.test.mjs` (new), `tests/site-type-assets.test.mjs` (dev.10, the two tasks),
  `tests/one-command-check.test.mjs` (the job's evidence line).

## v1.3.3 (2026-12-05)

Owner 2026-12-05: **About this course is public, so it wears the front page's theme, and the front page wears the study
guide theme chosen in Course options.** Patch version: the site type definition only (1.0.0-dev.9).

- **Site type definition 1.0.0-dev.9** (`req.sitetype.plain-look`): `readme` says `"look": "front"` (was `"plain"`), and
  `website.theme` is `"study-guide"` (SITE-TYPE-CONTRACT draft 17): applying a study guide theme in Course options puts it
  in the About page too, and the website's front page uses it. Concept maps, assessment guides and the course map stay
  plain. COMPATIBILITY: vendor dev.9 only into an Alembic that accepts `website.theme` and `look: "front"`.

## v1.3.2 (2026-12-04)

Owner 2026-12-04: **only the study guide, slides and practice questions need a theme**; concept maps, assessment guides,
the course map and the course description are working documents, shown as plain rendered text, so people understand
their roles. Patch version: the site type definition only (1.0.0-dev.8); no command, record or check changes.

- **Site type definition 1.0.0-dev.8** (`req.sitetype.plain-look`): `concept-map`, `assessment-guide`, `course-map` and
  `readme` say `"look": "plain"` (SITE-TYPE-CONTRACT draft 16: Alembic offers no theme for them and shows them in the
  family's Plain theme once its carriers carry it). `study-guide`, `slides` and `practice` keep the course's theme per
  kind. Display only: no path, format, edit rule, role or website flag changes.
- Tests: `tests/site-type-assets.test.mjs` (the looks; version dev.8). COMPATIBILITY: vendor dev.8 with an Alembic that
  accepts `look` (Alembic `5919ba67` or later; an older Alembic's strict schema refuses the definition).

## v1.3.1 (2026-12-03)

Owner 2026-12-03: **a one-chapter Quick check took about 6 minutes, 2–3 was the target.** Measured on a local copy of
General Chemistry with no AI and no network (a stub helper), so the time was Coursewerk's own: get 19 s, **index 3 min
7 s**, the chapter check's mechanical part **2 min 7 s**, finish 21 s (5.9 minutes). Three hot spots, each now computed
once instead of over and over; every check finds exactly what it found before (same findings, same headline on the same
course). Patch version: no command, record or output changes.

- **Key-term matching** (`core/dependencies.mjs`, `termMatcher`, `headWordMatcher`): the index matches every unit against
  every key term (4,977 units × 277 terms, four readings of each text). A text's four readings are now computed once, and
  a term's pattern is tried only on a text that holds one of its letter runs (a necessary condition: the result is the
  pattern's own; the Kelvin sign and the long s fold as the case-insensitive pattern folds them).
- **The decision log's chain is verified once per text** (`records/log.mjs`, `verifyLog`): one index run verified the
  33 MB log about a dozen times. The verdict is remembered by the text's SHA-256; any changed byte is verified in full.
- **Write detection reads only what changed** (`skeleton/snapshot.mjs`, `treeId`): the check fingerprints the whole
  package before and after each module (about 15 times, 160 MB each). A file's hash is now reused while its size,
  inode, device, modification and change times are the same to the nanosecond (any write moves the change time); a file
  changed in the last 2 seconds is always read again.
- Measured after: get 16 s, index 42 s, check 32 s, finish 15 s (**1.8 minutes**, from 5.9), same findings.
- Tests: `tests/speed-caches.test.mjs` (each cache against the uncached computation).

## v1.3.0 (2026-12-02)

Owner 2026-12-02: **a check is one command.** Measured on testing (a one-chapter Quick check of General Chemistry chapter 1,
v1.2.0): 20 s to start the assistant, **3 min 18 s and about 30 AI calls for the assistant's own preparation** (pull,
import, index: one command per AI round trip), 67 s for the chapter check, 1.5 min and more to finish (export, hand-in).
Target: 2–3 minutes a chapter, 5 at most; a whole course in about an hour. Minor version: new commands and new records
(the thorough check's chapter records), and a new capability (the thorough check one chapter at a time, built on the quick
check); all additive, and every check finds what it found before.

- **The Quick check as ONE command** (`req.job.one-command`). `scripts/quick_check_job.mjs --scope chapter <slug> | --scope
  course` (or `--scope-line "<the request's Scope line>"`) runs the whole job in process, in the job's own order
  (`lib/core/check_job.mjs`, `lib/core/job_steps.mjs`): `alembic pull work`, the import, `alembic changes` and the answers
  recorded, the index of everyone's edits, the agent's mechanical fixes (block ids on every study-guide section inside one
  units session, only when some are missing; ATTRIBUTION.md when stale), the quick check (the same chapter check, records
  and reports as `quick_check.mjs`, whose runs moved to `lib/core/quick_run.mjs`), the export, the hand-back, `alembic push
  work --dry-run`, `alembic push work`, and the hand-in only after the push and only with questions. It prints one short
  JSON summary (headline, what it found and fixed, chapters, what waits in Needs you, saved, again, each step's seconds);
  a step that fails stops with a plain message, and finished work is still handed back and pushed (no questions handed
  in). It runs at most 20 minutes (a job's command limit); the model is `ANTHROPIC_MODEL` (or `--model`).
- **A chapter's check hands in what concerns that chapter** (with the course-wide interrupts, plans to approve and
  corrections), so finishing no longer runs the whole course's gate (about 2.5 minutes on General Chemistry); every other
  cluster the last digest left for next time keeps its place (`exportNeeds` `scope`). A whole-course check hands in from its
  wrap-up's gate, as before.
- **Progress lines within Alembic's limits** (`req.job.progress`): each step and each chapter (and, in the thorough check,
  each review phase) is a line; at most one every 5.5 s (12 a minute), lines that come together sent as one, at most 400 a
  run; a line before a long step without pauses is sent first (`progressLines`, `sayNow`).
- **The Thorough check, one chapter at a time, built on the quick check** (`req.thorough.reuse`;
  `lib/core/thorough_check.mjs`, `scripts/thorough_check.mjs --chapter <slug> | --course | --plan`,
  `scripts/thorough_check_job.mjs`). Per chapter it reuses every result still valid at the chapter's text (the slides'
  condensation reviews the quick check ran, the quick read's notes, every blind review logged at a unit's current text) and
  runs no quick read; it sends to the blind reviewer only what the chapter's units still owe: the condensation reviews not
  yet done, the absolutes' context review, re-verification (a counted blind review, then `reverifyUnits`; one already
  reviewed since is recorded without a call), the blind review of passages no review has read, the link and framing
  reviews, and the facts' evidence when a source corpus is given (none in a job: the facts stay owed, and the summary says
  so). The deterministic checks are the same at both levels and run once, in the gate at the thorough level that gives each
  chapter's verdict and the hand-in. A chapter checked thoroughly and unchanged since, owing nothing a run could do, is
  skipped. Its record (a `level: "thorough"` chapter line in `checks/<yyyy-mm>.jsonl`, and `checks/chapters/<slug>.thorough.md`)
  names the quick record it built on (`builtOn.light`: the sha256 of its canonical JSON, its time and content hash, current
  or not), what was reused (slides and their review dispatches, quick-read notes) and each phase's counts. Built on a quick
  check or from scratch, the findings are the same (tested).
- **The review tools a few calls at a time** (`verify.mjs` knowledge, absolutes, alignment, semi in process: `concurrency`,
  `stopAt`): the same records, in arrival order; on General Chemistry each tool reads the course for about 30 s before its
  first call, so the thorough check calls each tool once per phase.
- **Site type definition 1.0.0-dev.7** (`req.sitetype.check-tasks`): the Thorough check declares `scopes: ["chapter",
  "course"]` too; both instructions are one command for the scope line, run once (again only when it says `"again": true`),
  nothing else, and the instructor's message written from its output. The job's instructions (`alembic-job/CLAUDE.md`) say
  so first; `PROCEDURE.md` describes the thorough check per chapter.
- **Measured** with stub verifiers (no AI) on the public copy of General Chemistry (19 chapters), the job's helper stubbed:
  - *Quick check, one chapter*: 1.5 min for the command (get 2 s, index 36 s, the check 42 s with its quick read at 15 s a
    call, three at a time, finish 11 s), and 0 blind calls when the quick read has no new section to read; 2.4 min the first
    time on a course whose study guides lack block ids (the index and the minting session: 92 s). The agent makes about
    three AI calls (start the command, read its summary, write the message): with the assistant's 20 s start, about 2.5
    minutes in all, against about 6 before.
  - *Quick check, whole course*: about 45 s a chapter; 16 of 17 unchecked chapters in one command of 12.9 min (it starts no
    chapter that would leave less than 5 minutes for the wrap-up and the hand-in), the last chapter and the wrap-up (the
    whole light gate, about 2.5 min) in the next job: a fresh 19-chapter course in two jobs, about 20 minutes.
  - *Thorough check, one chapter* (after its quick check): 338 blind calls for a chapter no review had read (80 absolute
    statements, 254 passages, 4 link reviews; the slides' reviews reused): 12.3 min at 3 s a call; at 15 s a call, three at
    a time, it takes two or three commands (each stops in time, keeps what it reviewed, and the next goes on). The same
    chapter unchanged: 0 calls, 4.4 min (the index 36 s, what each chapter owes 40 s, the gate at the thorough level 165 s,
    the hand-in 14 s). A chapter with a few edited passages: those passages only.

## v1.2.0 (2026-12-02)

Owner 2026-12-01: **the Quick check, one chapter at a time.** A whole-course Quick check of General Chemistry (19
chapters) on testing ran 30 minutes and was cut off before it finished. Per chapter is now the normal way (target two to
three minutes, five at most); the whole course skips what is done and goes chapter by chapter, then a short wrap-up
(target an hour at most for a fresh 19-chapter course). Minor version: new commands and records, all additive; nothing a
package relied on weakens.

- **A chapter's quick check** (`req.light.chapter`). `scripts/quick_check.mjs --chapter <slug>`: the chapter's quick read
  (`verify.mjs glance`, up to 6 sections) and the condensation review of its cited slides, then the light check's fast
  parts on that chapter alone (`lib/core/chapter_check.mjs`: ms11, ms12, ms14, ms15 on a snapshot of the chapter's pages,
  assets and the course files they read; the record's integrity; its unindexed edits and notes). Its record is a line in
  `checks/<yyyy-mm>.jsonl` with `scope: { chapter }` and the chapter's content hash; its report is
  `checks/chapters/<slug>.md`. What only the whole course can tell (an asset two chapters share, R5 adapted sources, R6
  ATTRIBUTION.md, the README, the format, consistency and obligation checks) is the wrap-up's. `gate.mjs --level light
  --chapter <slug>` runs a chapter's fast parts alone; the thorough check has no chapter scope.
- **The whole course, chapter by chapter** (`req.light.course-run`). `quick_check.mjs --course` skips every chapter whose
  last record is current (same content, same chapter check, quick read done), checks the rest in course order, says each
  as done, then the wrap-up: the whole gate at the light level and the course report (which now says how many chapters
  were checked, in this run and unchanged). It starts no chapter after `--minutes` (default 15, under the 20 minutes a
  job's command may run) nor one that could not finish six minutes before the job's end when Alembic gives it
  (`ALEMBIC_JOB_DEADLINE`); stopping midway keeps every finished chapter, and the output says whether to run it again in
  the same job. `--plan` lists what is checked and what is not.
- **Progress lines** (`req.light.progress`): one plain line per chapter through the job's helper (`alembic progress`, or
  `alembic event progress` on an older Alembic; nothing outside a job; never needed).
- **Faster, same results.** The quick read and the condensation review run a few calls at a time (`--parallel`, default
  3 on the command line; `req.light.glance`); the runner can run modules a few at a time (`req.runner.parallel`; up to 4 in
  the quick check, its wrap-up and the export), each exactly as before, with the package's tree compared around the batch
  (any change: a defect, and the modules run again one by one); the gate's result is kept for an unchanged package
  (`req.gate.cache`), so the export after a whole-course quick check does not run the gate again.
- **Fix:** a finding about a deck named `slides/<chapter>.slides.md` (Alembic's name) now names its chapter; it was read
  as package-wide (`lib/core/workflow.mjs` chapterOfFinding), which at the thorough level held every chapter.
- **Site type definition 1.0.0-dev.6** (`req.sitetype.check-tasks`): the Quick check declares `scopes: ["chapter",
  "course"]`, and its instruction reads the job's scope line (`Scope: chapter <slug> (<title>)` or `Scope: the whole
  course`) and runs `quick_check.mjs` for it. The Thorough check is unchanged. Alembic must accept `scopes` before it
  vendors this version (COMPATIBILITY).
- **Measured** on the public copy of General Chemistry (19 chapters, 318 files; no AI calls): the light gate on the whole
  course took about 150 s one module at a time (the modules about 123 s: ms3-format 36 s, ms8 17 s, ms11 16 s, ms7 13 s;
  the skeleton's obligations 27 s), about 130 s with four at a time; a chapter's fast parts 9–21 s one at a time, 9–11 s
  four at a time; the index 34 s. A chapter's quick read is 6 calls, two rounds of three.

## v1.1.1 (2026-12-01)

Owner 2026-12-01: **Coursewerk does not care about credit or cost.** Patch version: a field Alembic no longer reads
is removed, and text that spoke of budgets and prices is reworded; no check, record or behaviour changes.

- **Site type definition 1.0.0-dev.5: no cost or credit in the tasks** (`req.sitetype.no-cost`). The `size` field is
  gone from all three tasks (`upgrade` was large, `quick-check` small, `thorough-check` large); each task keeps `id`,
  `title`, `summary`, `instruction`, `who` and `offer` as before. The Thorough check's summary no longer says it "costs
  more than the quick check" (it "takes longer"), and its instruction runs the gate again "until a run raises nothing
  new for you", without "or the job's budget is spent". Alembic accepts tasks without `size` and ignores it; it
  vendors the definition by checksum, so it takes this version when it next vendors it.
- **The job's instructions name no budget or price.** `PROCEDURE.md`: the work loop's batches are one to three
  chapters (no longer "or a session's budget"), the loop stops when a run raises nothing new (no longer "or the budget
  is spent"), Pacing speaks of rate limits, not a session's budget, and the quick read is "one call a section" (no
  longer "about $0.02 a section"). `README.md`'s Light mode and Full mode section drops the subscription price and
  "at higher cost"; `HANDOVER.md` drops a re-review's cost estimate.
- **Kept:** Coursewerk's own model-usage accounting (`costUsd` on dispatch records, the verify tools' summaries and
  the check record), which is its record of what it ran, not the person's credit.

## v1.1.0 (2026-11-30)

Owner 2026-11-29 (design note `design/2026-11-29-light-check-slides-plotly.md`, parts A and B; all ten questions as
recommended, except: copyright is a warning, never a gate). Minor version: a second check level and new checks, all
additive; nothing a package relied on weakens (an existing course stays thorough).

- **Two check levels: light ("publishable now") and thorough** (`req.level.course-setting`, `req.level.light-holds`).
  `coursewerk.mjs check-level --set light|thorough` sets the course's level in the instructor's words (logged; the file's
  `checkLevel` only mirrors it). Without their word, a new course is light (its decision log starts with the harness's
  `new-course` record: `site_import.mjs` for a site with no log, `init_output_git.mjs` for a new local package) and every
  course with a history stays thorough. `gate.mjs --level` checks one run at either level. The same checks run at both;
  at the light level only the record's integrity holds Publish (a log that does not verify, a lowered setting, a record
  edited by hand, a module that wrote the package or could not run, a dispatch the log does not vouch for). The
  confidence obligations are counted as owed for the thorough check — suspended, never waived — and a chapter publishes
  without its plan's approval; the publish decision records the level and the unapproved plans.
- **Copyright, by positive provenance — a warning, never a gate** (`req.light.copyright`, `req.light.copyright-digest`).
  New module ms14-copyright (question-only, both levels, every licence and profile): R1 a figure a page shows needs a
  cleared provenance record or its description (`<asset>.about.json`: a credit and licence `original`, or a licence with
  its source; a description that disagrees with the record is the agent's to reconcile); R2 media loaded from elsewhere;
  R3 a `.plot.svg`'s data (`orz.data`); R4 quotations attributed in place, at most 150 words unless a licence is named
  (callouts, the plan's misconceptions and a speaker's words are not quotations); R5 an adapted source's rights basis
  and attribution; R6 ATTRIBUTION.md as generated. Each instructor item is one digest question — I made it / Here is the
  source / Remove it / Later, in their words, never grouped; every answer but Later is owed to the agent. Nothing holds
  Alembic's Publish or `publish`/`pack` on it.
- **Organization and a quick quality pass** (`req.light.organization`, `req.light.block-ids`, `req.light.quality`). New
  module ms15-quick-quality (advisory notes for the agent): every study-guide `##` section carries an FC-02 block id
  (`scripts/block_ids.mjs --mint` adds the missing ones, changing nothing else), an asset one chapter shows sits in its
  folder, and no page is empty, holds placeholder text or a starter section unchanged (the starters' sections ship as
  `templates/starter-sections.json`). Advisory notes are never raised as open questions at publish.
- **The quick read** (`req.light.glance`). `verify.mjs glance` reads up to 6 sections a chapter (the first of each page,
  then seeded picks; a section read unchanged is skipped) for obvious slips, one call each; each note is a digest
  question (Apply the suggestion / Keep it / Later) while its section is unchanged. It clears nothing. Coverage:
  `private/coursewerk/checks/glance-coverage.json`.
- **The check report** (`req.light.report`). `gate.mjs --report` appends a record to `private/coursewerk/checks/<yyyy-mm>.jsonl`
  and rewrites `checks/LATEST.md` (the headline, copyright, organization, quality, what the thorough check owes);
  `CHECKED.json` gains `level`, top and per page. The two ready-made tasks bring it to Alembic.
- **Site type definition 1.0.0-dev.4: two ready-made tasks** (`req.sitetype.check-tasks`), *Quick check (publishable
  now)* and *Thorough check*, each naming its level; the update stays the only offered task.
- **Slides mirror the study guide** (`req.slides.provenance`, `req.slides.fidelity`). A content slide names its study-guide
  blocks in one line after its marker (`<!-- from: blk-… -->`) and copies their graphic units verbatim. New module
  ms11-slide-fidelity (deterministic): every formula, equation, `\ce{}`, SMILES string, figure and table on a slide is
  in the blocks it cites (M0 light normalization — never `\cdot` for `\times`, never a space inside `\ce{}` —, M1 the
  same MathML, M2 part of a source formula); a mismatch is a defect naming the slide and the nearest source formula (it
  holds the thorough check), an id that resolves to nothing a defect, a number the sources do not hold a note. A deck
  without `from:` lines is noted once and compared with the whole study guide (notes, not defects).
- **Slides inherit their sources' status** (`req.slides.inherit`). `verify.mjs condense` reads each citing slide's bullets
  against its blocks (ten slides a call, formulas as placeholders). A slide that cites resolving blocks, copies their
  graphic units, passed that review and whose sources are clear owes no evidence, absolute review, re-verification or
  spine link of its own; anything else falls back to what every unit owes.
- **The slide style** (`req.slides.style`). New module ms12-slide-style (advisory): twelve rules from orz-slides' layout
  grammar and capacity table (title words, bullets per box, bullet length, nesting, box words, one idea, a stacked
  graphic, an empty box, an unsized image, table size, an overflow estimate, a monotone deck). Defaults in
  `skills/courseguide-standards/slide-style.json` (6 bullets, 12 words, 8-word titles, 2 sources); a course sets its own
  with `coursewerk.mjs slide-style --set k=v` in the instructor's words.
- **The skill** (`skills/courseguide-standards`, `docs/authoring-guidelines.md`, `format-contracts/deliverables.md`): block
  ids on every study-guide section; slides copy graphic units verbatim, condense statements, cite their blocks; the
  style guide.
- **orz-markdown ≥ 2.10.0** in `package.json` (the slide checks read sections with `splitBlocks`, ≥ 2.8).
- A module added to the standard registry later (`since`) is added to an older package registry, never counted as dropped.

## v1.0.9 (2026-11-28)

- **Site type definition 1.0.0-dev.3: Course number and Term in the course details** (owner 2026-11-28; family
  SITE-TYPE-CONTRACT §5 details, FC-20). Two optional one-line details: `subtitle`, labelled "Course number" (e.g.
  CHEM 101; at most 120 characters), after the description, and `term`, labelled "Term" (e.g. Spring 2027; at most
  120 characters), after the level. Alembic shows the definition's details as Course details and names none itself;
  the course website's front page (orz-site 0.4) shows the course number under the title and the term with This
  semester. Nothing else in the definition changes; Alembic vendors it by checksum, so it takes this version when it
  next vendors it. `req.sitetype.course-details`.

## v1.0.8 (2026-11-20)

- **Grouped findings in Alembic's Needs you** (owner 2026-11-17; family FC-16 v1 §3). A finding that comes up in many
  places (General Chemistry: 496 lines of detail in a course plan) reaches the instructor as ONE grouped question, not
  one question per place trickling in up to 20 per job. It lists its places as the instructor sees them (the place and
  the passage beginning; each place's suggestion in full with it), at most 25, then how many more; its choice (Apply
  the suggestion / Keep it / Drop it / Later, as fit the kind; never "Change it differently", which takes words for one
  place) applies to every place, the unlisted ones too; the answer may name exceptions for single listed places.
  The hand-in adds `group: {v: 1, places, more}` to such a question, and the answer `exceptions` (additive: an Alembic
  that does not know `group` drops it, shows the question with its choices, and the answer applies to all). A grouped
  question counts as one in the 20, in the instructor's digest size and in `digest.remaining`; at most 500 places per
  question and 2,000 per hand-in (the rest wait). `apply` records the answer place by place, one answer record per
  choice, each place through the binding guard as asked; a place changed since is asked again on its own and never
  grouped again; Later is per place; Drop it and Apply on a concern are owed to the agent once per question.
  Confirmations, keep as written, keep on an edit, rights and authorship (words required) are never grouped.
  `req.host.alembic-needs-grouped`.
- **Grouped findings, audit fixes** (2026-11-19; family FC-16 v1 §3, STATUS D-151).
  - A group offering "Apply the suggestion" lists every place it applies to (at most 25, `more` 0); the rest go into
    further grouped questions, so Apply never takes a suggestion the instructor did not see. `apply` never takes Apply
    on a place its question did not list (asked again on its own). Groups without Apply may still count places in `more`.
  - A place is grouped only when its suggestion and the reviewer's words fit a place's detail (1000) in full; otherwise
    it stays a question of its own, which shows it whole (or offers no Apply when too long).
  - The detail says "where the places are listed, you can choose another answer for single places" (true on a host
    without the list); the first places in words are the line `group.fallback` names, which a host that shows the list
    leaves out.
  - `apply` reads a grouped question only while its record holds a one-click kind; otherwise nothing is recorded.
  - The needs record keeps a grouped question's places compactly (the units once, with the hashes seen; per place its
    finding and unit indexes; bases only when not the plain one): 2,000 places in under 200 KB, so a big hand-in no longer
    pushes older ones out. An answer to a hand-in the record no longer keeps is reported to the agent once, as asked
    again (it was ignored silently), and its id is never handed in again.
  - A place whose passage is gone comes back as a question in words; a place the instructor put off with Later is never
    folded into it, and is marked "You chose Later last time". A grouped question says it for "all" or "some" of its
    places as they were.
  `req.host.alembic-needs-grouped`.

## v1.0.7 (2026-11-17)

FC-16 batch (owner 2026-11-17: "all three as recommended"; family FC-16 v1 §11 O4, O5, O7, O9; SITE-TYPE-CONTRACT
draft 15).

- **Records budget per site: 200 MB** (FC-16 O4, family STATUS D-146). The budget is Alembic's, and Alembic has allowed
  200 MB since 2026-11-07; `site_export`'s `RECORD_LIMITS.bytesPerSite` moves from 50 MB to 200 MB. 200 files per change
  and 4 MB per file are unchanged. `req.records.site-export`.
- **`site_export` keeps the review parts a folder already holds.** On a folder already (partly) in Alembic's layout, the
  monthly `.jsonl` parts are carried byte for byte and one-file records appended after them; before, every `.jsonl` part
  was dropped. The decision log is read whole from its parts, too. `req.records.site-export`.
- **`records_check.mjs --records`: the review records the log binds** (FC-16 O5). Additive mode: besides the chain, it
  checks every verification record against the decision log as the gate does (ms8 dispatch-unlogged /
  dispatch-record-missing) — each record reads whole with its shared prompt parts, is the one its logged dispatch
  vouches for and is filed under that dispatch (`verification/<dispatch>.json`, or a `.jsonl` line whose `"file"` is
  `<dispatch>.json`); each logged dispatch keeps its record; every file in a folder under `verification/` is the shared
  prompt part its name says; and every file at the top of `verification/` is a `.json` record or a `.jsonl` part — in
  either layout (Alembic's monthly `.jsonl` parts included). The log's dispatch entries are indexed once, so checking a
  course's records is linear in the log (General Chemistry, 5,299 records: about 4.0 s → 2.5 s). A returned course with a rewritten, removed or planted record, or
  an altered part, is refused at once, not at its next gate run. The output adds `records`. Without `--records` nothing
  changes; Alembic adds the flag to its hand-back and bring-in check when it is ready. `req.records.chain-check-bound`.
- **Send to / take from Alembic** (FC-16 O7). `scripts/alembic_transfer.mjs send --root <folder>` makes the zip
  Alembic's "Bring in a course from my computer" (a new course) or "Bring it back" (a folder Alembic handed out) takes:
  an imported hand-out is handed back in a copy (append-only, as `site_handback`); otherwise only what is not yet in
  Alembic's layout is converted in the copy (a decision log part over 3.5 MB is cut into parts; review records held one
  file per record are appended to the monthly `.jsonl` parts, the parts the folder holds going byte for byte) and the
  rest goes as it is. A deck written as `slides/<chapter>.md` goes as `slides/<chapter>.slides.md`, the name Alembic
  gives a chapter's deck (else Alembic files it as a loose page, not the chapter's slides), with `ATTRIBUTION.md`
  following; a note names each rename. Left out: `.git`, `node_modules`, the assembled carriers (`.md.html`,
  `.slides.html`, `.paged.html`), system files (`.DS_Store`, `Thumbs.db`, `desktop.ini`, `__MACOSX`) and every hidden
  file or folder (`.env`, `.claude/`, `.vscode/`, `.gitignore`, …) except Alembic's hand-out note
  (`.alembic/handout.json`) and Coursewerk's host record (`.coursewerk-host.json`); a note names the hidden ones.
  `SHA256SUMS` lists every file that goes; `records_check --records` must pass on exactly that. Alembic's size limits
  are reported (a file over 4,000,000 bytes; a record file over that on a bring-in, over 16 MB on a bring-back). The
  folder itself is never changed. It prints the page to open (the course's "On my computer"
  panel, from the folder's hand-out note) and what to choose there. `take` prints where to download a course and the
  steps after. Coursewerk holds no credentials and uploads nothing: sending stays the instructor's act.
  `req.host.alembic-transfer`.
- **Site type definition 1.0.0-dev.2: slides and the README combine edits by block** (SITE-TYPE-CONTRACT draft 15,
  edits `blocks`). Two people changing different slides of a deck, or different sections of the README, at once now
  both keep their changes; before, the whole document was one block. The study guide and practice stay `sections`, the
  plans `keep-both`. Alembic vendors the definition by checksum, so it takes this version when it next vendors it.
  `req.sitetype.edits-blocks`.
- **`COMPATIBILITY.md` points to FC-16 v1**, the family's Coursewerk ↔ Alembic hosting contract, as the pinned
  contract, with Coursewerk's half in brief (FC-16 O9). `req.host.fc16-pointer`.

## v1.0.6 (2026-11-17)

- **"Needs you" questions read as the instructor's** (owner 2026-11-03, family STATUS D-133). The questions
  `alembic_needs.mjs export` hands to Alembic were written for the harness: file and line ("concepts/course.md, line
  67"), internal codes (D48, "spine", unit and plan-node ids) and raw markup (`{{sp[info] Objective 18.5a}}`). Now each
  question names its place as the instructor sees it ("In the course map, the line “…”", "In the study guide for
  “Gases”, the passage beginning “…”"), quotes content as it reads (orz markup, maths, chemistry and sub/superscripts
  rendered to plain text), and says in one sentence what is wrong and in one what is suggested. The paths stay in the
  question's refs (Alembic shows them as page names); the harness's own wording and codes are kept for the assistant
  in the record of what was asked (`private/coursewerk/digest/alembic-needs.json`, each question's `assistant`), never
  in the hand-in. One-click choices where an answer's meaning is Coursewerk's own: Apply the suggestion / Keep it /
  Later for a reviewer's suggestion about the instructor's text (a knowledge concern or a clarification, where
  "apply" is Coursewerk's acceptance), a plan line that may be wrong, and detail in the plan; Keep it / Drop it / Later
  for a passage off the plan. Kinds with choices of their own keep them, and a digest choice still records the
  instructor's words. Wording only: every finding, basis, key and answer means what it meant. The hand-in format is
  unchanged. `req.host.alembic-needs-wording`.
  After an independent audit: an instructor never adopts or confirms words they cannot see (whatever an answer adopts
  or confirms is shown in full; if it cannot be, no one-click choice); maths and chemistry read exactly as KaTeX and
  mhchem typeset them (NO₃⁻, NH₄⁺, Na⁺(aq), J K⁻¹ mol⁻¹); the agent's and a reviewer's own words keep every word (only
  exact harness codes go); a concern without a suggestion is worded neutrally; a suggestion also offers "Change it
  differently", with the instructor's words.
  After a second audit:
  - **Mechanism change (narrow, fail-safe):** `alembic_needs.mjs apply` records a correction as kept only on an exact
    "Keep" and undone only on an exact "Undo", and a plan approval only on an exact "Approve" or "Not yet". Any other
    answer is skipped and asked again, never silently kept: an answer Coursewerk does not recognise never counts as keep,
    accept or confirm. Before, any correction answer other than "Undo" was recorded as kept. A correction always offers
    Keep / Undo.
  - **What an answer binds is shown.** "Confirm", "Keep as written", "Accept as mine" and keeping an unasked edit bind
    the whole passage, so the question shows each whole passage. If it cannot (too long, or unreadable), the question
    offers no one-click choice and says the page holds the exact text. A reviewer's suggestion, which no page holds, is
    always shown in full. Applying a suggestion and claiming authorship are never pre-chosen. A recommendation's own words
    are shown whenever they say more than the choice.
  - Maths keeps its accents and enclosures (x̄, Ĥ, F⃗, ν̃, Å, struck and boxed terms), reads arrow conditions top
    first, uses orz-markdown's guards (a formula too long, or one that defines macros, reads as its source, as does one
    KaTeX rejects) and checks it uses orz-markdown's KaTeX. The agent's and a reviewer's own words keep values that
    look like codes ("(D65)"), amounts ("$25 … $40") and file names. The hidden copy's unit list is bounded.
  After a third audit, two more deliberate changes to how answers from Alembic are recorded (narrow, fail-safe boundary
  rules; both close gaps older than this change):
  - **Only an exact choice means yes.** A digest answer counts as confirm, claim, adopt, apply, keep or revert only
    when it is one of the question's exact choices. Free words are recorded as said (`said: …`), so no reading of an
    answer can take them for a yes, and the assistant takes them up. A question that confirms, claims or adopts what
    passages hold is asked again with its choices instead. Before, a typed "Confirmation must wait…" counted as a
    confirmation, because answers were read by their first word.
  - **An answer binds the passage as it was asked.** The record keeps each passage's hash as asked. If a passage
    changed before the answer is read, the answer is skipped and the question asked again. A question asked before
    this check is asked again unless its one finding can be checked. Because of this, a passage too long to show again
    offers its one-click choices, never pre-chosen, and says the page holds the exact text.
  - Also: a long suggestion that cannot be shown is said plainly to be unappliable from Alembic (no Apply); a long
    correction shows the words it removes and is never pre-chosen; control characters never reach a hand-in, and refs
    pass Alembic's path checks; the record stays under 3 MB; maths follows orz-markdown's per-page budgets; the
    question about an unasked edit of the instructor's text shows every passage that "Keep" adopts.
  After a fourth audit (narrow, fail-safe):
  - **An answer is checked against the passage as it reads now, not as last indexed.** The record keeps the hash of
    each bound passage's live text; Alembic's job applies answers before it re-indexes, so an edit made on the page
    between jobs is now caught and the question asked again. A passage that is missing, or a record that does not name
    every passage the answer binds, is asked again, never passed. A passage that was absent when asked passes only if
    it is still absent.
  - **Words the instructor answered in are the assistant's to act on.** They come back in the apply output with
    outcome `said`. The question stays open and owed to the assistant, and is not asked again, until the assistant
    records what it did (`alembic_needs.mjs taken-up`). An old typed "Apply the suggestion" no longer closes a
    concern.
  - A question that confirms, keeps or adopts text keeps its own choices even when the words it is about are too long
    to show; nothing is pre-chosen and the answer is checked as asked. A question whose passage cannot be read takes the
    instructor's words for the assistant.
  - The ms8 change of the third audit is withdrawn: the finding names the edited unit, as before (finding ids and the
    red-team suites unchanged). The other holders a "Keep" adopts are shown and checked only in Needs you.
  - A quote cut inside orz markup reads without the stray braces; table rows read as text; a rights interrupt no longer
    shows the check's field names.
  After a fifth audit (narrow, fail-safe):
  - "Keep it removed" never adopts anything: the answer is checked against whatever holds the removed words now, and is
    asked again once any passage holds them again.
  - Words on a disputed claim are never read as a change the instructor asked for.
  - Words still owed to the assistant are listed again in every later job (apply `owed`, export `owedToYou`, status
    `owedWords`), and can be taken up even after the hand-in has left the record. Words taken up on a question only the
    instructor's choice can settle (confirm, keep, accept as theirs) leave it to be asked again with its choices.
  - An answer to a question asked before the passage check is reported "asked again" once, not in every later job.
  After a sixth audit:
  - **One binding guard (narrow, fail-safe).** Every choice that acts on text from Alembic (confirm, keep, adopt,
    accept as mine, revert, apply) runs only when, for every passage it touches, the text as indexed, the text as it
    reads now and the text the question showed are the same; otherwise it is asked again. The acts read different
    representations of a passage (the index, the live text, the index's holders); this rule makes them agree, for every
    kind, including any added later (the binding kinds come from the digest's own lists).
  - "Change it differently" and "Drop it" carry the instructor's words to the assistant, owed until taken up.
  - Words are owed per answer, so a later answer to the same or a re-asked question is never lost, and they are listed
    once per question, with what the instructor wrote in the words box. Interrupt and M5 answers show their words in
    the apply output.
  After a seventh audit:
  - **One question, one finding, for a choice (a per-construct limit).** An answer binds every finding of its entry,
    while the question shows one; so a choice that acts (Apply, Change it differently, Keep it, Drop it, Confirm, Accept
    as mine, Keep / Revert, Change it) is offered only for an entry of a single finding. An entry that clusters several
    is answered in words, which go to the assistant; a choice an earlier hand-in offered on one is read as words.
  - Work the instructor asks for is tracked: "Apply the suggestion" where no Coursewerk check does the work (a concern,
    a plan line, detail in the plan), "Change it" on a disputed fact, and answers to interrupts and the assistant's own
    questions are owed to the assistant, with the instructor's words, until it records taking them up. Every recorded
    answer returns what the instructor chose and wrote.
  - An answer whose act is refused is logged once; an old taken-up record reads its question's kind from the answer.
  After an eighth audit, and the owner's decisions of 2026-11-16:
  - **A finding that comes up in several places is asked place by place** when its kind has choices (one question per
    finding, with its own passage and choices), so each can be settled from Alembic; only a kind no choice acts on stays
    one question in words. A question's id hashes its findings too, and an export under a changeset id already handed
    in is refused (Alembic keeps the first hand-in under an id).
  - **One click** (owner): "Apply the suggestion", "Keep it", "Drop it" and "Later" are the instructor's whole answer;
    the words box is optional and the choice is recorded as their words. A confirmation, "Keep as written", "Keep" on an
    edit and "Accept as mine" still need their words. "Change it differently" without words is asked again.
  - From a teacher-reviewer's reading of General Chemistry: a passage the text no longer holds is said so ("a passage
    that is no longer in the text as it stands") and offers no Keep / Drop; a question in many chapters names five and
    says how many more; a note naming its own place says it once.
  After a ninth audit:
  - **Fix: every answer of a digest is recorded.** Alembic gives every answer of one digest the same item id;
    `alembic_needs.mjs apply` took the item alone as "already recorded", so only the first answer of each digest was
    recorded and the rest were skipped. The bug is in v1.0.5; v1.0.6 fixes it. An answer is
    now one question of one item in one hand-in. Nothing to migrate: the answers v1.0.5 skipped were never recorded, so
    their questions are asked again (Alembic's catch-up returns only the current session's digests, and a v1.0.5
    hand-in carries no passage hashes, `seen`, so a choice that acts on text is asked again even if still returned).
  - The instructor's digest size counts questions, after a cluster is split place by place, and the questions are taken
    one per cluster in turn, so a cluster of hundreds never takes every place from the other kinds. What is left is
    counted in questions, and the hand-in says it (`digest.remaining`, additive) so Alembic can say how many more follow.
  - A passage the text no longer holds offers no choice for any kind (a reviewer's suggestion could still be applied).
  - Confirm, Keep as written, Keep on an edit, Still correct and Accept as mine always need the instructor's words,
    whatever the record of the question says.
  - "Later" on one place of a split cluster brings that place back first, marked; a cluster is split when any of its
    places has choices; "and 1 more chapter"; a source is named by its title, and the rights words are plain; a
    plan point the plan no longer holds is said by what it is.
  - Apply reads the package for its passage check once, and again after any answer that changes what the check reads
    (an Undo, or an answer that adopts, claims or confirms), so a later answer of the same run about changed text is
    asked again (tenth audit).
  After a tenth audit:
  - Titles holding `$` are shown as written; "Captured rights evidence" at the start of a sentence stays capitalised; a
    package whose passages could not be read says so ("could not be read here") instead of calling them gone; a cluster
    whose every remaining place the instructor put off says "You chose Later last time".

## v1.0.5 (2026-11-07)

- **Compact review records** (owner 2026-11-07: General Chemistry's verification records reached 56 MB, over the 50 MB
  an Alembic site's records may hold). A new dispatch record stores its prompt's large, repeated blocks — the reviewer's
  instructions and an alignment review's whole chapter plan — once, by content hash, in
  `private/coursewerk/verification/parts/`, and keeps its prompt as `promptParts`. The log binds exactly what the
  reviewer was shown, with the same hashes as before; every reader puts the prompt back and gets the same answers;
  records written before read unchanged; a missing or altered part makes the record unreadable (a blocking defect).
  On a copy of General Chemistry a new alignment record is about 3 KB instead of 11 KB, a knowledge record about
  3 KB instead of 3.9 KB. A file in a folder under `verification/` that is not a hash-named part is a blocking defect
  (`dispatch-unlogged`), as is a file under a part's name that is not that part; a part write that fails leaves no
  temp file behind. `req.records.compact-review`.
  **Compatibility:** a package with compact records needs v1.0.5 or later. v1.0.4 and earlier read a part as an
  unlogged record and cannot put a compact record's prompt back, so they block such a package (they fail closed; nothing
  is wrongly cleared). A host (Alembic) must move to v1.0.5 before any compact record is written.
- **The chain check** (Alembic Door E): `scripts/records_check.mjs --root <pkg> [--extends <earlier log>]` prints
  `{ok, problems}`: the decision log verifies and continues the one last held, in either layout; a log with no records is
  refused, with or without `--extends`. Reads only.
  `req.records.chain-check`.

## v1.0.4 (2026-11-07)

- **The chapter's own frame is framing** (owner 2026-11-06, from the General Chemistry relink; narrowed after an
  independent audit). Framing now also covers: units under a section titled exactly "Chapter logic" or "About this
  chapter"; the objectives listed under an exact "(Chapter) learning objectives" title, where the restated-objective
  check passes each one; a chapter-objectives box directly under a study guide's `#` title, when every item it lists
  passes the same check; and a `###`-or-deeper label heading with no text under it. Framing units are read for off-plan
  content (`framing-review-owed`, D42) and owe no spine link. A knowledge claim in framing still gets the blind
  knowledge review (best effort, as for teaching); that review now also covers framing units that existed before this
  change (Summary, Introduction and the like). Known limit, as for those titles: a section's title decides framing, so
  knowledge-only lesson prose put under "Chapter logic" or "About this chapter" is framing (still read, owing no link).
  Unchanged: framing still carries no fact (D19-I); prose among the objectives stays teaching (red team r1 C3-06);
  `#`/`##` heading units and headings over text stay teaching (r2/r3 C3-03); practice files gain no new framing.
  `objective-uncovered` now names the framing units an uncovered objective is linked from. `req.units.framing-frame`.
- **The reference box closes the study guide.** courseguide-standards and the deliverables contract put the `:::info`
  Reference / Audience / Package license box last, under its own `## About this chapter`; the chapter objectives come
  first. Both boxes carry facts, so they stay teaching and each owes a spine link to the chapter's objectives.

## v1.0.3 (2026-11-05)

- **The update task** (family SITE-TYPE-CONTRACT draft 14, owner 2026-11-05: D5/D6). The site type declares one named
  task, `upgrade` ("Bring this course up to date"), which Alembic offers the owner and deputy when a course was last
  brought up to date by another release, and keeps in the assistant's ready-made tasks. Its instruction runs only this
  release's own tools (records move, the v0.12 migration guide, units relink, record paths), changes no course text
  beyond what they require, approves nothing, and brings every approval to the instructor as a question.
  `req.sitetype.tasks`.

## v1.0.2 (2026-11-04)

From the General Chemistry Phase 0 (owner approved 2026-11-04): a 19-chapter course converted from a pre-v0.12 plan
blocked on 2,130 items, and part of that was the harness's own.

- **Value consistency (MS7) finishes on a large course.** It timed out at the fixed 120 s limit and checked nothing. Term
  resolution is now computed once per scan and the recheck re-runs a module once for all its findings (minutes to
  seconds); the module time limit grows with the package (120 s plus 40 ms per file). A run or recheck that does not
  finish is a blocking `module-failed` that says it timed out, and after how long. `req.runner.module-time`.
- **The mechanical reader reads worked forms as written.** Not claims of balance (skipped and counted): a reaction a
  sentence asks to balance, a balancing step the unit completes, a half-reaction skeleton in a redox text, a trend arrow
  between two elements in a text about periodic trends (Be→B). Read as written: scientific notation as one number ("a×10^m / b×10^n"), statements set
  apart by `\quad`, a variable glued to a number (2n², 4s³), a unit written just after the maths, a change of unit
  written as a factor (734 mmHg = 734/760), an integer's trailing zeros (320 at two significant figures). Real errors
  are still caught. `req.mechanical.balance-intended`, `req.mechanical.recompute-readings`.
- **Two records are recognised.** `provenance/coursewerk/CHECKED.json` is a named harness record, not an unread shipped
  file; an asset's description `<asset>.about.json` (SITE-TYPE-CONTRACT draft 12) is no asset of its own (no provenance
  record, no visual review). `req.records.checked-record`, `req.records.asset-description`.
- **`units.mjs relink`**: after a pre-v0.12 plan was standardized, maps each chapter's old objective ids one to one, in
  order, onto the new objectives (refusing a chapter whose counts or texts do not correspond, with the reason) and links
  the units from the markers the materials carry, through `link`, logged; no text is edited. `req.units.relink-converted`.
- **`alembic.json` in an Alembic site is Alembic's.** In host mode (an Alembic job's folder, the gate's existing test) the
  local manifest rule no longer judges it (SITE-TYPE-CONTRACT §4: schema 3, `units`, discovery details in Alembic); a local
  package keeps the rule. `req.format.site-manifest`.
- **Display maths is read as orz-markdown parses it.** Two inline spans written back to back (`$a$$b$`) are no longer
  an unclosed `$$`; a display left open, or a `$$` printed as text, still is. `req.format.display-math`.
- **`scripts/records_paths.mjs`**: points paths stored in the media record (PROVENANCE.json) at renamed decks
  (`slides/<ch>.slides.md`), logs it and regenerates `ATTRIBUTION.md`. `req.records.paths-fix`.
- **Plans off the website** (family SITE-TYPE-CONTRACT draft 13, owner 2026-11-04): the concept map,
  the assessment guide and the course map are marked `"website": false` (kept in the course, never published); the
  website links each unit's study guide, slides and practice only. `req.sitetype.plans-off-website`.

## v1.0.1 (2026-11-04)

- **Site type: `figures` becomes `assets`** (family SITE-TYPE-CONTRACT draft 12, owner 2026-11-03). The definition
  names where a page's assets live as `assets`; the places are unchanged, and which kinds of file an asset may be is
  Alembic's list, the same for every course. Alembic may keep a description beside each asset
  (`<asset>.about.json`: title, what it shows, subject, topic, source, credit, licence), which Coursewerk's tools may
  read. Requirement `req.sitetype.assets`.
- Since v1.0.0 on main: the site-layout guard and the job rules (never stop to ask; pull into `work/` only; no
  needs export when no questions are handed in).

## v1.0.0 (2026-11-02)

The redesign. Coursewerk is rebuilt around one idea: the instructor sets direction and standards, the agent does the
production, and every claim the package makes is either checked or visibly open. Tried on two real courses before
release: a 19-chapter General Chemistry course (re-evaluated, corrected and handed to Alembic) and an upper-level
Chemistry of Macromolecules course written chapter by chapter from the instructor's approved plans.

- **The instructor owns the spine.** Each chapter's plan (a concept map and an assessment guide, with stable anchors)
  is approved in the instructor's own words before the chapter is written; an approval knows what it approved, and a
  later change to the plan is brought back as a reviewable diff.
- **Every sentence is a unit.** The package is indexed into units, each with an id, an origin (the instructor's or
  the agent's), a link to what it teaches and the kind of check it needs. An edit nobody recorded is raised to the
  instructor, never overwritten; the instructor's text is protected whatever route changes it.
- **Facts are checked blind, by your own engine.** A context-blind pass reads each passage as a student would and
  sorts concerns into wrong and clarify; fixes are rechecked until a pass raises nothing. Semi-mechanical facts go to
  a blind verifier against pinned sources; arithmetic chains are recomputed and reactions balanced mechanically.
- **Ideas, never expression (D54).** Reference textbooks and prior notes are read for their ideas: no run of eight
  words in common with any reference ships. Citations and equations are facts, not expression.
- **One way to write math and chemistry.** A light check names every spot written outside the house notation (math in
  `$…$` with LaTeX inside, chemistry in `$\ce{}$`), including wording pasted in from a review.
- **A deterministic core and seven stable modules,** each run in its own process by one runner that decides the
  finding's class (defect, obligation, question) and route (agent, digest); the gate blocks on defects and
  obligations, never on questions.
- **A hash-chained decision log** inside every package records each approval, answer, review dispatch and publish
  decision; records agree with it, and only what the log wrote is trusted.
- **orz text format 1 (D52) and a lean delivery (D53).** The text is the course; carriers are checked clothes,
  assembled with the newest orz frames for preview; the delivered package is lean and Alembic assembles it.
- **Records where Alembic holds them.** The working record lives in `private/coursewerk/`, the public record
  (attribution, publication, checked-page hashes) in `provenance/coursewerk/`; `site_export` hands them over within
  Alembic's limits (verification records and the decision log in parts under 4 MB). The site type definition for
  Alembic is included (`site-type/`, 1.0.0-dev.1).
- **Seven adversarial red-team rounds,** each closed by root cause and re-tested (D46, D51). 1,131 tests.
- **Migration.** Packages from v0.12 migrate on the instructor's request (`docs/migrating-from-v0.12.md`); records in
  `metadata/` move once with `scripts/records_move.mjs`.

## v0.12.0 (2026-09-05)
- **CONTROL is verified, not hoped for.** The gate checks the package against the instructor's concept map in both
  directions: a declared objective nothing teaches is a fail-closed `missing-coverage` block in every mode (a
  whole dropped chapter is caught through its own key-term anchors); a deliverable tagging an undeclared objective
  fails the format contract. Coverage is reported as a floor with its denominators, never as an accusation.
- **A semantic, claim-level index beneath the file graph.** SPINE/TERMS/CLAIMS are minted from the concept maps
  only; each claim carries five fingerprints (format, label, content, spine, provenance); a whitespace reflow costs
  zero flags, a rename keeps every id, a value change reaches every dependent claim and names the ones it did not
  move (`silentRisk`). Instructor-declared `[prereq: …]` edges make prerequisite order a first-class spine input.
- **Inline anchors — identity that travels with the prose.** A list item or paragraph may end with
  `[anchor: <slug>]`; identity keys on the slug instead of the position, so a reorder keeps every claim id
  and is reported as RECHECK (order is prerequisite structure) instead of removed + added. All-or-none per
  list and unique per file, enforced; a declaration may address a block as `@slug` and never needs moving;
  a positional declaration on an anchored list is refused. The preregistered `study_pairs` apparatus goes
  from 11/12 to 12/12 with zero unexpected flags on real edits.
- **Freshness gate.** A committed index that no longer describes the package (a concept-map edit never
  re-indexed) is queued as one `stale-index` decision and blocks release; mid-edit staleness is reported only.
- **Trust layers.** Deterministic cross-artifact consistency (the study guide and the answer key must agree),
  physical-range sanity, and an unverifiable-quotation scan (a quotation that appears in no pinned source is
  refused) are wired into the publish check with an escalation queue whose reviewer burden is measured.
- **Independence is assembled.** `npm run review:blind-bundle` builds the blind reviewer's surface by allowlist
  outside the package and prints its digest; the key-fact review must declare that digest and the gate binds it.
- **Propagation with a receipt.** `npm run revision:propagate` plans and, with `--apply`, applies a mechanical
  terminology rename — never inside a quotation, citation, code fence, or source-reproduced span — refuses a
  dirty tree, commits only the planned files, and files a receipt that can verify and reverse every edit.
- **Overrides are provenance.** `record:override` gives a deliberate divergence from the source an id that the
  claim carries and the provenance fingerprint hashes; the gate stops asking, the change stays tracked.
- **Two adversarial audits, closed.** Objective restatements no longer count as coverage; the answer tab is the
  assertion the consistency scan compares (a distractor in the question, a declared type, or an extra declared
  term cannot opt a wrong answer out); template placeholders and unlocatable key facts are refused; a reordered
  concept map that re-parents declared claims is blocking; asserting the map's own misconception is blocking;
  JSON front matter (which renders) fails the format contract; a repeated heading cannot rebind a declaration;
  a forged or stranded override is refused/reported; near-miss map headings are named; code fences are scanned
  for verbatim copying; hard-wrapped and non-ASCII quotation marks are immutable and silent deletions inside a
  quotation are unverifiable; a deleted index artifact is stale; whitespace reflow is free at the file layer too
  (normalized component hashes and review bindings); symbolic links are refused; the coherence ledger cannot be
  laundered by re-initializing over history; release refuses attested-only sources without consent, never
  commits into the package, ships no review queue, and its evaluation separates measured from declared.
  Round three (two more adversaries): a teaching claim must carry the objective's vocabulary and never sit in
  the objectives list; the first value in an answer is the answer (unit look-alikes recognized); key facts are
  matched as tokens with their units and must be locatable in a deliverable; quotations up to 2000 characters
  and across paragraph breaks are immutable and an ellipsis licenses a gap only where it stands; the license
  matrix covers excerpts and assets; nine forms of hot-linked media and media outside `assets/` are refused;
  non-Latin sources are prepared and scanned; release runs write no queue; placeholder and AI-vendor
  identities are refused; license evidence is read as visible text with contradictions and redirects named;
  homographs, alias collisions and prerequisite cycles are reported; nested deliverables are attestable;
  the attested theme survives the pack rebuild; in-package report paths and non-UTF-8 files are refused.
  Round four: a restatement never teaches under any heading; SVG/link/script/orz-directive embeds are remote
  media; an answer stating two values is an ambiguous-answer decision; a relabeled objective cannot be accepted
  without `--acknowledge-relabel`; negated key facts and hidden evidence text are refused; scan-found subjects
  carry only declared dimensions.
  Every finding and its probe or dismissal: `docs/closed-loop-rounds.md`.
- **Accepting a baseline is a decision.** `index:semantic` consumes the last gate run's review queue: the
  gate must have run after the last edit, and every blocking or review item must carry a decision on the
  sheet `queue:review` writes. The queue keeps its memory; nothing is cleared by re-indexing past it.
- **Procedure.** Stage 4 opens the critique with the blind bundle; a new Stage 5b documents the revision loop,
  overrides, and propagation. The system claim register now covers every semantic-index mechanism.

## v0.11.0 (2026-07-14)
- **Focused critique survives Light mode.** Every completed package now carries a hash-bound review of accountable
  identity, source/version, licenses, external-media rights, attribution, output-license compatibility, and
  scientific key facts. Light requires a separate context-reset same-model pass; Full requires cross-model review;
  every public chapter has a traced key fact and related edits invalidate the record.
- **Source evidence ships with the course.** Source preparation writes an exact compact `SOURCE_RECORD.json` with
  raw/text hashes, word counts, extractor and retrieval metadata. Public QA verifies raw byte counts, rejects
  duplicate text and Wikipedia page/revision identities, and the release receipt hashes the retained record.
- **Media rights are evidence-backed.** Verified external media requires a hashed authoritative description/license
  snapshot with capture/retrieval metadata. A new capture command creates it, and repeated source-license pages are
  content-address deduplicated without collapsing source-specific receipts.
- **Public identity is genuinely accountable.** Temporary/placeholder public authors fail; the named person or
  institution must have explicit rights-holder status and user-confirmed accountability.
- **Human carrier review is release-bound.** Carrier receipts include local-asset digests and stable fingerprints
  that normalize only the builders' random document UUID. Packing rebuilds every carrier and refuses release unless
  it matches an identified human browser/DOM attestation; source, asset, or meaningful carrier changes make it stale.
- **Honest staged reporting and receipts.** Authoring reports disclose deferred final gates, release counts focused
  critique and visual-review failures, and receipts retain the accepted Git head plus hashes of all new evidence.

## v0.10.1 (2026-07-13)
- **License and access assertions separated.** AI/automated-use notices are retained as evidence with their legal
  effect explicitly undetermined; they no longer masquerade as amendments to a Creative Commons license or
  automatic copyright prohibitions.
- **Private authoring remains open.** Personal-private and restricted-teaching work may use any source without a
  rights receipt; Coursewerk retains identity, provenance, and future-publication warnings instead of blocking.
- **OpenStax policy made honest.** OpenStax is an avoid-when-practical preference, not a prohibition. Its notice is
  visible while lawful-use and publication decisions remain with the instructor.
- **Regression semantics corrected.** Generic AI-use notices can clear pre-ingestion while remaining visible;
  verified public license claims, attribution, source-expression handling, and evidence integrity remain gated.

## v0.10.0 (2026-07-13)
- **Hash-bound pre-ingestion clearance.** Rights capture now asserts known-source expectations and records
  structured retrieval/operator evidence in a separate receipt. Source preparation rechecks the receipt,
  source binding, evidence hash, process decision, and policy before reading any non-owned source.
- **Stage-aware assurance.** Pre-ingestion, authoring, and release phases report only relevant readiness;
  unresolved process conditions cannot appear private-ready, and report/JSON parents are created automatically.
- **Wikipedia science-topic workflow.** A verified CC BY-SA 4.0 policy, template, guide, and serialized Wikimedia
  API collector assemble several revision-pinned English Wikipedia pages into a 6,000–25,000-word chapter corpus
  with a meaningful User-Agent and page-level attribution/change obligations.
- **Stronger evidence receipts.** Human-facing process excerpts use normalized visible text, retrieval records
  include redirects/HTTP metadata/bytes/tool version, source extractors are versioned, and releases hash the exact
  source-corpus manifest.
- **Adversarial regression coverage.** Tests prove that a known OpenStax identity missing its expected notice
  cannot clear capture or source preparation, and that valid Wikipedia evidence does clear the same hard kernel.

## v0.9.0 (2026-07-13)
- **Process-rights preflight before source ingestion.** Authoritative rights evidence is deterministically
  scanned for generative-AI, model-training, and automated-processing reservations. OpenStax Chemistry 2e's
  known notice is asserted, and unresolved notices stop the workflow until permission or a qualified,
  accountable decision is recorded.
- **Stronger public accountability and evidence.** Public packages require a non-AI author/rightsholder;
  automatic source corpora bind raw snapshots, raw hashes, canonical URLs, retrieval times, extractor metadata,
  and extracted-text hashes.
- **Accessible runtime visuals and deliberate media.** Mermaid/chart blocks require visible text alternatives.
  Chapters without a rights-cleared photograph require a substantive reviewed media decision rather than
  silently falling below the authoring standard.
- **Honest carrier evidence.** Receipts distinguish single-file carriers from carrier-plus-assets output,
  stop claiming an unperformed rendered-image audit, support strict single-file enforcement, and persist the
  exact carrier receipt beside every release receipt.
- **Dedicated Coursewerk website.** A dependency-free, responsive product site uses the orz seal with a distinct
  evidence-led control-room theme and deploys from `site/` through GitHub Pages. Its product claims are connected
  to the same branch-aware Coursewerk system index as code, tests, instructions, and templates.

## v0.8.0 (2026-07-13)
- **Coursewerk indexes itself.** Stable product claims, repository components, typed correlations, known
  findings, branch merge-base impact, canonical generation, accepted revision records, and CI verification keep
  code, tests, instructions, templates, skills, contracts, and documentation aligned across branches. Accepted
  revision records are append-only across a branch and bind review evidence to the canonical index digest.
- **Source and rights evidence hardened.** Public release requires `SOURCE_CORPUS.json`, hashed primary-source
  comparison text or explicit human attestation, hashed local rights-evidence snapshots, and exact bundled
  canonical Creative Commons legal text. Scaffold input can no longer produce a false clean comparison.
- **Provenance made deterministic.** Remote hot-linked media is blocked; local paths and every `usedIn` location
  are verified, including the actual reference from each named document; attribution is generated byte-for-byte
  from structured provenance; provenance changes propagate to incorporating documents.
- **Release QA expanded.** Heading order and descriptive links are hard failures, orz validation uses the real
  parser plus corrected plugin/container checks, discovery metadata and chapter skeletons are enforced, and
  obvious instructor-only leakage is rejected.
- **Three-carrier release verification.** Safe declared routing builds inline mdhtml, slides, and paged carriers,
  including valid private/current/personal sources. Packing requires successful builds and emits an evaluation,
  archive hash, and structured release receipt.
- **Adversarial regression suite.** Tests cover scaffold-only/duplicate source records, remote media, accessibility,
  malformed chart/nesting, minimal deliverables, public/private leakage, exact licenses, index replacement,
  orphan provenance, carrier routing, unsafe output paths, license compatibility, append-only revision evidence,
  and branch-aware Coursewerk impact.

## v0.7.0 (2026-07-13)
- **Mode-independent assurance kernel.** Structured `FOUNDATION.json` and `PROVENANCE.json` records assert
  intended use, source identity/version/scope, rights basis and authoritative license evidence, privacy,
  attribution obligations, item provenance, and publication clearance in both Full and Light modes.
- **Three intended-use profiles.** Personal-private and restricted-teaching work lives under `personal/`,
  retains provenance but no open output license, and cannot be packed for Alembic. Public OER must clear every
  source/license/provenance blocker. Unknown/private-only items must be recorded and visibly labelled.
- **Fail-closed release.** QA includes assurance failures in `criticalTotal` and Discoverability; `pack.mjs`
  reruns the complete gate and creates no ZIP on failure. `check_assurance.mjs` checks private work without
  misrepresenting it as publication-ready.
- **Known-source policy registry.** OpenStax *Chemistry 2e* is pinned to CC BY-NC-SA 4.0, canonical evidence,
  and required per-deliverable attribution, preventing the previously observed CC BY false pass.
- **Regression suite.** Node tests cover licensing, evidence, attribution, private unknown-source labelling,
  and pack refusal/success.
- **Revision coherence graph.** Every output component is SHA-256 indexed with source-to-dependent relationships.
  Edits automatically invalidate affected downstream components; impact plans include upstream review context,
  and stale plans, incomplete review sets, or missing attestations cannot refresh the index or pass release QA.
- **Git-backed output history.** Bootstrap initializes `package/` and `personal/` as independent repositories;
  direct user edits remain visible, initial indexing records a coherent baseline, and accepted refreshes create
  coherent-revision commits. Git metadata is excluded from QA and Alembic ZIPs.
- **Product capability record.** Root `FEATURES.md` maps the end-to-end OER authoring burden—planning,
  drafting, proofreading, accessibility, rich web/slide/print formatting, rights, coherence, maintenance, and
  delivery—to Coursewerk's automation, agent workflows, hard gates, evidence, and human-review boundaries.

## v0.6.0 (2026-07-12)
- **Alembic-native output + orz-markdown family incorporated as core.** Coursewerk now builds a valid
  **Alembic package** (`package/alembic.json` manifest + `study-guide/ concepts/ slides/ practice/
  assessment-support/ assets/ metadata/ private/`, slug filenames) that uploads with zero friction — no
  hand-translation. It authors natively with the orz family: study guides & practice in orz-markdown,
  slides in the **orz-slides deck grammar**, print in orz-paged.
- **Author-with-framework, ship-lean model.** Lean `.md` is the source of truth; `scripts/build_carriers.mjs`
  builds the self-contained orz carriers (`.md.html`/`.slides.html`/`.paged.html`) into a throwaway
  `preview/` for local reading + QA; `scripts/pack.mjs` produces a **lean** upload zip (carriers excluded —
  Alembic reassembles the framework and assigns permalinks/ids on its side). License is package-level
  (`alembic.json` + `LICENSE`); identity is minted by Alembic on import; optional `{{attrs[#blk-…]}}` block
  ids may ship for durable citation.
- **QA gate rewritten** (`scripts/check_oer.mjs`): now validates the **Alembic contract** (mirrors
  `validatePackageForImport`/`repoForPath` via `scripts/lib/contract.mjs`) *and* keeps the OER-quality checks
  (attribution, links, orz-syntax, accessibility, placeholders, per-deliverable format contracts). Reports
  live in `reports/` (outside the package). Slides format contract now checks the orz-slides deck grammar.
- **Tooling:** `package.json` depends on `orz-mdhtml`/`orz-slides`/`orz-paged`/`orz-markdown`;
  `bootstrap/init.sh` installs them and creates `package/ preview/ reports/ dist/`. Docs (`CLAUDE.md`,
  `PROCEDURE.md`, `README.md`, `AGENTS.md`, `format-contracts/deliverables.md`, `skills/courseguide-standards`,
  `skills/oer-qa`) rewritten to the new layout + grammars.
- **Comprehensive authoring guidelines + full tool coverage.** New `docs/authoring-guidelines.md` (the
  cross-cutting quality rules: graphics preference ladder incl. **AI concept illustrations** with guardrails,
  the semantic-formatting palette, study-guide→slides, accessibility, coherence, notation). New
  **`skills/orz-slides`** (course slide decks — layout grammar + one-concept-per-slide pedagogy) and
  **`skills/orz-paged`** (paginated collection docs — exams with the answer-key toggle, syllabi, handouts),
  both pointing to the installed tool skills for full grammar. `skills/oer-figures` extended with the
  `{{chart}}` simple-plot path and the AI-illustration rung; `skills/orz-markdown` snapshot flagged +
  pointed at the installed current reference (adds the `{{chart}}` plugin).
- **Any-platform reach.** Pointer entry files for `GEMINI.md`, `.github/copilot-instructions.md`,
  `.cursorrules` (all → `CLAUDE.md`), plus **`docs/lite-path.md`** for pure chat UIs (no terminal);
  `COMPATIBILITY.md` updated.
- **Licensing tiers + copyright verification.** coursewerk is non-mandating: a package can be **private**
  (license `ALL-RIGHTS-RESERVED` — new value; uploads/publishes but not listable), **published**, or
  **discoverable** (needs an open license + verified-clean content). The QA gate gained: a **near-verbatim
  detector** (`scripts/lib/verbatim.mjs`, wired via `--inputs`) that flags prose copied from the source; a
  **Discoverability** report (open-license + attribution-complete + no verbatim spans) and a
  **`--for-discovery`** flag that makes those blockers release-blocking; and `isOpenLicense` /
  `ALL_RIGHTS_RESERVED` in `scripts/lib/contract.mjs`. Guidelines gained the license≠copyright distinction,
  the positive-provenance principle, and the anti-verbatim authoring rule (`docs/authoring-guidelines.md`
  §4, §7).

## v0.5.0 (2026-06-24)
- **Honest evaluation report as the final stage** (`guide/evaluation.md`): the real artifact-quality
  numbers (attribution, accessibility, links, orz-syntax, format contracts, residual-flaw audit
  classified auto-eliminable / cosmetic-needs-human / content) — the deliverable evidence for
  no-intervention test runs. Stage list is now 1–7 (QA gate → evaluation → deliver).
- `NOTES.md`: added the clean-evidence validation plan (no-intervention domain runs at ~3 chapters).


## v0.4.0 (2026-06-24)
- **Focused cross-critique:** Full-mode critique now targets HIGHER-LEVEL quality only (scientific/
  conceptual correctness, pedagogy, coherence, objective coverage); mechanical issues (format, syntax,
  links, attribution, spelling) are left to the deterministic QA script — lower cost, higher value.
- Added `NOTES.md` (deferred ideas: study-guide/slides layout redesign — operator to implement;
  folding the full evaluation + auto-revise into the pipeline).


## v0.3.1 (2026-06-24)
- **Agent compatibility:** clarified that `CLAUDE.md` is the canonical entry/"constitution" and
  `AGENTS.md` points to it (so whichever file a tool reads, it reaches the same instructions). Added
  `COMPATIBILITY.md` noting future thin-pointer files for other tools (GEMINI.md, Copilot, Cursor, …).


## v0.3.0 (2026-06-24)
- **Your own harness (`~/.coursewerk/`)**: a durable, personal layer the agent reads every run and
  **distills into** as you steer — preferences, styles, templates, and your additional skills. Lives
  in your home directory, so **Coursewerk updates never overwrite it**; it is shared across all your
  courses and compounds over time. Created by `bootstrap/init.sh`; driven by `CLAUDE.md §0.6`.


## v0.2.0 (2026-06-24)
- **Light mode** for single lower-tier ($20) subscriptions: no cross-model critique (quality verified
  by the deterministic QA script + a self-review), and day-paced building (~3 chapters/session,
  checkpoint + stop, resume next day) to respect rate limits. Mode chosen at start, stored in
  `.coursewerk/mode`; Full mode keeps cross-model critique.
- QA script (`scripts/check_oer.mjs`) now also checks **format contracts** (graphics-free concept
  maps/assessments, slide LAYOUT/separators, etc.) so script verification can carry more weight.


## v0.1.0 (2026-06-24)
- Initial extraction from the Conductor `course_guide` archetype as a standalone, agent-native harness.
- Five-deliverable pipeline (concept map · study guide · slide spec · assessment guide · practice sheet)
  + course-wide concept map, in `PROCEDURE.md`.
- Bundled skills: orz-markdown, oer-figures, oer-qa, courseguide-standards.
- Automated QA gate (`scripts/check_oer.mjs`): attribution-completeness, link/path integrity,
  orz-syntax, accessibility proxies, placeholders.
- Auto-update on each session via `git pull`; workspace bootstrap (`bootstrap/init.sh`).
