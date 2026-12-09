/** Turn a runner report into evidence counts. This does not run the runner. */

function finish(passed, failed, skipped, kind) {
  const exitCode = failed > 0 ? 1 : 0;
  return {
    schemaVersion: '1.0.0',
    source: 'local-executed',
    command: `ingest ${kind}`,
    executedAt: new Date().toISOString(),
    exitCode,
    passed,
    failed,
    skipped,
    environment: null,
    commit: null
  };
}

function junit(text) {
  const tests = [...text.matchAll(/<testcase\b/g)].length;
  const failed = [...text.matchAll(/<(?:failure|error)\b/g)].length;
  const skipped = [...text.matchAll(/<skipped\b/g)].length;
  return finish(Math.max(0, tests - failed - skipped), failed, skipped, 'junit');
}

function trx(text) {
  const row = text.match(/<Counters\b[^>]*>/i);
  if (!row || !/passed=|failed=|notExecuted=/i.test(row[0])) throw new Error('TRX Counters element has no counts');
  const num = (name) => {
    const match = row[0].match(new RegExp(`${name}="(\\d+)"`, 'i'));
    return match ? Number(match[1]) : 0;
  };
  return finish(num('passed'), num('failed'), num('notExecuted'), 'trx');
}

function tap(text) {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const skip = /#\s*skip\b/i.test(line);
    if (/^not ok\b/.test(line)) { if (skip) skipped += 1; else failed += 1; }
    else if (/^ok\b/.test(line)) { if (skip) skipped += 1; else passed += 1; }
  }
  return finish(passed, failed, skipped, 'tap');
}

function jest(data) {
  return finish(data.numPassedTests || 0, data.numFailedTests || 0, data.numPendingTests || data.numTodoTests || 0, 'jest');
}

function mocha(data) {
  const stats = data.stats || {};
  return finish(stats.passes || 0, stats.failures || 0, stats.pending || 0, 'mocha');
}

function pytest(data) {
  const summary = data.summary || {};
  return finish(summary.passed || 0, summary.failed || 0, summary.skipped || 0, 'pytest');
}

function go(text) {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (!row.Test) continue;
    if (row.Action === 'pass') passed += 1;
    else if (row.Action === 'fail') failed += 1;
    else if (row.Action === 'skip') skipped += 1;
  }
  return finish(passed, failed, skipped, 'go');
}

function axe(data) {
  const violations = Array.isArray(data.violations) ? data.violations : [];
  const failed = violations.filter((item) => item.impact === 'critical' || item.impact === 'serious').length;
  return finish(failed ? 0 : 1, failed, 0, 'axe');
}

function lighthouse(data) {
  const score = data.categories && data.categories.performance ? data.categories.performance.score : null;
  if (typeof score !== 'number') throw new Error('Lighthouse report has no performance score');
  const failed = score < 0.5 ? 1 : 0;
  return finish(failed ? 0 : 1, failed, 0, 'lighthouse');
}

function stryker(data) {
  const mutants = Array.isArray(data.mutants) ? data.mutants : [];
  const killed = mutants.filter((item) => item.status === 'Killed' || item.status === 'killed').length;
  const survived = mutants.filter((item) => item.status === 'Survived' || item.status === 'survived').length;
  return finish(killed, survived, 0, 'stryker');
}

function boundedCount(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > 1_000_000) throw new Error(`${label} report has a count that is not a safe non-negative integer`);
  return value;
}

function playwright(data) {
  const stats = data.stats || {};
  return finish(boundedCount(stats.expected || 0, 'playwright'), boundedCount(stats.unexpected || 0, 'playwright'), boundedCount(stats.skipped || 0, 'playwright'), 'playwright');
}

function cypress(data) {
  const stats = data.stats || {};
  return finish(boundedCount(stats.passes || 0, 'cypress'), boundedCount(stats.failures || 0, 'cypress'), boundedCount(stats.pending || 0, 'cypress'), 'cypress');
}

