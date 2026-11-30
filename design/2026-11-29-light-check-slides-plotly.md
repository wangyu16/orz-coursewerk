# Design note: the light check, slides that mirror the study guide, and Plotly figures

**Status:** written 2026-11-29 for three changes the owner approved that day. **A and B implemented in Coursewerk v1.1.0
(branch `feat/light-check-slides`); C (Plotly) is a later slice.** The owner's answers (2026-11-29) are below and override
the text where they differ.
**Branch:** `design/light-check-slides-plotly`. **Coursewerk base:** v1.0.9 (`4067ee3`), site type `1.0.0-dev.3`.
**Boundary (family CLAUDE.md §8, FD-09/FD-10, FC-16 v1 §10):** everything here about content is Coursewerk's.
Alembic only runs what Coursewerk hands it. §6 lists the few mechanism items Alembic would have to add. Each one
needs an owner decision (§9).

Paths are relative to `coursewerk/` unless they start with `../`. Line numbers are as of `4067ee3`.

## Owner decisions (2026-11-29)

All ten questions (§9) answered **as recommended**, except the publish gate:
- **Q1, Q2 — copyright is a WARNING, not a gate.** The light check reports copyright findings (the report, and one digest
  question per item with the answers *I made it* / *Here is the source* / *Remove it* / *Later*). **Nothing blocks
  Alembic's Publish or Coursewerk's own `publish`/`pack` on copyright.** Alembic's Publish keeps no content gate (owner
  ruling 2026-10-30, reaffirmed): §6 M1 is not built, SITE-TYPE-CONTRACT §7 and FC-16 v1 are unchanged. Every place
  below that says "gate", "blocking", "holds Publish" or "obligation" of the A.1 rules reads "warning" (a question).
- Q3 new courses default to light, existing ones stay thorough. Q4 the copyright check applies to every licence and
  both profiles. Q5 attributed quotations of up to 150 words pass. Q6 at the light level a chapter publishes without its
  plan's approval, and organization findings are advisory. Q7 Plotly rendering waits for Chromium in the job image (C,
  later). Q8 `.about.json` `licence: "original"` marks the course's own figure. Q9 opaque white plot backgrounds (C).
  Q10 slide style defaults 6 bullets, 12 words a bullet, 8-word titles, 2 sources a slide, configurable per course.

**How v1.1.0 implements it (where it differs from the text below, the implementation's reasons):**
- The A.1 rules R1–R6 are module **ms14-copyright**, question-only (`mayBlock: false`), at both levels, both profiles.
  R7 (copied prose) stays ms6/ms10's and runs where a pinned corpus is present; the report says "not run" otherwise.
  Route digest for what only the instructor can settle (an unrecorded figure, a plot's data, a quotation, an adapted
  source); route agent for what is the agent's (remote media, a description that disagrees with the provenance record,
  a stale ATTRIBUTION.md). Every rights answer but *Later* is owed to the agent (it records the source or removes the item).
- The organization and deterministic quality rules are module **ms15-quick-quality** (advisory notes for the agent).
- **What holds at the light level:** only the record's integrity (a log that does not verify, a setting lowered, a record
  edited by hand, a module that wrote the package or could not run, a dispatch the log does not vouch for). A publish
  decision is written into the decision log, so a log the harness cannot trust holds it at either level. Every other
  defect and obligation is advisory or counted as owed for the thorough check.
- **New course:** the level's default is decided by the decision log, so a file edit can never lower it: a log whose first
  record is the harness's `new-course` record (written by `site_import.mjs` when a site arrives with no log, and by
  `init_output_git.mjs` for a new local package with no material) is light; every other course is thorough.
- **B:** `slide-source-changed` is read from the condensation review's record (it binds the cited blocks' text) rather
  than a `sources` mirror in the unit records: unit records change only through their tools, and the review is what a
  source change invalidates. An inheriting slide needs no spine link of its own (it is covered through the blocks it
  cites) instead of copying the source units' links. A deck whose slides carry no `from:` lines is noted once, and its
  slides are still compared with the chapter's whole study guide (a mismatch there is a note, not a defect). The style
  check gives one note per slide listing its rule codes. Fidelity defects block the thorough check; at the light level
  they are the agent's to fix.

---

## 0. Summary

| | What changes | Credits | Blocks? |
|---|---|---|---|
| **A. Light check ("publishable now")** | A second check level beside the thorough gate. It has three parts: a **copyright gate** (deterministic), an **organization check** (deterministic), and a **quick quality pass** (deterministic, plus a small sampled AI read). It writes a short report. | about 3–5 % of a thorough run per chapter (§2.7) | Only the record's integrity. Copyright is a warning, never a gate (owner 2026-11-29, Q1). |
| **B. Slides mirror the study guide** | Every content slide names the study-guide blocks it comes from. A deterministic **fidelity check** confirms that every formula, equation, SMILES string, figure and table on a slide appears verbatim in those blocks. Slides inherit their knowledge status, so they get no knowledge gate, only a cheap condensation check. A **style guide** comes with a deterministic **style check** whose limits can be configured. | fidelity and style: 0. Condensation: about 1 call per 10 slides | Fidelity mismatches are defects routed to the agent. Style findings are advisory. |
| **C. Plotly figures as assets** | One file per figure, `assets/<unit>/<name>.plot.svg`. It is the SVG picture with its Plotly source embedded, in the envelope Alembic already defines for `.plot.svg`. There is one house template derived from `light-neat-3`. A deterministic drift check runs everywhere, and a re-render check runs wherever a renderer is available. | 0 | Drift is a defect routed to the agent. |

The two biggest findings:

1. **A hard Publish gate conflicts with a standing owner ruling.** The 2026-10-30 ruling says Alembic has no Publish
   gate and the person publishes freely (`../docs/SITE-TYPE-CONTRACT.md` §7; `../docs/FC-16-v1.md` §3, §6, §10). Today
   Coursewerk can block only its own `publish`/`pack`. Making A.1 block the Alembic Publish button needs a small,
   generic Alembic mechanism: run the type package's check from the pinned release, as Alembic already does for
   `records_check.mjs`. That reverses part of the 10-30 ruling (Q1).
2. **The `.plot.svg` format already exists.** Alembic has a `plot` asset carrier with exactly this envelope
   (`../Alembic/packages/carriers/src/svg.ts`, `../Alembic/docs/specs/carriers-and-assets.md` §4) and a browser Plotly
   editor. C adopts that envelope rather than inventing one. However, the **job sandbox cannot render Plotly**: it has
   no Python, no Chrome and no internet; only `node` (`../Alembic/docs/specs/v3/agent-runtime-v3.md` §20 L491–531;
   `../Alembic/packages/package-ops/src/agent-commands.ts` L117–133). Kaleido is ruled out there. See §5.4 and Q7.

---

## 1. Goals

- **A.** A course under continuous development can be published to students now at "OK" quality. The one thing
  it may never ship without is a clean record of copyright. Its files stay organized so that a later thorough check
  costs no rework.
- **B.** A slide never states a formula differently from the study guide. Slides cost almost nothing to verify
  because their knowledge comes from the study guide. They look structured, not crowded.
- **C.** Data figures look like the rest of the course. Their source travels inside the picture, so the two cannot
  drift apart, and the assistant can regenerate any figure.

