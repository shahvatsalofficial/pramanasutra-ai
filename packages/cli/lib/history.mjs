/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Opt-in run history. `--history` writes one small summary per run to
 * <project>/.pramanasutra/history/runs/. Nothing leaves the machine.
 * Old runs are pruned so the folder cannot grow without bound.
 */

import fs from 'node:fs';
import path from 'node:path';
import { readRegular } from './evidence.mjs';

export const RUN_DIR = ['.pramanasutra', 'history', 'runs'];
const MAX_RUN_BYTES = 256_000;
const MAX_FINDINGS = 500;
const NAME = /^\d{8}T\d{6}(?:\d{3})?Z-(?:[0-9a-f]{7,40}|nogit)\.json$/;
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];

function stamp(date) { return date.toISOString().replace(/[-:]/g, '').replace('.', ''); }

/** Builds the small summary that is stored for one run. */
export function summarizeRun(report, now = new Date()) {
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, report.findings.filter((f) => f.severity === s).length]));
  const ev = report.evidence || null;
  const run = {
    schemaVersion: '1.0.0',
    kind: 'run-history',
    recordedAt: now.toISOString(),
    commit: (report.inventory && report.inventory.head) || null,
    toolVersion: report.toolVersion || null,
    decision: report.releaseGate ? report.releaseGate.decision : null,
    evidenceState: report.releaseGate ? report.releaseGate.evidenceState : null,
    counts,
    files: report.inventory ? report.inventory.fileCount : 0,
    testFiles: report.inventory ? report.inventory.testFiles.length : 0,
    evidence: ev ? { passed: ev.passed, failed: ev.failed, skipped: ev.skipped ?? 0, executedAt: ev.executedAt, coverageLines: ev.coverage && typeof ev.coverage.linesPct === 'number' ? ev.coverage.linesPct : null } : null,
    findings: report.findings.slice(0, MAX_FINDINGS).map((f) => ({ id: f.id, ruleId: f.ruleId, severity: f.severity, path: f.evidence.path, line: f.evidence.line || null })),
    findingsTruncated: report.findings.length > MAX_FINDINGS
  };
  return run;
}

