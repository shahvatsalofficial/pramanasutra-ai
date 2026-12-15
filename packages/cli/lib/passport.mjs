/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 */

import { createHash } from 'node:crypto';
import { signEvidence, verifySignedEvidence } from './attest.mjs';
import { escapeHtml } from './report.mjs';

const MAP = [
  { ruleId: 'FOCUSED_TEST', ssdf: 'PW.8', note: 'A focused test can hide the rest of the suite. This is a mapping, not a control test.' },
  { ruleId: 'IGNORED_TESTS', ssdf: 'PW.8', note: 'Ignored test paths were not inspected.' },
  { ruleId: 'SKIPPED_TEST', ssdf: 'PW.7', note: 'A skip is visible. It is not proof the case was run.' },
  { ruleId: 'NO_TESTS', ssdf: 'PW.7', note: 'No test files were recognised.' },
  { ruleId: 'NO_CI', ssdf: 'PW.7', note: 'No recognised pipeline file was found.' },
  { ruleId: 'SECRET_PATTERN', ssdf: 'PW.8', note: 'A credential-shaped string was seen. Rotate it if it is real.' },
  { ruleId: 'UNPINNED_ACTION', ssdf: 'PO.3', note: 'A GitHub Action is not pinned to a commit.' },
  { ruleId: 'HIDDEN_UNICODE', ssdf: 'PW.8', note: 'A hidden direction or zero-width character was seen.' },
  { ruleId: 'NODE_EOL', ssdf: 'PO.3', note: 'The declared Node range includes a release that is end of life in this tool snapshot.' },
  { ruleId: 'PACKAGE_NO_TESTS', ssdf: 'PW.7', note: 'A workspace package has no detected tests.' }
];

export function controlMap(report) {
  const seen = new Set((report.findings || []).map((item) => item.ruleId));
  return {
    kind: 'control-map',
    notACertification: true,
    statement: 'Names of practices these rules relate to. Not a SOC 2, ISO 27001, NIST, SLSA or CRA audit.',
    mappings: MAP.map((item) => ({ ...item, observed: seen.has(item.ruleId) }))
  };
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
const bodyOf = (doc) => { const { digest, signature, ...rest } = doc; return rest; };
const digestOf = (doc) => createHash('sha256').update(canonical(bodyOf(doc))).digest('hex');

/**
 * Builds the release passport. It is a local summary of one gate run.
 * `approvals` are names an operator typed. The tool does not verify who they are.
 */
export function passport(report, evidence, { approvals = [], lockfileSha256 = null, rollbackPlan = null, key = null, sbomSha256 = null } = {}) {
  const doc = {
    kind: 'release-passport',
    schemaVersion: '1.1.0',
    signed: false,
    statement: 'Unsigned local summary of one gate run. Not a signature, not a deploy order and not an audit. Approvals are names an operator typed, not verified identities.',
    toolVersion: report.toolVersion,
    generatedAt: report.generatedAt,
    commit: (report.inventory && report.inventory.head) || null,
    decision: report.releaseGate ? report.releaseGate.decision : null,
    evidenceState: report.releaseGate ? report.releaseGate.evidenceState : null,
    findingIds: report.findings.map((item) => item.id),
    intel: report.intel ? { generatedAt: report.intel.generatedAt || null, state: report.intel.state || (report.intel.review ? 'review' : 'ok') } : null,
    lockfileSha256,
    sbomSha256,
    rollbackPlan,
    approvals: approvals.slice(0, 20)
  };
  if (evidence) doc.evidence = { source: evidence.source, passed: evidence.passed, failed: evidence.failed, skipped: evidence.skipped ?? 0, executedAt: evidence.executedAt };
  doc.digest = digestOf(doc);
  if (key) {
    doc.signed = true;
    doc.statement = 'Local summary of one gate run, signed with a key the operator supplied. Not Sigstore, not a deploy order and not an audit. Approvals are names an operator typed, not verified identities.';
    doc.digest = digestOf(doc);
    doc.signature = signEvidence(Buffer.from(canonical(bodyOf(doc))), key, 'release-passport');
  }
  return doc;
}

/** Checks the digest, and the Ed25519 signature when there is one and a public key is supplied. */
export function verifyPassport(doc, publicKeyPem = null) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc) || doc.kind !== 'release-passport') throw new Error('Not a PramanaSutra release passport');
  if (typeof doc.digest !== 'string' || doc.digest !== digestOf(doc)) throw new Error('Passport digest does not match its content. The passport was changed after it was written.');
  if (!doc.signed) return { ok: true, signed: false, signature: 'none', note: 'Digest matches. The passport is unsigned, so anyone who can edit it can rewrite the digest too.' };
  if (!doc.signature) throw new Error('Passport says it is signed and carries no signature.');
  if (!publicKeyPem) return { ok: true, signed: true, signature: 'present, not checked', note: 'Digest matches. Pass --pubkey to check the signature.' };
  const proof = verifySignedEvidence(Buffer.from(canonical(bodyOf(doc))), doc.signature, publicKeyPem);
  return { ok: true, signed: true, signature: 'verified', keyid: proof.keyid, note: 'Digest and Ed25519 signature match the key you supplied. You choose which key to trust. Not Sigstore.' };
}