function k6(data) {
  const metrics = data.metrics || {};
  let failed = 0;
  for (const metric of Object.values(metrics)) {
    const thresholds = metric && metric.thresholds;
    if (!thresholds || typeof thresholds !== 'object') continue;
    if (Object.values(thresholds).some((item) => item === false)) failed += 1;
  }
  return finish(failed ? 0 : 1, failed, 0, 'k6');
}

function xmlCount(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}="(\\d{1,7})"`));
  return match ? Number(match[1]) : 0;
}

function nunit(text) {
  const run = text.match(/<test-run\b[^>]*>/);
  if (!run) throw new Error('NUnit report has no test-run element');
  return finish(boundedCount(xmlCount(run[0], 'passed'), 'nunit'), boundedCount(xmlCount(run[0], 'failed'), 'nunit'), boundedCount(xmlCount(run[0], 'skipped'), 'nunit'), 'nunit');
}

function xunit(text) {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const tag of text.match(/<assembly\b[^>]*>/g) || []) {
    passed += xmlCount(tag, 'passed');
    failed += xmlCount(tag, 'failed');
    skipped += xmlCount(tag, 'skipped');
  }
  return finish(boundedCount(passed, 'xunit'), boundedCount(failed, 'xunit'), boundedCount(skipped, 'xunit'), 'xunit');
}

function pit(text) {
  let killed = 0;
  let missed = 0;
  for (const tag of text.match(/<mutation\b[^>]*>/g) || []) {
    const status = (tag.match(/\bstatus='([A-Z_]+)'/) || tag.match(/\bstatus="([A-Z_]+)"/) || [])[1];
    if (status === 'KILLED' || status === 'TIMED_OUT' || status === 'MEMORY_ERROR' || status === 'RUN_ERROR') killed += 1;
    else if (status === 'SURVIVED' || status === 'NO_COVERAGE') missed += 1;
  }
  return finish(boundedCount(killed, 'pit'), boundedCount(missed, 'pit'), 0, 'pit');
}

function rspec(data) {
  const summary = data.summary || {};
  const total = boundedCount(summary.example_count || 0, 'rspec');
  const failed = boundedCount(summary.failure_count || 0, 'rspec');
  const pending = boundedCount(summary.pending_count || 0, 'rspec');
  return finish(Math.max(0, total - failed - pending), failed, pending, 'rspec');
}

function cargoMutants(data) {
  const outcomes = Array.isArray(data.outcomes) ? data.outcomes : [];
  const caught = outcomes.filter((item) => item && item.summary === 'CaughtMutant').length;
  const missed = outcomes.filter((item) => item && item.summary === 'MissedMutant').length;
  return finish(boundedCount(caught, 'cargo-mutants'), boundedCount(missed, 'cargo-mutants'), 0, 'cargo-mutants');
}

function goMutesting(text) {
  const match = text.match(/The mutation score is [0-9.]+ \((\d{1,7}) passed, (\d{1,7}) failed/);
  if (!match) throw new Error('go-mutesting report has no mutation score line');
  return finish(boundedCount(Number(match[1]), 'go-mutesting'), boundedCount(Number(match[2]), 'go-mutesting'), 0, 'go-mutesting');
}

function pa11y(data) {
  if (!Array.isArray(data)) throw new Error('Pa11y report must be a JSON array of issues');
  const errors = data.filter((item) => item && item.type === 'error').length;
  return finish(errors ? 0 : 1, boundedCount(errors, 'pa11y'), 0, 'pa11y');
}

function dredd(data) {
  const stats = data.stats || {};
  const failed = boundedCount(stats.failures || 0, 'dredd') + boundedCount(stats.errors || 0, 'dredd');
  return finish(boundedCount(stats.passes || 0, 'dredd'), boundedCount(failed, 'dredd'), boundedCount(stats.skipped || 0, 'dredd'), 'dredd');
}

export function detectFormat(text) {
  const trimmed = text.trim();
  if (trimmed.includes('The mutation score is')) return 'go-mutesting';
  if (trimmed.includes('<test-run')) return 'nunit';
  if (trimmed.includes('<assemblies') || (trimmed.includes('<assembly ') && trimmed.includes('passed='))) return 'xunit';
  if (trimmed.includes('<mutations') && trimmed.includes('<mutation')) return 'pit';
  if (trimmed.includes('<Counters') && trimmed.includes('notExecuted')) return 'trx';
  if (trimmed.includes('<testcase') || trimmed.includes('<testsuites') || trimmed.includes('<testsuite')) return 'junit';
  if (trimmed.startsWith('TAP version') || /^ok \d/m.test(trimmed) || /^not ok \d/m.test(trimmed)) return 'tap';
  if (trimmed.includes('"Action"') && trimmed.includes('"Test"')) return 'go';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const data = JSON.parse(trimmed);
    if (data.numPassedTests !== undefined || data.numFailedTests !== undefined) return 'jest';
    if (data.stats && data.stats.expected !== undefined && data.stats.unexpected !== undefined) return 'playwright';
    if (data.stats && Array.isArray(data.results)) return 'cypress';
    if (Array.isArray(data) && data.length > 0 && data.every((item) => item && typeof item.code === 'string' && typeof item.type === 'string')) return 'pa11y';
    if (data.stats && data.stats.errors !== undefined && data.stats.skipped !== undefined && data.stats.passes !== undefined) return 'dredd';
    if (data.stats && data.stats.passes !== undefined) return 'mocha';
    if (data.summary && (data.summary.passed !== undefined || data.summary.failed !== undefined)) return 'pytest';
    if (Array.isArray(data.violations)) return 'axe';
    if (data.categories && data.categories.performance) return 'lighthouse';
    if (Array.isArray(data.mutants)) return 'stryker';
    if (data.summary && data.summary.example_count !== undefined) return 'rspec';
    if (Array.isArray(data.outcomes)) return 'cargo-mutants';
    if (data.metrics && (data.root_group || data.metrics.http_req_duration)) return 'k6';
  }
  throw new Error('Could not detect a supported report. Pass --format junit, trx, tap, jest, mocha, pytest, go, axe, lighthouse, stryker, playwright, cypress, k6, nunit, xunit, rspec, pit, cargo-mutants, go-mutesting, pa11y or dredd.');
}

const FORMATS = new Set(['auto', 'junit', 'trx', 'tap', 'jest', 'mocha', 'pytest', 'go', 'axe', 'lighthouse', 'stryker', 'playwright', 'cypress', 'k6', 'nunit', 'xunit', 'rspec', 'pit', 'cargo-mutants', 'go-mutesting', 'pa11y', 'dredd']);

export function ingestText(text, format = 'auto') {
  if (!FORMATS.has(format)) throw new Error(`Unsupported format: ${format}`);
  if (typeof text !== 'string' || text.includes('\0')) throw new Error('Report text must not contain a NUL');
  const kind = format === 'auto' ? detectFormat(text) : format;
  if (kind === 'junit') return junit(text);
  if (kind === 'trx') return trx(text);
  if (kind === 'tap') return tap(text);
  if (kind === 'go') return go(text);
  if (kind === 'nunit') return nunit(text);
  if (kind === 'xunit') return xunit(text);
  if (kind === 'pit') return pit(text);
  if (kind === 'go-mutesting') return goMutesting(text);
  const data = JSON.parse(text);
  if (kind === 'pa11y') return pa11y(data);
  if (kind === 'dredd') return dredd(data);
  if (kind === 'rspec') return rspec(data);
  if (kind === 'cargo-mutants') return cargoMutants(data);
  if (kind === 'jest') return jest(data);
  if (kind === 'mocha') return mocha(data);
  if (kind === 'pytest') return pytest(data);
  if (kind === 'axe') return axe(data);
  if (kind === 'lighthouse') return lighthouse(data);
  if (kind === 'stryker') return stryker(data);
  if (kind === 'playwright') return playwright(data);
  if (kind === 'cypress') return cypress(data);
  if (kind === 'k6') return k6(data);
  throw new Error(`Unsupported format: ${format}`);
}
