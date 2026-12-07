import { test } from "node:test";
import assert from "node:assert/strict";
import { findConflictMarkers } from "./check-conflict-markers.mjs";

test("flags a full conflict block", () => {
  const t = "a\n<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> branch\nb";
  assert.deepEqual(findConflictMarkers(t), [2, 4, 6]);
});

test("ignores a setext heading underline outside a conflict", () => {
  assert.deepEqual(findConflictMarkers("Title\n=======\ntext"), []);
});

test("flags a lone start or end marker", () => {
  assert.deepEqual(findConflictMarkers("<<<<<<< HEAD\nx"), [1]);
  assert.deepEqual(findConflictMarkers("x\n>>>>>>> abc"), [2]);
});

test("ignores markers that are not at line start or are longer", () => {
  assert.deepEqual(findConflictMarkers("text <<<<<<< HEAD\n<<<<<<<< x"), []);
});
