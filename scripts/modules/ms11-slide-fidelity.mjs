// MS11 — Slides mirror the study guide (owner 2026-11-29; design §3.3–§3.4; req.slides.fidelity, req.slides.provenance).
// Every graphic unit on a content slide (formula, equation, \ce{}, SMILES, figure, table) appears in the study-guide
// blocks its `<!-- from: blk-… -->` line cites; a mismatch is a defect routed to the agent (recopy it from the source),
// named with the slide and the nearest source formula. A cited id that resolves to nothing is a defect. A deck whose
// content slides cite nothing is noted once (the agent adds the lines); its slides are still compared with the chapter's
// whole study guide, and a mismatch there is a note, not a defect, since no block was named. Numbers in bullets that the
// sources do not hold are notes (condensing may round). Deterministic; re-runs in milliseconds.
import { base, recheckByRerun } from "./_shared.mjs";
import { documentEntries } from "../lib/core/units_index.mjs";
import { guideOfDeck, resolveDeck } from "../lib/core/slide_provenance.mjs";
import { compareSlide } from "../lib/core/fidelity.mjs";

const KIND = { math: "slide-formula-unsourced", smiles: "slide-smiles-unsourced", figure: "slide-figure-unsourced", table: "slide-table-unsourced" };
const WHAT = { math: "formula", smiles: "SMILES string", figure: "figure", table: "table" };
export const decksOf = (s) => s.paths.filter((p) => /^slides\/.+\.md$/.test(p) && /carrier:\s*slides/.test(String(s.text(p) || "").slice(0, 600))).sort();

function run(s) {
  const out = [], declared = new Set(documentEntries(s).map((d) => d.source));
  for (const deck of decksOf(s)) {
    const guide = guideOfDeck(deck), guideText = guide ? s.text(guide) : null;
    const missing = [];
    for (const r of resolveDeck(deck, (rel) => s.text(rel), declared)) {
      const sl = r.slide;
      if (sl.framing || !sl.content.replace(/^##[^\n]*\n?/, "").trim()) continue;
      const at = { file: deck, slide: sl.n, line: sl.line };
      if (!sl.from) {
        missing.push(sl.n);
        if (guideText != null) for (const m of compareSlide(sl.content, deck, [{ text: guideText, rel: guide }]).mismatches)
          out.push({ kind: "slide-graphic-unmatched", units: [], evidence: { type: "judgment", ...at, graphic: m.kind, span: m.span, ...(m.nearest ? { nearest: m.nearest.text } : {}),
            note: `slide ${sl.n} of ${deck} has the ${WHAT[m.kind]} ${m.span}, which ${guide} does not hold${m.nearest ? ` (nearest: ${m.nearest.text})` : ""}: copy it from the study guide, and add the slide's <!-- from: blk-… --> line` } });
        continue;
      }
      for (const d of r.dangling) out.push({ kind: "slide-provenance-dangling", units: [], evidence: { type: "rule", rule: "a slide's from: line names block ids its study guide (or a declared document) holds", ...at, token: d.token, why: d.why } });
      if (!r.sources.length) continue;
      const cmp = compareSlide(sl.content, deck, r.sources.map((x) => ({ text: x.text, rel: x.doc, id: x.id })));
      for (const m of cmp.mismatches) out.push({ kind: KIND[m.kind], units: [], evidence: { type: "computation", rule: "a slide copies its graphic units verbatim from the blocks it cites", ...at, span: m.span,
        cites: r.sources.map((x) => x.id), ...(m.nearest ? { nearest: { id: m.nearest.id, text: m.nearest.text } } : {}),
        note: `slide ${sl.n} has ${m.span}${m.nearest ? `; ${m.nearest.id || "the source"} has ${m.nearest.text}` : `; the blocks it cites (${r.sources.map((x) => x.id).join(", ")}) hold no such ${WHAT[m.kind]}`}` } });
      if (cmp.numbers.length) out.push({ kind: "slide-number-unsourced", units: [], evidence: { type: "judgment", ...at, numbers: cmp.numbers.map((n) => n.text),
        note: `slide ${sl.n} of ${deck} gives ${cmp.numbers.map((n) => n.text).join(", ")}, which the blocks it cites do not hold: check it against them (condensing may have rounded it)` } });
    }
    if (missing.length) out.push({ kind: "slide-provenance-missing", units: [], evidence: { type: "judgment", file: deck, slides: missing,
      note: `${missing.length} content slide(s) of ${deck} name no source blocks (slides ${missing.slice(0, 20).join(", ")}${missing.length > 20 ? ", …" : ""}): add a <!-- from: blk-… --> line after each slide's marker (the study guide's sections need block ids: node scripts/block_ids.mjs --mint). Until then they owe their own evidence and reviews` } });
  }
  return out;
}

export default {
  manifest: base({ name: "ms11-slide-fidelity", serves: ["Coherence", "Confidence"], checkpoints: ["V2", "V8"], reads: ["deliverables"], cost: "per slide", profiles: ["public", "private"],
    emits: [
      { kind: "slide-formula-unsourced", statusClass: "defect", evidenceType: "computation", route: "agent" },
      { kind: "slide-smiles-unsourced", statusClass: "defect", evidenceType: "computation", route: "agent" },
      { kind: "slide-figure-unsourced", statusClass: "defect", evidenceType: "computation", route: "agent" },
      { kind: "slide-table-unsourced", statusClass: "defect", evidenceType: "computation", route: "agent" },
      { kind: "slide-provenance-dangling", statusClass: "defect", evidenceType: "rule", route: "agent" },
      { kind: "slide-provenance-missing", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "slide-graphic-unmatched", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "slide-number-unsourced", statusClass: "question", evidenceType: "judgment", route: "agent" },
    ] }),
  run, recheck: recheckByRerun(run),
};
