/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Local environment checks. Every check is read-only except one throwaway symlink in the OS temp folder.
 * Nothing is sent anywhere.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverConfig } from './config.mjs';
import { loadEvidence } from './evidence.mjs';
import { loadPolicy } from './policy.mjs';

const check = (id, status, message, hint = '') => ({ id, status, message, ...(hint ? { hint } : {}) });

export function runDoctor({ cwd = process.cwd(), policyFile = null, evidenceFile = null, now = new Date(), nodeVersion = process.versions.node, probes = {} } = {}) {
  const checks = [];
  const major = Number(nodeVersion.split('.')[0]);
  checks.push(major >= 20 ? check('node', 'pass', `Node ${nodeVersion}`) : check('node', 'fail', `Node ${nodeVersion} is too old`, 'Install Node 20 or newer.'));

  const git = (probes.git || (() => spawnSync('git', ['--version'], { encoding: 'utf8' })))();
  checks.push(git && git.status === 0 ? check('git', 'pass', String(git.stdout || '').trim()) : check('git', 'warn', 'git was not found', 'Only --changed, history sha and release-notes need git.'));

  try { fs.accessSync(cwd, fs.constants.W_OK); checks.push(check('output-folder', 'pass', 'Current folder is writable')); }
  catch { checks.push(check('output-folder', 'warn', 'Current folder is not writable', 'Pass --out with a folder you can write to.')); }

  let dir = null;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pramanasutra-doctor-'));
    fs.writeFileSync(path.join(dir, 'a'), '');
    (probes.symlink || fs.symlinkSync)(path.join(dir, 'a'), path.join(dir, 'b'));
    checks.push(check('symlink', 'pass', 'Symlinks can be created'));
  } catch {
    checks.push(check('symlink', 'warn', 'Symlinks cannot be created here', 'The scanner skips symlinks anyway. Only symlink-refusal tests need them. On Windows, turn on Developer Mode.'));
  } finally { if (dir) fs.rmSync(dir, { recursive: true, force: true }); }

  try {
    const config = discoverConfig(cwd, now);
    checks.push(config ? check('config', 'pass', `${config.file} is valid (${config.waivers.length} waiver(s))`) : check('config', 'pass', 'No config file in this folder. Defaults apply.'));
  } catch (e) { checks.push(check('config', 'fail', e.message, 'Fix the key named above or delete the file.')); }

  if (policyFile) {
    try { const p = loadPolicy(policyFile); checks.push(check('policy', 'pass', `Policy "${p.name}" is valid`)); }
    catch (e) { checks.push(check('policy', 'fail', e.message, 'Unknown keys fail closed. Remove or fix them.')); }
  }
  if (evidenceFile) {
    try {
      const ev = loadEvidence(evidenceFile);
      const age = Math.floor((now.getTime() - Date.parse(ev.executedAt)) / 86_400_000);
      checks.push(age > 30 ? check('evidence', 'warn', `Evidence is ${age} days old`, 'Re-run the tests and ingest again.') : check('evidence', 'pass', `Evidence is valid and ${Math.max(age, 0)} day(s) old`));
    } catch (e) { checks.push(check('evidence', 'fail', e.message, 'Regenerate it with ingest.')); }
  }
  return { checks, ok: !checks.some((item) => item.status === 'fail') };
}
