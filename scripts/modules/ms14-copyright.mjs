// MS14 — Copyright, by positive provenance (owner 2026-11-29; design §2.3 A.1, rules R1–R6; req.light.copyright). Every
// borrowed thing a page that would publish shows names its source and licence, or is marked original: a figure (a cleared
// provenance record, or its description in the workspace with a credit and licence "original", or a licence with its
// source), a plot's data, media loaded from elsewhere, a quotation (attributed in place; at most 150 words unless a
// licence is named), an adapted source, and ATTRIBUTION.md as generated. Every finding is a QUESTION — a warning, never a
// gate (owner 2026-11-29): the instructor answers each in the digest (I made it / Here is the source / Remove it / Later),
// and nothing holds Publish on it. It runs at both check levels and for every licence and profile (Q4).
import { base } from "./_shared.mjs";
import { copyrightDrafts } from "../lib/core/light_checks.mjs";

export default {
  manifest: base({ name: "ms14-copyright", serves: ["Confidence"], checkpoints: ["V2", "V8"], reads: ["deliverables", "assets", "sources", "manifest"], cost: "per page and asset", profiles: ["public", "private"], mayBlock: false,
    emits: [
      { kind: "rights-asset-unrecorded", statusClass: "question", evidenceType: "judgment", route: "digest" },
      { kind: "rights-plot-data-unrecorded", statusClass: "question", evidenceType: "judgment", route: "digest" },
      { kind: "rights-quote-unattributed", statusClass: "question", evidenceType: "judgment", route: "digest" },
      { kind: "rights-quote-long", statusClass: "question", evidenceType: "judgment", route: "digest" },
      { kind: "rights-source-unrecorded", statusClass: "question", evidenceType: "judgment", route: "digest" },
      { kind: "rights-remote-media", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "rights-asset-conflict", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "rights-attribution-stale", statusClass: "question", evidenceType: "judgment", route: "agent" },
    ] }),
  run: (s) => copyrightDrafts(s),
};
