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

// ---- a run's progress lines, within Alembic's limits (v1.3.0; owner 2026-12-02: one command per check) -----------------
// Alembic takes at most 12 progress lines a minute and 500 a job. A one-command check says each phase and each chapter, which
// can come faster than that: lines are sent at most one every `gapMs` (default 5.5 s); a line that comes sooner waits, and
// lines that wait together are sent as one ("a; b; c", the newest kept when they do not fit in 200 characters). At most
// `max` lines a run (default 400: the job's own agent keeps room for its own). `end()` sends what still waits.
export const PROGRESS_GAP_MS = 5500;
export const PROGRESS_RUN_MAX = 400;
const joinNewest = (lines) => {
  let out = "";
  for (let i = lines.length - 1; i >= 0; i--) { const next = out ? `${lines[i]}; ${out}` : lines[i]; if (next.length > PROGRESS_MAX) break; out = next; }
  return out || lines.at(-1).slice(0, PROGRESS_MAX);
};
/** A progress sender for one run: { say(text), sayNow(text) (a promise), end() (a promise), sent() }. `send` is the one-line sender (tests). */
export function progressLines({ env = process.env, gapMs = PROGRESS_GAP_MS, max = PROGRESS_RUN_MAX, send = (t) => progress(t, { env }), now = () => Date.now() } = {}) {
  let last = -Infinity, pending = [], sent = 0, timer = null;
  const flush = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!pending.length) return;
    const text = joinNewest(pending); pending = [];
    if (sent >= max) return;
    last = now(); sent++;
    try { send(text); } catch { /* a progress line is never needed */ }
  };
  return {
    say(text) {
      const line = oneLine(text);
      if (!line || env.COURSEWERK_PROGRESS === "off") return;
      pending.push(line);
      const wait = last + gapMs - now();
      if (wait <= 0) flush();
      else if (!timer) { timer = setTimeout(flush, wait); timer.unref?.(); }
    },
    /** Send this line as soon as the limit allows, waiting for it (before a long step that runs without a pause, whose
     *  line would otherwise wait for the step to end). */
    async sayNow(text) {
      const line = oneLine(text);
      if (!line || env.COURSEWERK_PROGRESS === "off") return;
      pending.push(line);
      if (timer) { clearTimeout(timer); timer = null; }
      const wait = last + gapMs - now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      flush();
    },
    async end() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (!pending.length) return;
      const wait = last + gapMs - now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      flush();
    },
    sent: () => sent,
  };
}
