#!/usr/bin/env node
// The Quick check as ONE command in an Alembic job (v1.3.0; owner 2026-12-02; lib/core/check_job.mjs; req.job.one-command).
// It does the whole job by itself: pulls the course and imports it, records the instructor's answers, indexes, makes the
// mechanical fixes that are the agent's (block ids, ATTRIBUTION.md), runs the quick check (quick_check.mjs's own: a chapter,
// or the whole course chapter by chapter and its wrap-up), exports the questions, hands the course back, pushes and hands the
// questions in — saying each step to the person as a progress line. It prints one short JSON summary.
//
//   node assistant/scripts/quick_check_job.mjs --scope chapter <slug>      the request's "Scope: chapter <slug> (<title>)"
//   node assistant/scripts/quick_check_job.mjs --scope course              "Scope: the whole course", or no Scope line
//   (or --scope-line "<the request's Scope line>")
//   options: --work <folder, work> --model <id, default $ANTHROPIC_MODEL> --no-handin (save the work, hand in no questions)
//            --minutes <this command's time, 18; at most 20> --k <sections a chapter, 6> --parallel <reads at a time, 3>
//            --no-pull (the folder is already pulled) --no-read (no AI: the fast checks only)
// Exit 0 = ran (whatever it found); 2 = usage; 3 = a step failed (the summary says which, and whether the work was saved).
import { checkJobCli } from "./lib/core/check_job.mjs";

process.exitCode = await checkJobCli("light");
