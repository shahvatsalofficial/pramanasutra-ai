/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Static JS/TS import graph for --changed impact. Regex parse only.
 * Never runs tests.
 */

import fs from 'node:fs';
import path from 'node:path';
import { readRegular } from './evidence.mjs';

const JS_EXT = /\.(?:[cm]?[jt]sx?)$/i;
const IMPORT_RE = /(?:(?:import|export)\s+(?:[^'"\n]*?\s+from\s+)?|require\s*\(\s*)['"]([^'"]+)['"]/g;
const MAX_SOURCE = 2_000_000;
const TEST_PATH = /(?:^|\/)(?:tests?|__tests__|specs?|e2e)(?:\/|$)|(?:\.test\.|\.spec\.|_test\.(?:go|py|rb|dart|exs?)|_spec\.rb$|(?:^|\/)test_[^/]*\.py$)/i;
const TEST_NAME = /[a-z0-9](?:Tests?|Spec|IT)\.(?:java|kt|cs|swift|scala|php|dart)$/;

function isTestFile(rel) {
  return TEST_PATH.test(rel) || TEST_NAME.test(rel);
}

function resolveImport(fromRel, spec) {
  if (!spec.startsWith('.') && !spec.startsWith('/')) return null;
  const fromDir = path.posix.dirname(fromRel);
  let joined = path.posix.normalize(path.posix.join(fromDir === '.' ? '' : fromDir, spec)).replace(/^\.\//, '');
  if (joined.startsWith('../') || joined === '..') return null;
  return joined.replace(/^\/+/, '');
}

function candidateFiles(base, entriesSet) {
  const out = [];
  if (entriesSet.has(base)) out.push(base);
  for (const ext of ['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.mts', '.cts']) {
    if (entriesSet.has(base + ext)) out.push(base + ext);
  }
  for (const ext of ['/index.js', '/index.mjs', '/index.ts', '/index.tsx']) {
    if (entriesSet.has(base + ext)) out.push(base + ext);
  }
  return out;
}

function parseImports(text) {
  const specs = [];
  IMPORT_RE.lastIndex = 0;
  let match;
  while ((match = IMPORT_RE.exec(text))) specs.push(match[1]);
  return specs;
}

/** Build importer ← imports map for JS/TS files present in the inventory. */
export function buildImportGraph(root, entries) {
  const entriesSet = new Set(entries);
  const importsOf = new Map();
  const importersOf = new Map();
  for (const rel of entries) {
    if (!JS_EXT.test(rel)) continue;
    let text;
    try {
      const buf = readRegular(path.join(root, ...rel.split('/')), MAX_SOURCE);
      if (buf.includes(0)) continue;
      text = buf.toString('utf8');
    } catch {
      continue;
    }
    const targets = new Set();
    for (const spec of parseImports(text)) {
      const resolved = resolveImport(rel, spec);
      if (!resolved) continue;
      for (const hit of candidateFiles(resolved, entriesSet)) targets.add(hit);
    }
    importsOf.set(rel, [...targets]);
    for (const target of targets) {
      const list = importersOf.get(target) || [];
      list.push(rel);
      importersOf.set(target, list);
    }
  }
  return { importsOf, importersOf };
}

function sameStemTests(sourceRel, entries) {
  const base = sourceRel.split('/').pop().replace(/\.[^.]+$/, '');
  if (base.length < 1 || base.length > 80) return [];
  return entries.filter((item) =>
    item.endsWith(`/${base}.test.js`) || item.endsWith(`/${base}.spec.js`) ||
    item.endsWith(`/${base}.test.ts`) || item.endsWith(`/${base}.spec.ts`) ||
    item.endsWith(`/${base}.test.mjs`) || item.endsWith(`/${base}_test.py`) ||
    item === `${base}.test.js` || item === `test_${base}.py`);
}

/** Walk importers from a changed source until test files are reached (no stem fallback). */
function graphTestsFor(sourceRel, importersOf) {
  const tests = new Set();
  const seen = new Set();
  const queue = [sourceRel];
  while (queue.length) {
    const current = queue.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    for (const importer of importersOf.get(current) || []) {
      if (isTestFile(importer)) tests.add(importer);
      else if (!seen.has(importer)) queue.push(importer);
    }
  }
  return [...tests].sort();
}

/**
 * Map changed JS/TS sources to affected tests.
 * Same-stem matching is the fallback when the import graph finds none.
 */
export function computeChangeImpact(root, changedFiles, entries) {
  if (!Array.isArray(changedFiles)) {
    return { changedFiles: null, affectedTests: [], byFile: {}, method: 'none', suggestedCommand: null, note: 'No changed-file list was available.' };
  }
  const { importersOf } = buildImportGraph(root, entries);
  const byFile = {};
  const affected = new Set();
  const source = /\.(?:[cm]?[jt]sx?|py|go)$/i;
  for (const rel of changedFiles) {
    if (!source.test(rel) || isTestFile(rel)) continue;
    let tests = [];
    let method = 'none';
    if (JS_EXT.test(rel)) {
      tests = graphTestsFor(rel, importersOf);
      if (tests.length) method = 'import-graph';
      else {
        tests = sameStemTests(rel, entries);
        if (tests.length) method = 'same-stem';
      }
    } else {
      tests = sameStemTests(rel, entries);
      if (tests.length) method = 'same-stem';
    }
    byFile[rel] = { tests, method };
    for (const t of tests) affected.add(t);
  }
  const affectedTests = [...affected].sort();
  const suggestedCommand = affectedTests.length
    ? `node --test ${affectedTests.map((t) => JSON.stringify(t)).join(' ')}`
    : null;
  return {
    changedFiles,
    affectedTests,
    byFile,
    method: 'import-graph-with-same-stem-fallback',
    suggestedCommand,
    note: 'Suggested command is not executed. Import edges are static regex matches, not a bundler resolve.'
  };
}

/** True when a changed source has no matching test via graph or same-stem. */
export function sourcesWithoutTests(impact) {
  if (!impact || !impact.byFile) return [];
  return Object.entries(impact.byFile).filter(([, info]) => !info.tests.length).map(([rel]) => rel);
}

export function writeImpactJson(outDir, impact) {
  if (!outDir || !impact) return null;
  const target = path.resolve(outDir);
  fs.mkdirSync(target, { recursive: true });
  const file = path.join(target, 'impact.json');
  fs.writeFileSync(file, JSON.stringify(impact, null, 2) + '\n', 'utf8');
  return file;
}
