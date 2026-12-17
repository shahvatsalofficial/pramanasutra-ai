import fs from 'node:fs';
import path from 'node:path';

const SOURCES = new Set(['local-executed', 'ci-ingested', 'external-unverified']);
const SCHEMA_VERSIONS = new Set(['1.0.0', '1.1.0']);
const TEST_STATUSES = new Set(['pass', 'fail', 'skip', 'flaky']);
const MAX_EVIDENCE_BYTES = 1_000_000;
const MAX_TESTS = 10_000;
const MAX_TEST_NAME = 500;
const MAX_SURVIVORS = 10_000;
const MAX_SECTIONS = 1_000;
const count = (v) => Number.isInteger(v) && v >= 0;

function boundedText(value, max, label, errors) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) {
    errors.push(`${label} must be text up to ${max} characters when present`);
    return null;
  }
  return value;
}

function pct(value, label, errors) {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    errors.push(`${label} must be a number from 0 to 100 when present`);
    return undefined;
  }
  return value;
}

function nonNegInt(value, label, errors) {
  if (value === undefined) return undefined;
  if (!count(value)) {
    errors.push(`${label} must be a non-negative integer when present`);
    return undefined;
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

function validateCoverage(raw, errors) {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('coverage must be an object when present');
    return undefined;
  }
  const coverage = {};
  const linesPct = pct(raw.linesPct, 'coverage.linesPct', errors);
  const branchesPct = pct(raw.branchesPct, 'coverage.branchesPct', errors);
  const functionsPct = pct(raw.functionsPct, 'coverage.functionsPct', errors);
  const diffPct = pct(raw.diffPct, 'coverage.diffPct', errors);
  if (linesPct !== undefined) coverage.linesPct = linesPct;
  if (branchesPct !== undefined) coverage.branchesPct = branchesPct;
  if (functionsPct !== undefined) coverage.functionsPct = functionsPct;
  if (diffPct !== undefined) coverage.diffPct = diffPct;
  if (raw.format !== undefined) {
    const format = boundedText(raw.format, 80, 'coverage.format', errors);
    if (format !== null) coverage.format = format;
  }
  if (raw.uncoveredFiles !== undefined) {
    if (!Array.isArray(raw.uncoveredFiles)) errors.push('coverage.uncoveredFiles must be an array');
    else if (raw.uncoveredFiles.length > 40) errors.push('coverage.uncoveredFiles must have at most 40 entries');
    else {
      const files = [];
      for (let i = 0; i < raw.uncoveredFiles.length; i += 1) {
        const name = boundedText(raw.uncoveredFiles[i], 500, `coverage.uncoveredFiles[${i}]`, errors);
        if (name !== null) files.push(name);
      }
      if (files.length) coverage.uncoveredFiles = files;
    }
  }
  for (const key of Object.keys(raw)) {
    if (!['linesPct', 'branchesPct', 'functionsPct', 'diffPct', 'format', 'uncoveredFiles'].includes(key)) {
      errors.push(`coverage has unknown key: ${key}`);
    }
  }
  return coverage;
}

function validateTests(raw, errors) {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    errors.push('tests must be an array when present');
    return undefined;
  }
  if (raw.length > MAX_TESTS) {
    errors.push(`tests must have at most ${MAX_TESTS} entries`);
    return undefined;
  }
  const tests = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    const label = `tests[${i}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${label} must be an object`);
      continue;
    }
    if (typeof item.name !== 'string' || !item.name.trim() || item.name.length > MAX_TEST_NAME || item.name.includes('\0')) {
      errors.push(`${label}.name must be text up to ${MAX_TEST_NAME} characters`);
      continue;
    }
    let status = item.status;
    if (!TEST_STATUSES.has(status)) {
      errors.push(`${label}.status must be one of: pass, fail, skip, flaky`);
      continue;
    }
    const durationMs = item.durationMs === undefined ? undefined : item.durationMs;
    if (durationMs !== undefined && (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0)) {
      errors.push(`${label}.durationMs must be a non-negative number when present`);
      continue;
    }
    const retries = item.retries === undefined ? undefined : item.retries;
    if (retries !== undefined && !count(retries)) {
      errors.push(`${label}.retries must be a non-negative integer when present`);
      continue;
    }
    // Retry masking: a pass that needed retries is a flaky pass.
    if (status === 'pass' && retries !== undefined && retries > 0) status = 'flaky';
    const row = { name: item.name, status };
    if (durationMs !== undefined) row.durationMs = durationMs;
    if (retries !== undefined) row.retries = retries;
    tests.push(row);
  }
  return tests;
}

