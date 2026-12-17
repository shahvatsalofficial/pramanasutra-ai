// SPDX-License-Identifier: Apache-2.0
// Copyright (c) Vatsal Shah

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const FRAMEWORKS = {
  soc2: [
    { id: 'CC7.2', state: 'partial', evidence: 'The scanner lists focused tests, skipped tests and secret-shaped strings. It does not watch a running system.' },
    { id: 'CC6.1', state: 'missing', evidence: 'This tool does not authenticate people or grant access.' },
    { id: 'CC8.1', state: 'partial', evidence: 'release-check reads evidence you supply. It does not prove a change-management ticket exists.' }
  ],
  iso27001: [
    { id: 'A.8.25', state: 'partial', evidence: 'Rules cover tests, CI files and pinned actions. They are not an ISMS.' },
    { id: 'A.8.8', state: 'partial', evidence: 'intel verify checks a bundle you carry in. The tool does not download an advisory feed.' }
  ],
  'nist-ssdf': [
    { id: 'PW.7', state: 'partial', evidence: 'NO_TESTS, SKIPPED_TEST and NO_CI are local file checks.' },
    { id: 'PW.8', state: 'partial', evidence: 'FOCUSED_TEST, SECRET_PATTERN and HIDDEN_UNICODE are pattern checks.' },
    { id: 'PO.3', state: 'partial', evidence: 'UNPINNED_ACTION and NODE_EOL read files you already have.' }
  ],
  slsa: [
    { id: 'provenance', state: 'partial', evidence: 'The publish workflow runs npm publish --provenance. That is registry provenance, not a SLSA level.' },
    { id: 'hermetic', state: 'missing', evidence: 'Two builds are not compared for a byte-identical tarball in CI.' }
  ],
  asvs: [
    { id: 'V14.1', state: 'partial', evidence: 'Workflow files are scanned for unpinned actions. This is not an ASVS assessment.' }
  ],
  cra: [
    { id: 'vulnerability-handling', state: 'partial', evidence: 'SECURITY.md names a private reporting URL and a reply target.' },
    { id: 'conformity', state: 'missing', evidence: 'Nothing here is a conformity assessment or a CE mark.' }
  ]
};

/** What a normal command would contact. The default list is empty. */
export function networkContacts() {
  return {
    offline: true,
    contacts: [],
    note: 'doctor, scan, release-check, faq, verify-self, approve and audit open no socket. npm install talks to the registry. That install is not one of these commands.'
  };
}

/** Replace outbound socket entry points. Call only when the operator asked for offline mode. */
export function installOfflineGuard() {
  const fail = () => {
    const error = new Error('Offline mode blocks this socket. The process was started with --offline or PRAMANASUTRA_OFFLINE=1.');
    error.code = 'PRAMANASUTRA_OFFLINE';
    throw error;
  };
  net.Socket.prototype.connect = fail;
  net.connect = fail;
  net.createConnection = fail;
  return true;
}