**Non-goals:** a perfect course in light mode; any change to what the thorough gate promises (CLAUDE.md "What
Coursewerk promises"); any content check in Alembic; and the other illustration kinds (§5.10).

---

## 2. A. The light check profile

### 2.1 Current state (cited)

- **One gate, one level.** `scripts/gate.mjs` → `runGate` (`scripts/lib/skeleton/full_gate.mjs:31`) runs the modules
  in `scripts/modules/standard.json`:
  - ms1-sources, ms2-rights, ms3-format, ms4-links;
  - ms6-quotations, ms7-consistency, ms8-verdicts;
  - ms9-alignment (trial);
  - ms10-copying.

  It adds the skeleton checks (`full_gate.mjs:44–75`) and the log check (`scripts/lib/skeleton/gate.mjs:188`).
  - The only "profile" is `public|private`, taken from FOUNDATION `usageProfile` (`full_gate.mjs:25–29`). It only
    toggles modules: ms2-rights runs in public courses only (`scripts/modules/ms2-rights.mjs:19`).
  - `system/QUALITY_PROFILES.json` exists, but the gate never reads it. It is only validated
    (`scripts/lib/system_index.mjs:77`).
- **Finding classes.** `defect | obligation | question` (`scripts/lib/records/findings.mjs:6–35`). Defects and
  obligations from stable modules or the skeleton block (`skeleton/gate.mjs:198–204`).
- **What costs credits.** These go through the headless verifier (`scripts/lib/verify/dispatch.mjs:25,234`), which
  reports `costUsd`:
  - `verify.mjs semi`, `absolutes`, `knowledge`, `alignment`;
  - `spine.mjs review`.

  Several **blocking obligations can only be cleared by those runs**: `absolute-unreviewed`, `evidence-missing`,
  `reverify`, `link-review-owed` and `framing-review-owed` (`scripts/lib/core/obligations.mjs` 1101ff:
  1113/1115/1137/1167/1210). That is why there is no cheap path to "publishable" today.
- **Cost on record.** One chapter's review is about 300 short headless calls, about $4–13
  (`handover/design-record/genchem-reevaluation-2026-10-30.md:254`; local-only folder). The verifier runs Haiku 5.5
  with at most 8,000 output tokens per call, one call at a time (`HANDOVER.md:91–92`). Jobs' self-reported costs
  overstate billing, so the ledger is the measure.
- **Rights today** (public courses only, through ms2):
  - `auditAssurance` (`scripts/lib/assurance.mjs:551`) checks FOUNDATION sources and their `rightsBasis.type` (:19),
    the evidence snapshots and licence compatibility.
  - It also checks `private/coursewerk/PROVENANCE.json` items (:429–510): `provenanceStatus` ∈ verified |
    self-generated | user-owned | incomplete | unknown, and `publicationStatus` ∈ cleared | private-only | blocked.
  - Every asset under `assets/` needs a record (:500–509), and ATTRIBUTION.md must match (:534–544).
  - Assets are checked against PROVENANCE, not against what pages show. Pages are covered only indirectly, through
    ms4's `remote-media`, `asset-missing` and `asset-unrecorded` (`scripts/lib/legacy/qa_audits.mjs:200–216,279–341`).
  - **Quoted text has no record of its own.** ms6 raises `quotation-unfound` for a quoted span of 6 or more words
    found in no pinned source, and `misquotation` for an attributed blockquote its source does not contain
    (`scripts/modules/ms6-quotations.mjs:1–3,63–72`). ms10 raises `reference-copied` for a run of 8 or more words
    shared with a reference-only source.
  - Both need the pinned corpus (`inputs/`), which an Alembic job does not have.
- **Asset descriptions already exist on the Alembic side.** `<asset>.about.json` holds `title, shows, subject, topic,
  source, credit, licence`, all optional plain text. "What a course requires before publishing (for example rights
  evidence) is the type package's rule; its tools may read these fields" (`../docs/SITE-TYPE-CONTRACT.md` §5 "Assets
  and their descriptions", L396–428). **People can edit these in the workspace.** They cannot edit Coursewerk's
  records (FC-16 v1 §4).
- **Publish.** `coursewerk.mjs publish` (:188–201) → `publishDecision` (`scripts/lib/core/workflow.mjs:154`). A
  chapter publishes only when it is PACKAGE, has a valid approval, and no blocking defects or obligations
  (:115–131).
  - The nearest thing to a light publish is `--without-review`, which drops only `link-review-owed` and
    `framing-review-owed` (:114,118,160).
  - **Alembic's Publish asks Coursewerk nothing** (SITE-TYPE-CONTRACT §7; FC-16 v1 §6).
- **The only channel to the person.** The questions digest (≤ 20 questions, choices, grouped questions; FC-16 v1
  §3) and the job's last message (the site type's task instruction asks the job to report there; `site-type/site-type.json`
  L92–102).

### 2.2 How the level is chosen

- **A course option, recorded:** `private/coursewerk/coursewerk.json` gains `"checkLevel": "light" | "thorough"`.
  - It is set only in the instructor's words: `coursewerk.mjs check-level --set light --words "…"`, logged as type
    `check-level`.
  - **Default for a new course: `light`. Packages that exist keep `thorough`**, because nothing they already relied
    on may silently weaken (Q3).
- **Per run:** `gate.mjs --level light|thorough` overrides the course option for one run. It is **not** called
  `--profile`, which already means public/private.
- **In Alembic:** two ready-made tasks in `site-type.json` `tasks` (the contract allows up to 20): **"Quick check
  (publishable now)"** and **"Thorough check"**. Each task's `instruction` names the level, so no Alembic code changes.
  The course option decides what an ordinary job runs at the end of its work.
- **Orthogonal to `usageProfile`.** Light and thorough apply to public and private courses alike. The copyright gate
  runs in both, because a website is public whatever the profile says (Q4). Today ms2 runs only in public courses.

### 2.3 A.1 The copyright check (a warning, deterministic, no credits; owner 2026-11-29: never a gate)

**Principle: positive provenance.** Every borrowed thing a published page shows must name its source and licence,
or be marked original. The gate never judges whether a licence is *adequate*; that remains the thorough check's
evidence work (rights snapshots, `capture_media_evidence.mjs`). It only checks that the record exists and is
complete.

**Scope:** every page that would publish: the chapter documents of `site-type.json` `documents` outside
`private/`, plus `DOCUMENTS.json` documents. It covers everything those pages reference.

**What is checked, item by item**

| # | Item | Found by | Cleared when | Finding |
|---|---|---|---|---|
| R1 | **Image / figure asset** referenced by a page: `![…](…)`, an `<img src>`, a `.plot.svg` | the page parse (as ms4 does today) | A **PROVENANCE item** with `provenanceStatus` ∈ {self-generated, user-owned, verified}, `publicationStatus: cleared` and a non-empty `attribution`; **or** an `.about.json` that has `credit` and either `licence` = an SPDX id or a recognized licence phrase **plus** `source`, or `licence: "original"` (the credited person made it; it is published under the course licence) | `rights-asset-unrecorded` |
| R2 | **Remote media** (hot-linked image, iframe, data-URI, CSS url) | ms4 `remote-media` (`qa_audits.mjs:279–341`) | never: bring it local | `rights-remote-media` |
| R3 | **Plotly data** inside a `.plot.svg` | the payload's `orz.data` (§5.3) | `orz.data.origin` is `original` (illustrative, invented or computed from a formula), or `source` + `licence` are present | `rights-plot-data-unrecorded` |
| R4 | **Quotation**: a blockquote, or a quoted span of 6 or more words (the ms6 threshold) | the ms6 detector without the corpus lookup. ms6's false-positive exclusions stay: misconceptions, a speaker's words, diagram payloads (`ms6-quotations.mjs:4–20`) | attributed **in place**: a closing `— Source` / `-- Source` line inside the blockquote, a footnote reference `[^n]` whose definition names the source, or a link to the source. It must also be at most **Q words** (default 150, Q5) unless the attribution names a licence | `rights-quote-unattributed`, `rights-quote-long` |
| R5 | **Adapted source**: a FOUNDATION `sources[]` entry with `use` ∈ {adaptation, excerpt} | FOUNDATION | `rightsBasis.type` ∉ {unknown, reference-only}, and its attribution appears in `provenance/coursewerk/ATTRIBUTION.md` | `rights-source-unrecorded` |
| R6 | **ATTRIBUTION.md current** | `generate_attribution.mjs` dry run | the generated text equals the file (the existing check at `assurance.mjs:534–544`, run in both profiles) | `rights-attribution-stale` (the agent regenerates it) |
| R7 | **Copied prose** | ms10 / ms6 near-verbatim | **runs only when a pinned corpus is present.** Otherwise the report says "not run (no source texts here)" | the existing `reference-copied` / `near-verbatim` |

