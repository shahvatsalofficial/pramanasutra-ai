import fs from 'node:fs';
import path from 'node:path';

const SOURCES = new Set(['local-executed', 'ci-ingested', 'external-unverified']);
const MAX_EVIDENCE_BYTES = 1_000_000;
const count = (v) => Number.isInteger(v) && v >= 0;

function boundedText(value, max, label, errors) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) {
    errors.push(`${label} must be text up to ${max} characters when present`);
    return null;
  }
  return value;
}

/**
 * Reads a regular file through one descriptor, so what is checked is what is read.
 * Symbolic links are refused. O_NONBLOCK keeps a named pipe from hanging the open.
 */
export function readRegular(file, maxBytes, notRegular = 'Not a regular file', tooBig = 'File is too large') {
  let fd;
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0)); }
  catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') throw e; throw new Error(notRegular); }
  try {
    const info = fs.fstatSync(fd);
    // Windows has no O_NOFOLLOW, so the link itself is checked after the open.
    if (!info.isFile() || fs.lstatSync(file).isSymbolicLink()) throw new Error(notRegular);
    if (info.size > maxBytes) throw Object.assign(new Error(tooBig), { code: 'TOO_BIG' });
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}

export function loadEvidence(file) {
  const resolved = path.resolve(file);
  const text = readRegular(resolved, MAX_EVIDENCE_BYTES, '--evidence must be a regular file (not a symlink)', `Evidence file exceeds ${MAX_EVIDENCE_BYTES} bytes`).toString('utf8');
  let data;
  try { data = JSON.parse(text); }
  catch (e) { throw new Error(`Evidence is not valid JSON: ${e.message}`); }
  return validateEvidence(data);
}

export function validateEvidence(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Evidence must be a JSON object');
  if (data.schemaVersion !== '1.0.0') errors.push('schemaVersion must be "1.0.0"');
  if (!SOURCES.has(data.source)) errors.push(`source must be one of: ${[...SOURCES].join(', ')}`);
  if (typeof data.command !== 'string' || !data.command.trim() || data.command.length > 4000 || data.command.includes('\0')) errors.push('command must be text up to 4000 characters');
  if (typeof data.executedAt !== 'string' || Number.isNaN(Date.parse(data.executedAt))) errors.push('executedAt must be an ISO-8601 timestamp');
  if (!Number.isInteger(data.exitCode)) errors.push('exitCode must be an integer');
  if (!count(data.passed)) errors.push('passed must be a non-negative integer');
  if (!count(data.failed)) errors.push('failed must be a non-negative integer');
  if (data.skipped !== undefined && !count(data.skipped)) errors.push('skipped must be a non-negative integer when present');
  let github = null;
  if (data.github !== undefined) {
    const g = data.github;
    if (!g || typeof g !== 'object' || Array.isArray(g)) errors.push('github must be an object when present');
    else {
      for (const key of ['repository', 'sha', 'runId', 'workflow']) {
        if (typeof g[key] !== 'string' || !g[key].trim() || g[key].length > 300 || g[key].includes('\0')) errors.push(`github.${key} must be text up to 300 characters`);
      }
      if (!errors.some((item) => item.startsWith('github.'))) {
        github = { repository: g.repository, sha: g.sha, runId: g.runId, workflow: g.workflow };
      }
    }
  }
  const environment = boundedText(data.environment, 200, 'environment', errors);
  const commit = boundedText(data.commit, 128, 'commit', errors);
  if (errors.length) throw new Error(`Invalid evidence: ${errors.join('; ')}`);
  return {
    schemaVersion: data.schemaVersion, source: data.source, command: data.command, executedAt: data.executedAt,
    exitCode: data.exitCode, passed: data.passed, failed: data.failed, skipped: data.skipped ?? 0,
    environment, commit, github
  };
}

/** Summarize evidence for the gate. Only `local-executed` and `ci-ingested` evidence can count as verified. */
export function classifyEvidence(evidence, context = {}) {
  if (!evidence) return { state: 'absent', reasons: ['No executed-test evidence supplied (use --evidence).'] };
  if (evidence.failed > 0 || evidence.exitCode !== 0) return { state: 'failing', reasons: [`Supplied test evidence reports ${evidence.failed} failure(s), exit code ${evidence.exitCode}.`] };
  if (evidence.passed === 0) return { state: 'inconclusive', reasons: ['Supplied evidence reports zero passed tests.'] };
  if ((evidence.skipped || 0) > evidence.passed) return { state: 'inconclusive', reasons: ['Skipped tests outnumber passed tests.'] };
  if (typeof context.testFiles === 'number' && context.testFiles > evidence.passed) return { state: 'inconclusive', reasons: ['Passed count is lower than the number of detected test files.'] };
  const total = evidence.passed + evidence.failed + (evidence.skipped || 0);
  if (!Number.isSafeInteger(total)) return { state: 'inconclusive', reasons: ['Supplied evidence counts are not a safe integer total.'] };
  if (evidence.source === 'external-unverified') return { state: 'unverified', reasons: ['Evidence source is external-unverified; provenance is not established.'] };
  const executed = Date.parse(evidence.executedAt);
  const now = context.now === undefined ? Date.now() : (typeof context.now === 'number' ? context.now : Date.parse(context.now));
  if (Number.isNaN(executed) || Number.isNaN(now)) return { state: 'inconclusive', reasons: ['Evidence executedAt could not be compared with the current time.'] };
  if (executed > now + 24 * 60 * 60 * 1000) return { state: 'inconclusive', reasons: ['Evidence executedAt is in the future.'] };
  if (now - executed > 120 * 24 * 60 * 60 * 1000) return { state: 'inconclusive', reasons: ['Evidence executedAt is older than 120 days.'] };
  if (context.head && evidence.commit && evidence.commit !== context.head) return { state: 'inconclusive', reasons: ['Evidence commit does not match the scanned HEAD.'] };
  if (context.head && evidence.github && evidence.github.sha && evidence.github.sha !== context.head) return { state: 'inconclusive', reasons: ['Evidence GitHub sha does not match the scanned HEAD.'] };
  if (Number.isInteger(context.baselinePassed) && context.baselinePassed > evidence.passed * 2) {
    const reasons = ['Passed count dropped below half of the stored baseline.'];
    return { state: context.blockOnTestCountDrop ? 'failing' : 'inconclusive', reasons };
  }
  return { state: 'passing', reasons: [] };
}
