/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { computeDiffCoverage, coverageDiffReport, parseChangedLinesJson, parseCoverageHits, parseUnifiedDiffLines } from '../packages/cli/lib/coverage-diff.mjs';
import { auditProtection, parseProtectionPolicy, policyFromRuleset } from '../packages/cli/lib/protect.mjs';
import { classifyEvidence } from '../packages/cli/lib/evidence.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages', 'cli', 'bin', 'pramanasutra.mjs');

function run(args, opts = {}) {
  return spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', ...(opts.env || {}) },
    cwd: opts.cwd || root,
    input: opts.input
  });
}

function temp(fn) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-gates-'));
  try {
    return fn(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

test('coverage-diff computes changed-line percent and lists files to fix', () => {
  const lcov = 'SF:src/a.js\nDA:1,1\nDA:2,0\nDA:3,1\nLF:3\nLH:2\nend_of_record\nSF:src/b.js\nDA:1,0\nLF:1\nLH:0\nend_of_record\n';
  const hits = parseCoverageHits(lcov, 'lcov');
  const changed = parseChangedLinesJson(JSON.stringify({ 'src/a.js': [1, 2], 'src/b.js': [1] }));
  const result = computeDiffCoverage(hits, changed);
  assert.equal(result.total, 3);
  assert.equal(result.covered, 1);
  assert.equal(result.diffPct, 33.33);
  assert.deepEqual(result.uncoveredFiles, ['src/a.js', 'src/b.js']);
  assert.match(result.message, /Files to fix: src\/a\.js, src\/b\.js/);

  const cobertura = '<coverage lines-covered="1" lines-valid="2"><class filename="app.js"><line number="1" hits="1"/><line number="2" hits="0"/></class></coverage>';
  const cobHits = parseCoverageHits(cobertura, 'cobertura');
  assert.equal(cobHits.get('app.js').get(2), 0);

  const jacoco = '<report><package name="com.example"><sourcefile name="Main.java"><line nr="4" mi="0" ci="1"/><line nr="5" mi="1" ci="0"/></sourcefile></package></report>';
  const jaHits = parseCoverageHits(jacoco, 'jacoco');
  assert.equal(jaHits.get('com/example/Main.java').get(4), 1);

  const diff = 'diff --git a/src/a.js b/src/a.js\n+++ b/src/a.js\n@@ -1,0 +2,1 @@\n+x\n';
  const fromDiff = parseUnifiedDiffLines(diff);
  assert.ok(fromDiff.get('src/a.js').has(2));
});

test('coverage-diff CLI writes evidence and fails under threshold', () => temp((folder) => {
  const report = path.join(folder, 'lcov.info');
  const lines = path.join(folder, 'changed.json');
  const out = path.join(folder, 'evidence.json');
  fs.writeFileSync(report, 'SF:src/a.js\nDA:1,1\nDA:2,0\nLF:2\nLH:1\nend_of_record\n');
  fs.writeFileSync(lines, JSON.stringify({ 'src/a.js': [1, 2] }));
  const fail = run(['coverage-diff', '--input', report, '--diff', lines, '--threshold', '80', '--out', out, '--json']);
  assert.equal(fail.status, 2, fail.stderr + fail.stdout);
  const body = JSON.parse(fail.stdout);
  assert.equal(body.below, true);
  assert.equal(body.diffPct, 50);
  const evidence = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(evidence.coverage.diffPct, 50);
  assert.deepEqual(evidence.coverage.uncoveredFiles, ['src/a.js']);
  const pass = run(['coverage-diff', '--input', report, '--diff', lines, '--threshold', '40']);
  assert.equal(pass.status, 0, pass.stderr + pass.stdout);
}));

test('minDiffCoverage failure lists uncovered files', () => {
  const evidence = {
    schemaVersion: '1.1.0',
    source: 'local-executed',
    command: 'coverage-diff',
    executedAt: '2026-12-17T12:00:00Z',
    exitCode: 0,
    passed: 1,
    failed: 0,
    coverage: { diffPct: 40, uncoveredFiles: ['src/a.js'], format: 'lcov' }
  };
  const got = classifyEvidence(evidence, { now: Date.parse('2026-12-17T13:00:00Z'), testFiles: 1, minDiffCoverage: 80 });
  assert.equal(got.state, 'failing');
  assert.match(got.reasons[0], /Files to fix: src\/a\.js/);
});

test('protect fails when a bypass path remains', () => {
  const good = parseProtectionPolicy({
    schemaVersion: '1.0.0',
    branch: 'main',
    requiredChecks: ['quality', 'test'],
    requireReviews: true,
    requiredReviewCount: 1,
    dismissStaleReviews: true,
    enforceAdmins: true,
    allowForcePush: false,
    allowDeletions: false,
    bypassActors: []
  });
  assert.equal(auditProtection(good).enforced, true);

  const bad = auditProtection({
    ...good,
    allowForcePush: true,
    enforceAdmins: false,
    bypassActors: ['admins']
  });
  assert.equal(bad.enforced, false);
  assert.equal(bad.decision, 'NO_GO');
  assert.ok(bad.bypass.some((line) => /Force push/.test(line)));
  assert.ok(bad.bypass.some((line) => /Admins can bypass/.test(line)));

  const ruleset = policyFromRuleset({
    name: 'main',
    required_status_checks: { contexts: ['quality'] },
    required_pull_request_reviews: { required_approving_review_count: 1, dismiss_stale_reviews: true },
    enforce_admins: true,
    allow_force_pushes: false,
    allow_deletions: false,
    bypass_actors: []
  });
  assert.equal(auditProtection(ruleset).enforced, true);
});

test('protect CLI and reusable workflow files stay present', () => {
  const example = path.join(root, 'examples', 'release-policy', 'branch-protection.json');
  const ok = run(['protect', '--input', example, '--json']);
  assert.equal(ok.status, 0, ok.stderr + ok.stdout);
  const doc = JSON.parse(ok.stdout);
  assert.equal(doc.enforced, true);

  temp((folder) => {
    const weak = path.join(folder, 'weak-protect.json');
    fs.writeFileSync(weak, JSON.stringify({
      schemaVersion: '1.0.0',
      branch: 'main',
      requiredChecks: [],
      requireReviews: false,
      enforceAdmins: false,
      allowForcePush: true,
      allowDeletions: true,
      bypassActors: ['bot']
    }));
    const fail = run(['protect', '--input', weak]);
    assert.equal(fail.status, 2, fail.stderr + fail.stdout);
    assert.match(fail.stdout, /Bypass paths/);
  });

  const reusable = fs.readFileSync(path.join(root, '.github', 'workflows', 'reusable-pramanasutra.yml'), 'utf8');
  assert.match(reusable, /workflow_call:/);
  assert.match(reusable, /actions\/checkout@[0-9a-f]{40}/);
  const weekly = fs.readFileSync(path.join(root, '.github', 'workflows', 'weekly-status.yml'), 'utf8');
  assert.match(weekly, /cron:/);
  assert.match(weekly, /gh issue/);
  const caller = fs.readFileSync(path.join(root, 'examples', 'workflows', 'reusable-caller.yml'), 'utf8');
  assert.match(caller, /reusable-pramanasutra\.yml@v0\.8\.10/);
  const owners = fs.readFileSync(path.join(root, '.github', 'CODEOWNERS'), 'utf8');
  assert.match(owners, /@vatsalshah-ai/);
  const template = fs.readFileSync(path.join(root, '.github', 'pull_request_template.md'), 'utf8');
  assert.match(template, /vatsalshah-ai/);
});

test('coverageDiffReport notes that the runner was not executed', () => {
  const report = coverageDiffReport({
    reportText: 'SF:a.js\nDA:1,1\nLF:1\nLH:1\nend_of_record\n',
    changed: parseChangedLinesJson('{"a.js":[1]}'),
    threshold: 90
  });
  assert.equal(report.below, false);
  assert.match(report.note, /was not executed/);
});

test("weekly status tells gh the repository, since the job has no checkout", async () => {
  const { readFile } = await import("node:fs/promises");
  const y = await readFile(new URL("../.github/workflows/weekly-status.yml", import.meta.url), "utf8");
  assert.doesNotMatch(y, /actions\/checkout/);
  assert.match(y, /GH_REPO: \$\{\{ github\.repository \}\}/);
});