**Not items** (orz-markdown renders them from the page's own text, so they are original by construction):
`{{smiles}}`, `{{chart}}`, `{{mermaid}}` and KaTeX. A borrowed *dataset* in a `{{chart}}` is noted as a limitation in
§8; a later rule may ask for a source line under the chart.

**Recorded where?** Two places are accepted, read in this order:
1. **PROVENANCE.json**, written by the agent through Coursewerk's tools (unchanged format, `templates/provenance.example.json`).
2. **`.about.json`**, which the person can fill in the Alembic workspace with no agent at all.

When both exist and disagree on licence or source, the item is held as `rights-asset-conflict` until one is fixed.
Why accept `.about.json`: a person uploading a photo in Alembic must be able to clear it themselves in one place,
which is the UX-first rule. PROVENANCE stays the thorough check's record. In the thorough check, the agent
**promotes** an `.about.json` into a PROVENANCE item with evidence.

**What the instructor sees.** Each blocker comes to the digest as **one question per item**. Rights answers are
never grouped (FC-16 v1 §3).
- **text:** "Figure *barometer.png* on *Gases › study guide* has no source or licence. It holds Publish."
- **choices:**
  - **"I made it (original)"**: the agent writes `licence: "original"`, `credit: <their name>`;
  - **"Here is the source"** (`words: required`, with the suggested words "source URL, author, licence");
  - **"Remove it from the page"**;
  - **"Later"**.
- **refs:** the page and the asset.

The report (§2.6) lists the same items with a one-line fix each, and says they can also be fixed directly in the
asset's description in the workspace. Quotes are listed with the passage start: "Add a source line under the
quotation or remove the quote marks."

**Semantics (owner 2026-11-29: a warning, not a gate).** Every R-finding is a **question**: it blocks nothing — not
`coursewerk.mjs publish`, not `pack`, not Alembic's Publish — at either level. *Superseded:* the earlier text made
each an obligation routed as a rights interrupt and proposed §6 M1 to hold Alembic's Publish; neither is done.

### 2.4 A.2 Organization (deterministic, no credits)

Most of this exists already. Light only runs it without the AI obligations.

| Check | Rule | Exists? |
|---|---|---|
| Manifest | `alembic.json` per `format-contracts/deliverables.md` §manifest (L98–132): `schemaVersion: 2`, `packageId`, `title`, `license`, `createdAt` ending in Z, slugs `^[a-z0-9]+(?:-[a-z0-9]+)*$` matching chapters (:90–91) | yes: ms3 `formatContractAudit`; `alembic_check.mjs` when online |
| Tree and names | each declared chapter has the site type's required documents at their paths (`site-type.json` L7–29); a deck is `slides/<ch>.slides.md`; assets live under `assets/<unit>/` (L49) | partly. **New: `org-asset-place`** (advisory) for an asset outside its unit folder |
| Headers | a slides header with `carrier: slides` (`scripts/lib/core/notations.mjs:46–65`) | yes |
| **Block ids** | every study-guide `##` section carries `{{attrs[#blk-…]}}`, unique per file (FC-02; `skills/courseguide-standards/SKILL.md:53–58`). **Needed by B** | **New: `org-block-id-missing`**. The agent mints ids itself (`scripts/block_ids.mjs --mint`, new, deterministic). It never changes other text |
| Records skeleton | `coursewerk.json` with `"spine": 2`, `FOUNDATION.json`, the units index current (`units.mjs index` run since the last edit), and a log that verifies (`records_check.mjs`) | yes |
| Spine present | `concepts/<ch>.md` and `assessment-support/<ch>.md` exist and parse (`spine.mjs check`). **Approval is not required in light** (Q6) | parse: yes; approval waiver: new |
| Links recorded | teaching units carry spine links where the agent made them. Missing links are **counted, not blocking** in light | counted: new |

Organization findings are routed to the agent (mechanical). They **do not hold Publish** (Q6). The report shows what
is left.

### 2.5 A.3 The quick quality pass (advisory only)

**Deterministic part (0 credits):**

| Code | Rule |
|---|---|
| `q-format` | ms3 `format-contract` defects, `math-does-not-typeset` (`scripts/lib/core/house_notation.mjs:67–68`), orz-slides lints (`notations.mjs`) |
| `q-link-broken`, `q-asset-missing` | ms4 local links and assets (`scripts/modules/ms4-links.mjs`) |
| `q-link-external-unchecked` | external links are **listed, not fetched**: the job sandbox reaches only the Alembic host. Locally, `verify.mjs links` may run (network, no AI) |
| `q-empty-page` | a page whose body has fewer than **40 words**, not counting the header, headings, comments, figures and math |
| `q-placeholder` | `TODO`, `TBD`, `FIXME`, `XXX`, `lorem ipsum`, `[placeholder]`, `coming soon`, `to be written`, or an empty `:::` container |
| `q-starter-unchanged` | a section of a page still byte-equal to its starter (`site-type/starters/*.md`; each section compared by fingerprint) |
| `q-house-notation` | the existing house-notation spots (`scripts/house_notation.mjs`) |
| `q-slide-style`, `q-slide-fidelity` | §3.5 and §3.4 |

**Sampled cheap read (AI, small, bounded):**
- **Sample:**
  - Take up to `k` passages per chapter, default `k = 6`, each a `##` section of the study guide or practice.
  - Stratify: the first section of each page, then random picks.
  - Seed with `sha256(chapter content hash + run number)`, so a re-run on unchanged text reads *new* sections and
    coverage grows.
  - Sections read since their last change are skipped.
- **One call per passage**, using the verifier's existing dispatch (no tools, empty dir; `dispatch.mjs`):
  - The prompt says: "List only obvious mistakes a teacher would fix at once: a wrong number or unit, a sign or
    direction reversed, a contradiction inside the passage, garbled or truncated text, an answer that does not match
    its question. Say nothing about style. At most 3 items, each with the exact words."
  - Output: `{items:[{quote, problem, suggestion}]}`.
- **Never a verification.** Its records are kept as `glance` records under `private/coursewerk/verification/`. They
  **do not** clear `evidence-missing`, `reverify` or anything else, and they never auto-correct.
- Each item becomes an advisory **question** with choices "Fix it as suggested" (one click, so it may be grouped),
  "Keep as written" and "Later".
- **Coverage record:** `private/coursewerk/checks/glance-coverage.json` maps each section to `{contentHash, readAt}`.
  The thorough check may start from it.

**No per-unit confidence gates in light.** The obligations `evidence-missing`, `absolute-unreviewed`, `reverify`,
`link-review-owed`, `framing-review-owed` and `knowledgeUnreviewed` are computed but **suspended**:
- they are shown only as counts ("owed for the thorough check: 214 facts, 37 absolutes …");
- they never block in light;
- they are never recorded as waived, so switching back to thorough sees them all.

### 2.6 Output: the report, and how Alembic gets it

- **Record** (private): `private/coursewerk/checks/<yyyy-mm>.jsonl`, one line per run, appended (FC-16 v1 §4
  append-only):

  ```json
  {"v":1,"level":"light","at":"…Z","coursewerk":"1.1.0","log":{"seq":812,"hash":"…"},
   "contentHash":"…","publishable":false,
   "copyright":{"blockers":[{"code":"rights-asset-unrecorded","path":"assets/gases/barometer.png",
                             "page":"study-guide/gases.md","fix":"…"}]},
   "organization":{"open":[…],"fixedThisRun":5},
   "quality":{"notes":[…],"sampled":["study-guide/gases.md#blk-a1b2c3d4", …],"calls":6},
   "owedForThorough":{"evidence":214,"absolutes":37,"reverify":0,"linkReviews":51},
   "costUsd":0.18}
  ```

  `publishable` is true exactly when there are no copyright blockers.
- **Report** (human, short): `private/coursewerk/checks/LATEST.md`, rewritten each run (one file). It has a
  headline ("Publishable now" or "Held: 3 items need a source"), then the three sections and "owed for thorough".
  It is at most about 40 lines; past that it gives counts and points to the JSON.
- **Public:** `provenance/coursewerk/CHECKED.json` (built by `checkedRecord`, `scripts/lib/core/site_export.mjs:105–131`)
  gains `"level": "light" | "thorough"` at the top and per page. This is additive and its format is Coursewerk's
  (FC-16 v1 §6). Readers can then see a page was quick-checked, not verified.
- **To Alembic:** through the existing hand-in only:
  - the records travel as appends (`site_handback.mjs`);
  - the digest carries the blockers and grouped notes (`alembic_needs.mjs export`);
  - the job's last message carries the headline.

  No new Alembic interface is needed unless M1 (§6) is chosen.

### 2.7 Credit cost, light vs thorough (per chapter, estimates)

| | Thorough today | Light |
|---|---|---|
| AI verifier calls | about 300 (semi, absolutes, knowledge, alignment) | `k` = 6 glance calls, plus slide condensation of about 3 (B) |
| Verifier cost | about $4–13 (record above, so roughly $0.013–0.043 per call) | about $0.10–0.40 |
| Job session overhead (the agent itself) | the same for both. Alembic holds at least 100 credits per job (agent-runtime-v3 L444–448) | the same |
| Wall time | tens of minutes, serial | a few minutes |

So the light check costs about **3–5 % of the verifier spend of a thorough run**. In practice the job's own session
then dominates the bill. These figures should be confirmed against the ledger after the first runs, not against
the job's self-reported `costUsd`.

---

## 3. B. Slides mirror the study guide

### 3.1 Current state (cited)

- **Contract:** `format-contracts/deliverables.md` L138: one concept per slide; "Reuse only the study guide's
  `../assets/` figures"; the gate requires title, outline, closing and objective slides.
- **The skill** (`skills/courseguide-standards/SKILL.md`):
  - L92–165 are the slide rules: about 3–5 bullets (L128–132), varied `2col`/`main-side`/`quad` (L38–40), and
    "introduce no new graphics" (L119–120).
  - `docs/authoring-guidelines.md` §3 L97–106 says slides follow the study guide's order. L129–136 says the
    cross-deliverable check is an *agent review*, not deterministic.
- **No provenance below the file level.** The only link is the coherence edge study guide → slides
  (`scripts/lib/coherence.mjs:184`). `study_pairs.mjs` has nothing on slides.
- **Units.** `scripts/lib/core/segment.mjs:4–10,139–253`: on slides a unit is a whole bullet group. `$$` is an
  `equation` unit and `{{smiles|chart|mermaid}}` is a `figure`. Ids are minted by matching, not by markers
  (`scripts/lib/core/units_index.mjs:9–13,285–289`). Slide units are teaching units, so they owe evidence and
  knowledge reviews like any other. That is the cost B removes.
- **Slide checks today** are presence regexes only (`scripts/lib/legacy/qa_audits.mjs:487–498`) plus the orz-slides
  lints (`notations.mjs:46–65`). There is no fidelity check and no style check.
- **Block ids:**
  - FC-02 (`../docs/CONTRACTS.md` L55–90): `## Title{{attrs[#blk-xxxxxxxx]}}`, immutable and unique per file.
  - orz-markdown's `splitBlocks` (`../orz-markdown/src/carrier/blocks.ts:364`) tiles a text into blocks with ids and
    fingerprints. For slides it gives one block per slide, and the slide's id comes from `id=blk-…` on the slide
    marker.
  - **It is on orz-markdown `main` (2.10.0), but the job release vendors 2.6.0** (`node_modules/orz-markdown`). B
    needs the job release to move to 2.8 or later, or else a small local splitter.
  - Study-guide ids are optional, and no fixture uses them.
- **Notation** (`scripts/lib/core/house_notation.mjs:1–6,24`): math is KaTeX in `$…$` / `$$…$$`, chemistry is mhchem
  `$\ce{…}$`, and SMILES is `{{smiles …}}`. house_notation *reports* and never normalizes.
- **orz-slides layout grammar** (`../orz-slides/orz-slides-skills/SKILL.md`):
  - Markers (L180–192), boxes `<!-- @name -->` (L210–224), and the split grammar `row|col tracks { item; … }`
    (L231–239).
  - Presets (L243–250): `2col [a/b]`, `3col`, `2row`, `main-side` (2/1), `quad`.
  - Templates (L260–265): title, section, outline, closing.
  - **Capacity at 1280×720 in the tightest theme** (L291–321):

    | Box | Fits |
    |---|---|
    | single box | 8 bullets of about 9 words, or about 110 words |
    | `2col` / `3col` column | 4 bullets |
    | `quad` cell | 3 bullets |
    | `main-side` | 4 / 4 |

    Titles are about 6 words (8 or fewer).
  - `inspect --layout --json` gives `scale` and `clipped`, but it needs a browser.

### 3.2 Authoring rule (the skill change)

- Write slides **from** the study guide's blocks, after the study guide exists.
- **Graphic units are copied byte for byte**, never retyped: display and inline math, `\ce{}`, `{{smiles}}`,
  `{{chart}}`, `{{mermaid}}`, images (the same `../assets/…` path), and table rows.
- **Statements are condensed** to bullets: shorter, never stronger, with no new claim, number or name.
- **Each content slide records its sources** (§3.3). Framing slides (title, outline, section, closing; `FRAMING_TEMPLATES`,
  `segment.mjs:84`) cite none. The objectives slide cites the study guide's objectives block.

### 3.3 Provenance format

On the slide, directly after its marker, put **one comment line**:

```
<!-- slide main-side id=blk-s7k2m9q4 -->
<!-- from: blk-a1b2c3d4 blk-e5f6g7h8 -->
## Le Chatelier: adding a reactant
<!-- @main -->
$$\ce{N2 + 3H2 <=> 2NH3}$$
<!-- @side -->
- Adding $\ce{N2}$ shifts the equilibrium right
- $Q < K$ until the system re-equilibrates
```

- **`from:`** lists one or more FC-02 ids of the chapter's study guide, or of a declared document
  (`DOCUMENTS.json`), written `<path>#blk-…`.
  - It is a plain comment. orz-slides reads markers only as `slide …` / `@name` (`../orz-slides/src/deck/parse.ts:66–80`),
    and its `marker-lookalike` warning (L862–885) targets words like `notes`/`slide`, so the line neither prints
    nor lints.
  - It survives editing in Alembic, because it is text. It moves with the slide.
- **`id=blk-…`** on the marker gives the slide its own FC-02 id. This is optional, but it makes records survive
  reordering.
- **Granularity:** the `##` section. Sources at `###` granularity need ids on `###` headings (splitBlocks `depth`).
  That is allowed but not required.
- **Record mirror:** at index time `units.mjs index` copies the `from` list into each slide unit's record as
  `sources: [{doc, block, fingerprint}]`, where the fingerprint is that of the source block at index time. A later
  change of the source block makes its slides **stale** (`slide-source-changed`, routed to the agent: re-check the
  slide against the new block).

### 3.4 The fidelity check (deterministic, no AI, no credits)

New module **ms11-slide-fidelity** (`method: deterministic`, stable; it may block in thorough).

**Extraction**, from each content slide (notes excluded) and from the union of its source blocks:

| Kind | Extracted |
|---|---|
| math | every `$…$` / `$$…$$` span (the house `MATH` regex, `house_notation.mjs:24`), `\ce{}` included |
| smiles | the argument of `{{smiles …}}` / `{{sm …}}` (single- or multi-line) |
| figure | image targets resolved to a package path (the `=WxH` size, alt text and caption are ignored), and the bodies of `{{chart}}` and `{{mermaid}}` blocks |
| table | GFM tables as (header row, body rows), cells split on unescaped `|` |
| number (advisory) | numbers in bullets *outside* math with 2 or more significant digits, or with a unit |

**Matching rules**, applied in order. The first match wins.

1. **Exact after light normalization (M0).** These are the same on both sides:
   - drop the delimiters (`$`, `$$`);
   - trim;
   - collapse whitespace runs to one space;
   - remove spaces next to a non-letter **outside** `\ce{}` and `\text{}`;
   - remove a trailing `.` or `,` at the end of display math;
   - remove the spacing commands `\, \; \: \! \quad \qquad` and `\displaystyle`, and empty `{}`;
   - map `\dfrac|\tfrac` → `\frac` and `\left( \right)` → `( )`.

   **Inside `\ce{}`, only whitespace runs collapse.** Spaces carry meaning in mhchem: `A + B` is a sum, `A+` is a
   charge. `\cdot` vs `\times`, `\mathrm` vs `\text`, and any letter, digit, charge or arrow are **never**
   normalized.
2. **Same rendering (M1).** Render both with the KaTeX and mhchem already shipped in the job release (FC-16 v1 §1),
   as `output: "mathml"`. Strip the `<annotation>` and compare the MathML strings. This catches brace and spacing
   differences that do not change the picture, with no hand-written equivalence rules.
3. **Part of a source formula (M2), math only.**
   - For `\ce{}`: the slide's expression is split into species at `+`, arrows and whitespace, and stoichiometric
     coefficients are kept. Every species token must occur **identically** as a species of some `\ce{}` in the
     sources. For example, `$\ce{N2}$` on a slide matches `$$\ce{N2 + 3H2 <=> 2NH3}$$`.
   - For other math: the M0-normalized slide span is a substring of an M0-normalized source span, aligned at token
     boundaries (not inside a command name or a number).
4. **SMILES: exact string after trimming.** It is deliberately **not canonicalized**. Verbatim copy is the rule, so
   an equivalent but rewritten SMILES is still a defect ("copy the source's string").
   - Canonical comparison needs RDKit: Python in the sandbox is not available, and the RDKit WASM build is about
     7 MB. It could be added later *only to improve the message* ("same molecule, written differently").
5. **Figure:** the same resolved path. `{{chart}}` / `{{mermaid}}` bodies must be equal after trimming lines and
   dropping blank lines.
6. **Table:** the slide's header row equals a source table's header row cell by cell (cells normalized as text, math
   cells by M0/M1). Each slide body row equals a row of **that** table, in source order. A subset of rows is
   allowed; a subset of columns is not (v1).

**Findings:**
- **`slide-formula-unsourced`** (defect, evidence type computation, routed to the agent). Its message names the
  slide, the span and the **nearest source candidate**: the smallest edit distance over the M0 forms among the
  source spans, shown as a two-line diff. For example: "slide 7 has `\ce{H2SO3}`; blk-a1b2c3d4 has `\ce{H2SO4}`".
  The same shape gives `slide-smiles-unsourced`, `slide-figure-unsourced` and `slide-table-unsourced`.
- **`slide-provenance-missing`**: a content slide without `from:` (an obligation in thorough, to-fix in light).
- **`slide-provenance-dangling`**: an id that is not in the cited document (defect).
- **`slide-number-unsourced`** (advisory question): a number in a bullet not found in the sources, because
  condensation may round.
- **`slide-source-changed`**: §3.3.

The check reruns in milliseconds, and its evidence is the computation (findings.mjs requires re-runnable evidence
for a defect).

**At the light level,** fidelity findings are routed to the agent and fixed by recopying. They do not hold Publish,
because only copyright does.

### 3.5 No knowledge gate for slides; the condensation check instead

A slide unit **inherits** its knowledge status from its sources when all of these hold:
- (a) it has `from:` with every id resolving;
- (b) ms11 passes on it at its current text;
- (c) a **condensation review** has passed on it at its current text;
- (d) for the thorough level, every teaching unit of the cited source blocks is itself clear (no open
  `evidence-missing` / `reverify`).

The inherited status is the weakest of its sources.

What changes in the gate:
- When the slide inherits, `coreObligations` (`obligations.mjs` 1101ff) skips `evidence-missing`,
  `absolute-unreviewed` and `reverify` for slide units, and `knowledgeUnreviewed` excludes them.
- Spine links default to the union of the source units' links, recorded as `inherited`. The agent may narrow them.
  `link-review-owed` is then not raised for inherited links.
- If any of (a)–(d) fails, the slide unit falls back to today's obligations. That fallback is the safe failure.

**The condensation review** is a new `verify.mjs condense` (AI, cheap).
- **Batching:** up to 10 slides per call. Each slide's bullets (math replaced by `⟨f1⟩…` placeholders, since ms11
  covers it) go together with the text of its cited blocks.
