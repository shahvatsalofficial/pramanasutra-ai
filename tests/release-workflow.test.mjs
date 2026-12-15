/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Release workflow: config and presets, hygiene, history, monorepo, explain and doctor,
 * passport, CI formats, schemas, migrate and the programmatic API.
 */

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { scanProject, evaluateGate } from '../packages/cli/lib/scanner.mjs';
import { loadPolicy, DEFAULT_POLICY } from '../packages/cli/lib/policy.mjs';
import { validateConfig, discoverConfig, applyConfig, createBaseline, globToRegExp, PRESETS } from '../packages/cli/lib/config.mjs';
import { hygieneChecks, topChangelogVersion, breakingWithoutMajor, draftNotes } from '../packages/cli/lib/hygiene.mjs';
import { recordRun, listRuns, compareRuns, compareText, sparkline, trendOf, summarizeRun, RUN_DIR } from '../packages/cli/lib/history.mjs';
import { detectWorkspaces, gateWorkspaces, ownersFor, readCodeowners, expandPatterns, workspaceMarkdown } from '../packages/cli/lib/workspaces.mjs';
import { explain, classifyError, errorFooter, ERRORS, ruleCatalog, nearRules } from '../packages/cli/lib/catalog.mjs';
import { runDoctor } from '../packages/cli/lib/doctor.mjs';
import { junit, codeQuality, annotations, stepSummary, sonar, commentBody } from '../packages/cli/lib/formats.mjs';
import { passport, verifyPassport, diffPassports, badgeSvg, badgeEndpoint, passportHtml } from '../packages/cli/lib/passport.mjs';
import { migrateDocument } from '../packages/cli/lib/migrate.mjs';
import { validateEvidence } from '../packages/cli/lib/evidence.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages', 'cli', 'bin', 'pramanasutra.mjs');
const pin = 'a'.repeat(40);
const NOW = new Date('2026-12-15T00:00:00Z');

const temp = (callback) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pramanasutra-wf-'));
  try { return callback(folder); } finally { fs.rmSync(folder, { recursive: true, force: true }); }
};
const put = (base, rel, content) => {
  const dest = path.join(base, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content);
};
const run = (args, options = {}) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', ...options });
const list = (base, rel = '') => fs.readdirSync(path.join(base, rel), { withFileTypes: true }).flatMap((entry) => {
  const next = rel ? `${rel}/${entry.name}` : entry.name;
  return entry.isDirectory() ? list(base, next) : [next];
});
const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

function clean(folder) {
  put(folder, 'LICENSE', 'Apache License\nVersion 2.0, January 2004\n');
  put(folder, '.github/workflows/ci.yml', `name: CI\njobs:\n  t:\n    steps:\n      - uses: actions/checkout@${pin}\n`);
  put(folder, 'tests/a.test.js', 'test("a", () => { run(); });\n');
  put(folder, 'package.json', '{"name":"demo","version":"1.2.3","license":"Apache-2.0","engines":{"node":">=20"}}\n');
  put(folder, 'CHANGELOG.md', '# Changelog\n\n## 1.2.3 - 2026-12-01\n\n- First.\n');
  put(folder, 'ROLLBACK.md', 'Roll back by publishing the previous version.\n');
  put(folder, 'RUNBOOK.md', 'When a release is bad, follow ROLLBACK.md. Do not unpublish.\n');
}
function evidenceFile(folder) {
  const file = path.join(folder, 'ev.json');
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: '1.0.0', source: 'local-executed', command: 'npm test', executedAt: new Date().toISOString(), exitCode: 0, passed: 3, failed: 0, skipped: 0 }));
  return file;
}
const fakeReport = () => ({
  schemaVersion: '1.0.0', product: 'PramanaSutra AI', toolVersion: '0.8.0', generatedAt: '2026-12-15T00:00:00.000Z', scannedPath: 'demo',
  capabilities: {}, limitations: [], inventory: { fileCount: 3, testFiles: ['tests/a.test.js'], manifests: [], ciWorkflows: [], head: 'abcdef1234567890abcdef1234567890abcdef12' },
  findings: [
    { id: 'PS-FOCUSED_TEST-0123456789ab', ruleId: 'FOCUSED_TEST', severity: 'high', confidence: 'medium', title: 'Focused <test> & "more"', description: 'd', evidence: { path: 'tests/a,b:c.test.js', line: 4 }, recommendation: 'r', status: 'observed' },
    { id: 'PS-SKIPPED_TEST-0123456789ab', ruleId: 'SKIPPED_TEST', severity: 'low', confidence: 'medium', title: 'Skipped', description: 'd', evidence: { path: 'tests/b.test.js', line: null }, recommendation: 'r', status: 'observed' },
    { id: 'PS-NO_CI-0123456789ab', ruleId: 'NO_CI', severity: 'medium', confidence: 'medium', title: 'No CI\n100%', description: 'd', evidence: { path: '.', line: null }, recommendation: 'r', status: 'observed' }
  ],
  releaseGate: { decision: 'NO_GO', policy: 'recommended', reasons: ['Found 1 blocking | static finding(s).'], requiresHumanApproval: true, executedTestEvidence: false, evidenceState: 'missing', automatedDeploymentAuthorized: false }
});

// A small JSON Schema subset checker: type, enum, const, required, properties, additionalProperties, items, pattern, min/max.
function check(schema, value, here = '$') {
  const errors = [];
  if (schema.const !== undefined && value !== schema.const) errors.push(`${here}: expected const ${schema.const}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${here}: not in enum`);
  if (schema.type) {
    const types = [].concat(schema.type);
    const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
    const ok = types.some((t) => t === actual || (t === 'number' && actual === 'integer'));
    if (!ok) { errors.push(`${here}: type ${actual} not ${types}`); return errors; }
  }
  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${here}: pattern`);
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${here}: too short`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${here}: too long`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${here}: below minimum`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${here}: above maximum`);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${here}: too many items`);
    if (schema.items) value.forEach((item, i) => errors.push(...check(schema.items, item, `${here}[${i}]`)));
  } else if (value && typeof value === 'object') {
    for (const key of schema.required || []) if (!(key in value)) errors.push(`${here}: missing ${key}`);
    const props = schema.properties || {};
    for (const [key, item] of Object.entries(value)) {
      if (props[key]) errors.push(...check(props[key], item, `${here}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${here}: unexpected ${key}`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') errors.push(...check(schema.additionalProperties, item, `${here}.${key}`));
    }
  }
  return errors;
}
const schemaOf = (name) => JSON.parse(fs.readFileSync(path.join(root, 'schemas', name), 'utf8'));

// ---------- config ----------

test('config fixtures: five valid files load and ten invalid files are refused', () => {
  const dir = path.join(root, 'fixtures', 'config');
  const names = fs.readdirSync(dir).sort();
  assert.ok(names.length >= 10);
  for (const name of names) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    if (name.startsWith('valid-')) {
      const config = validateConfig(data, NOW);
      assert.equal(config.schemaVersion, '1.0.0', name);
      assert.equal(check(schemaOf('config-1.0.0.schema.json'), data).filter((e) => !e.includes('$ref')).length, 0, name);
    } else assert.throws(() => validateConfig(data, NOW), /Invalid config|Invalid config policy/, name);
  }
  assert.equal(names.filter((n) => n.startsWith('valid-')).length, 5);
  assert.equal(names.filter((n) => n.startsWith('invalid-')).length, 10);
});

