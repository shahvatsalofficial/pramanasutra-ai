/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Builds one single-file executable for this machine and runs `doctor`.
 * The build downloads esbuild and postject. The executable does not.
 * Usage: node scripts/build-sea.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pramanasutra-sea-'));
const bundle = path.join(out, 'bundle.cjs');
const blob = path.join(out, 'sea-prep.blob');
const exeName = process.platform === 'win32' ? 'pramanasutra.exe' : 'pramanasutra';
const exe = path.join(out, exeName);

const run = (cmd, args, cwd = root) => {
  const result = spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: cmd === 'npx' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(result.stdout || '');
    console.error(result.stderr || '');
    throw new Error(`${cmd} ${args.join(' ')} exited ${result.status}`);
  }
  return result;
};

run('npx', ['--yes', 'esbuild', 'packages/cli/bin/pramanasutra.mjs', '--bundle', '--format=cjs', '--platform=node', `--outfile=${bundle}`, '--external:node:*']);
const source = fs.readFileSync(bundle, 'utf8').replaceAll('return "unknown";', `return ${JSON.stringify(pkg.version)};`);
fs.writeFileSync(bundle, source);
fs.writeFileSync(path.join(out, 'sea-config.json'), JSON.stringify({
  main: 'bundle.cjs',
  output: 'sea-prep.blob',
  disableExperimentalSEAWarning: true
}, null, 2));
run(process.execPath, ['--experimental-sea-config', 'sea-config.json'], out);
fs.copyFileSync(process.execPath, exe);
run('npx', ['--yes', 'postject', exe, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', '--overwrite']);
const doctor = spawnSync(exe, ['doctor'], { encoding: 'utf8' });
process.stdout.write(doctor.stdout || '');
process.stderr.write(doctor.stderr || '');
if (doctor.status !== 0) process.exit(doctor.status === null ? 1 : doctor.status);
console.log(JSON.stringify({
  executable: exe,
  version: pkg.version,
  node: process.version,
  platform: `${process.platform} ${os.arch()}`,
  doctorExit: doctor.status
}, null, 2));