- **The question:** "For each bullet: does the source say this (`faithful`), or does the bullet add a claim, change
  a value, name or direction, or make it absolute (`adds | changes | stronger`), or is it unclear?"
- **Effect:**
  - `faithful` clears (c);
  - anything else is a defect on the agent's own slide (revise and re-run). If the slide's text is the instructor's,
    it is a question;
  - `unclear` is a question.
- **Cost:** about 25 content slides per chapter, so about 3 calls.

### 3.6 Slide style guide and deterministic style check (advisory)

**The guide** becomes a new section in `skills/courseguide-standards/SKILL.md` §2, replacing L128–132:
- One idea per slide, with a title of 8 words or fewer that states the idea.
- At most about 6 bullets, each about 12 words or fewer, one nesting level.
- A graphic with text goes in a split layout: `main-side`, or `2col` with the graphic in its own box. It is never
  stacked under bullets in `body`.
- Comparisons use `2col`. Four parallel items use `quad`. Steps use `step` reveal.
- Every box is filled. The deck should vary its layouts.
- Size every image explicitly (`=Wx`; `docs/authoring-guidelines.md` L59–60).

**The check** is a new module **ms12-slide-style** (deterministic, `mayBlock: false`, questions or agent notes only).
It parses each slide with orz-slides' own parser (`parseDeck`, already used in `scripts/lib/core/printed.mjs`), so the
layout and boxes are exactly what orz-slides sees.

