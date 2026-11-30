// The slide style limits (owner 2026-11-29, Q10; design §3.6; req.slides.style): the shipped defaults in
// skills/courseguide-standards/slide-style.json, and a course's own values in private/coursewerk/coursewerk.json
// "slideStyle", set by the instructor in their words (`coursewerk.mjs slide-style`, a logged steering act). The style
// check is advisory only (ms12-slide-style emits questions routed to the agent), so a course value never weakens what
// holds Publish; it is still the instructor's to set, and logged, so every value has its origin.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appendLogRecord } from "../records/log.mjs";
import { readConfig, writeConfig } from "../records/config.mjs";
import { hasVisibleWords } from "../records/words.mjs";

export const SLIDE_STYLE_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "skills", "courseguide-standards", "slide-style.json");
/** The shipped defaults (numbers only, and the capacity table). */
export function defaultSlideStyle() {
  const d = JSON.parse(fs.readFileSync(SLIDE_STYLE_FILE, "utf8"));
  const { schemaVersion, description, ...rest } = d;
  return rest;
}
const NUMERIC = (k) => k !== "capacity";
/** The limits a course checks with: the defaults, then the course's own numeric values (unknown keys are ignored). */
export function mergeSlideStyle(defaults, course) {
  const out = { ...defaults, capacity: { ...(defaults.capacity || {}) } };
  for (const [k, v] of Object.entries(course && typeof course === "object" ? course : {})) {
    if (k === "capacity" && v && typeof v === "object") { for (const [c, n] of Object.entries(v)) if (c in out.capacity && Number.isFinite(n) && n > 0) out.capacity[c] = n; continue; }
    if (NUMERIC(k) && k in defaults && Number.isFinite(v) && v > 0) out[k] = v;
  }
  return out;
}
/** The course's limits: { style, course } (course: its own values as set). */
export function slideStyleOf(root) {
  let course = {}; try { course = readConfig(root).slideStyle || {}; } catch { course = {}; }
  return { style: mergeSlideStyle(defaultSlideStyle(), course), course };
}

/** Parse "k=v,k2=v2" (capacity.<box>=n allowed) against the defaults. Throws on an unknown key or a bad value. */
export function parseStyleSet(spec, defaults = defaultSlideStyle()) {
  const out = {};
  for (const part of String(spec || "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const m = /^([A-Za-z.]+)\s*=\s*([0-9.]+)$/.exec(part);
    if (!m) throw new Error(`"${part}" is not key=number`);
    const n = Number(m[2]);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`${m[1]}: a positive number`);
    if (m[1].startsWith("capacity.")) {
      const box = m[1].slice("capacity.".length);
      if (!(box in (defaults.capacity || {}))) throw new Error(`unknown capacity box ${box} (${Object.keys(defaults.capacity || {}).join(", ")})`);
      (out.capacity ||= {})[box] = n;
    } else if (m[1] in defaults && NUMERIC(m[1])) out[m[1]] = n;
    else throw new Error(`unknown slide style key ${m[1]} (${Object.keys(defaults).filter(NUMERIC).join(", ")}, capacity.<box>)`);
  }
  if (!Object.keys(out).length) throw new Error("name at least one key=value");
  return out;
}

/** The instructor sets the course's slide style values (logged; the file mirrors them). */
export function setSlideStyle(root, { set, instructorWords }, party) {
  if (party?.role !== "instructor") throw new Error("the slide style is the instructor's setting");
  if (!hasVisibleWords(instructorWords)) throw new Error("setting the slide style quotes the instructor's words");
  const values = parseStyleSet(set);
  const config = readConfig(root), prev = config.slideStyle || {};
  const next = { ...prev, ...values, ...(values.capacity ? { capacity: { ...(prev.capacity || {}), ...values.capacity } } : {}) };
  const r = appendLogRecord(root, { type: "steering", party, payload: { event: "slide-style", values, instructorWords } });
  writeConfig(root, { ...config, slideStyle: next });
  return { seq: r.seq, style: mergeSlideStyle(defaultSlideStyle(), next) };
}
