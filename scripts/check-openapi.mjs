#!/usr/bin/env node
// Fails when an OpenAPI spec in the repository would make Mintlify reject it and render
// every API playground page blank (incident 2026-12-21: response-level `"source": "base"`
// in three 403 responses invalidated openapi.json/.pt/.es).
//
// Checks:
//  1. every root openapi*.json parses, declares OpenAPI 3.x, all internal $ref resolve;
//  2. every Response Object only uses OpenAPI keys (description, headers, content, links
//     or a Reference Object `$ref`);
//  3. every playground page frontmatter `openapi: "<spec> <METHOD> <path>"` points to an
//     existing spec and operation.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

const RESPONSE_KEYS = new Set(["description", "headers", "content", "links", "$ref"]);
const HTTP_METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);
const SKIP_DIRS = new Set([".git", ".github", "node_modules", "scripts", "snippets", "images"]);

export function validateRefs(spec) {
  const problems = [];
  const resolve = (ref) => {
    let cur = spec;
    for (const raw of ref.slice(2).split("/")) {
      const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
      if (!cur || typeof cur !== "object" || !(key in cur)) return false;
      cur = cur[key];
    }
    return true;
  };
  const walk = (node, path) => {
    if (Array.isArray(node)) {
      node.forEach((value, i) => walk(value, `${path}/${i}`));
      return;
    }
    if (!node || typeof node !== "object") return;
    const ref = node.$ref;
    if (typeof ref === "string" && ref.startsWith("#/") && !resolve(ref)) {
      problems.push(`${path}: unresolved $ref ${ref}`);
    }
    for (const [key, value] of Object.entries(node)) walk(value, `${path}/${key}`);
  };
  walk(spec, "#");
  return problems;
}

export function validateResponses(spec) {
  const problems = [];
  for (const [path, item] of Object.entries(spec.paths ?? {})) {
    if (!item || typeof item !== "object") continue;
    for (const [method, operation] of Object.entries(item)) {
      if (!HTTP_METHODS.has(method.toLowerCase())) continue;
      const responses = operation?.responses;
      if (!responses || typeof responses !== "object") continue;
      for (const [status, response] of Object.entries(responses)) {
        if (!response || typeof response !== "object") continue;
        for (const key of Object.keys(response)) {
          if (!RESPONSE_KEYS.has(key)) {
            problems.push(`${method.toUpperCase()} ${path} responses.${status}: invalid response property "${key}"`);
          }
        }
      }
    }
  }
  return problems;
}

export function validateSpec(spec) {
  const problems = [];
  if (typeof spec?.openapi !== "string" || !/^3\.\d+/.test(spec.openapi)) {
    problems.push(`openapi must be 3.x, got ${JSON.stringify(spec?.openapi)}`);
  }
  problems.push(...validateRefs(spec), ...validateResponses(spec));
  return problems;
}

export function checkFrontmatterReference(value, specs) {
  const parts = String(value).trim().split(/\s+/);
  if (parts.length < 3) return [`invalid openapi frontmatter: ${JSON.stringify(value)}`];
  const [specFile, method, ...rest] = parts;
  const path = rest.join(" ");
  const spec = specs.get(specFile);
  if (!spec) return [`spec file not found: ${specFile}`];
  const item = spec.paths?.[path];
  if (!item) return [`${specFile}: path not found: ${path}`];
  if (!HTTP_METHODS.has(method.toLowerCase()) || !item[method.toLowerCase()]) {
    return [`${specFile}: operation not found: ${method} ${path}`];
  }
  return [];
}

export function parseFrontmatterOpenapi(text) {
  if (!text.startsWith("---")) return null;
  const end = text.indexOf("\n---", 3);
  if (end < 0) return null;
  const block = text.slice(3, end);
  for (const line of block.split("\n")) {
    const m = line.match(/^openapi:\s*["']?(.+?)["']?\s*$/);
    if (m) return m[1];
  }
  return null;
}

function listFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) listFiles(full, out);
    else out.push(full);
  }
  return out;
}

function main() {
  const root = process.argv[2] ?? process.cwd();
  const problems = [];
  const specs = new Map();
  for (const name of readdirSync(root).filter((n) => /^openapi.*\.json$/.test(n)).sort()) {
    try {
      const spec = JSON.parse(readFileSync(join(root, name), "utf8"));
      specs.set(name, spec);
      for (const p of validateSpec(spec)) problems.push(`${name}: ${p}`);
    } catch (err) {
      problems.push(`${name}: invalid JSON (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  if (specs.size === 0) problems.push("no openapi*.json files found");
  let pages = 0;
  for (const file of listFiles(root).filter((f) => f.endsWith(".mdx"))) {
    const ref = parseFrontmatterOpenapi(readFileSync(file, "utf8"));
    if (!ref) continue;
    pages++;
    const rel = relative(root, file).split("\\").join("/");
    for (const p of checkFrontmatterReference(ref, specs)) problems.push(`${rel}: ${p}`);
  }
  if (problems.length) {
    for (const p of problems) console.error(p);
    console.error(`openapi check failed: ${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log(`openapi check passed: ${specs.size} spec(s), ${pages} playground page(s)`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