| Code | Rule (defaults; all configurable) |
|---|---|
| `style-title-long` | the title has more than `titleWords` = 8 words |
| `style-bullets` | the bullets in a box exceed min(`maxBullets` = 6, the box's capacity: body 8, a 2col/3col column 4, main-side 4/4, a quad cell 3) |
| `style-bullet-long` | a bullet has more than `bulletWords` = 12 words. Above `sentenceWords` = 20 it reads "a sentence, not a bullet" |
| `style-nesting` | nesting deeper than `maxDepth` = 1 |
| `style-box-words` | a box has more words than `boxWords` (body 110, column 50) |
| `style-one-idea` | the slide cites more than `maxSources` = 2 blocks, or has a `###` sub-heading |
| `style-stacked-figure` | a graphic and 3 or more bullets in the same box |
| `style-empty-box` | a declared box with no content |
| `style-image-unsized` | an image with no `=W` |
| `style-table-size` | a table larger than `maxRows` = 6 rows or `maxCols` = 5 columns |
| `style-overflow-risk` | the estimated height exceeds the box. The estimate adds Σ⌈words / wordsPerLine(box width)⌉ × line height to the graphics' declared heights, using the deck tokens `--sl-size` and `--sl-lh` and a 1280×720 slide. It is a deterministic estimate. Where a browser exists (locally), `orz-slides inspect --layout --json` is authoritative and replaces it (`scale` < `minScale` = 0.85 or `clipped`) |
| `style-monotone` | deck level: more than `monotone` = 80 % of content slides use the single box |

**Configuration:**
- **Defaults** live in a shipped file `skills/courseguide-standards/slide-style.json`.
- **A course may override them** in `private/coursewerk/coursewerk.json` `"slideStyle": {…}`, set by
  `coursewerk.mjs slide-style --set k=v --words "…"`.
- The instructor's `~/.coursewerk/` may *propose* values at M2, as preferences do (`docs/rules-vs-preferences.md`).
  It never changes a check by itself.

---

## 4. Where the light check and B meet

At the light level:
- ms11 fidelity and ms12 style run, both deterministic.
- The condensation review runs only on slides changed since their last review, at about 3 calls per chapter at most.
- Inheritance applies with (d) relaxed: the sources need not be verified.

The report lists slide findings under "quality".

---

## 5. C. Plotly figures as assets

### 5.1 Current state (cited)

- **How figures are made today** (`skills/oer-figures/SKILL.md`):
  - The tool ladder (L20–37): `{{smiles}}`, `{{chart}}`, RDKit, matplotlib → SVG via `uv run --with matplotlib`
    (L74–89), mermaid, open images, AI art.
  - Helpers: `scripts/draw_chem.py`, `scripts/fetch_open_image.py`.
  - Self-generated output counts as original (L184–185).
  - **Plotly is not mentioned.**
  - Assets go under `assets/` (`format-contracts/deliverables.md` L24). The site type sets `assets/{doc}`, i.e.
    `assets/<unit>/` (`site-type/site-type.json` L49).
  - Pages reference figures as `![alt](../assets/x.svg)` plus an italic caption line (SKILL.md L171–177).
- **Python and matplotlib work only locally.** The Alembic job sandbox:
  - allows `node`, `jq`, `cat`, `ls`, `mkdir` and `alembic` (`agent-commands.ts` L117–133);
  - has no Python, no uv, no browser, and no network except the Alembic host;
  - allows no installs and has a 30-minute limit (agent-runtime-v3 §20 L491–531).

  So the matplotlib recipe already cannot run in an Alembic job.
- **Alembic already defines `.plot.svg`:**
  - registry `{id:"plot", role:"asset", extension:".plot.svg", payload:"svg", formatVersion:1}`
    (`../Alembic/packages/carriers/src/registry.ts:12`);
  - envelope `<metadata id="orz-carrier" data-orz-kind="plot" data-orz-format="1"><![CDATA[…]]></metadata>` as the
    root's first child, with a `]]>` split across sections (`svg.ts:1–66`);
  - the source is the Plotly spec `{data, layout}` (`apps/web/src/lib/editor-modules/plot.ts`);
  - its editor uses vendored **plotly.js 2.35.2 basic** (`scripts/fetch-plotly.mjs`).
- **Alembic's checks on it:**
  - The SVG safety check allows `<metadata>` (`../Alembic/packages/package-contract/src/files.ts` L50–61) and refuses
    script, foreignObject, `on*`, javascript:/data: links and external references.
  - **At Publish, the public copy rewrites CDATA as escaped text** (files.ts L170–178). The data survives; the CDATA
    bytes do not.
- **Gaps:**
  - FC-17 (`../docs/CONTRACTS.md` L393) does not register `plot`.
  - Coursewerk's mirrors list `.plot.svg` as a carrier "never shipped by coursewerk" (`scripts/lib/contract.mjs`
    L94–100; `scripts/lib/alembic_contract.mjs` L14).
  - The v2 upload contract's H10 ("never generated carriers") predates asset carriers.

