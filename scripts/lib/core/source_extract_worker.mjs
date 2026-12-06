#!/usr/bin/env node
// The text of registered sources, read in a child process so the gate (which is synchronous) can pin them
// (registered_corpus.mjs; req.sources.anchor). Reads a JSON list [{ file, out }] on stdin; writes each text to `out`.txt and
// what was read to `out`.json ({ ok, format, via, words, pages } or { ok: false, format, reason }). Prints nothing else.
import fs from "node:fs";
import { sourceText } from "./source_text.mjs";

let input = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) input += chunk;
for (const { file, out } of JSON.parse(input || "[]")) {
  const r = await sourceText(file);
  if (r.ok) { fs.writeFileSync(`${out}.txt`, r.text); delete r.text; }
  fs.writeFileSync(`${out}.json`, JSON.stringify(r) + "\n");
}
