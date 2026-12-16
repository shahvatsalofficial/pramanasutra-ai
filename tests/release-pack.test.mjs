import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ingestText } from '../packages/cli/lib/ingest.mjs';
import { attestBytes, verifyAttestation } from '../packages/cli/lib/attest.mjs';
import { handleMcp } from '../packages/cli/lib/mcp.mjs';
import { scanProject, evaluateGate } from '../packages/cli/lib/scanner.mjs';
import { classifyEvidence, loadEvidence } from '../packages/cli/lib/evidence.mjs';
import { signRelease, verifyRelease } from '../scripts/verify-release.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages', 'cli', 'bin', 'pramanasutra.mjs');
const temp = (callback) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pramanasutra-pack-'));
  try { return callback(folder); } finally { fs.rmSync(folder, { recursive: true, force: true }); }
};
const put = (base, rel, content) => {
  const dest = path.join(base, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content);
};
const run = (args, options = {}) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', ...options });
const pin = 'a'.repeat(40);

function clean(folder) {
  put(folder, 'LICENSE', 'Apache-2.0\n');
  put(folder, '.github/workflows/ci.yml', `name: CI\njobs:\n  t:\n    steps:\n      - uses: actions/checkout@${pin}\n`);
  put(folder, 'tests/a.test.js', 'test("a", () => {});\n');
  put(folder, 'package.json', '{"name":"demo","engines":{"node":">=20"}}\n');
}

test('ingest reads junit, trx, tap, jest, mocha, pytest and go', () => {
  const junit = ingestText('<testsuites><testcase><failure></failure></testcase><testcase></testcase><testcase><skipped></skipped></testcase></testsuites>');
  assert.equal(junit.failed, 1);
  assert.equal(junit.passed, 1);
  assert.equal(junit.skipped, 1);
  const trx = ingestText('<Counters passed="3" failed="1" notExecuted="2" />', 'trx');
  assert.deepEqual([trx.passed, trx.failed, trx.skipped], [3, 1, 2]);
  const tap = ingestText('TAP version 13\nok 1\nnot ok 2\nok 3 # skip later\n');
  assert.deepEqual([tap.passed, tap.failed, tap.skipped], [1, 1, 1]);
  const jest = ingestText('{"numPassedTests":4,"numFailedTests":0,"numPendingTests":1}');
  assert.equal(jest.passed, 4);
  const mocha = ingestText('{"stats":{"passes":2,"failures":0,"pending":0}}');
  assert.equal(mocha.command, 'ingest mocha');
  const pytest = ingestText('{"summary":{"passed":2,"failed":1,"skipped":0}}', 'pytest');
  assert.equal(pytest.failed, 1);
  const go = ingestText('{"Action":"pass","Test":"A"}\nnot json\n{"Action":"fail","Test":"B"}\n{"Action":"skip","Test":"C"}\n');
  assert.deepEqual([go.passed, go.failed, go.skipped], [1, 1, 1]);
});

test('ingest reads axe, lighthouse and stryker without running them', () => {
  const cleanAxe = ingestText('{"violations":[]}');
  assert.equal(cleanAxe.failed, 0);
  assert.equal(cleanAxe.command, 'ingest axe');
  const axe = ingestText('{"violations":[{"impact":"critical"},{"impact":"minor"}]}', 'axe');
  assert.equal(axe.failed, 1);
  const light = ingestText('{"categories":{"performance":{"score":0.2}}}');
  assert.equal(light.failed, 1);
  assert.throws(() => ingestText('{"categories":{}}', 'lighthouse'), /performance score/);
  const mutants = ingestText('{"mutants":[{"status":"Killed"},{"status":"Survived"}]}');
  assert.equal(mutants.failed, 1);
  assert.equal(mutants.passed, 1);
});

test('ingest refuses an unknown report', () => {
  assert.throws(() => ingestText('hello'), /Could not detect/);
  assert.throws(() => ingestText('<Counters />', 'trx'), /Counters/);
  assert.throws(() => ingestText('{}', 'nope'), /Unsupported format/);
});

test('cli ingest writes evidence and does not execute the report', () => temp((folder) => {
  put(folder, 'junit.xml', '<testcase></testcase><testcase><failure></failure></testcase>');
  const out = path.join(folder, 'ev.json');
  const res = run(['ingest', '--input', path.join(folder, 'junit.xml'), '--out', out]);
  assert.equal(res.status, 2, res.stderr);
  const ev = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(ev.source, 'local-executed');
  assert.equal(ev.failed, 1);
  assert.match(res.stdout, /runner was not executed/);
}));

