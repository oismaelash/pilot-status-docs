import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateSpec,
  validateResponses,
  checkFrontmatterReference,
  parseFrontmatterOpenapi,
} from "./check-openapi.mjs";

const minimal = () => ({
  openapi: "3.1.0",
  paths: {
    "/v1/ok": {
      post: {
        responses: { 200: { description: "ok", content: {} } },
      },
    },
  },
});

test("accepts a valid response object", () => {
  assert.deepEqual(validateSpec(minimal()), []);
});

test("rejects a response-level property that is not part of the Response Object (source)", () => {
  const spec = minimal();
  spec.paths["/v1/ok"].post.responses[403] = { source: "base", description: "denied" };
  assert.deepEqual(validateResponses(spec), [
    'POST /v1/ok responses.403: invalid response property "source"',
  ]);
  assert.equal(validateSpec(spec).length, 1);
});

test("rejects unresolved internal refs and non-3.x specs", () => {
  const spec = minimal();
  spec.components = { schemas: { A: { $ref: "#/components/schemas/Missing" } } };
  spec.openapi = "2.0";
  const problems = validateSpec(spec);
  assert.ok(problems.some((p) => p.includes("unresolved $ref #/components/schemas/Missing")));
  assert.ok(problems.some((p) => p.startsWith("openapi must be 3.x")));
});

test("frontmatter reference must resolve to a real spec operation", () => {
  const specs = new Map([["openapi.json", minimal()]]);
  assert.deepEqual(checkFrontmatterReference("openapi.json POST /v1/ok", specs), []);
  assert.deepEqual(checkFrontmatterReference("openapi.json GET /v1/ok", specs), [
    "openapi.json: operation not found: GET /v1/ok",
  ]);
  assert.deepEqual(checkFrontmatterReference("openapi.json POST /v1/other", specs), [
    "openapi.json: path not found: /v1/other",
  ]);
  assert.deepEqual(checkFrontmatterReference("missing.json POST /v1/ok", specs), [
    "spec file not found: missing.json",
  ]);
});

test("parses openapi frontmatter with quotes and ignores pages without it", () => {
  assert.equal(
    parseFrontmatterOpenapi('---\ntitle: "X"\nopenapi: "openapi.json POST /v1/ok"\n---\nbody'),
    "openapi.json POST /v1/ok"
  );
  assert.equal(parseFrontmatterOpenapi('---\ntitle: "X"\n---\nbody'), null);
});
