// SPDX-License-Identifier: Apache-2.0
// Copyright (c) Vatsal Shah

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { installOfflineGuard, networkContacts, approvalOf, approvalFresh, auditFramework } from '../packages/cli/lib/trust.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages', 'cli', 'bin', 'pramanasutra.mjs');
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('doctor --network lists no contacts', () => {
  const res = run(['doctor', '--network', '--json']);
  assert.equal(res.status, 0, res.stderr);
  const doc = JSON.parse(res.stdout);
  assert.deepEqual(doc.network.contacts, []);
  assert.equal(doc.network.offline, true);
  assert.deepEqual(networkContacts().contacts, []);
});

test('offline guard rejects a socket', () => {
  const before = net.connect;
  installOfflineGuard();
  assert.throws(() => net.connect(1, '127.0.0.1'), /Offline mode blocks this socket/);
  net.connect = before;
});

test('verify-self stays offline and is not Sigstore', () => {
  const res = run(['verify-self', '--json']);
  assert.equal(res.status, 0, res.stderr);
  const doc = JSON.parse(res.stdout);
  assert.equal(doc.sigstore, false);
  assert.equal(doc.publicKeyPresent, true);
  assert.deepEqual(doc.contacts, []);
});

test('approve goes stale when the report bytes change', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-approve-'));
  const report = path.join(dir, 'report.json');
  const approval = path.join(dir, 'approval.json');
  fs.writeFileSync(report, '{"ok":true}\n');
  const wrote = run(['approve', '--report', report, '--approver', 'Ada', '--out', approval, '--commit', 'abc']);
  assert.equal(wrote.status, 0, wrote.stderr);
  const fresh = run(['approve', 'check', '--report', report, '--approval', approval, '--json']);
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.equal(JSON.parse(fresh.stdout).fresh, true);
  fs.writeFileSync(report, '{"ok":false}\n');
  const stale = run(['approve', 'check', '--report', report, '--approval', approval]);
  assert.equal(stale.status, 2, stale.stderr);
  assert.match(stale.stdout, /Stale/);
  const record = approvalOf('{"ok":true}\n', 'Ada', 'abc');
  assert.equal(approvalFresh(record, '{"ok":true}\n'), true);
  assert.equal(approvalFresh(record, '{"ok":false}\n'), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('waive writes a ticketed waiver and audit refuses to certify', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-waive-'));
  const out = path.join(dir, 'pramanasutra.config.json');
  const res = run(['waive', 'SKIPPED_TEST', '--path', 'tests/**', '--owner', 'Ada', '--expires', '2026-12-31', '--reason', 'Waiting on a fixture owner', '--ticket', 'OPS-12', '--out', out]);
  assert.equal(res.status, 0, res.stderr);
  const cfg = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(cfg.waivers[0].ticket, 'OPS-12');
  assert.equal(cfg.waivers[0].rule, 'SKIPPED_TEST');
  const audit = run(['audit', '--framework', 'soc2', '--json']);
  assert.equal(audit.status, 0, audit.stderr);
  const doc = JSON.parse(audit.stdout);
  assert.equal(doc.certifies, false);
  assert.equal(doc.mapVersion, '2026-12-17');
  assert.ok(doc.controls.some((item) => item.state === 'missing'));
  assert.equal(auditFramework('cra').certifies, false);
  assert.throws(() => auditFramework('gold'), /Unknown framework/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('intel export copies a bundle and does not claim a download', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-intel-'));
  const bundle = path.join(dir, 'in.json');
  const dest = path.join(dir, 'usb');
  fs.writeFileSync(bundle, JSON.stringify({ generatedAt: '2026-12-01T00:00:00.000Z', known: [] }));
  const res = run(['intel', 'export', '--bundle', bundle, '--out', dest]);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /No download/);
  assert.ok(fs.existsSync(path.join(dest, 'bundle.json')));
  const handoff = JSON.parse(fs.readFileSync(path.join(dest, 'handoff.json'), 'utf8'));
  assert.equal(handoff.offline, true);
  assert.ok(handoff.ageDays > 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
