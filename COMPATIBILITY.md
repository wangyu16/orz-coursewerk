# Agent compatibility — entry files

Coursewerk is agent-native: different AI tools auto-read different "instructions" files. The
**canonical entry / constitution is `CLAUDE.md`**; every other entry file points to it. The goal is
that you can use **any AI platform you like** to run Coursewerk.

## Full experience — agents with a terminal
These can clone the repo, install the builders, and run the `check` / `build` / `pack` scripts. Each
reads a different entry file; all of them point to `CLAUDE.md`:

- **`CLAUDE.md`** — canonical (Claude Code reads it automatically).
- **`AGENTS.md`** — read by Codex / ChatGPT Agent mode, and a growing set of tools.
- **`GEMINI.md`** — Google Gemini CLI.
- **`.github/copilot-instructions.md`** — GitHub Copilot.
- **`.cursorrules`** — Cursor / Windsurf / Cline (and similar).

An agent that reads only its own file still gets a quick orientation plus the link to the canonical
instructions, so it can proceed.

## Lite path — pure chat UIs (no terminal)
ChatGPT, Claude, Grok, or Gemini in the browser can't run the scripts, but can still author materials.
See **[`docs/lite-path.md`](docs/lite-path.md)**: intended use first selects `personal/` or `package/`, and the
AI writes lean Markdown plus structured foundation/provenance records. Public packaging still requires the
terminal assurance gate; structural Alembic import alone is not source-rights clearance.
Subsequent revisions also require the terminal component-index impact/attestation workflow; otherwise the
package remains intentionally stale and unpackable. Running bootstrap initializes the same output-root Git
history used by full terminal agents, so Light mode does not weaken edit visibility or coherence enforcement.
Repository maintainers use the branch-aware Coursewerk system index in every terminal-capable agent; pure chat
cannot accept or verify a Coursewerk harness revision by itself.

## Package records across Coursewerk versions
A package's records are read by the Coursewerk version that works on it, so a package written by a newer version may
need that version:

- **Compact review records** (v1.0.5, `req.records.compact-review`): a review record written by v1.0.5 or later stores
  its prompt's repeated blocks once, in `private/coursewerk/verification/parts/`. A package holding such records needs
  v1.0.5 or later. v1.0.4 and earlier read the parts as unlogged records and cannot put a compact record's prompt
  back, so they block the package (they fail closed: nothing is wrongly cleared). A host that runs Coursewerk on
  packages, such as Alembic's assistant job, must move to v1.0.5 before any compact record is written, and must
  not go back to an earlier one for those packages.

- **Check levels and the slides' provenance** (v1.1.0, `req.level.*`, `req.slides.*`): a package checked by v1.1.0 may
  hold `private/coursewerk/checks/` (the check report: `<yyyy-mm>.jsonl`, appended, and `LATEST.md`),
  `checks/glance-coverage.json`, verification records of the kinds `glance` and `condense`, a `check-level` or
  `slide-style` steering act and a `new-course` intake record in the decision log. Earlier versions read the log and
  the records as before (they ignore the new kinds and the checks folder; the log still verifies), but they check at
  the thorough level only, and they do not let a slide inherit its sources' status: such a slide owes its own evidence
  and reviews again under them (fail closed). The job release needs orz-markdown 2.10 or later (`splitBlocks`, ≥ 2.8);
  `package.json` says so.

- **Chapter check records** (v1.2.0, `req.light.chapter`): a package checked by v1.2.0 may hold chapter records in
  `private/coursewerk/checks/<yyyy-mm>.jsonl` (lines with `scope: { chapter }`) and `checks/chapters/<slug>.md`. v1.1.x
  reads its own last report from that file and would take a chapter line for the course's last report (only the quick
  read's tally since the last report is affected: nothing is cleared or held by it); v1.2.0 skips chapter lines there.

- **Thorough chapter records** (v1.3.0, `req.thorough.reuse`): a package checked by v1.3.0's thorough check may hold lines
  with `level: "thorough"` and `scope: { chapter }` in `private/coursewerk/checks/<yyyy-mm>.jsonl`, and
  `checks/chapters/<slug>.thorough.md`. v1.3.0 reads the quick check's and the thorough check's chapter records apart.
  v1.2.x takes the last chapter line of either level as the chapter's last quick record; a thorough line is never current
  for it (no quick read), so v1.2.x checks that chapter again in a whole-course quick check: slower, never a wrong skip, and
  nothing is cleared or held by it.

- **One-command checks in an Alembic job** (v1.3.0, `req.job.one-command`): the site type definition 1.0.0-dev.7 runs
  `quick_check_job.mjs` and `thorough_check_job.mjs`, which exist from v1.3.0 on: Alembic must vendor the definition together
  with a v1.3.0 (or later) job release, never with an earlier one. The commands use what Alembic's job already has (the
  `alembic` helper's `pull`, `push`, `changes`, `handin` and `progress`, the `Scope:` line, `ANTHROPIC_MODEL`); nothing new is
  asked of Alembic. Alembic gives no job end to the job's commands (`ALEMBIC_JOB_DEADLINE`), so a whole-course check that a
  command's 20 minutes cannot finish hands in what it checked and the next job goes on from there (it never says
  `"again": true` without that end). The Thorough check now declares `scopes: ["chapter", "course"]`, as the Quick check
  does since 1.0.0-dev.6.