function validateMutation(raw, errors) {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('mutation must be an object when present');
    return undefined;
  }
  const mutation = {};
  const killed = nonNegInt(raw.killed, 'mutation.killed', errors);
  const survived = nonNegInt(raw.survived, 'mutation.survived', errors);
  const score = pct(raw.score, 'mutation.score', errors);
  if (killed !== undefined) mutation.killed = killed;
  if (survived !== undefined) mutation.survived = survived;
  if (score !== undefined) mutation.score = score;
  if (raw.survivors !== undefined) {
    if (!Array.isArray(raw.survivors)) errors.push('mutation.survivors must be an array when present');
    else if (raw.survivors.length > MAX_SURVIVORS) errors.push(`mutation.survivors must have at most ${MAX_SURVIVORS} entries`);
    else {
      const survivors = [];
      for (let i = 0; i < raw.survivors.length; i += 1) {
        const item = raw.survivors[i];
        const label = `mutation.survivors[${i}]`;
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          errors.push(`${label} must be an object`);
          continue;
        }
        const file = boundedText(item.file, 500, `${label}.file`, errors);
        if (file === null || item.file === undefined) {
          if (item.file === undefined) errors.push(`${label}.file is required`);
          continue;
        }
        if (!Number.isInteger(item.line) || item.line < 0) {
          errors.push(`${label}.line must be a non-negative integer`);
          continue;
        }
        const row = { file, line: item.line };
        if (item.mutator !== undefined) {
          const mutator = boundedText(item.mutator, 200, `${label}.mutator`, errors);
          if (mutator !== null) row.mutator = mutator;
        }
        survivors.push(row);
      }
      mutation.survivors = survivors;
    }
  }
  for (const key of Object.keys(raw)) {
    if (!['killed', 'survived', 'score', 'survivors'].includes(key)) {
      errors.push(`mutation has unknown key: ${key}`);
    }
  }
  return mutation;
}

function validateSections(raw, errors) {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('sections must be an object when present');
    return undefined;
  }
  const keys = Object.keys(raw);
  if (keys.length > MAX_SECTIONS) {
    errors.push(`sections must have at most ${MAX_SECTIONS} entries`);
    return undefined;
  }
  const sections = {};
  for (const key of keys) {
    if (typeof key !== 'string' || !key.trim() || key.length > 200 || key.includes('\0')) {
      errors.push('sections keys must be text up to 200 characters');
      continue;
    }
    const value = raw[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      errors.push(`sections.${key} must be a finite number`);
      continue;
    }
    sections[key] = value;
  }
  return sections;
}

function validateOpenapi(raw, errors) {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('openapi must be an object when present');
    return undefined;
  }
  const openapi = {};
  const added = nonNegInt(raw.added, 'openapi.added', errors);
  const removed = nonNegInt(raw.removed, 'openapi.removed', errors);
  const changed = nonNegInt(raw.changed, 'openapi.changed', errors);
  if (added !== undefined) openapi.added = added;
  if (removed !== undefined) openapi.removed = removed;
  if (changed !== undefined) openapi.changed = changed;
  for (const key of Object.keys(raw)) {
    if (!['added', 'removed', 'changed'].includes(key)) {
      errors.push(`openapi has unknown key: ${key}`);
    }
  }
  return openapi;
}

