// MS15 — Organization and quick quality (owner 2026-11-29; design §2.4 A.2, §2.5 A.3; req.light.organization,
// req.light.quality). Deterministic notes for the agent, never a hold: every study-guide `##` section carries an FC-02
// block id (the slides cite them; scripts/block_ids.mjs --mint adds the missing ones), an asset a chapter shows sits in its
// folder, and no page that would publish is empty, holds placeholder text, or still holds a starter section unchanged.
import { base } from "./_shared.mjs";
import { organizationDrafts, qualityDrafts } from "../lib/core/light_checks.mjs";

export default {
  manifest: base({ name: "ms15-quick-quality", serves: ["Control"], checkpoints: ["V2", "V8"], reads: ["deliverables", "assets"], cost: "per page", profiles: ["public", "private"], mayBlock: false,
    emits: [
      { kind: "org-block-id-missing", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "org-block-id-duplicate", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "org-asset-place", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "q-empty-page", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "q-placeholder", statusClass: "question", evidenceType: "judgment", route: "agent" },
      { kind: "q-starter-unchanged", statusClass: "question", evidenceType: "judgment", route: "agent" },
    ] }),
  run: (s) => [...organizationDrafts(s), ...qualityDrafts(s)],
};
