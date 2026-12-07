#!/usr/bin/env node
// Fails when a tracked .mdx or .json file contains an unresolved git merge
// conflict. `<<<<<<<` and `>>>>>>>` at line start always count; `=======` counts
// only inside an open conflict block, because a line of seven `=` can also be
// a legitimate Markdown setext heading underline.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export function findConflictMarkers(text) {
  const hits = [];
  let open = false;
  text.split("\n").forEach((line, i) => {
    if (/^<{7}(\s|$)/.test(line)) { open = true; hits.push(i + 1); }
    else if (/^>{7}(\s|$)/.test(line)) { open = false; hits.push(i + 1); }
    else if (open && /^={7}\s*$/.test(line)) hits.push(i + 1);
  });
  return hits;
}

function main() {
  const files = execFileSync("git", ["ls-files", "*.mdx", "*.json"], { encoding: "utf8" })
    .split("\n").filter(Boolean);
  let bad = 0;
  for (const f of files) {
    for (const line of findConflictMarkers(readFileSync(f, "utf8"))) {
      console.error(`${f}:${line}: unresolved merge conflict marker`);
      bad++;
    }
  }
  if (bad) { console.error(`conflict marker check failed: ${bad} marker(s)`); process.exit(1); }
  console.log(`conflict marker check passed: ${files.length} files`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
