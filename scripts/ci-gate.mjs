// Runs the real unit tests, writes an evidence file from that output, then release-checks this repo.
// Exit code is the release-check code: 0 ready for a human, 2 NO_GO, 3 review, 1 error.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingestText } from '../packages/cli/lib/ingest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (key.startsWith('NODE_CHANNEL') || key.startsWith('NODE_TEST')) delete env[key];
}
const test = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/cli.test.mjs', 'tests/release-pack.test.mjs', 'tests/intel.test.mjs', 'tests/release-workflow.test.mjs'], { cwd: root, encoding: 'utf8', env });
process.stdout.write(test.stdout || '');
process.stderr.write(test.stderr || '');
const tap = test.stdout || '';
let parsed = null;
try {
  if (tap.includes('TAP version')) parsed = ingestText(tap, 'tap');
} catch (error) {
  console.error(`Could not read the TAP report (${error.message}). Refusing to invent evidence.`);
  process.exitCode = 1;
}
if (!parsed || test.status === null) {
  console.error('Could not read the node --test TAP report. Refusing to invent evidence.');
  process.exitCode = 1;
} else {
  const evidence = {
    schemaVersion: '1.0.0',
    source: 'ci-ingested',
    command: 'node --test --test-reporter=tap tests/cli.test.mjs tests/release-pack.test.mjs tests/intel.test.mjs tests/release-workflow.test.mjs',
    executedAt: new Date().toISOString(),
    exitCode: test.status,
    passed: parsed.passed,
    failed: parsed.failed,
    skipped: parsed.skipped,
    environment: `${process.platform} ${os.release()} ${process.version}`
  };
  if (process.env.GITHUB_REPOSITORY && process.env.GITHUB_SHA && process.env.GITHUB_RUN_ID && process.env.GITHUB_WORKFLOW) {
    evidence.github = {
      repository: process.env.GITHUB_REPOSITORY,
      sha: process.env.GITHUB_SHA,
      runId: process.env.GITHUB_RUN_ID,
      workflow: process.env.GITHUB_WORKFLOW
    };
  }
  const evDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pramanasutra-ci-'));
  const evPath = path.join(evDir, 'evidence.json');
  fs.writeFileSync(evPath, JSON.stringify(evidence));
  const gate = spawnSync(process.execPath, [
    path.join(root, 'packages', 'cli', 'bin', 'pramanasutra.mjs'),
    'release-check', '--path', root, '--evidence', evPath, '--out', path.join(root, 'reports', 'ci')
  ], { cwd: root, encoding: 'utf8' });
  // Optional: write a release passport from the same evidence. Used by .github/workflows/release-passport.yml.
  if (process.env.PRAMANASUTRA_PASSPORT_DIR) {
    const dir = path.resolve(process.env.PRAMANASUTRA_PASSPORT_DIR);
    fs.mkdirSync(dir, { recursive: true });
    const made = spawnSync(process.execPath, [
      path.join(root, 'packages', 'cli', 'bin', 'pramanasutra.mjs'),
      'passport', '--path', root, '--evidence', evPath, '--out', path.join(dir, 'passport.json'),
      '--html', path.join(dir, 'passport.html'), '--badge', path.join(dir, 'passport-badge.svg')
    ], { cwd: root, encoding: 'utf8' });
    process.stdout.write(made.stdout || '');
    process.stderr.write(made.stderr || '');
  }
  fs.rmSync(evDir, { recursive: true, force: true });
  process.stdout.write(gate.stdout || '');
  process.stderr.write(gate.stderr || '');
  console.log(`Evidence used by the gate: passed=${parsed.passed} failed=${parsed.failed} skipped=${parsed.skipped} exit=${test.status}`);
  process.exitCode = gate.status === null ? 1 : gate.status;
}