## The contract with Alembic (FC-16 v1)
Coursewerk is hosted by Alembic under the orz family's contract **FC-16 v1, the Coursewerk ↔ Alembic hosting
contract**: [`docs/FC-16-v1.md`](https://github.com/wangyu16/orz-family/blob/main/docs/FC-16-v1.md) in the orz-family
repository. That file is the contract; this section is Coursewerk's half of it in brief, and where the two differ,
FC-16 wins.

- **Pinned contract:** FC-16 v1 (2026-11-15; binding once its gate G10 review has run). Coursewerk does not change a
  term of it on its own: a change goes through FC-16 §9 (the family's change procedure), owner first.
- **What Coursewerk owns:** the job text and tools of its pinned job release (`scripts/pack_job_release.mjs`), the
  record formats and places (`private/coursewerk/`, `provenance/coursewerk/`), the decision log's format and its check
  (`scripts/records_check.mjs`: the chain, and with `--records` the review records the log binds), what is asked of the
  instructor and what an answer means.
- **What Alembic owns:** hosting — the job runtime, the hand-in, storage and its write rules, hand-out and hand-back,
  Publish — and the records budget (200 record files per change, 4 MB per file, 200 MB per site; Coursewerk's
  `RECORD_LIMITS` follows it).
- **Release pin:** Alembic pins a Coursewerk job release by checksum per site type (`oer-course@1`), at
  v1.0.5 or later (compact review records, above).
- **Site type definition:** `site-type/site-type.json`, under the family's SITE-TYPE-CONTRACT (draft 15); Alembic
  vendors it by checksum. Its version is `1.0.0-dev.11` (since dev.11 the description says `"from": { "doc":
  "course-map", "heading": "Summary" }` and the course map says `"generated": { "heading": "Chapter sequence", "line":
  "{n}. **{slug}** — {title}" }`, draft 21: vendor dev.11 only into an Alembic whose schema accepts `details[].from` and
  `documents[].generated` (course-map-v3 step 3); since dev.10 it declares `sources: { registry:
  "private/coursewerk/sources.json" }` and two tasks with `scopes: ["files"]`, "Use as a source" and "Stop using as a
  source", draft 18: vendor dev.10 only into an Alembic whose schema accepts `sources` and the task scope `files`, and only
  together with a v1.4.0 or later job release, which holds `sources_job.mjs` and unpdf; since dev.9 the About page says `"look": "front"` and `website.theme` is `"study-guide"`, draft 17: vendor it only into an Alembic that accepts both; since dev.8 the working documents say `"look": "plain"`, draft 16, Alembic `5919ba67` or later); before that `1.0.0-dev.7` (its tasks carry no `size`: Coursewerk names no credit or
  cost; Alembic ignores the field) until the cut-over tags `1.0.0`. Since `1.0.0-dev.7` the Thorough check declares
  `scopes` too, and both checks are one command (`quick_check_job.mjs`, `thorough_check_job.mjs`, which only a v1.3.0 or
  later job release holds: vendor `1.0.0-dev.7` together with that release). Since `1.0.0-dev.6` the Quick check declares
  `scopes: ["chapter", "course"]`: an Alembic whose schema does not know `scopes` (its task schema is strict) refuses
  the definition, so Alembic must accept `scopes` before it vendors `1.0.0-dev.6`. The job's request then carries the
  scope line `Scope: chapter <slug> (<title>)` or `Scope: the whole course`; without one, the instruction checks the
  whole course.
- **Progress lines** (v1.2.0; v1.3.0: each step of a one-command check, at most one every 5.5 s, lines that come
  together sent as one, at most 400 a run, within Alembic's 12 a minute and 500 a job): the quick check sends one plain line per chapter through the job's helper,
  `alembic progress "<text>"`, falling back to `alembic event progress "<text>"` on an Alembic without that command,
  and to nothing outside a job. `ALEMBIC_JOB_DEADLINE` (an ISO time or epoch seconds), when Alembic sets it in the
  job, is the job's end: no chapter is started that could not finish six minutes before it. Both are optional.
- **From a computer:** `scripts/alembic_transfer.mjs send` prepares a course folder as the zip Alembic's Door E takes
  ("Bring in a course from my computer", or "Bring it back" for a folder Alembic handed out) and prints the page to
  open; `take` prints where to download a course. Coursewerk holds no credentials and uploads nothing.

## Keeping them in sync
The per-tool files are thin pointers, so drift is low. Longer term, consider generating all of them from a
single canonical source at release time. Until then, `CLAUDE.md` is authoritative and every other entry
file is a pointer to it.
