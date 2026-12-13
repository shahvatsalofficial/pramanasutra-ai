import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ingestText } from '../packages/cli/lib/ingest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, '.pramanasutra');
fs.mkdirSync(out, { recursive: true });
const evDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pramanasutra-ci-'));
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (key.startsWith('NODE_CHANNEL') || key.startsWith('NODE_TEST')) delete env[key];
}
const test = spawnSync(process.execPath, [
  '--test',
  '--test-reporter=tap',
  'tests/cli.test.mjs',
  'tests/release-pack.test.mjs'
], { cwd: root, encoding: 'utf8', env, shell: false, timeout: 600000 });
process.stdout.write(test.stdout || '');
process.stderr.write(test.stderr || '');
let parsed;
try {
  parsed = ingestText(test.stdout || '', 'tap');
} catch (error) {
  console.error(`Could not read the TAP report (${error.message}). Refusing to invent evidence.`);
  process.exitCode = 1;
}
if (!parsed || test.status === null || parsed.passed + parsed.failed + parsed.skipped < 1) {
  console.error('Could not read structured test counts. Refusing to invent evidence.');
  process.exitCode = 1;
} else {
  const evidence = {
    schemaVersion: '1.1.0',
    source: 'ci-ingested',
    command: `${process.execPath} --test --test-reporter=tap tests/cli.test.mjs tests/release-pack.test.mjs`,
    executedAt: new Date().toISOString(),
    passed: parsed.passed,
    failed: parsed.failed,
    skipped: parsed.skipped,
    exitCode: test.status,
    github: {
      repository: process.env.GITHUB_REPOSITORY || null,
      sha: process.env.GITHUB_SHA || null,
      runId: process.env.GITHUB_RUN_ID || null,
      actor: process.env.GITHUB_ACTOR || null
    }
  };
  const ev = path.join(evDir, 'evidence.json');
  fs.writeFileSync(ev, JSON.stringify(evidence, null, 2));
  fs.copyFileSync(ev, path.join(out, 'evidence.json'));
  const gate = spawnSync(process.execPath, ['packages/cli/bin/pramanasutra.mjs', 'release-check', '--path', root, '--evidence', ev], { cwd: root, encoding: 'utf8', shell: false });
  process.stdout.write(gate.stdout || '');
  process.stderr.write(gate.stderr || '');
  process.exitCode = gate.status === null ? 1 : gate.status;
}
try { fs.rmSync(evDir, { recursive: true, force: true }); } catch { /* temp cleanup is best-effort */ }
