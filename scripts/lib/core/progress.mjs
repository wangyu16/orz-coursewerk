// One plain progress line for the person watching an Alembic job (owner 2026-12-01: a whole-course quick check reports each
// chapter as done). In a job the sandbox's `alembic` helper carries it: `alembic progress "<text>"` (one short line in the list
// the person watches), or, on an Alembic without that command, `alembic event progress "<text>"`. Anywhere else (no helper,
// a local run) nothing is sent. A progress line is never needed: any failure is silent, and the check goes on.
//   COURSEWERK_PROGRESS=off   send nothing
//   COURSEWERK_ALEMBIC        the helper to call (default: alembic on the PATH; tests point it at a stub)
import { spawnSync } from "node:child_process";

export const PROGRESS_MAX = 200;
const oneLine = (t) => String(t ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, PROGRESS_MAX);

/** Send one progress line. Returns { sent, via } (via: "progress" or "event progress"), or { sent: false, why }. */
export function progress(text, { env = process.env } = {}) {
  const line = oneLine(text);
  if (!line || env.COURSEWERK_PROGRESS === "off") return { sent: false, why: "off" };
  const helper = env.COURSEWERK_ALEMBIC || "alembic";
  for (const args of [["progress", line], ["event", "progress", line]]) {
    let r; try { r = spawnSync(helper, args, { encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "pipe"], env }); } catch (e) { return { sent: false, why: e.message }; }
    if (r.error?.code === "ENOENT") return { sent: false, why: "no alembic helper here" };
    // an Alembic whose helper does not know the command prints its usage and exits 2: try the next form
    if (r.status === 0 && !/^usage: alembic/m.test(r.stdout || "")) return { sent: true, via: args.slice(0, -1).join(" ") };
  }
  return { sent: false, why: "the helper took neither form" };
}
