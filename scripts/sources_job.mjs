#!/usr/bin/env node
// "Use as a source" / "Stop using as a source" as ONE command in an Alembic job (v1.4.0; lib/core/sources_job.mjs;
// req.sources.job). It pulls the course, records the instructor's answers, registers (or unregisters) the file or folder the
// request's scope line names — the instructor's act, in the request's own words —, reads the registered files once to say
// which could not be read as text, saves the course (push) and prints one short JSON summary.
//
//   node assistant/scripts/sources_job.mjs --add    --scope-line "Scope: files private/files/Textbooks/"
//   node assistant/scripts/sources_job.mjs --remove --scope-line "Scope: files private/files/chem.pdf"
//   options: --work <folder, work> --no-pull (the folder is already pulled)
// Exit 0 = done; 2 = usage (a wrong Scope line: nothing pulled or changed); 3 = a step failed (the summary says which).
import { sourcesJobCli } from "./lib/core/sources_job.mjs";

process.exitCode = await sourcesJobCli();
