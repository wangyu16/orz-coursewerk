// MS12 — The slide style check (owner 2026-11-29; design §3.6; req.slides.style). Twelve advisory rules on how a content
// slide is built, from orz-slides' layout grammar and its capacity table; the limits are the course's (shipped defaults in
// skills/courseguide-standards/slide-style.json, the instructor's own values in coursewerk.json "slideStyle"). Advisory:
// one note per slide for the agent, never a hold.
import { base } from "./_shared.mjs";
import { defaultSlideStyle, mergeSlideStyle } from "../lib/core/slide_style.mjs";
import { deckStyle } from "../lib/core/slide_style_rules.mjs";
import { decksOf } from "./ms11-slide-fidelity.mjs";

function run(s) {
  const style = mergeSlideStyle(defaultSlideStyle(), s.json("private/coursewerk/coursewerk.json")?.slideStyle);
  const out = [];
  for (const deck of decksOf(s)) {
    const r = deckStyle(s.text(deck), style);
    for (const sl of r.slides) out.push({ kind: "slide-style", units: [], evidence: { type: "judgment", file: deck, slide: sl.n, line: sl.line, codes: sl.codes.map((c) => c.code),
      note: `slide ${sl.n} of ${deck} (“${String(sl.title).slice(0, 60)}”): ${sl.codes.map((c) => c.detail).join("; ")}` } });
    if (r.monotone) out.push({ kind: "slide-style-deck", units: [], evidence: { type: "judgment", file: deck, codes: ["style-monotone"], share: r.monotone.share,
      note: `${r.monotone.single} of the ${r.monotone.content} content slides of ${deck} use the single box: vary the layouts (main-side for a graphic with text, 2col for a comparison, quad for four parallel items)` } });
  }
  return out;
}

export default {
  manifest: base({ name: "ms12-slide-style", serves: ["Control"], checkpoints: ["V2", "V8"], reads: ["deliverables", "steering"], cost: "per slide", profiles: ["public", "private"], mayBlock: false,
    emits: [
      { kind: "slide-style", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "slide-style-deck", statusClass: "question", evidenceType: "judgment", route: "agent" },
    ] }),
  run,
};