test('local attestation matches bytes and fails after a change', () => temp((folder) => {
  const file = path.join(folder, 'ev.json');
  fs.writeFileSync(file, '{"ok":true}');
  const doc = attestBytes(fs.readFileSync(file));
  assert.equal(doc.type, 'local-sha256');
  assert.match(doc.note, /Not Sigstore/);
  assert.equal(verifyAttestation(fs.readFileSync(file), doc).ok, true);
  assert.throws(() => verifyAttestation(Buffer.from('{"ok":false}'), doc), /do not match/);
  assert.throws(() => verifyAttestation(fs.readFileSync(file), { type: 'sigstore' }), /not bundled/);
  const out = path.join(folder, 'att.json');
  assert.equal(run(['attest', '--evidence', file, '--out', out]).status, 0);
  fs.writeFileSync(file, '{"ok":false}');
  const checked = run(['verify', '--evidence', file, '--attestation', out]);
  assert.equal(checked.status, 1);
  assert.match(checked.stderr, /do not match/);
}));

test('attestation hash is sha256, sha384, or sha512', () => {
  const bytes = Buffer.from('evidence');
  assert.throws(() => attestBytes(bytes, 'sha1'), /sha256, sha384, or sha512/);
  const doc = attestBytes(bytes, 'sha512');
  assert.equal(doc.type, 'local-hash');
  assert.equal(doc.algorithm, 'sha512');
  assert.equal(verifyAttestation(bytes, doc).algorithm, 'sha512');
  assert.throws(() => verifyAttestation(bytes, { ...doc, extra: true }), /Unknown attestation field/);
});

test('evidence and ingest reject a NUL and an overlong field', () => temp((folder) => {
  const file = path.join(folder, 'ev.json');
  fs.writeFileSync(file, JSON.stringify({
    schemaVersion: '1.0.0', source: 'local-executed', command: 'x\0', executedAt: new Date().toISOString(),
    exitCode: 0, passed: 1, failed: 0
  }));
  assert.throws(() => loadEvidence(file), /command/);
  assert.throws(() => ingestText('ok\0', 'tap'), /NUL/);
}));

test('ed25519 release signature matches the bytes and fails after a change', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'pem' });
  const priv = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const bytes = Buffer.from('tarball');
  const signature = signRelease(priv, bytes);
  assert.equal(verifyRelease(pub, bytes, signature), true);
  assert.throws(() => verifyRelease(pub, Buffer.from('tarball!'), signature), /does not match/);
});

test('strict policy refuses a hand-typed github object; recommended does not', () => temp((folder) => {
  clean(folder);
  const report = scanProject(folder);
  report.inventory.head = null;
  const evidence = {
    schemaVersion: '1.0.0', source: 'ci-ingested', command: 'ci', executedAt: new Date().toISOString(),
    exitCode: 0, passed: 2, failed: 0, skipped: 0, environment: null, commit: null,
    github: { repository: 'o/r', sha: 'abc', runId: '1', workflow: 'ci' }
  };
  const strict = JSON.parse(fs.readFileSync(path.join(root, 'policies', 'strict.json'), 'utf8'));
  const blocked = evaluateGate(report, evidence, strict, { attestationOk: false });
  assert.equal(blocked.decision, 'REVIEW_REQUIRED');
  assert.match(blocked.reasons.join(' '), /typed by hand/);
  const allowed = evaluateGate(report, evidence, { ...strict, name: 'recommended', blockOnSkippedTests: false }, { attestationOk: false });
  assert.equal(allowed.decision, 'READY_FOR_HUMAN_APPROVAL');
  const bound = evaluateGate(report, evidence, strict, { attestationOk: true });
  assert.equal(bound.decision, 'READY_FOR_HUMAN_APPROVAL');
}));

test('skipped tests that outnumber passes stay inconclusive', () => {
  const state = classifyEvidence({
    source: 'local-executed', command: 'x', executedAt: new Date().toISOString(),
    exitCode: 0, passed: 1, failed: 0, skipped: 4
  });
  assert.equal(state.state, 'inconclusive');
});

