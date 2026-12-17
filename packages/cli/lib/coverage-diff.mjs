/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Diff coverage from a coverage report plus changed lines. Offline. Does not run tests.
 */

import { spawnSync } from 'node:child_process';
import { detectFormat } from './ingest.mjs';

const MAX_FILES = 500;
const MAX_LINES_PER_FILE = 20_000;

function normPath(value) {
  return String(value || '').replace(/\\/g, '/').replace(/^\.\//, '');
}

function ensureFileMap(map, file) {
  const key = normPath(file);
  if (!key || key.length > 500) return null;
  if (!map.has(key)) {
    if (map.size >= MAX_FILES) return null;
    map.set(key, new Map());
  }
  return key;
}

function setHit(map, file, line, hits) {
  if (!Number.isInteger(line) || line < 1 || line > 1_000_000) return;
  const key = ensureFileMap(map, file);
  if (!key) return;
  const lines = map.get(key);
  if (lines.size >= MAX_LINES_PER_FILE && !lines.has(line)) return;
  lines.set(line, Math.max(0, Number(hits) || 0));
}

/** Per-file line hits from lcov, Cobertura or JaCoCo text. */
export function parseCoverageHits(text, format = 'auto') {
  if (typeof text !== 'string' || text.includes('\0')) throw new Error('Coverage report must not contain a NUL');
  const kind = format === 'auto' ? detectFormat(text) : format;
  if (kind === 'lcov') return parseLcovHits(text);
  if (kind === 'cobertura') return parseCoberturaHits(text);
  if (kind === 'jacoco') return parseJacocoHits(text);
  throw new Error(`coverage-diff needs lcov, cobertura or jacoco (got ${kind})`);
}

function parseLcovHits(text) {
  const map = new Map();
  let file = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('SF:')) {
      file = line.slice(3).trim();
      continue;
    }
    if (line.startsWith('end_of_record')) {
      file = null;
      continue;
    }
    const da = line.match(/^DA:(\d{1,7}),(\d{1,12})$/);
    if (da && file) setHit(map, file, Number(da[1]), Number(da[2]));
  }
  if (map.size < 1) throw new Error('lcov report has no DA line hits');
  return map;
}

function parseCoberturaHits(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Cobertura report must not contain a document type or entity');
  const map = new Map();
  let file = null;
  for (const chunk of text.match(/<(?:class|source)\b[^>]*>|<\/(?:class|source)>|<line\b[^/]*\/>/g) || []) {
    const cls = chunk.match(/<(?:class|source)\b[^>]*\b(?:filename|name)="([^"]+)"/);
    if (cls) {
      file = cls[1];
      continue;
    }
    if (/<\/(?:class|source)>/.test(chunk)) {
      file = null;
      continue;
    }
    const line = chunk.match(/<line\b[^>]*\bnumber="(\d{1,7})"[^>]*\bhits="(\d{1,12})"/);
    if (line && file) setHit(map, file, Number(line[1]), Number(line[2]));
  }
  if (map.size < 1) throw new Error('Cobertura report has no line hits');
  return map;
}

function parseJacocoHits(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('JaCoCo report must not contain a document type or entity');
  const map = new Map();
  let pkg = '';
  let file = null;
  for (const chunk of text.match(/<(?:package|sourcefile)\b[^>]*>|<\/(?:package|sourcefile)>|<line\b[^/]*\/>/g) || []) {
    const pack = chunk.match(/<package\b[^>]*\bname="([^"]+)"/);
    if (pack) {
      pkg = pack[1].replace(/\./g, '/');
      continue;
    }
    if (/<\/package>/.test(chunk)) {
      pkg = '';
      continue;
    }
    const src = chunk.match(/<sourcefile\b[^>]*\bname="([^"]+)"/);
    if (src) {
      file = pkg ? `${pkg}/${src[1]}` : src[1];
      continue;
    }
    if (/<\/sourcefile>/.test(chunk)) {
      file = null;
      continue;
    }
    const line = chunk.match(/<line\b[^>]*\bnr="(\d{1,7})"[^>]*\bci="(\d{1,12})"/);
    if (line && file) setHit(map, file, Number(line[1]), Number(line[2]));
  }
  if (map.size < 1) throw new Error('JaCoCo report has no line hits');
  return map;
}