export function diffPassports(a, b) {
  verifyPassport(a); verifyPassport(b);
  const before = new Set(a.findingIds || []);
  const after = new Set(b.findingIds || []);
  return {
    decision: { from: a.decision, to: b.decision, changed: a.decision !== b.decision },
    evidenceState: { from: a.evidenceState, to: b.evidenceState },
    added: [...after].filter((id) => !before.has(id)),
    removed: [...before].filter((id) => !after.has(id)),
    approvals: { from: (a.approvals || []).length, to: (b.approvals || []).length }
  };
}

const COLOR = { READY_FOR_HUMAN_APPROVAL: '#1a7f37', REVIEW_REQUIRED: '#9a6700', NO_GO: '#cf222e' };
const LABEL = { READY_FOR_HUMAN_APPROVAL: 'ready for human approval', REVIEW_REQUIRED: 'review required', NO_GO: 'no go' };
export function badgeSvg(doc) {
  const text = LABEL[doc.decision] || 'not evaluated';
  const left = 'pramanasutra gate';
  const lw = 8 * left.length + 12;
  const rw = 7 * text.length + 12;
  const color = COLOR[doc.decision] || '#57606a';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="20" role="img" aria-label="${escapeHtml(left)}: ${escapeHtml(text)}"><title>${escapeHtml(left)}: ${escapeHtml(text)}</title><rect width="${lw}" height="20" fill="#24292f"/><rect x="${lw}" width="${rw}" height="20" fill="${color}"/><g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle"><text x="${lw / 2}" y="14">${escapeHtml(left)}</text><text x="${lw + rw / 2}" y="14">${escapeHtml(text)}</text></g></svg>\n`;
}
export function badgeEndpoint(doc) {
  return { schemaVersion: 1, label: 'pramanasutra gate', message: LABEL[doc.decision] || 'not evaluated', color: { READY_FOR_HUMAN_APPROVAL: 'brightgreen', REVIEW_REQUIRED: 'yellow', NO_GO: 'red' }[doc.decision] || 'lightgrey' };
}

export function passportHtml(doc) {
  const e = escapeHtml;
  const rows = [['Decision', doc.decision], ['Evidence', doc.evidenceState], ['Commit', doc.commit || 'not recorded'], ['Tool', doc.toolVersion], ['Generated', doc.generatedAt], ['Signed', doc.signed ? 'yes (Ed25519, supplied key)' : 'no'], ['Findings', (doc.findingIds || []).length], ['Rollback plan', doc.rollbackPlan || 'none found'], ['Lockfile sha256', doc.lockfileSha256 || 'none'], ['Digest', doc.digest]];
  const approvals = (doc.approvals || []).map((a) => `<li>${e(a.name)}${a.note ? `: ${e(a.note)}` : ''} (${e(a.at)}). Name typed by the operator, not verified.</li>`).join('') || '<li>None recorded.</li>';
  const sbom = ['SBOM sha256', doc.sbomSha256 || 'none'];
  rows.splice(8, 0, sbom);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PramanaSutra release passport</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.4rem;border-bottom:1px solid #ccc;overflow-wrap:anywhere}@media print{body{margin:0;max-width:none}h1{font-size:1.4rem}}</style></head><body><main><h1>Release passport</h1><p>${e(doc.statement)}</p><p>Print this page to PDF from the browser. This tool does not write a PDF file.</p><table><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${e(k)}</th><td>${e(v)}</td></tr>`).join('')}</tbody></table><h2>Approvals</h2><ul>${approvals}</ul></main></body></html>\n`;
}
