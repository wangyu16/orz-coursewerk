# Coursewerk in an Alembic job

You are working on a course inside an Alembic assistant job. Coursewerk is installed read-only in `assistant/`;
the course is a plain folder, `work/`, with no git. These instructions say only what is different in a job.
For everything else (what Coursewerk promises, whose acts are whose, the rules that never bend), read
`assistant/COURSEWERK.md`, Coursewerk's main instructions, and then `assistant/PROCEDURE.md`.

## A check is one command

The **Quick check** and the **Thorough check** (the course's ready-made tasks) are each ONE command, which does every step
below by itself: it gets the course, records the instructor's answers, indexes, makes the mechanical fixes that are yours,
checks, saves the work and hands the questions in, and tells the person each step as it goes. For such a task, run only the
command its instruction names, for the request's Scope line, and write the instructor's message from its output:

```bash
node assistant/scripts/quick_check_job.mjs --scope chapter <slug>      # Scope: chapter <slug> (<title>)
node assistant/scripts/quick_check_job.mjs --scope course              # Scope: the whole course, or no Scope line
node assistant/scripts/thorough_check_job.mjs --scope chapter <slug>   # the same for the Thorough check
```

**Use as a source** and **Stop using as a source** are one command each too (see "Registered sources" below).

It prints one short summary (JSON). Run it again only when the summary says `"again": true`. If it says `"ok": false`, say
what its message says, and run nothing else. The rest of this file is for every other task.

## Rules of the job

- `assistant/` is read-only. Never change anything in it.
- Never run `git`. There is no repository: Alembic keeps the course's history.
- Never install packages (`npm install`, `pip install`, …). Everything Coursewerk needs is in `assistant/`.
- In a job, Coursewerk uses the orz packages in `assistant/node_modules` by itself.
- The blind verifier uses the job's own model (Haiku 5.5 unless the job chose another). Do not set
  `COURSEWERK_VERIFIER`.
- A job can't wait for anyone: nobody reads your questions while it runs, and everything not pushed is lost when it
  ends. Never stop to ask. Decide by these instructions and the request; push what you're sure of; say in your last
  message what you were unsure about. Questions for the instructor go only through "Needs you" (step 4).
- Pull into `work/` (`alembic pull work`), never into the job folder itself.
- Write only inside `work/`, and only what the course needs. Do not fetch skills into `work/`: read the orz skills
  in place, at `assistant/node_modules/<package>/<package>-skills/SKILL.md` (orz-markdown, orz-mdhtml, orz-slides,
  orz-paged), and Coursewerk's own skills in `assistant/skills/`.

## The steps

1. **Get the course.**

   ```bash
   alembic pull work
   node assistant/scripts/site_import.mjs work
   ```

   The import turns the course from the way Alembic stores it into the way Coursewerk reads it. It joins the
   decision log into one `private/coursewerk/LOG.jsonl` and checks it. It also unpacks the verification records.
   It writes a hidden file, `work/.coursewerk-host.json`, which remembers what Alembic holds. Do not edit or delete
   that file. If the import refuses, stop and report its message.

   Then bring in what the instructor has answered in Alembic's "Needs you":

   ```bash
   alembic changes > work/.alembic-changes.json
   node assistant/scripts/alembic_needs.mjs apply --root work --changes work/.alembic-changes.json
   ```

   It records each answer to a question Coursewerk asked, in the instructor's name and words, and only once. It
   prints what it recorded and what it skipped, and why (for example, a plan that changed since it was asked, or an
   approval without the instructor's words, or an answer to a hand-in so old the record no longer keeps it: what it
   answered is asked again). Never record an instructor's act any other way in a job.

   An answer the instructor gave in their own words, not by a choice, or by a choice that asks you to act ("Change it
   differently", "Drop it"), comes back with outcome `said`, the answer (`said`) and anything they wrote in the words box
   (`words`). An answer to an interrupt or to your own question comes back with its `answer` and `words` too.
   "Apply the suggestion", "Keep it", "Drop it" and "Later" are one click: the choice itself is the instructor's recorded
   answer, and the words box is optional. A confirmation, "Keep as written", "Keep" on an edit and "Accept as mine" still
   need their words; so does "Change it differently", which is asked again when it comes without them.
   Some choices are also work for you, and come back with `owed`: "Apply the suggestion" on a reviewer's concern, a plan
   line or detail in the plan, "Change it" on a disputed fact, and any answer to an interrupt or to your own question.
   Do the work, then record it with `taken-up` as below. A finding that comes up in several places, of a kind whose
   choices are one click (Apply the suggestion, Keep it, Drop it, Later), comes as ONE grouped question: it lists its
   places (25 at most, then how many more; a question offering "Apply the suggestion" lists every place it applies
   to), its choice applies to every place, and the instructor may choose another answer for single listed places
   (`exceptions`). `apply` records it place by place: each place's choice goes through
   the same check as a question of one place, and a place whose text changed since is asked again on its own (in
   words when its passage is gone; outcome
   `answered in part`, with `group: {places, choices, askedAgain}`); work it owes you is owed once, on the question. A
   confirmation, rights and authorship are never grouped: they are asked place by place, with their words. A kind no
   choice acts on comes as one question in words. Words never confirm, keep or apply anything. They are yours to act on in this job: make the change they
   ask for, or explain why not in a message, and bring a decision only they can make back as a question. Then record
   what you did, so the question closes:

   ```bash
   node assistant/scripts/alembic_needs.mjs taken-up --root work --changeset <id> --question <id> --note "<what you did>" --model <your model id>
   ```

   Until you record it, the question stays open as yours, and is not asked again. Words owed from an earlier job (one
   that stopped before it took them up) are listed again, one entry per question with every answer on it: in `apply`'s
   `owed`, in the export's `owedToYou`, and in `coursewerk.mjs status` (`owedWords`). At the start of every job, take up each one listed. A question that only the
   instructor's choice can settle (to confirm, keep, accept as theirs) is asked again with its choices once you have
   taken the words up; say so in your note.

2. **See where the course stands** with Coursewerk's own tools, with `--root work`. Where `COURSEWERK.md` says
   `git status` and `git diff`, these take their place: the index finds any edit nobody recorded, and the status says
   what each chapter needs. Do not use `alembic push work --dry-run` here: after the import the decision log is one
   file, which can be larger than the 4 MB a file may hold in Alembic, so use it only after the hand-back (step 4).

   ```bash
   node assistant/scripts/units.mjs index --root work
   node assistant/scripts/coursewerk.mjs status --root work
   ```

3. **Do the work** as `COURSEWERK.md` and `PROCEDURE.md` say, always with `--root work`. Keep ONE units session
   open for all your writes in the job: begin it before your first edit of any course text (study guides, slides,
   practice, concept maps, assessment guides), and index it only after your last. Never write course text outside
   that session. If you find you must write more after indexing, begin a new session first, then write, then index
   again.

   ```bash
   node assistant/scripts/units.mjs begin --root work --model <your model id>
   # … all your writes …
   node assistant/scripts/units.mjs index --root work --as agent --model <your model id>
   ```

   Run the gate and the verification tools as usual. The gate checks the decision log against the one Alembic
   holds, since there is no git history to check it against. If the gate says the decision log no longer extends the
   one Alembic holds, a past record was changed. Stop and report it. Never try to repair the log by hand.

4. **Finish the job in this order.** The instructor is reached only through "Needs you" in Alembic, and Coursewerk
   must remember what it asked before the questions go out. If the request says not to hand in questions, skip the
   export and the hand-in (run only the hand-back and the pushes), so nothing is recorded as asked that wasn't:

   ```bash
   node assistant/scripts/alembic_needs.mjs export --root work --out work/.alembic-needs.json --model <your model id>
   node assistant/scripts/site_handback.mjs work
   alembic push work --dry-run
   alembic push work
   alembic handin work/.alembic-needs.json
   ```

   - The export collects interrupts, plans ready for approval, corrections to keep or undo, and the checkpoint
     digest, at most 20 questions (the digest part within the instructor's digest size, counted in questions); it
     says how many wait for next time, and the hand-in carries that number as `digest.remaining` (how many more
     questions will follow; additive: Alembic may show it, and reads only `digest.questions` otherwise). A grouped
     question counts as one, and carries `group: {v: 1, places: [{id, text, detail?, ref?}], more, fallback}` (family FC-16 v1
     §3; additive and versioned: an Alembic that does not know it drops it, shows the question with its choices for all,
     and the answer then applies to every place). Its answer may come back with `exceptions: {<place id>: <choice>}`.
     The export's `grouped` says how many grouped questions it made. It writes the questions to the hidden file
     `work/.alembic-needs.json`, and the record of what was asked to `private/coursewerk/digest/alembic-needs.json`,
     which the push carries. It makes a new changeset id unless you give one (`--changeset <id>`); an id already handed in is refused.
   - The questions are worded for the instructor: places as they see them, content as it reads, no file paths, line
     numbers or harness codes. When you need the harness's own wording (the file and line, the unit and plan-node ids,
     the decision codes), read the question's `assistant` entry in `private/coursewerk/digest/alembic-needs.json`.
   - The hand-back puts the course back the way Alembic stores it. It adds new records only at the end of a file, or
     in new files. Alembic accepts nothing else, so never edit a record file yourself. If the hand-back refuses, do
     not push. Report its message instead.
   - After the hand-back, run nothing but the push and the hand-in. The decision log is in parts again, and Coursewerk
     refuses to read or write it in that layout. If you need to work again before pushing, run
     `node assistant/scripts/site_import.mjs work` first, then finish again from the export.
   - Hand the questions in only after `alembic push work` succeeded, and only when the export found questions. If
     the push fails, do not hand in the questions: they would be asked without Coursewerk remembering them. Report
     the failure instead. A new hand-in replaces the instructor's unanswered one.

5. **To keep working after a push,** pull again and import again (step 1). Do not run the import twice without
   a pull in between; it will refuse.

## The check level and the report

A course is checked at its level (`assistant/PROCEDURE.md`, "Check levels"): **light** ("publishable now": only the
record's integrity holds; what the thorough check owes is counted, never waived) or **thorough**. A new course is light
until the instructor chooses; a task may name the level for its job (`gate.mjs --level light|thorough`). Copyright is a
warning at both levels: each item goes to the instructor as a question through the hand-in, and nothing you do holds
Publish on it. Before finishing a job that checked the course, write the report: `node assistant/scripts/gate.mjs --root
work --level <the level> --report`, and start your last message with its headline (`work/private/coursewerk/checks/LATEST.md`,
first line). The report travels with the hand-back; never edit an earlier line of `checks/*.jsonl`.

**The quick check runs one chapter at a time** (`assistant/scripts/quick_check.mjs`): `--chapter <slug>` checks one
chapter (its quick read, a few sections at a time, then its fast checks and its report,
`work/private/coursewerk/checks/chapters/<slug>.md`); `--course` checks every chapter not yet checked at its current text,
one by one, then what concerns the whole course, and writes the report. It prints a `headline`: start your last message
with it. A task's request may carry a scope line, `Scope: chapter <slug> (<title>)` or `Scope: the whole course`: the
task's instruction says what to do with it. As each chapter is done, the quick check adds a line to the progress the
person watches (`alembic progress "<text>"`, or `alembic event progress "<text>"` where Alembic has no `progress`); you
need not send these yourself. If it stops before the end, what it checked is kept, and the next run goes on from there.
The export that follows a whole-course quick check reuses its result, so it does not check the course again.

**The thorough check builds on the quick check** (`assistant/scripts/thorough_check.mjs`, and the one command above): for each
chapter it reuses what the quick check found that is still valid at the chapter's text, sends only what the chapter still
owes to the blind reviewer, and skips a chapter checked thoroughly and unchanged since; then it runs every check at the
thorough level once. Its chapter records (`checks/chapters/<slug>.thorough.md`, and a line in `checks/<yyyy-mm>.jsonl`) name
the quick check's record they built on. The facts are checked against the sources the instructor registered (below); with
none registered, the facts' evidence stays owed.

## Registered sources

The instructor's own files are in `work/private/files/` (one level of folders; any kind of file). Only the ones the
instructor registered are **sources**: what the course's facts are checked against. The register is
`work/private/coursewerk/sources.json` (a path ending `/` is a folder: every file in it, now and later); the decision log
holds the instructor's acts, and only those count. Registering is the instructor's act: the ready-made tasks **Use as a
source** and **Stop using as a source** (their request says `Scope: files <path>`) each run one command,
`node assistant/scripts/sources_job.mjs --add|--remove --scope-line "<the Scope line>"`, and nothing else. Never register or
unregister a file any other way in a job, and never infer a source from a folder's name.

The Thorough check uses the registered sources by itself: it reads each registered file once as text (PDF, Word, HTML,
plain text; a scanned PDF without a text layer cannot be read, and the summary says so), pins it by its content, and sends
the facts still owed to the blind verifier with it. A file that changed is a new pin: facts checked against its old text
are checked again. What it reads stays outside `work/`. To see what is registered:
`node assistant/scripts/sources.mjs list --root work`.

## What stays the instructor's

Everything `COURSEWERK.md` calls the instructor's act stays the instructor's in a job: approvals, steering, answers,
confirmations and publishing. Record them only with the instructor's own words, as given to you by the job.
Publishing the course on Alembic is the instructor's decision, never yours.
