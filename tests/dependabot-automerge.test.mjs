/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  checksAreGreen,
  codeqlPinsAligned,
  filesAreWorkflowOnly,
  versionBumpIsSafe,
} from '../scripts/dependabot-automerge.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('workflow-only paths are accepted and parent paths are rejected', () => {
  assert.equal(filesAreWorkflowOnly(['.github/workflows/codeql.yml', '.github/dependabot.yml']), true);
  assert.equal(filesAreWorkflowOnly(['.github/actions/pramanasutra/action.yml']), true);
  assert.equal(filesAreWorkflowOnly(['packages/cli/bin/pramanasutra.mjs']), false);
  assert.equal(filesAreWorkflowOnly(['.github/workflows/../package.json']), false);
  assert.equal(filesAreWorkflowOnly([]), false);
});

test('split CodeQL pins are rejected and one shared pin is accepted', () => {
  const same = 'uses: github/codeql-action/init@915412ff23e8b7659517e607487dbeae018f2934\nuses: github/codeql-action/analyze@915412ff23e8b7659517e607487dbeae018f2934\n';
  const split = 'uses: github/codeql-action/init@819595899d1cfe1cc8699600736abce75d59edb3\nuses: github/codeql-action/analyze@915412ff23e8b7659517e607487dbeae018f2934\n';
  assert.equal(codeqlPinsAligned([same]), true);
  assert.equal(codeqlPinsAligned([split]), false);
});

test('patch and minor bumps pass and a major bump does not', () => {
  const patch = [
    '--- a/.github/workflows/codeql.yml',
    '+++ b/.github/workflows/codeql.yml',
    '-      - uses: github/codeql-action/init@915412ff23e8b7659517e607487dbeae018f2934 # v4.39.5',
    '+      - uses: github/codeql-action/init@819595899d1cfe1cc8699600736abce75d59edb3 # v4.39.6',
  ].join('\n');
  const major = [
    '-      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    '+      - uses: actions/checkout@aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa # v8.0.0',
  ].join('\n');
  assert.equal(versionBumpIsSafe(patch).ok, true);
  assert.equal(versionBumpIsSafe(major).ok, false);
  assert.equal(versionBumpIsSafe('').ok, false);
});

test('checks must all be finished and passing', () => {
  assert.equal(checksAreGreen([{ bucket: 'pass', state: 'SUCCESS' }]), true);
  assert.equal(checksAreGreen([{ bucket: 'fail', state: 'FAILURE' }]), false);
  assert.equal(checksAreGreen([{ bucket: 'pending', state: 'PENDING' }]), false);
  assert.equal(checksAreGreen([]), false);
});

test('repository keeps one CodeQL pin and groups those Dependabot updates', () => {
  const dependabot = fs.readFileSync(path.join(root, '.github', 'dependabot.yml'), 'utf8');
  assert.match(dependabot, /codeql-action:/);
  assert.match(dependabot, /github\/codeql-action\*/);
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'dependabot-automerge.yml'), 'utf8');
  assert.match(workflow, /schedule:/);
  assert.doesNotMatch(workflow, /pull_request_target/);
  assert.doesNotMatch(workflow, /workflow_run/);
  const dir = path.join(root, '.github', 'workflows');
  const texts = fs.readdirSync(dir).filter((name) => name.endsWith('.yml')).map((name) => fs.readFileSync(path.join(dir, name), 'utf8'));
  assert.equal(codeqlPinsAligned(texts), true);
});
