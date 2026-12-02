#!/usr/bin/env node
// The Thorough check as ONE command in an Alembic job (v1.3.0; owner 2026-12-02; lib/core/check_job.mjs,
// lib/core/thorough_check.mjs; req.job.one-command, req.thorough.reuse). Like quick_check_job.mjs, it does the whole job by
// itself (pull, import, answers, index, the check, export, hand-back, push, hand-in) and says each step as a progress line.
// The check, chapter by chapter, reuses what the quick check found that is still valid at the chapter's text and does only
// what is still owed (the slides' condensation reviews it lacks, the absolutes' review, re-verification, the blind review,
// the link and framing reviews, the facts' evidence when a source corpus is given); a chapter checked thoroughly and
// unchanged since is skipped; then the gate at the thorough level, once.
//
//   node assistant/scripts/thorough_check_job.mjs --scope chapter <slug> | --scope course | --scope-line "<Scope line>"
//   options: as quick_check_job.mjs, and --inputs <a pinned source corpus> (the facts' evidence; none in an Alembic job)
// Exit 0 = ran; 2 = usage; 3 = a step failed.
import { checkJobCli } from "./lib/core/check_job.mjs";

process.exitCode = await checkJobCli("thorough");