### 5.2 File naming and location

- The file is `assets/<unit>/<kebab-name>.plot.svg`, for example `assets/gases/boyle-pressure-volume.plot.svg`. The
  same file serves the study guide and the slides, which copy the reference verbatim (B).
- An optional `<file>.about.json` sits beside it with `title`, `shows` (the alt text) and `credit`. Data rights live
  **inside** the file (§5.3), so they cannot be separated from it.
- There is no other file: no `.py`, no `.json` next to it. **One figure, one asset.**

### 5.3 The embedding format

The envelope is **Alembic's carrier envelope unchanged**: kind `plot`, format `1`. The CDATA payload is JSON. Alembic's
editor reads `data` and `layout` and ignores other keys. Coursewerk's additions sit under `orz`, so the file stays
editable in Alembic.

```json
{
  "data":   [ { "type": "scatter", "mode": "lines", "uid": "t0", "x": [ … ], "y": [ … ], "name": "298 K" } ],
  "layout": { "template": { … the house template, inlined … },
              "width": 720, "height": 450,
              "xaxis": { "title": { "text": "Volume (L)" } }, "yaxis": { "title": { "text": "Pressure (atm)" } } },
  "orz": {
    "v": 1,
    "template": "orz-house-light-neat-3@1",
    "renderer": { "plotly": "2.35.2", "by": "coursewerk plot_render@1" },
    "script":   { "lang": "js", "code": "export default () => { … return { data, layout }; }" },
    "data":     { "origin": "computed", "note": "PV = nRT, n = 1 mol" },
    "stamp":    { "specSha256": "…", "svgSha256": "…", "at": "…Z" }
  }
}
```

- **`layout.template` is inlined** (about 2–3 KB), so the file renders the same in Alembic's editor, with no lookup.
  `orz.template` names which version was inlined. A newer house template shows up as an advisory question:
  "re-render with the current house style?"
- **`uid` is set on every trace** (`t0, t1, …`), so Plotly's clip-path ids are stable between renders.
- **`orz.script` is optional**, for computed curves. It is **JavaScript only**, so the sandbox can run it in `node`.
  It is pure: no imports, no I/O, a seeded RNG if any. Its output must equal `{data, layout}` minus the template, and
  the check re-runs it. Python stays allowed for the instructor's local work *to compute data*, but the stored
  script is JS.
- **`orz.data`**: `origin` ∈ `original | computed | illustrative | sourced`. When it is `sourced`, the item also needs
  `source` (URL or citation), `licence` (SPDX or words) and `credit`. This is the A.1 rule R3.
- **`orz.stamp`**:
  - `specSha256` is sha256 of canonical JSON of `{data, layout, script}`.
  - `svgSha256` is sha256 of the SVG with the `<metadata id="orz-carrier">` element removed, line endings normalized
    and whitespace between tags collapsed.

  The CDATA rewrite at Publish therefore does not affect it.

### 5.4 Export tooling: evaluation