test('pattern checks catch a token, an unpinned action, hidden text, old node, an open network, a floating base and a database password', () => temp((folder) => {
  clean(folder);
  const token = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
  put(folder, 'src/a.js', `const x = "${token}";\n`);
  put(folder, '.github/workflows/bad.yml', 'jobs:\n  t:\n    steps:\n      - uses: actions/checkout@v4\n');
  put(folder, 'src/b.js', `const y = "hi${String.fromCharCode(0x200b)}";\n`);
  put(folder, 'package.json', '{"engines":{"node":">=18"}}\n');
  put(folder, 'main.tf', 'cidr = "0.0.0.0/0"\n');
  put(folder, 'Dockerfile', 'FROM node:latest\n');
  put(folder, 'db.sql', `select '${['postgres', '://user:secret@host/db'].join('')}';\n`);
  const report = scanProject(folder);
  const ids = new Set(report.findings.map((item) => item.ruleId));
  for (const id of ['SECRET_PATTERN', 'UNPINNED_ACTION', 'HIDDEN_UNICODE', 'NODE_EOL', 'PUBLIC_NETWORK', 'FLOATING_BASE', 'DB_CREDENTIAL']) {
    assert.ok(ids.has(id), id);
  }
  const secret = report.findings.find((item) => item.ruleId === 'SECRET_PATTERN');
  assert.equal(JSON.stringify(secret).includes(token), false);
  assert.equal(report.capabilities.securityScan, 'pattern-only');
  assert.match(report.limitations.join(' '), /No CVE database/);
}));

test('a workspace package with no tests cannot reach ready', () => temp((folder) => {
  clean(folder);
  put(folder, 'package.json', '{"name":"demo","workspaces":["packages/*"],"engines":{"node":">=20"}}\n');
  put(folder, 'packages/web/index.js', 'export const n = 1;\n');
  const report = scanProject(folder);
  report.inventory.head = null;
  assert.ok(report.findings.some((item) => item.ruleId === 'PACKAGE_NO_TESTS'));
  const evidence = {
    source: 'local-executed', command: 'x', executedAt: new Date().toISOString(),
    exitCode: 0, passed: 1, failed: 0, skipped: 0
  };
  assert.equal(evaluateGate(report, evidence).decision, 'REVIEW_REQUIRED');
}));

test('passport is unsigned and export is a map, not a certification', () => temp((folder) => {
  clean(folder);
  const passport = path.join(folder, 'passport.json');
  const map = path.join(folder, 'map.json');
  const evidence = path.join(folder, 'ev.json');
  fs.writeFileSync(evidence, JSON.stringify({
    schemaVersion: '1.0.0', source: 'local-executed', command: 'ingest axe', executedAt: new Date().toISOString(),
    exitCode: 0, passed: 1, failed: 0, skipped: 0
  }));
  const left = run(['passport', '--path', folder, '--out', passport, '--evidence', evidence]);
  assert.equal(left.status, 0, left.stderr + left.stdout);
  const doc = JSON.parse(fs.readFileSync(passport, 'utf8'));
  assert.equal(doc.signed, false);
  assert.match(doc.statement, /Not a signature/);
  assert.equal(run(['export', '--path', folder, '--out', map]).status, 0);
  const exported = JSON.parse(fs.readFileSync(map, 'utf8'));
  assert.equal(exported.notACertification, true);
  assert.match(exported.statement, /Not a SOC 2/);
}));

test('ask and mcp answer from a local report only', () => temp((folder) => {
  const report = { toolVersion: '0.5.0', releaseGate: { decision: 'REVIEW_REQUIRED' }, findings: [] };
  const file = path.join(folder, 'report.json');
  fs.writeFileSync(file, JSON.stringify(report));
  const asked = run(['ask', '--report', file, '--question', 'ship?']);
  assert.equal(asked.status, 0, asked.stderr);
  assert.match(asked.stdout, /REVIEW_REQUIRED/);
  assert.match(asked.stdout, /local report only/);
  const listed = handleMcp({ jsonrpc: '2.0', id: 7, method: 'tools/list' }, report);
  assert.equal(listed.result.tools[0].name, 'ask');
  assert.equal(handleMcp({ jsonrpc: '2.0', method: 'notifications/initialized' }, report), null);
  assert.equal(handleMcp({ jsonrpc: '2.0', id: 8, method: 'nope' }, report).error.code, -32601);
  const piped = run(['mcp', '--report', file], { input: '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n' });
  assert.equal(piped.status, 0, piped.stderr);
  assert.match(piped.stdout, /pramanasutra/);
}));

test('docker and homebrew files do not claim a published image or tap', () => {
  const docker = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  assert.match(docker, /node:22-alpine@sha256:[0-9a-f]{64}/);
  assert.equal(docker.includes(':latest'), false);
  const formula = fs.readFileSync(path.join(root, 'packaging', 'homebrew', 'pramanasutra.rb'), 'utf8');
  assert.match(formula, /not in a tap/);
  assert.match(formula, /brew install was not run/);
  assert.match(formula, /pramanasutra-0\.8\.1\.tgz/);
  assert.match(formula, /sha256 "e980f8eeb5dea97ae2afd7dbbf90432cd745563a4aa04481c33665c903cc426e"/);
});