function percentile95(values) {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil(0.95 * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function validateEvidence(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Evidence must be a JSON object');
  if (!SCHEMA_VERSIONS.has(data.schemaVersion)) errors.push('schemaVersion must be "1.0.0" or "1.1.0"');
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
  const coverage = validateCoverage(data.coverage, errors);
  const tests = validateTests(data.tests, errors);
  const mutation = validateMutation(data.mutation, errors);
  let sections = validateSections(data.sections, errors);
  const openapi = validateOpenapi(data.openapi, errors);
  if (!errors.length && tests !== undefined) {
    const high = percentile95(tests.map((item) => item.durationMs).filter((value) => typeof value === 'number'));
    if (high !== undefined) {
      const derived = sections ? { ...sections } : {};
      if (derived.p95 === undefined) derived.p95 = high;
      sections = derived;
    }
  }
  if (errors.length) throw new Error(`Invalid evidence: ${errors.join('; ')}`);
  const out = {
    schemaVersion: data.schemaVersion, source: data.source, command: data.command, executedAt: data.executedAt,
    exitCode: data.exitCode, passed: data.passed, failed: data.failed, skipped: data.skipped ?? 0,
    environment, commit, github
  };
  if (coverage !== undefined) out.coverage = coverage;
  if (tests !== undefined) out.tests = tests;
  if (mutation !== undefined) out.mutation = mutation;
  if (sections !== undefined) out.sections = sections;
  if (openapi !== undefined) out.openapi = openapi;
  return out;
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

  const ageDays = (now - executed) / (24 * 60 * 60 * 1000);
  if (Number.isInteger(context.maxSkipAgeDays) && context.maxSkipAgeDays > 0
    && (evidence.skipped || 0) > 0 && ageDays > context.maxSkipAgeDays) {
    return { state: 'inconclusive', reasons: [`Skipped tests remain in evidence older than maxSkipAgeDays (${context.maxSkipAgeDays}).`] };
  }

  if (Array.isArray(evidence.tests)) {
    const durations = evidence.tests.map((item) => item.durationMs).filter((value) => typeof value === 'number' && Number.isFinite(value));
    const mid = median(durations);
    if (mid !== null && mid > 0 && durations.some((value) => value > mid * 10)) {
      return { state: 'inconclusive', reasons: ['Test duration anomaly: at least one durationMs exceeds median*10.'] };
    }
    const flakyPass = evidence.tests.some((item) => item.status === 'flaky');
    if (flakyPass && context.blockOnFlakyPass === true) {
      return { state: 'failing', reasons: ['Evidence includes a flaky pass and policy blockOnFlakyPass is true.'] };
    }
  }

  if (evidence.coverage) {
    if (typeof context.minCoverageLines === 'number' && typeof evidence.coverage.linesPct === 'number'
      && evidence.coverage.linesPct < context.minCoverageLines) {
      return { state: 'failing', reasons: [`Line coverage ${evidence.coverage.linesPct} is below minCoverageLines ${context.minCoverageLines}.`] };
    }
    if (typeof context.minCoverageBranches === 'number' && typeof evidence.coverage.branchesPct === 'number'
      && evidence.coverage.branchesPct < context.minCoverageBranches) {
      return { state: 'failing', reasons: [`Branch coverage ${evidence.coverage.branchesPct} is below minCoverageBranches ${context.minCoverageBranches}.`] };
    }
    if (typeof context.minDiffCoverage === 'number' && typeof evidence.coverage.diffPct === 'number'
      && evidence.coverage.diffPct < context.minDiffCoverage) {
      const files = Array.isArray(evidence.coverage.uncoveredFiles) && evidence.coverage.uncoveredFiles.length
        ? ` Files to fix: ${evidence.coverage.uncoveredFiles.join(', ')}.`
        : '';
      return { state: 'failing', reasons: [`Diff coverage ${evidence.coverage.diffPct} is below minDiffCoverage ${context.minDiffCoverage}.${files}`] };
    }
  }

  if (evidence.mutation && typeof context.minMutationScore === 'number' && typeof evidence.mutation.score === 'number'
    && evidence.mutation.score < context.minMutationScore) {
    return { state: 'failing', reasons: [`Mutation score ${evidence.mutation.score} is below minMutationScore ${context.minMutationScore}.`] };
  }

  if (evidence.sections && context.minSections && typeof context.minSections === 'object' && !Array.isArray(context.minSections)) {
    for (const [key, minimum] of Object.entries(context.minSections)) {
      if (typeof minimum !== 'number' || !Number.isFinite(minimum)) continue;
      if (typeof evidence.sections[key] !== 'number') continue;
      if (evidence.sections[key] < minimum) {
        return { state: 'failing', reasons: [`Section "${key}" score ${evidence.sections[key]} is below minimum ${minimum}.`] };
      }
    }
  }

  return { state: 'passing', reasons: [] };
}