| Option | Where it runs | Verdict |
|---|---|---|
| **Python plotly + kaleido** | local only. Kaleido 1.x no longer bundles Chromium and needs a Chrome install | **No as the canonical renderer.** No Python or Chrome in the sandbox. The plotly.js version inside plotly.py differs from Alembic's 2.35.2, so its renders would differ from what Alembic's editor shows. It is acceptable locally only to compute data |
| **plotly.js in jsdom** | node | **No.** Plotly measures text with `getBBox` / `getComputedTextLength`, which jsdom does not implement, so axis margins and legends break |
| **A Coursewerk Node renderer for a Plotly subset** (scatter, bar, error bars, annotations, 2 axes, log) | anywhere | Deterministic and fast, but it is *not Plotly*: the picture changes when the person opens it in Alembic's editor. It also takes about 1.5k lines of code to maintain. **Fallback only** |
| **plotly.js 2.35.2 in headless Chrome through `puppeteer-core`** (about 3 MB in the release's `node_modules`), `Plotly.toImage({format:'svg'})` | locally with the system Chrome. **In the sandbox only if Alembic adds Chromium to the job image** (§6 M2) | **Recommended.** It is the same engine and version as Alembic's editor. Cost: Chrome starts in about 1 s, then about 0.2–0.5 s per figure. A line chart SVG is about 20–60 KB, plus 3–10 KB of payload, far under the 4 MB asset limit |

**Recommendation:** `scripts/plot_render.mjs` (Node) renders with puppeteer-core plus the pinned plotly.js. Locally it
finds Chrome through `CHROME_PATH` or the standard install paths.

In an Alembic job **without** Chromium (today), the assistant can still:
- write or modify the **spec** and the script;
- run the deterministic checks;

but it cannot render. The figure is then handed in with `orz.stamp` cleared and a `plot-render-owed` obligation.
Until M2 exists, that obligation is cleared by the next local session or by re-saving the figure in Alembic's plot
editor (Q7).

### 5.5 The house template

It is derived from `../orz-markdown/themes/light-neat-3.css` L14–140, the default theme (`../orz-markdown/src/themes.ts`
L45), from which orz-slides' default `orchard` is also derived.

| Plotly key | Value | From |
|---|---|---|
| `font.family` | `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` | `--font-body` |
| `font.color` / `font.size` | `#1b1d1a` / 14 (title 16) | `--text` |
| `colorway` | `#5f9e44, #c87f17, #3f7fb6, #c4544f, #8a6bb0, #2f8f86` | `--chart-1..6` |
| `paper_bgcolor`, `plot_bgcolor` | `#ffffff` | `--surface` (opaque, so the figure stays legible on dark themes; Q9) |
| axis `linecolor`, `linewidth` | `#d6d8cb`, 1 | `--border-strong`, the family's 1px rules |
| `gridcolor`, `gridwidth`, `zerolinecolor` | `#e7e7df`, 1, `#d6d8cb` | `--border` |
| `tickfont.color`, `ticks` | `#52574d`, `outside`, `ticklen` 4 | `--text-soft` |
| trace `line.width` / `marker.size` | 2 / 6 | data lines a step heavier than the 1px rules |
| `legend` | horizontal, top, no border | quiet chrome |
| `margin` | fixed `{l:64, r:16, t:40, b:56}`, `automargin: false` | fixed margins remove most of the font-measurement differences between machines |
| `hovermode` | `false` | the output is static |

The file is `skills/oer-figures/plotly-house.json` (versioned `orz-house-light-neat-3@1`). The rule is **one
template**. Plotly's colours and fonts are never set per figure except to highlight one series.

### 5.6 How a figure is referenced from pages

Exactly like any image:

```
![Pressure falls as volume rises at 298 K (Boyle's law)](../assets/gases/boyle-pressure-volume.plot.svg =640x)

*Figure 5.2.* Pressure of 1 mol of ideal gas against volume at 298 K.
```

orz-markdown renders it as an `<img>`, so there is no runtime and no Plotly on the student's page. Slides copy the
line verbatim (B; the `=Wx` size may differ, because the fidelity check ignores it).

### 5.7 Checks

New module **ms13-plot-assets** (deterministic):

| Code | Rule | Class |
|---|---|---|
| `plot-envelope` | exactly one `<metadata id="orz-carrier" data-orz-kind="plot" data-orz-format="1">`, the root's first child. The CDATA payload parses as JSON with `data` (array) and `layout` (object). The SVG passes Alembic's safe-SVG list (mirrored in `scripts/lib/contract.mjs`) | defect |
| `plot-drift` | recompute both hashes and compare with `orz.stamp`: | |
| | • both match | ok |
| | • the spec changed and the SVG changed: **edited in Alembic's plot editor** (it regenerates the SVG from the source, `carriers-and-assets.md` §4) | an indexed edit with origin `person`; the agent re-stamps (re-renders with the house renderer when one is available) |
| | • the spec is the same but the SVG changed: **the picture was altered without its source** | defect: re-render |
| | • the spec changed but the SVG did not: **the source was edited without re-rendering** | defect: re-render |
| `plot-script-mismatch` | `orz.script` re-run in `node` (time limit 2 s, no imports) does not equal `{data, layout}` minus the template | defect |
| `plot-rerender` | **only where a renderer exists**: re-render and compare the normalized SVG (metadata removed, ids stripped, numbers rounded to 0.1). When `orz.renderer` equals the local renderer, a difference is a defect. When the versions differ, it is a question ("re-render with the current renderer?") | defect / question |
| `plot-template-old` | `orz.template` older than the shipped template | question |
| `plot-trace-unsupported` | a trace type outside plotly.js **basic** (scatter, bar, pie), which the person could not edit in Alembic's editor | question |
| R3 | `orz.data` rights (A.1) | blocking obligation |

### 5.8 Licence and attribution of data (ties to A.1)

- The figure itself is self-generated, so it is original and credited to the course team, as matplotlib figures are
  today (SKILL.md L184–185).
- **The data** carries its own rights in `orz.data`. A `sourced` figure's data source appears in ATTRIBUTION.md:
  `generate_attribution.mjs` reads `.plot.svg` payloads as well as PROVENANCE.
- Invented or illustrative data says so (`origin: illustrative`). The existing rule "Never fabricate data" (SKILL.md
  L74–89) is unchanged: illustrative data is **labelled**, never passed off as measured.

### 5.9 Other changes C needs in Coursewerk

- `scripts/lib/contract.mjs` / `alembic_contract.mjs`: `.plot.svg` becomes a shippable **asset** (it is its own
  source). Other carriers stay unshipped.
- `skills/oer-figures/SKILL.md`: add a Plotly rung for data charts beyond `{{chart}}`, ahead of matplotlib, and say
  matplotlib is local-only.
- `{{chart}}` stays for simple in-page charts. Mermaid, `{{smiles}}` and KaTeX stay in-page (orz-markdown renders
  them natively).

### 5.10 Out of scope (later)

Math illustrations, coordinate and geometry diagrams, physics diagrams, and lab apparatus. Each needs its own source
format and renderer. The `.plot.svg` envelope pattern (source in `<metadata>`, a stamp, a drift check) is meant to
be reused for them.

---

## 6. What Alembic must do (mechanism only; each is an owner decision)

| # | Mechanism | For | Size | Conflicts with |
|---|---|---|---|---|
| **M1** | **Run the type package's publish check at Publish.** The site type declares `publishCheck: {script, timeoutSeconds}`. At Publish, Alembic runs it from the pinned release with `node`, exactly as `runChainCheck` runs `records_check.mjs` (`../Alembic/packages/package-ops/src/coursewerk-release.ts:187`). The script prints `{ok, holds:[{path, why, fix}]}`. Alembic **interprets only `ok` and `holds[].path`**: it publishes everything not held (recommended), or refuses the whole Publish. It shows the `why`/`fix` words as given. Coursewerk's script is `scripts/publish_check.mjs`, which runs A.1 only, needs no credits and takes seconds | A.1 holding Alembic's Publish | Alembic about 1–2 days; Coursewerk about 1 day | **SITE-TYPE-CONTRACT §7 (owner, 2026-10-30): "no steps, approvals, readiness rules, warnings, link holds … asks the type package nothing"**, and FC-16 v1 §6, §10. Needs the owner to amend that ruling (Q1, Q2) |
| **M2** | **Chromium in the job image** (headless, no network beyond the existing firewall), reachable by `node` (puppeteer-core in Coursewerk's release) | C rendering in jobs; also `orz-slides inspect --layout` for B's overflow check | Alembic image/prepare script (`agent-orchestrator.ts` L83–124) +about 170 MB | none; generic. Fly sizing on production |
| M3 | Register `plot` (and `ketcher`) in FC-17 | family docs | docs | none |
| — | Ready-made tasks "Quick check" / "Thorough check" | A | **none:** they come from `site-type.json` `tasks` | — |
| — | `.about.json` `licence: "original"` | A.1 | **none:** plain text, which Coursewerk reads | — |

Nothing else changes in Alembic. The report, the digest questions and `CHECKED.json`'s `level` all travel through
the existing hand-in.

---

## 7. Implementation plan (phased, rough effort)

Each phase lands on its own branch and goes through `docs/coursewerk-system-index.md` (impact, review, tests,
accept). The full closed-loop verification runs once at the end of the batch, as the owner prefers.

| Phase | Content | Effort |
|---|---|---|
| P0 | Owner answers (§9); amend SITE-TYPE-CONTRACT §7 / FC-16 v1 if M1 is chosen | 0.5 d |
| P1 | **A.1 copyright gate**: `rights_light` module (R1–R7), `.about.json` reader, quote rule, conflict rule; `check-level` command; `gate.mjs --level`; digest questions; `publish_check.mjs` | 3–4 d |
| P2 | **A.2 + deterministic A.3**: `block_ids.mjs --mint`, `q-empty`/`placeholder`/`starter`, obligation suspension at the light level, report and `checks/*.jsonl`, `CHECKED.json` `level`, two site-type tasks (definition `1.0.0-dev.4`) | 2–3 d |
| P3 | **A.3 sampled read**: sampler, `verify.mjs glance`, coverage record, grouped notes | 1.5–2 d |
| P4 | **B fidelity**: provenance comment, `units` `sources` mirror, ms11 (extraction, M0/M1/M2, tables, SMILES), skill rewrite; job release on orz-markdown ≥ 2.8 for `splitBlocks` | 3–4 d |
| P5 | **B inheritance + `verify.mjs condense`**: changes to `coreObligations` (the riskiest part: core obligations) | 3 d |
| P6 | **B style**: ms12, `slide-style.json`, course override, style guide text | 2 d |
| P7 | **C**: house template, `plot_render.mjs` (puppeteer-core plus plotly.js 2.35.2), envelope (Alembic's format), ms13, attribution reader, contract-mirror change, oer-figures skill | 3–4 d |
| P8 | Alembic M1 / M2 if approved (Alembic project), FC-17 / FC-16 / STATUS updates, release, re-pin | 2–4 d (Alembic) |
| P9 | Closed-loop round over A+B+C, on a test course on testing | 2 d |

**Total:** Coursewerk about 20–25 days of agent work. Alembic about 2–4 days if M1 and M2 are approved.

**Suggested order:** P1 → P2 (the light level is usable) → P4 → P6 → P7 → P3 → P5. Structure comes before
adjustments. P5 is last because it touches the core obligations.

---

## 8. Risks

- **The light level is read as "checked".** Mitigations: the `level` in `CHECKED.json`, the "owed for thorough"
  counts in every report, and the default for existing courses stays thorough.
- **False copyright holds**, for example:
  - quote marks around a term ("so-called");
  - a starter image;
  - a figure the instructor uploaded and knows is theirs.

  Mitigations: the ms6 exclusions are reused; quotes under 6 words are ignored; a one-click "I made it" answer. A
  hold names the item and the fix, never just "blocked".
- **Copyright gaps the gate cannot see:** a borrowed dataset in `{{chart}}`, a photo whose `.about.json` licence is
  wrong, and copied prose when no corpus is present. The gate checks that a record exists, not that it is true. The
  thorough check's evidence capture is still the real clearance for public OER.
- **Reversing the 10-30 publish ruling (M1)** also binds people who use Alembic without Coursewerk's agent. Per-path
  holds (publish the rest) soften this.
- **Fidelity false alarms:** legitimate rewrites, such as an inline excerpt of a display formula, or a unit written
  in words. M1 (MathML) and M2 (part of a formula) cover most. A remaining false alarm is fixed by recopying, which
  is the rule anyway.
- **Fidelity misses:** a wrong formula *in prose without `$`* is not extracted. house-notation already flags formulas
  outside math (`plain-ion`, `subscript-outside-math`), so the style check links to it.
- **Inheritance hides an added claim.** (c), the condensation review, and the fallback to full obligations bound the
  risk. A slide with any non-`faithful` bullet owes the normal review.
- **orz-markdown version:** `splitBlocks` is not in the vendored 2.6.0. The release must move up, or B carries its
  own splitter for `##` sections (simple, but a second implementation).
- **Plotly determinism:** fonts differ between machines, so re-renders differ slightly. Fixed margins, a stable
  `uid`, the renderer stamp and a structural comparison keep false drift down. The always-on check is the hash
  pair, which needs no renderer.
- **Alembic's editor** uses plotly.js *basic* and does not update `orz.stamp`. The check classifies that as a person's
  edit, not drift. Figures should stay within basic trace types.
- **CDATA at Publish** is rewritten on the public copy only. The hash excludes the metadata element, and the payload
  parses either way.
- **H10 / the "never shipped" mirrors** must change before Coursewerk ships `.plot.svg`, or Alembic's validator or
  Coursewerk's own pack will refuse it.

---

## 9. Open questions for the owner

*Answered 2026-11-29 (see "Owner decisions" at the top): Q1 and Q2 — copyright is a warning, never a gate, and
Alembic's Publish stays gate-free (M1 is not built); Q3–Q10 as recommended.*

1. **Q1: Alembic Publish gate.** The 2026-10-30 ruling says Alembic has no Publish gate and the person may publish
   freely. A.1 "blocks Publish". Choose one:
   - **(a)** Coursewerk blocks only its own `publish`/`pack` and raises a rights interrupt (no Alembic change, but
     Alembic's button still publishes);
   - **(b)** Alembic runs Coursewerk's publish check (M1) and holds only the failing pages and assets, publishing the
     rest (*recommended*);
   - **(c)** M1 refuses the whole Publish.
2. **Q2:** If (b) or (c), does the hold also apply to a person publishing a course they built **without** the
   assistant? M1 runs for every `oer-course` site.
3. **Q3:** The default level for **new** courses is light, and existing courses keep thorough. Agree?
4. **Q4:** Does the copyright gate apply to **private-profile** courses too (their website is still public)? The
   recommendation is yes.
5. **Q5:** The quotation limits: attributed quotes of up to **150 words** pass without a licence (a short-quotation
   basis), and longer ones need a licence named. Is 150 right?
6. **Q6:** At the light level, can a chapter publish **without its spine (course plan) approval**, and do
   organization findings stay advisory? The recommendation is yes to both: only copyright holds.
7. **Q7:** Should Plotly rendering in Alembic jobs wait for **Chromium in the job image (M2)**? Until then, a figure
   the assistant changes in a job is handed in "render owed" and rendered locally or by re-saving it in Alembic's
   plot editor. The alternative is a Coursewerk subset renderer that looks slightly different from Alembic's
   editor.
8. **Q8:** `.about.json` `licence: "original"` as the way a person marks their own figure in the workspace. Is that
   wording acceptable? It is a plain-text field Alembic shows as is.
9. **Q9:** Plotly figures use an **opaque white** background, legible on every theme including dark. Dark-theme
   variants are later. Agree?
10. **Q10:** Slide style defaults: 6 bullets, 12 words a bullet, 8 words a title, 2 sources a slide. Are these the
    numbers you want as the shipped defaults (each course can change them)?