/** Changed executable lines from a unified diff (`git diff -U0`). */
export function parseUnifiedDiffLines(text) {
  if (typeof text !== 'string' || text.includes('\0')) throw new Error('Diff text must not contain a NUL');
  const changed = new Map();
  let file = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('diff --git a/') && line.includes(' b/')) {
      const mid = line.indexOf(' b/');
      if (mid > 12) file = normPath(line.slice(mid + 3));
      continue;
    }
    if (line.startsWith('+++ b/')) {
      file = normPath(line.slice(6));
      continue;
    }
    if (line.startsWith('+++ a/')) {
      file = normPath(line.slice(6));
      continue;
    }
    if (line.startsWith('@@ ') && file && file !== '/dev/null') {
      const plusAt = line.indexOf('+');
      if (plusAt < 0) continue;
      const end = line.indexOf(' ', plusAt);
      const span = line.slice(plusAt + 1, end < 0 ? line.length : end);
      const parts = span.split(',');
      const start = Number(parts[0]);
      const count = parts[1] === undefined ? 1 : Number(parts[1]);
      if (!Number.isInteger(start) || !Number.isInteger(count) || count < 0) continue;
      const key = ensureFileMap(changed, file);
      if (!key) continue;
      const lines = changed.get(key);
      for (let i = 0; i < count; i += 1) {
        const n = start + i;
        if (lines.size >= MAX_LINES_PER_FILE && !lines.has(n)) break;
        lines.set(n, 0);
      }
    }
  }
  return changed;
}

/** Changed lines from `{ "path": [1,2] }` JSON. */
export function parseChangedLinesJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`Changed-lines JSON is invalid: ${e.message}`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Changed-lines JSON must be an object of path to line arrays');
  const changed = new Map();
  for (const [file, lines] of Object.entries(data)) {
    if (!Array.isArray(lines)) throw new Error(`Changed lines for ${file} must be an array`);
    const key = ensureFileMap(changed, file);
    if (!key) continue;
    const map = changed.get(key);
    for (const raw of lines) {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1) continue;
      if (map.size >= MAX_LINES_PER_FILE && !map.has(n)) break;
      map.set(n, 0);
    }
  }
  return changed;
}

function safeBase(ref) {
  return typeof ref === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(ref) && !ref.includes('..') ? ref : null;
}

/** Unified diff text from git for a checkout. */
export function gitUnifiedDiff(root, baseRef) {
  const top = spawnSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (top.status !== 0) throw new Error('coverage-diff needs a git checkout');
  const base = safeBase(baseRef);
  const range = base ? [`${base}...HEAD`] : [];
  const res = spawnSync('git', ['-C', top.stdout.trim(), 'diff', '-U0', ...range], { encoding: 'utf8', maxBuffer: 20_000_000 });
  if (res.status !== 0) throw new Error('git diff failed for coverage-diff');
  return res.stdout || '';
}

function basenameMatch(file, hits) {
  if (hits.has(file)) return file;
  const base = file.split('/').pop();
  const matches = [...hits.keys()].filter((key) => key === base || key.endsWith(`/${base}`));
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Intersect coverage hits with changed lines.
 * Returns diffPct, uncovered file paths, and a plain failure message.
 */
export function computeDiffCoverage(hits, changed) {
  let covered = 0;
  let total = 0;
  const uncoveredFiles = [];
  const uncovered = new Map();
  for (const [file, lines] of changed) {
    const hitFile = basenameMatch(file, hits);
    if (!hitFile) continue;
    const hitLines = hits.get(hitFile);
    let fileMiss = false;
    for (const line of lines.keys()) {
      if (!hitLines.has(line)) continue;
      total += 1;
      if (hitLines.get(line) > 0) covered += 1;
      else {
        fileMiss = true;
        const list = uncovered.get(file) || [];
        if (list.length < 20) list.push(line);
        uncovered.set(file, list);
      }
    }
    if (fileMiss) uncoveredFiles.push(file);
  }
  const diffPct = total === 0 ? 100 : Math.round((covered / total) * 10000) / 100;
  const files = uncoveredFiles.slice(0, 40);
  const message = total === 0
    ? 'No changed executable lines overlapped the coverage report.'
    : `Diff coverage ${diffPct}% on ${covered}/${total} changed line(s).${files.length ? ` Files to fix: ${files.join(', ')}.` : ''}`;
  return { diffPct, covered, total, uncoveredFiles: files, message };
}

/** Full offline result for the CLI. */
export function coverageDiffReport({ reportText, format = 'auto', changed, threshold = null }) {
  const hits = parseCoverageHits(reportText, format);
  const result = computeDiffCoverage(hits, changed);
  const floor = typeof threshold === 'number' && Number.isFinite(threshold) ? threshold : null;
  const below = floor !== null && result.diffPct < floor;
  return {
    ...result,
    threshold: floor,
    below,
    format: format === 'auto' ? detectFormat(reportText) : format,
    note: 'Diff coverage is computed from the report and the changed-line list. The test runner was not executed.'
  };
}
