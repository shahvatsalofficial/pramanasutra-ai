// SPDX-License-Identifier: Apache-2.0
// Copyright (c) Vatsal Shah

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { completionScript, SHELLS } from '../packages/cli/lib/completions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'packages', 'cli', 'bin', 'pramanasutra.mjs');

test('completions print a script for each shell and refuse an unknown one', () => {
  for (const shell of SHELLS) {
    const res = spawnSync(process.execPath, [cli, 'completions', shell], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /verify-self/);
    assert.match(res.stdout, /pramanasutra/);
  }
  const bad = spawnSync(process.execPath, [cli, 'completions', 'tcsh'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.throws(() => completionScript('tcsh', ['a']), /Use completions/);
});

test('CODEOWNERS routes waiver config files to the maintainer', () => {
  const text = fs.readFileSync(path.join(root, '.github', 'CODEOWNERS'), 'utf8');
  assert.match(text, /pramanasutra\.config\.json\s+@shahvatsalofficial/);
});