/** Local package facts. The public key file is a trust hint, not a signature of this install. */
export function verifySelf(root) {
  const pkgPath = path.join(root, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const keyPath = path.join(root, 'packaging', 'keys', 'release-ed25519.pub.pem');
  let publicKeyPresent = false;
  try {
    const text = fs.readFileSync(keyPath, 'utf8');
    publicKeyPresent = text.includes('PUBLIC KEY');
  } catch { publicKeyPresent = false; }
  return {
    name: pkg.name,
    version: pkg.version,
    offline: true,
    contacts: [],
    publicKeyPresent,
    sigstore: false,
    provenance: 'npm publish --provenance on the GitHub publish workflow',
    note: publicKeyPresent
      ? 'Public key file is present. It does not prove this folder matches a signed release. Not Sigstore.'
      : 'Public key file is not in this install. Check the repository copy. Not Sigstore.'
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One waiver object. The config loader still enforces rule ids, length and the 366-day cap. */
export function waiverEntry({ rule, glob, reason, owner, expires, ticket }) {
  if (typeof rule !== 'string' || !/^[A-Z][A-Z0-9_]{2,60}$/.test(rule)) throw new Error('waive needs a rule id such as SKIPPED_TEST');
  if (typeof glob !== 'string' || !glob.trim() || glob.length > 200) throw new Error('--path must be a glob of at most 200 characters');
  if (typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 500 || /[\0\r\n]/.test(reason)) throw new Error('--reason must be one line of 10 to 500 characters');
  if (typeof owner !== 'string' || !owner.trim() || owner.length > 100 || /[\0\r\n]/.test(owner)) throw new Error('--owner must be one line of at most 100 characters');
  if (!DAY.test(expires || '')) throw new Error('--expires must be YYYY-MM-DD');
  const entry = { rule, path: glob.trim(), reason: reason.trim(), owner: owner.trim(), expires };
  if (ticket !== undefined && ticket !== '') {
    if (typeof ticket !== 'string' || ticket.length < 3 || ticket.length > 200 || /[\0\r\n]/.test(ticket)) throw new Error('--ticket must be one line of 3 to 200 characters');
    entry.ticket = ticket.trim();
  }
  return entry;
}

/** Insert a waiver into a config file. Creates a minimal file when none exists. */
export function writeWaiverFile(file, entry) {
  let data = { schemaVersion: '1.0.0', waivers: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Config file must be a JSON object');
    data = parsed;
    if (!Array.isArray(data.waivers)) data.waivers = [];
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  data.waivers.push(entry);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return data.waivers.length;
}

/** Bind a name to the exact report bytes. A later edit makes the record stale. */
export function approvalOf(reportText, asName, commit = '') {
  if (typeof asName !== 'string' || !asName.trim() || asName.length > 100 || /[\0\r\n]/.test(asName)) throw new Error('--as must be one line of at most 100 characters');
  if (typeof commit !== 'string' || commit.length > 80 || /[\0\r\n]/.test(commit)) throw new Error('--commit must be one line of at most 80 characters');
  const body = Buffer.isBuffer(reportText) ? reportText : Buffer.from(String(reportText));
  return {
    schemaVersion: '1.0.0',
    reportSha256: createHash('sha256').update(body).digest('hex'),
    as: asName.trim(),
    commit,
    at: new Date().toISOString(),
    offline: true,
    signature: 'none',
    note: 'Bound to these report bytes. Not Sigstore. Edit the report and this record is stale.'
  };
}

export function approvalFresh(record, reportText) {
  if (!record || typeof record.reportSha256 !== 'string') return false;
  const body = Buffer.isBuffer(reportText) ? reportText : Buffer.from(String(reportText));
  return record.reportSha256 === createHash('sha256').update(body).digest('hex');
}

/** Static control map. Supports an audit. Does not certify. */
export function auditFramework(name) {
  const key = String(name || '').toLowerCase();
  const controls = FRAMEWORKS[key];
  if (!controls) throw new Error('Unknown framework. Use soc2, iso27001, nist-ssdf, slsa, asvs, or cra.');
  return {
    framework: key,
    mapVersion: '2026-12-17',
    certifies: false,
    note: 'Supports your audit. Does not certify compliance. Control ids are names, not a copy of the standard.',
    controls
  };
}

/** Copy a bundle you already have. No download. */
export function exportBundle(bytes, generatedAt, outDir) {
  const when = new Date(generatedAt);
  if (Number.isNaN(when.getTime())) throw new Error('generatedAt is not a date');
  const ageDays = Math.round(((Date.now() - when.getTime()) / 86400000) * 10) / 10;
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'bundle.json'), bytes);
  const handoff = {
    generatedAt,
    ageDays,
    offline: true,
    note: 'Copy of a bundle you already had. Carry this folder on removable media. On the other machine run intel verify with your public key. This command did not download anything.'
  };
  fs.writeFileSync(path.join(outDir, 'handoff.json'), `${JSON.stringify(handoff, null, 2)}\n`);
  return handoff;
}