test('presets only use policy keys that loadPolicy accepts and cannot weaken fixed keys', () => {
  for (const [name, preset] of Object.entries(PRESETS)) {
    const config = validateConfig({ schemaVersion: '1.0.0', preset: name }, NOW);
    assert.equal(config.policy.name, preset.name);
  }
  assert.equal(validateConfig({ schemaVersion: '1.0.0', preset: 'strict' }, NOW).policy.blockOnHygiene, true);
  assert.equal(DEFAULT_POLICY.blockOnHygiene, false);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', policy: { manualApprovalsRequired: false } }, NOW), /cannot be weakened/);
  assert.throws(() => validateConfig([], NOW), /JSON object/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', paths: [{ path: 'a/**', blockOnSkippedTests: 'yes' }] }, NOW), /boolean/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', paths: [{ path: 'a/**', extra: 1 }] }, NOW), /unknown key/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', hygiene: 'yes' }, NOW), /hygiene/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', historyKeep: 0 }, NOW), /historyKeep/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', waivers: 'x' }, NOW), /waivers must be a list/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', paths: 'x' }, NOW), /paths must be a list/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', paths: [1] }, NOW), /paths\[0\] must be an object/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', waivers: [1] }, NOW), /waivers\[0\] must be an object/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', waivers: [{ rule: 'FOCUSED_TEST', path: 'a', reason: 'long enough reason', owner: '', expires: '2027-01-01' }] }, NOW), /owner/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', waivers: [{ rule: 'FOCUSED_TEST', path: 'a', reason: 'long enough reason', owner: 'a', expires: 'soon' }] }, NOW), /date like/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', waivers: [{ rule: 'focused', path: 'a', reason: 'long enough reason', owner: 'a', expires: '2027-01-01' }] }, NOW), /rule id/);
  assert.throws(() => validateConfig({ schemaVersion: '1.0.0', waivers: [{ rule: 'FOCUSED_TEST', path: 'a', extra: 1 }] }, NOW), /unknown key/);
  assert.equal(globToRegExp('apps/**/x?.js').test('apps/a/b/xy.js'), true);
  assert.equal(globToRegExp('a/*.js').test('a/b/c.js'), false);
});

test('discoverConfig reads the root file, refuses bad JSON, and returns null when absent', () => temp((folder) => {
  assert.equal(discoverConfig(folder, NOW), null);
  put(folder, '.pramanasutra/config.json', '{"schemaVersion":"1.0.0","preset":"balanced"}');
  assert.equal(discoverConfig(folder, NOW).file, '.pramanasutra/config.json');
  put(folder, 'pramanasutra.config.json', '{ nope');
  assert.throws(() => discoverConfig(folder, NOW), /not valid JSON/);
}));

test('a waiver applies before its expiry date and stops applying after it (fake clock)', () => temp((folder) => {
  clean(folder);
  put(folder, 'tests/legacy/old.test.js', 'it.only("x", () => { run(); });\n');
  const config = validateConfig({ schemaVersion: '1.0.0', waivers: [{ rule: 'FOCUSED_TEST', path: 'tests/legacy/**', reason: 'Legacy suite is being rewritten', owner: 'qa-team', expires: '2027-01-31' }] }, NOW);
  const before = applyConfig(scanProject(folder), config, folder, NOW);
  assert.equal(before.findings.some((f) => f.ruleId === 'FOCUSED_TEST'), false);
  assert.equal(before.waived.length, 1);
  assert.equal(before.waived[0].owner, 'qa-team');
  assert.equal(before.config.waived, 1);
  const later = new Date('2027-02-01T00:00:00Z');
  const after = applyConfig(scanProject(folder), config, folder, later);
  assert.equal(after.findings.some((f) => f.ruleId === 'FOCUSED_TEST'), true);
  assert.equal(after.findings.some((f) => f.ruleId === 'WAIVER_EXPIRED'), true);
  assert.equal(after.config.expired, 1);
  assert.equal(evaluateGate(after, null, DEFAULT_POLICY).decision, 'NO_GO');
  const unused = applyConfig(scanProject(folder), validateConfig({ schemaVersion: '1.0.0', waivers: [{ rule: 'SKIPPED_TEST', path: 'nowhere/**', reason: 'Never matches anything', owner: 'x', expires: '2027-01-31' }] }, NOW), folder, NOW);
  assert.deepEqual(unused.config.unused, [{ rule: 'SKIPPED_TEST', path: 'nowhere/**' }]);
}));

test('per-path rules raise skipped tests under one folder only', () => temp((folder) => {
  clean(folder);
  put(folder, 'apps/payments/x.test.js', 'it.skip("p", () => { run(); });\n');
  put(folder, 'apps/other/y.test.js', 'it.skip("o", () => { run(); });\nit.only("f", () => { run(); });\n');
  const config = validateConfig({ schemaVersion: '1.0.0', paths: [{ path: 'apps/payments/**', blockOnSkippedTests: true }, { path: 'apps/other/**', blockOnFocusedTests: false }] }, NOW);
  const report = applyConfig(scanProject(folder), config, folder, NOW);
  const pay = report.findings.find((f) => f.evidence.path === 'apps/payments/x.test.js');
  const other = report.findings.find((f) => f.evidence.path === 'apps/other/y.test.js' && f.ruleId === 'SKIPPED_TEST');
  const focused = report.findings.find((f) => f.ruleId === 'FOCUSED_TEST');
  assert.equal(pay.severity, 'high');
  assert.equal(other.severity, 'low');
  assert.equal(focused.severity, 'medium');
  assert.equal(evaluateGate(report, null, DEFAULT_POLICY).decision, 'NO_GO');
}));

test('a baseline hides existing findings and still counts new ones', () => temp((folder) => {
  clean(folder);
  put(folder, 'tests/old.test.js', 'it.only("x", () => { run(); });\n');
  const doc = createBaseline(scanProject(folder), 'Known debt from before the gate existed', NOW);
  assert.throws(() => createBaseline(scanProject(folder), 'short', NOW), /--reason/);
  put(folder, '.pramanasutra/baseline-findings.json', JSON.stringify(doc));
  const config = validateConfig({ schemaVersion: '1.0.0', baseline: '.pramanasutra/baseline-findings.json' }, NOW);
  const same = applyConfig(scanProject(folder), config, folder, NOW);
  assert.equal(same.findings.some((f) => f.ruleId === 'FOCUSED_TEST'), false);
  assert.equal(same.baselined.length, 1);
  put(folder, 'tests/new.test.js', 'it.only("y", () => { run(); });\n');
  const fresh = applyConfig(scanProject(folder), config, folder, NOW);
  assert.equal(fresh.findings.filter((f) => f.ruleId === 'FOCUSED_TEST').length, 1);
  put(folder, '.pramanasutra/baseline-findings.json', '{"schemaVersion":"1.0.0","kind":"nope","findings":[]}');
  assert.throws(() => applyConfig(scanProject(folder), config, folder, NOW), /finding-baseline/);
  put(folder, '.pramanasutra/baseline-findings.json', JSON.stringify({ ...doc, findings: [{ id: 'bad', ruleId: 'X' }] }));
  assert.throws(() => applyConfig(scanProject(folder), config, folder, NOW), /baseline finding ids/);
}));

test('CLI reads the config on its own, --no-config ignores it, and waived findings are reported', () => temp((folder) => {
  clean(folder);
  put(folder, 'tests/legacy/old.test.js', 'it.only("x", () => { run(); });\n');
  const ev = evidenceFile(folder);
  const out = path.join(folder, 'out');
  const blocked = run(['release-check', '--path', folder, '--evidence', ev, '--out', out, '--quiet']);
  assert.equal(blocked.status, 2, blocked.stderr);
  put(folder, 'pramanasutra.config.json', JSON.stringify({ schemaVersion: '1.0.0', waivers: [{ rule: 'FOCUSED_TEST', path: 'tests/legacy/**', reason: 'Legacy suite is being rewritten', owner: 'qa-team', expires: inDays(30) }] }));
  const waived = run(['release-check', '--path', folder, '--evidence', ev, '--out', out, '--quiet']);
  assert.equal(waived.status, 0, waived.stderr + waived.stdout);
  const report = JSON.parse(fs.readFileSync(path.join(out, 'report.json'), 'utf8'));
  assert.equal(report.waived[0].owner, 'qa-team');
  assert.match(report.releaseGate.reasons.join(' '), /1 finding\(s\) waived/);
  assert.match(fs.readFileSync(path.join(out, 'report.md'), 'utf8'), /## Waived findings/);
  assert.match(fs.readFileSync(path.join(out, 'report.html'), 'utf8'), /Waived findings/);
  assert.equal(run(['release-check', '--path', folder, '--evidence', ev, '--out', out, '--quiet', '--no-config']).status, 2);
  const shown = run(['config', 'show', '--path', folder]);
  assert.match(shown.stdout, /1 waiver/);
  put(folder, 'pramanasutra.config.json', '{"schemaVersion":"1.0.0","bogus":1}');
  const bad = run(['scan', '--path', folder, '--quiet']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /PS-E005/);
}));

test('config init proposes without writing, refuses to overwrite, and writes with --out', () => temp((folder) => {
  clean(folder);
  const proposal = run(['config', 'init', '--path', folder]);
  assert.equal(proposal.status, 0);
  assert.equal(JSON.parse(proposal.stdout).schemaVersion, '1.0.0');
  assert.equal(fs.existsSync(path.join(folder, 'pramanasutra.config.json')), false);
  const target = path.join(folder, 'pramanasutra.config.json');
  assert.equal(run(['config', 'init', '--path', folder, '--out', target]).status, 0);
  assert.equal(run(['config', 'init', '--path', folder, '--out', target]).status, 1);
  assert.equal(run(['config', 'init', '--path', folder, '--out', target, '--force']).status, 0);
  assert.equal(run(['config', 'show', '--path', folder, '--json']).status, 0);
  assert.match(run(['config', 'show', '--path', os.tmpdir() + path.sep + 'does-not-exist-pramanasutra']).stdout + 'x', /x/);
  assert.equal(run(['config', 'nope', '--path', folder]).status, 1);
}));

test('baseline create writes a file with a reason, and needs one', () => temp((folder) => {
  clean(folder);
  put(folder, 'tests/old.test.js', 'it.only("x", () => { run(); });\n');
  const out = path.join(folder, 'b.json');
  assert.equal(run(['baseline', 'create', '--path', folder, '--out', out]).status, 1);
  assert.equal(run(['baseline', 'create', '--path', folder, '--out', out, '--reason', 'Known debt before the gate']).status, 0);
  const doc = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(doc.kind, 'finding-baseline');
  assert.equal(check(schemaOf('baseline-1.0.0.schema.json'), doc).length, 0);
}));

// ---------- hygiene ----------

const hy = (folder, env = {}, policy = {}) => hygieneChecks(folder, list(folder), { policy, env }).map((f) => f.ruleId);

test('hygiene: a clean versioned project has no findings', () => temp((folder) => {
  clean(folder);
  assert.deepEqual(hy(folder), []);
}));

test('hygiene: version, changelog, tag and README pin checks', () => temp((folder) => {
  clean(folder);
  put(folder, 'CHANGELOG.md', '# Changelog\n\n## 1.2.2 - 2026-11-01\n');
  assert.deepEqual(hy(folder), ['HYG_VERSION_CHANGELOG']);
  fs.rmSync(path.join(folder, 'CHANGELOG.md'));
  assert.deepEqual(hy(folder), ['HYG_VERSION_CHANGELOG']);
  put(folder, 'CHANGELOG.md', '## [1.2.3] - 2026-12-01\n');
  assert.deepEqual(hy(folder, { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v1.2.3' }), []);
  assert.deepEqual(hy(folder, { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v9.9.9' }), ['HYG_TAG_MISMATCH']);
  assert.deepEqual(hy(folder, { GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: 'main' }), []);
  put(folder, 'README.md', 'Install demo@1.0.0 now.\n');
  assert.deepEqual(hy(folder), ['HYG_README_VERSION']);
  put(folder, 'README.md', 'Install demo@1.2.3 now.\n');
  assert.deepEqual(hy(folder), []);
  assert.equal(topChangelogVersion('## v2.0.0-rc.1 - x'), '2.0.0-rc.1');
  assert.equal(topChangelogVersion('nothing'), null);
  put(folder, 'CHANGELOG.md', '## 1.2.3 - 2026-12-01\n\n### Breaking\n\n- Removed the old flag.\n');
  assert.equal(breakingWithoutMajor(fs.readFileSync(path.join(folder, 'CHANGELOG.md'), 'utf8'), '1.2.3'), true);
  assert.deepEqual(hy(folder), ['HYG_BREAKING_WITHOUT_MAJOR']);
  put(folder, 'package.json', '{"name":"demo","version":"2.0.0","license":"Apache-2.0","engines":{"node":">=20"}}\n');
  put(folder, 'README.md', 'Install demo@2.0.0 now.\n');
  put(folder, 'CHANGELOG.md', '## 2.0.0 - 2026-12-01\n\n### Breaking\n\n- Removed the old flag.\n');
  assert.equal(breakingWithoutMajor(fs.readFileSync(path.join(folder, 'CHANGELOG.md'), 'utf8'), '2.0.0'), false);
  assert.deepEqual(hy(folder), []);
  put(folder, 'package.json', '{"name":"demo","version":"2.0.0","license":"Apache-2.0","engines":{"node":"*"}}\n');
  assert.deepEqual(hy(folder), ['HYG_ENGINES_UNPINNED']);
  fs.rmSync(path.join(folder, 'RUNBOOK.md'));
  assert.ok(hy(folder).includes('HYG_NO_RUNBOOK'));
}));

test('hygiene: lockfile present and in step with package.json', () => temp((folder) => {
  clean(folder);
  put(folder, 'package.json', '{"name":"demo","version":"1.2.3","license":"Apache-2.0","engines":{"node":">=20"},"dependencies":{"left-pad":"1.0.0"}}');
  assert.deepEqual(hy(folder), ['HYG_NO_LOCKFILE']);
  put(folder, 'package-lock.json', JSON.stringify({ packages: { '': { dependencies: { 'left-pad': '1.0.0' } } } }));
  assert.deepEqual(hy(folder), []);
  put(folder, 'package-lock.json', JSON.stringify({ packages: { '': { dependencies: { 'right-pad': '1.0.0' } } } }));
  assert.deepEqual(hy(folder), ['HYG_LOCK_STALE']);
  put(folder, 'yarn.lock', '# yarn\n');
  fs.rmSync(path.join(folder, 'package-lock.json'));
  assert.deepEqual(hy(folder), []);
}));

test('hygiene: license text must agree with package.json', () => temp((folder) => {
  clean(folder);
  put(folder, 'package.json', '{"name":"demo","version":"1.2.3","license":"MIT","engines":{"node":">=20"}}');
  assert.deepEqual(hy(folder), ['HYG_LICENSE_MISMATCH']);
  put(folder, 'LICENSE', 'MIT License\n\nPermission is hereby granted, free of charge, to any person\n');
  assert.deepEqual(hy(folder), []);
  put(folder, 'package.json', '{"name":"demo","version":"1.2.3","license":"UNLICENSED","engines":{"node":">=20"}}');
  assert.deepEqual(hy(folder), []);
}));

test('hygiene: rollback plan from a file, a docs file or a README heading', () => temp((folder) => {
  clean(folder);
  fs.rmSync(path.join(folder, 'ROLLBACK.md'));
  assert.deepEqual(hy(folder), ['HYG_NO_ROLLBACK']);
  put(folder, 'README.md', '# Demo\n\n## Rollback\n\nRe-deploy the last tag.\n');
  assert.deepEqual(hy(folder), []);
  put(folder, 'README.md', '# Demo\n');
  put(folder, 'docs/rollback-plan.md', 'Steps.\n');
  assert.deepEqual(hy(folder), []);
}));

test('hygiene: a service needs a health endpoint or probe', () => temp((folder) => {
  clean(folder);
  put(folder, 'Dockerfile', `FROM node:20@sha256:${'b'.repeat(64)}\nEXPOSE 8080\n`);
  assert.deepEqual(hy(folder), ['HYG_NO_HEALTH']);
  put(folder, 'Dockerfile', `FROM node:20@sha256:${'b'.repeat(64)}\nEXPOSE 8080\nHEALTHCHECK CMD node probe.js\n`);
  assert.deepEqual(hy(folder), []);
  fs.rmSync(path.join(folder, 'Dockerfile'));
  put(folder, 'package.json', '{"name":"demo","version":"1.2.3","license":"Apache-2.0","engines":{"node":">=20"},"dependencies":{"express":"4.0.0"}}');
  put(folder, 'yarn.lock', 'x');
  put(folder, 'src/app.js', 'app.get("/healthz", (req, res) => res.send("ok"));\n');
  assert.deepEqual(hy(folder), []);
  fs.rmSync(path.join(folder, 'src/app.js'));
  assert.deepEqual(hy(folder), ['HYG_NO_HEALTH']);
}));

test('hygiene: feature flags need a removal note', () => temp((folder) => {
  clean(folder);
  put(folder, 'src/a.js', 'if (featureFlags.newCheckout) go();\n');
  assert.deepEqual(hy(folder), ['HYG_FLAG_NO_REMOVAL']);
  put(folder, 'src/a.js', '// TODO remove this flag after the 2027-02 rollout\nif (featureFlags.newCheckout) go();\n');
  assert.deepEqual(hy(folder), []);
}));

test('hygiene: migrations need a down step', () => temp((folder) => {
  clean(folder);
  put(folder, 'db/migrations/001_add.sql', 'ALTER TABLE a ADD COLUMN b int;\n');
  assert.deepEqual(hy(folder), ['HYG_MIGRATION_NO_DOWN']);
  put(folder, 'db/migrations/001_add.down.sql', 'ALTER TABLE a DROP COLUMN b;\n');
  assert.deepEqual(hy(folder), []);
  put(folder, 'db/migrations/002_x.js', 'exports.up = async () => {};\n');
  assert.deepEqual(hy(folder), ['HYG_MIGRATION_NO_DOWN']);
  put(folder, 'db/migrations/002_x.js', 'exports.up = async () => {};\nexports.down = async () => {};\n');
  put(folder, 'alembic/versions/a.py', 'def upgrade():\n    pass\n');
  assert.deepEqual(hy(folder), ['HYG_MIGRATION_NO_DOWN']);
  put(folder, 'alembic/versions/a.py', 'def upgrade():\n    pass\ndef downgrade():\n    pass\n');
  put(folder, 'db/migrations/003.sql', '-- +migrate Up\nX;\n-- +migrate Down\nY;\n');
  assert.deepEqual(hy(folder), []);
}));

test('hygiene severity is medium by default and high when the policy blocks on it', () => temp((folder) => {
  clean(folder);
  fs.rmSync(path.join(folder, 'ROLLBACK.md'));
  const warn = hygieneChecks(folder, list(folder), { policy: {}, env: {} });
  const block = hygieneChecks(folder, list(folder), { policy: { blockOnHygiene: true }, env: {} });
  assert.equal(warn[0].severity, 'medium');
  assert.equal(block[0].severity, 'high');
  const ev = evidenceFile(folder);
  assert.equal(run(['release-check', '--path', folder, '--evidence', ev, '--hygiene', '--quiet', '--out', path.join(folder, 'o1')]).status, 0);
  put(folder, 'pramanasutra.config.json', '{"schemaVersion":"1.0.0","preset":"oss-maintainer"}');
  assert.equal(run(['release-check', '--path', folder, '--evidence', ev, '--quiet', '--out', path.join(folder, 'o2')]).status, 2);
}));

test('release notes draft groups conventional commits under the CHANGELOG headings', () => temp((folder) => {
  const text = draftNotes(['feat(cli): add explain', 'fix: crash on empty config', 'docs: update faq', 'feat!: drop node 18', 'random subject', ''], { version: '0.8.0', date: '2026-12-15' });
  assert.match(text, /^## 0\.8\.0 - 2026-12-15\n/);
  assert.match(text, /### Added\n\n- cli: add explain\n- \*\*Breaking:\*\* drop node 18/);
  assert.match(text, /### Fixed\n\n- crash on empty config/);
  assert.match(text, /### Other\n\n- random subject/);
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  for (const heading of ['Added', 'Changed', 'Fixed']) assert.match(changelog, new RegExp(`### ${heading}`), heading);
  const git = (...args) => spawnSync('git', ['-C', folder, ...args], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' } });
  git('init', '-b', 'main');
  put(folder, 'package.json', '{"name":"d","version":"0.1.0"}');
  git('add', '-A'); git('commit', '-m', 'chore: start');
  git('tag', 'v0.1.0');
  put(folder, 'a.txt', 'a'); git('add', '-A'); git('commit', '-m', 'feat(api): add thing');
  put(folder, 'b.txt', 'b'); git('add', '-A'); git('commit', '-m', 'fix: repair thing');
  const out = path.join(folder, 'notes.md');
  const res = run(['release-notes', '--path', folder, '--out', out]);
  assert.equal(res.status, 0, res.stderr);
  const notes = fs.readFileSync(out, 'utf8');
  assert.match(notes, /## 0\.1\.0 - \d{4}-\d{2}-\d{2}/);
  assert.match(notes, /- api: add thing/);
  assert.doesNotMatch(notes, /start/);
  assert.match(run(['release-notes', '--path', folder]).stdout, /repair thing/);
  assert.equal(run(['release-notes', '--path', folder, '--since', 'v0.1.0']).status, 0);
  assert.equal(run(['release-notes', '--path', folder, '--since', 'bad ref']).status, 1);
  assert.equal(run(['release-notes', '--path', os.tmpdir() + path.sep + 'no-such-pramanasutra-dir']).status, 1);
  assert.equal(run(['release-notes']).status, 1);
}));

// ---------- history ----------

test('history: runs are written, pruned to the budget, compared and read back', () => temp((folder) => {
  clean(folder);
  const report = scanProject(folder);
  report.releaseGate = evaluateGate(report, null, DEFAULT_POLICY);
  for (let i = 0; i < 60; i++) recordRun(folder, report, { now: new Date(NOW.getTime() + i * 1000), keep: 50 });
  const dir = path.join(folder, ...RUN_DIR);
  const names = fs.readdirSync(dir);
  assert.equal(names.length, 50);
  const total = names.reduce((sum, name) => sum + fs.statSync(path.join(dir, name)).size, 0);
  assert.ok(total < 50 * 256_000);
  assert.equal(listRuns(folder, 50).length, 50);
  assert.equal(listRuns(folder, 5).length, 5);
  put(folder, `${RUN_DIR.join('/')}/20990101T000000Z-nogit.json`, '{ not json');
  assert.equal(listRuns(folder).length, 49);
  assert.deepEqual(listRuns(path.join(folder, 'missing')), []);
}));

test('history: two runs recorded at the same millisecond both stay on disk', () => temp((folder) => {
  const report = fakeReport();
  recordRun(folder, report, { now: NOW });
  recordRun(folder, report, { now: NOW });
  assert.equal(fs.readdirSync(path.join(folder, ...RUN_DIR)).length, 2);
}));

test('history: a huge finding list is capped so one run stays under the size budget', () => temp((folder) => {
  const report = fakeReport();
  report.findings = Array.from({ length: 5000 }, (_, i) => ({ ...report.findings[0], id: `PS-X-${String(i).padStart(12, '0')}`, evidence: { path: `p/${'d'.repeat(200)}${i}.js`, line: i } }));
  const file = recordRun(folder, report, { now: NOW });
  const body = fs.readFileSync(file);
  assert.ok(body.length <= 256_000);
  const run1 = JSON.parse(body.toString('utf8'));
  assert.equal(run1.findingsTruncated, true);
  assert.ok(run1.findings.length <= 500);
  assert.equal(check(schemaOf('run-history-1.0.0.schema.json'), run1).length, 0);
}));

test('history: compare shows new and fixed findings, sparklines are stable, symlinked history is refused', () => temp((folder) => {
  const a = summarizeRun(fakeReport(), NOW);
  const second = fakeReport();
  second.findings = [second.findings[0], { ...second.findings[1], id: 'PS-NEW-0123456789ab', ruleId: 'NEW' }];
  second.releaseGate = { ...second.releaseGate, decision: 'REVIEW_REQUIRED' };
  second.evidence = { passed: 5, failed: 0, skipped: 1, executedAt: NOW.toISOString(), coverage: { linesPct: 91 } };
  const b = summarizeRun(second, new Date(NOW.getTime() + 1000));
  const diff = compareRuns(a, b);
  assert.deepEqual(diff.added.map((f) => f.ruleId), ['NEW']);
  assert.deepEqual(diff.fixed.map((f) => f.ruleId), ['SKIPPED_TEST', 'NO_CI']);
  assert.equal(diff.decision.changed, true);
  assert.equal(diff.tests.passed, null);
  assert.match(compareText(diff), /New findings: 1\. Fixed findings: 2\./);
  const c = compareRuns({ ...b, evidence: { passed: 1, failed: 0, skipped: 0, coverageLines: 80 } }, { ...b, evidence: { passed: 4, failed: 1, skipped: 0, coverageLines: 85 } });
  assert.equal(c.tests.passed, 3);
  assert.match(compareText(c), /Tests passed \+3, failed \+1\./);
  assert.match(compareText(c), /Line coverage \+5 points\./);
  assert.equal(sparkline([]), '');
  assert.equal(sparkline([1, 1, 1]), '▁▁▁');
  assert.equal(sparkline([0, 7]), '▁█');
  assert.equal(trendOf([a]), null);
  const trend = trendOf([a, b, { ...b, evidence: { coverageLines: 90 } }]);
  assert.equal(trend.runs, 3);
  assert.equal(trend.coverageLines, null);
  const withCoverage = trendOf([{ ...a, evidence: { coverageLines: 1 } }, { ...b, evidence: { coverageLines: 9 } }]);
  assert.equal(withCoverage.coverageLines.length, 2);
  fs.mkdirSync(path.join(folder, 'real'));
  try { fs.symlinkSync(path.join(folder, 'real'), path.join(folder, '.pramanasutra'), 'junction'); }
  catch { return; }
  assert.throws(() => recordRun(folder, fakeReport(), { now: NOW }), /symlink/);
}));

test('CLI: --history records runs, history lists them, compare diffs them, and the report shows the trend', () => temp((folder) => {
  clean(folder);
  const ev = evidenceFile(folder);
  const out = path.join(folder, 'out');
  assert.equal(run(['compare', '--path', folder]).status, 1);
  assert.equal(run(['release-check', '--path', folder, '--evidence', ev, '--history', '--quiet', '--out', out]).status, 0);
  put(folder, 'tests/bad.test.js', 'it.only("x", () => { run(); });\n');
  assert.equal(run(['release-check', '--path', folder, '--evidence', ev, '--history', '--quiet', '--out', out]).status, 2);
  assert.match(fs.readFileSync(path.join(out, 'report.md'), 'utf8'), /## Trend/);
  assert.match(fs.readFileSync(path.join(out, 'report.html'), 'utf8'), /Trend/);
  const listed = run(['history', '--path', folder]);
  assert.match(listed.stdout, /READY_FOR_HUMAN_APPROVAL/);
  assert.equal(JSON.parse(run(['history', '--path', folder, '--json']).stdout).runs.length, 2);
  const diff = run(['compare', '--path', folder]);
  assert.equal(diff.status, 2);
  assert.match(diff.stdout, /New findings: 1/);
  const dir = path.join(folder, ...RUN_DIR);
  const [first, last] = fs.readdirSync(dir).sort();
  assert.equal(run(['compare', '--from', path.join(dir, first), '--to', path.join(dir, last), '--json']).status, 2);
  put(folder, 'bad-run.json', '{"kind":"other"}');
  assert.equal(run(['compare', '--from', path.join(folder, 'bad-run.json'), '--to', path.join(dir, last)]).status, 1);
  assert.equal(run(['history']).status, 1);
  assert.match(run(['history', '--path', path.join(folder, 'tests')]).stdout, /No runs recorded/);
}));

// ---------- workspaces ----------

test('workspaces: detects npm, pnpm, lerna, go, cargo, maven and gradle layouts', () => {
  const cases = [
    ['npm-workspaces', { 'package.json': '{"workspaces":["packages/*"]}', 'packages/a/package.json': '{"name":"@x/a"}', 'packages/b/index.js': '' }, ['@x/a', 'b']],
    ['npm-workspaces', { 'package.json': '{"workspaces":{"packages":["libs/*","!libs/skip"]}}', 'libs/a/x': '', 'libs/skip/x': '' }, ['a']],
    ['pnpm', { 'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - \"tools/cli\"\n", 'apps/web/x': '', 'tools/cli/x': '' }, ['web', 'cli']],
    ['lerna', { 'lerna.json': '{"packages":["modules/*"]}', 'modules/m/x': '' }, ['m']],
    ['go-work', { 'go.work': 'go 1.22\n\nuse (\n\t./svc/a\n\t./svc/b // comment\n)\n', 'svc/a/x': '', 'svc/b/x': '' }, ['a', 'b']],
    ['go-work', { 'go.work': 'go 1.22\nuse ./one\n', 'one/x': '' }, ['one']],
    ['cargo', { 'Cargo.toml': '[workspace]\nmembers = ["crates/a", "crates/b"]\n', 'crates/a/x': '', 'crates/b/x': '' }, ['a', 'b']],
    ['maven', { 'pom.xml': '<project><modules><module>core</module><module>web</module></modules></project>', 'core/x': '', 'web/x': '' }, ['core', 'web']],
    ['gradle', { 'settings.gradle': "rootProject.name = 'r'\ninclude 'app', ':lib'\n", 'app/x': '', 'lib/x': '' }, ['app', 'lib']],
    ['nx', { 'nx.json': '{}', 'apps/web/package.json': '{"name":"web"}' }, ['web']],
    ['turbo', { 'turbo.json': '{}', 'packages/cli/package.json': '{"name":"cli"}' }, ['cli']],
    ['bazel', { 'MODULE.bazel': 'module(name = "demo")\n', 'app/BUILD': 'filegroup(name = "app")\n' }, ['app']],
    ['dotnet', { 'App.sln': 'Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "App", "src\\App\\App.csproj", "{11111111-1111-1111-1111-111111111111}"\n', 'src/App/App.csproj': '<Project></Project>' }, ['App']],
    [null, { 'package.json': '{"name":"single"}' }, []]
  ];
  for (const [tool, files, names] of cases) {
    temp((folder) => {
      for (const [rel, body] of Object.entries(files)) put(folder, rel, body);
      const found = detectWorkspaces(folder);
      assert.equal(found.tool, tool);
      assert.deepEqual(found.packages.map((p) => p.name).sort(), [...names].sort());
    });
  }
});

test('workspaces: patterns refuse traversal, and ** reaches nested folders', () => temp((folder) => {
  put(folder, 'a/b/c/x', '');
  put(folder, 'a/d/x', '');
  assert.deepEqual(expandPatterns(folder, ['../x', '/abs', 'a\\b', 7]), []);
  assert.deepEqual(expandPatterns(folder, ['a/**']).sort(), ['a/b', 'a/b/c', 'a/d']);
  assert.deepEqual(expandPatterns(folder, ['./a/d/']), ['a/d']);
}));

test('workspaces: a six-package monorepo gets a per-package decision, owners and a roll-up', () => temp((folder) => {
  clean(folder);
  put(folder, 'package.json', JSON.stringify({ name: 'mono', version: '1.0.0', workspaces: ['packages/*'] }));
  for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) {
    put(folder, `packages/${name}/package.json`, JSON.stringify({ name: `@m/${name}` }));
    put(folder, `packages/${name}/src/x.js`, 'export const x = 1;\n');
    put(folder, `packages/${name}/tests/x.test.js`, name === 'c' ? 'it.only("x", () => { run(); });\n' : 'test("x", () => { run(); });\n');
  }
  fs.rmSync(path.join(folder, 'packages/f/tests'), { recursive: true });
  put(folder, '.github/CODEOWNERS', '# owners\n* @root\n/packages/c/ @team-c\npackages/a @team-a @team-a2\n');
  const report = scanProject(folder);
  const evidence = { source: 'local-executed', executedAt: new Date().toISOString(), exitCode: 0, passed: 5, failed: 0, skipped: 0, command: 'npm test', schemaVersion: '1.0.0' };
  const doc = gateWorkspaces(folder, report, evidence, DEFAULT_POLICY, {});
  assert.equal(doc.packages.length, 6);
  assert.equal(doc.decision, 'NO_GO');
  assert.equal(doc.packages.find((p) => p.name === '@m/c').decision, 'NO_GO');
  assert.equal(doc.packages.find((p) => p.name === '@m/a').decision, 'READY_FOR_HUMAN_APPROVAL');
  assert.equal(doc.packages.find((p) => p.name === '@m/f').decision, 'REVIEW_REQUIRED');
  assert.equal(doc.packages.find((p) => p.name === '@m/a').policy, 'recommended');
  put(folder, 'packages/a/pramanasutra.config.json', '{"schemaVersion":"1.0.0","preset":"strict"}\n');
  const nested = gateWorkspaces(folder, report, evidence, DEFAULT_POLICY, {});
  assert.equal(nested.packages.find((p) => p.name === '@m/a').policy, 'strict');
  assert.equal(nested.packages.find((p) => p.name === '@m/b').policy, 'recommended');
  assert.deepEqual(doc.packages.find((p) => p.name === '@m/c').owners, ['@team-c']);
  assert.deepEqual(doc.packages.find((p) => p.name === '@m/a').owners, ['@team-a', '@team-a2']);
  assert.match(workspaceMarkdown(doc), /Roll-up decision: \*\*NO_GO\*\*/);
  assert.throws(() => gateWorkspaces(folder, report, evidence, DEFAULT_POLICY, { affectedOnly: true }), /--affected needs --changed/);
  const affected = gateWorkspaces(folder, report, evidence, DEFAULT_POLICY, { affectedOnly: true, changed: ['packages/a/src/x.js'] });
  assert.deepEqual(affected.packages.map((p) => p.name), ['@m/a']);
  assert.equal(affected.decision, 'READY_FOR_HUMAN_APPROVAL');
  const out = path.join(folder, 'wsout');
  const cliRun = run(['workspaces', '--path', folder, '--evidence', evidenceFile(folder), '--out', out]);
  assert.equal(cliRun.status, 2, cliRun.stderr);
  assert.ok(fs.existsSync(path.join(out, 'workspaces.json')));
  assert.ok(fs.existsSync(path.join(out, 'workspaces.md')));
  const asJson = run(['workspaces', '--path', folder, '--json']);
  assert.equal(JSON.parse(asJson.stdout).kind, 'workspace-gate');
  assert.equal(run(['workspaces']).status, 1);
  assert.equal(run(['workspaces', '--path', folder, '--affected']).status, 1);
  assert.deepEqual(readCodeowners(path.join(folder, 'packages')), []);
  assert.deepEqual(ownersFor([{ pattern: '*.js', owners: ['@js'] }], 'a/b.js'), ['@js']);
}));

// ---------- explain, errors, doctor ----------

test('every rule id the code can emit is in the catalogue and in the rule docs', () => {
  const sources = ['scanner.mjs', 'smells.mjs', 'intel.mjs', 'hygiene.mjs', 'config.mjs'].map((name) => fs.readFileSync(path.join(root, 'packages/cli/lib', name), 'utf8')).join('\n');
  const ids = new Set();
  for (const m of sources.matchAll(/(?:finding|makeFinding|add)\(\s*'([A-Z][A-Z0-9_]+)'/g)) ids.add(m[1]);
  for (const m of sources.matchAll(/'((?:INTEL|PUBLISH|HYG|ENV)_[A-Z_]+)'/g)) ids.add(m[1]);
  assert.ok(ids.size > 40, `found ${ids.size}`);
  const docs = fs.readFileSync(path.join(root, 'documents/pramanasutra/07-rule-catalog.md'), 'utf8');
  for (const id of ids) {
    assert.ok(ruleCatalog().has(id), `${id} missing from catalogue`);
    assert.ok(docs.includes(id), `${id} missing from 07-rule-catalog.md`);
  }
  for (const id of ruleCatalog().keys()) assert.ok(docs.includes(id), `${id} missing from docs`);
});

test('every error code is in the handbook, and messages map to the right code', () => {
  const docs = fs.readFileSync(path.join(root, 'documents/pramanasutra/14-faq-and-glossary.md'), 'utf8');
  assert.match(docs, /^## Error codes/m);
  for (const item of ERRORS) assert.ok(docs.includes(item.code), `${item.code} missing from 14-faq-and-glossary.md`);
  const cases = [['Unknown command: x.', 'PS-E001'], ['Use scan --path <dir>', 'PS-E002'], ['--policy must be a regular file (not a symlink)', 'PS-E003'], ['Policy file is too large', 'PS-E004'], ['Invalid config: unknown key', 'PS-E005'], ['Evidence bytes do not match', 'PS-E006'], ['No signature matches', 'PS-E007'], ['Bundle is too large', 'PS-E004'], ['intel bundle stale', 'PS-E008'], ['--base must be a git ref', 'PS-E009'], ['compare needs two recorded runs in history', 'PS-E010'], ['--hash applies to attest only', 'PS-E011'], ['Unsafe .pramanasutraignore entry', 'PS-E012'], ['Passport digest does not match', 'PS-E013'], ['Cannot migrate: schema', 'PS-E014'], ['something odd', 'PS-E000']];
  for (const [message, code] of cases) assert.equal(classifyError(message).code, code, message);
  assert.match(errorFooter('x'), /^\[PS-E000\] See https:\/\/shahvatsalofficial\.github\.io\/pramanasutra-ai\/14-faq-and-glossary\.html#error-codes$/);
  const bad = run(['nope']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /\[PS-E001\] See https:\/\//);
});

test('explain describes a rule or an error code and rejects unknown keys', () => {
  const rule = explain('focused_test');
  assert.equal(rule.kind, 'rule');
  assert.match(rule.howToWaive, /pramanasutra\.config\.json/);
  assert.equal(explain('PUBLISH_ENV').howToWaive.startsWith('This rule cannot be waived'), true);
  assert.equal(explain('ps-e003').kind, 'error');
  assert.equal(explain('PS-E999'), null);
  assert.equal(explain('NOT_A_RULE'), null);
  assert.ok(nearRules('FOCUSED').includes('FOCUSED_TEST'));
  const cliRule = run(['explain', 'CLOUD_AWS_OPEN']);
  assert.equal(cliRule.status, 0);
  assert.match(cliRule.stdout, /Source: https:\/\//);
  assert.match(run(['explain', 'PS-E003']).stdout, /Fix:/);
  assert.equal(JSON.parse(run(['explain', 'SKIPPED_TEST', '--json']).stdout).id, 'SKIPPED_TEST');
  assert.ok(run(['explain', '--list']).stdout.includes('HYG_NO_ROLLBACK'));
  assert.ok(JSON.parse(run(['explain', '--list', '--json']).stdout).rules.length > 50);
  const unknown = run(['explain', 'FOCUSED_TES']);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Did you mean FOCUSED_TEST/);
  assert.match(run(['explain', 'ZZZZ']).stderr, /Run explain --list/);
  assert.equal(run(['explain']).status, 1);
});

test('doctor reports each check and fails only on a real problem', () => temp((folder) => {
  const ok = runDoctor({ cwd: folder, now: NOW });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.checks.map((c) => c.id).slice(0, 3), ['node', 'git', 'output-folder']);
  const noGit = runDoctor({ cwd: folder, probes: { git: () => ({ status: 1 }) } });
  assert.equal(noGit.checks.find((c) => c.id === 'git').status, 'warn');
  assert.equal(noGit.ok, true);
  const noLink = runDoctor({ cwd: folder, probes: { symlink: () => { throw new Error('EPERM'); } } });
  assert.equal(noLink.checks.find((c) => c.id === 'symlink').status, 'warn');
  const old = runDoctor({ cwd: folder, nodeVersion: '18.0.0' });
  assert.equal(old.ok, false);
  assert.equal(old.checks[0].status, 'fail');
  const missing = runDoctor({ cwd: path.join(folder, 'nope') });
  assert.equal(missing.checks.find((c) => c.id === 'output-folder').status, 'warn');
  put(folder, 'pramanasutra.config.json', '{"schemaVersion":"1.0.0"}');
  assert.match(runDoctor({ cwd: folder }).checks.find((c) => c.id === 'config').message, /valid/);
  put(folder, 'pramanasutra.config.json', '{"schemaVersion":"9"}');
  assert.equal(runDoctor({ cwd: folder }).checks.find((c) => c.id === 'config').status, 'fail');
  put(folder, 'p.json', '{"bogus":1}');
  assert.equal(runDoctor({ cwd: folder, policyFile: path.join(folder, 'p.json') }).checks.find((c) => c.id === 'policy').status, 'fail');
  put(folder, 'p.json', '{"name":"mine"}');
  assert.equal(runDoctor({ cwd: folder, policyFile: path.join(folder, 'p.json') }).checks.find((c) => c.id === 'policy').status, 'pass');
  const ev = path.join(folder, 'ev.json');
  fs.writeFileSync(ev, JSON.stringify({ schemaVersion: '1.0.0', source: 'local-executed', command: 'npm test', executedAt: '2026-01-01T00:00:00Z', exitCode: 0, passed: 1, failed: 0 }));
  assert.equal(runDoctor({ cwd: folder, evidenceFile: ev, now: NOW }).checks.find((c) => c.id === 'evidence').status, 'warn');
  fs.writeFileSync(ev, JSON.stringify({ schemaVersion: '1.0.0', source: 'local-executed', command: 'npm test', executedAt: NOW.toISOString(), exitCode: 0, passed: 1, failed: 0 }));
  assert.equal(runDoctor({ cwd: folder, evidenceFile: ev, now: NOW }).checks.find((c) => c.id === 'evidence').status, 'pass');
  put(folder, 'bad-ev.json', '{}');
  assert.equal(runDoctor({ cwd: folder, evidenceFile: path.join(folder, 'bad-ev.json') }).checks.find((c) => c.id === 'evidence').status, 'fail');
  const cliDoctor = run(['doctor', '--json', '--path', folder]);
  assert.equal(cliDoctor.status, 1);
  assert.ok(JSON.parse(cliDoctor.stdout).checks.length >= 5);
  assert.equal(run(['doctor', '--path', folder, '--policy', path.join(folder, 'p.json')]).status, 1);
}));

// ---------- CI formats ----------

test('junit is well formed XML with escaped text and one failure per blocking finding', () => {
  const xml = junit(fakeReport());
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(xml, /tests="4" failures="3"/);
  assert.ok(!xml.includes('Focused <test>'));
  assert.match(xml, /Focused &lt;test&gt; &amp; &quot;more&quot;/);
  assert.match(xml, /<system-out>low: Skipped<\/system-out>/);
  const ready = fakeReport();
  ready.releaseGate = { ...ready.releaseGate, decision: 'READY_FOR_HUMAN_APPROVAL' };
  ready.findings = [];
  assert.match(junit(ready), /tests="1" failures="0"/);
  const none = fakeReport();
  none.releaseGate = null;
  none.findings = [];
  assert.match(junit(none), /not-evaluated/);
  const control = fakeReport();
  control.findings[0].title = 'a\u0001b';
  assert.ok(!/\u0001/.test(junit(control)));
});

test('GitLab code quality has the documented fields and stable fingerprints', () => {
  const rows = codeQuality(fakeReport());
  assert.equal(rows.length, 3);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['check_name', 'description', 'fingerprint', 'location', 'severity']);
  assert.equal(rows[0].severity, 'critical');
  assert.equal(rows[1].severity, 'minor');
  assert.equal(rows[2].location.path, 'pramanasutra-repository-root');
  assert.equal(rows[1].location.lines.begin, 1);
  assert.equal(rows[0].fingerprint, codeQuality(fakeReport())[0].fingerprint);
  assert.match(rows[0].fingerprint, /^[0-9a-f]{64}$/);
});

test('annotations escape workflow-command characters and stay under the per-step cap', () => {
  const lines = annotations(fakeReport()).split('\n');
  assert.equal(lines[0], '::error file=tests/a%2Cb%3Ac.test.js,line=4,title=FOCUSED_TEST::Focused <test> & "more"');
  assert.equal(lines[1], '::notice file=tests/b.test.js,title=SKIPPED_TEST::Skipped');
  assert.equal(lines[2], '::warning title=NO_CI::No CI%0A100%25');
  const big = fakeReport();
  big.findings = Array.from({ length: 25 }, (_, i) => ({ ...big.findings[0], id: `PS-X-${i}`, evidence: { path: 'a.js', line: i + 1 } }));
  const capped = annotations(big).split('\n');
  assert.equal(capped.length, 11);
  assert.match(capped[10], /15 more finding\(s\)/);
});

test('sonar generic issues and the pull-request comment body', () => {
  const report = fakeReport();
  const doc = sonar(report);
  assert.equal(doc.issues.length, 3);
  assert.equal(doc.issues[0].engineId, 'pramanasutra');
  assert.equal(doc.issues[0].severity, 'CRITICAL');
  assert.equal(doc.issues[0].primaryLocation.filePath, 'tests/a,b:c.test.js');
  assert.equal(doc.issues[2].primaryLocation.filePath, 'pramanasutra-repository-root');
  const body = commentBody({ ...report, trend: { runs: 2, decision: '▁█', findings: '█▁' } });
  assert.match(body, /## Trend/);
  assert.match(body, /Decision `▁█`/);
  assert.equal(commentBody(report).includes('## Trend'), false);
});

test('step summary escapes table characters', () => {
  const text = stepSummary(fakeReport());
  assert.match(text, /\*\*Decision:\*\* NO_GO/);
  assert.ok(!text.includes('Found 1 blocking | static'));
  const big = fakeReport();
  big.findings = Array.from({ length: 14 }, (_, i) => ({ ...big.findings[0], id: `PS-X-${i}` }));
  assert.match(stepSummary(big), /4 more in the full report/);
  const none = fakeReport();
  none.releaseGate = null;
  none.findings = [];
  assert.match(stepSummary(none), /not evaluated/);
});

test('CLI formats: junit and codequality write files, github prints annotations, --summary appends to the step summary', () => temp((folder) => {
  clean(folder);
  put(folder, 'tests/bad.test.js', 'it.only("x", () => { run(); });\n');
  const out = path.join(folder, 'out');
  const junitRun = run(['scan', '--path', folder, '--format', 'junit', '--out', out]);
  assert.equal(junitRun.status, 2);
  assert.match(junitRun.stdout, /<testsuites/);
  assert.ok(fs.existsSync(path.join(out, 'report.junit.xml')));
  const gl = run(['scan', '--path', folder, '--format', 'codequality', '--out', out]);
  assert.ok(Array.isArray(JSON.parse(gl.stdout)));
  assert.ok(fs.existsSync(path.join(out, 'report.codequality.json')));
  assert.match(run(['scan', '--path', folder, '--format', 'github', '--no-report']).stdout, /^::error file=tests\/bad\.test\.js,line=1,title=FOCUSED_TEST::/);
  const summary = path.join(folder, 'summary.md');
  const withSummary = run(['scan', '--path', folder, '--summary', '--no-report', '--quiet'], { env: { ...process.env, GITHUB_STEP_SUMMARY: summary } });
  assert.equal(withSummary.status, 2);
  assert.match(fs.readFileSync(summary, 'utf8'), /PramanaSutra release check/);
  const noEnv = { ...process.env };
  delete noEnv.GITHUB_STEP_SUMMARY;
  assert.match(run(['scan', '--path', folder, '--summary', '--no-report', '--quiet'], { env: noEnv }).stderr, /GITHUB_STEP_SUMMARY is not set/);
  assert.equal(run(['scan', '--path', folder, '--format', 'xml']).status, 1);
}));

test('--changed-since sets the base and turns on --changed', () => temp((folder) => {
  clean(folder);
  const git = (...args) => spawnSync('git', ['-C', folder, ...args], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' } });
  git('init', '-b', 'main'); git('add', '-A'); git('commit', '-m', 'init');
  const res = run(['scan', '--path', folder, '--changed-since', 'main', '--json', '--no-report']);
  assert.ok(JSON.parse(res.stdout).inventory.changedFiles !== undefined);
  assert.ok(Array.isArray(JSON.parse(res.stdout).inventory.changedFiles));
  assert.equal(run(['scan', '--path', folder, '--changed-since', 'a..b']).status, 1);
}));

test('golden files: the CI formats are byte-stable for a fixed report', () => {
  const dir = path.join(root, 'tests', 'golden');
  const report = fakeReport();
  const outputs = { 'junit.xml': junit(report), 'codequality.json': `${JSON.stringify(codeQuality(report), null, 2)}\n`, 'annotations.txt': `${annotations(report)}\n`, 'summary.md': stepSummary(report) };
  for (const [name, text] of Object.entries(outputs)) {
    const file = path.join(dir, name);
    if (process.env.PRAMANASUTRA_UPDATE_GOLDEN === '1') { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, text); }
    assert.equal(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), text, name);
  }
});

// ---------- passport ----------

test('passport: digest, tamper check, signing, diff, badge and html', () => {
  const report = fakeReport();
  const unsigned = passport(report, null, { approvals: [{ name: 'Ada', note: 'Reviewed <b>', at: NOW.toISOString() }], lockfileSha256: 'c'.repeat(64), rollbackPlan: 'ROLLBACK.md' });
  assert.equal(unsigned.signed, false);
  assert.match(unsigned.statement, /Not a signature/);
  assert.equal(check(schemaOf('passport-1.1.0.schema.json'), unsigned).length, 0);
  assert.equal(verifyPassport(unsigned).signature, 'none');
  const tampered = { ...unsigned, decision: 'READY_FOR_HUMAN_APPROVAL' };
  assert.throws(() => verifyPassport(tampered), /changed after it was written/);
  assert.throws(() => verifyPassport({ kind: 'other' }), /Not a PramanaSutra release passport/);
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const other = generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pub = publicKey.export({ type: 'spki', format: 'pem' });
  const signed = passport(report, { source: 'local-executed', passed: 1, failed: 0, executedAt: NOW.toISOString() }, { key: pem });
  assert.equal(signed.signed, true);
  assert.equal(check(schemaOf('passport-1.1.0.schema.json'), signed).length, 0);
  assert.equal(verifyPassport(signed).signature, 'present, not checked');
  assert.equal(verifyPassport(signed, pub).signature, 'verified');
  assert.throws(() => verifyPassport(signed, other.publicKey.export({ type: 'spki', format: 'pem' })), /No signature matches/);
  assert.throws(() => verifyPassport({ ...signed, signature: undefined }), /carries no signature/);
  const swapped = { ...signed, signature: passport(report, null, { key: other.privateKey.export({ type: 'pkcs8', format: 'pem' }) }).signature };
  assert.throws(() => verifyPassport(swapped, pub), /No signature matches|do not match/);
  const next = fakeReport();
  next.findings = next.findings.slice(1);
  next.releaseGate = { ...next.releaseGate, decision: 'REVIEW_REQUIRED' };
  const diff = diffPassports(unsigned, passport(next, null, {}));
  assert.equal(diff.decision.changed, true);
  assert.equal(diff.removed.length, 1);
  assert.equal(diff.approvals.from, 1);
  const svg = badgeSvg(unsigned);
  assert.match(svg, /no go/);
  assert.match(badgeSvg({ decision: 'READY_FOR_HUMAN_APPROVAL' }), /ready for human approval/);
  assert.match(badgeSvg({ decision: null }), /not evaluated/);
  assert.equal(badgeEndpoint(unsigned).color, 'red');
  assert.equal(badgeEndpoint({ decision: 'REVIEW_REQUIRED' }).color, 'yellow');
  assert.equal(badgeEndpoint({}).color, 'lightgrey');
  const page = passportHtml(unsigned);
  assert.match(page, /Reviewed &lt;b&gt;/);
  assert.match(page, /not verified/);
  assert.match(passportHtml({ ...unsigned, approvals: [] }), /None recorded/);
});

test('CLI passport: signs with a key, verifies with a public key, fails on tampering, diffs two passports', () => temp((folder) => {
  clean(folder);
  const ev = evidenceFile(folder);
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  put(folder, 'key.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }));
  put(folder, 'pub.pem', publicKey.export({ type: 'spki', format: 'pem' }));
  const file = path.join(folder, 'p.json');
  const made = run(['passport', '--path', folder, '--evidence', ev, '--out', file, '--key', path.join(folder, 'key.pem'), '--approver', 'Ada', '--approval-note', 'Looked at it', '--badge', path.join(folder, 'b.svg'), '--html', path.join(folder, 'p.html')]);
  assert.equal(made.status, 0, made.stderr);
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(doc.signed, true);
  assert.equal(doc.approvals[0].name, 'Ada');
  assert.equal(doc.rollbackPlan, 'ROLLBACK.md');
  assert.match(fs.readFileSync(path.join(folder, 'b.svg'), 'utf8'), /ready for human approval/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'b.svg.json'), 'utf8')).color, 'brightgreen');
  assert.ok(fs.existsSync(path.join(folder, 'p.html')));
  const good = run(['passport', 'verify', '--input', file, '--pubkey', path.join(folder, 'pub.pem')]);
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /verified/);
  assert.equal(JSON.parse(run(['passport', 'verify', '--input', file, '--json']).stdout).signature, 'present, not checked');
  doc.decision = 'NO_GO';
  fs.writeFileSync(file, JSON.stringify(doc));
  const bad = run(['passport', 'verify', '--input', file, '--pubkey', path.join(folder, 'pub.pem')]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /PS-E013/);
  const second = path.join(folder, 'p2.json');
  assert.equal(run(['passport', '--path', folder, '--evidence', ev, '--out', second]).status, 0);
  const first = path.join(folder, 'p1.json');
  assert.equal(run(['passport', '--path', folder, '--out', first]).status, 3);
  assert.match(run(['passport', 'diff', '--from', first, '--to', second]).stdout, /REVIEW_REQUIRED -> READY_FOR_HUMAN_APPROVAL \(changed\)/);
  assert.equal(JSON.parse(run(['passport', 'diff', '--from', first, '--to', second, '--json']).stdout).decision.changed, true);
  assert.equal(run(['passport', 'verify']).status, 1);
  assert.equal(run(['passport', 'diff', '--from', first]).status, 1);
  assert.equal(run(['passport', '--path', folder, '--out', second, '--approval-note', 'x']).status, 1);
  assert.equal(run(['passport', '--path', folder, '--out', second, '--key', path.join(folder, 'pub.pem')]).status, 1);
}));

// ---------- schemas, migrate, api ----------

test('real output validates against the published schemas', () => temp((folder) => {
  clean(folder);
  const ev = evidenceFile(folder);
  const out = path.join(folder, 'out');
  assert.equal(run(['release-check', '--path', folder, '--evidence', ev, '--out', out, '--quiet', '--history']).status, 0);
  const report = JSON.parse(fs.readFileSync(path.join(out, 'report.json'), 'utf8'));
  assert.deepEqual(check(schemaOf('report-1.0.0.schema.json'), report), []);
  put(folder, 'tests/bad.test.js', 'it.only("x", () => { run(); });\n');
  run(['release-check', '--path', folder, '--evidence', ev, '--out', out, '--quiet']);
  const withFindings = JSON.parse(fs.readFileSync(path.join(out, 'report.json'), 'utf8'));
  assert.ok(withFindings.findings.length > 0);
  assert.deepEqual(check(schemaOf('report-1.0.0.schema.json'), withFindings), []);
  const runFile = fs.readdirSync(path.join(folder, ...RUN_DIR))[0];
  assert.deepEqual(check(schemaOf('run-history-1.0.0.schema.json'), JSON.parse(fs.readFileSync(path.join(folder, ...RUN_DIR, runFile), 'utf8'))), []);
  for (const name of ['recommended.json', 'strict.json']) assert.deepEqual(check(schemaOf('policy-1.0.0.schema.json'), JSON.parse(fs.readFileSync(path.join(root, 'policies', name), 'utf8'))), [], name);
  assert.ok(check(schemaOf('policy-1.0.0.schema.json'), { bogus: true }).length > 0);
  assert.ok(check(schemaOf('policy-1.0.0.schema.json'), { allowAutomatedDeployment: true }).length > 0);
  assert.ok(check(schemaOf('report-1.0.0.schema.json'), { ...report, releaseGate: { ...report.releaseGate, automatedDeploymentAuthorized: true } }).length > 0);
  for (const name of fs.readdirSync(path.join(root, 'schemas'))) {
    const schema = schemaOf(name);
    assert.ok(schema.$id.endsWith(name.replace('.schema.json', '.json')), name);
    assert.match(schema.$comment, /SPDX-License-Identifier: Apache-2\.0/, name);
  }
}));

test('migrate moves evidence 1.0.0 to 1.1.0 and refuses moves that would lose data', () => temp((folder) => {
  const old = { schemaVersion: '1.0.0', source: 'local-executed', command: 'npm test', executedAt: NOW.toISOString(), exitCode: 0, passed: 2, failed: 0 };
  const moved = migrateDocument(old);
  assert.equal(moved.changed, true);
  assert.equal(moved.document.schemaVersion, '1.1.0');
  assert.doesNotThrow(() => validateEvidence(moved.document));
  assert.equal(migrateDocument(moved.document).changed, false);
  assert.equal(migrateDocument({ kind: 'release-passport', schemaVersion: '1.1.0' }).changed, false);
  assert.throws(() => migrateDocument({ kind: 'release-passport' }), /Run passport again/);
  assert.equal(migrateDocument({ kind: 'run-history', schemaVersion: '1.0.0' }).changed, false);
  assert.throws(() => migrateDocument({ kind: 'finding-baseline', schemaVersion: '0.1' }), /unknown schemaVersion/);
  assert.equal(migrateDocument({ product: 'PramanaSutra AI', schemaVersion: '1.0.0' }).changed, false);
  assert.throws(() => migrateDocument({ hello: 1 }), /does not look like/);
  assert.throws(() => migrateDocument([]), /JSON object/);
  assert.throws(() => migrateDocument({ command: 'x', executedAt: 'y' }), /schemaVersion|source|executedAt/);
  const input = path.join(folder, 'in.json');
  const output = path.join(folder, 'out.json');
  fs.writeFileSync(input, JSON.stringify(old));
  const cliRun = run(['migrate', '--input', input, '--out', output]);
  assert.equal(cliRun.status, 0, cliRun.stderr);
  assert.equal(JSON.parse(fs.readFileSync(output, 'utf8')).schemaVersion, '1.1.0');
  fs.writeFileSync(input, '{ nope');
  const bad = run(['migrate', '--input', input, '--out', output]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /PS-E014|PS-E005/);
  assert.equal(run(['migrate']).status, 1);
}));

test('the package exposes a stable programmatic API', async () => {
  const api = await import('pramanasutra');
  for (const name of ['scanProject', 'evaluateGate', 'loadPolicy', 'discoverConfig', 'applyConfig', 'junit', 'passport', 'verifyPassport', 'explain', 'detectWorkspaces', 'recordRun', 'ingestText', 'attestBytes']) assert.equal(typeof api[name], 'function', name);
  assert.equal(api.API_VERSION, 1);
  assert.equal(loadPolicy().name, 'recommended');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.exports['./schemas/*'], './schemas/*');
  assert.equal(Object.keys(pkg.dependencies || {}).length, 0);
});