function refuseSymlinks(root) {
  let current = root;
  for (const part of RUN_DIR) {
    current = path.join(current, part);
    try { if (fs.lstatSync(current).isSymbolicLink()) throw new Error(`History folder ${path.relative(root, current)} is a symlink. Refusing to write through it.`); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
}

/** Writes one run file and prunes the oldest beyond `keep`. Returns the file path. */
export function recordRun(root, report, { now = new Date(), keep = 50 } = {}) {
  refuseSymlinks(root);
  const run = summarizeRun(report, now);
  let text = `${JSON.stringify(run, null, 1)}\n`;
  if (Buffer.byteLength(text) > MAX_RUN_BYTES) {
    run.findings = run.findings.slice(0, 100);
    run.findingsTruncated = true;
    text = `${JSON.stringify(run)}\n`;
  }
  const dir = path.join(root, ...RUN_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const sha = run.commit && /^[0-9a-f]{7,40}$/.test(run.commit) ? run.commit.slice(0, 12) : 'nogit';
  let file = null;
  for (let n = 0; n < 50; n++) {
    const candidate = path.join(dir, `${stamp(new Date(now.getTime() + n))}-${sha}.json`);
    try { fs.writeFileSync(candidate, text, { flag: 'wx' }); file = candidate; break; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  if (!file) throw new Error('Could not write a unique history file.');
  const names = fs.readdirSync(dir).filter((name) => NAME.test(name)).sort();
  for (const old of names.slice(0, Math.max(0, names.length - keep))) fs.rmSync(path.join(dir, old), { force: true });
  return file;
}

/** Reads stored runs, oldest first. A damaged file is skipped, never trusted. */
export function listRuns(root, limit = 50) {
  const dir = path.join(root, ...RUN_DIR);
  let names;
  try { names = fs.readdirSync(dir).filter((name) => NAME.test(name)).sort().slice(-limit); }
  catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []; throw e; }
  const runs = [];
  for (const name of names) {
    try {
      const doc = JSON.parse(readRegular(path.join(dir, name), MAX_RUN_BYTES, 'run file must be a regular file', 'run file is too large').toString('utf8'));
      if (doc && doc.kind === 'run-history' && doc.schemaVersion === '1.0.0' && Array.isArray(doc.findings)) runs.push({ name, ...doc });
    } catch { /* a damaged run file is skipped */ }
  }
  return runs;
}

export function readRunFile(file) {
  const doc = JSON.parse(readRegular(file, MAX_RUN_BYTES, 'run file must be a regular file (not a symlink)', 'run file is too large').toString('utf8'));
  if (!doc || doc.kind !== 'run-history' || doc.schemaVersion !== '1.0.0' || !Array.isArray(doc.findings)) throw new Error('Not a PramanaSutra run-history file');
  return doc;
}

/** New and fixed findings between two runs, plus decision and evidence movement. */
export function compareRuns(older, newer) {
  const before = new Map(older.findings.map((f) => [f.id, f]));
  const after = new Map(newer.findings.map((f) => [f.id, f]));
  const added = [...after.values()].filter((f) => !before.has(f.id));
  const fixed = [...before.values()].filter((f) => !after.has(f.id));
  const delta = (a, b) => (typeof a === 'number' && typeof b === 'number' ? b - a : null);
  return {
    from: older.recordedAt,
    to: newer.recordedAt,
    decision: { from: older.decision, to: newer.decision, changed: older.decision !== newer.decision },
    added,
    fixed,
    counts: Object.fromEntries(SEVERITIES.map((s) => [s, { from: older.counts[s] || 0, to: newer.counts[s] || 0 }])),
    tests: { passed: delta(older.evidence && older.evidence.passed, newer.evidence && newer.evidence.passed), failed: delta(older.evidence && older.evidence.failed, newer.evidence && newer.evidence.failed), skipped: delta(older.evidence && older.evidence.skipped, newer.evidence && newer.evidence.skipped) },
    coverageLines: delta(older.evidence && older.evidence.coverageLines, newer.evidence && newer.evidence.coverageLines)
  };
}

export function compareText(diff) {
  const lines = [`Compared ${diff.from} with ${diff.to}.`, `Decision: ${diff.decision.from || 'n/a'} -> ${diff.decision.to || 'n/a'}${diff.decision.changed ? ' (changed)' : ''}.`, `New findings: ${diff.added.length}. Fixed findings: ${diff.fixed.length}.`];
  for (const f of diff.added.slice(0, 20)) lines.push(`  + ${f.severity} ${f.ruleId} ${f.path}${f.line ? `:${f.line}` : ''}`);
  for (const f of diff.fixed.slice(0, 20)) lines.push(`  - ${f.severity} ${f.ruleId} ${f.path}${f.line ? `:${f.line}` : ''}`);
  if (diff.tests.passed !== null) lines.push(`Tests passed ${diff.tests.passed >= 0 ? '+' : ''}${diff.tests.passed}, failed ${diff.tests.failed >= 0 ? '+' : ''}${diff.tests.failed}.`);
  if (diff.coverageLines !== null) lines.push(`Line coverage ${diff.coverageLines >= 0 ? '+' : ''}${Math.round(diff.coverageLines * 100) / 100} points.`);
  return lines.join('\n');
}

const BARS = '▁▂▃▄▅▆▇█';
/** Text sparkline. A flat series draws the lowest bar. */
export function sparkline(values) {
  if (!values.length) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  return values.map((v) => BARS[max === min ? 0 : Math.round(((v - min) / (max - min)) * (BARS.length - 1))]).join('');
}

/** Small trend block for the Markdown and HTML report. Built only when runs exist. */
export function trendOf(runs) {
  if (runs.length < 2) return null;
  const last = runs.slice(-20);
  const rank = { READY_FOR_HUMAN_APPROVAL: 2, REVIEW_REQUIRED: 1, NO_GO: 0 };
  return {
    runs: last.length,
    decision: sparkline(last.map((r) => rank[r.decision] ?? 0)),
    findings: sparkline(last.map((r) => r.findings.length)),
    coverageLines: last.every((r) => r.evidence && typeof r.evidence.coverageLines === 'number') ? sparkline(last.map((r) => r.evidence.coverageLines)) : null,
    latest: last[last.length - 1].decision
  };
}
